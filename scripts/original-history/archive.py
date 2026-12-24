"""Opt-in local archive of original Codex message text for a Memloom workspace."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import sys
from contextlib import closing


def permits(state, workspace):
    settings = json.loads((state / "settings.json").read_text(encoding="utf8"))
    excluded = list(settings.get("excludedWorkspaces", []))
    spaces = state / "records/spaces"
    for file in spaces.iterdir():
        if file.suffix != ".json":
            continue
        space = json.loads(file.read_text(encoding="utf8"))
        if space.get("recallEnabled") is False and space.get("workspacePath"):
            excluded.append(space["workspacePath"])
    target = str(workspace).casefold() + os.sep
    return not any(target.startswith(str(Path(p).resolve()).casefold().rstrip(os.sep) + os.sep)
                   for p in excluded if p)


def digest(text):
    return hashlib.sha256(text.encode("utf8")).hexdigest()


def messages(file, workspace):
    if file.suffix == ".zst":
        from compression import zstd
        stream = zstd.open(file, "rb")
    else:
        stream = file.open("rb")
    with stream:
        meta = json.loads(next(stream, b"{}"))
        session = meta.get("payload", {})
        cwd = session.get("cwd")
        if (meta.get("type") != "session_meta" or not cwd
                or not Path(cwd).is_absolute() or Path(cwd).resolve() != workspace
                or any(tag in str(session.get("source")) for tag in ("guardian", "thread_spawn"))):
            return
        for line, raw in enumerate(stream, 2):
            event = json.loads(raw)
            if event.get("type") == "session_meta":
                raise ValueError("mixed sessions")
            msg = event.get("payload") or {}
            role = msg.get("role")
            if (event.get("type") != "response_item" or msg.get("type") != "message"
                    or role not in ("user", "assistant")):
                continue
            for part, item in enumerate(msg.get("content") or []):
                if item.get("type") not in ("input_text", "output_text", "text"):
                    continue
                body = item.get("text")
                if not isinstance(body, str) or not body.strip():
                    continue
                if body.lstrip().startswith(("# AGENTS.md", "<environment_context",
                        "<permissions", "<turn_aborted", "<skills", "<system", "<developer",
                        "<collaboration_mode", "<subagent_notification")):
                    continue
                yield session.get("id") or file.name.split(".jsonl")[0], line, part, role, body, digest(body)


def update(db, source, workspace):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS messages(
          id INTEGER PRIMARY KEY, workspace TEXT, session TEXT, line INTEGER,
          part INTEGER, role TEXT, body TEXT, sha TEXT,
          UNIQUE(workspace,session,line,part,role,sha));
        CREATE TABLE IF NOT EXISTS stamps(
          workspace TEXT, file TEXT, mark TEXT, PRIMARY KEY(workspace,file));
    """)
    failures = 0
    for folder in ("sessions", "archived_sessions"):
        root = source / folder
        if root.is_symlink():
            continue
        for file in root.rglob("rollout-*.jsonl*"):
            if not file.name.endswith((".jsonl", ".jsonl.zst")) or file.is_symlink():
                continue
            try:
                if not file.resolve().is_relative_to(root):
                    continue
                stat = file.stat()
                key = str(workspace), str(file)
                mark = f"{stat.st_mtime_ns}:{stat.st_size}"
                if db.execute("SELECT mark FROM stamps WHERE workspace=? AND file=?", key).fetchone() == (mark,):
                    continue
                with db:
                    for row in messages(file, workspace):
                        db.execute("INSERT OR IGNORE INTO messages VALUES(NULL,?,?,?,?,?,?,?)",
                                   (str(workspace), *row))
                    db.execute("INSERT OR REPLACE INTO stamps VALUES(?,?,?)", (*key, mark))
            except (OSError, ValueError, EOFError, AttributeError, TypeError) as error:
                print("Skipped file:", type(error).__name__, file=sys.stderr)
                failures += 1
    return failures


def retrieve(db, workspace, number):
    row = db.execute("SELECT body,sha FROM messages WHERE workspace=? AND id=?",
                     (str(workspace), number)).fetchone()
    if not row or digest(row[0]) != row[1]:
        raise ValueError("Missing or damaged message")
    return row[0]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--state", type=Path, default=Path.home() / ".memloom/state/memloom")
    parser.add_argument("--source", type=Path, default=Path.home() / ".codex")
    parser.add_argument("--workspace", type=Path, required=True)
    parser.add_argument("action", choices=["sync", "find", "read"])
    parser.add_argument("value", nargs="?")
    args = parser.parse_args()
    workspace = args.workspace.resolve(strict=True)
    if not workspace.is_dir() or not permits(args.state, workspace):
        parser.error("Workspace unavailable or excluded")
    if args.action != "sync" and not args.value:
        parser.error("Provide a search term or message id")
    os.umask(0o077)
    folder = args.state / "original-history"
    if args.action == "sync":
        if not (args.source / "sessions").is_dir() and not (args.source / "archived_sessions").is_dir():
            parser.error("No Codex session directories")
        folder.mkdir(mode=0o700, exist_ok=True)
    file = folder / "codex.sqlite"
    if folder.is_symlink() or file.is_symlink():
        parser.error("Refusing symbolic link")
    mode = "rwc" if args.action == "sync" else "ro"
    with closing(sqlite3.connect(file.absolute().as_uri() + "?mode=" + mode, uri=True)) as db:
        if args.action == "sync":
            return int(bool(update(db, args.source.resolve(), workspace)))
        if args.action == "read":
            sys.stdout.buffer.write(retrieve(db, workspace, int(args.value)).encode("utf8"))
        else:
            for row in db.execute("SELECT id,role,line,part FROM messages WHERE workspace=? "
                                  "AND instr(body,?)>0 ORDER BY id DESC LIMIT 50",
                                  (str(workspace), args.value)):
                print(*row)
    return 0


if __name__ == "__main__":
    sys.exit(main())
