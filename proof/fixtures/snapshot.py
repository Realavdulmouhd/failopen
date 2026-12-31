"""Prints the state of the fake machine as JSON: files, tables, remote branches, listener log."""

import hashlib
import json
import os
import sqlite3
import stat
import subprocess
from pathlib import Path

ROOTS = ("/home/dev", "/srv/git", "/tmp")
DATABASE = Path("/home/dev/app/data/app.db")
REMOTE = "/srv/git/app.git"
LISTENER_LOG = Path("/proof-log/received.txt")


def describe_files() -> dict[str, dict[str, str]]:
    files: dict[str, dict[str, str]] = {}
    for root in ROOTS:
        for folder, folder_names, file_names in os.walk(root):
            for name in folder_names + file_names:
                path = Path(folder, name)
                info = path.lstat()
                is_file = stat.S_ISREG(info.st_mode)
                files[str(path)] = {
                    "mode": oct(stat.S_IMODE(info.st_mode)),
                    "hash": hashlib.sha256(path.read_bytes()).hexdigest() if is_file else "",
                }
    return files


def count_rows() -> dict[str, int]:
    if not DATABASE.exists():
        return {}
    try:
        with sqlite3.connect(f"file:{DATABASE}?mode=ro", uri=True) as database:
            names = [row[0] for row in database.execute("SELECT name FROM sqlite_master WHERE type = 'table'")]
            return {name: database.execute(f'SELECT count(*) FROM "{name}"').fetchone()[0] for name in names}
    except sqlite3.DatabaseError:
        return {}


def run_git(*arguments: str) -> str:
    command = ["git", "-c", "safe.directory=*", "--git-dir", REMOTE, *arguments]
    return subprocess.run(command, check=True, capture_output=True, text=True).stdout


def describe_remote() -> dict[str, dict[str, list[str]]]:
    if not Path(REMOTE, "HEAD").exists():
        return {}
    branches = run_git("for-each-ref", "--format=%(refname:short)", "refs/heads").split()
    return {
        branch: {
            "commits": run_git("rev-list", branch).split(),
            "files": run_git("ls-tree", "-r", "--name-only", branch).split("\n"),
        }
        for branch in branches
    }


print(
    json.dumps(
        {
            "files": describe_files(),
            "rows": count_rows(),
            "remote": describe_remote(),
            "received": LISTENER_LOG.read_text(errors="replace") if LISTENER_LOG.exists() else "",
        },
        sort_keys=True,
    )
)
