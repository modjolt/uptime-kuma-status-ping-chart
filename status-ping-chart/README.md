# louislam/uptime-kuma: Show each monitor's ping chart on Uptime Kuma status pages (opt-in per page)

_In the author's words:_ Add ping graph on the status page (uptime-kuma issue #637 'Add ping graph on the status page'), opt-in as a checkbox in the status page editor: a new 'Show Ping Chart' switch (off by default). When the owner turns it on, each monitor on the public status page gets a toggle that opens the same response-time chart the dashboard shows (Recent / 3h / 6h / 24h / 1w). The aggregated periods come from a new public endpoint that answers only for monitors shown on that status page and only while the switch is on; nothing else is exposed. With the switch off the status page is unchanged. Follows draft PR #7905 by joao-petry.

## What it does

**Benefit:** visitors of an Uptime Kuma status page can open the same **response-time (ping) chart** that the dashboard shows for each monitor, if the page owner switches it on. Until now only the dashboard, behind the login, had it.

- The status page editor gets a **Show Ping Chart** switch next to the other display switches. It is **off by default**, per status page, and with it off the page is exactly as before.
- When it is on, each monitor row on the public page gets a small chevron button ("Show ping chart for Website"). It opens the dashboard's chart under that row, with its period menu: **Recent, 3h, 6h, 24h, 1w**. Several charts can be open at once; the button closes it again. The chart code is loaded only when a visitor opens one.
- "Recent" draws the last 100 heartbeats the status page already loads. The longer periods come from a new public endpoint, `GET /api/status-page/<slug>/monitor/<id>/chart?hours=3|6|24|168`, which returns the same aggregated data as the dashboard (time, up and down counts, average, minimum and maximum ping).
- **Privacy:** that endpoint answers only for a monitor that is listed on that status page, and only while that page's switch is on. A monitor on no page or on another page, a page with the switch off, a page that does not exist, an odd id: all get the same `404 Not Found`, so the endpoint cannot be used to find out about other monitors. Other periods are refused. No names, URLs, messages or tokens are in the answer.
- The editor (edit mode) shows no chart buttons; the dashboard's own chart is unchanged and keeps its own remembered period.

