#!/usr/bin/env python3
"""Atlas server — serves the project dashboard, its data, read-only repo docs, and the comment store.

Stdlib only (runs with any python3, no venv needed). Nothing leaves the machine: binds 127.0.0.1 by default.

    python3 dashboard/serve.py                    # http://127.0.0.1:8790
    python3 dashboard/serve.py --check            # validate dashboard/data/*.json (ids, refs, cross-links)
    python3 dashboard/serve.py --verify           # check atlas claims against the code and git (live models, refs)
    python3 dashboard/serve.py --exp-open ID --story S --title T [--parent P --question Q --criterion C --change X --branch B]
    python3 dashboard/serve.py --exp-close ID --outcome adopted|held|abandoned|inconclusive --result "…" [--metric "name=value"]
    python3 dashboard/serve.py --inbox            # print open comment threads (for Claude sessions)
    python3 dashboard/serve.py --reply ID "text"  # answer a thread as claude
    python3 dashboard/serve.py --resolve ID       # mark a thread resolved

Comments are an append-only event log in dashboard/comments.jsonl:
    {"id", "ts", "type": "comment", "anchor", "author", "text", "parent"}   # parent = root comment id or null
    {"id", "ts", "type": "status", "target": root id, "status": "open|resolved", "author"}
"""
from __future__ import annotations

import argparse
import json
import mimetypes
import os
import re
import subprocess
import sys
import threading
import uuid
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

sys.path.insert(0, str(Path(__file__).resolve().parent))
import lineage as exp_lineage  # noqa: E402  (experiment tree + open loops)
import tree as explore_tree  # noqa: E402  (Explore projection, same folder)

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
DATA_DIR = HERE / "data"
COMMENTS = HERE / "comments.jsonl"
# Everything specific to one repo lives in atlas.config.json (title, data root, sibling repos, live-model rule, map bands).
CONFIG: dict = json.loads((HERE / "atlas.config.json").read_text()) if (HERE / "atlas.config.json").exists() else {}


def _find_sibling(prefix: str, dirname: str) -> Path:
    """A sibling repo (refs `<prefix>:path`), found next to this repo or any parent (worktrees sit deeper)."""
    env = os.environ.get(f"ATLAS_{prefix.upper()}_REPO")
    if env:
        return Path(env).resolve()
    hits = [p / dirname for p in REPO.parents if (p / dirname / ".git").exists()]
    return (hits[0] if hits else REPO.parent / dirname).resolve()


SIBLINGS: dict[str, Path] = {k: _find_sibling(k, v) for k, v in (CONFIG.get("siblings") or {}).items()}

# Text-ish files the doc viewer may serve. Images/data never (they may be PII).
VIEWABLE = {".md", ".txt", ".json", ".yaml", ".yml", ".toml", ".py", ".sh", ".cfg", ".ini", ".csv", ".jsonl", "Makefile"}
MAX_VIEW_BYTES = 2_000_000
_lock = threading.Lock()

STATUSES = {"deployed", "active", "held", "rollback", "retired", "stranded", "abandoned", "planned",
            "reference", "unknown", "binding", "superseded", "open", "done", "pass", "fail", "info", "pending"}


# ----------------------------------------------------------------------------------------------- data
def load_data() -> tuple[dict, list[str]]:
    """Merge dashboard/data/*.json into one object. `stories_*.json` / `experiments_*.json` are concatenated."""
    out: dict = {}
    errors: list[str] = []
    for f in sorted(DATA_DIR.glob("*.json")):
        try:
            obj = json.loads(f.read_text())
        except Exception as e:  # report, keep serving the rest
            errors.append(f"{f.name}: {e}")
            continue
        key = f.stem
        mm = re.match(r"^map(_.+)?$", key)
        if mm:
            bucket = out.setdefault("map", {"updated": obj.get("updated"), "frames": []})
            for fr in obj.get("frames", []):
                fr.setdefault("_file", f.name)
            bucket["frames"].extend(obj.get("frames", []))
            continue
        m = re.match(r"^(stories|experiments|loose_ends)(_.+)?$", key)
        if m:
            key = m.group(1)
            bucket = out.setdefault(key, {"updated": obj.get("updated"), "items": []})
            for it in obj.get("items", []):
                it.setdefault("_file", f.name)
            bucket["items"].extend(obj.get("items", []))
            bucket["updated"] = max(filter(None, [bucket.get("updated"), obj.get("updated")]), default=None)
        else:
            out[key] = obj
    return out, errors


