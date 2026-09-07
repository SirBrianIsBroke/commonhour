# Commonhour

### Different places. A common hour.

Time zones have a way of turning a perfectly reasonable meeting into somebody else's problem. Commonhour is my take on finding a time without casually volunteering someone's evening.

Give it a few people, their local working hours, and the breaks they want to keep. It finds the overlap, shows what that moment looks like for everyone, and saves a proposal you can download as a calendar file. If there is no overlap, it says so. Sometimes that's the useful answer.

Built by [Brian Buitrago](https://www.brianbuitrago.com/) · SIRBRIANS FORGE № 013 · Started September 2026

![Commonhour desktop](docs/desktop.jpg)

## The interesting part

This isn't a dropdown that adds five hours to New York and calls it London. Local working hours are converted into actual instants for each date. Working days belong to the person's time zone. Overnight shifts can continue into the next day. Breaks subtract from those intervals before a meeting is considered.

Then the clocks get involved.

- A local time that never happens is rejected. Nothing quietly shifts forward.
- A boundary that happens twice needs an explicit earlier/later choice.
- Meeting length means real elapsed minutes, even if the wall clock moves backward.
- The timeline uses the actual length of the day, including 23, 25, and half-hour-transition days.
- Local dates and UTC offsets stay visible. One instant can land on different calendar dates for different people.

Three built-in scenarios make this easy to try: a transatlantic trio, a date-line relay with no overlap, and a November clock change that needs a decision.

## Run it

Node **22.18+** and npm. No cloud account, API key, or calendar permission required.

```sh
npm ci
npm run build
npm start
```

Open [127.0.0.1:5183](http://127.0.0.1:5183/). For development, `npm run dev` starts the API on 5183 and Vite on 5184. Don't run both modes on the same API port.

```sh
npm run verify
```

That runs formatting, lint, tests, a reproducible clock-change proof, the production build, and a compiled HTTP smoke check. The proof is written to `artifacts/clock-proof.json`. CI runs the same command on Node 22.

Optional environment settings:

| Setting         | Default                 | Purpose                                      |
| --------------- | ----------------------- | -------------------------------------------- |
| `PORT`          | `5183`                  | Loopback API and built UI port               |
| `DB_PATH`       | `data/commonhour.db`    | SQLite notebook location                     |
| `PUBLIC_ORIGIN` | `http://127.0.0.1:5183` | Allowed browser origin and HTTPS cookie mode |

When changing `PORT`, set `PUBLIC_ORIGIN` to the address you actually use. The development proxy expects the default API port. SQLite, build output, dependencies, and local artifacts are ignored by Git.

## How a time earns its place

1. Validate a bounded brief: 2–6 people, 1–7 anchor-calendar days, and a supported meeting length.
2. Resolve local working intervals and daily breaks. An overnight shift belongs to the weekday on which it starts.
3. Check candidate starts on a 15-minute elapsed-time grid from the first anchor midnight. The entire meeting must fit an available interval for every person.
4. Rank by the smallest edge buffer across the group. Larger buffers win; the earlier instant breaks a tie. Edges include working hours, breaks, and the search horizon.
5. Offer up to three non-overlapping suggestions per anchor date. The valid-start count includes all feasible grid starts, not just the displayed suggestions.

This is a simple, explainable comfort heuristic. It isn't a claim of mathematical fairness or an optimizer for everyone's personal preferences. Non-grid starts are not exhaustively searched. The repeated-hour preference applies to ambiguous availability boundaries across the brief, not to which meeting wins the ranking.

![Working-hour planner](docs/planner.jpg)

## A real notebook, not a pretend save button

The browser gets a random HttpOnly, SameSite cookie. Proposals are stored in SQLite and scoped to that notebook. There are no user accounts or cross-device syncing.

Saving recomputes the suggestion on the server. A client cannot simply submit an arbitrary time and bypass working hours. The brief and resulting local-time views are stored as an immutable snapshot.

A retry key is written to session storage before the request. Repeating that save returns the same proposal and receipt. Reusing a key for different input is a conflict. The unique constraint and receipt live in the same SQLite transaction, so retries remain safe after a server restart. Choosing another proposal creates a different intent; this is not global deduplication of all similar meetings.

The `.ics` download has a stable UID, UTC start/end times, escaped text, UTF-8-aware line folding, and tentative status. It is an importable proposal, **not a sent invitation**. No attendee emails, calendar writes, or availability requests happen behind the scenes.

## Under the hood

React + TypeScript for the interface. Fastify + Zod for the HTTP boundary. Temporal's polyfill for date-and-time semantics. Node's SQLite driver for durable proposals. Vitest for regression tests.

```text
src/client/          Planner, local-time views, notebook, responsive styles
src/shared/          Typed contracts, time-zone choices, example briefs
src/server/planner   Local hours → instants → breaks → ranked suggestions
src/server/store     Transactional snapshots and scoped retry receipts
src/server/calendar  Escaped, folded, UTC calendar export
tests/               Clock changes, intervals, persistence, export, HTTP boundaries
```

The date engine stays on the server; the browser receives resolved instants and local-time views. The interface uses system fonts and CSS/SVG artwork, with no third-party font or image requests.

## Deliberate boundaries

- Working hours are entered manually. Existing meetings, holidays, travel, and actual calendar availability are unknown.
- Breaks are same-day local intervals. Overnight work is supported; overnight breaks and multiple daily breaks are not.
- One ambiguity preference applies to the whole brief. A relevant unresolved boundary blocks suggestions until corrected or resolved, rather than silently skipping that person's constraint.
- Named time zones are validated by the runtime. The UI offers a curated list; the API accepts supported named zones. Calculations depend on the host's time-zone data. Keep Node and OS/browser time-zone data current; future rules can change.
- The server's computed result is authoritative. Browser-local formatting can differ if the browser's time-zone data is older. Stored proposals remain snapshots; a calendar app may display their UTC instants using newer local rules.
- The notebook holds 20 proposals per cookie. Cookie expiration is 30 days; it is **not** a database retention policy. Clearing cookies loses access to that notebook, not the records themselves. Unsubmitted form edits do not survive reload.
- Rate limits are process-local and storage is a single local SQLite file. This is a bounded, single-process reference app, not a hosted scheduling service or horizontally scaled system.

Use fictional names while exploring. See [security and deployment notes](SECURITY.md) before exposing it beyond localhost.

<img src="docs/mobile.jpg" alt="Commonhour on a narrow mobile viewport" width="390" />

## Verification

The regression suite exercises interval subtraction, local weekdays, overnight shifts, no-overlap results, repeated/missing hours, New York and Lord Howe transitions, quarter-hour offsets, calendar escaping/folding, idempotency, SQLite restart recovery, notebook isolation, request validation, CSRF checks, and rate limits.

[QA notes](docs/QA.md) distinguish automated checks from browser inspection. Screenshots show this application running locally with fictional example data.

Useful primary references: [Temporal ZonedDateTime semantics](https://tc39.es/proposal-temporal/docs/zoneddatetime.html) for wall-clock resolution and elapsed-time arithmetic; [RFC 5545](https://www.rfc-editor.org/rfc/rfc5545) for the calendar export format.

MIT licensed. The appointment book is small on purpose. The time-zone rules aren't.
