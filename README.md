# Uptime Kuma: ping charts on status pages

> **Official ModJolt catalog mod.**

An opt-in **Show Ping Chart** switch for [Uptime Kuma](https://github.com/louislam/uptime-kuma) **2.5.13** status pages: visitors can open each monitor's response-time chart (Recent, 3h, 6h, 24h, 1w), the same chart the dashboard shows.

![Public Uptime Kuma status page with the ping chart of the Checkout monitor opened under its row (demo data)](images/chart-recent.png)

## Try this mod

**Where it works** (ModJolt 0.4.0-rc.2, adding this mod as someone else's code):

| System | This mod | How we know |
|---|---|---|
| macOS (Apple silicon) | Not supported in 0.4.0-rc.2 | Its checks drive a browser, and on macOS ModJolt starts no browser for someone else's code. After your approval the import stops with the reason; `modjolt abort` leaves the mod out. |
| Linux | Not yet verified | Tried by the maintainers, not verified yet: the no-network install-scripts step of 0.4.0-rc.2's isolated install fails in a Debian 13 VM: @louislam/sqlite3 (node-pre-gyp, then node-gyp fallback) fails. |

Build notes: Node.js 22. Builds the app before its checks.

For Linux: paste this into Claude Code on a Linux machine. This mod is not yet verified on Linux; browser checks of someone else's mods are verified there only in the maintainers' virtual machines, never on real hardware. On a Mac it stops after your approval (see above).

```text
Give me louislam/uptime-kuma with this exact mod: https://github.com/modjolt/uptime-kuma-status-ping-chart/tree/c6bb68c8d55395ac972d607ad12fd17b2f67845e/status-ping-chart and nothing else. If ModJolt is not installed, get it only from its official release https://github.com/modjolt/modjolt/releases/tag/v0.4.0-rc.2 and, before installing, verify the release and asset attestations with gh and check that the archive's SHA-256 is 09773da947a08d640c4d4aff7e0b2ada770cc4765cc15750557ea306b13207db. Use a fresh copy of the Uptime Kuma version the mod names. Show me what the mods change and stop for my own approval before any third-party code runs. Then open the working app. Stop if any verification fails.
```

This link is pinned to one exact version (commit `c6bb68c8d55395ac972d607ad12fd17b2f67845e`); this page can change, the pinned files can't.

**Before you paste it:**
- Check that the ModJolt link in it really is `github.com/modjolt/modjolt`. An attestation shows the file came from that release; it doesn't make the code safe.
- It needs Claude Code on macOS (Apple silicon) or Linux ([see PLATFORMS](https://github.com/modjolt/modjolt/blob/main/docs/PLATFORMS.md)), Node.js 22, git, the GitHub CLI (`gh`) signed in to any GitHub account (to verify the release), on Linux also bubblewrap and Chromium from the distribution (not a snap), and a few GB free ([full list](https://github.com/modjolt/modjolt/blob/main/docs/QUICKSTART.md)).
- Use a test setup: the customised app runs with your own rights, and undo restores code, not data.

**What it does and doesn't do:** Off by default, per status page; with it off the page is exactly as before (checked against stock). When on, each monitor row gets a chevron that opens the chart under that row; the chart code loads only when opened. Longer periods come from a new public endpoint that answers only for monitors listed on that page and only while its switch is on; every other request gets the same 404, and answers carry no names, URLs, messages or tokens (checked). With the switch on, up to a week of aggregated response times of that page's monitors is public: decide per page. Adds a database column (`status_page.show_ping_chart`). English labels only; phone layouts not checked separately. Verified on 2.5.13 run from source only, not the Docker image or the 3.0 betas. It answers [uptime-kuma#637](https://github.com/louislam/uptime-kuma/issues/637); the upstream path is draft PR [#7905](https://github.com/louislam/uptime-kuma/pull/7905) by joao-petry, whose design it follows.

**[What it changes, its checks and evidence →](status-ping-chart/README.md)** · **Did it work for you? [Tell us](https://github.com/modjolt/modjolt/issues/new?template=it-worked.yml&title=Worked%3A%20modjolt/uptime-kuma-status-ping-chart%20on%20%3Csystem%3E)** (two minutes, optional) · Problems with this mod: open an issue here (no tokens, private URLs or credentials). ModJolt itself: [its repository](https://github.com/modjolt/modjolt).

Made with [ModJolt](https://github.com/modjolt/modjolt): *Don't rebuild it. Make it yours.* Independent mod, not endorsed by the Uptime Kuma project; the code change follows Uptime Kuma's MIT licence ([UPSTREAM-LICENSE](status-ping-chart/UPSTREAM-LICENSE)); this repository's own files (checks, docs) are MIT ([LICENSE](LICENSE)).

---

**This is a ModJolt mod:** one feature for your own copy of Uptime Kuma, with the checks that show it works and the exact version it was built on. [ModJolt](https://github.com/modjolt/modjolt) brings game-style modding to the open-source apps you use every day, powered by AI: create features, install and combine other people's mods, share your own, and keep them working as the app evolves.

**[More mods in the catalog →](https://github.com/modjolt/modjolt#the-catalog)** · **[Make your own →](https://github.com/modjolt/modjolt#what-would-you-change)** · *Make the feature. Keep the change.*
