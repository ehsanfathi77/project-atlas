# Portable prompt — paste into Claude Code in the target repo

## A. If the `project-atlas` skill is installed (~/.claude/skills/project-atlas)
> Use the project-atlas skill to build the Project Atlas for this repo. Start from the raw sources (code, git and plan
> history, the data root, reports, experiment tracker), not from summaries. Prove it with atlas-check, atlas-verify, the
> tests, an in-browser invariant run, an independent verifier and a cold-reader test. Local only; commit only when I say.

## B. Without the skill (any machine / account)
> Build a **Project Atlas** for this repo: one local, dark-mode web page (static vanilla-JS renderer over JSON data files +
> a stdlib Python server on 127.0.0.1 with a comments API) that is the main dashboard and mind map of the project.
>
> **Content (all from raw sources — code, git log, plan files and their history, data roots, reports, W&B/MLflow — every
> number with a ref, nothing invented, no PII/secrets):** architecture and data flow with run modes, engines and
> fallbacks; model inventory per stage with metrics and status; data inventory with lineage (derived_from / used_by) and
> labeling progress; the **story of every effort** (start → observation → decision → why → where we are, with side
> branches); decisions; loose ends with short codes; milestones; plans as **revisions** (old path superseded with a reason,
> never edited away); experiments as a **lineage DAG** (parent, what changed, success criterion, outcome).
>
> **Views:** overview + KPIs; a layered **Map** (whole system on one page → one frame per area telling "the life of one X"
> with numbered steps and guided walk-throughs → drill-downs; typed boxes, labelled arrows, loose-end pills; clicking a
> box highlights its flows and draws arrows to the same thing elsewhere; arrow labels open details); **Explore** — ONE
> nested zoomable graph projected from all the data (double-click a box to open it in place into its internals, close it
> back; arrows of closed boxes roll up with counts; badges pop out of boxes: loose ends, why, not pursued, plan ahead;
> lenses Now / Plan ahead / Not pursued; ELK layered layout; ≤ 12 boxes per open box); **Experiments** — a git-graph tree
> per arm (rails = branches, ✖ dead ends, stated vs inferred parents), an effort view (arms × months, open loops: running /
> needs a decision / parked, reproducibility coverage, best-so-far frontiers only where ≥ 4 runs share a metric), and a
> table; plus stories, models, data, performance, decisions, loose ends. Every item opens a right panel with sources,
> related items and a **comment thread** I use to talk to you (append-only JSONL; you read it with `--inbox` each session).
>
> **Engineering:** data and view separate; repo specifics in one config file; `--check` (ids, cross-links, clutter budget,
> plan rules, lineage cycles), `--verify` (deployed models in the code vs the atlas; every referenced file/commit exists),
> `--exp-open/--exp-close` so experiments are registered before they run; tests for all of it. Prove it with the tests, a
> browser run (0 console errors, random open/close walk with no dangling arrows, phone viewport), an independent verifier
> agent on ≥ 50 claims, and a cold reader agent who answers 6–10 questions from the page alone. Plan first (study, then a
> functional version, then evolve). Local only; never push; commit only when I say.