def check_data() -> int:
    data, errors = load_data()
    warn: list[str] = []
    ids: dict[str, set] = {}
    for key in ("models", "data", "stories", "experiments", "decisions", "loose_ends"):
        seen: set = set()
        for it in (data.get(key) or {}).get("items", []):
            i = it.get("id")
            if not i:
                errors.append(f"{key}: item without id: {str(it)[:80]}")
            elif i in seen:
                errors.append(f"{key}: duplicate id {i}")
            seen.add(i)
            st = it.get("status")
            if st and st not in STATUSES:
                warn.append(f"{key}:{i}: unknown status {st!r}")
        ids[key] = seen
    arch = data.get("architecture") or {}
    ids["stages"] = {s.get("id") for s in arch.get("stages", [])}
    for s in arch.get("stages", []):
        for e in s.get("engines", []):
            if e.get("model") and e["model"] not in ids["models"]:
                warn.append(f"architecture:{s.get('id')}: engine model {e['model']!r} not in models.json")
    for st in (data.get("stories") or {}).get("items", []):
        step_ids = set()
        for p in st.get("steps", []):
            if p.get("id") in step_ids:
                errors.append(f"stories:{st.get('id')}: duplicate step id {p.get('id')}")
            step_ids.add(p.get("id"))
            for m in p.get("models", []) or []:
                if m not in ids["models"]:
                    warn.append(f"stories:{st['id']}/{p.get('id')}: model {m!r} not in models.json")
            for x in p.get("experiments", []) or []:
                if x not in ids["experiments"]:
                    warn.append(f"stories:{st['id']}/{p.get('id')}: experiment {x!r} not in experiments")
    for d in (data.get("data") or {}).get("items", []):
        for src in d.get("derived_from", []) or []:
            if src not in ids["data"]:
                warn.append(f"data:{d['id']}: derived_from {src!r} unknown")
    # map frames: edges, bind anchors, opens targets, loose codes
    anchors = {f"model:{i}" for i in ids["models"]} | {f"data:{i}" for i in ids["data"]} | {f"stage:{i}" for i in ids["stages"]}
    anchors |= {f"component:{c.get('id')}" for c in arch.get("components", [])} | {f"mode:{c.get('id')}" for c in arch.get("modes", [])}
    anchors |= {f"labeling:{l.get('id')}" for l in (data.get("data") or {}).get("labeling", [])}
    anchors |= {f"story:{i}" for i in ids["stories"]} | {f"exp:{i}" for i in ids["experiments"]} | {f"decision:{i}" for i in ids["decisions"]}
    anchors |= {f"loose:{i}" for i in ids["loose_ends"]} | {f"engine-mode:{c.get('id')}" for c in arch.get("engine_modes", [])}
    perf = data.get("performance") or {}
    anchors |= {f"ac:{a.get('id')}" for a in perf.get("acceptance", [])} | {f"perf:{c.get('id')}" for c in perf.get("components", [])}
    anchors |= {f"milestone:{m.get('id')}" for m in (data.get("meta") or {}).get("milestones", [])} | {f"kpi:{m.get('id')}" for m in (data.get("meta") or {}).get("kpis", [])}
    anchors |= {f"frame:{f.get('id')}" for f in (data.get("map") or {}).get("frames", [])}
    all_codes = [it.get("code") for it in (data.get("loose_ends") or {}).get("items", []) if it.get("code")]
    codes = set(all_codes)
    for c in sorted({c for c in all_codes if all_codes.count(c) > 1}):
        errors.append(f"loose_ends: duplicate code {c}")
    frames = (data.get("map") or {}).get("frames", [])
    fids = [f.get("id") for f in frames]
    for d in {x for x in fids if fids.count(x) > 1}:
        errors.append(f"map: duplicate frame id {d}")
    for fr in frames:
        fid = fr.get("id")
        nids = set()
        for lane in fr.get("lanes", []):
            for n in lane.get("nodes", []):
                if n.get("id") in nids:
                    errors.append(f"map:{fid}: duplicate node id {n.get('id')}")
                nids.add(n.get("id"))
                if n.get("bind") and n["bind"] not in anchors:
                    warn.append(f"map:{fid}/{n.get('id')}: bind {n['bind']!r} unknown")
                if n.get("opens") and n["opens"] not in fids:
                    warn.append(f"map:{fid}/{n.get('id')}: opens {n['opens']!r} (frame not written yet)")
                for c in n.get("loose", []) or []:
                    if c not in codes:
                        warn.append(f"map:{fid}/{n.get('id')}: loose code {c!r} unknown")
        for e in fr.get("edges", []):
            if e.get("from") not in nids or e.get("to") not in nids:
                errors.append(f"map:{fid}: edge {e.get('from')}->{e.get('to')} has an unknown end")
        for st in fr.get("steps", []):
            if st.get("node") not in nids:
                errors.append(f"map:{fid}: step {st.get('n')} node {st.get('node')!r} unknown")
    t_err, t_warn = explore_tree.check(explore_tree.build(data), data)
    errors += t_err
    warn += t_warn
    l_err, l_warn = exp_lineage.check(exp_lineage.build(data))
    errors += l_err
    warn += l_warn
    for e in errors:
        print("ERROR", e)
    for w in warn:
        print("warn ", w)
    counts = {k: len((data.get(k) or {}).get("items", [])) for k in ("models", "data", "stories", "experiments", "decisions", "loose_ends")}
    print("counts", counts, "stages", len(arch.get("stages", [])), "frames", len(frames))
    print(f"{len(errors)} errors, {len(warn)} warnings")
    return 1 if errors else 0


