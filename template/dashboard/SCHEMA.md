# Atlas data schema

All content of the atlas lives in `dashboard/data/*.json`. The page is a generic renderer — to update the atlas,
edit these files (never the HTML). Every file is `{"updated": "YYYY-MM-DD", "items": [...]}` unless noted.
Every item has a unique `id` (kebab-case, unique within its file). Comments anchor to `"<file-type>:<id>"`,
e.g. `model:ranker-v2`, so **never rename an id** once published (add `"aliases"` if you must).

Common optional fields on every item:
- `refs`: list of `{ "label": str, "href": str }` — repo-relative paths (`reports/ranker/v2_retrain.md`),
  paths under `data_root` (atlas.config.json) prefixed `data:` (`data:models/ranker/v2/model.pt`), sibling-repo paths prefixed
  with their configured prefix (`train:docs/handoff.md`), commits `commit:<sha>`, or full `https://` URLs (W&B).
- `tags`: list of str.
- `date`: `YYYY-MM-DD` (best known; `YYYY-MM` allowed).
- `notes`: str (markdown-lite: `**bold**`, `` `code` ``, line breaks).

Status vocabulary (used everywhere, drives color):
`deployed` (in the default path) · `active` (being worked on now) · `held` (built, evaluated, not deployed) ·
`rollback` (previous deployed, kept for rollback) · `retired` (superseded, kept for history) ·
`stranded` (started, never finished/abandoned without a clean conclusion) · `abandoned` (stopped with a conclusion) ·
`planned` · `reference` (external/reference only) · `unknown`.

---

## meta.json  (object, not items)
```json
{ "updated": "2026-12-07", "commit": "6d7e0a2b", "headline": "str",
  "now": ["what is happening right now", "..."],
  "next": ["ordered next steps", "..."],
  "kpis": [ { "id": "ac3", "label": "AC3 top-1 accuracy", "value": "0.811", "target": "0.85",
              "status": "ok|warn|bad|info", "ref": "reports/acceptance.md" } ],
  "locations": [ { "id": "worktree", "label": "str", "path": "str", "notes": "str" } ],
  "milestones": [ { "id": "m3e", "title": "str", "status": "...", "date": "str", "summary": "str" } ] }
```

## architecture.json
```json
{ "updated": "...",
  "stages": [ { "id": "detection", "name": "Object detection", "order": 2, "required": true,
                "module": "src/app/stages/retrieve.py", "summary": "str",
                "inputs": ["..."], "outputs": ["..."],
                "engines": [ { "id": "yolo-v2", "name": "str", "role": "primary|fallback|optional|offline-only|api-only",
                               "model": "<models.json id>", "condition": "when it is used" } ],
                "fallbacks": ["ordered description of the fallback chain"],
                "failure": "what happens on failure (hard 4xx/5xx vs soft partial)",
                "config": ["APP_* env vars that change behavior"], "status": "deployed", "refs": [] } ],
  "flows": [ { "from": "stage-id", "to": "stage-id", "label": "what passes", "kind": "data|control|fallback|optional" } ],
  "modes": [ { "id": "api-sync", "name": "str", "command": "str", "when": "str", "notes": "str", "refs": [] } ],
  "engine_modes": [ { "id": "offline", "name": "str", "summary": "str", "routes": ["..."] } ],
  "components": [ { "id": "review-ui", "name": "str", "kind": "service|tool|library|infra|script",
                    "path": "str", "summary": "str", "status": "...", "refs": [] } ] }
```

## models.json
```json
{ "updated": "...", "items": [ { "id": "ranker-v2", "stage": "ranking", "name": "str", "version": "v2",
  "status": "deployed", "arch": "str", "path": "data:models/...", "sha256": "str|null",
  "trained_on": "str (dataset ids from data.json where possible)", "data_ids": ["..."],
  "metrics": [ { "name": "nDCG@10", "value": "0.612", "split": "test", "better": "lower|higher" } ],
  "card": "docs/model_cards/ranker_v2.md", "report": "reports/...", "wandb": "https://...|null",
  "replaced": "id|null", "replaced_by": "id|null", "date": "...", "notes": "...", "refs": [] } ] }
```

