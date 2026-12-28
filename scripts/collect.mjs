#!/usr/bin/env node
// Reads local AI agent logs and writes token counts only: no prompts, paths, repo or account names. Nothing leaves this computer.
//   node collect.mjs detect [--year 2026]
//   node collect.mjs run --out records.tsv.gz [--year 2026] [--logs <extra pi-style session folder>]... [--cursor-csv <file>]...
import fs from "node:fs"; import path from "node:path"; import os from "node:os"; import zlib from "node:zlib"; import crypto from "node:crypto"; import { pathToFileURL } from "node:url"; import { eachLine, sources, walk } from "./logs.mjs";

const [cmd = "detect", ...argv] = process.argv.slice(2);
const opt = (name) => argv.flatMap((a, i) => (a === `--${name}` ? [argv[i + 1]] : []));
const year = Number(opt("year")[0] ?? new Date().getFullYear());
const home = os.homedir(); const at = (...p) => path.join(home, ...p);
const hash = (s) => crypto.createHash("sha1").update(s).digest("base64url").slice(0, 14);
const iso = (t) => (typeof t === "number" ? new Date(t).toISOString() : String(t ?? ""));

const SOURCES = sources(opt("logs"));
function* proto(b) { let i = 0; const vi = () => { let r = 0n, s = 0n, x; do { x = b[i++]; r |= BigInt(x & 127) << s; s += 7n; } while (x > 127); return Number(r); }; while (i < b.length) { const k = vi(), w = k & 7; let v; if (w === 0) v = vi(); else if (w === 2) { const n = vi(); v = b.subarray(i, i + n); i += n; } else if (w === 1) { v = null; i += 8; } else if (w === 5) { v = null; i += 4; } else return; yield [k >> 3, v]; } }

if (cmd === "detect") {
  const found = {};
  for (const [id, s] of Object.entries(SOURCES)) { let files = 0, first = Infinity; for (const d of s.dirs) for (const f of walk(d, s.match)) { files++; first = Math.min(first, fs.statSync(f).mtimeMs); } if (files) found[id] = { label: s.label, files, oldestFile: new Date(first).toISOString().slice(0, 10) }; }
  const has = (...p) => p.some((x) => fs.existsSync(x)); const app = process.platform === "darwin" ? at("Library/Application Support") : process.env.APPDATA ?? at(".config");
  console.log(JSON.stringify({ year, found, cursor: has(path.join(app, "Cursor"), path.join(app, "Grok Bot"), at(".cursor")) }, null, 2));
  process.exit();
}

const out = opt("out")[0] ?? "records.tsv.gz"; const gz = zlib.createGzip(); const done = new Promise((r) => gz.pipe(fs.createWriteStream(out)).on("finish", r));
const seen = new Map(); const rates = {}; const stats = {}; let skippedZst = 0;
// source, key, time, provider, model, input, output, cache read, cache write
function add(src, key, time, provider, model, i, o, cr, cw) { if (!String(time).startsWith(String(year)) && !String(time).startsWith(`${year - 1}-12-31`)) return; const v = [i, o, cr, cw].map((x) => Math.max(0, Math.round(Number(x) || 0))); const k = hash(key); const prev = seen.get(k); if (prev) { if (src === "claude-code") prev.v = prev.v.map((x, n) => Math.max(x, v[n])); return; } seen.set(k, { src, time: String(time).slice(0, 19), provider, model, v }); }