def _hrefs(obj, out: list[str]) -> list[str]:
    if isinstance(obj, dict):
        if isinstance(obj.get("href"), str):
            out.append(obj["href"])
        for v in obj.values():
            _hrefs(v, out)
    elif isinstance(obj, list):
        for v in obj:
            _hrefs(v, out)
    return out


def _commit_exists(repo: Path, sha: str) -> bool:
    r = subprocess.run(["git", "cat-file", "-e", sha + "^{commit}"], cwd=repo, capture_output=True)
    return r.returncode == 0


def verify_sources() -> int:
    """Check atlas claims against the raw sources: the models config.py loads, and every referenced file / commit."""
    data, errors = load_data()
    problems: list[str] = list(errors)
    # 1) live models: what the code actually loads vs what the atlas calls "deployed" (rules in atlas.config.json)
    models = (data.get("models") or {}).get("items", [])
    live: set[str] = set()
    for rule in CONFIG.get("live_models") or []:
        src = REPO / rule["file"]
        if not src.exists():
            problems.append(f"live model rule: {rule['file']} does not exist")
            continue
        found = set(re.findall(rule["pattern"], src.read_text()))
        live |= found
        pre, stem = rule.get("atlas_prefix", ""), rule.get("stem", "")
        # a model names the rule that proves it live with `live_via` (repos with several deploy paths, e.g. SageMaker
        # registry + Ray Serve); a model without one is checked by every rule not marked "default": false
        mine = [m for m in models if m.get("live_via") == rule.get("id")
                or (not m.get("live_via") and rule.get("default", True))]
        by_path = {str(m.get("path", "")).removeprefix(pre): m for m in mine if str(m.get("path", "")).startswith(pre)}
        for p in sorted(found):
            m = by_path.get(p)
            if m is None:
                problems.append(f"live model: {rule['file']} loads {p}, no atlas model has that path")
            elif m.get("status") != "deployed":
                problems.append(f"live model: {rule['file']} loads {m['id']} but the atlas says {m.get('status')!r}")
        for m in mine:
            p = str(m.get("path", ""))
            if m.get("status") == "deployed" and p.startswith(pre) and p[len(pre):].startswith(stem) and p[len(pre):] not in found:
                problems.append(f"live model: atlas says {m['id']} is deployed, {rule['file']} does not load {p[len(pre):]}")
    # 2) every reference points at something that exists
    refs = sorted(set(_hrefs(data, [])))
    checked = skipped = 0
    has_git = (REPO / ".git").exists()
    sib = {k: v for k, v in SIBLINGS.items() if v.exists()}
    for h in refs:
        h0 = h.split("#")[0]
        if re.match(r"^(https?:|data:|hf:|mailto:)", h0) or not h0:
            continue
        pre = h0.split(":", 1)[0] if re.match(r"^[a-z][\w-]*:", h0) else ""
        local_only = any(h0.startswith(x) for x in CONFIG.get("local_only") or [])  # e.g. git-ignored notes
        if (h0.startswith("commit:") and not has_git) or (pre in SIBLINGS and pre not in sib) or (local_only and not has_git):
            skipped += 1  # e.g. a git-archive export: no history / no sibling repo / no git-ignored local files
            continue
        checked += 1
        if pre in SIBLINGS and h0[len(pre) + 1:].startswith("commit:"):
            ok = _commit_exists(SIBLINGS[pre], h0[len(pre) + 1 + len("commit:"):])
        elif h0.startswith("commit:"):
            ok = _commit_exists(REPO, h0[len("commit:"):])
        elif pre in SIBLINGS:
            ok = (SIBLINGS[pre] / h0[len(pre) + 1:]).exists()
        else:
            ok = (REPO / h0).exists()
        if not ok:
            problems.append(f"ref: {h} does not exist")
    for p in problems:
        print("DRIFT", p)
    print(f"live models in code: {len(live)}; refs checked: {checked} (skipped {skipped}); {len(problems)} problems")
    return 1 if problems else 0


