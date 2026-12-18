// "All work" screen. Reads data/*.json, groups work by what needs action first.
import {
  classify, applyFilters, groupItems, summarize, breakdown, scaleItems,
  dueText, formatDay, weekday, addDays, plural, GROUP_ORDER, QUICK, WEEK,
} from "./logic.js";

const STATUS_LABELS = { todo: "To do", in_progress: "In progress", client_review: "Client review", blocked: "Blocked", done: "Done" };
const PRIORITY_LABELS = { urgent: "Urgent", high: "High", normal: "Normal", low: "Low" };
const QUICK_LABELS = { all: "All", risk: "Late or blocked", week: "Due in 7 days", review: "Waiting on client", urgent: "Urgent" };
const GROUPS = {
  blocked: { title: "Blocked", hint: "Stuck until something is unblocked" },
  late: { title: "Late", hint: "Past due, most overdue first" },
  week: { title: "Due in the next 7 days", hint: "Today first" },
  later: { title: "Later", hint: "More than a week away" },
  done: { title: "Done", hint: "Finished work" },
};
const PAGE = 40; // rows rendered per group before "Show more"

const ICONS = {
  todo: '<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4.5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
  in_progress: '<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M6 1.5a4.5 4.5 0 0 1 0 9z" fill="currentColor"/></svg>',
  client_review: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1l5 5-5 5-5-5z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  blocked: '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="1" y="1" width="10" height="10" rx="2" fill="currentColor"/><path d="M3.5 6h5" stroke="var(--on-solid)" stroke-width="1.6" stroke-linecap="round"/></svg>',
  done: '<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="5" fill="currentColor"/><path d="M3.6 6.2l1.7 1.7 3.1-3.4" fill="none" stroke="var(--on-solid)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};
const CHEVRON = '<svg class="chev" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2.5 4.5L6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const $ = (s, r = document) => r.querySelector(s);
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const EMPTY_FILTERS = { q: "", client: "", owner: "", status: "", type: "", quick: "all" };
const state = {
  data: null, // { today, items }
  people: [],
  peopleMap: {},
  mode: "normal", // normal | empty | 5x
  f: { ...EMPTY_FILTERS },
  open: {}, // group key -> user's explicit open/closed choice
  shown: {}, // group key -> how many rows to render
  tab: "clients",
  error: false,
};

/* ---------- data ---------- */
async function load() {
  state.error = false;
  try {
    const [w, p] = await Promise.all([fetch("data/work-items.json"), fetch("data/people-and-clients.json")]);
    if (!w.ok || !p.ok) throw new Error("bad response");
    state.data = await w.json();
    const meta = await p.json();
    state.people = meta.people;
    state.peopleMap = Object.fromEntries(meta.people.map((x) => [x.initials, x]));
    state.clientOrder = meta.clients.map((c) => c.name);
  } catch (e) {
    console.error(e);
    state.error = true;
  }
}

let cache = { key: "", all: [] };
function currentItems() {
  const key = state.mode;
  if (cache.key === key) return cache.all;
  const { today, items } = state.data;
  const base = key === "empty" ? [] : key === "5x" ? scaleItems(items, state.people, 5) : items;
  cache = { key, all: base.map((i) => classify(i, today)) };
  return cache.all;
}

const filtersActive = () => Object.entries(state.f).some(([k, v]) => (k === "quick" ? v !== "all" : v !== ""));
const activeCount = () => Object.entries(state.f).filter(([k, v]) => k !== "q" && (k === "quick" ? v !== "all" : v !== "")).length;

/* ---------- URL + theme ---------- */
function readUrl() {
  const p = new URLSearchParams(location.search);
  const m = p.get("data");
  if (m === "empty" || m === "5x") state.mode = m;
  for (const k of Object.keys(EMPTY_FILTERS)) if (p.get(k)) state.f[k] = p.get(k);
  if (!QUICK[state.f.quick]) state.f.quick = "all";
}
function writeUrl() {
  const p = new URLSearchParams();
  if (state.mode !== "normal") p.set("data", state.mode);
  for (const [k, v] of Object.entries(state.f)) if (v && !(k === "quick" && v === "all")) p.set(k, v);
  const qs = p.toString();
  try { history.replaceState(null, "", qs ? `?${qs}` : location.pathname); } catch (e) { /* ignore */ }
}
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem("theme", t); } catch (e) { /* ignore */ }
  const btn = $("#theme-btn");
  btn.setAttribute("aria-label", t === "dark" ? "Switch to light theme" : "Switch to dark theme");
}

/* ---------- render pieces ---------- */
function avatars(owners) {
  return owners
    .map((o) => {
      const p = state.peopleMap[o];
      const label = p ? `${p.name}, ${p.role}` : o;
      return `<span class="av" title="${esc(label)}" aria-label="${esc(label)}">${esc(o)}</span>`;
    })
    .join("");
}

