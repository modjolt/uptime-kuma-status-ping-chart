# Uptime Kuma: ping charts on status pages

<!-- modjolt:generated start -->
<img src="images/modjolt-mark.png" alt="ModJolt" width="160">

**Official [ModJolt](https://github.com/modjolt/modjolt) mod.** ModJolt: you describe the feature you want in an app, Claude Code builds it, and ModJolt keeps it working when the app updates. Not endorsed by the Uptime Kuma project.

![Public Uptime Kuma status page with the ping chart of the Checkout monitor opened under its row (demo data)](images/chart-recent.png)

An opt-in **Show Ping Chart** switch for [Uptime Kuma](https://github.com/louislam/uptime-kuma) **2.5.13** status pages: visitors can open each monitor's response-time chart (Recent, 3h, 6h, 24h, 1w), the same chart the dashboard shows.

**Asked for in** [uptime-kuma #637](https://github.com/louislam/uptime-kuma/issues/637).

## Install

**Runs on macOS.** Its checks need a browser, so they do not run on a Mac: ModJolt adds the mod and marks it NOT CHECKED ON THIS MAC. It also runs on Linux. Checked on Debian, in a virtual machine. Needs a C/C++ compiler and Python 3 for its native sqlite3 build (Debian/Ubuntu: `sudo apt install build-essential python3`); without one the install stops.

**1.** Once, in Claude Code:

```text
/plugin install modjolt --marketplace modjolt/modjolt
```

**2.** Paste:

```text
Give me louislam/uptime-kuma with this exact mod: https://github.com/modjolt/uptime-kuma-status-ping-chart/tree/c6bb68c8d55395ac972d607ad12fd17b2f67845e/status-ping-chart and nothing else. Use ModJolt from its Claude Code plugin; if ModJolt is not installed, stop and ask me to run /plugin install modjolt --marketplace modjolt/modjolt first. Use a fresh copy of the uptime-kuma version the mod names. Show me what the mod changes and stop for my own approval before any third-party code runs. Then open the working app.
```

Nothing from the mod runs until you approve it in your own terminal. The link is pinned to commit `c6bb68c8d55395ac972d607ad12fd17b2f67845e`.

## What it does and does not do

Off by default, per status page; with it off the page is exactly as before (checked against stock). When on, each monitor row gets a chevron that opens the chart under that row; the chart code loads only when opened. Longer periods come from a new public endpoint that answers only for monitors listed on that page and only while its switch is on; every other request gets the same 404, and answers carry no names, URLs, messages or tokens (checked). With the switch on, up to a week of aggregated response times of that page's monitors is public: decide per page. Adds a database column (`status_page.show_ping_chart`). English labels only; phone layouts not checked separately. Verified on 2.5.13 run from source only, not the Docker image or the 3.0 betas. It answers [uptime-kuma#637](https://github.com/louislam/uptime-kuma/issues/637); the upstream path is draft PR [#7905](https://github.com/louislam/uptime-kuma/pull/7905) by joao-petry, whose design it follows.

**Create.** Ask Claude to extend this mod and keep these checks. That stays on your machine until you share it.

**Share.** A mod you publish is a community mod under your name. It is not an official ModJolt mod.

## Checks and the tested code

| | Application runtime | Check record |
|---|---|---|
| macOS | Native. Installed, built and the feature tried on a Mac, 2026-12-15, with ModJolt 0.4.0-rc.6. | Its checks need a browser and do not run on a Mac when you add the mod. See Linux. |
| Linux | The app runs on Linux. | 2026-12-13, Debian 13 virtual machine, with ModJolt 0.4.0-rc.3. Code: Uptime Kuma 2.5.13, mod tree `c6bb68c8d55395ac972d607ad12fd17b2f67845e`. Evidence: `status-ping-chart/images/chart-recent.png` in that tree. Checks: `chart-shown`, `chart-api-private` and `stock-unchanged`. |

Checked with Node.js 22. Builds the app before its checks. Needs a C/C++ compiler and Python 3 for its native sqlite3 build (Debian/Ubuntu: `sudo apt install build-essential python3`); without one the install stops.

## Licence

Independent mod, not endorsed by the Uptime Kuma project; the code change follows Uptime Kuma's MIT licence ([UPSTREAM-LICENSE](status-ping-chart/UPSTREAM-LICENSE)); this repository's own files (checks, docs) are MIT ([LICENSE](LICENSE)).

Made with [ModJolt](https://github.com/modjolt/modjolt). Make the feature. Keep the change. Share the feature, not the fork.
<!-- modjolt:generated end -->