## performance.json
```json
{ "updated": "...",
  "acceptance": [ { "id": "ac3", "title": "str", "metric": "str", "value": "str", "target": "str",
                    "status": "pass|fail|info|pending", "history": [ { "date": "...", "value": 0.80, "note": "str" } ],
                    "refs": [] } ],
  "components": [ { "id": "reranker", "stage": "ranking", "name": "str",
                    "metrics": [ { "name": "str", "value": "str", "target": "str|null", "split": "str", "date": "..." } ],
                    "history": [ { "date": "...", "label": "model/version", "value": 0.0, "metric": "str" } ],
                    "refs": [] } ] }
```

## data.json
```json
{ "updated": "...",
  "items": [ { "id": "clicklogs-2025q4", "name": "str", "kind": "raw|images|crops|labels|gold|synth|split|external|model-input|registry",
               "location": "data:... | <sibling>:... | /abs/path | repo path", "machine_path": "/abs/path if known",
               "count": "str (e.g. '58,213 crops')", "format": "str", "version": "v1",
               "derived_from": ["data ids"], "transform": "how it was produced (script path)",
               "used_by": ["model ids / experiment ids"], "status": "active|retired|stranded|reference",
               "pii": true, "notes": "...", "refs": [] } ],
  "labeling": [ { "id": "review-v1", "title": "str", "date": "...", "status": "done|active|planned",
                  "sections": [ { "name": "str", "done": 557, "total": 557, "notes": "str" } ],
                  "outputs": ["data ids"], "refs": [] } ] }
```

## stories.json  (the "arms" — one per effort line)
```json
{ "updated": "...", "items": [ { "id": "ranking", "title": "Search ranking", "component": "ranking",
  "status": "active", "summary": "2-4 sentences: the arc", "now": "where we are", "next": "str",
  "steps": [ { "id": "rank-01", "date": "2025-08", "kind": "start|observation|experiment|decision|deploy|hold|abandon|pivot|milestone",
               "title": "str", "detail": "what was done / seen", "why": "why we decided this",
               "result": "numbers", "outcome": "adopted|held|abandoned|inconclusive|ongoing|n/a",
               "branch": "main|<sub-arm name>",  "parent": "step id it follows from (default: previous step)",
               "models": ["model ids"], "experiments": ["experiment ids"], "refs": [] } ] } ] }
```
`branch` lets a story fork: steps on a non-`main` branch render as a side lane (e.g. "v3 distillation").
`home` (e.g. `"map:overview/rank"`) is the Map box the arm lives inside on the Explore tab (its why / not-pursued badges).

## experiments.json
```json
{ "updated": "...", "items": [ { "id": "rank-v3-distill", "story": "ranking", "title": "str", "date": "...",
  "question": "hypothesis / question", "setup": "str", "result": "str with numbers",
  "metrics": [ { "name": "str", "value": "str" } ], "outcome": "adopted|held|abandoned|inconclusive|running",
  "wandb": "https://wandb.ai/...|null", "report": "path|null", "commit": "sha|null", "refs": [] } ] }
```

Lineage fields (the experiment tree, `#/experiments`): `parent` (id of the experiment it built on — the run it modified /
resumed / fine-tuned from, or the incumbent it tried to beat; null = a new line of work), `parent_basis`
(`stated` = named in the experiment's text or report · `inferred` = chosen from chronology · `root`), `change` (≤ 12 words: what
differs from the parent), `criterion` (the pre-registered success rule, if any), `parent_evidence` (the quote / file), optional
`branch` (else the branch of the story step that references it). Without a `parent`, `lineage.py` infers one (latest adopted
run on the same branch, else the fork point on main) and marks it `inferred`. `make atlas-check` rejects unknown parents and cycles.
New experiments go in `experiments_live.json` via `serve.py --exp-open` / `--exp-close` (see README).

## decisions.json
```json
{ "updated": "...", "items": [ { "id": "d7", "title": "str", "date": "...", "decision": "str",
  "why": "str", "consequences": "str", "status": "binding|superseded", "refs": [] } ] }
```