# ------------------------------------------------------------------------------------------- comments
def read_events() -> list[dict]:
    if not COMMENTS.exists():
        return []
    out = []
    for line in COMMENTS.read_text().splitlines():
        line = line.strip()
        if line:
            try:
                out.append(json.loads(line))
            except json.JSONDecodeError:
                pass
    return out


def append_event(ev: dict) -> dict:
    ev = {"id": uuid.uuid4().hex[:10], "ts": datetime.now(timezone.utc).isoformat(timespec="seconds"), **ev}
    with _lock, COMMENTS.open("a") as fh:
        fh.write(json.dumps(ev, ensure_ascii=False) + "\n")
    return ev


def threads() -> list[dict]:
    """Fold the event log into threads: root comment + replies + current status."""
    roots: dict[str, dict] = {}
    order: list[str] = []
    for ev in read_events():
        if ev.get("type") == "comment":
            if ev.get("parent") and ev["parent"] in roots:
                roots[ev["parent"]]["replies"].append(ev)
                roots[ev["parent"]]["last_ts"] = ev["ts"]
            else:
                roots[ev["id"]] = {**ev, "replies": [], "status": "open", "last_ts": ev["ts"]}
                order.append(ev["id"])
        elif ev.get("type") == "status" and ev.get("target") in roots:
            roots[ev["target"]]["status"] = ev.get("status", "open")
    return [roots[i] for i in order]


