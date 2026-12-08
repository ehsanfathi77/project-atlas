# Agent briefs (copy, fill the <…>, launch in parallel; each writes ONE file)

Every brief starts with the same rules block:
> Work in <REPO> (read-only except your output file). Schema: dashboard/SCHEMA.md. Cite a raw source (file path, commit,
> report, W&B URL) for every number. Never invent numbers. Privacy: never copy customer values, names, account numbers or
> secrets into the output; never read secrets dirs. Validate your JSON with python3 before finishing. Final reply ≤ 150 words:
> counts + what you were unsure about.

## 1. Study lanes (phase 2) — 4–6 agents, sonnet
| Lane | Output | Raw sources to read |
|---|---|---|
| architecture + run modes | `data/architecture.json` (stages, flows, modes, engine modes, components) | entrypoints, orchestrator, config, Makefile/compose/Dockerfile, CI |
| models + performance | `data/models.json`, `data/performance.json` | config defaults (live models), model dirs (+sha), model cards, reports/*.json, tracker runs |
| data + lineage + labeling | `data/data.json` (items with `derived_from`, `used_by`; `labeling[]`) | data roots, manifests, import/split scripts, label tools/event logs |
| stories A / B (split by area) | `data/stories_<x>.json` (each with `home`) | `git log` per module, plan docs + their git history, reports; steps start→observation→decision→why→now, branches for side lines |
| decisions + loose ends + milestones | `data/decisions.json`, `data/loose_ends.json` (with `code`), `data/meta.json` | plans, ADRs, TODO/FIXME, open issues, handoff notes |
| experiments | `data/experiments_<x>.json` (+ `parent`, `parent_basis`, `change`, `criterion`, `parent_evidence`) | reports, run dirs, tracker, the stories' steps |

## 2. Map frames (phase 3) — one agent per 3–4 areas, sonnet
> Write `data/map_<group>.json`: frames `<ids>` (level 1, parent "overview", one per area) telling "the life of one <X>"
> with numbered steps (tour captions), typed boxes (code/artifact/store/model/gate/person/external/ui), every arrow
> labelled with what moves (2–4 words), `bind` to entity anchors, `loose` codes, callouts (for example — synthetic only /
> variations / returns / coverage / gaps). Read the CODE for each step (thresholds, limits, timeouts, file formats) and put
> the real numbers in. ≤ 12 boxes per lane. New loose ends → `data/loose_ends_<group>.json` (unique `code`). Optionally one
> level-2 drill-down for the hardest part. The lead writes `map_overview.json` (3 lanes at 3 speeds) itself.

## 3. Lineage extraction (when experiments exist without parents) — 2 agents split by file, sonnet
> For EVERY experiment in <file>: `parent` (the run it modified/resumed/fine-tuned from, or the incumbent it tried to
> beat; must be an existing id; never later-dated; no cycles; null = new line), `basis` stated|inferred (stated only if
> its text/report names the base), `change` (≤ 12 words vs the parent), `criterion` (pre-registered rule if stated, else
> null), `evidence` (≤ 20 words). Write `<scratch dir>/exp-lineage-<x>.json` (outside the data files). The lead merges into the data files.

## 4. Verifier (phase 5) — 1 agent, sonnet; do NOT give it the builder's conclusions
> Pick ≥ 50 concrete claims across the map frames and data files (numbers, thresholds, model versions, statuses, counts)
> and check each against the cited raw source. Report: confirmed / wrong (with the correct value + source) / unverifiable;
> plus any PII or secret found. Do not edit files.

## 5. Cold reader (phase 6) — 1 agent, sonnet, browser tools ONLY
> You know nothing about this project. Only source: <URL>/#/explore (and the other tabs). Use only the Playwright browser
> tools — no shell, no file reads, no /api/* JSON. Answer these questions: <reader_test.json questions, WITHOUT the
> `must` answers>. For each: answer, confidence, number of UI actions, path taken; "not found" after ~12 actions. Then
> report FRICTION honestly: confusing, cluttered, hard to discover, missing, broken. ≤ 600 words.
Score against `must`; fix the friction that is cheap and earns its place; note the rest.
