# Project Atlas — dashboard + mind map + architecture map + experiment tree

```bash
make atlas            # http://127.0.0.1:8790   (stdlib python3 only; no venv, no network)
make atlas-check      # validate data/*.json: ids, cross-links, Explore projection + clutter budget, experiment lineage
make atlas-verify     # atlas claims vs the code + git: live models (atlas.config.json live_models), every ref exists
make atlas-inbox      # open comment threads (the user talks to Claude by commenting on any item)
```

Repo specifics live in **`atlas.config.json`**: title, author, `data_root` (data outside git; `data:` refs copy paths only),
`siblings` (`{"prefix": "dirname"}` — other repos referenced as `prefix:path`), `review_progress_url` (optional live
labeling progress), `local_only` (ref prefixes of git-ignored local files — skipped by `--verify` outside a git checkout), `live_models` (regex rules that read which model files the code loads → `--verify`), and the Map's
`bands` / `area_order`. Content lives in `data/*.json` (schema: `SCHEMA.md`); the page is a generic renderer — edit JSON, never HTML.

Tabs: Overview · **Work map** (by area: live · in flight · next · blocked/open · shipped) · **Branches** · **Tickets** (Linear) · **Map** (layered frames: whole system → one frame per area "the life of one X" → opened-up drill-downs;
walk-throughs; click a box for its flows + arrows to the same thing elsewhere; click an arrow label for details) ·
**Explore** (one nested live graph: double-click a box to open it in place; rolled-up arrows; ⚠ ◷ ⚖ ✖ badges; lenses
plan ahead / not pursued) · Pipeline · Mind map · Stories · Models · Data · Performance · **Experiments** (⑂ tree of
branched experiments per arm · ▦ effort + open loops + frontiers · ☰ table) · Decisions · Loose ends · Comments.

Register every experiment before it runs; close it when it ends:
```bash
python3 dashboard/serve.py --exp-open ID --story S --parent P --title T --question Q --criterion "rule" --change "what differs"
python3 dashboard/serve.py --exp-close ID --outcome adopted|held|abandoned|inconclusive --result "…" --metric name=value
```
Comments: `make atlas-inbox`, answer with `python3 dashboard/serve.py --reply <id> "…"`, resolve with `--resolve <id>`.
Privacy: binds 127.0.0.1; the doc viewer serves only text files inside this repo and its configured siblings.

Repo-specific notes go in `dashboard/LOCAL.md`: `new_atlas.py --force` refreshes every template file (this README included) and keeps `LOCAL.md`, `data/`, `atlas.config.json`, `comments.jsonl` and files the template does not have.

Branches and tickets: `make atlas-branches` (git fetch + `importers/git_branches.py`) and `make atlas-linear` (`importers/linear.py`, needs `LINEAR_API_KEY`). Both are grouped by `atlas.config.json` `areas` (`paths`, `linear_projects`, `keywords`).