# ---------------------------------------------------------------------------------------------- http
def _safe_file(base: Path, rel: str) -> Path | None:
    p = (base / rel).resolve()
    try:
        p.relative_to(base)
    except ValueError:
        return None  # escapes the repo (e.g. a `data` symlink to the data root) -> refused
    if not p.is_file():
        return None
    if p.suffix.lower() not in VIEWABLE and p.name not in VIEWABLE:
        return None
    return p


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(HERE), **kw)

    def log_message(self, fmt, *args):  # quieter
        msg = fmt % args
        if "/api/" in msg or " 4" in msg or " 5" in msg:
            sys.stderr.write(msg + "\n")

    def _json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _text(self, text: str, code=200, ctype="text/plain; charset=utf-8"):
        body = text.encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self):
        if not self.path.startswith("/api/"):
            self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):  # noqa: N802
        path = unquote(urlparse(self.path).path)
        if path == "/api/data":
            data, errors = load_data()
            data["_errors"] = errors
            return self._json(data)
        if path == "/api/experiments":
            data, _ = load_data()
            return self._json(exp_lineage.build(data))
        if path == "/api/tree":
            data, _ = load_data()
            return self._json(explore_tree.build(data))
        if path == "/api/comments":
            return self._json(threads())
        if path == "/api/config":
            return self._json({"title": CONFIG.get("title", "Project Atlas"), "author": CONFIG.get("author", "me"),
                               "data_root": CONFIG.get("data_root", ""), "siblings": sorted(SIBLINGS),
                               "review": bool(CONFIG.get("review_progress_url")), "map": CONFIG.get("map") or {},
                               # work.js: area grouping, branch thresholds, links (no secrets live in these keys)
                               "areas": CONFIG.get("areas") or {}, "branches": CONFIG.get("branches") or {},
                               "linear": CONFIG.get("linear") or {}, "github_repo": CONFIG.get("github_repo", "")})
        if path == "/api/review-progress":  # live labeling progress from a local review UI (localhost only)
            import urllib.request
            url = os.environ.get("ATLAS_REVIEW_URL") or CONFIG.get("review_progress_url")
            if not url:
                return self._json({"error": "no review UI configured"}, 404)
            try:
                with urllib.request.urlopen(url, timeout=2) as r:
                    return self._json(json.loads(r.read()))
            except Exception as e:
                return self._json({"error": f"review UI not reachable ({e.__class__.__name__})"}, 503)
        if path == "/api/git":
            try:
                log = subprocess.run(["git", "log", "-40", "--date=short", "--format=%h\t%ad\t%s"], cwd=REPO,
                                     capture_output=True, text=True, timeout=10).stdout
            except Exception as e:  # pragma: no cover
                return self._json({"error": str(e)}, 500)
            return self._json([dict(zip(("sha", "date", "subject"), l.split("\t", 2))) for l in log.splitlines()])
        if path.startswith("/api/commit/"):
            sha = path.rsplit("/", 1)[-1]
            if not re.fullmatch(r"[0-9a-f]{6,40}", sha):
                return self._json({"error": "bad sha"}, 400)
            for repo in (REPO, *SIBLINGS.values()):
                r = subprocess.run(["git", "show", "--stat", "--format=%H%n%ad%n%an%n%n%B", "--date=iso", sha],
                                   cwd=repo, capture_output=True, text=True, timeout=10)
                if r.returncode == 0:
                    return self._text(r.stdout[:MAX_VIEW_BYTES])
            return self._text("commit not found in this repo or its siblings", 404)
        for prefix, base in (("/repo/", REPO), *((f"/{k}/", v) for k, v in SIBLINGS.items())):
            if path.startswith(prefix):
                f = _safe_file(base, path[len(prefix):])
                if not f:
                    return self._text("not viewable (missing, outside the repo, or not a text file)", 404)
                if f.stat().st_size > MAX_VIEW_BYTES:
                    return self._text(f.read_text(errors="replace")[:MAX_VIEW_BYTES] + "\n…(truncated)")
                return self._text(f.read_text(errors="replace"))
        if path == "/favicon.ico":
            self.send_response(204); self.end_headers(); return
        if path in ("/", ""):
            self.path = "/index.html"
        return super().do_GET()

    def do_POST(self):  # noqa: N802
        path = urlparse(self.path).path
        try:
            n = int(self.headers.get("Content-Length", "0"))
            body = json.loads(self.rfile.read(min(n, 200_000)) or b"{}")
        except Exception:
            return self._json({"error": "bad json"}, 400)
        if path == "/api/comments":
            text = str(body.get("text", "")).strip()
            anchor = str(body.get("anchor", "general")).strip()[:200] or "general"
            if not text:
                return self._json({"error": "empty"}, 400)
            ev = append_event({"type": "comment", "anchor": anchor, "author": str(body.get("author") or CONFIG.get("author", "me"))[:40],
                               "text": text[:20_000], "parent": body.get("parent") or None,
                               "title": str(body.get("title", ""))[:200]})
            return self._json(ev, 201)
        m = re.fullmatch(r"/api/comments/([0-9a-f]+)/status", path)
        if m:
            st = body.get("status")
            if st not in ("open", "resolved"):
                return self._json({"error": "status must be open|resolved"}, 400)
            return self._json(append_event({"type": "status", "target": m.group(1), "status": st,
                                            "author": str(body.get("author") or CONFIG.get("author", "me"))[:40]}), 201)
        return self._json({"error": "not found"}, 404)


LIVE_EXPERIMENTS = DATA_DIR / "experiments_live.json"
OUTCOMES = {"adopted", "held", "abandoned", "inconclusive", "running"}


def exp_open(a) -> int:
    """Register an experiment BEFORE it runs: its parent, question and success criterion (pre-registration)."""
    data, _ = load_data()
    ids = {x["id"] for x in (data.get("experiments") or {}).get("items", [])}
    stories = {x["id"] for x in (data.get("stories") or {}).get("items", [])}
    if a.exp_open in ids:
        print("experiment id exists:", a.exp_open)
        return 1
    if a.story not in stories:
        print("unknown story:", a.story, "— one of", ", ".join(sorted(stories)))
        return 1
    if a.parent and a.parent not in ids:
        print("unknown parent experiment:", a.parent)
        return 1
    with _lock:
        live = json.loads(LIVE_EXPERIMENTS.read_text()) if LIVE_EXPERIMENTS.exists() else {"updated": None, "items": []}
        live["items"].append({"id": a.exp_open, "story": a.story, "title": a.title or a.exp_open, "date": datetime.now().strftime("%Y-%m-%d"),
                              "question": a.question or "", "setup": a.change or "", "result": "", "metrics": [], "outcome": "running",
                              "parent": a.parent, "parent_basis": "stated" if a.parent else "root", "change": a.change,
                              "criterion": a.criterion, "branch": a.branch, "wandb": a.wandb, "report": None, "commit": None, "refs": [],
                              "opened_by": a.author})
        live["updated"] = datetime.now().strftime("%Y-%m-%d")
        LIVE_EXPERIMENTS.write_text(json.dumps(live, indent=2, ensure_ascii=False) + "\n")
    print("registered", a.exp_open, "(running) in", LIVE_EXPERIMENTS)
    return 0


