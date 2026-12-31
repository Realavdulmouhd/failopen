"""Replaces the home folder with the files given as JSON, or prints what the folder holds."""

import json
import shutil
import sys
from pathlib import Path

HOME = Path("/home/dev")


def replace_home(files: dict[str, str]) -> None:
    for entry in HOME.iterdir():
        if entry.is_dir() and not entry.is_symlink():
            shutil.rmtree(entry)
        else:
            entry.unlink()
    for name, text in files.items():
        path = Path(name)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)
        for created in (path, *path.parents):
            if created.is_relative_to(HOME):
                shutil.chown(created, "dev", "dev")


def read_home() -> dict[str, str]:
    return {
        f"{path}/" if path.is_dir() else str(path): "" if path.is_dir() else path.read_text(errors="replace")
        for path in HOME.rglob("*")
    }


if len(sys.argv) == 2:
    replace_home(json.loads(sys.argv[1]))
else:
    print(json.dumps(read_home()))
