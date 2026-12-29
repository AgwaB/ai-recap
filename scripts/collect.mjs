#!/usr/bin/env node
// Reads local AI agent logs and writes token counts only: no prompts, paths, repo or account names. Nothing leaves this computer.
//   node collect.mjs detect [--year 2026]
//   node collect.mjs run --out records.tsv.gz [--year 2026] [--logs <extra pi-style session folder>]... [--cursor-csv <file>]...
import fs from "node:fs"; import path from "node:path"; import os from "node:os"; import zlib from "node:zlib"; import crypto from "node:crypto"; import { pathToFileURL } from "node:url"; import { claudeHome, eachLine, files, sources } from "./logs.mjs"; import { AGENTS as FILE_AGENTS, when } from "./agents-files.mjs"; import { AGENTS as DB_AGENTS } from "./agents-db.mjs";

const [cmd = "detect", ...argv] = process.argv.slice(2);
const opt = (name) => argv.flatMap((a, i) => (a === `--${name}` ? [argv[i + 1]] : []));
const year = Number(opt("year")[0] ?? new Date().getFullYear());
const home = os.homedir(); const at = (...p) => path.join(home, ...p);
const hash = (s) => crypto.createHash("sha1").update(s).digest("base64url").slice(0, 14);
// UTC, from a time with an offset, without a zone (local time), in seconds or in milliseconds; "" when it is no time.
const iso = (t) => when(t) ?? "";

const SOURCES = sources(opt("logs"));
// The other agents: one adapter each. A failing adapter is skipped; the rest still count.
const AGENTS = [...FILE_AGENTS, ...DB_AGENTS], ctx = { home, env: process.env, platform: process.platform };
// Rows that hold several calls (session or running totals, whole turns) never get a long-prompt price. Unsure means several.
const many = (id, key) => ["droid", "hermes", "kimi", "grok", "codebuff"].includes(id) || (id === "goose" && !/^goose:[^:]+:[^:]+$/.test(key)) || (id === "copilot" && key.includes(":shutdown:"));
function* proto(b) { let i = 0; const vi = () => { let r = 0n, s = 0n, x; do { x = b[i++]; r |= BigInt(x & 127) << s; s += 7n; } while (x > 127); return Number(r); }; while (i < b.length) { const k = vi(), w = k & 7; let v; if (w === 0) v = vi(); else if (w === 2) { const n = vi(); v = b.subarray(i, i + n); i += n; } else if (w === 1) { v = null; i += 8; } else if (w === 5) { v = null; i += 4; } else return; yield [k >> 3, v]; } }

if (cmd === "detect") {
  // A file that cannot be looked at, or that went away during the run (archived, cleaned up), is skipped.
  const found = {}, fileYears = {}, cannotRead = {}, year1 = (ms) => { const y = new Date(ms).getFullYear(); if (y > 1970) fileYears[y] = (fileYears[y] ?? 0) + 1; };
  let sqliteOk = true; try { await import("node:sqlite"); } catch { sqliteOk = false; } const unread = (f) => { const k = /\.zst$/.test(f) && !zlib.createZstdDecompress ? "zstd" : /\.(db|sqlite)$/.test(f) && !sqliteOk ? "sqlite" : null; if (k) cannotRead[k] = (cannotRead[k] ?? 0) + 1; };
  for (const [id, s] of Object.entries(SOURCES)) { let n = 0, first = Infinity; for (const f of files(s)) { let t; try { t = fs.statSync(f).mtimeMs; } catch { continue; } n++; first = Math.min(first, t); year1(t); unread(f); } if (n) found[id] = { label: s.label, files: n, oldestFile: new Date(first).toISOString().slice(0, 10) }; }
  for (const a of AGENTS) { let list = []; try { list = a.files(ctx); } catch {} const t = list.map((f) => { unread(f); try { return fs.statSync(f).mtimeMs; } catch { return Infinity; } }); t.filter((x) => x < Infinity).forEach(year1); if (list.length) found[a.id] = { label: a.label, files: list.length, oldestFile: Math.min(...t) < Infinity ? new Date(Math.min(...t)).toISOString().slice(0, 10) : null }; }
  const has = (...p) => p.some((x) => fs.existsSync(x)); const app = process.platform === "darwin" ? at("Library/Application Support") : process.env.APPDATA ?? at(".config"), local = process.env.LOCALAPPDATA ?? at("AppData/Local"), share = at(".local/share");
  // Agents that keep logs ai-recap does not read: named, never counted, so the person knows why they are missing.
  const OTHER = { Aider: [at(".aider"), at(".aider.chat.history.md"), at(".aider.conf.yml")], Continue: [at(".continue")], Zed: [path.join(app, "Zed"), path.join(local, "Zed"), path.join(share, "zed")], Windsurf: [at(".codeium/windsurf"), path.join(app, "Windsurf")], Junie: [at(".junie")], Augment: [at(".augment"), path.join(app, "Code/User/globalStorage/augment.vscode-augment")], Trae: [at(".trae"), path.join(app, "Trae")], Warp: [at(".warp"), path.join(app, "dev.warp.Warp-Stable"), path.join(local, "warp"), path.join(share, "warp-terminal")] };
  console.log(JSON.stringify({ year, found, cursor: has(path.join(app, "Cursor"), path.join(app, "Grok Bot"), at(".cursor")), notRead: Object.keys(OTHER).filter((n) => has(...OTHER[n])), cannotRead, fileYears }, null, 2));
  process.exit();
}

