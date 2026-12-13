// Checks for the status-ping-chart mod, against the built Uptime Kuma with a throwaway data folder
// and obviously fake demo monitors (see kuma-lib.mjs).
//
//   node kuma.mjs chart      the owner turns "Show Ping Chart" on in the status page editor and saves;
//                            a visitor (separate browser, not logged in) opens a monitor's ping chart
//                            on the public page, it draws, and the 3h period loads aggregated data
//                            from the public API; the switch is off by default (page "plain")  (proof)
//   node kuma.mjs private    the public chart API answers only for a monitor shown on that page, only
//                            while the page's switch is on, only for the chart periods, with exactly the
//                            dashboard's chart data and nothing else                           (proof)
//   node kuma.mjs unchanged  with the switch off (the default) the public page and its edit mode look
//                            as on stock 2.5.13 (checks/stock-baseline.json), the public heartbeat API
//                            keeps its shape, and the dashboard's own ping chart still works   (guard)
//   node kuma.mjs record     writes stock-baseline.json (run on stock only)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startKuma, seed, savePage, startChrome, fail, cleanup, sleep } from "./kuma-lib.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASELINE = path.join(HERE, "stock-baseline.json");
const mode = process.argv[2];
if (!["chart", "private", "unchanged", "record"].includes(mode)) {
    console.error("usage: node kuma.mjs chart|private|unchanged|record");
    process.exit(2);
}

const kuma = await startKuma();
const { origin } = kuma;
const S = await seed(origin);
const A = S.monitors.Website.id;
const B = S.monitors["Public API"].id;
const C = S.monitors["Internal billing"].id;

// in the page: the monitor rows of the public page, by the name shown
const H = `
  const norm = (s) => (s || "").replace(/\\s+/g, " ").trim();
  const rows = () => [...document.querySelectorAll('[data-testid="monitor"]')];
  const tg = (r) => r && [...r.querySelectorAll("button")].find((b) => /^(Show|Hide) ping chart for /.test(b.getAttribute("aria-label") || ""));
  const row = (name) => rows().find((r) => norm(r.querySelector('[data-testid="monitor-name"]')?.textContent) === name);
`;
const statusReady = (n) => `(() => { ${H} return rows().length === ${n} && rows().every((r) => r.querySelector(".hp-bar-big, .wrap, .beat, svg, canvas")); })()`;

// Structure and text a visitor sees in the monitor list, numbers and times masked, heartbeat bars
// reduced to their outer element (their beat count follows the window width and the clock).
const SIGNATURE = `(() => {
  const root = document.querySelector(".monitor-list")?.closest(".mb-5")?.parentElement;
  if (!root) return null;
  const sig = (el) => {
    if (el.nodeType === 3) { const t = el.textContent.replace(/\\s+/g, " ").trim(); return t ? "#" + t.replace(/[0-9]+([.,][0-9]+)?/g, "N") : null; }
    if (el.nodeType !== 1) return null;
    const cls = [...el.classList].filter((c) => !/^(sortable|v-|router-link)/.test(c)).sort().join(".");
    const attrs = ["role", "aria-label", "aria-expanded", "type", "data-testid", "href", "contenteditable"]
      .filter((a) => el.hasAttribute(a)).map((a) => a + "=" + el.getAttribute(a).replace(/[0-9]+/g, "N")).join(",");
    const head = el.tagName.toLowerCase() + (cls ? "." + cls : "") + (attrs ? "[" + attrs + "]" : "");
    if (el.matches(".hp-bar-big, .heartbeat-bar, [class*=heartbeat]") || el.tagName === "svg") return head;
    const kids = [...el.childNodes].map(sig).filter(Boolean);
    return kids.length ? [head, kids] : head;
  };
  return sig(root);
})()`;

// open the chart's period menu (Bootstrap dropdown) with a real click; retried, since a click that
// lands while the page is still settling can be lost
const openMenu = async (page, optsExpr, what) => {
    for (let i = 0; i < 4; i++) {
        await page.clickEl(`(${optsExpr}).querySelector(".btn-period-toggle")`, what);
        const end = Date.now() + 3000;
        while (Date.now() < end) {
            if (await page.evaluate(`!!(${optsExpr}).querySelector(".dropdown-menu.show")`)) return sleep(300);
            await sleep(150);
        }
    }
    fail(`${what} does not open`);
};

