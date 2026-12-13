// Shared harness for the status-ping-chart checks: starts the built Uptime Kuma on 127.0.0.1 with a
// throwaway data folder, sets it up through its own API (first user, push monitors fed with
// heartbeats, status pages), and drives headless Chrome over the DevTools protocol.
//
// Needs the frontend built into $MODJOLT_BUILD/dist (the build command does that), the app's own
// node_modules (socket.io-client) and Google Chrome or Chromium (set CHROME if it is elsewhere).
import fs from "node:fs";
import os from "node:os";
import net from "node:net";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const APP = process.cwd();
const BUILD = path.join(process.env.MODJOLT_BUILD || process.env.APEX_BUILD || "", "dist");
const children = [];
const tmpDirs = [];
let finished = false;

export function cleanup() {
    finished = true;
    for (const c of children) {
        try { c.kill("SIGKILL"); } catch {}
    }
    for (const d of tmpDirs) {
        try { fs.rmSync(d, { recursive: true, force: true }); } catch {}
    }
}
export const fail = (msg) => {
    console.error(`FAIL: ${msg}`);
    cleanup();
    process.exit(1);
};
process.on("exit", cleanup);
process.on("unhandledRejection", (e) => fail(String(e?.stack || e)));
process.on("uncaughtException", (e) => fail(String(e?.stack || e)));
setTimeout(() => fail("timed out"), 420_000).unref();

const freePort = async () => {
    // a free port in 3400-3499, so a running copy elsewhere is never hit
    const start = 3400 + Math.floor(Math.random() * 100);
    for (let i = 0; i < 100; i++) {
        const p = 3400 + ((start - 3400 + i) % 100);
        const ok = await new Promise((r) => {
            const s = net.createServer();
            s.once("error", () => r(false));
            s.listen(p, "127.0.0.1", () => s.close(() => r(true)));
        });
        if (ok) return p;
    }
    fail("no free port in 3400-3499");
};

// ---- Uptime Kuma itself -----------------------------------------------------------------
export async function startKuma() {
    if (!fs.existsSync(path.join(BUILD, "index.html"))) fail(`no built frontend at ${BUILD} (run the build first)`);
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kuma-check-"));
    tmpDirs.push(tmp);
    // The server reads ./dist, ./db and ./server relative to its working folder: give it one that
    // links to the app copy and to the built frontend, so nothing is written into the app copy.
    const run = path.join(tmp, "run");
    fs.mkdirSync(run);
    for (const name of ["server", "db", "src", "extra", "node_modules", "package.json"]) {
        fs.symlinkSync(path.join(APP, name), path.join(run, name));
    }
    fs.symlinkSync(BUILD, path.join(run, "dist"));
    const data = path.join(tmp, "data");
    fs.mkdirSync(data);
    fs.writeFileSync(path.join(data, "db-config.json"), JSON.stringify({ type: "sqlite" }));

    const port = await freePort();
    let log = "";
    const proc = spawn(process.execPath, ["server/server.js", "--host=127.0.0.1", `--port=${port}`, `--data-dir=${data}/`], {
        cwd: run,
        env: { ...process.env, NODE_ENV: "production", UPTIME_KUMA_HIDE_LOG: "", TZ: "UTC" },
        stdio: ["ignore", "pipe", "pipe"],
    });
    children.push(proc);
    proc.stdout.on("data", (d) => (log += d));
    proc.stderr.on("data", (d) => (log += d));
    proc.on("exit", (code, sig) => {
        if (!finished) fail(`Uptime Kuma stopped (${code ?? sig}):\n${log.slice(-1500)}`);
    });
    const origin = `http://127.0.0.1:${port}`;
    // ready = the real app answers (not the database set-up page)
    const end = Date.now() + 120_000;
    for (;;) {
        try {
            const r = await fetch(`${origin}/api/entry-page`);
            if (r.ok && (await r.json()).type) break;
        } catch {}
        if (Date.now() > end) fail(`Uptime Kuma did not start:\n${log.slice(-1500)}`);
        await sleep(300);
    }
    return { origin, port, log: () => log };
}

// The app's own socket.io API, with the client from the app's own node_modules.
export async function connect(origin) {
    const require = createRequire(path.join(APP, "package.json"));
    const { io } = require("socket.io-client");
    const socket = io(origin, { transports: ["websocket"], reconnection: false });
    // the server registers its event handlers only after it has sent "info" to a new connection;
    // anything emitted earlier is lost
    await new Promise((resolve, reject) => {
        socket.once("info", resolve);
        socket.once("connect_error", reject);
    });
    await sleep(200);
    const call = (event, ...args) =>
        new Promise((resolve, reject) => {
            const t = setTimeout(() => reject(new Error(`no answer to ${event}`)), 30_000);
            socket.emit(event, ...args, (res) => {
                clearTimeout(t);
                resolve(res);
            });
        });
    return { socket, call };
}