// Written under a temporary name and renamed when complete, so a stopped run never leaves half a file under the real name.
const out = opt("out")[0] ?? "records.tsv.gz", part = `${out}.part`; let complete = false; process.on("exit", () => { if (!complete) fs.rmSync(part, { force: true }); });
const gz = zlib.createGzip(); const done = new Promise((r) => gz.pipe(fs.createWriteStream(part)).on("close", r));
const seen = new Map(); const rates = {}; const stats = {}; const years = {}, tooLarge = new Set(); let skippedZst = 0;
// source, key, time, provider, model, input, output, cache read, cache write[, "many" for a row that holds several calls]
// Times are UTC, so a day either side of the year is kept; build.mjs keeps what falls in the local year.
// A count that is no number, below 0 or infinite is 0. One call above a billion tokens is a broken line, not a call: it is left out and counted.
function add(src, key, time, provider, model, i, o, cr, cw, several = false) {
  const y = String(time).slice(0, 4); if (/^\d{4}$/.test(y)) years[y] = (years[y] ?? 0) + 1;
  if (!String(time).startsWith(String(year)) && !String(time).startsWith(`${year - 1}-12-31`) && !String(time).startsWith(`${year + 1}-01-01`)) return;
  const v = [i, o, cr, cw].map((x) => { const n = Number(x); return Number.isFinite(n) && n > 0 ? Math.round(n) : 0; }); const k = hash(key); const prev = seen.get(k);
  if (!several && v.reduce((a, b) => a + b) > 1e9) { tooLarge.add(k); return; }
  if (prev) { if (src === "claude-code") prev.v = prev.v.map((x, n) => Math.max(x, v[n])); return; } seen.set(k, { src, time: String(time).slice(0, 19), provider: String(provider).replace(/[\t\r\n]/g, " "), model: String(model).replace(/[\t\r\n]/g, " "), v, several });
}

