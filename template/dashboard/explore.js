/* Project Atlas — Explore: one live, zoomable page drawn from ONE nested project graph (/api/tree, built by tree.py).
   Double-click a box (or tap ⤢) and it opens in place into what happens inside it; close it back into one box.
   Arrows of closed boxes roll up to the nearest visible box (with a count); click an arrow for everything behind it.
   Lenses add planned work and plan revisions (◷) or the lines not pursued (✖). Layout: ELK layered, nested. */
"use strict";
(() => {
  const W = 214, HEAD = 34, STORY_H = 30, ANIM = 380;
  const X = { tree: null, byId: {}, kids: {}, layout: null, sel: null, cam: { x: 40, y: 40, k: 0.8 }, listeners: [], elk: null, seq: 0, popT: null,
    open: new Set(JSON.parse(localStorage.getItem("atlas.x.open") || "null") || []), firstVisit: localStorage.getItem("atlas.x.open") === null,
    lens: JSON.parse(localStorage.getItem("atlas.x.lens") || '{"plan":false,"history":false}') };
  const KIND_NAME = { code: "code", artifact: "artifact", store: "data", model: "model", gate: "gate", person: "person", external: "external",
    ui: "screen", group: "group", arm: "arm of work", step: "step", branch: "branch", plan: "plan", revision: "plan revision", milestone: "milestone" };
  const STEP_ICON = typeof KIND_ICON === "object" ? KIND_ICON : {};
  const save = () => { localStorage.setItem("atlas.x.open", JSON.stringify([...X.open])); localStorage.setItem("atlas.x.lens", JSON.stringify(X.lens)); };

  // ------------------------------------------------------------------ registration (nav, entities, drawer)
  VIEWS.splice(2, 0, ["explore", "◎", "Explore"]);
  (window.atlasHooks ||= []).push(() => {
    items("plans").forEach((pl) => {
      const cur = (pl.revisions || []).find((r) => r.status === "current") || {};
      addEnt("plan:" + pl.id, "plan", { goal: pl.goal, now: cur.title, revisions: (pl.revisions || []).length, _plan: pl }, "Plan: " + pl.title, cur.outcome || "planned");
      if (S.ent[pl.node]) relate("plan:" + pl.id, pl.node, "plan for");
      (pl.revisions || []).forEach((r) => {
        const a = `plan:${pl.id}/${r.id}`;
        addEnt(a, "plan revision", { date: r.date, revision: r.status, outcome: r.outcome, path: (r.path || []).join(" → "), reason: r.reason, refs: r.refs, _rev: r, _plan: pl },
          `${pl.title} · ${r.title}`, r.status === "superseded" ? "superseded" : r.outcome);
        relate(a, "plan:" + pl.id, "revision of");
        if (r.decision && S.ent["decision:" + r.decision]) relate(a, "decision:" + r.decision, "decided by");
        if (r.step) { const [s, p] = r.step.split("/"); if (S.ent[`step:${s}/${p}`]) relate(a, `step:${s}/${p}`, "evidence"); }
      });
    });
    if (X.tree) registerTree();
  });
  function registerTree() {
    X.tree.nodes.forEach((n) => {
      if (!n.anchor || n.anchor === "general") { n.anchor = "x:" + n.id; addEnt(n.anchor, "group", { contains: (X.kids[n.id] || []).length + " boxes", summary: n.sub }, n.title, null); }
    });
  }
  const prevSpecial = window.drawerSpecial;
  window.drawerSpecial = (e) => (prevSpecial ? prevSpecial(e) || "" : "") + special(e);

  function linkList(anchors, max = 50) {
    const a = anchors.filter((x) => S.ent[x]);
    return a.slice(0, max).map((x) => `<div class="xli"><a href="#" ${open(x)}>${esc(S.ent[x].title)}</a> ${pill(S.ent[x].status)}</div>`).join("")
      + (a.length > max ? `<div class="muted small">… ${a.length - max} more</div>` : "");
  }
  function special(e) {
    let h = "";
    if (e.type === "plan") h += revisionsHtml(e.obj._plan);
    if (e.type === "plan revision") {
      const r = e.obj._rev;
      h += `<div class="xrev st-${esc(r.status)}"><div class="muted small">${esc(r.date || "")} · ${esc(r.status)}</div><div class="xpath">${(r.path || []).map((p) => `<span>${esc(p)}</span>`).join("<i>→</i>")}</div>
        ${r.reason ? `<div class="why"><b>${r.status === "superseded" ? "Why it was replaced" : "Why"}:</b> ${md(r.reason)}</div>` : ""}</div>`;
    }
    if (e.type === "link") {
      const o = e.obj;
      h += `<div class="xlinkbox"><a href="#" ${open(o._from)}>${esc(o._fromT)}</a> <b>→</b> <a href="#" ${open(o._to)}>${esc(o._toT)}</a></div>
        ${o._list.map((b) => `<div class="card xlinkcard"><div><b>${esc(b.label || b.kind)}</b> <span class="muted small">${esc(b.kind)}${b.where ? " · " + esc(b.where) : ""}</span></div>
          <div class="small"><a href="#" ${open(anchorOf(b.from))}>${esc(X.byId[b.from]?.title || b.from)}</a> → <a href="#" ${open(anchorOf(b.to))}>${esc(X.byId[b.to]?.title || b.to)}</a></div>
          ${b.detail ? `<div class="small" style="color:var(--fg2)">${md(b.detail)}</div>` : ""}</div>`).join("")}`;
    }
    const n = X.tree && X.tree.nodes.find((x) => x.anchor === e.anchor);
    if (n) {
      const b = n.badges || {};
      if ((b.plan || []).length) h += `<div class="section"><h4>◷ Plan ahead</h4>${b.plan.map((p) => revisionsHtml(items("plans").find((x) => "plan:" + x.id === p), true)).join("")}</div>`;
      if ((b.why || []).length) h += `<div class="section"><h4>⚖ Why it is this way (${b.why.length})</h4>${linkList(b.why, 8)}</div>`;
      if ((b.dropped || []).length) h += `<div class="section"><h4>✖ Not pursued / held (${b.dropped.length})</h4>${linkList(b.dropped, 8)}</div>`;
      if (curView() !== "explore" || X.sel !== n.id) h += `<div class="section"><a href="#/explore/${encodeURIComponent(n.id)}" data-xfocus="${esc(n.id)}">Show in Explore ◎</a></div>`;
    }
    return h;
  }
  function revisionsHtml(pl, compact) {
    if (!pl) return "";
    const revs = pl.revisions || [];
    return `${compact ? `<div class="muted small"><a href="#" ${open("plan:" + pl.id)}>${esc(pl.title)}</a> — ${esc(pl.goal || "")}</div>` : pl.goal ? `<p><b>Goal:</b> ${md(pl.goal)}</p>` : ""}
      <div class="xrevs">${revs.map((r) => `<div class="xrev st-${esc(r.status)}"><div class="muted small">${esc(r.date || "")} · <b>${esc(r.status)}</b>${r.outcome ? " · " + esc(r.outcome) : ""}</div>
        <a href="#" ${open(`plan:${pl.id}/${r.id}`)}><b>${esc(r.title)}</b></a>
        ${compact ? "" : `<div class="xpath">${(r.path || []).map((p) => `<span>${esc(p)}</span>`).join("<i>→</i>")}</div>`}
        ${r.status === "superseded" && (r.reason || r._reason) ? `<div class="small xwhy">replaced: ${md(r.reason || r._reason)}</div>` : ""}</div>`).join("")}</div>`;
  }
  const anchorOf = (id) => X.byId[id]?.anchor || id;

  // ------------------------------------------------------------------ visibility + roll-up
  const lensOk = (n) => n && (n.lens === "now" || (n.lens === "plan" && X.lens.plan) || (n.lens === "history" && X.lens.history));
  const visKids = (id) => (X.kids[id] || []).filter(lensOk);
  const isOpen = (id) => X.open.has(id) && visKids(id).length > 0;
  function rep(id) { // nearest visible box for a node (null if hidden by a lens)
    const chain = []; for (let n = X.byId[id]; n; n = X.byId[n.parent]) chain.unshift(n);
    let r = null; for (const n of chain) { if (!lensOk(n)) break; r = n.id; if (!isOpen(n.id)) break; } return r;
  }
  const ancestors = (id) => { const a = []; for (let n = X.byId[id]; n; n = X.byId[n.parent]) a.push(n.id); return a; };
  function visibleEdges() {
    const agg = new Map();
    for (const e of X.tree.edges) {
      if (e.focus) continue;
      if (e.lens === "plan" && !X.lens.plan) continue;
      const a = rep(e.from), b = rep(e.to); if (!a || !b || a === b) continue;
      if (ancestors(a).includes(b) || ancestors(b).includes(a)) continue;
      const k = a + ">" + b; if (!agg.has(k)) agg.set(k, { id: k, from: a, to: b, list: [] }); agg.get(k).list.push(e);
    }
    for (const g of agg.values()) {
      const labels = [...new Set(g.list.map((e) => e.label).filter(Boolean))];
      g.label = g.list.length === 1 ? (labels[0] || "") : labels.length === 1 ? `${labels[0]} ×${g.list.length}` : `${g.list.length} links`;
      g.style = g.list.some((e) => (e.style || "solid") === "solid") ? "solid" : g.list[0].style;
      g.kind = g.list[0].kind; g.rolled = g.list.length > 1 || g.list[0].from !== g.from || g.list[0].to !== g.to;
    }
    return [...agg.values()];
  }

  // ------------------------------------------------------------------ ELK graph
  const lines = (s, per) => Math.max(1, Math.ceil(String(s || "").length / per));
  function leafH(n) {
    const t = Math.min(2, lines(n.title, 24)), x = n.text ? Math.min(n.kind === "step" ? 2 : 3, lines(n.text, 30)) : 0;
    return 20 + 17 * t + (x ? 6 + 14.5 * x : 0) + (visKids(n.id).length ? 20 : 0) + (n.state ? 4 : 0);
  }
  function labelSize(t) { const w = Math.min(150, t.length * 6.3 + 14); return { width: w, height: t.length * 6.3 + 14 > 150 ? 30 : 18 }; }
  function buildElk(edges) {
    const make = (n) => {
      if (!isOpen(n.id)) return { id: n.id, width: W, height: leafH(n) };
      const top = HEAD + (n.frame?.story ? STORY_H : n.sub ? 14 : 0);
      return { id: n.id, children: visKids(n.id).map(make), edges: [],
        layoutOptions: { "elk.padding": `[top=${top},left=16,bottom=16,right=16]`, "elk.nodeSize.constraints": "MINIMUM_SIZE", "elk.nodeSize.minimum": "(300, 90)" } };
    };
    const root = { id: "root", children: X.tree.nodes.filter((n) => !n.parent && lensOk(n)).map(make), edges: [], layoutOptions: {
      "elk.algorithm": "layered", "elk.direction": "RIGHT", "elk.hierarchyHandling": "INCLUDE_CHILDREN", "elk.edgeRouting": "ORTHOGONAL",
      "elk.layered.spacing.nodeNodeBetweenLayers": "64", "elk.spacing.nodeNode": "24", "elk.layered.spacing.edgeNodeBetweenLayers": "18",
      "elk.spacing.edgeLabel": "3", "elk.edgeLabels.placement": "CENTER", "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
      "elk.layered.crossingMinimization.forceNodeModelOrder": "false", "elk.json.edgeCoords": "ROOT", "elk.json.shapeCoords": "ROOT",
      "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX", "elk.padding": "[top=20,left=20,bottom=20,right=20]" } };
    const where = {}; const index = (g) => { where[g.id] = g; (g.children || []).forEach(index); }; index(root);
    for (const e of edges) { // an edge lives in the lowest common open ancestor
      const aa = ancestors(e.from), bb = new Set(ancestors(e.to));
      const lca = aa.slice(1).find((x) => bb.has(x) && where[x]?.children) || "root";
      const t = e.label || ""; const ls = labelSize(t);
      where[lca].edges.push({ id: e.id, sources: [e.from], targets: [e.to], labels: t ? [{ id: e.id + "#l", text: t, ...ls }] : [] });
    }
    return root;
  }
  function flatten(res) {
    const nodes = {}, edges = {};
    const walk = (g) => {
      (g.children || []).forEach((c) => { nodes[c.id] = { x: c.x, y: c.y, w: c.width, h: c.height }; walk(c); });
      (g.edges || []).forEach((e) => { edges[e.id] = e; });
    };
    walk(res); return { nodes, edges, w: res.width, h: res.height };
  }

  // ------------------------------------------------------------------ draw
  const world = () => $("#xworld"), vp = () => $("#xvp");
  function apply(animate) {
    const w = world(); if (!w) return;
    w.style.transition = animate ? `transform ${ANIM}ms ease` : "none";
    w.style.transform = `translate(${X.cam.x}px,${X.cam.y}px) scale(${X.cam.k})`;
    vp().classList.toggle("x-far", X.cam.k < 0.45);
  }
  async function relayout(anchorId, opts = {}) {
    const my = ++X.seq;
    const before = anchorId && X.layout?.nodes[anchorId];
    const edges = visibleEdges();
    const res = await X.elk.layout(buildElk(edges));
    if (my !== X.seq) return;
    X.layout = flatten(res); X.edges = edges;
    const after = anchorId && X.layout.nodes[anchorId];
    if (before && after) { X.cam.x += (before.x - after.x) * X.cam.k; X.cam.y += (before.y - after.y) * X.cam.k; }
    if (opts.zoomTo && after) { // an opened box should be readable: grow it to ~70% of the view, keeping it in place if it already is
      const v = vp(), W0 = v.clientWidth, H0 = v.clientHeight - 60;
      const want = Math.min(1.1, (W0 * 0.9) / after.w, (H0 * 0.92) / after.h), k = Math.max(innerWidth < 900 ? 0.62 : 0.45, want);
      const sx = (after.x + after.w) * X.cam.k + X.cam.x, sy = (after.y + after.h) * X.cam.k + X.cam.y;
      const offscreen = after.x * X.cam.k + X.cam.x < 0 || sx > W0 || sy > H0 + 60 || after.y * X.cam.k + X.cam.y < 50;
      if (want > X.cam.k * 1.08 || offscreen) {
        const fitsW = after.w * k <= W0 - 20, fitsH = after.h * k <= H0 - 10;
        X.cam = { k, x: fitsW ? W0 / 2 - (after.x + after.w / 2) * k : 16 - after.x * k, y: fitsH ? 60 + H0 / 2 - (after.y + after.h / 2) * k : 64 - after.y * k };
      }
    }
    draw(!!before); apply(!!before);
    if (opts.fit) fit(false, 0.62);
    if (opts.focus) flyToNode(opts.focus);
  }
  function badgeHtml(n) {
    const b = n.badges || {}; const c = [];
    if ((b.loose || []).length) c.push(`<span class="xb-l" data-pop="${esc(n.id)}" title="loose ends">⚠ ${b.loose.length}</span>`);
    if ((b.plan || []).length) c.push(`<span class="xb-p" data-pop="${esc(n.id)}" title="plan ahead">◷ ${b.plan.length}</span>`);
    if ((b.why || []).length) c.push(`<span class="xb-w" data-pop="${esc(n.id)}" title="decisions: why it is this way">⚖ ${b.why.length}</span>`);
    if ((b.dropped || []).length) c.push(`<span class="xb-d" data-pop="${esc(n.id)}" title="not pursued / held">✖ ${b.dropped.length}</span>`);
    if (n.jump) c.push(`<span class="xb-j" data-xjump="${esc(n.jump)}" title="opens elsewhere: go there">↗</span>`);
    return c.length ? `<div class="xb">${c.join("")}</div>` : "";
  }
  function nodeInner(n, opened) {
    const k = visKids(n.id).length, st = n.state ? `<span class="xst s-${esc(n.state)}">${esc(n.label || n.state)}</span>` : "";
    const icon = n.kind === "step" ? (STEP_ICON[n.sub] || "•") + " " : n.kind === "plan" ? "◷ " : n.kind === "arm" ? "⑂ " : n.step ? `<span class="xnum">${n.step}</span>` : "";
    if (opened) {
      return `<div class="xh"><button class="xtog" data-xtog="${esc(n.id)}" title="close into one box">⤡</button>
        <div class="xht">${icon}${esc(n.title)} ${st} <span class="muted small">${esc(KIND_NAME[n.kind] || n.kind)}</span></div>
        ${n.frame?.story ? `<div class="xhs">${esc(n.frame.story)}</div>` : n.sub ? `<div class="xhs">${esc(n.sub)}</div>` : ""}</div>${badgeHtml(n)}`;
    }
    return `${badgeHtml(n)}<div class="xt">${icon}${esc(n.title)}</div>${n.text ? `<div class="xx">${esc(n.text)}</div>` : ""}
      <div class="xf">${st}${k ? `<button class="xtog" data-xtog="${esc(n.id)}" title="open in place">⤢ ${k} inside</button>` : ""}</div>`;
  }
  function draw(animate) {
    const L = X.layout, host = $("#xnodes"); if (!L || !host) return;
    const seen = new Set();
    const order = X.tree.nodes.filter((n) => L.nodes[n.id]);
    for (const n of order) {
      const r = L.nodes[n.id]; seen.add(n.id);
      let el = document.getElementById("xn-" + n.id);
      const opened = isOpen(n.id);
      const cls = `xn k-${n.kind} ${n.state ? "st-" + n.state : ""} l-${n.lens} ${opened ? "open" : ""} ${n.dashed ? "dashed" : ""} ${X.sel === n.id ? "sel" : ""} ${n.revision ? "rev-" + n.revision : ""}`;
      const fresh = !el;
      if (fresh) { el = document.createElement("div"); el.id = "xn-" + n.id; el.dataset.id = n.id; host.appendChild(el); el.style.opacity = "0"; }
      el.className = cls; el.style.transition = animate && !fresh ? `left ${ANIM}ms ease, top ${ANIM}ms ease, width ${ANIM}ms ease, height ${ANIM}ms ease` : "none";
      const html = nodeInner(n, opened); if (el._h !== html) { el.innerHTML = html; el._h = html; }
      Object.assign(el.style, { left: r.x + "px", top: r.y + "px", width: r.w + "px", height: r.h + "px", zIndex: String(ancestors(n.id).length) });
      if (fresh) requestAnimationFrame(() => { el.style.transition = `opacity ${animate ? ANIM : 120}ms ease ${animate ? ANIM * 0.6 : 0}ms`; el.style.opacity = "1"; });
    }
    [...host.children].forEach((el) => { if (!seen.has(el.dataset.id)) el.remove(); });
    drawEdges(animate);
  }
  function drawEdges(animate) {
    const L = X.layout, svg = $("#xedges"), lab = $("#xlabels");
    let p = "", l = "";
    // the selection is a SUBTREE: when the selected box is opened, its arrows follow onto the boxes inside it
    const inside = (id) => !!X.sel && (id === X.sel || ancestors(id).includes(X.sel));
    for (const e of X.edges) {
      const r = L.edges[e.id]; if (!r || !r.sections) continue;
      const a = inside(e.from), b = inside(e.to);
      const hot = !!X.sel && a !== b, dim = !!X.sel && !hot && !(a && b);
      for (const s of r.sections) {
        const pts = [s.startPoint, ...(s.bendPoints || []), s.endPoint];
        p += `<path class="xe k-${e.kind} s-${e.style || "solid"} ${e.rolled ? "rolled" : ""} ${hot ? "hot" : ""} ${dim ? "dim" : ""}" d="M${pts.map((q) => `${q.x},${q.y}`).join("L")}" marker-end="url(#xarrow${hot ? "h" : ""})"/>`;
      }
      (r.labels || []).forEach((lb) => {
        l += `<div class="xl k-${e.kind} ${e.rolled ? "rolled" : ""} ${hot ? "hot" : ""} ${dim ? "dim" : ""}" data-xedge="${esc(e.id)}" style="left:${lb.x}px;top:${lb.y}px;width:${lb.width}px;min-height:${lb.height}px">${esc(lb.text)}</div>`;
      });
    }
    // focus links: what the selected box *is* elsewhere (e.g. the model in the lineage) — drawn only for the selection
    if (X.sel) {
      for (const e of X.tree.edges) {
        if (!e.focus) continue;
        const a = rep(e.from), b = rep(e.to); if (!a || !b || a === b) continue;
        if (inside(a) === inside(b)) continue; // only links that leave the selected box (or what is inside it)
        const A = L.nodes[a], B = L.nodes[b]; if (!A || !B) continue;
        const x1 = A.x + A.w / 2, y1 = A.y + A.h, x2 = B.x + B.w / 2, y2 = B.y;
        const cy = (y1 + y2) / 2;
        p += `<path class="xe k-bind hot" d="M${x1},${y1} C${x1},${cy} ${x2},${cy} ${x2},${y2}" marker-end="url(#xarrowh)"/>`;
        const other = X.byId[inside(a) ? b : a];
        l += `<div class="xl k-bind hot" data-xfocus="${esc(e.to)}" style="left:${(x1 + x2) / 2 - 70}px;top:${cy - 9}px;width:140px">is → ${esc(other.title)}</div>`;
      }
    }
    svg.setAttribute("width", L.w + 40); svg.setAttribute("height", L.h + 40);
    svg.innerHTML = `<defs><marker id="xarrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" fill="#6e7681"/></marker>
      <marker id="xarrowh" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" fill="#f0883e"/></marker></defs>${p}`;
    lab.innerHTML = l;
    if (animate) { svg.classList.remove("fadein"); lab.classList.remove("fadein"); void svg.offsetWidth; svg.classList.add("fadein"); lab.classList.add("fadein"); }
  }

  // ------------------------------------------------------------------ camera
  function fitRect(r, pad = 30) {
    const v = vp(), dw = document.body.classList.contains("drawer-open") && innerWidth > 900 ? 0 : 0;
    const W0 = v.clientWidth - dw, H0 = v.clientHeight - 56;
    const k = Math.min(1.2, Math.max(0.05, Math.min(W0 / (r.w + pad * 2), H0 / (r.h + pad * 2))));
    return { k, x: (W0 - r.w * k) / 2 - r.x * k, y: 56 + (H0 - r.h * k) / 2 - r.y * k };
  }
  function fit(animate = true, minK = 0) { // fit everything; if that is unreadable, start at the left of what is open
    if (!X.layout) return; X.cam = fitRect({ x: 0, y: 0, w: X.layout.w, h: X.layout.h });
    if (X.cam.k < minK) {
      const opened = [...X.open].map((id) => X.layout.nodes[id]).filter(Boolean).sort((a, b) => b.w * b.h - a.w * a.h)[0];
      const r = opened || { x: 0, y: 0, h: X.layout.h }; const v = vp();
      X.cam = { k: minK, x: 24 - r.x * minK + (opened ? 0 : 0), y: 64 + Math.max(0, (v.clientHeight - 64 - r.h * minK) / 2) - r.y * minK };
    }
    apply(animate);
  }
  function flyToNode(id) {
    const r = X.layout?.nodes[id]; if (!r) return;
    const v = vp(); const k = Math.max(X.cam.k, Math.min(1, (v.clientWidth * 0.5) / r.w));
    X.cam = { k, x: v.clientWidth / 2 - (r.x + r.w / 2) * k, y: v.clientHeight / 2 - (r.y + Math.min(r.h, 200) / 2) * k }; apply(true);
  }

  // ------------------------------------------------------------------ actions
  function toggle(id) {
    if (!visKids(id).length) return;
    if (X.open.has(id)) { X.open.delete(id); X.tree.nodes.forEach((n) => { if (ancestors(n.id).includes(id)) X.open.delete(n.id); }); }
    else X.open.add(id);
    const opening = X.open.has(id);
    save(); hidePop(); relayout(id, { zoomTo: opening });
  }
  function select(id, openPanel = true) {
    X.sel = id; draw(false);
    const n = X.byId[id]; if (openPanel && n?.anchor && S.ent[n.anchor]) openDrawer(n.anchor);
    const r = X.layout?.nodes[id], dr = $("#drawer");
    if (r && openPanel && dr && !dr.classList.contains("hidden") && innerWidth > 900) { // move the box out from under the panel
      const vr = vp().getBoundingClientRect(), limit = dr.getBoundingClientRect().left - vr.left - 24;
      const right = Math.min(r.x + r.w, r.x + 420) * X.cam.k + X.cam.x;
      if (right > limit) { X.cam = { ...X.cam, x: X.cam.x - (right - limit) }; apply(true); }
    }
  }
  function reveal(id) {
    if (!X.byId[id]) return;
    const n = X.byId[id]; if (n.lens === "plan") X.lens.plan = true; if (n.lens === "history") X.lens.history = true;
    ancestors(id).slice(1).forEach((a) => X.open.add(a)); save(); tools();
    X.sel = id; relayout(null, { focus: id });
  }
  function showPop(id, el, host) {
    const n = X.byId[id], b = n?.badges || {}; if (!n) return;
    const sec = (title, list, max = 4) => list && list.length ? `<div class="xps"><h5>${title}</h5>${linkList(list, max)}</div>` : "";
    const plans = (b.plan || []).map((p) => { const pl = items("plans").find((x) => "plan:" + x.id === p); const cur = (pl?.revisions || []).find((r) => r.status === "current");
      const old = (pl?.revisions || []).filter((r) => r.status === "superseded").length;
      return pl ? `<div class="xli"><a href="#" ${open(p)}>${esc(pl.title)}</a><div class="small muted">now: ${esc(cur?.title || "")}${old ? ` · ${old} earlier path${old > 1 ? "s" : ""} replaced` : ""}</div></div>` : ""; }).join("");
    const html = `<div class="xpt">${esc(n.title)}</div>${sec("⚠ Loose ends", b.loose)}${plans ? `<div class="xps"><h5>◷ Plan ahead</h5>${plans}</div>` : ""}${sec("⚖ Why it is this way", b.why, 3)}${reasonList("✖ Not pursued / held", b.dropped, 3)}
      <div class="small muted">Click the box for everything in the right panel.</div>`;
    const pop = $("#xpop"); pop.innerHTML = html; pop.classList.remove("hidden");
    const vr = (host || vp()).getBoundingClientRect(), r = el.getBoundingClientRect();
    const pw = Math.min(340, vr.width - 16); pop.style.width = pw + "px";
    let left = Math.min(Math.max(8, r.left - vr.left + r.width / 2 - pw / 2), vr.width - pw - 8);
    pop.style.left = left + "px"; pop.style.top = "0px";
    const ph = pop.offsetHeight; let top = r.top - vr.top - ph - 10; if (top < 8) top = r.bottom - vr.top + 10;
    pop.style.top = top + "px";
  }
  function reasonList(title, list, max) { // title + the one-line result that explains why it stopped
    const a = (list || []).filter((x) => S.ent[x]); if (!a.length) return "";
    return `<div class="xps"><h5>${title}</h5>${a.slice(0, max).map((x) => { const o = S.ent[x].obj || {};
      return `<div class="xli"><a href="#" ${open(x)}>${esc(S.ent[x].title)}</a><div class="small muted">${esc(String(o.result || o.why || "").slice(0, 140))}</div></div>`; }).join("")}
      ${a.length > max ? `<div class="muted small">… ${a.length - max} more in the right panel</div>` : ""}</div>`;
  }
  function hidePop() { clearTimeout(X.popT); $("#xpop")?.classList.add("hidden"); }
  function edgeEntity(id) {
    const g = X.edges.find((e) => e.id === id); if (!g) return null;
    const a = "edge:" + id;
    addEnt(a, "link", { what_moves: g.label, links: g.list.length, _from: anchorOf(g.from), _to: anchorOf(g.to), _fromT: X.byId[g.from]?.title, _toT: X.byId[g.to]?.title, _list: g.list }, `${X.byId[g.from]?.title} → ${X.byId[g.to]?.title}`, null);
    return a;
  }
  function tools() {
    const t = $("#xtools"); if (!t) return;
    t.innerHTML = `<button class="btn ${X.lens.plan ? "on" : ""}" data-xlens="plan" title="show planned work and plan revisions">◷ Plan ahead</button>
      <button class="btn ${X.lens.history ? "on" : ""}" data-xlens="history" title="show abandoned, retired and superseded lines">✖ Not pursued</button>
      <span class="sep"></span><button class="btn" data-xtool="fit" title="fit (F)">⤢ Fit</button><button class="btn" data-xtool="close" title="close every box">⤡ Close all</button>
      <span class="muted small xhint">double-click a box to open it · click for details</span>`;
  }

  // ------------------------------------------------------------------ view
  async function loadElk() {
    if (X.elk) return;
    if (!window.ELK) await new Promise((ok, bad) => { const s = document.createElement("script"); s.src = "vendor/elk.bundled.js"; s.onload = ok; s.onerror = bad; document.head.appendChild(s); });
    X.elk = new window.ELK();
  }
  async function loadTree() {
    const t = await (await fetch("/api/tree")).json();
    X.tree = t; X.byId = {}; X.kids = {};
    t.nodes.forEach((n) => { X.byId[n.id] = n; (X.kids[n.parent] ||= []).push(n); });
    X.kids[undefined] = X.kids[null];
    registerTree();
    [...X.open].forEach((id) => { if (!X.byId[id]) X.open.delete(id); });
    if (X.firstVisit && !X.open.size) { const first = t.nodes.find((n) => !n.parent); if (first) X.open.add(first.id); X.firstVisit = false; } // start with the first group open
  }
  VIEWS_FN.explore = async (param) => {
    $("#main").innerHTML = `<div id="xvp"><div id="xworld"><svg id="xedges"></svg><div id="xnodes"></div><div id="xlabels"></div></div>
      <div id="xtools"></div><div id="xpop" class="hidden"></div><div id="xload" class="muted">Laying out…</div></div>`;
    tools();
    try { await Promise.all([loadElk(), loadTree()]); } catch (err) { $("#xload").textContent = "Could not load the explore graph: " + err; return; }
    if (curView() !== "explore") return;
    $("#xload")?.remove();
    wire();
    const target = param && X.byId[param] ? param : null;
    if (target) reveal(target); else relayout(null, { fit: true });
  };

  function wire() {
    const v = vp(); const ptrs = new Map(); let drag = null, moved = false, pinch = null;
    const on = (el, ev, fn, opt) => { el.addEventListener(ev, fn, opt); X.listeners.push(() => el.removeEventListener(ev, fn, opt)); };
    on(v, "wheel", (e) => {
      e.preventDefault(); const r = v.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
      const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), k = Math.min(3, Math.max(0.05, X.cam.k * f));
      X.cam = { k, x: mx - ((mx - X.cam.x) * k) / X.cam.k, y: my - ((my - X.cam.y) * k) / X.cam.k }; apply(false); hidePop();
    }, { passive: false });
    on(v, "pointerdown", (e) => {
      if (e.target.closest("#xtools,#xpop,button,a,.xl,[data-pop]")) return;
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = false;
      if (ptrs.size === 1) drag = { x: e.clientX, y: e.clientY, cx: X.cam.x, cy: X.cam.y };
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: X.cam.k, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, cx: X.cam.x, cy: X.cam.y }; drag = null; }
    });
    on(window, "pointermove", (e) => {
      if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && ptrs.size === 2) {
        const [a, b] = [...ptrs.values()], r = v.getBoundingClientRect(), d = Math.hypot(a.x - b.x, a.y - b.y);
        const k = Math.min(3, Math.max(0.05, (pinch.k * d) / pinch.d)), mx = pinch.mx - r.left, my = pinch.my - r.top;
        X.cam = { k, x: mx - ((mx - pinch.cx) * k) / pinch.k, y: my - ((my - pinch.cy) * k) / pinch.k }; moved = true; apply(false); return;
      }
      if (drag) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 4) moved = true; if (moved) { X.cam = { ...X.cam, x: drag.cx + dx, y: drag.cy + dy }; apply(false); hidePop(); } }
    });
    const up = (e) => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; if (!ptrs.size) drag = null; };
    on(window, "pointerup", up); on(window, "pointercancel", up);
    on(v, "click", (e) => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
    on(v, "click", (e) => {
      const lens = e.target.closest("[data-xlens]"); if (lens) { X.lens[lens.dataset.xlens] = !X.lens[lens.dataset.xlens]; save(); tools(); relayout(X.sel); return; }
      const tool = e.target.closest("[data-xtool]");
      if (tool) { if (tool.dataset.xtool === "fit") fit(true, 0.5); else { X.open.clear(); save(); X.sel = null; relayout(null, { fit: true }); } return; }
      const tg = e.target.closest("[data-xtog]"); if (tg) { e.stopPropagation(); toggle(tg.dataset.xtog); return; }
      const pp = e.target.closest("[data-pop]"); if (pp) { e.stopPropagation(); showPop(pp.dataset.pop, pp.closest(".xn")); return; }
      const jm = e.target.closest("[data-xjump]"); if (jm) { e.stopPropagation(); reveal(jm.dataset.xjump); return; }
      const xf = e.target.closest("#xlabels [data-xfocus]"); if (xf) { e.stopPropagation(); reveal(xf.dataset.xfocus); return; }
      const ed = e.target.closest("[data-xedge]"); if (ed) { const a = edgeEntity(ed.dataset.xedge); if (a) openDrawer(a); return; }
      if (e.target.closest("#xpop")) return;
      const nd = e.target.closest(".xn");
      if (nd) { const id = nd.dataset.id; const opened = isOpen(id); if (!opened || e.target.closest(".xh")) select(id); }
      else { hidePop(); if (X.sel) { X.sel = null; draw(false); } }
    });
    on(v, "dblclick", (e) => {
      const nd = e.target.closest(".xn"); if (!nd || e.target.closest("button,a,.xb")) return;
      const id = nd.dataset.id; if (isOpen(id) && !e.target.closest(".xh")) return; e.preventDefault(); toggle(id);
    });
    on(v, "mouseover", (e) => {
      const nd = e.target.closest(".xn"); if (!nd || e.pointerType === "touch") return;
      if (e.target.closest("#xpop")) { clearTimeout(X.popT); return; }
      const n = X.byId[nd.dataset.id]; const b = n?.badges || {};
      if (!((b.loose || []).length + (b.plan || []).length + (b.why || []).length + (b.dropped || []).length)) return;
      if (isOpen(n.id) && !e.target.closest(".xh")) return;
      clearTimeout(X.popT); X.popT = setTimeout(() => showPop(n.id, nd), 380);
    });
    on(v, "mouseout", (e) => { if (!e.relatedTarget || !e.relatedTarget.closest?.("#xpop,.xn")) { clearTimeout(X.popT); X.popT = setTimeout(hidePop, 350); } });
    on($("#xpop"), "mouseenter", () => clearTimeout(X.popT));
    on(window, "keydown", (e) => {
      if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
      if (e.key === "f" || e.key === "F") fit(true, 0.5);
      if (e.key === "Escape") { hidePop(); X.sel = null; draw(false); }
      if (e.key === "Enter" && X.sel) toggle(X.sel);
    });
  }
  window.exploreCleanup = () => { X.listeners.forEach((f) => f()); X.listeners = []; X.seq++; hidePop(); };
  document.addEventListener("click", (e) => {
    const f = e.target.closest("#drawer [data-xfocus]"); if (!f) return; e.preventDefault();
    if (curView() === "explore" && X.tree) reveal(f.dataset.xfocus); else location.hash = "#/explore/" + encodeURIComponent(f.dataset.xfocus);
  });
  window.atlasExplore = X; // for tests / console
  // shared with the Map: the same badges and pop-up on the same boxes (map boxes are tree nodes with the same ids)
  async function ensureTree() { if (!X.tree) await loadTree(); return X.tree; }
  window.atlasX = { ensureTree, badgeHtml: (id) => (X.byId[id] ? badgeHtml(X.byId[id]) : ""), hasBadges: (id) => { const b = X.byId[id]?.badges || {}; return !!((b.why || []).length + (b.dropped || []).length + (b.plan || []).length + (b.loose || []).length); },
    showPop, hidePop, byId: (id) => X.byId[id] };
})();