function row(it) {
  const due = dueText(it);
  const cls = ["row", it.group === "blocked" ? "is-blocked" : "", it.group === "late" ? "is-late" : "", it.status === "done" ? "is-done" : ""].join(" ");
  const lateBlocked = it.group === "blocked" && it.late; // blocked AND past due: keep the lateness visible
  return `<li class="${cls}">
    <span class="id">${esc(it.id)}</span>
    <div class="main-cell">
      <p class="t">${esc(it.title)}</p>
      <p class="meta">${esc(it.client)}<span class="sep">›</span>${esc(it.brand)}<span class="sep">·</span><span class="ty">${esc(it.type)}</span></p>
    </div>
    <span class="status s-${it.status}">${ICONS[it.status]}${STATUS_LABELS[it.status]}</span>
    <span class="prio p-${it.priority}">${PRIORITY_LABELS[it.priority]}</span>
    <span class="owners">${avatars(it.owners)}</span>
    <span class="due tone-${lateBlocked ? "late" : due.tone}"><b>${due.main}</b><small>${due.sub}</small></span>
  </li>`;
}

function renderList(all, filtered) {
  const host = $("#list");
  if (!filtered.length) {
    host.innerHTML = `<div class="state-box">
      <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M16 16l4.5 4.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
      <h2>No work matches</h2><p>Nothing fits these filters. Try removing one.</p>
      <button class="btn" type="button" data-act="clear">Clear filters</button></div>`;
    return;
  }
  const groups = groupItems(filtered);
  const big = all.length > 100;
  host.innerHTML = GROUP_ORDER.filter((g) => groups[g].length)
    .map((g) => {
      const list = groups[g];
      const defaultOpen = g === "done" ? false : g === "later" ? !big : true;
      const open = state.open[g] ?? (filtersActive() ? true : defaultOpen);
      const limit = state.shown[g] || PAGE;
      const rows = list.slice(0, limit).map(row).join("");
      const more = list.length > limit
        ? `<button class="more" type="button" data-more="${g}">Show ${Math.min(PAGE, list.length - limit)} more · ${list.length - limit} hidden</button>` : "";
      return `<section class="group g-${g}">
        <button class="group-head" type="button" data-group="${g}" aria-expanded="${open}">
          <h2>${GROUPS[g].title}</h2><span class="count">${list.length}</span><span class="hint">${GROUPS[g].hint}</span>${CHEVRON}
        </button>
        ${open ? `<ul class="rows">${rows}</ul>${more}` : ""}
      </section>`;
    })
    .join("");
}