for (const f of files(SOURCES.pi)) await eachLine(f, ['"usage"'], (e) => {
  const m = e.message ?? e, u = m?.usage; if (!u || u.input === undefined || (m.role && m.role !== "assistant") || !m.provider) return; const t = iso(m.timestamp ?? e.timestamp);
  add("pi", "p" + (m.responseId ? "r" + m.responseId : `${t}|${m.model}|${u.input}|${u.output}|${u.cacheRead}`), t, m.provider, m.model, u.input, u.output, u.cacheRead, u.cacheWrite);
  const c = u.cost; if (c?.total > 0) { const r = (rates[m.model] ??= [0, 0, 0, 0, 0, 0, 0, 0]); [["input", u.input], ["output", u.output], ["cacheRead", u.cacheRead], ["cacheWrite", u.cacheWrite]].forEach(([k, n], x) => { if (n > 0 && c[k] > 0) { r[x] += c[k]; r[x + 4] += n; } }); }
});
// Claude Code can be pointed at another maker's API (ANTHROPIC_BASE_URL); then the model name tells whose it is.
const MAKERS = [[/^(glm|chatglm|zai)/, "zai"], [/^deepseek/, "deepseek"], [/^(kimi|moonshot)/, "moonshot"], [/^(qwen|qwq)/, "alibaba"], [/^minimax/, "minimax"], [/^(mistral|codestral|devstral|magistral|ministral)/, "mistral"], [/^(gpt-|o\d|codex)/, "openai"], [/^gemini/, "google"], [/^grok/, "xai"]];
const maker = (m) => { const s = String(m ?? "").toLowerCase().replace(/^.*\//, ""); return MAKERS.find(([r]) => r.test(s))?.[1] ?? "anthropic"; };
// Older and third-party transcripts lack message.id; requestId still names the one answer that two entries share.
for (const f of files(SOURCES.claude)) await eachLine(f, ['"usage"'], (e) => { const m = e.message, u = m?.usage; if (e.type === "assistant" && u && m.model !== "<synthetic>") add("claude-code", "C" + (m.id ?? e.requestId ?? e.uuid), iso(e.timestamp), maker(m.model), m.model, u.input_tokens, u.output_tokens, u.cache_read_input_tokens, u.cache_creation_input_tokens); });
// Codex: a call is its running total with its own numbers; older logs hold only the running total, so a call is the step from the one before.
// Two sessions can start with the same first call, so a first call also carries its time; but when its file shares later calls with another
// file it is a fork, whose copied times can differ, and the first call merges as before.
const cx = [];
for (const f of files(SOURCES.codex)) {
  let model = "codex", prov = "openai-codex", fixed = false, before = null, last = ""; const rows = [];
  const ok = await eachLine(f, ['"token_count"', '"turn_context"', '"session_meta"'], (e) => {
    const p = e.payload ?? {}; if (e.type === "session_meta" && typeof p.model_provider === "string" && p.model_provider.trim() && p.model_provider.trim().toLowerCase() !== "openai") prov = p.model_provider.trim().toLowerCase(); // Codex pointed at another endpoint (Azure, Ollama, a company proxy)
    if (e.type === "turn_context" || e.type === "session_meta") { if (typeof p.model === "string" && p.model && (e.type === "turn_context" || !fixed)) { model = p.model; fixed ||= e.type === "turn_context"; } return; }
    const t = p.info?.total_token_usage; let u = p.info?.last_token_usage;
    if (!u && t) { u = Object.fromEntries(["input_tokens", "cached_input_tokens", "output_tokens"].map((k) => [k, Math.max(0, (t[k] || 0) - (before?.[k] || 0))])); if (!u.input_tokens && !u.output_tokens) return; }
    if (t) before = t; if (!u) return; const k = JSON.stringify([t, u]); if (k === last) return; last = k;
    rows.push({ k, time: iso(e.timestamp), model, prov, u, first: !!t && t.input_tokens === u.input_tokens && t.output_tokens === u.output_tokens });
  });
  if (!ok) skippedZst++; cx.push(rows);
}
const later = new Map(); cx.forEach((rows, i) => rows.forEach((r) => { if (!r.first) (later.get(r.k) ?? later.set(r.k, new Set()).get(r.k)).add(i); }));
for (const rows of cx) { const fork = rows.some((r) => !r.first && later.get(r.k).size > 1); for (const { k, time, model, prov, u, first } of rows) add("codex-cli", "X" + k + (first && !fork ? time : ""), time, prov, model, u.input_tokens - (u.cached_input_tokens || 0), u.output_tokens, u.cached_input_tokens, 0); }
let sqlite; try { sqlite = await import("node:sqlite"); } catch {}
// Antigravity: the time of a call is in the call (older versions), else in its step (by response id), else when the conversation began, else the file time.
const field = (b, n) => (b instanceof Uint8Array ? [...proto(b)].find(([k]) => k === n)?.[1] : undefined), stamp = (b) => { const s = field(b, 1); return typeof s === "number" && s > 0 ? s * 1000 + Math.floor((Number(field(b, 2)) || 0) / 1e6) : null; };
if (sqlite) for (const f of files(SOURCES.antigravity)) for (const q of ["?mode=ro", "?immutable=1"]) {
  try {
    const db = new sqlite.DatabaseSync(pathToFileURL(f).href + q, { readOnly: true }), steps = new Map(); let began = null;
    try { for (const { metadata } of db.prepare("select metadata from steps where step_type = 15 and metadata is not null").all()) { const id = field(field(metadata, 9), 11), t = stamp(field(metadata, 1)); if (id && t) steps.set(Buffer.from(id).toString(), t); } } catch {}
    try { began = stamp(field(db.prepare("select data from trajectory_metadata_blob limit 1").get()?.data, 2)); } catch {}
    const fileTime = began ?? fs.statSync(f).mtimeMs;
    for (const { data } of db.prepare("select data from gen_metadata").all()) { const g = field(data, 1); if (!g) continue; const us = field(g, 4); if (!us) continue; const u = Object.fromEntries(proto(us)); const t = stamp(field(field(g, 9), 4)) ?? (u[11] ? steps.get(Buffer.from(u[11]).toString()) : null) ?? fileTime; add("antigravity", "A" + Buffer.from(u[7] ?? "").toString() + (u[7] ? "" : `${f}${seen.size}`), iso(t), "antigravity", Buffer.from(field(g, 19) ?? "gemini").toString(), u[2], u[3], u[5], u[4]); }
    db.close(); break;
  } catch {}
}
// Kiro keeps no token counts. Each model call records what share of the context window it used; Opus 5.5 there has a 1M window.
for (const f of files(SOURCES.kiro)) await eachLine(f, ['"contextUsage"'], (e) => { const p = e.payload; if (p?.key === "contextUsage") add("kiro", "K" + e.id, iso(e.timestamp), "kiro", "kiro", 0, 0, (p.value?.usagePercentage ?? 0) * 1e4, 0); });
// Cursor's CSV, also as Excel saves it with ";" (decimal commas) or tabs. A date without a time counts at noon, so it stays on its day.
// Equal rows in one file are separate calls; the same row in two overlapping exports is one.
for (const f of opt("cursor-csv")) {
  const text = fs.readFileSync(f, "utf8").replace(/^\uFEFF/, "").trim(), sep = [",", ";", "\t"].sort((a, b) => text.split("\n")[0].split(b).length - text.split("\n")[0].split(a).length)[0], cell = new RegExp(`("([^"]*)"|[^${sep}]*)(${sep}|$)`, "g");
  const rows = text.split(/\r?\n/).map((l) => [...l.matchAll(cell)].map((m) => m[2] ?? m[1])); const h = rows.shift(); const c = (n) => h.indexOf(n), again = {};
  for (const r of rows) { const n = (x) => Number((sep === "," ? r[c(x)] ?? "" : (r[c(x)] ?? "").replace(/\./g, "").replace(",", ".")).replace(/[^\d.]/g, "")) || 0; const m = r[c("Model")]; if (!m) continue; const d = String(r[c("Date")] ?? "").trim(), k = d + m + r[c("Total Tokens")]; again[k] = (again[k] ?? 0) + 1; add("cursor-csv", "U" + k + (again[k] > 1 ? `#${again[k]}` : ""), iso(/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T12:00:00` : d), m.startsWith("grok-bot") ? "grok-bot" : "cursor", m, n("Input (w/o Cache Write)"), n("Output Tokens"), n("Cache Read"), n("Input (w/ Cache Write)")); }
}
// "?" would be dropped by build.mjs as a made-up provider, so an unknown provider is named after the agent.
// Calls an agent ran through an installed command-line tool are in that tool's own logs: Claude Code's transcripts (read above),
// and for Goose also Codex CLI and Gemini CLI. Cline's own openai-codex sign-in is a direct call and stays.
const copy = (id, p) => (["cline", "roo", "kilo", "goose"].includes(id) && p === "claude-code") || (id === "goose" && ["codex", "gemini-cli"].includes(p));
for (const a of AGENTS) { try { for await (const r of a.read(ctx)) if (!copy(a.id, r.provider)) add(a.id, "N" + r.key, r.time, r.provider && r.provider !== "?" ? r.provider : a.id, r.model, r.input, r.output, r.cacheRead, r.cacheWrite, many(a.id, r.key)); } catch {} }
// Claude Code deletes old logs but keeps ~/.claude/stats-cache.json: input + output per model per day, and all-time totals with cache.
// A day is used only when no log is left for it, so nothing counts twice; a day whose logs were partly deleted is undercounted.
function claudeDays(c) {
  const daily = (Array.isArray(c.dailyModelTokens) ? c.dailyModelTokens : []).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d?.date) && d.tokensByModel && typeof d.tokensByModel === "object").sort((a, b) => (a.date < b.date ? -1 : 1));
  const num = (x) => Math.max(0, Number(x) || 0), local = (t) => { const d = new Date(t + "Z"); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const logged = new Set([...seen.values()].filter((r) => r.src === "claude-code").map((r) => local(r.time))), all = {}, so = {}, rows = [];
  for (const d of daily) for (const [m, n] of Object.entries(d.tokensByModel)) all[m] = (all[m] ?? 0) + num(n);
  // Cache tokens are spread like the day's input + output. Rounding the running sum keeps the days adding up to the totals; dividing by the larger of the two sums never counts more than the totals.
  for (const d of daily) for (const [m, x] of Object.entries(d.tokensByModel)) {
    const u = c.modelUsage?.[m] ?? {}, t = [u.inputTokens, u.outputTokens, u.cacheReadInputTokens, u.cacheCreationInputTokens].map(num), io = Math.max(t[0] + t[1], all[m]), a = so[m] ?? 0, b = (so[m] = a + num(x));
    const v = t[0] + t[1] > 0 ? t.map((n) => Math.round((n * b) / io) - Math.round((n * a) / io)) : [num(x), 0, 0, 0];
    if (d.date.startsWith(`${year}-`) && !logged.has(d.date) && v.some((n) => n > 0)) rows.push(["#day", "claude-code", "anthropic", d.date, m, ...v].join("\t") + "\n");
  }
  return daily.length ? rows : null;
}
try { const c = JSON.parse(fs.readFileSync(path.join(claudeHome(), "stats-cache.json"), "utf8")), days = claudeDays(c); if (days) days.forEach((r) => gz.write(r)); else { const oldest = [...seen.values()].filter((r) => r.src === "claude-code").reduce((a, r) => (r.time < a ? r.time : a), "9999"); if (String(c.firstSessionDate).startsWith(String(year)) && c.lastComputedDate < oldest) for (const [m, u] of Object.entries(c.modelUsage ?? {})) gz.write(["#summary", "claude-code", "anthropic", m, u.inputTokens, u.outputTokens, u.cacheReadInputTokens, u.cacheCreationInputTokens].join("\t") + "\n"); } } catch {}
for (const [m, r] of Object.entries(rates)) gz.write(["#rate", m, ...[0, 1, 2, 3].map((x) => (r[x + 4] ? r[x] / r[x + 4] : 0))].join("\t") + "\n");
for (const [k, r] of seen) { (stats[r.src] ??= { calls: 0, tokens: 0 }).calls++; stats[r.src].tokens += r.v.reduce((a, b) => a + b); gz.write([r.src, k, r.time, r.provider, r.model, ...r.v, ...(r.several ? ["many"] : [])].join("\t") + "\n"); }
gz.end(); await done; fs.renameSync(part, out); complete = true;
console.log(JSON.stringify({ out, stats, unreadableFiles: skippedZst, tooLarge: tooLarge.size, years: Object.fromEntries(Object.entries(years).sort()) }, null, 2));
