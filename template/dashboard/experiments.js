/* Project Atlas — Experiments: the branched tree of every experiment per arm (git-graph style), the effort view
   (where the work went, open loops, reproducibility coverage, progress frontiers) and the original table.
   Data: /api/experiments (dashboard/lineage.py). Register new runs with `serve.py --exp-open/--exp-close`. */
"use strict";
(() => {
  const RH = 36, LX = 18, X0 = 14;
  const E = { lin: null, byId: {}, open: new Set(JSON.parse(localStorage.getItem("atlas.e.open") || "[]")), hide: new Set(JSON.parse(localStorage.getItem("atlas.e.hide") || "[]")), loops: false, q: "" };
  const OUT = { adopted: "#3fb950", held: "#d29922", abandoned: "#f85149", inconclusive: "#8b949e", running: "#58a6ff", unknown: "#6e7681" };
  const LOOP = { running: "running", "needs decision": "needs a decision", parked: "parked (held, nothing built on it)" };
  const save = () => { localStorage.setItem("atlas.e.open", JSON.stringify([...E.open])); localStorage.setItem("atlas.e.hide", JSON.stringify([...E.hide])); };
  const tableView = VIEWS_FN.experiments;

  async function load() {
    E.lin = await (await fetch("/api/experiments")).json();
    E.byId = Object.fromEntries(E.lin.rows.map((r) => [r.id, r]));
  }
  const storyTitle = (id) => S.ent["story:" + id]?.title || id;
  const keyText = (r) => r.key ? `<span class="ek">${esc(r.key.name)} <b>${esc(String(r.key.text).slice(0, 26))}</b></span>` : "";

  // ------------------------------------------------------------------ drawer: lineage of an experiment / arm
  const prevSpecial = window.drawerSpecial;
  window.drawerSpecial = (e) => (prevSpecial ? prevSpecial(e) || "" : "") + special(e);
  function special(e) {
    if (!E.lin) { load().then(() => S.drawer === e.anchor && refreshDrawer()); return ""; }
    if (e.type === "experiment") {
      const r = E.byId[e.anchor.slice(4)]; if (!r) return "";
      const a = (id) => `<a href="#" ${open("exp:" + id)}>${esc(E.byId[id]?.title || id)}</a> ${pill(E.byId[id]?.outcome)}`;
      return `<div class="section elin"><h4>Lineage</h4>
        <div><span class="muted small elab">built on</span> ${r.parent ? a(r.parent) : "<i>a new line of work</i>"} <span class="ebasis b-${esc(r.basis)}">${esc(r.basis)}</span></div>
        ${r.change ? `<div><span class="muted small elab">changed</span> ${esc(r.change)}</div>` : ""}
        ${r.criterion ? `<div><span class="muted small elab">success rule</span> ${esc(r.criterion)}</div>` : ""}
        ${r.children.length ? `<div><span class="muted small elab">led to</span> ${r.children.map(a).join(" · ")}</div>` : ""}
        ${r.loop ? `<div class="eloop l-${esc(r.loop.replace(" ", "-"))}">open loop: ${esc(LOOP[r.loop])}${r.age_days != null ? ` · ${r.age_days} days` : ""}</div>` : ""}
        <div style="margin-top:6px"><a href="#/experiments/tree/${esc(r.story)}" data-eflash="${esc(r.id)}">Show in the experiment tree ⑂</a></div></div>`;
    }
    if (e.type === "story") {
      const arm = E.lin.arms.find((x) => x.id === e.anchor.slice(6)); if (!arm) return "";
      return `<div class="section"><a href="#/experiments/tree/${esc(arm.id)}">Experiment tree for this arm ⑂</a> <span class="muted small">${arm.rows.length} experiments · ${arm.open} open loops</span></div>`;
    }
    return "";
  }

  // ------------------------------------------------------------------ shared bits
  function outcomeBar(counts, total, w = 120) {
    let x = 0;
    return `<svg class="ebar" width="${w}" height="8">${Object.keys(OUT).filter((k) => counts[k]).map((k) => { const ww = (counts[k] / total) * w; const s = `<rect x="${x}" y="0" width="${Math.max(1, ww - 1)}" height="8" rx="2" fill="${OUT[k]}"><title>${counts[k]} ${k}</title></rect>`; x += ww; return s; }).join("")}</svg>`;
  }
  function frontierSvg(arm, w = 150, h = 34, big = false) {
    const f = arm.frontier; if (!f || f.length < 4) return "";
    const vs = f.map((p) => p.value), lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1;
    const X = (i) => 4 + (i / (f.length - 1)) * (w - 8), Y = (v) => (arm.lower_is_better ? 4 + ((v - lo) / span) * (h - 8) : h - 4 - ((v - lo) / span) * (h - 8));
    let best = "", prev = null;
    f.forEach((p, i) => { if (p.best == null) return; const y = Y(p.best); best += prev == null ? `M${X(i)},${y}` : `H${X(i)}V${y}`; prev = y; });
    return `<svg class="efront${big ? " big" : ""}" width="${w}" height="${h}"><path d="${best}" fill="none" stroke="#7aa2ff" stroke-width="${big ? 2 : 1.4}"/>
      ${f.map((p, i) => `<circle cx="${X(i)}" cy="${Y(p.value)}" r="${big ? 3.6 : 2.2}" fill="${OUT[p.outcome] || "#888"}" ${big ? `data-eopen="${esc(p.id)}" style="cursor:pointer"` : ""}><title>${esc(E.byId[p.id]?.title || p.id)}: ${p.value}</title></circle>`).join("")}</svg>`;
  }
  const visible = (r) => !E.hide.has(r.outcome) && (!E.loops || r.loop) && (!E.q || JSON.stringify([r.title, r.change, r.id, r.key?.name]).toLowerCase().includes(E.q));

  // ------------------------------------------------------------------ tree (git-graph per arm)
  function armHtml(arm) {
    const rows = arm.rows.map((id) => E.byId[id]).filter(visible), isOpen = E.open.has(arm.id) || !!E.q || E.loops;
    if (!rows.length) return "";
    const total = arm.rows.length;
    const headr = `<div class="eh" data-earm="${esc(arm.id)}"><span class="ecaret">${isOpen ? "▾" : "▸"}</span>
      <b>${esc(arm.title)}</b> ${pill(arm.status)} <span class="muted small">${total} experiments · ${esc(arm.first)} → ${esc(arm.last)} · ${arm.branches.length} branch${arm.branches.length > 1 ? "es" : ""}</span>
      ${outcomeBar(arm.counts, total)} ${arm.open ? `<span class="eopen" title="open loops">◌ ${arm.open} open</span>` : ""}
      <span class="eh-r">${arm.key && arm.frontier.length >= 4 ? `<span class="muted small">${esc(arm.key)}${arm.lower_is_better ? " ↓" : " ↑"}</span> ${frontierSvg(arm)}` : ""}</span></div>`;
    if (!isOpen) return `<section class="earm">${headr}</section>`;
    // lanes: one column per branch; rows in time order
    const lanes = arm.branches, laneX = (b) => X0 + Math.max(0, lanes.indexOf(b)) * LX, railW = X0 * 2 + (lanes.length - 1) * LX;
    const rowIdx = Object.fromEntries(rows.map((r, i) => [r.id, i]));
    const H = rows.length * RH;
    let paths = "", dots = "";
    rows.forEach((r, i) => {
      const x = laneX(r.branch), y = i * RH + RH / 2;
      if (r.parent && rowIdx[r.parent] != null) {
        const p = E.byId[r.parent], px = laneX(p.branch), py = rowIdx[r.parent] * RH + RH / 2;
        const d = px === x ? `M${px},${py + 7}V${y - 7}` : `M${px},${py + 7}V${Math.max(py + 7, y - RH * 0.75)}C${px},${y - RH * 0.35} ${x},${y - RH * 0.6} ${x},${y - 7}`;
        paths += `<path class="eedge b-${esc(r.basis)}" data-e="${esc(r.id)}" data-p="${esc(r.parent)}" d="${d}" stroke="${OUT[p.outcome] === OUT.abandoned ? "#6e7681" : "#4f6a8f"}"/>`;
      } else if (r.parent) { // parent in another arm or filtered out
        paths += `<path class="eedge b-${esc(r.basis)} ext" d="M${x},${Math.max(0, y - RH / 2)}V${y - 7}"/>`;
      }
      const c = OUT[r.outcome] || OUT.unknown;
      dots += r.outcome === "abandoned" ? `<g class="enode" data-e="${esc(r.id)}"><circle cx="${x}" cy="${y}" r="6.5" fill="#1a0f12" stroke="${c}" stroke-width="1.6"/><path d="M${x - 3},${y - 3}L${x + 3},${y + 3}M${x + 3},${y - 3}L${x - 3},${y + 3}" stroke="${c}" stroke-width="1.8"/></g>`
        : r.outcome === "held" || r.outcome === "inconclusive" ? `<g class="enode" data-e="${esc(r.id)}"><circle cx="${x}" cy="${y}" r="6" fill="#0b0f14" stroke="${c}" stroke-width="2.2"/></g>`
        : `<g class="enode ${r.outcome === "running" ? "run" : ""}" data-e="${esc(r.id)}"><circle cx="${x}" cy="${y}" r="6.5" fill="${c}"/></g>`;
    });
    const laneHead = lanes.length > 1 ? `<div class="elanes" style="width:${railW}px">${lanes.map((b, i) => `<span style="left:${X0 + i * LX - 4}px" title="branch: ${esc(b)}">${i === 0 ? "main" : esc(b)}</span>`).join("")}</div>` : "";
    const rowsHtml = rows.map((r) => `<div class="erow ${r.loop ? "loop" : ""}" data-e="${esc(r.id)}" ${open("exp:" + r.id)} style="height:${RH}px;padding-left:${railW + 8}px">
        <span class="ed mono"><span class="ey">${esc(r.date.slice(0, 5))}</span>${esc(r.date.slice(5))}</span>
        <span class="et"><b>${esc(r.title)}</b>${r.change ? `<span class="ec">↳ ${esc(r.change)}</span>` : ""}</span>
        ${keyText(r)}<span class="eo" style="color:${OUT[r.outcome] || "#888"}">${esc(r.outcome)}</span>
        ${r.loop ? `<span class="eloop l-${esc(r.loop.replace(" ", "-"))}" title="${esc(LOOP[r.loop])}">◌ ${esc(r.loop)}</span>` : ""}
        <span class="elinks">${r.report ? `<a href="#" data-ref="${esc(r.report)}" title="report">📄</a>` : ""}${r.commit ? `<a href="#" data-ref="commit:${esc(r.commit)}" title="commit ${esc(r.commit)}">⎇</a>` : ""}${r.wandb ? `<a href="${esc(r.wandb)}" target="_blank" title="W&B run">W&B</a>` : ""}${cnt("exp:" + r.id)}</span></div>`).join("");
    return `<section class="earm open">${headr}<div class="ebody">${laneHead}<div class="egraph" style="height:${H}px">
      <svg class="erail" width="${railW}" height="${H}">${paths}${dots}</svg>${rowsHtml}</div></div></section>`;
  }
  function treeView(param) {
    const arms = E.lin.arms.filter((a) => !param || a.id === param);
    if (param) E.open.add(param);
    const total = E.lin.total, o = E.lin.open;
    $("#e-body").innerHTML = `<div class="elegend muted small">
        <span><i class="lg a"></i>adopted</span><span><i class="lg h"></i>held</span><span><i class="lg i"></i>inconclusive</span><span><i class="lg x">✕</i>abandoned</span><span><i class="lg r"></i>running</span>
        <span>── built on (stated) · ┄ built on (inferred)</span><span>◌ open loop</span>
        ${param ? `<a href="#/experiments/tree">← all ${E.lin.arms.length} arms</a>` : `<span>${total} experiments in ${E.lin.arms.length} arms · ${(o.running || 0) + (o["needs decision"] || 0) + (o.parked || 0)} open loops</span>`}</div>
      ${arms.map(armHtml).join("") || `<p class="muted">Nothing matches the filters.</p>`}`;
  }

  // ------------------------------------------------------------------ effort
  function effortView() {
    const L = E.lin, rows = L.rows, n = L.total;
    const months = [...new Set(rows.map((r) => r.date.slice(0, 7)).filter(Boolean))].sort();
    const span = []; if (months.length) { let [y, m] = months[0].split("-").map(Number); const [y1, m1] = months[months.length - 1].split("-").map(Number); while (y < y1 || (y === y1 && m <= m1)) { span.push(`${y}-${String(m).padStart(2, "0")}`); m++; if (m > 12) { m = 1; y++; } } }
    const active = span.filter((mm) => rows.some((r) => r.date.startsWith(mm)));
    const cols = active; // compress idle months: show only months with work (gaps marked)
    const cell = (arm, mm) => { const rs = arm.rows.map((id) => E.byId[id]).filter((r) => r.date.startsWith(mm));
      return `<td class="ecell">${rs.map((r) => `<i style="background:${OUT[r.outcome]}" ${open("exp:" + r.id)} title="${esc(r.date)} · ${esc(r.title)} (${esc(r.outcome)})"></i>`).join("")}</td>`; };
    const loops = rows.filter((r) => r.loop).sort((a, b) => (b.age_days || 0) - (a.age_days || 0));
    const pct = (k) => Math.round((100 * L.coverage[k]) / n);
    const st = L.stated_parents;
    $("#e-body").innerHTML = `
      <div class="grid ekpis">
        <div class="card kpi"><div class="l">Experiments</div><div class="v">${n}</div><div class="t">${L.arms.length} arms · ${months[0] || ""} → ${months[months.length - 1] || ""}</div></div>
        <div class="card kpi ${loops.length ? "warn" : ""}"><div class="l">Open loops</div><div class="v">${loops.length}</div><div class="t">${L.open.running || 0} running · ${L.open["needs decision"] || 0} need a decision · ${L.open.parked || 0} parked</div></div>
        <div class="card kpi"><div class="l">Outcomes</div><div class="v">${Math.round(100 * (rows.filter((r) => r.outcome === "adopted").length / n))}% adopted</div><div class="t">${outcomeBar(Object.fromEntries(Object.keys(OUT).map((k) => [k, rows.filter((r) => r.outcome === k).length])), n, 170)}</div></div>
        <div class="card kpi ${pct("wandb") < 50 ? "warn" : ""}"><div class="l">Reproducible from links</div><div class="v">${pct("report")}% report</div><div class="t">${pct("commit")}% commit · ${pct("wandb")}% W&B run</div></div>
        <div class="card kpi"><div class="l">Lineage</div><div class="v">${Math.round((100 * st) / n)}% stated</div><div class="t">parent named in the experiment's text/report; the rest inferred</div></div>
      </div>
      <h3>Where the effort went <span class="muted small">(one square per experiment, coloured by outcome; months without experiments are skipped)</span></h3>
      <div class="eheat"><table><tr><th></th>${cols.map((mm, i) => `<th class="${i && span.indexOf(mm) - span.indexOf(cols[i - 1]) > 1 ? "gap" : ""}">${esc(mm.slice(2).replace("-", "/"))}</th>`).join("")}<th>total</th></tr>
        ${L.arms.slice().sort((a, b) => b.rows.length - a.rows.length).map((a) => `<tr><td class="ename"><a href="#/experiments/tree/${esc(a.id)}">${esc(a.title)}</a></td>${cols.map((mm) => cell(a, mm)).join("")}<td class="small">${a.rows.length}</td></tr>`).join("")}</table></div>
      <h3>Open loops <span class="muted small">(oldest first — each one is a decision or a run nobody has closed)</span></h3>
      <table class="t">${loops.map((r) => `<tr class="click" ${open("exp:" + r.id)}><td><span class="eloop l-${esc(r.loop.replace(" ", "-"))}">◌ ${esc(r.loop)}</span></td><td class="small mono">${esc(r.date)}<div class="muted">${r.age_days ?? "?"} days</div></td>
        <td><b>${esc(r.title)}</b><div class="muted small">${esc(storyTitle(r.story))}${r.criterion ? " · rule: " + esc(r.criterion) : ""}</div></td><td class="small">${esc((S.ent["story:" + r.story]?.obj?.next || "").slice(0, 170))}</td></tr>`).join("")}</table>
      <h3>Progress frontiers <span class="muted small">(each arm's most-reported metric over its experiments; line = best so far among non-abandoned runs; up is always better)</span></h3>
      <div class="efronts">${L.arms.filter((a) => a.frontier.length >= 4).map((a) => `<div class="card"><div><b>${esc(a.title)}</b> <span class="muted small">${esc(a.key)} ${a.lower_is_better ? "(lower is better)" : "(higher is better)"}</span></div>${frontierSvg(a, 300, 110, true)}
        <div class="muted small">${a.frontier.length} runs · best ${esc(String(+Number(a.frontier[a.frontier.length - 1].best).toPrecision(4)))} · values as reported (splits can differ between runs)</div></div>`).join("")}</div>
      <p class="muted small">Register new runs before they start: <code>python3 dashboard/serve.py --exp-open ID --story S --parent P --title T --question Q --criterion "rule"</code>, close them with <code>--exp-close ID --outcome … --result "…" --metric name=value</code>. They appear here as running, then as closed, in the right place in the tree.</p>`;
  }

  // ------------------------------------------------------------------ view + wiring
  VIEWS_FN.experiments = async (param) => {
    const [sub, arm] = (param || "tree").split("/");
    const tabs = `<div class="seg" id="e-sub">${[["tree", "⑂ Tree"], ["effort", "▦ Effort"], ["table", "☰ Table"]].map(([k, l]) => `<a href="#/experiments/${k}" class="${(sub || "tree") === k ? "on" : ""}">${l}</a>`).join("")}</div>`;
    if (sub === "table") { tableView(); $("#main .page-head").insertAdjacentHTML("afterend", `<div class="toolbar">${tabs}</div>`); return; }
    $("#main").innerHTML = `${head("Experiments", "Every experiment as a branched tree per arm of work: what each one built on, what it changed, how it ended — and which loops are still open.")}
      <div class="toolbar">${tabs}
      ${sub === "effort" ? "" : `<span class="seg" id="e-hide">${Object.keys(OUT).map((k) => `<button data-o="${k}" class="${E.hide.has(k) ? "" : "on"}" style="--c:${OUT[k]}">${k}</button>`).join("")}</span>
      <label class="small"><input type="checkbox" id="e-loops" ${E.loops ? "checked" : ""}> open loops only</label><input id="e-q" placeholder="filter…" value="${esc(E.q)}">
      <button class="btn small" id="e-all">${E.open.size ? "collapse all" : "expand all"}</button>`}</div><div id="e-body" class="muted">Loading…</div>`;
    try { await load(); } catch (err) { $("#e-body").textContent = "Could not load /api/experiments: " + err; return; }
    if (curView() !== "experiments") return;
    const redraw = () => (sub === "effort" ? effortView() : treeView(arm));
    redraw();
    const m = $("#main");
    m.onclick = (ev) => {
      const h = ev.target.closest("[data-earm]"); if (h && !ev.target.closest("a")) { const id = h.dataset.earm; E.open.has(id) ? E.open.delete(id) : E.open.add(id); save(); redraw(); return; }
      const o = ev.target.closest("#e-hide [data-o]"); if (o) { const k = o.dataset.o; E.hide.has(k) ? E.hide.delete(k) : E.hide.add(k); save(); o.classList.toggle("on"); redraw(); return; }
      if (ev.target.closest("#e-all")) { if (E.open.size) E.open.clear(); else E.lin.arms.forEach((a) => E.open.add(a.id)); save(); $("#e-all").textContent = E.open.size ? "collapse all" : "expand all"; redraw(); return; }
      const d = ev.target.closest("[data-eopen]"); if (d) openDrawer("exp:" + d.dataset.eopen);
    };
    $("#e-loops") && ($("#e-loops").onchange = (ev) => { E.loops = ev.target.checked; redraw(); });
    $("#e-q") && ($("#e-q").oninput = (ev) => { E.q = ev.target.value.toLowerCase(); redraw(); });
    m.onmouseover = (ev) => { // hover a row: light up its whole lineage (ancestors + descendants)
      const r = ev.target.closest(".erow,.enode"); document.querySelectorAll(".erail .hot,.erow.hot").forEach((x) => x.classList.remove("hot")); if (!r) return;
      const id = r.dataset.e, on = new Set([id]); for (let p = E.byId[id]?.parent; p; p = E.byId[p]?.parent) on.add(p);
      const down = (x) => (E.byId[x]?.children || []).forEach((c) => { on.add(c); down(c); }); down(id);
      on.forEach((x) => document.querySelectorAll(`[data-e="${CSS.escape(x)}"]`).forEach((el) => el.classList.add("hot")));
    };
    const fl = sessionStorage.getItem("atlas.e.flash"); if (fl) { sessionStorage.removeItem("atlas.e.flash"); const el = document.querySelector(`.erow[data-e="${CSS.escape(fl)}"]`); if (el) { el.scrollIntoView({ block: "center" }); el.classList.add("flash"); } }
  };
  document.addEventListener("click", (e) => { const f = e.target.closest("[data-eflash]"); if (f) sessionStorage.setItem("atlas.e.flash", f.dataset.eflash); });
  window.atlasExperiments = E;
})();