## loose_ends.json
```json
{ "updated": "...", "items": [ { "id": "str", "title": "str",
  "kind": "next|held|stranded|known-issue|tech-debt|question|security", "priority": "P0|P1|P2|P3",
  "area": "story/stage id", "detail": "str", "blocked_by": "str|null", "status": "open|done", "refs": [] } ] }
```

---

## map_*.json — the Map canvas (frames). Files are merged: `{"updated": "...", "frames": [...]}`
Modeled on a layered architecture board: **level 0** = the whole system on one page; **level 1** = one frame per area that
tells ONE story ("the life of one X", numbered steps); **level 2** = "opened up" drill-downs of the hardest parts.
Layout is automatic from lanes/cols/rows — never give pixel coordinates.

```json
{ "id": "rank-1", "level": 1, "area": "ranking", "order": 1,
  "title": "Ranking: one query, one ordered list",
  "story": "1–2 sentences under the title: what this frame shows and how to read it (follow the numbers 1..N).",
  "parent": "overview",                       // frame this one drills down from (level 2: its level-1 frame)
  "lanes": [ { "id": "call", "title": "THE CALL (seconds)", "nodes": [
      { "id": "emb", "type": "code|artifact|store|model|gate|person|external|ui",
        "title": "Embed both crops", "text": "≤ 12 words: what it does, with a real number",
        "col": 0, "row": 0,                    // col 0..8 left→right inside the lane; row 0..2 = sub-row in the lane
        "step": 3,                             // black numbered circle (order matters)
        "status": "live|shadow|held|planned|legacy|research|off",   // pill, only where status is the point
        "dashed": false,                       // written but not deployed / not merged / manual
        "bind": "model:ranker-v2",          // anchor in the other data files → live status, metric, comments
        "loose": ["RNK-3"],                    // loose-end codes (loose_ends*.json `code`) → red pills
        "opens": "rank-2",                      // frame id this box opens up into
        "refs": [ { "label": "...", "href": "src/app/stages/rank.py" } ] } ] } ],
  "edges": [ { "from": "emb", "to": "cmp", "label": "what moves (2–4 words)", "style": "solid|dashed|fallback|fail" } ],
  "steps": [ { "n": 3, "node": "emb", "text": "Tour caption: one or two sentences, concrete." } ],
  "callouts": [ { "kind": "example|variations|returns|coverage|gaps|shared|note", "title": "For example: one synthetic query",
                  "lines": ["**Event:** …", "**Speed:** …"] } ],
  "refs": [] }
```
Node types (color/shape): **code** (blue box) a job/service/stage · **artifact** (yellow box) a file a step writes ·
**store** (yellow cylinder) data at rest · **model** (purple) · **gate** (orange diamond) a check/decision ·
**person** (orange rounded) someone who decides/acts · **external** (outlined) outside this repo · **ui** (teal) a screen.
Optional `from_port` / `to_port` on an edge name the box INSIDE the frame that the `from` / `to` box opens where the arrow
really starts / ends (e.g. `"to": "rank", "to_port": "q-embed"`). Explore then moves the arrow onto that inner box when the box
is opened; without a port it uses the opened frame's single entry / exit box if there is exactly one, else the frame border.
Edge labels say what moves. Dashed edge = by hand / planned / not connected yet; `fallback` = taken only on failure; `fail` = error path.
Callout kinds render as tinted panels below the lanes. Example callouts must use synthetic/golden data — never real customer values.

## loose_ends.json `code`
Every loose end has a short stable `code` (area prefix + number, e.g. `RNK-3`, `IDX-7`) used by map pills.
New loose ends found while writing a map go to `loose_ends_<area>.json` (same item schema, merged by the server).

