# project-atlas — a Claude Code skill

Builds a **Project Atlas** for any repo: one local, dark-mode page that is dashboard + mind map + layered architecture map
+ one nested zoomable graph (double-click a box to open it in place) + the branched tree of experiments. It also tells the
story of every effort (start → observation → decision → why → now), covers model / data inventory and lineage, plan
revisions (old path vs new, with the reason), loose ends, and a comment thread on every item that Claude reads and answers.

Everything runs locally: a stdlib Python server on 127.0.0.1, a vanilla-JS renderer, and vendored libraries (no CDN, no build step).

## Install
```bash
git clone https://github.com/ehsanfathi77/project-atlas ~/.claude/skills/project-atlas
```
Then, in Claude Code inside any repo: *"use the project-atlas skill to build the atlas for this repo"*.
Update later with `git -C ~/.claude/skills/project-atlas pull` (and `scripts/new_atlas.py <repo> --title … --force`
to refresh a repo's dashboard code; its data, config and comments are kept).

No Claude Code skill support? `PROMPT.md` has a self-contained prompt.

## What's inside
| Path | What |
|---|---|
| `SKILL.md` | the workflow Claude follows: orient → scaffold → study raw sources → map → experiments → prove → serve |
| `scripts/new_atlas.py` | scaffolds `dashboard/`, `tests/test_atlas.py` and `make atlas*` targets into a repo |
| `template/dashboard/` | the renderer (Overview, Map, Explore, Pipeline, Mind map, Stories, Models, Data, Performance, Experiments, Decisions, Loose ends, Comments), `serve.py` (data + comments API, `--check`, `--verify`, `--exp-open/--exp-close`), `tree.py` (Explore projection), `lineage.py` (experiment tree + open loops), `SCHEMA.md`, empty valid data |
| `references/method.md` | why each ingredient exists (model once, clutter budget, lenses, plans as revisions, lineage, anti-rot, cold-reader test) and lessons learned |
| `references/agent-briefs.md` | prompts for the parallel study agents, map-frame authors, lineage extraction, an independent verifier and a cold reader |

## Quick manual use (without Claude)
```bash
python3 scripts/new_atlas.py /path/to/repo --title "My Atlas" --author me
cd /path/to/repo && make atlas          # http://127.0.0.1:8790
```
Fill `dashboard/data/*.json` following `dashboard/SCHEMA.md`; `make atlas-check` validates it.

License: MIT (see `LICENSE`); vendored libraries keep their own licenses (`THIRD_PARTY_NOTICES.md`).
