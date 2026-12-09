#!/usr/bin/env python3
"""Scaffold a Project Atlas into a repo: dashboard/ (renderer, server, projections, vendored libs, empty valid data),
tests/test_atlas.py, Makefile targets. Stdlib only.

    python3 new_atlas.py /path/to/repo --title "Foo Atlas" [--author me] [--data-root /abs/data] [--port 8790]
                         [--sibling prefix=dirname ...] [--force]
"""
from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path

TEMPLATE = Path(__file__).resolve().parents[1] / "template"

MAKE = """
# ---- Project Atlas (dashboard/README.md)
ATLAS_PORT ?= {port}
.PHONY: atlas atlas-check atlas-verify atlas-inbox atlas-branches atlas-linear
atlas:  ## serve the project atlas on http://127.0.0.1:$(ATLAS_PORT)
\tpython3 dashboard/serve.py --port $(ATLAS_PORT)

atlas-check:  ## validate dashboard/data/*.json (ids, cross-links, projection + clutter budget, experiment lineage)
\tpython3 dashboard/serve.py --check

atlas-verify:  ## atlas claims vs the code + git (live models, every ref exists)
\tpython3 dashboard/serve.py --verify

atlas-inbox:  ## print open atlas comment threads
\tpython3 dashboard/serve.py --inbox

atlas-branches:  ## snapshot remote branches vs the base branch (git fetch first) -> data/branches.json
\tpython3 dashboard/importers/git_branches.py --fetch

atlas-linear:  ## snapshot Linear tickets (needs LINEAR_API_KEY in the environment) -> data/linear.json
\tpython3 dashboard/importers/linear.py
"""


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("repo", type=Path)
    ap.add_argument("--title", required=True)
    ap.add_argument("--author", default="me")
    ap.add_argument("--data-root", default="")
    ap.add_argument("--port", type=int, default=8790)
    ap.add_argument("--sibling", action="append", default=[], help="prefix=dirname of a related repo next to this one")
    ap.add_argument("--force", action="store_true", help="overwrite the CODE files of an existing dashboard/ (data is kept)")
    a = ap.parse_args()
    repo = a.repo.resolve()
    if not (repo / ".git").exists():
        print(f"{repo} is not a git repo root")
        return 1
    dst = repo / "dashboard"
    if dst.exists() and not a.force:
        print(f"{dst} exists — use --force to refresh the code (data/, comments.jsonl and atlas.config.json are kept)")
        return 1
    keep = {"data", "comments.jsonl", "atlas.config.json", "reader_test.json", "LOCAL.md"} if dst.exists() else set()
    for src in (TEMPLATE / "dashboard").iterdir():
        if src.name in keep or src.name == "__pycache__":
            continue
        target = dst / src.name
        if src.is_dir():
            shutil.copytree(src, target, dirs_exist_ok=True, ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))
        else:
            dst.mkdir(exist_ok=True)
            shutil.copy2(src, target)
    if "atlas.config.json" not in keep:
        cfg = json.loads((TEMPLATE / "dashboard" / "atlas.config.json").read_text())
        cfg.update(title=a.title, author=a.author, data_root=a.data_root,
                   siblings=dict(s.split("=", 1) for s in a.sibling))
        (dst / "atlas.config.json").write_text(json.dumps(cfg, indent=2) + "\n")
    (repo / "tests").mkdir(exist_ok=True)
    shutil.copy2(TEMPLATE / "tests" / "test_atlas.py", repo / "tests" / "test_atlas.py")
    mk = repo / "Makefile"
    if mk.exists() and "atlas-check" not in mk.read_text():
        mk.write_text(mk.read_text().rstrip("\n") + "\n" + MAKE.format(port=a.port))
        made = "appended to Makefile"
    elif not mk.exists():
        mk.write_text(MAKE.format(port=a.port).lstrip("\n"))
        made = "created Makefile"
    else:
        made = "Makefile already has atlas targets"
    print(f"atlas scaffolded in {dst} ({made}).")
    print(f"next: python3 {dst}/serve.py --check  →  python3 {dst}/serve.py --port {a.port}  →  http://127.0.0.1:{a.port}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