const must = (res, what) => {
    if (!res || !res.ok) fail(`${what}: ${JSON.stringify(res)}`);
    return res;
};

// Fixed, obviously fake demo set-up:
//   monitors "Website", "Public API" (on the "demo" page) and "Internal billing" (on no page),
//   all push monitors fed with heartbeats; page "demo" (both public monitors) and page "plain"
//   (only "Website"). Returns ids, tokens and a logged-in socket.
export async function seed(origin, { pingChartOn = null } = {}) {
    const { socket, call } = await connect(origin);
    const username = "demo-admin";
    const password = "Ck-" + crypto.randomBytes(12).toString("hex") + "-9aZ";
    must(await call("setup", username, password), "setup the first user");
    const login = must(await call("login", { username, password, token: "" }), "log in");

    const monitors = {};
    for (const name of ["Website", "Public API", "Internal billing"]) {
        const pushToken = crypto.randomBytes(16).toString("hex");
        const res = must(
            await call("add", {
                type: "push",
                name,
                pushToken,
                interval: 60,
                retryInterval: 60,
                resendInterval: 0,
                maxretries: 0,
                notificationIDList: {},
                accepted_statuscodes: ["200-299"],
                kafkaProducerBrokers: [],
                kafkaProducerSaslOptions: { mechanism: "None" },
                conditions: [],
                rabbitmqNodes: [],
                active: true,
            }),
            `add monitor ${name}`
        );
        monitors[name] = { id: res.monitorID, pushToken };
    }
    // heartbeats: a fixed ping pattern, all up
    const pattern = { Website: [42, 48, 51, 45, 60, 39, 44], "Public API": [120, 135, 110, 128, 140, 118, 125], "Internal billing": [7, 8, 9] };
    for (let i = 0; i < 14; i++) {
        for (const [name, m] of Object.entries(monitors)) {
            const p = pattern[name][i % pattern[name].length];
            const r = await fetch(`${origin}/api/push/${m.pushToken}?status=up&msg=OK&ping=${p}`);
            if (!r.ok) fail(`push heartbeat for ${name}: HTTP ${r.status} ${await r.text()}`);
        }
    }

    for (const [title, slug] of [["Demo Status", "demo"], ["Plain Status", "plain"]]) {
        must(await call("addStatusPage", title, slug), `add status page ${slug}`);
    }
    await savePage(origin, call, "demo", [monitors.Website.id, monitors["Public API"].id], pingChartOn);
    await savePage(origin, call, "plain", [monitors.Website.id], null);
    return { socket, call, token: login.token, monitors, username };
}

// Save a status page through the app's own socket API, as the editor does.
export async function savePage(origin, call, slug, monitorIds, pingChartOn) {
    const got = must(await call("getStatusPage", slug), `get status page ${slug}`);
    const config = { ...got.config, logo: undefined };
    if (pingChartOn !== null) config.showPingChart = pingChartOn;
    const groups = [{ name: "Services", monitorList: monitorIds.map((id) => ({ id })) }];
    const prev = (await (await fetch(`${origin}/api/status-page/${slug}`)).json()).publicGroupList || [];
    if (prev[0]?.id) groups[0].id = prev[0].id;
    must(await call("saveStatusPage", slug, config, got.config.icon || "/icon.svg", groups), `save status page ${slug}`);
}

// ---- headless Chrome over the DevTools protocol -----------------------------------------
const findChrome = () => {
    const found = [
        process.env.CHROME,
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Chromium.app/Contents/MacOS/Chromium",
        "/usr/bin/google-chrome",
        "/usr/bin/chromium",
        "/usr/bin/chromium-browser",
    ]
        .filter(Boolean)
        .find((c) => fs.existsSync(c));
    if (!found) fail("no Chrome/Chromium found; set CHROME");
    return found;
};