function renderBriefing(all) {
  const s = summarize(all);
  const today = state.data.today;
  const f = state.f;

  // Q1: what is late or blocked?
  const clear = s.risk === 0;
  const worst = s.worst
    ? `<li>Worst: <b class="late-t">${esc(s.worst.id)}</b>, ${plural(-s.worst.diff, "day")} late</li>` : "";
  const q1 = `<button class="card risk ${clear ? "is-clear" : ""}" type="button" data-quick="risk" aria-pressed="${f.quick === "risk"}">
    <p class="q">1 · What's late or blocked?</p>
    <div class="big"><strong>${s.risk}</strong><span>${clear ? "nothing at risk" : "need action"}</span></div>
    <ul class="facts">
      <li><b>${s.blocked}</b> blocked · <b>${s.lateOnly}</b> late</li>
      ${worst}
    </ul></button>`;

  // Q2: what is due next? (next 8 days as bars)
  const max = Math.max(1, ...s.days);
  const bars = s.days.map((n, i) => {
    const d = addDays(today, i);
    const h = n ? Math.max(6, Math.round((n / max) * 34)) : 2;
    return `<div class="day ${i === 0 ? "is-today" : ""}" title="${weekday(d)} ${formatDay(d)}: ${plural(n, "job")} due">
      <div class="bar-wrap"><span class="c">${n || ""}</span><div class="bar" style="height:${h}px"></div></div>
      <span>${i === 0 ? "Today" : weekday(d).slice(0, 1)}</span></div>`;
  }).join("");
  const q2 = `<button class="card due-card" type="button" data-quick="week" aria-pressed="${f.quick === "week"}">
    <p class="q">2 · What's due next?</p>
    <div class="big"><strong>${s.dueToday}</strong><span>due today</span></div>
    <ul class="facts"><li><b>${s.dueTomorrow}</b> tomorrow · <b>${s.dueWeek}</b> in 7 days</li></ul>
    <div class="days" aria-hidden="true">${bars}</div></button>`;

  // Q3: where is the risk sitting?
  const isClients = state.tab === "clients";
  const rows = (isClients ? breakdown(all, (i) => [i.client]) : breakdown(all, (i) => i.owners))
    .sort((a, b) => b.risk - a.risk || b.open - a.open || a.key.localeCompare(b.key));
  const maxOpen = Math.max(1, ...rows.map((r) => r.open));
  const sel = isClients ? f.client : f.owner;
  const rrows = rows.map((r) => {
    const p = state.peopleMap[r.key];
    const name = isClients ? r.key : p ? p.name : r.key;
    const sub = !isClients && p ? `<small>${esc(p.role)}</small>` : "";
    const w = (r.open / maxOpen) * 100;
    const bl = r.open ? (r.blocked / r.open) * w : 0;
    const la = r.open ? (r.late / r.open) * w : 0;
    return `<button class="rrow" type="button" data-${isClients ? "client" : "owner"}="${esc(r.key)}" aria-pressed="${sel === r.key}">
      <span class="nm">${esc(name)}${sub}</span>
      <span class="meter" role="img" aria-label="${r.risk} of ${r.open} open jobs late or blocked"><i class="m-blocked" style="width:${bl}%"></i><i class="m-late" style="width:${la}%"></i></span>
      <span class="ct"><b class="${r.risk ? "" : "zero"}">${r.risk}</b> of ${r.open}</span></button>`;
  }).join("");
  const q3 = `<div class="card where ${state.q3All ? "expanded" : ""}">
    <div class="card-tabs"><p class="q">3 · Where is it stuck?</p>
      <div class="tabs" role="group" aria-label="Group by">
        <button type="button" data-tab="clients" aria-pressed="${isClients}">Clients</button>
        <button type="button" data-tab="people" aria-pressed="${!isClients}">People</button></div></div>
    <div class="rrows">${rrows}</div>
    <button class="where-more" type="button" data-act="q3more">${state.q3All ? "Show fewer" : `Show all ${rows.length}`}</button>
    <p class="legend"><span><i style="background:var(--blocked)"></i>Blocked</span><span><i style="background:var(--late);opacity:.7"></i>Late</span><span>late or blocked of open jobs</span></p>
  </div>`;

  const el = $("#briefing");
  el.hidden = false;
  el.innerHTML = q1 + q2 + q3;
  return s;
}

function renderSidebar(all) {
  const risk = new Map(breakdown(all, (i) => [i.client]).map((r) => [r.key, r.risk]));
  const names = [...new Set([...(state.clientOrder || []), ...all.map((i) => i.client)])].filter((c) => all.length ? all.some((i) => i.client === c) : true);
  $("#client-links").innerHTML = names.map((c) =>
    `<button class="nav-link ${state.f.client === c ? "is-active" : ""}" type="button" data-client="${esc(c)}"><span>${esc(c)}</span>${risk.get(c) ? `<span class="n" title="${risk.get(c)} late or blocked">${risk.get(c)}</span>` : ""}</button>`).join("");
}

function fillSelect(sel, placeholder, options, value) {
  sel.innerHTML = `<option value="">${placeholder}</option>` + options.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join("");
  sel.value = value;
  if (sel.value !== value) sel.value = "";
}

function renderToolbar(all, s) {
  $("#toolbar").hidden = false;
  const f = state.f;
  const uniq = (fn) => [...new Set(all.flatMap(fn))].sort();
  fillSelect($("#f-client"), "All clients", uniq((i) => [i.client]).map((c) => [c, c]), f.client);
  fillSelect($("#f-owner"), "Everyone", uniq((i) => i.owners).map((o) => [o, state.peopleMap[o] ? `${state.peopleMap[o].name}` : o]), f.owner);
  fillSelect($("#f-status"), "Any status", Object.entries(STATUS_LABELS), f.status);
  fillSelect($("#f-type"), "Any type", uniq((i) => [i.type]).map((t) => [t, t]), f.type);
  const counts = { all: s.total, risk: s.risk, week: s.dueWeek, review: s.review, urgent: s.urgent };
  $("#quick").innerHTML = Object.keys(QUICK_LABELS).map((k) =>
    `<button class="chip" type="button" data-quick="${k}" aria-pressed="${f.quick === k}">${QUICK_LABELS[k]}<span class="n">${counts[k]}</span></button>`).join("");
  const n = activeCount();
  const badge = $("#filters-badge");
  badge.hidden = n === 0;
  badge.textContent = n;
}

function renderEmpty() {
  $("#briefing").hidden = true;
  $("#toolbar").hidden = true;
  $("#list").innerHTML = `<div class="state-box">
    <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M4 10h16M9 14.5h6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
    <h2>No work yet</h2>
    <p>When jobs are added they appear here, with anything late or blocked at the top.</p>
    <button class="btn" type="button" data-mode="normal">Load the sample data</button></div>`;
}