if (mode === "private") {
    const api = async (slug, id, hours) => {
        const r = await fetch(`${origin}/api/status-page/${slug}/monitor/${id}/chart?hours=${encodeURIComponent(hours)}`);
        const text = await r.text();
        let json = null;
        try { json = JSON.parse(text); } catch {}
        return { status: r.status, text, json };
    };
    // secrets and names that must never appear in an answer of this API
    const secrets = [
        ...Object.values(S.monitors).map((m) => m.pushToken),
        "Internal billing", "Website", "Public API", S.username, "pushToken", "push_token", "url", "hostname", "msg",
    ];
    const noLeak = (res, what) => {
        for (const s of secrets) {
            if (res.text.includes(s) && !(s === "msg" && res.status !== 200)) fail(`${what}: the answer contains "${s}": ${res.text.slice(0, 300)}`);
        }
    };
    const refused = async (slug, id, hours, what) => {
        const res = await api(slug, id, hours);
        if (res.status < 400 || !res.json || res.json.ok === true || "data" in res.json) {
            fail(`${what}: expected a refusal without data, got HTTP ${res.status} ${res.text.slice(0, 200)}`);
        }
        noLeak(res, what);
        return res;
    };

    // the switch on for page "demo" (Website + Public API); page "plain" (Website) keeps it off
    await savePage(origin, S.call, "demo", [A, B], true);

    // allowed: a monitor shown on the page, each chart period; data equal to the dashboard's own
    for (const hours of [3, 6, 24, 168]) {
        for (const id of [A, B]) {
            const res = await api("demo", id, hours);
            if (res.status !== 200 || !res.json || res.json.ok !== true || !Array.isArray(res.json.data)) {
                fail(`demo page, monitor ${id}, ${hours}h: expected the chart data, got HTTP ${res.status} ${res.text.slice(0, 160).replace(/\s+/g, " ")}`);
            }
            const keys = Object.keys(res.json).sort().join(",");
            if (keys !== "data,ok") fail(`demo page, ${hours}h: unexpected fields in the answer: ${keys}`);
            const dash = await S.call("getMonitorChartData", id, hours);
            if (JSON.stringify(dash.data) !== JSON.stringify(res.json.data)) {
                fail(`demo page, monitor ${id}, ${hours}h: the data differs from the dashboard's chart data:\n${JSON.stringify(res.json.data).slice(0, 300)}\nvs\n${JSON.stringify(dash.data).slice(0, 300)}`);
            }
            if (!res.json.data.some((d) => d.up > 0 && d.avgPing > 0)) fail(`demo page, monitor ${id}, ${hours}h: no ping in the data: ${res.text.slice(0, 200)}`);
            for (const d of res.json.data) {
                const extra = Object.keys(d).filter((k) => !["timestamp", "up", "down", "avgPing", "minPing", "maxPing", "maintenance"].includes(k));
                if (extra.length) fail(`chart datapoint has unexpected fields: ${extra.join(", ")}`);
            }
            noLeak(res, `demo page, monitor ${id}, ${hours}h`);
        }
    }
    const cfg = await (await fetch(`${origin}/api/status-page/demo`)).json();
    if (cfg.config.showPingChart !== true) fail(`page "demo" does not report the switch as on after saving it: ${JSON.stringify(cfg.config)}`);
    // refused, all with the same answer as a monitor that does not exist (nothing to probe)
    const ref = await refused("demo", 999, 3, "a monitor id that does not exist");
    const same = async (slug, id, hours, what) => {
        const res = await refused(slug, id, hours, what);
        if (res.status !== ref.status || res.text !== ref.text) fail(`${what}: answer differs from a monitor that does not exist (${res.status} ${res.text} vs ${ref.status} ${ref.text})`);
    };
    await same("demo", C, 3, "a monitor that is on no status page");
    await same("plain", A, 3, `a monitor on page "plain", whose switch is off`);
    await same("plain", B, 3, `a monitor not on page "plain" (switch off)`);
    await same("plain", C, 3, `a hidden monitor via page "plain"`);
    for (const bad of ["-1", "0", "1.5", `${A} OR 1=1`, "abc"]) await refused("demo", bad, 3, `monitor id "${bad}"`);
    for (const hours of ["0", "1", "2", "12", "720", "8760", "abc", ""]) await refused("demo", A, hours, `period hours=${hours}`);
    await refused("no-such-page", A, 3, "a status page that does not exist");
    // a monitor taken off the page is refused at once; switching the page off refuses everything
    await savePage(origin, S.call, "demo", [A], true);
    await same("demo", B, 3, `"Public API" after it was removed from page "demo"`);
    if ((await api("demo", A, 3)).status !== 200) fail(`"Website" is still on page "demo" but is refused`);
    await savePage(origin, S.call, "demo", [A], false);
    await same("demo", A, 3, `"Website" after the switch of page "demo" was turned off`);
    // the existing public heartbeat API still only lists the page's monitors
    const hb = await (await fetch(`${origin}/api/status-page/heartbeat/demo`)).json();
    if (Object.keys(hb.heartbeatList).join(",") !== String(A)) fail(`heartbeat API of "demo" lists ${Object.keys(hb.heartbeatList)}`);
    console.log("ok: the chart API answers only for monitors shown on a page whose switch is on, with the dashboard's chart data and nothing else");
    cleanup();
    process.exit(0);
}