## plans.json — the plan ahead, as revisions (old paths are never edited away)
```json
{ "updated": "...", "items": [ { "id": "rank-replace-v2", "node": "map:overview/rank", "title": "Replace ranker v2",
  "goal": "what done means",
  "revisions": [ { "id": "r1", "date": "2026-11-05", "status": "superseded|done|current", "outcome": "adopted|held|abandoned|planned",
                   "title": "str", "path": ["step", "step", "..."], "reason": "why it was replaced / why this",
                   "step": "<story>/<step id> (evidence; its result fills `reason` if omitted)", "decision": "<decisions.json id>",
                   "refs": [] } ] } ] }
```
Exactly one `current` revision per plan; a `superseded` one needs a reason (own `reason` or its step's result). When the plan
changes, **add** a revision and mark the old one `superseded` — never rewrite the old path.

## Explore projection (dashboard/tree.py → /api/tree)
Not a file: one nested graph built from all of the above. Containment: overview lanes → map boxes → the frame they `opens`
(first claim, breadth-first) → its lanes → boxes; stories inside `home`; spine steps (start / decision / pivot / deploy /
hold / milestone / abandon) in order, with experiments and observations nested in the spine step they led to; plans inside
`node`, revisions inside the plan; datasets, labeling efforts and models in a separate lineage group (`derived_from`,
`used_by`, `outputs`, `replaced_by`). Each box has a lifecycle `state` and a `lens` (`now` / `plan` / `history`).
`make atlas-check` enforces: every edge end exists, ≤ 12 boxes inside any open box (clutter budget), plan invariants.

## branches.json — generated by `importers/git_branches.py` (never hand-edited)
```json
{ "updated": "...", "base": "main", "base_sha": "abc1234",
  "items": [ { "name": "feat/x", "state": "active|idle|stale|merged", "author": "str", "last_commit": "YYYY-MM-DD",
               "age_days": 3, "ahead": 4, "behind": 12, "areas": ["<area id>"], "area_files": {"<area id>": 5},
               "tickets": ["ENG-123"], "pr": {"number": 1, "state": "OPEN|MERGED|CLOSED", "title": "str", "draft": false},
               "commits": [{"sha": "", "date": "", "subject": ""}], "files": [{"path": "", "add": 0, "del": 0}] } ],
  "overlaps": [ { "path": "src/a.py", "branches": ["feat/x", "feat/y"] } ],
  "recent":   [ { "sha": "", "date": "", "subject": "", "areas": [], "pr": 921, "tickets": [] } ] }
```
State: `merged` (PR merged or nothing ahead of base), `active` (last commit ≤ `active_days`), `stale` (> `stale_days`),
otherwise `idle`. `overlaps` = files touched by two or more active/idle branches (merge-conflict risk). `recent` = base
commits within `recent_days`.

## linear.json — generated by `importers/linear.py` (or the Linear connector, same shape)
```json
{ "updated": "...", "source": "linear-api|linear-mcp",
  "items": [ { "id": "ENG-123", "title": "str", "state": "In Progress", "state_type": "started|unstarted|backlog|completed|canceled|triage",
               "assignee": "str", "project": "str", "priority": 0, "labels": [], "created": "", "updated": "",
               "started": "", "completed": "", "cycle": "", "parent": "ENG-100", "branch": "str", "url": "https://linear.app/..." } ] }
```
Tickets join the rest of the atlas by id: branch names, commit subjects and PR titles that mention `ENG-123`, and any atlas
item whose JSON text mentions it. A ticket's area comes from, in order: its Linear project (`areas.<id>.linear_projects`),
its branches' areas, the atlas items that mention it, then title keywords (`areas.<id>.keywords`).

## atlas.config.json — `areas`, `branches`, `linear`
```json
{ "areas": { "<area id = story id = overview box id>": { "paths": ["dir/"], "linear_projects": ["Name"], "keywords": ["word"] } },
  "branches": { "remote": "origin", "base": "main", "exclude": ["^dependabot/"], "ticket_pattern": "\\b([A-Za-z]{2,5}-\\d{2,5})\\b",
                "ticket_prefixes": ["ENG"], "active_days": 14, "stale_days": 60, "recent_days": 30 },
  "linear": { "workspace": "<url slug>", "teams": ["ENG"], "days": 60 },
  "github_repo": "org/repo" }
```
A path belongs to the area with the longest matching `paths` prefix. The Work map, Branches and Tickets tabs group by area.
