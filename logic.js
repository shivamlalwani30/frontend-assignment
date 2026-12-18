// Pure helpers: dates, classification, filtering, grouping, summaries, 5x data.
// No DOM in here, so it can be tested with plain Node (see test/logic.test.mjs).

export const PRIORITY_RANK = { urgent: 0, high: 1, normal: 2, low: 3 };
export const WEEK = 7; // "due soon" window, in days

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Dates are handled as whole days in UTC so the viewer's timezone never shifts them.
export function dayNumber(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 864e5);
}
export function addDays(iso, n) {
  return new Date((dayNumber(iso) + n) * 864e5).toISOString().slice(0, 10);
}
export function formatDay(iso) {
  const [, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}`;
}
export function weekday(iso) {
  return WEEKDAYS[new Date(dayNumber(iso) * 864e5).getUTCDay()];
}

/** Adds diff (negative = days late) and the one group the item belongs to. */
export function classify(item, today) {
  const diff = dayNumber(item.due) - dayNumber(today);
  const done = item.status === "done";
  const late = !done && diff < 0;
  let group;
  if (done) group = "done";
  else if (item.status === "blocked") group = "blocked";
  else if (late) group = "late";
  else if (diff <= WEEK) group = "week";
  else group = "later";
  return { ...item, diff, late, group };
}

export function dueText(it) {
  if (it.status === "done") return { main: "Done", sub: formatDay(it.due), tone: "done" };
  const sub = formatDay(it.due);
  if (it.diff < 0) return { main: `${-it.diff} ${-it.diff === 1 ? "day" : "days"} late`, sub, tone: "late" };
  if (it.diff === 0) return { main: "Due today", sub, tone: "today" };
  if (it.diff === 1) return { main: "Tomorrow", sub, tone: "soon" };
  return { main: `In ${it.diff} days`, sub, tone: it.diff <= WEEK ? "soon" : "far" };
}

const isOpen = (it) => it.status !== "done";
export const QUICK = {
  all: () => true,
  risk: (it) => it.group === "blocked" || it.group === "late",
  week: (it) => isOpen(it) && it.diff >= 0 && it.diff <= WEEK,
  review: (it) => it.status === "client_review",
  urgent: (it) => isOpen(it) && it.priority === "urgent",
};

export function applyFilters(items, f, peopleMap = {}) {
  const q = (f.q || "").trim().toLowerCase();
  const quick = QUICK[f.quick] || QUICK.all;
  return items.filter((it) => {
    if (f.client && it.client !== f.client) return false;
    if (f.owner && !it.owners.includes(f.owner)) return false;
    if (f.status && it.status !== f.status) return false;
    if (f.type && it.type !== f.type) return false;
    if (!quick(it)) return false;
    if (q) {
      const hay = [it.id, it.title, it.client, it.brand, it.type, ...it.owners, ...it.owners.map((o) => peopleMap[o]?.name || "")]
        .join(" ")
        .toLowerCase();
      if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}

const byPriority = (a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
const SORTS = {
  blocked: (a, b) => a.diff - b.diff || byPriority(a, b),
  late: (a, b) => a.diff - b.diff || byPriority(a, b), // most late first
  week: (a, b) => a.diff - b.diff || byPriority(a, b),
  later: (a, b) => a.diff - b.diff || byPriority(a, b),
  done: (a, b) => b.diff - a.diff,
};
export const GROUP_ORDER = ["blocked", "late", "week", "later", "done"];

export function groupItems(items) {
  const out = Object.fromEntries(GROUP_ORDER.map((g) => [g, []]));
  for (const it of items) out[it.group].push(it);
  for (const g of GROUP_ORDER) out[g].sort(SORTS[g]);
  return out;
}

/** Counts used by the briefing cards. Each item is counted once. */
export function summarize(items) {
  const open = items.filter(isOpen);
  const blocked = items.filter((i) => i.group === "blocked");
  const lateOnly = items.filter((i) => i.group === "late");
  const worst = [...blocked, ...lateOnly].filter((i) => i.late).sort((a, b) => a.diff - b.diff)[0] || null;
  const days = Array.from({ length: WEEK + 1 }, () => 0);
  for (const i of open) if (i.diff >= 0 && i.diff <= WEEK) days[i.diff]++;
  return {
    total: items.length,
    open: open.length,
    risk: blocked.length + lateOnly.length,
    blocked: blocked.length,
    lateOnly: lateOnly.length,
    worst,
    dueToday: days[0],
    dueTomorrow: days[1],
    dueWeek: days.reduce((a, b) => a + b, 0),
    days,
    review: items.filter(QUICK.review).length,
    urgent: items.filter(QUICK.urgent).length,
  };
}

/** Per client or per person: open work and how much of it is late or blocked. */
export function breakdown(items, keyFn) {
  const map = new Map();
  for (const it of items) {
    for (const k of keyFn(it)) {
      const r = map.get(k) || { key: k, open: 0, late: 0, blocked: 0, risk: 0 };
      if (isOpen(it)) r.open++;
      if (it.group === "late") r.late++;
      if (it.group === "blocked") r.blocked++;
      if (it.group === "late" || it.group === "blocked") r.risk++;
      map.set(k, r);
    }
  }
  return [...map.values()];
}

/** Overload test data: the real items repeated, with shifted dates and rotated owners. */
export function scaleItems(items, people, factor = 5) {
  const out = [...items];
  const inits = people.map((p) => p.initials);
  for (let k = 1; k < factor; k++) {
    items.forEach((it, i) => {
      const [prefix, num] = it.id.split("-");
      const shift = ((i * 7 + k * 5) % 11) - 4;
      out.push({
        ...it,
        id: `${prefix}-${Number(num) + 1000 * k}`,
        due: addDays(it.due, shift),
        owners: it.owners.map((o) => inits[(Math.max(inits.indexOf(o), 0) + k * (1 + (i % 2))) % inits.length]),
      });
    });
  }
  return out;
}

export const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