function renderError() {
  $("#subtitle").textContent = "Couldn't load the work data";
  $("#list").innerHTML = `<div class="state-box"><h2>Something went wrong</h2>
    <p>The data files didn't load. If you opened index.html straight from disk, serve the folder instead (python3 -m http.server).</p>
    <button class="btn" type="button" data-act="retry">Try again</button></div>`;
}

function render() {
  if (state.error) return renderError();
  const all = currentItems();
  const today = state.data.today;
  $("#today-label").textContent = `${weekday(today)} ${formatDay(today)}`;
  document.querySelectorAll(".seg [data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === state.mode)));
  renderSidebar(all);

  const clients = new Set(all.map((i) => i.client)).size;
  $("#subtitle").textContent = all.length ? `${plural(all.length, "job")} across ${plural(clients, "client")}` : "No jobs yet";

  if (!all.length) return renderEmpty();
  const s = renderBriefing(all);
  renderToolbar(all, s);
  $("#q").value = state.f.q;
  const filtered = applyFilters(all, state.f, state.peopleMap);
  $("#result-count").textContent = filtersActive() ? `Showing ${filtered.length} of ${all.length} jobs` : `${plural(all.length, "job")}`;
  $("#clear").hidden = !filtersActive();
  renderList(all, filtered);
  writeUrl();
}

/* ---------- events ---------- */
function toggle(key, value) {
  state.f[key] = state.f[key] === value ? "" : value;
  state.shown = {};
}
document.addEventListener("click", (e) => {
  const t = e.target.closest("button");
  if (!t) return;
  if (t.dataset.quick) {
    state.f.quick = state.f.quick === t.dataset.quick && t.dataset.quick !== "all" ? "all" : t.dataset.quick;
    state.shown = {};
  } else if (t.dataset.client !== undefined) {
    toggle("client", t.dataset.client);
    document.body.classList.remove("nav-open");
    $("#scrim").hidden = true;
  } else if (t.dataset.owner !== undefined) toggle("owner", t.dataset.owner);
  else if (t.dataset.tab) state.tab = t.dataset.tab;
  else if (t.dataset.group) {
    const g = t.dataset.group;
    state.open[g] = t.getAttribute("aria-expanded") !== "true";
  } else if (t.dataset.more) state.shown[t.dataset.more] = (state.shown[t.dataset.more] || PAGE) + PAGE;
  else if (t.dataset.mode) { state.mode = t.dataset.mode; state.f = { ...EMPTY_FILTERS }; state.open = {}; state.shown = {}; }
  else if (t.dataset.act === "clear" || t.id === "clear") { state.f = { ...EMPTY_FILTERS }; state.shown = {}; }
  else if (t.dataset.act === "q3more") state.q3All = !state.q3All;
  else if (t.dataset.act === "retry") return load().then(render);
  else if (t.id === "theme-btn") return setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
  else if (t.id === "filters-toggle") {
    const panel = $("#filter-panel");
    const open = panel.classList.toggle("is-open");
    t.setAttribute("aria-expanded", String(open));
    return;
  } else if (t.id === "menu-btn") {
    const open = !document.body.classList.contains("nav-open");
    document.body.classList.toggle("nav-open", open);
    $("#scrim").hidden = !open;
    t.setAttribute("aria-expanded", String(open));
    return;
  } else return;
  render();
});
$("#scrim").addEventListener("click", () => {
  document.body.classList.remove("nav-open");
  $("#scrim").hidden = true;
  $("#menu-btn").setAttribute("aria-expanded", "false");
});
let timer;
$("#q").addEventListener("input", (e) => {
  clearTimeout(timer);
  timer = setTimeout(() => { state.f.q = e.target.value; state.shown = {}; renderAfterSearch(); }, 120);
});
function renderAfterSearch() {
  // re-render without touching the search box, so focus and caret stay put
  const all = currentItems();
  const filtered = applyFilters(all, state.f, state.peopleMap);
  $("#result-count").textContent = filtersActive() ? `Showing ${filtered.length} of ${all.length} jobs` : `${plural(all.length, "job")}`;
  $("#clear").hidden = !filtersActive();
  renderList(all, filtered);
  writeUrl();
}
for (const [id, key] of [["f-client", "client"], ["f-owner", "owner"], ["f-status", "status"], ["f-type", "type"]]) {
  $("#" + id).addEventListener("change", (e) => { state.f[key] = e.target.value; state.shown = {}; render(); });
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && document.body.classList.contains("nav-open")) $("#scrim").click();
});

/* ---------- start ---------- */
readUrl();
setTheme(document.documentElement.dataset.theme || "light");
load().then(render);