const chrome = await startChrome();

if (mode === "chart") {
    // the owner: logged in (the app's own token), edits page "demo"
    const owner = await chrome.newPage();
    await owner.goto(`${origin}/robots.txt`, "true", "any page of the app");
    await owner.evaluate(`localStorage.setItem("token", ${JSON.stringify(S.token)}); true`);
    await owner.goto(`${origin}/status/demo?edit`, `(() => { ${H} return rows().length === 2 && [...document.querySelectorAll("button")].some((b) => /Save/.test(b.textContent)); })()`, "the status page editor");
    const switches = await owner.evaluate(`[...document.querySelectorAll(".sidebar .form-switch label")].map((l) => l.textContent.trim())`);
    const sw = `[...document.querySelectorAll(".sidebar .form-switch")].find((d) => d.querySelector("label")?.textContent.trim() === "Show Ping Chart")`;
    if (!(await owner.evaluate(`!!(${sw})`))) fail(`the status page editor has no "Show Ping Chart" switch (its switches: ${switches.join(" | ")})`);
    if (await owner.evaluate(`(${sw}).querySelector("input").checked`)) fail(`"Show Ping Chart" is on before the owner turned it on (it must be off by default)`);
    if (await owner.evaluate(`(() => { ${H} return rows().some((r) => tg(r) || r.querySelector(".chart-wrapper canvas")); })()`)) fail("the editor shows ping chart toggles in edit mode");
    await owner.clickEl(`(${sw}).querySelector("input")`, `the "Show Ping Chart" switch`);
    if (!(await owner.evaluate(`(${sw}).querySelector("input").checked`))) fail(`clicking "Show Ping Chart" did not turn it on`);
    await owner.clickEl(`[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Save")`, "the Save button");
    await owner.waitFor(`location.pathname === "/status/demo" && !location.search.includes("edit")`, "the page to leave edit mode after saving", 30_000);
    const cfg = await (await fetch(`${origin}/api/status-page/demo`)).json();
    if (cfg.config.showPingChart !== true) fail(`after saving, page "demo" does not report the switch as on: ${JSON.stringify(cfg.config)}`);
    const plainCfg = await (await fetch(`${origin}/api/status-page/plain`)).json();
    if (plainCfg.config.showPingChart !== false) fail(`page "plain" must report the switch as off by default: ${JSON.stringify(plainCfg.config)}`);

    await owner.close();
    // a visitor: separate browser context, never logged in
    const visitor = await chrome.newPage();
    await visitor.goto(`${origin}/status/demo`, statusReady(2), "the public status page with 2 monitors");
    await sleep(800);
    const toggle = (name) => `(() => { ${H} return tg(row(${JSON.stringify(name)})); })()`;
    for (const name of ["Website", "Public API"]) {
        const t = await visitor.evaluate(`(() => { const b = ${toggle(name)}; return b && { tag: b.tagName, label: b.getAttribute("aria-label"), expanded: b.getAttribute("aria-expanded") }; })()`);
        if (!t) fail(`the public row of "${name}" has no ping chart toggle`);
        if (t.tag !== "BUTTON" || t.label !== `Show ping chart for ${name}` || t.expanded !== "false") fail(`toggle of "${name}" is not a collapsed, labelled button: ${JSON.stringify(t)}`);
    }
    if (await visitor.evaluate(`!!document.querySelector('[data-testid="monitor"] .chart-wrapper canvas')`)) fail("a chart is drawn before the visitor opened one");
    await visitor.clickEl(toggle("Website"), `the ping chart toggle of "Website"`);
    await visitor.waitFor(`(() => { ${H} const c = row("Website")?.querySelector(".chart-wrapper canvas"); return c && c.width > 200 && c.height > 100; })()`, `the ping chart of "Website"`, 30_000);
    await sleep(1500);
    const drawn = await visitor.evaluate(`(() => { ${H}
      const r = row("Website"); const c = r.querySelector(".chart-wrapper canvas"); const b = c.getBoundingClientRect(); const rr = r.getBoundingClientRect();
      const ctx = c.getContext("2d"); const px = ctx.getImageData(0, 0, c.width, c.height).data; let ink = 0;
      for (let i = 3; i < px.length; i += 4) if (px[i] > 0) ink++;
      const opts = [...r.querySelectorAll(".period-options .dropdown-item")].map((x) => x.textContent.trim());
      return { ink, w: b.width, h: b.height, inside: b.left >= rr.left - 1 && b.right <= rr.right + 1 && b.top >= rr.top && b.bottom <= rr.bottom + 1,
        period: r.querySelector(".btn-period-toggle")?.textContent.trim(), opts,
        expanded: tg(r).getAttribute("aria-expanded"),
        label: tg(r).getAttribute("aria-label"),
        other: !!row("Public API").querySelector(".chart-wrapper canvas") };
    })()`);
    if (drawn.ink < 500) fail(`the ping chart of "Website" is blank (${drawn.ink} painted pixels)`);
    if (!drawn.inside) fail(`the ping chart is not inside the "Website" row: ${JSON.stringify(drawn)}`);
    if (drawn.expanded !== "true" || drawn.label !== "Hide ping chart for Website") fail(`the toggle does not say the chart is open: ${JSON.stringify(drawn)}`);
    if (drawn.other) fail(`"Public API" also shows a chart, but only "Website" was opened`);
    if (drawn.period !== "Recent" || drawn.opts.join(",") !== "Recent,3h,6h,24h,1w") fail(`period menu: shows "${drawn.period}", options ${drawn.opts.join(",")}`);

    // the 3h period comes from the public chart API
    const before = visitor.responses.length;
    await openMenu(visitor, `(() => { ${H} return row("Website").querySelector(".period-options"); })()`, "the period menu of Website");
    await visitor.clickEl(`(() => { ${H} return [...row("Website").querySelectorAll(".dropdown-item")].find((x) => x.textContent.trim() === "3h"); })()`, `the "3h" period`);
    const want = `/api/status-page/demo/monitor/${A}/chart?hours=3`;
    const end = Date.now() + 20_000;
    let hit;
    while (!hit && Date.now() < end) {
        hit = visitor.responses.slice(before).find((r) => r.url.endsWith(want));
        if (!hit) await sleep(200);
    }
    if (!hit) fail(`choosing 3h did not request ${want} (requests: ${visitor.responses.slice(before).map((r) => r.url).join(", ")})`);
    await sleep(800);
    const body = JSON.parse(await visitor.body(hit.requestId));
    if (hit.status !== 200 || body.ok !== true || !body.data.some((d) => d.avgPing > 0)) fail(`3h data: HTTP ${hit.status} ${JSON.stringify(body).slice(0, 200)}`);
    const after = await visitor.evaluate(`(() => { ${H} const r = row("Website"); return { period: r.querySelector(".btn-period-toggle")?.textContent.trim(), loading: !!r.querySelector(".chart-wrapper.loading"), canvas: !!r.querySelector(".chart-wrapper canvas") }; })()`);
    if (after.period !== "3h" || after.loading || !after.canvas) fail(`after choosing 3h: ${JSON.stringify(after)}`);
    const toasts = await visitor.evaluate(`[...document.querySelectorAll(".Vue-Toastification__toast")].map((t) => t.textContent.trim())`);
    if (toasts.length) fail(`the page shows errors: ${toasts.join(" | ")}`);

    // closing it removes the chart again
    await visitor.clickEl(toggle("Website"), `the ping chart toggle of "Website" (to close it)`);
    await visitor.waitFor(`(() => { ${H} return !row("Website").querySelector(".chart-wrapper canvas") && tg(row("Website")).getAttribute("aria-expanded") === "false"; })()`, "the chart to close", 10_000);

    // page "plain" keeps the default (off): no toggles, no charts
    await visitor.goto(`${origin}/status/plain`, statusReady(1), `the public page "plain"`);
    await sleep(800);
    if (await visitor.evaluate(`(() => { ${H} return rows().some((r) => tg(r) || r.querySelector(".chart-wrapper canvas")); })()`)) fail(`page "plain" (switch off) shows a ping chart toggle`);
    console.log("ok: the owner turned Show Ping Chart on in the editor; a visitor opened the Website chart, it draws, and 3h loads from the public API; plain stays without");
    cleanup();
    process.exit(0);
}

