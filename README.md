# Truflake — Revy Snow for Nerds

Live conditions dashboard for Revelstoke Mountain Resort: snow report, the alpine
forecast with every revision tracked, freezing level against the mountain's elevations,
webcams, the Windy snow map, and this season plotted against every season since 2007-08.
Free, no accounts.

## Pages

- `/` — the dashboard
- `/tv` — TV mode loops ten muted ski films behind the webcams and forecast. Summer mode
  (May–Oct) shows temperatures. Force the season with `/tv?summer` or `/tv?winter`.
- `/tv?edit` — edit the play order, add YouTube links or choose summer rides. Save in the
  TV browser to keep the same playlist across visits and seasons. Restore the ten films
  and save to remove the local override.
- `/tv?conditions` — bookmark this view for webcams, snow and weather without loading
  YouTube. [YouTube’s terms](https://www.youtube.com/static?template=terms) prohibit
  public screenings.
- `/history` — this season against the historical range, with every season toggleable
- `/audit` — forecast audit with one to eight days of lead time. Old calendar links redirect here.
- `/feedback` — public ideas, search and anonymous upvotes
- `/pow-alerts` — private early signup for forecast emails
- `/about` — the origin story
- JSON: `/api/snow-report`, `/api/historical`, `/api/historical?raw`, `/api/calendar-data?year=`, `/api/summer-forecast`

## Themes

Open **Themes** (the swatch icon on phones) to choose an illustrated theme
or return to **Truflake Classic**. **Auto** follows the device. **Day** and
**Night** override it independently of the design. Choices stay in this
browser, under `truflake.theme` and `truflake.mode`. The full-screen TV
display keeps its video layout.

## Webcam time-lapse

Choose **24h time-lapse** under [Live mountain optics](https://truflake.com/#webcams)
to play Gnorm, or enlarge any camera and open its replay. Scrub to a capture
time in Revelstoke. The camera's own clock may show an older image. The player
loads on demand, plays once and starts paused with reduced motion enabled.

[Vercel Schedules](vercel.json) sends a planning job to the
`webcam-snapshots` queue at minutes 01, 21 and 41 of each hour. The
[consumer](api/webcam-schedule.ts) queues captures through the next hour.
This overlap absorbs late starts. Each capture targets a ten-minute UTC
boundary and posts to `https://truflake.com/api/webcams/capture`. The
queue deduplicates overlapping jobs and Redis allows only one fetch per
camera per interval, even across deployments. Late jobs can't backfill
a missed interval.

Check the schedule and queue in the Vercel dashboard. To verify writes,
compare consecutive `time` values (Unix milliseconds) from
[`/api/webcams?camera=gnorm`](https://truflake.com/api/webcams?camera=gnorm).
The other camera IDs are `ripper`, `kpmc` and `pvwk`. A healthy sequence has
one frame in each ten-minute interval. An unavailable camera leaves a gap.

Vercel uses the existing Redis connection. Each 640px WebP and its index expire
24 hours after the interval starts, keeping at most 144 images per camera.
Production and preview have separate keys. Locally, run
`curl -X POST http://localhost:3000/api/webcams/capture` in two different
ten-minute intervals to try playback. Local captures stay in `data/webcams/`
and expired directories are removed on the next capture or listing.

## TV layout

On a large screen, open the top-right TV menu and choose **Edit TV layout**. Pick one of
eight **Layouts** to try it over the playing video. A preset changes the layer arrangement
and forecast style, keeping your ticker readings, speed and shading. Undo restores the
previous draft in one step.

With a remote that sends keyboard events, press OK or Enter to open the TV menu, then
again to edit. Browse with the arrow keys and press OK to try a layout. Press Up from the
first row or Down from the last row to focus **Save layout**, then OK to save.

To fine-tune a layout, click a webcam, forecast or ticker on the screen, or select it under **Layers**.
The conditions-only display also has a movable mountain summary. Use the eye buttons to hide
and restore layers. **Front** brings a layer above overlapping ones.

The winter **Classic** layout shows the resort's weather synopsis. Under **Layers**, turn on
any of the ten **Standalone stats** to place a reading anywhere on screen, with or without
its label. These readings work even when the ticker is hidden. Older saved layouts keep
the synopsis and standalone stats off until you enable them.

Gnorm shows the live camera first, then loops the past 12 hours of captures at five frames
per second. Each frame shows its age. The live image returns for eight seconds between
loops and stays on screen when reduced motion is enabled or the archive is unavailable.

Drag to move, pull any corner to resize, or enter screen percentages in the side panel.
Arrow keys nudge the selection and Shift increases the step. Choose the forecast rows,
periods and details or select which winter readings scroll past. **Preview** shows the
full-size display. Escape leaves preview or cancels editing. Undo and redo work with the
toolbar or Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z.

To start over, choose **Reset layout** and save. Cancel discards all edits since opening
the editor.

### TV codes

**Save layout** keeps the layout in this browser and gives it a random four-digit code. On
the TV, open `/tv?4821`, or open `/tv`, press OK for the menu and choose **Enter TV code**.
The number pad works with a remote's arrows and OK. A code carries the layout, the playlist
and whether it is conditions only.

The browser that made a code can change it: **Save to 4821** updates it, and saving the
playlist does too. A TV showing the code picks up changes within ten minutes. **Save as new
code** leaves the first one alone, for a second screen. Editing a code made in another
browser saves a copy under a new code. Clearing site data gives up the right to change a
code, but the code keeps working.

Codes are not private. Anyone who enters one sees its layout and playlist. A code is
released after a year without being opened.

## Running locally

Node 24.3 or newer (`nvm use` reads `.nvmrc`).

```bash
npm install
npm run dev
```

Opens on http://localhost:3000. Without Upstash credentials the app stores data in
`data/forecast-history.json` and invents forecast history so sparklines have something to show.
To use the real store, put `KV_REST_API_URL` and `KV_REST_API_TOKEN` in `.env.local`
(`vercel env pull .env.local` fetches them); `npm run dev` loads that file if present.

```bash
npm test          # remix test: parsers, date mapping, historical comparison
npm run typecheck
```

## Unlisted X preview

Open `/x` directly for Truflake’s daily drafts. The page has no navigation link
and requests no indexing. Anyone with the URL can read and rate drafts. No X
account, credentials or publishing calls are involved.

The daily Vercel cron requests the page at 14:00 UTC. A regular visit also fills
missing drafts when the latest one is absent. The feed uses the latest 14 days
of the Audit winter, one draft per completed, recorded New Snow day, newest first.
Dates on the page are report dates. Missing days stay blank. It uses the existing
archive, so collection still depends on snow report visits. A day-ahead overcall
of at least 5 cm gets priority. The largest one gets a jump link. Each draft
links back to Audit for the underlying numbers and forecast revisions.

The first saved text per date wins. Thumbs change the relative frequency of
Heckler, Baked and Feral lines in future drafts using shared net votes, without
calling a model or changing the facts. Click the same thumb to undo. A cookie
scoped to `/x` identifies the browser. Drafts, ratings and scores use the same
local file and deployment isolation as Feedback, under separate `x:*` hashes
in Redis. To preview real drafts locally, use the forecast credentials described
above. Mock forecasts are ignored.

## Feedback and Pow alerts

Local runs keep ideas, votes and pending signups in the ignored file
`data/community.json`, even when the dashboard reads forecast data from Redis.
Vercel uses the existing Redis connection with separate `community:preview:` and
`community:production:` prefixes. Both forms work without JavaScript.

The board checks submissions for profanity, spam and contact details before publishing.
This filter can miss abuse. To remove a post, use its fragment ID from the board URL
with `HDEL community:production:ideas <id>` in Redis. A first-party cookie remembers
votes for a year. Clearing cookies or changing browsers gives a visitor a new identity.
The board reads all ideas and counts to search and rank them, then renders 25 per page.

The private `pow` hash stores a single pending request per normalized email address,
including the minimum snowfall in cm, window in days and timestamp. The window
starts tomorrow in Revelstoke and spans 1–7 full days. Older records without a
window mean tomorrow only. Repeat requests leave the first
preference intact. There is no mail job yet. Before enabling delivery, verify ownership
of each address, support unsubscribe and send only to confirmed subscribers.
The preview uses fictional data. `preparePowAlert` builds a subject and charted HTML
body from dated forecast records for the same window. It skips incomplete periods
and compares today's forecast with yesterday's for the same dates when available.

## How it works

Remix v3. Each page is a controller action that loads data on the server and renders Remix
components; only the interactive parts hydrate (`clientEntry` components under `app/**/public/`).
About and Audit use server-rendered HTML and CSS. Audit adds a small standalone
module for interactive charts and date selection. Production inlines the shared
stylesheet and serves local, fingerprinted WOFF2 fonts. Successful public dashboard,
season and audit responses can be reused at the edge for 30 seconds.

On Vercel production deployments, the shared document loads the same-origin
[Web Analytics](https://vercel.com/docs/analytics) script asynchronously on all five pages.
See the `revytv` project's Analytics tab for visitors, page views, referrers and devices.
Local and preview builds skip the script. If moving to a new Vercel project, enable
Web Analytics there before deploying.

`npm run postinstall` builds the Three.js, import-map helper and shared Remix runtime bundles. If a browser
component needs another Remix export, add it to `app/actions/public/runtime.ts` and
rerun the build. Development uses the original Remix modules.

```
server.ts                 Node entry (local)
api/index.js              Vercel entry: the same router as one function
app/routes.ts             route map
app/router.ts             middleware + controllers
app/assets.ts             asset server (compiles browser TS/CSS on demand)
app/actions/              page controllers and page components
app/ui/                   server-rendered components
app/ui/public/            hydrated components, shared browser code
app/server/               data: storage, snow report, historical, season, calendar, summer
test/                     remix tests + HTML fixtures
```

Data flow: `snow-report.ts` fetches the resort's snow report, parses it, assigns real dates to the
day names in order, and records every forecast change under `forecast:YYYY-MM-DD[:day|:night]`
in Upstash Redis, plus the daily season total (`snowfall:`) and new-snow high-water mark
(`newsnow:`). `historical.ts` scrapes the resort's historical snowfall tracker (an ECharts config
with one cumulative series per season), caches it under `historical:snowfall` for 12 hours, and
`summarizeSeason` computes the mean, range, rank, and pace for any day of the season.

The Alpine forecast sums every published period and counts distinct resort dates, so Today
and Tonight contribute to one day. Open the total to see seven days of rolling forecasts.
Each fresh snow report updates that day's total in `forecast-totals:v1`. The history uses
Revelstoke dates and skips days without a report. At first use, totals marked ≈ are estimated
from recorded revisions as of each day's first daytime forecast, using the current window
length and only complete, non-mock records.

### Server observations for forecast studies

Checked 2027-01-01: RMR's [printable report](https://www.revelstokemountainresort.com/internal/printable-avalanche-report/)
says **“New Snow (reset at 3pm)”**, distinct from rolling 24 hours. We group observations by the
Revelstoke date the window ends, from 15:00 inclusive the previous day to 15:00 exclusive.
The [snow report](https://www.revelstokemountainresort.com/mountain/conditions/snow-report/)
credits **RWDI** for alpine forecasts. Four daily model inputs are not issue times. Today,
Tonight and weekday labels give no precise validity boundaries; there is no evidence here
that alpine accumulation matches the reset window. The Environment Canada issue stamp
(Jan 1 at 11:00 PCT on the page checked) belongs to **valley**, not alpine. The printable
header is not an observation time for the snow gauge. See also the Feb 6, 2026 page in
`test/fixtures/snow-report.html`.

Each successful fresh server parse adds one immutable `ReportCheck` to Redis set
`report-checks:v1:YYYY-MM-DD` (window end date, **not** forecast target). Read with
`storage.members<ReportCheck>(key)` / `SMEMBERS`; local development uses daily JSON lines
under `data/`. The ten-minute cache normally limits this to 144 writes/day, about 156 kB/day
of fixture JSON before storage overhead, retained without expiry. Concurrent misses can add
more; identical observations at the same millisecond coalesce. No extra fetch, polling or
backfill. Visits, upstream failures and storage failures can leave gaps. Absent data,
including legacy history alone, cannot establish coverage. These checks never feed the
public report, totals, alerts or Audit; those still use the original numeric fallback.

For a study:

- Sort by UTC `checkedAt` (server parse time, not gauge time or forecast release).
  `valleyIssuedAt` interprets the printed time as resort local; alpine issue and validity
  fields stay null. Period `key` uses the existing document-order date assignment, not
  a source guarantee. An empty list or absent target means no confirmed coverage.
- For target D at lead one, read the set ending D−1. Use the last check strictly before
  15:00 on D−1, recording its age. For longer leads use the existing local calendar-day
  cutoff (read both reset windows overlapping that day). Require one matching plain D key,
  not `:day`/`:night`. Only `numeric` is measured text, including explicit 0 cm. `omitted`
  (no Snow line) and `unparseable` (e.g. a range) both have null amount. Do not substitute
  an older number for an unknown latest check. Flag conflicting ties rather than picking one.
- In the set ending D, take the latest **non-null** `newSnow` by time and report its distance
  from reset and any later missing readings. Compare separately with the `newsnow:D` peak
  and its time. Neither proves the final total. No change to Audit cutoffs or scoring.

### Private three-model study (off by default)

No page, alert, Audit or resort fetch uses this archive. A dedicated Vercel
[Schedule](https://vercel.com/docs/schedules) sends `mountain-shadow` to
`api/shadow-schedule.ts` daily at 20:15 UTC. Even disabled, allow for one no-op
queue invocation/day; without the production-only start date it does **no**
weather requests, Redis operations or delayed sends.

1. Before enabling, confirm actual private/noncommercial, no advertising,
   subscription, promotion or undisclosed commercial research use under the
   [Open-Meteo terms](https://open-meteo.com/en/terms). Free pages alone do not
   establish this. Check current shared IP limits, Vercel schedule/queue and
   function allowances, and Upstash memory/commands including ongoing report
   checks. Budget six requests/day (up to twelve; weighted calls can differ),
   two invocations/day plus redelivery, under 2k normal Redis commands/month,
   and reserve 100 kB/day plus overhead for 731 days. Collection is daily even
   outside winter unless disabled. **Stop for approval** if paid access is needed;
   this adapter only supports the free Single Runs endpoint.
2. Choose a future UTC date `FIRST` and set `SHADOW_FIRST_SLOT=YYYY-MM-DD`
   to that date in Vercel **Production only**, with the existing `KV_REST_API_URL`
   and `KV_REST_API_TOKEN`. Redeploy before that day's 20:15 UTC. Check the
   production deployment's schedule, topic, queue consumer and function logs.
   The first forecast target is the following date. Remove the variable and
   redeploy to stop collection. No manual replay or backfill.
3. In a trusted terminal with the same KV URL and a **read-only** token exported
   (no competing `UPSTASH_REDIS_REST_*` overrides), run
   `npm run -s shadow -- delivery FIRST` after 22:00 UTC on the first slot and
   on slot 14 (FIRST + 13 days). Use the original date even after outages. Without
   KV variables the CLI uses local data only. This command reads **only** job and
   attempt metadata, never forecasts or outcomes. Expect six `saved` receipts per
   day, latency from scheduled time including jitter, wind completeness, HTTP or
   failure status. Missing jobs/attempts count against coverage; success needs
   ≥13/14 on each arm. Missing metadata after a crash is not proof of delivery.

`app/server/shadow.ts` pins the Dec 15 2026 12Z [Single Runs](https://open-meteo.com/en/docs/single-runs-api)
probe geometry. Each of HRDPS West, Continental and ECMWF IFS gets two batches:
land at the Ripper Top proxy (1,950 m) and airport (444 m), and nearest native
centre/west/east/airport with fixed-cell elevation twins. Grid coordinates and
native elevation are checked against the frozen panel, not inferred from the
adjusted elevation. IFS centre and west share one cell. Reject drift, missing
core bins or wrong units. Optional 700 hPa wind is null if incomplete; use
Continental vectors, not 10 m wind or an assumed windward side. Neighbours
are diagnostic only. A shared upstream outage can affect all three.

The D−1 12Z request must complete strictly before D−1 22Z. Sum 24 hour-ending
increments +11…34 (23Z through D 22Z), the 15:00–15:00 Revelstoke reset window.
Three concurrent requests, 7 s each, one delayed recovery around 21:15 UTC for
missing/transient arms, no immediate retries on 429. First valid receipt wins
(`SET NX EX`, `shadow:v1:production:<target>:<run>:<model>:<selector>`); job
claims and `:delivery:1`/`:delivery:2` metadata expire separately on the same TTL.
Run time is initialization, not publication time. Parse time is not gauge time.

**Offline, only after separate authorization.** Never inspect Jan 2–Feb 28 2027
outcomes or use the March 1 checkpoint. The earliest accepted study target is
March 4 (reads D−2); select new, disjoint storms. Pre-register contiguous training
and unseen holdout dates and keep outputs private under ignored `data/`:

```
npm run -s shadow -- freeze FIRST START TRAIN_THROUGH > data/candidate.json
npm run -s shadow -- score data/candidate.json END [airport.geojson] > data/study.json
```

Replace dates with YYYY-MM-DD; omit the optional argument or supply a later,
authorized [ECCC climate-hourly](https://api.weather.gc.ca/collections/climate-hourly)
GeoJSON FeatureCollection. Include station 1176755 and pad extraction dates:
match on `UTC_DATE`, not local date. Require 24 unique unflagged precipitation
hours. Airport error is predicted minus observed total water (mm), never an input.

Finish training with two clean dry days; keep the frozen file before seeing
holdout. Threshold maximizes training CSI on API-implied snow water (IFS cm ÷ 0.7,
not raw SWE), ties favour higher cutoffs. Depth candidate is IFS 10:1 vs API 7:1.
Use independent and common dates, plus West → Continental → Audit fallback or
abstention. Audit carries recorded revisions including numeric fallback; strict
leads never replace an omitted latest line. Report last vs peak, age, ambiguous
resets, checks >2 h apart, decreases, positive carry and lead cuts by band.
Resolve reset timing if <80% clean or conclusions flip. Verify plot, publication
lag, omitted-line meaning and weekday validity with the resort before interpretation.

Only `eligible` combines delivery and skill gates. Require ≥60 paired clean days,
≥10 storms separated by two dry days, ≥15 days ≥10 cm, ≥15 zeros, ≥90% paired
availability. Powder needs precision ≥⅔, recall ≥½, dry false rate ≤10%, CSI
≥0.10 above the strongest resort comparison and above the best raw model. Depth
needs ≥10% MAE reduction vs the strongest baseline including training median.
Require positive paired 95% lower gain bounds (2,000 storm/dry block resamples)
and agreement including flags and peak sensitivity. Neither result publishes anything.

Credits: [Open-Meteo](https://open-meteo.com/en/licence) and [ECMWF](https://www.ecmwf.int/en/forecasts/datasets/open-data),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); selected, elevation-adjusted,
aggregated and converted here. Contains information licenced under the
[Data Server End-use Licence](https://eccc-msc.github.io/open-data/en/licence/) of
Environment and Climate Change Canada. No redistribution pending provider,
experimental feed and RMR/RWDI rights review.

### Other feeds

Below the official avalanche forecast, [Backcountry field reports](http://localhost:3000/#min)
summarizes seven local calendar days of observations from Avalanche Canada's
[Mountain Information Network](https://avalanche.ca/mountain-information-network/submissions).
Reports are grouped by location using a simplified [Parks Canada boundary](https://open.canada.ca/data/en/dataset/e1f0c975-f40c-4313-9be2-beb951e35f4e)
for Glacier National Park and a 35 km radius around downtown Revelstoke. Titles explicitly
marked in-bounds are excluded. Counts use the structured fields on each community report.
Photos load from the source and each excerpt links to its full report.
Each region lists the newest submissions first. The blue Today badge uses Revelstoke
time. Late posts show both dates. If a submission timestamp is missing, the observation
date is used instead.
The server refreshes the [MIN feed](https://avalanche.ca/api-docs) on page requests after
20 minutes or at the start of a new local day. If a refresh fails, it labels cached data
as stale and stops serving it after six hours.

## Forecast audit

The [audit](http://localhost:3000/audit) opens on the current winter through yesterday.
The sparkline shows daily reported minus forecast: up means the forecast was too low,
down means too high, and gaps mean no comparison. Week shows up to seven completed days;
Month opens a calendar month. The audit window is November 1 through April 15 inclusive in Revelstoke. In summer,
the latest winter remains available until November 1. Use `/audit?range=season` for that
winter or `/audit?range=all` for all winters since New Snow tracking started in February 2026.
The latest matched day opens first, even when dry. Select a daily row, then choose a forecast
from 8 to 1 days earlier. An asterisk marks a carried value. Each matched day has equal weight.
Paging monthly detail within a winter or all winters does not change the overall totals.
Share a day such as `/audit?year=2026&month=03&date=2026-03-14&lead=8`. Older chart links open
the same range and lead in the daily list.
Green means the report exceeded the forecast and red means the forecast was too high.
Average error is the mean of the absolute daily differences, including exact matches.
The comparison across leads uses only dates with all eight forecasts and a report.

For two to eight days earlier, use the last whole-day forecast on file at the end of the
selected Revelstoke date. For one day earlier, stop before 3 pm to avoid including revisions
after the [resort's snow reset](https://www.revelstokemountainresort.com/internal/printable-avalanche-report/).
Unchanged amounts carry forward. Same-day periods, missing pairs and mock histories are excluded.
New Snow peaks now use the resort date on which the 3 pm window ends. Audit ignores older UTC
peaks whose timestamps fall outside that window. The original records are unchanged.
Samples depend on site visits and the alpine forecast may cover different hours.
The yearly calendar JSON endpoint remains available.

## Mount Mackenzie in 3D

Open [Terrain & alpine zones](http://localhost:3000/#terrain) to see **Run status**
when available. **Names** labels each run along its line, with the difficulty symbol
first. Names stay pinned to their runs while the map moves, then reset when it stops.
More names appear as you zoom in, and glades are named in their middle.
Names and difficulty were checked against the resort's 2026-27 winter trail map.
**Zones** and **Slope 30°+** start off. Once half the map is visible,
the flyover opens on the upper mountain with Ripper on the left and the
Revelation Gondola on the right. The camera holds that zoom through repeating
72-second laps around Mount Mackenzie, highlighting 12 runs and areas.
Reduced motion keeps autoplay off. Scroll away to suspend the tour. Tap the map
to take control at the current angle, or choose **Pause** to freeze the scene.
**Flyover** restarts the tour and **Reset view** returns to the overview.
Drag or use the arrow keys to orbit. Choose **Pan map**
(four arrows) or hold Shift to pan instead. Right-drag and two-finger drag
also pan. Scroll or pinch to zoom, and double-click the resort to centre on
a location. In Run status, tap a trail or use **Find a run** to zoom to its full
section. Drag to take over, or clear the picker to return to the overview. Zooming all the way out
recentres the resort, and **Reset view** also restores the original angle.

Revelation Gondola, The Stoke, The Ripper and Stellar stay visible on every
layer and during the flyover. Use **Simulated lifts** to pause or resume their
motion. Animation starts paused when reduced motion is enabled. The models
follow mapped lift routes. Terminals are drawn at about twice life size and cabins
and chairs larger, so their motion stays visible, with illustrative tower
positions and accelerated travel. Check the resort report for operating status.

The ground comes from an archived Sentinel-2 winter pass, relit with one low winter
sun, and about 393,000 trees stand where lidar measured their crowns. Tree shapes,
snow, light, sky and valley fog are simulated and do not show current conditions.
Run corduroy appears only on sections the resort reports as groomed. The resort supplies current run and zone
reports separately. Vertical relief is exaggerated by 12% for presentation. The
approximate slope overlay compensates for that exaggeration and uses bare ground
elevations. The map is intended for orientation only.

### Ski Revy

Choose **Free ski** and tap any point on the 3D resort terrain, or press
Enter to drop at the centre of the view. Steer freely across the mountain.
The north-up map shows your heading in red, your track in blue, runs in
white and lifts in gold. Tap it to switch between nearby terrain and the
whole mountain. Choose **Pause → New drop** to start somewhere else.

Follow the gold stars in Free ski to find simulated snow cornices, park
kickers and boulder gaps. Ride off a lip for automatic takeoff or jump on
the **Pop now!** cue for extra height and 500 points. Boulders need a
manual jump (800 points) or a wide turn. These features are generated
for the game and do not mark actual jumps on the resort map.

Jump again in midair for a backflip. Hold tuck during that jump for a
frontflip or steer for a 360. Chain rotations while you have enough air.
These tricks also work in Race and the downhill chapter of Pow Heist.

Stars earn 50 points and each vertical metre earns two. Landings earn 100
points per second of airtime plus 300 per rotation and 400 for a cliff.
Land at speed at least 6 m after your previous scored landing. Link opposite
turns for 125. Dodge a crossing for 250 or jump on the cue to vault
bears (1,000 each) and moose (1,250 each). Land over all three animals in
one jump for 1,000 extra. Powder day starts with moose and regular laps
start with bears. Link moves within six seconds for up to 5× points.
Reach the 560 m base contour after descending at least 25 m for a 1,000-point
bonus. **Ride up** starts a new lap from the Stoke. A crash gives you a retry
at the same drop.

For timed courses, choose **Race**, pick Hollywood, Greely Bowl or Snow Rodeo
and select **Drop in**. Each missed gate adds three seconds. Best adjusted
times stay in this browser.

On a phone, drag anywhere on the left half to steer, up to tuck or down to
brake. Tap the right half to jump. On a keyboard, use ←/A and →/D to turn,
↑/W to tuck, ↓/S to brake, Space to jump and P to pause or resume.
Tap again in the air for a trick or hold the jump control to chain tricks.
The blue ring marks the predicted landing on the snow. Its inner circle
shrinks as you reach the ground.

**Powder day** adds windblown flakes, deeper spray and more drag in both
modes. Powder and regular best scores and race times are stored separately
in this browser. Sound is opt-in.

Both modes use the map's renderer, elevation grid and winter imagery. Free ski
samples the slope underfoot and builds nearby glades from the winter image.
Races follow mapped centrelines. The snow and trees are simulated, elevations
are smoothed, and game availability is independent of real-world openings.
The game modules load only on request. The map stops drawing during a run,
and the game stops when paused, hidden or finished.

**Pow Heist** is a separate, fictional two-chapter story. Beat the 60-second
clock to the gold gondola. Drag on the left or use WASD / arrows to move.
Tap on the right or press Space to shove. Shoves and patrol proximity raise
heat. Crew passes cool you down and add three seconds each to the getaway.
In Cabin 01, choose Hollywood (hit three relay gates) or Greely Bowl (land
two jumps). Use the ski controls above and finish before the deadline.
Pause with Escape or the on-screen button. Each ending has its own local
high score.

The village approach follows the [resort map](https://www.revelstokemountainresort.com/site/assets/files/19486/village_map_-_60x48_-_print.pdf)
and [winter views of the lower terminal](https://liftblog.com/revelation-gondola-revelstoke-bc/).
The lower lift uses the same elevation grid as the map and tower spacing
from [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
The hotel façades are original generated artwork. The queue layout, gold cabin
and sunrise panorama are fictional.

The game uses mapped ski courses. Its
textures and station models load only after choosing **Pow Heist**. The
cover image gets priority on slow connections. During play the game uses
the existing WebGL renderer, batches the crowd by outfit and projects
nearby shadows onto the snow. Race and Free ski retain the valley terrain
and daylight lighting.

The [terrain build notes](scripts/terrain/README.md) document the imagery, elevation
sources and offline process. All map assets are served locally from `public/terrain`.

Phones and slow or metered connections use a 45,056-triangle mesh with smaller
satellite tiles. The preview, elevation, imagery and about 60,000 trees total about 147 KB, plus
the 3D renderer and page code. The full view downloads about 2.7 MB. If the forest
file fails to load, the map still opens without individual trees. The map draws
fewer trees when frames run slow. The slope overlay loads separately on selection.
A still of the opening view (32 to 103 KB) shows until the 3D scene dissolves in over it.
Once the page has loaded, the map code arrives in the background if the map is within
1,200 pixels. Phones also fetch their terrain then. The full terrain waits for the first
scroll or for the map to come into view. A gondola loader appears after 0.6 seconds.
Lift and skier animation stops offscreen.
Terrain assets can be reused from the browser cache for seven days.

## Deploying

Vercel. `vercel.json` rewrites every path to `api/index.js`, which registers the Remix TypeScript
loader and imports the app; `includeFiles` ships the `app/` sources and the Remix package so the
asset server can compile browser modules at runtime. Static files in `public/` are served by
Vercel directly. Push to `main` to deploy, or `vercel --prod`.
