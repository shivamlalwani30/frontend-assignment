# All work: "What do I do first?"

A redesign of the studio work tracker's **All work** screen (50 jobs, 5 clients). Late and blocked work now sits at the top of the page, and the numbers at the top answer the 10 am questions before you read a single row.

- Live: _add your Netlify / Vercel / GitHub Pages link here_
- Run locally: `python3 -m http.server 8000`, then open http://localhost:8000
- Logic tests: `node test/logic.test.mjs`

Plain HTML, CSS and JS (ES modules), no build step. "Today" is `2026-11-20`, taken from the data file.

## The 3 questions

A person opening this screen at 10 am wants to know:

1. **What is late or blocked?** The things that will go wrong if nobody acts.
2. **What is due next?** What must ship today, tomorrow and this week.
3. **Where is it stuck?** Which client or person the problems sit with, so I know who to call.

Each has a card at the top of the page:

| Question | Where it is answered |
|---|---|
| What is late or blocked? | Card 1: one big number (13), split into blocked and late, plus the worst offender. Click it to filter. |
| What is due next? | Card 2: jobs due today, tomorrow and in 7 days, with a bar for each of the next 8 days. |
| Where is it stuck? | Card 3: late or blocked jobs per client (or per person, via the tab), with a bar. Click a row to filter. |

Below the cards, the list itself is ordered by urgency, so the first screen of rows is also the answer to question 1.

## What I removed, grouped and moved, and why

**Grouped.** The flat 50-row table is now five sections, each job in exactly one:
**Blocked → Late → Due in the next 7 days → Later → Done.** The order follows what needs a human soonest. Blocked comes first because nobody can move it until someone intervenes. Inside a section, the sort is the one that matters there (most overdue first; soonest due first; priority as tie-break).

**Removed (by merging, no data lost).**
- The separate *Client*, *Brand* and *Type* columns became one grey line under the title (`Client › Brand · Type`). Those fields are for finding a job, not for deciding what to do first, so they no longer take up four columns.
- The *ID* column stays but is small and monospace.
- *Done* work is collapsed by default (9 jobs, 18% of the list) and struck through if opened. It was competing for attention with live work.

**Moved / changed.**
- **Due date** moved to the far right and now says what it means: "4 days late", "Due today", "In 5 days", with the date underneath. Before, you had to compare a date with today in your head. Late is red and bold.
- **Status** got a shape plus a colour (not colour alone), and *Blocked* is a solid red pill, the loudest thing in a row.
- **Priority** keeps all four levels, but *Urgent* is red uppercase and *Low* is faint italic, so only the extremes stand out.
- **Owners** show as initial badges, with the full name and role on hover (from `people-and-clients.json`).
- Late and blocked rows get a red edge and a light tint, so they are visible even when scrolling quickly.
- The sidebar client links now filter the list and show a red count of late or blocked jobs for that client.

**Filters** (all work on the real data, and are stored in the URL so a view can be shared): search (ID, title, client, brand, type, person), quick views (Late or blocked / Due in 7 days / Waiting on client / Urgent), and Client, Person, Status and Type dropdowns.

**Nothing dropped.** Every field in the data is still visible on every row.
No fields were added to the data; day counts and groups are computed in the browser.

## Required states

Switch with the **Data** control at the top right (or `?data=empty`, `?data=5x`):

- **Normal:** the 50 real jobs.
- **Empty:** no data. Cards and filters disappear and a message explains what will appear. A "no match" state with *Clear filters* also exists for filters that return nothing.
- **Overloaded (5×):** 250 jobs generated from the real ones (ids, dates and owners varied). Large sections show 40 rows and a "Show more" button, *Later* starts collapsed, and the cards still summarise everything, so the top of the page stays as readable as with 50 jobs.

Light and dark themes follow the system setting, with a toggle (remembered in `localStorage`). On a phone the sidebar becomes a menu, rows become stacked cards, and the filters sit behind a **Filters** button.

## How I used AI

I used Claude (Anthropic) as a pair programmer. I gave it the brief and the starter repo and asked it to propose the 3 questions, the grouping and the layout, then to write the first version of the code, which I reviewed and changed. It also wrote the unit tests for the date and grouping logic. I checked the page by hand in both themes, at phone and laptop widths, and in the empty and 5× states. The design decisions above are mine to defend.