// ---- unchanged / record -------------------------------------------------------------------
const snap = {};
const visitor = await chrome.newPage();
await visitor.goto(`${origin}/status/demo`, statusReady(2), "the public status page with 2 monitors");
await sleep(1000);
snap["public demo page (switch off by default)"] = await visitor.evaluate(SIGNATURE);
await visitor.goto(`${origin}/status/plain`, statusReady(1), `the public page "plain"`);
await sleep(1000);
snap["public plain page"] = await visitor.evaluate(SIGNATURE);
await visitor.close();

const owner = await chrome.newPage();
await owner.goto(`${origin}/robots.txt`, "true", "any page of the app");
await owner.evaluate(`localStorage.setItem("token", ${JSON.stringify(S.token)}); true`);
await owner.goto(`${origin}/status/demo?edit`, `(() => { ${H} return rows().length === 2 && [...document.querySelectorAll("button")].some((b) => /Save/.test(b.textContent)); })()`, "the status page editor");
await sleep(1000);
snap["demo page in edit mode (monitor list)"] = await owner.evaluate(SIGNATURE);

// the public heartbeat API keeps its shape
const hb = await (await fetch(`${origin}/api/status-page/heartbeat/demo`)).json();
snap["heartbeat API shape"] = {
    top: Object.keys(hb).sort(),
    monitors: Object.keys(hb.heartbeatList).length,
    beat: Object.keys(Object.values(hb.heartbeatList)[0][0]).sort(),
    uptime: Object.keys(hb.uptimeList).length,
};
// the dashboard's own chart data and chart
const dash = await S.call("getMonitorChartData", A, 3);
snap["dashboard chart data shape (3h)"] = { ok: dash.ok, fields: Object.keys(dash.data[0] || {}).sort() };
await owner.goto(`${origin}/dashboard/${A}`, `!!document.querySelector(".chart-wrapper canvas") && !!document.querySelector(".btn-period-toggle")`, "the dashboard page of Website");
await sleep(1500);
snap["dashboard ping chart"] = await owner.evaluate(`(() => {
  const c = document.querySelector(".chart-wrapper canvas"); const px = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let ink = 0;
  for (let i = 3; i < px.length; i += 4) if (px[i] > 0) ink++;
  return { drawn: ink > 500, period: document.querySelector(".btn-period-toggle").textContent.trim(),
    options: [...document.querySelectorAll(".period-options .dropdown-item")].map((x) => x.textContent.trim()) };
})()`);
// the dashboard chart still loads its 3h data over the socket after choosing 3h
await openMenu(owner, `document.querySelector(".period-options")`, "the dashboard period menu");
await owner.clickEl(`[...document.querySelectorAll(".period-options .dropdown-item")].find((x) => x.textContent.trim() === "3h")`, `the dashboard "3h" period`);
await owner.waitFor(`document.querySelector(".btn-period-toggle").textContent.trim() === "3h" && !document.querySelector(".chart-wrapper.loading")`, "the dashboard 3h chart", 30_000);
snap["dashboard ping chart 3h"] = { period: "3h", publicApiUsed: owner.responses.some((r) => r.url.includes("/chart?hours=")) };

if (mode === "record") {
    const prev = fs.existsSync(BASELINE) ? fs.readFileSync(BASELINE, "utf8") : null;
    const now = JSON.stringify(snap, null, 1) + "\n";
    fs.writeFileSync(BASELINE, now);
    console.log(prev === null ? "recorded" : prev === now ? "recorded (identical to the previous recording)" : "recorded (DIFFERENT from the previous recording)");
    cleanup();
    process.exit(0);
}
const base = JSON.parse(fs.readFileSync(BASELINE, "utf8"));
for (const k of Object.keys(base)) {
    const a = JSON.stringify(base[k]);
    const b = JSON.stringify(snap[k]);
    if (a !== b) {
        let i = 0;
        while (i < a.length && a[i] === b?.[i]) i++;
        fail(`"${k}" differs from stock 2.5.13 at character ${i}:\n stock: ${a.slice(Math.max(0, i - 200), i + 200)}\n   now: ${String(b).slice(Math.max(0, i - 200), i + 200)}`);
    }
}
console.log(`ok: ${Object.keys(base).length} snapshots equal stock 2.5.13`);
cleanup();
process.exit(0);