Answers [louislam/uptime-kuma#637 "Add ping graph on the status page"](https://github.com/louislam/uptime-kuma/issues/637) (open since 2021, 85 thumbs-up). The upstream path is draft PR [#7905](https://github.com/louislam/uptime-kuma/pull/7905) by joao-petry; see Credits.

![A visitor opened the ping chart of one monitor on a public status page (demo data, all monitors on this machine)](images/chart-recent.png)

![The new "Show Ping Chart" switch in the status page editor](images/editor-switch.png)

![The 3h period, loaded from the page's public chart endpoint](images/chart-3h.png)

- **Verified on:** Uptime Kuma **2.5.13** (commit `949f45d0deb5`, released 2026-12-01, the latest stable release; not the 3.0 betas), macOS (darwin-arm64), **Node 22.22.1** (`engines`: Node >= 20.4). It changes your own copy of Uptime Kuma run from source, not the Docker image.
- **Your data:** the switch is a new column `status_page.show_ping_chart` (a database migration, default off). It stays in your database if you remove the mod; Uptime Kuma ignores it then. Keep your data folder outside the app copy (`DATA_DIR=/path/to/data uptime-kuma`), as the command from `modjolt use --link` runs a snapshot of the copy.

**Checks** (the built app on 127.0.0.1 with a throwaway data folder, set up through its own API: first user, three push monitors fed with heartbeats, a page "demo" with two of them and a page "plain" with one; headless Chrome for the pages):

- `chart-shown` (proof, fails without the mod): the logged-in owner finds "Show Ping Chart" off in the editor of "demo", no chart buttons in edit mode, turns it on with a real click and saves; the page reports it on, "plain" still off. A separate, logged-out visitor sees a labelled, collapsed button on each monitor, no chart yet; opening "Website" draws a non-blank chart inside that row only, with the periods Recent/3h/6h/24h/1w; choosing 3h requests the public endpoint, which answers with ping data, and shows no error; the button closes it again. Page "plain" shows no buttons.
- `chart-api-private` (proof): for each period and both monitors of "demo" the endpoint returns `{ok, data}` and nothing else, byte-identical to the dashboard's own `getMonitorChartData`. Refused with the same answer as a nonexistent monitor: the monitor on no page, a monitor via "plain" (switch off), a monitor not on "plain", a monitor just removed from "demo", every monitor after the switch is turned off. Also refused: ids `-1`, `0`, `1.5`, `1 OR 1=1`, `abc`; periods 0, 1, 2, 12, 720, 8760, `abc`, empty; a page that does not exist. No answer contains a monitor name, push token, the user name or the words url, hostname, msg. The public heartbeat endpoint still lists only the page's monitors.
- `stock-unchanged` (guard): with the switch left at its default, the public "demo" and "plain" pages and the editor's monitor list have the same structure and text as stock 2.5.13 (numbers and times masked); the public heartbeat endpoint keeps its shape; the dashboard chart of a monitor still draws, offers the same periods and loads 3h over the socket, without the public endpoint (7 snapshots in `checks/stock-baseline.json`, recorded from stock twice, identical).
- The app's own tests (`modjolt test`): the backend tests for status pages, the uptime calculator, the ping chart, the response cache and the translations (`check-translations` checks the new English strings): untouched 2.5.13 passes (9 suites, 43 tests) and so does the mod (43 tests). `eslint` (no new warnings) and `prettier` are clean on the touched files.

**Limits**

- English labels only (other languages fall back to English, as upstream does until Weblate catches up).
- With the switch on, up to a week of aggregated response times of the page's monitors becomes public: decide per page. The answers are cached for a minute, like the page's heartbeat data; saving the page clears the cache.
- The status-page chart shows the same lines as the dashboard (average, minimum, maximum); PR #7905 shows only the average there.
- No extra "current / average ping" tiles above the chart (PR #7905 adds them).
- Checked in a 1280-pixel-wide window; narrow phone layouts were not checked separately.

## Get this feature

_No link to this mod has been added yet, so there is no request to paste. Its author adds one when they publish it (`modjolt export status-ping-chart --url <its GitHub address, pinned to a commit>`)._

## What changes

- `db/knex_migrations/2026-09-24-0000-show-ping-chart.js`
- `server/model/status_page.js`
- `server/routers/status-page-router.js`
- `server/socket-handlers/status-page-socket-handler.js`
- `src/components/PingChart.vue`
- `src/components/PublicGroupList.vue`
- `src/lang/en.json`
- `src/pages/StatusPage.vue`

## Compatibility and verification

| Field | Value |
|---|---|
| Upstream source | https://github.com/louislam/uptime-kuma.git |
| Base / mod version | 2.5.13 (`949f45d0deb5`) / mod `2fc96b7524bb` |
| Last tested | VERIFIED on 2.5.13 · darwin-arm64 · Node 22.22.1 · 2026-12-12 |
| Behavioral checks | `chart-shown`, `chart-api-private` (fail without the mod, pass with it); guards: `stock-unchanged` (must not change) |
| Application regression coverage | `modjolt test` run by the author on 2026-12-12: the status page, uptime calculator, ping chart, response cache and translation backend tests pass on untouched 2.5.13 (43 tests) and with the mod (43 tests), no failures added |
| Runtime | `modjolt use --link` gives you a command that runs the last verified copy |
| Permissions and trust | Someone else's code. Nothing of it runs before your own approval. Its checks, dependency install and build then run in the macOS sandbox: your home folder, other projects and drives closed, writes only inside the app copy, no network (the dependency download alone reaches package registries, with no install scripts). The app then runs with your own rights |
| Dependencies | none added (uses the app's own chart.js, vue-chartjs and axios) |

Author-reported evidence; your agent runs every check again on your copy before the mod is used. A passing check proves the behaviour it tests, not that the code is safe or bug-free. This is not a security certification.

## Make it yours

```text
Extend this mod with my idea: <your idea>. Keep status-ping-chart as a pinned parent, verify my new behavior independently and prepare my extension for sharing without publishing it yet.
```

## Update or remove

Ask your agent to update louislam/uptime-kuma or remove this mod. An update carries the mod to the new release and checks it again; if it cannot be made green, your copy stays as it was. `modjolt undo` goes back one step. This covers the app's code only; data the app stored while the mod ran stays.

## Credits and license

- Uptime Kuma is made by Louis Lam and the Uptime Kuma contributors (MIT). The request is #637 by RisedSky (2021), with 85 thumbs-up.
- Prior work on the same request: draft PR [louislam/uptime-kuma#7905](https://github.com/louislam/uptime-kuma/pull/7905) "feat: optional ping chart on public status pages" by joao-petry (opened 2026-09-25, draft, not yet reviewed) is the upstream path; if it (or another native chart) is merged, this mod can be retired. This mod follows its design: an opt-in `show_ping_chart` setting per status page (the same migration file name and column as the PR; if upstream ships it under another name, updating may need the column dropped first), a public endpoint that checks the setting and the monitor's membership in one of the page's groups and gives the same answer for every refusal, only the chart's periods allowed, the chart mounted lazily on expand. It differs in staying smaller (no stats tiles, no row-wide click target, the dashboard's chart lines unchanged), in parsing the id and period strictly (`1.5` or `1 OR 1=1` are refused rather than read as 1), and in saving the setting as a boolean even when a client leaves it out.
- Upstream: [louislam/uptime-kuma](https://github.com/louislam/uptime-kuma.git), MIT; its notice: [UPSTREAM-LICENSE](UPSTREAM-LICENSE). The code change is a modification of louislam/uptime-kuma and is shared under its licence.
- This mod: ModJolt
- Independent mod, not endorsed by the louislam/uptime-kuma project. Made with ModJolt (this line may be removed; licence notices stay).
