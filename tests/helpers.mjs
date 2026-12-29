// Shared by the tests: a throw-away home folder, a way to run the scripts inside it, and synthetic people for the cards.
// Nothing here touches the real home folder. Every child process gets HOME and USERPROFILE of the temporary one.
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { normal } from "../scripts/prices.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const script = (name) => path.join(ROOT, "scripts", name);
export const asset = (name) => path.join(ROOT, "assets", name);

export const hasGit = spawnSync("git", ["--version"], { encoding: "utf8" }).status === 0;

// A temporary home. The folder name has a space and non-ASCII letters on purpose: real people have those.
export function sandbox(homeName = "Zoë Müller") {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ai-recap-test-")));
  const home = path.join(base, homeName);
  const tmp = path.join(base, "tmp");
  for (const d of [home, tmp, path.join(home, "AppData", "Roaming"), path.join(home, "AppData", "Local"), path.join(home, ".config")]) fs.mkdirSync(d, { recursive: true });
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/^(GIT_|GH_|GITHUB_|RECAP_|NODE_OPTIONS$|XDG_|CLAUDE_CONFIG_DIR$|CODEX_HOME$|PI_CODING_AGENT_DIR$|PI_CODING_AGENT_SESSION_DIR$|ANTHROPIC_|SSH_|WSL_|CLAUDE_CODE_REMOTE$|container$)/.test(k)) delete env[k];
  Object.assign(env, {
    HOME: home, USERPROFILE: home, APPDATA: path.join(home, "AppData", "Roaming"), LOCALAPPDATA: path.join(home, "AppData", "Local"), XDG_CONFIG_HOME: path.join(home, ".config"),
    TMPDIR: tmp, TEMP: tmp, TMP: tmp, TZ: "UTC", GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0",
  });
  return {
    base, home, tmp, env,
    at: (...p) => path.join(home, ...p),
    write(rel, text) { const f = path.join(home, ...rel.split("/")); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; },
    jsonl(rel, list) { return this.write(rel, list.map((x) => JSON.stringify(x)).join("\n") + "\n"); },
    cleanup() { fs.rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); },
  };
}

// Runs a script of this repository with the sandbox's environment.
export function node(sb, file, args = [], opt = {}) {
  const r = spawnSync(process.execPath, ["--no-warnings", file.includes(path.sep) ? file : script(file), ...args], { encoding: "utf8", env: sb.env, cwd: opt.cwd ?? sb.base, timeout: opt.timeout ?? 120000, maxBuffer: 1 << 26 });
  if (r.error) throw r.error;
  return r;
}

// build.mjs's naming code on its own: nice(model, provider) and PLATFORM, with the same price list.
export function buildNames() { const b = fs.readFileSync(script("build.mjs"), "utf8"), PRICED = new Set(Object.keys(JSON.parse(fs.readFileSync(asset("prices.json"), "utf8")).models).map(normal)); return new Function("normal", "PRICED", `${b.slice(b.indexOf("const PLATFORM"), b.indexOf("const seen = new Set()"))} return { nice, PLATFORM };`)(normal, PRICED); }

export const gunzipText = (file) => zlib.gunzipSync(fs.readFileSync(file)).toString("utf8");

// Every file below a folder, as one text. For "this word appears nowhere" checks.
export function allText(dir) {
  let out = "";
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out += allText(p);
    else out += (/\.gz$/.test(e.name) ? gunzipText(p) : fs.readFileSync(p, "latin1")) + "\n";
  }
  return out;
}