for (const d of SOURCES.pi.dirs) for (const f of walk(d, SOURCES.pi.match)) await eachLine(f, ['"usage"'], (e) => {
  const m = e.message ?? e, u = m?.usage; if (!u || u.input === undefined || (m.role && m.role !== "assistant") || !m.provider) return; const t = iso(m.timestamp ?? e.timestamp);
  add("pi", "p" + (m.responseId ? "r" + m.responseId : `${t}|${m.model}|${u.input}|${u.output}|${u.cacheRead}`), t, m.provider, m.model, u.input, u.output, u.cacheRead, u.cacheWrite);
  const c = u.cost; if (c?.total > 0) { const r = (rates[m.model] ??= [0, 0, 0, 0, 0, 0, 0, 0]); [["input", u.input], ["output", u.output], ["cacheRead", u.cacheRead], ["cacheWrite", u.cacheWrite]].forEach(([k, n], x) => { if (n > 0 && c[k] > 0) { r[x] += c[k]; r[x + 4] += n; } }); }
});
for (const d of SOURCES.claude.dirs) for (const f of walk(d, SOURCES.claude.match)) await eachLine(f, ['"usage"'], (e) => { const m = e.message, u = m?.usage; if (e.type === "assistant" && u && m.model !== "<synthetic>") add("claude-code", "C" + (m.id ?? e.uuid), iso(e.timestamp), "anthropic", m.model, u.input_tokens, u.output_tokens, u.cache_read_input_tokens, u.cache_creation_input_tokens); });
for (const d of SOURCES.codex.dirs) for (const f of walk(d, SOURCES.codex.match)) { let model = "codex"; const ok = await eachLine(f, ['"token_count"', '"turn_context"'], (e) => { const p = e.payload ?? {}; if (e.type === "turn_context") { model = p.model ?? model; return; } const n = p.info; if (!n?.last_token_usage) return; const u = n.last_token_usage; add("codex-cli", "X" + JSON.stringify([n.total_token_usage, u]), iso(e.timestamp), "openai-codex", model, u.input_tokens - (u.cached_input_tokens || 0), u.output_tokens, u.cached_input_tokens, 0); }); if (!ok) skippedZst++; }
let sqlite; try { sqlite = await import("node:sqlite"); } catch {}
if (sqlite) for (const d of SOURCES.antigravity.dirs) for (const f of walk(d, SOURCES.antigravity.match)) for (const q of ["?mode=ro", "?immutable=1"]) { try { const db = new sqlite.DatabaseSync(pathToFileURL(f).href + q, { readOnly: true }); const t = fs.statSync(f).mtime.toISOString(); for (const { data } of db.prepare("select data from gen_metadata").all()) { const g = [...proto(data)].find(([k]) => k === 1)?.[1]; if (!g) continue; const q2 = [...proto(g)]; const us = q2.find(([k]) => k === 4)?.[1]; if (!us) continue; const u = Object.fromEntries(proto(us)); add("antigravity", "A" + Buffer.from(u[7] ?? "").toString() + (u[7] ? "" : `${f}${seen.size}`), t, "antigravity", Buffer.from(q2.find(([k]) => k === 19)?.[1] ?? "gemini").toString(), u[2], u[3], u[5], u[4]); } db.close(); break; } catch {} }
// Kiro keeps no token counts. Each model call records what share of the context window it used; Opus 5.5 there has a 1M window.
for (const d of SOURCES.kiro.dirs) for (const f of walk(d, SOURCES.kiro.match)) await eachLine(f, ['"contextUsage"'], (e) => { const p = e.payload; if (p?.key === "contextUsage") add("kiro", "K" + e.id, iso(e.timestamp), "kiro", "kiro", 0, 0, (p.value?.usagePercentage ?? 0) * 1e4, 0); });
for (const f of opt("cursor-csv")) { const rows = fs.readFileSync(f, "utf8").replace(/^\uFEFF/, "").trim().split(/\r?\n/).map((l) => [...l.matchAll(/("([^"]*)"|[^,]*)(,|$)/g)].map((m) => m[2] ?? m[1])); const h = rows.shift(); const c = (n) => h.indexOf(n); for (const r of rows) { const n = (x) => Number((r[c(x)] ?? "").replace(/[^\d.]/g, "")) || 0; const m = r[c("Model")]; add("cursor-csv", "U" + r[c("Date")] + m + r[c("Total Tokens")], r[c("Date")], m.startsWith("grok-bot") ? "grok-bot" : "cursor", m, n("Input (w/o Cache Write)"), n("Output Tokens"), n("Cache Read"), n("Input (w/ Cache Write)")); } }
// Claude Code deletes old logs but keeps per-model totals. Used only for the time before the oldest log that is left.
try { const c = JSON.parse(fs.readFileSync(at(".claude/stats-cache.json"), "utf8")); const oldest = [...seen.values()].filter((r) => r.src === "claude-code").reduce((a, r) => (r.time < a ? r.time : a), "9999"); if (String(c.firstSessionDate).startsWith(String(year)) && c.lastComputedDate < oldest) for (const [m, u] of Object.entries(c.modelUsage ?? {})) gz.write(["#summary", "claude-code", "anthropic", m, u.inputTokens, u.outputTokens, u.cacheReadInputTokens, u.cacheCreationInputTokens].join("\t") + "\n"); } catch {}
for (const [m, r] of Object.entries(rates)) gz.write(["#rate", m, ...[0, 1, 2, 3].map((x) => (r[x + 4] ? r[x] / r[x + 4] : 0))].join("\t") + "\n");
for (const [k, r] of seen) { (stats[r.src] ??= { calls: 0, tokens: 0 }).calls++; stats[r.src].tokens += r.v.reduce((a, b) => a + b); gz.write([r.src, k, r.time, r.provider, r.model, ...r.v].join("\t") + "\n"); }
gz.end(); await done; console.log(JSON.stringify({ out, stats, unreadableFiles: skippedZst }, null, 2));
