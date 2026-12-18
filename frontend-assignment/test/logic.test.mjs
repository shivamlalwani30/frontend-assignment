// Run: node test/logic.test.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { classify, applyFilters, groupItems, summarize, scaleItems, addDays, dueText, GROUP_ORDER } from "../logic.js";

const { today, items } = JSON.parse(readFileSync(new URL("../data/work-items.json", import.meta.url)));
const { people } = JSON.parse(readFileSync(new URL("../data/people-and-clients.json", import.meta.url)));
const peopleMap = Object.fromEntries(people.map((p) => [p.initials, p]));

const all = items.map((i) => classify(i, today));
const s = summarize(all);
console.log({ total: s.total, risk: s.risk, blocked: s.blocked, lateOnly: s.lateOnly, dueToday: s.dueToday, dueWeek: s.dueWeek, review: s.review });

assert.equal(all.length, 50);
assert.equal(s.blocked, 4);
assert.equal(s.risk, all.filter((i) => i.status === "blocked" || (i.status !== "done" && i.due < today)).length);

// every item lands in exactly one group
const g = groupItems(all);
assert.equal(GROUP_ORDER.reduce((n, k) => n + g[k].length, 0), 50);
assert.ok(g.late.every((i, n, a) => n === 0 || a[n - 1].diff <= i.diff), "late: most late first");

// filters
assert.equal(applyFilters(all, { client: "Sunrise Foods" }, peopleMap).length, 10);
assert.ok(applyFilters(all, { owner: "SD" }, peopleMap).every((i) => i.owners.includes("SD")));
assert.equal(applyFilters(all, { q: "sana" }, peopleMap).length, applyFilters(all, { owner: "SD" }, peopleMap).length);
assert.equal(applyFilters(all, { quick: "risk" }, peopleMap).length, s.risk);
assert.equal(applyFilters(all, { q: "zzzz" }, peopleMap).length, 0);

// dates
assert.equal(addDays("2026-11-30", 1), "2026-12-01");
assert.equal(dueText(classify({ ...items[0], due: "2026-11-17", status: "todo" }, today)).main, "3 days late");

// 5x data
const big = scaleItems(items, people, 5).map((i) => classify(i, today));
assert.equal(big.length, 250);
assert.equal(new Set(big.map((i) => i.id)).size, 250, "ids unique");
console.log("ok");