// ---- git ----
// The runner may have no user name, so every commit gets its author from here.
export function git(sb, repo, args, who = {}) {
  const email = who.email ?? "me@example.test", name = who.name ?? "Test Person", date = who.date ?? "2025-06-01T12:00:00Z";
  const env = { ...sb.env, GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email, GIT_COMMITTER_NAME: name, GIT_COMMITTER_EMAIL: email, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date };
  const r = spawnSync("git", ["-c", "core.autocrlf=false", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=" + os.devNull, "-C", repo, ...args], { encoding: "utf8", env });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${r.stderr}`);
  return r.stdout;
}
export function initRepo(sb, dir, email = "me@example.test") {
  fs.mkdirSync(dir, { recursive: true });
  git(sb, dir, ["init", "-q"]);
  git(sb, dir, ["symbolic-ref", "HEAD", "refs/heads/main"]);
  if (email) git(sb, dir, ["config", "user.email", email]);
}
// files: { "a/b.txt": "text" | Buffer }. Writes them, commits everything.
export function commit(sb, repo, files, who = {}) {
  for (const [rel, body] of Object.entries(files)) { const f = path.join(repo, ...rel.split("/")); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); }
  git(sb, repo, ["add", "-A"], who);
  git(sb, repo, ["commit", "-q", "--no-verify", "-m", who.msg ?? "change"], who);
}
export const lines = (n, tag = "line") => Array.from({ length: n }, (_, i) => `${tag} ${i}`).join("\n") + "\n";

// ---- synthetic people for the cards ----
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const TOPIC_KEYS = ["web", "server", "mobile", "game", "ai", "data", "chain", "infra", "security", "tools", "design", "media", "docs", "study", "money", "office", "life", "other"];
export const HOLIDAYS = { newyear: "01-01", seollal: "02-09", valentine: "02-14", pi: "03-14", fools: "04-01", children: "05-05", chuseok: "09-25", halloween: "10-31", thanks: "11-27", xmas: "12-25", eve: "12-31" };
export const LEANS = ["night", "owl", "morning", "lunch", "weekend", "sprint", "loyal", "taster", "hopper", "tidy", "factory", "octopus", "author", "reader"];
const MODELS = ["Opus 4.5", "Sonnet 4.5", "GPT-5 Codex", "Kimi K2", "Gemini 3 Pro", "GPT-5", "Haiku 4.5", "Qwen 3 Coder", "Grok Code", "Mistral Large"];
const PLATS = ["Claude", "Codex", "Cursor", "Gemini", "Kimi", "Alibaba", "Antigravity", "Other"];
const mmdd = (ms) => new Date(ms).toISOString().slice(5, 10);

// The same shape build.mjs writes into recap.json. `lean` pushes one habit hard so every type of person shows up; `holiday` adds a holiday.
export function makePerson(seed, { lean = null, holiday = null, year = 2025, lang = "en" } = {}) {
  const r = rng(seed), int = (a, b) => a + Math.floor(r() * (b - a + 1)), pickOf = (l) => l[int(0, l.length - 1)];
  const calls = Math.round(10 ** (2.3 + r() * 3.2)), tok = Math.round(calls * 10 ** (4 + r() * 2.2));
  const profile = (peak, from, to, base = 0.15) => Array.from({ length: 24 }, (_, h) => (h >= from && h < to ? peak : base) * (0.4 + r()));
  const norm = (w, total = 100) => { const s = w.reduce((a, b) => a + b, 0); return w.map((x) => +((x / s) * total).toFixed(1)); };
  const hours = { night: [0, 6], owl: [18, 24], morning: [6, 10], lunch: [11, 13] }[lean];
  const hr = norm(hours ? profile(12, ...hours, 0.2) : profile(1, 9, 19, 0.5));
  const weekendLean = lean === "weekend";
  const wd = norm(Array.from({ length: 7 }, (_, i) => ((i === 0 || i === 6) === weekendLean ? 4 : 1) * (0.5 + r())));
  const we = +((wd[0] + wd[6]) / 100).toFixed(3);
  // the year as a map of activity levels from 1 January to the last active day
  const n = int(40, 365), p = lean === "sprint" ? 0.1 : 0.2 + r() * 0.7;
  let map = ""; for (let i = 0; i < n; i++) map += r() < p || i === n - 1 ? int(1, 4) : 0;
  if (lean === "sprint") map = "1" + map.slice(1, -1).replace(/./g, (c, i) => (i % 9 === 0 ? "2" : "0")) + "1";
  const act = [...map].filter((c) => c !== "0").length;
  let streak = 0, run = 0; for (const c of map) { run = c === "0" ? 0 : run + 1; streak = Math.max(streak, run); }
  const nModels = lean === "loyal" ? 1 : int(1, 5), names = [...MODELS].sort(() => r() - 0.5).slice(0, nModels);
  const share = names.map((_, i) => (lean === "loyal" && i === 0 ? 1 : 1 / (i + 1)) * (0.5 + r())), ssum = share.reduce((a, b) => a + b, 0);
  const nm0 = lean === "taster" ? 60 : lean === "loyal" ? 1 : int(1, 8);
  const months = lean === "hopper" ? [1, 2, 3, 4, 5, 6, 7, 8] : [...Array(12).keys()].map((i) => i + 1).filter(() => r() < 0.7).concat(r() < 0.5 ? [6] : []);
  const mon = [...new Set(months.length ? months : [3])].sort((a, b) => a - b).map((m, i) => [m, lean === "hopper" ? MODELS[i % MODELS.length] : pickOf(names), Math.round(tok / 12 * (0.2 + r()))]);
  const git = lean === "tidy" ? [3, 40, 20000, 15000] : lean === "factory" ? [3, 40, 200000, 5000] : lean === "octopus" ? [80, 120, 6000, 1000] : r() < 0.5 ? null : [int(1, 30), int(1, 4000), int(10, 900000), int(0, 400000)];
  const usd = r() < 0.5 ? null : Math.round(10 ** (r() * 6.2));
  const day = holiday ? [holiday, HOLIDAYS[holiday], 0] : null;
  const peakDate = day ? day[1] : mmdd(Date.UTC(year, int(0, 11), int(1, 28))), peakTok = Math.round(tok / Math.max(10, act) * (2 + r() * 8));
  if (day) day[2] = peakTok;
  const t0 = Date.UTC(year, +peakDate.slice(0, 2) - 1, +peakDate.slice(3));
  const win = Array.from({ length: 11 }, (_, i) => { const k = mmdd(t0 + (i - 6) * 864e5); return [k, Math.round((k === peakDate ? peakTok : peakTok * r() * 0.6) / 1e4), k === peakDate ? 1 : 0]; });
  const pl = [...PLATS].sort(() => r() - 0.5).slice(0, int(1, 4)).sort((a, b) => (a === "Other") - (b === "Other"));
  const pshare = pl.map(() => 0.2 + r()), psum = pshare.reduce((a, b) => a + b, 0), plat = pl.map((k, i) => [k, Math.round((pshare[i] / psum) * tok), k === "Kiro" ? "est" : "log"]);
  // As build.mjs writes it: the models share the logged tokens (Kiro's estimate is no model), and nm is never below the list.
  const logged = plat.reduce((a, [, v, b]) => a + (b === "log" ? v : 0), 0), mod = logged ? names.map((m, i) => [m, Math.round((share[i] / ssum) * logged)]).sort((a, b) => b[1] - a[1]) : [], nm = Math.max(nm0, mod.length);
  const wrote = lean === "author" ? 0.3 : 10 ** (-3 - r() * 1.6);
  const d = {
    v: 1, lang, y: year, who: r() < 0.3 ? pickOf(["Sam", "A&B <Test>", "민준", "Zoë \"Z\""]) : "",
    tok, out: Math.round(tok * wrote), hit: lean === "reader" ? 0.99 : +(0.4 + r() * 0.5).toFixed(3), calls,
    plat, miss: r() < 0.2 ? ["Cursor"] : [],
    mod: mod.slice(0, 5), nm, win, peak: [peakDate, peakTok], day, wd, hr, we, streak, act, map,
    full: r() < 0.6 ? [mmdd(Date.UTC(year, int(0, 11), int(1, 28))), int(300, 1440)] : null, mon: mod.length ? mon : mon.map(([m, , v]) => [m, "Other", v]), git, usd, cov: usd ? +(0.6 + r() * 0.4).toFixed(2) : +(r() * 0.6).toFixed(2),
  };
  if (r() < 0.4) d.hab = { n: int(60, 9000), say: [["yes", int(10, 900)], ["continue", int(3, 200)], ["ok", int(2, 100)], ["go", 5], ["next", 4]].sort((a, b) => b[1] - a[1]), yes: int(0, 500) };
  if (r() < 0.4) d.topic = { all: r() < 0.5, t: TOPIC_KEYS.map((k) => [k, +(r() * 30).toFixed(1)]).sort((a, b) => b[1] - a[1]) };
  return d;
}

// Loads assets/cards.js the way render.mjs does (as a function body with a stand-in for the browser), but exports more of it.
export function loadCards(lang, site = "", home = "") {
  const src = fs.readFileSync(asset("cards.js"), "utf8") + "\nreturn { CARDS, STR, NOUN, DAYS, typeOf, short, big, receipt, preview, versus, dayOf, PIC, PALS, con, mid, pop, moneyOf, cashRound, bestRun, lookOf }";
  const canvas = { getContext: () => ({ font: "", measureText(t) { return { width: String(t).length * parseFloat(this.font) * 0.55 }; } }) };
  return new Function("document", "SITE", "LANG", "HOME", src)({ createElement: () => canvas }, site, lang, home);
}

// ---- publish.mjs against a fake GitHub on this computer ----
// A fake GitHub on this computer. It logs every request; `pages` is the answer to turning Pages on.
export async function fakeGitHub(t, { pages = 201, taken = 0, create = null, drop = "", mine = [] } = {}) {
  const log = [], repos = {}, json = (res, code, body) => { res.statusCode = code; res.setHeader("content-type", "application/json"); res.end(JSON.stringify(body)); };
  for (let k = 1; k <= taken; k++) repos[k === 1 ? "my-ai-recap" : `my-ai-recap-${k}`] = { files: ["index.js"], description: "someone else's" };
  for (const n of mine) repos[n] = { files: [".ai-recap", "index.html"], description: "My year with AI, on a receipt", pages: true };
  const gh = createServer((q, res) => {
    let body = ""; q.on("data", (b) => (body += b)); q.on("end", () => {
      const u = q.url.split("?")[0], m = u.match(/^\/repos\/someone\/([^/]+)(\/.*)?$/), key = `${q.method} ${u}`; log.push(key);
      if (drop && key.endsWith(drop)) return q.socket.destroy();
      if (key === "GET /user") return json(res, 200, { login: "someone" });
      if (key === "POST /user/repos") { if (create) return json(res, 403, { message: create }); const b = JSON.parse(body); repos[b.name] = { files: ["README.md"], description: b.description }; return json(res, 201, { name: b.name, default_branch: "main" }); }
      if (!m || !repos[m[1]]) return json(res, 404, { message: "Not Found" });
      const rest = m[2] ?? "", r = repos[m[1]];
      if (q.method === "GET" && rest === "") return json(res, 200, { name: m[1], description: r.description, default_branch: "main" });
      if (rest === "/contents/") return json(res, 200, r.files.map((name) => ({ name })));
      if (rest === "/git/ref/heads/main") return json(res, 200, { object: { sha: "p1" } });
      if (rest === "/pages") return q.method === "GET" ? json(res, r.pages ? 200 : 404, {}) : q.method === "POST" ? (pages < 300 && (r.pages = true), json(res, pages, pages < 300 ? {} : { message: "Your current plan does not support GitHub Pages for this repository." })) : json(res, r.pages ? 204 : 404, {});
      if (rest === "/git/blobs") return json(res, 201, { sha: `b${log.length}` });
      if (rest === "/git/commits/p1") return json(res, 200, { tree: { sha: "t0" } });
      return json(res, 201, { sha: "x1" });
    });
  });
  await new Promise((ok) => gh.listen(0, "127.0.0.1", ok)); t.after(() => gh.close());
  return { log, repos, url: `http://127.0.0.1:${gh.address().port}` };
}
export const publish = (sb, env, args) => new Promise((ok) => { const c = spawn(process.execPath, ["--no-warnings", path.join(ROOT, "scripts/publish.mjs"), ...args], { env, cwd: sb.base }); let out = "", err = ""; c.stdout.on("data", (b) => (out += b)); c.stderr.on("data", (b) => (err += b)); c.on("close", (code) => ok({ code, out, err })); });
export const published = (sb, gh, extra = {}) => { const dir = sb.at("ai-recap-2025"); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, "recap.json"), JSON.stringify(makePerson(3))); return { dir, env: { ...sb.env, RECAP_TOKEN: "test-token", RECAP_API: gh.url, RECAP_GH: path.join(sb.base, "no-gh"), RECAP_BROWSER: path.join(sb.base, "no-browser"), ...extra } }; };
