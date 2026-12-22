# AGENTS.md

Context for AI agents working on this codebase.

## Project

Truflake ("Revy Snow for Nerds"): a Remix v3 dashboard for Revelstoke Mountain Resort snow
conditions. See README.md for pages, commands, and the file map; PRODUCT.md for product truth;
DESIGN.md for the visual system; `.impeccable/surfaces/` for the home page's direction contract.

## Stack and conventions

- Remix v3 (`remix` 3.3.0), TypeScript strict with `noUncheckedIndexedAccess`, Node 24.3+.
  Relative imports keep their `.ts`/`.tsx` extensions. No React: components are
  `(handle) => () => JSX`; state is a plain variable plus `handle.update()`.
- Browser code lives only under `public/` directories (`app/actions/public`, `app/ui/public`).
  A hydrated component is `clientEntry(import.meta.url, function Name(...) {...})` and may only
  import other `public/` modules or the `remix` package. Its props must be JSON-serializable.
- Server-only code lives in `app/server/`. Page actions load data there and pass plain objects to
  page components.
- Styling: tokens in `app/actions/public/app.css` (`--paper`, `--panel`, `--ink`, `--route`, `--up`,
  `--down`, hairline `--rule`); component styles via `css()` from `remix/component`, scoped with
  nested selectors. Light and dark both come from `light-dark()`; never hardcode a scheme colour.
- Tests: `remix test` runs `test/**/*.test.ts` with `remix/test` and `remix/assert`. Parsers are
  tested against HTML fixtures in `test/fixtures/`; refresh a fixture when the resort's markup
  changes and the regexes in `app/server/snow-report.ts` or `historical.ts` need updating.
- Run `npm run typecheck` and `npm test` before finishing.
- Once the requested work is complete and local checks pass, commit the task's changes
  and push the current branch to its remote without waiting for a separate request.
  Leave unrelated changes untouched and verify the push succeeded.

## Visual review

For every visible change, include before-and-after screenshots directly in the
chat for review. Capture the same page and state at matching viewport sizes and
theme, with desktop and phone comparisons for responsive changes. Label both
versions clearly and show them side by side where practical.

## Performance

Keep Truflake fast and lean on a phone in the lift line with one bar of 4G.
Always test performance for changes that affect the running app. Measure the affected
path before and after under comparable conditions, then report the numbers and any
limits of the test. Investigate regressions before calling the work done.

- For page loads, check cold and warm visits, including throttled mobile. Compare time
  to useful content, compressed bytes and request counts.
- For animation and 3D, check frame times and FPS during interaction, plus idle and
  offscreen work. For server changes, check response times and upstream calls.
- Avoid unnecessary dependencies, downloads and background work. Keep heavy features
  off the initial load path until they are needed.

## Data model

Redis keys (unchanged from the original site so history carries over):

- `forecast:YYYY-MM-DD`, `forecast:YYYY-MM-DD:day`, `forecast:YYYY-MM-DD:night` — a record with
  `history: [{ firstSeen, amount, freezingLevel }]`, appended only when the forecast changes.
- `snowfall:YYYY-MM-DD` — `{ date, seasonTotal, recordedAt }`, first reading of the day.
- `newsnow:YYYY-MM-DD` — `{ date, newSnow, recordedAt }`, high-water mark for the day.
- `snow-report:cache` — the parsed report, 10-minute TTL.
- `historical:snowfall` — the parsed historical tracker with `fetchedAt`; refetched after 12 hours.
- `tv:<environment>:<code>` — a TV layout saved under four digits: `{ layout, playlist, conditions, owner }`,
  where `owner` hashes the edit key held by the browser that made it. One-year TTL, renewed on each read.

Day names map to dates in document order (`assignForecastDates`): "Today"/"Tonight" are the
resort-local date; each weekday takes the next date on or after the running cursor. The resort's
historical series are index-aligned to Nov 1 and the current season's array can run ahead of the
calendar, so "today" is anchored on the live season total and our own dated `snowfall:` records.

## Gotchas

- The asset server compiles on request and reads source from disk, which is why `vercel.json`
  ships `app/**` and the Remix packages verbatim and `api/index.js` imports the router dynamically.
- `handle.update()` throws during server rendering; browser-only work goes in `handle.queueTask`
  or event handlers.
- Windy and YouTube are third-party scripts rendered as plain `<script>` tags; they are not
  modules and cannot be imported.

## Session learnings

Read `.agent/` before starting; it holds retros from earlier sessions.
