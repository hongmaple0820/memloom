# Optional original-text archive for Codex

Summaries can lose wording. Use this standalone local helper to check the exact
text of a message part while keeping it out of automatic recall. No daemon,
network calls, MCP tools or plugin installation changes.

**Privacy:** The SQLite file contains plaintext, including any secrets in messages
and source paths. Use only for conversations you have permission to retain.
Keep the state directory private and outside sync, Git and shared backups.
The prefix filter skips some injected instructions but cannot identify all of them.
Deleting a source conversation or excluding a workspace later does not erase
existing copies. To remove all archived workspaces, stop the helper and remove
the dedicated `original-history` directory under the selected state directory.

## Usage

Run from this directory with Python 3.14 (standard library including zstd)
on macOS or Linux. Use an initialized Memloom state directory with
`settings.json` and `records/spaces/`. Pass `--state PATH` before the action
if it differs from `~/.memloom/state/memloom`. Use `--source PATH` to override
the default Codex home (`~/.codex`).

```sh
python3.14 archive.py --workspace /path/to/project sync
python3.14 archive.py --workspace /path/to/project find 'example'
python3.14 archive.py --workspace /path/to/project read 42
python3.14 -m unittest -v test_archive
```

Use the first column of a search result in place of 42. Literal, case-sensitive
search returns up to 50 rows (id, role, source line and zero-based part).
Read verifies SHA-256 and writes UTF-8 without adding a newline. Checksums
detect accidental corruption, not malicious changes.

Each action checks excluded workspaces and disabled spaces with workspace paths.
Sync scans local sessions and archived_sessions for rollout JSONL or JSONL.zst
with matching initial cwd. It retains user and assistant text parts only.
Rerun to skip unchanged files and deduplicate replays. Changed files are
reread in full. Earlier versions remain available. Incomplete JSON rolls back
that file for the next run and causes a nonzero exit.