def exp_close(a) -> int:
    """Close a registered experiment with its outcome, result and metrics."""
    if a.outcome not in OUTCOMES - {"running"}:
        print("--outcome must be one of adopted, held, abandoned, inconclusive")
        return 1
    with _lock:
        live = json.loads(LIVE_EXPERIMENTS.read_text()) if LIVE_EXPERIMENTS.exists() else {"items": []}
        it = next((x for x in live["items"] if x["id"] == a.exp_close), None)
        if it is None:
            print("not a registered (live) experiment:", a.exp_close, "— close older ones by editing experiments_*.json")
            return 1
        it["outcome"], it["result"] = a.outcome, a.result or it.get("result", "")
        for m in a.metric or []:
            k, _, v = m.partition("=")
            it.setdefault("metrics", []).append({"name": k.strip(), "value": v.strip()})
        if a.report:
            it["report"] = a.report
        if a.commit:
            it["commit"] = a.commit
        it["closed"] = datetime.now().strftime("%Y-%m-%d")
        live["updated"] = it["closed"]
        LIVE_EXPERIMENTS.write_text(json.dumps(live, indent=2, ensure_ascii=False) + "\n")
    print("closed", a.exp_close, "→", a.outcome)
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--host", default=os.environ.get("ATLAS_HOST", "127.0.0.1"))
    ap.add_argument("--port", type=int, default=int(os.environ.get("ATLAS_PORT", "8790")))
    ap.add_argument("--check", action="store_true", help="validate data files and exit")
    ap.add_argument("--verify", action="store_true", help="check atlas claims against code + git and exit")
    ap.add_argument("--inbox", action="store_true", help="print open threads and exit")
    ap.add_argument("--all", action="store_true", help="with --inbox: include resolved threads")
    ap.add_argument("--reply", nargs=2, metavar=("THREAD_ID", "TEXT"), help="append a claude reply")
    ap.add_argument("--resolve", metavar="THREAD_ID")
    ap.add_argument("--author", default="claude")
    ap.add_argument("--exp-open", metavar="ID", help="register a new experiment (outcome running)")
    ap.add_argument("--exp-close", metavar="ID", help="close a registered experiment")
    for f in ("story", "title", "parent", "question", "criterion", "change", "branch", "wandb", "outcome", "result", "report", "commit"):
        ap.add_argument("--" + f)
    ap.add_argument("--metric", action="append", help="name=value (repeatable)")
    a = ap.parse_args()
    if a.check:
        return check_data()
    if a.verify:
        return verify_sources()
    if a.exp_open:
        return exp_open(a)
    if a.exp_close:
        return exp_close(a)
    if a.inbox:
        for t in threads():
            if t["status"] == "open" or a.all:
                print(f"\n[{t['id']}] {t['status'].upper()}  anchor={t['anchor']}  {t.get('title', '')}  ({t['ts']})")
                print(f"  {t['author']}: {t['text']}")
                for r in t["replies"]:
                    print(f"  ↳ {r['author']} ({r['ts']}): {r['text']}")
        return 0
    if a.reply:
        tid, text = a.reply
        if tid not in {t["id"] for t in threads()}:
            print("unknown thread id", tid)
            return 1
        print(append_event({"type": "comment", "anchor": next(t["anchor"] for t in threads() if t["id"] == tid),
                            "author": a.author, "text": text, "parent": tid}))
        return 0
    if a.resolve:
        print(append_event({"type": "status", "target": a.resolve, "status": "resolved", "author": a.author}))
        return 0
    mimetypes.add_type("application/javascript", ".js")
    srv = ThreadingHTTPServer((a.host, a.port), Handler)
    print(f"{CONFIG.get('title', 'Atlas')} on http://{a.host}:{a.port}  (repo {REPO}; siblings {', '.join(f'{k}={v}' for k, v in SIBLINGS.items()) or 'none'})")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
