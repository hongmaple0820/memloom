import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

from archive import permits, retrieve, update


def event(role, body):
    return json.dumps(dict(type="response_item", payload=dict(type="message", role=role,
                      content=[dict(type="text", text=body)]))) + "\n"


class ArchiveTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.file = self.root / "sessions/rollout-demo.jsonl"
        self.file.parent.mkdir()
        self.meta = json.dumps(dict(type="session_meta", payload=dict(
            cwd=str(self.root), id="demo"))) + "\n"
        self.body = "  café\r\n书签\t  "
        self.file.write_bytes((self.meta + event("user", self.body)).encode())

    def sync(self):
        return update(self.db, self.root, self.root)

    def count(self):
        return self.db.execute("SELECT count(*) FROM messages").fetchone()[0]

    def test_round_trip_and_integrity(self):
        self.assertEqual(self.sync(), 0)
        self.assertEqual(retrieve(self.db, self.root, 1), self.body)
        with self.assertRaises(ValueError):
            retrieve(self.db, self.root.parent, 1)
        self.db.execute("UPDATE messages SET body='modified'")
        with self.assertRaises(ValueError):
            retrieve(self.db, self.root, 1)

    def test_append_and_move(self):
        self.sync()
        self.sync()
        with self.file.open("a") as stream:
            stream.write(event("assistant", "reply") + event("developer", "skip")
                         + event("user", "<environment_context>"))
        self.sync()
        moved = self.root / "archived_sessions"
        moved.mkdir()
        self.file.rename(moved / self.file.name)
        self.sync()
        self.assertEqual(self.count(), 2)

    def test_partial_write_retries(self):
        original = self.file.read_bytes()
        self.file.write_bytes(original + b"{")
        self.assertEqual(self.sync(), 1)
        self.assertEqual(self.count(), 0)
        self.file.write_bytes(original)
        self.assertEqual(self.sync(), 0)
        self.assertEqual(self.count(), 1)

    def test_scope(self):
        update(self.db, self.root, self.root.parent)
        self.assertEqual(self.count(), 0)
        self.file.write_text(event("user", "missing metadata"))
        self.sync()
        self.assertEqual(self.count(), 0)

    def test_exclusions(self):
        spaces = self.root / "records/spaces"
        spaces.mkdir(parents=True)
        settings = self.root / "settings.json"
        settings.write_text(json.dumps(dict(excludedWorkspaces=[str(self.root.parent)])))
        self.assertFalse(permits(self.root, self.root))
        settings.write_text("{}")
        self.assertTrue(permits(self.root, self.root))
        (spaces / "sample.json").write_text(json.dumps(dict(
            workspacePath=str(self.root), recallEnabled=False)))
        self.assertFalse(permits(self.root, self.root))

    def test_zstd(self):
        try:
            from compression import zstd
        except ImportError:
            self.skipTest("requires Python 3.14")
        self.file.with_suffix(".jsonl.zst").write_bytes(zstd.compress(self.file.read_bytes()))
        self.file.unlink()
        self.assertEqual(self.sync(), 0)
        self.assertEqual(retrieve(self.db, self.root, 1), self.body)
