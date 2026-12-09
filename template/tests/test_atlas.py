"""Project Atlas guards (dashboard/): the projection's invariants on the real data, plus fault-injection on a tiny
synthetic dataset so every rule is proven to fire. Stdlib + pytest only; no GPU, no network."""
from __future__ import annotations

import copy
import importlib.util
import json
import sys
from argparse import Namespace
from pathlib import Path

import pytest

DASH = Path(__file__).resolve().parents[1] / "dashboard"


def _load(name: str):
    sys.path.insert(0, str(DASH))
    try:
        spec = importlib.util.spec_from_file_location(f"atlas_t_{name}", DASH / f"{name}.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod
    finally:
        sys.path.remove(str(DASH))


serve, tree, lineage = _load("serve"), _load("tree"), _load("lineage")


def tiny() -> dict:
    """Two frames, one story with two experiments, one plan — the smallest data that exercises every rule."""
    return {
        "map": {"frames": [
            {"id": "overview", "level": 0, "lanes": [{"id": "run", "title": "RUNNING (seconds)", "nodes": [
                {"id": "a", "type": "code", "title": "A", "opens": "a-1"}, {"id": "b", "type": "model", "title": "B"}]}],
             "edges": [{"from": "a", "to": "b", "label": "data"}]},
            {"id": "a-1", "level": 1, "parent": "overview", "lanes": [{"id": "in", "title": "INSIDE", "nodes": [
                {"id": "x", "type": "code", "title": "X"}, {"id": "y", "type": "artifact", "title": "Y"}]}],
             "edges": [{"from": "x", "to": "y", "label": "writes"}]}]},
        "stories": {"items": [{"id": "s", "title": "S", "home": "map:overview/a", "status": "active", "steps": [
            {"id": "s1", "kind": "start", "title": "start", "date": "2026-01-01", "experiments": ["e1"]},
            {"id": "s2", "kind": "decision", "title": "decide", "date": "2026-01-02", "experiments": ["e2"], "why": "because"}]}]},
        "experiments": {"items": [
            {"id": "e1", "story": "s", "title": "base", "date": "2026-01-01", "outcome": "adopted", "metrics": [], "parent": None, "parent_basis": "root"},
            {"id": "e2", "story": "s", "title": "try", "date": "2026-01-02", "outcome": "inconclusive", "metrics": [], "parent": "e1", "parent_basis": "stated"}]},
        "plans": {"items": [{"id": "p", "node": "map:overview/a", "title": "P", "revisions": [
            {"id": "r1", "date": "2026-01-01", "status": "superseded", "outcome": "abandoned", "title": "old", "path": ["x"], "reason": "why not"},
            {"id": "r2", "date": "2026-01-02", "status": "current", "outcome": "planned", "title": "new", "path": ["y"]}]}]},
        "decisions": {"items": []}, "models": {"items": []}, "data": {"items": [], "labeling": []}, "loose_ends": {"items": []}, "meta": {},
    }


def test_real_data_is_clean():
    d, errors = serve.load_data()
    assert errors == []
    t_err, t_warn = tree.check(tree.build(d), d)
    l_err, l_warn = lineage.check(lineage.build(d))
    assert t_err == [] and l_err == []
    assert [w for w in t_warn if w.startswith("budget:")] == [], "an open box shows more than the clutter budget"


def test_tiny_projection_and_lineage():
    d = tiny()
    t = tree.build(d)
    assert tree.check(t, d) == ([], [])
    ids = {n["id"]: n for n in t["nodes"]}
    assert ids["map:a-1/x"]["parent"] in {"map:overview/a", "lane:a-1/in"}  # the frame opens INSIDE the box
    assert ids["story:s"]["parent"] == "map:overview/a" and ids["map:overview/a"]["badges"]["plan"] == ["plan:p"]
    lin = lineage.build(copy.deepcopy(d))
    rows = {r["id"]: r for r in lin["rows"]}
    assert rows["e2"]["parent"] == "e1" and rows["e2"]["loop"] == "needs decision"


def test_rules_fire():
    d = tiny()
    d["plans"]["items"][0]["revisions"][0]["status"] = "current"
    assert any("current revisions" in e for e in tree.check(tree.build(d), d)[0])
    d = tiny()
    d["plans"]["items"][0]["revisions"][0].pop("reason")
    assert any("without a reason" in e for e in tree.check(tree.build(d), d)[0])
    d = tiny()
    d["map"]["frames"][0]["lanes"][0]["nodes"] += [{"id": f"z{i}", "type": "code", "title": "z"} for i in range(tree.BUDGET)]
    assert any(w.startswith("budget:") for w in tree.check(tree.build(d), d)[1])
    d = tiny()
    d["experiments"]["items"][0].update(parent="e2", parent_basis="stated")
    assert any("cycle" in e for e in lineage.check(lineage.build(d))[0])


def test_experiment_register_and_close(tmp_path, monkeypatch):
    d = tiny()
    monkeypatch.setattr(serve, "load_data", lambda: (d, []))
    live = tmp_path / "experiments_live.json"
    monkeypatch.setattr(serve, "LIVE_EXPERIMENTS", live)
    base = dict(story="s", title="t", parent="e2", question="q", criterion="rule", change="c", branch=None, wandb=None,
                author="test", outcome=None, result=None, report=None, commit=None, metric=None)
    assert serve.exp_open(Namespace(exp_open="e3", exp_close=None, **base)) == 0
    assert serve.exp_open(Namespace(exp_open="e4", exp_close=None, **{**base, "parent": "nope"})) == 1
    assert serve.exp_close(Namespace(exp_open=None, exp_close="e3", **{**base, "outcome": "held", "result": "r", "metric": ["m=1"]})) == 0
    assert json.loads(live.read_text())["items"][0]["outcome"] == "held"


def test_verify_catches_drift(monkeypatch, tmp_path):
    d = tiny()
    d["decisions"]["items"] = [{"id": "d1", "title": "t", "refs": [{"label": "x", "href": "docs/__does_not_exist__.md"}]}]
    monkeypatch.setattr(serve, "load_data", lambda: (d, []))
    assert serve.verify_sources() == 1


def test_ports_move_arrows_into_opened_boxes():
    d = tiny()
    d["map"]["frames"][0]["lanes"][0]["nodes"].append({"id": "c", "type": "code", "title": "C"})
    d["map"]["frames"][0]["edges"].append({"from": "c", "to": "a", "label": "in", "to_port": "x"})
    t = tree.build(d)
    edges = {(e["label"]): e for e in t["edges"]}
    assert edges["in"]["to"] == "map:a-1/x"          # explicit port
    assert edges["data"]["from"] == "map:a-1/y"      # inferred: a-1 has exactly one exit box
    d["map"]["frames"][0]["edges"][-1]["to_port"] = "nope"
    assert any("port 'nope'" in e for e in tree.check(tree.build(d), d)[0])