export async function startChrome({ width = 1280, height = 900 } = {}) {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), "kuma-chrome-"));
    tmpDirs.push(profile);
    const chrome = spawn(
        findChrome(),
        [
            // --no-sandbox: the check already runs inside the operating-system sandbox
            "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-crash-reporter", "--disable-breakpad",
            "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-background-networking",
            "--disable-sync", "--hide-scrollbars", "--force-device-scale-factor=1", `--window-size=${width},${height}`,
            "--lang=en-US", `--user-data-dir=${profile}`, "--remote-debugging-port=0", "about:blank",
        ],
        { stdio: ["ignore", "ignore", "pipe"] }
    );
    children.push(chrome);
    let err = "";
    chrome.stderr.on("data", (d) => (err += d));
    chrome.on("exit", (code, sig) => {
        if (!finished) fail(`Chrome stopped (${code ?? sig}): ${err.slice(-800)}`);
    });
    let port;
    for (let i = 0; i < 300 && !port; i++) {
        const f = path.join(profile, "DevToolsActivePort");
        if (fs.existsSync(f)) port = fs.readFileSync(f, "utf8").split("\n")[0].trim() || undefined;
        if (!port) await sleep(100);
    }
    if (!port) fail(`Chrome did not start: ${err.slice(-500)}`);
    const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
    const browser = await cdp(version.webSocketDebuggerUrl);

    // A page in its own browser context (fresh cookies and storage = a separate visitor).
    const newPage = async () => {
        const { browserContextId } = await browser.send("Target.createBrowserContext");
        const { targetId } = await browser.send("Target.createTarget", { url: "about:blank", browserContextId });
        const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
        const t = list.find((x) => x.id === targetId);
        const page = await cdp(t.webSocketDebuggerUrl);
        await page.send("Page.enable");
        await page.send("Runtime.enable");
        await page.send("Network.enable");
        await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
        const api = pageApi(page);
        // only the front tab gets everything done in headless Chrome: bring this one to the front
        // and close the visitor before it
        const goto = api.goto;
        api.goto = async (...args) => {
            await browser.send("Target.activateTarget", { targetId });
            return goto(...args);
        };
        api.close = () => browser.send("Target.closeTarget", { targetId });
        return api;
    };
    return { newPage };
}

async function cdp(url) {
    const ws = new WebSocket(url);
    await new Promise((r, j) => {
        ws.onopen = r;
        ws.onerror = j;
    });
    let nextId = 1;
    const pending = new Map();
    const listeners = [];
    ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.id && pending.has(msg.id)) {
            const { resolve, reject } = pending.get(msg.id);
            pending.delete(msg.id);
            msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
        } else if (msg.method) {
            for (const l of listeners) l(msg);
        }
    };
    const send = (method, params = {}) =>
        new Promise((resolve, reject) => {
            const id = nextId++;
            const timer = setTimeout(() => {
                pending.delete(id);
                reject(new Error(`no answer from Chrome to ${method}`));
            }, 30_000);
            pending.set(id, {
                resolve: (v) => { clearTimeout(timer); resolve(v); },
                reject: (e) => { clearTimeout(timer); reject(e); },
            });
            ws.send(JSON.stringify({ id, method, params }));
        });
    return { send, on: (fn) => listeners.push(fn) };
}

function pageApi(page) {
    const { send } = page;
    const responses = [];
    page.on((m) => {
        // leaving the status page editor asks "leave the page?": leave
        if (m.method === "Page.javascriptDialogOpening") send("Page.handleJavaScriptDialog", { accept: true }).catch(() => {});
        if (m.method === "Network.responseReceived") responses.push({ url: m.params.response.url, status: m.params.response.status, requestId: m.params.requestId });
    });
    const evaluate = async (expr) => {
        const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
    };
    const waitFor = async (expr, what, ms = 60_000) => {
        const end = Date.now() + ms;
        while (Date.now() < end) {
            try {
                if (await evaluate(expr)) return;
            } catch {}
            await sleep(200);
        }
        let state = "";
        try {
            state = await evaluate(`location.href + " | " + (document.body.innerText || "").replace(/\\s+/g, " ").slice(0, 400)`);
        } catch (e) {
            state = String(e);
        }
        fail(`waited ${ms / 1000}s for ${what} (page: ${state})`);
    };
    const click = async (x, y) => {
        await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
        await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
        await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
        await sleep(400);
    };
    // a real mouse click in the middle of the element, after checking that it is what is on top there
    const clickEl = async (elExpr, what) => {
        const box = await evaluate(`(() => { const el = (${elExpr}); if (!el) return null;
            el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect();
            const x = r.x + r.width / 2, y = r.y + r.height / 2; const hit = document.elementFromPoint(x, y);
            return { x, y, w: r.width, h: r.height, onTop: !!hit && (hit === el || el.contains(hit)) }; })()`);
        if (!box) fail(`could not find ${what}`);
        if (!box.w || !box.h || !box.onTop) fail(`${what} is not visible or is covered (${JSON.stringify(box)})`);
        await click(box.x, box.y);
    };
    const goto = async (url, readyExpr, what) => {
        if (process.env.KUMA_DEBUG) console.error("goto", url);
        await send("Page.navigate", { url });
        await waitFor(readyExpr, what);
        await sleep(500);
    };
    const body = async (requestId) => {
        const r = await send("Network.getResponseBody", { requestId });
        return r.base64Encoded ? Buffer.from(r.body, "base64").toString("utf8") : r.body;
    };
    const screenshot = async (file) => {
        const r = await send("Page.captureScreenshot", { format: "png" });
        fs.writeFileSync(file, Buffer.from(r.data, "base64"));
    };
    return { send, evaluate, waitFor, click, clickEl, goto, responses, body, screenshot };
}
