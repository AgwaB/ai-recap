// Token counts from agents that keep plain JSON or JSONL logs. Only numbers, model names and times leave this module.
// Format knowledge comes from ccusage (ryoppippi, MIT, https://github.com/ccusage/ccusage) and tokscale (Junho Yeo, MIT,
// https://github.com/junhoyeo/tokscale). The code below is written from those formats, not translated from their Rust.
//
// Each adapter: { id, label, files({ home, env, platform }), async *read({ home, env, platform }) }.
// read() yields { key, time, provider, model, input, output, cacheRead, cacheWrite }.
// input never contains cached tokens; output contains reasoning tokens. When a log is unclear we undercount.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { walk, eachLine } from "./logs.mjs";
import { openclawStore } from "./agents-db.mjs";

// ---------- small helpers ----------

const num = (v) => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};
const has = (o, k) => o != null && typeof o === "object" && o[k] != null && Number.isFinite(Number(o[k]));
const pick = (o, keys) => {
  for (const k of keys) if (has(o, k)) return num(o[k]);
  return 0;
};
const str = (v) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : undefined);

// ISO UTC string, or null. Numbers below 1e11 are seconds, larger ones milliseconds.
export function when(v) {
  if (v == null || v === "" || typeof v === "boolean") return null;
  if (typeof v === "string" && /^\d+(\.\d+)?$/.test(v.trim())) return when(Number(v));
  const ms = typeof v === "number" ? (v < 1e11 ? v * 1000 : v) : typeof v === "string" ? Date.parse(v) : NaN;
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function rec(key, time, provider, model, input, output, cacheRead, cacheWrite) {
  const t = when(time);
  const n = [input, output, cacheRead, cacheWrite].map(num);
  if (!t || n.every((x) => x === 0)) return null;
  return { key, time: t, provider: provider || "?", model: str(model) ?? "unknown", input: n[0], output: n[1], cacheRead: n[2], cacheWrite: n[3] };
}

// A prompt count that already contains its cached parts: take reads first, then writes, never more than the prompt.
function split(gross, read, write) {
  gross = num(gross);
  const r = Math.min(num(read), gross);
  const w = Math.min(num(write), gross - r);
  return [gross - r - w, r, w];
}

// Logs that name the fields like Anthropic (input apart from cache) but sometimes hold an OpenAI-style gross input.
// Only when the logged total equals input + output, and input can hold the cache, is the cache inside input.
function apart(input, output, read, write, total) {
  input = num(input); read = num(read); write = num(write); total = num(total);
  if (total > 0 && read + write > 0 && total === input + num(output) && input >= read + write) return [input - read - write, read, write];
  return [input, read, write];
}

const PROVIDER = {
  anthropic: "anthropic", claude: "anthropic",
  openai: "openai", "openai-native": "openai", "openai-responses": "openai", "openai-codex": "openai", chatgpt: "openai",
  google: "google", gemini: "google", "google-ai": "google", google_ai: "google", "google-gemini": "google", vertex: "google", vertex_ai: "google", "google-vertex": "google",
  xai: "xai", "x-ai": "xai", x_ai: "xai", grok: "xai",
};
export function providerId(p) {
  const s = str(typeof p === "string" ? p : undefined)?.toLowerCase();
  if (!s) return "?";
  return PROVIDER[s] ?? s.replace(/[^a-z0-9._/-]+/g, "-");
}
// Only for logs that name no provider: the clear model families, otherwise "?".
export function providerFromModel(model) {
  const m = String(model ?? "").toLowerCase().split("/").pop();
  if (/^(claude|anthropic)|(^|-)(opus|sonnet|haiku)(-|$)/.test(m)) return "anthropic";
  if (/^(gpt-|chatgpt|o[1-9](-|$)|codex)/.test(m)) return "openai";
  if (/^gemini/.test(m)) return "google";
  if (/^grok/.test(m)) return "xai";
  return "?";
}

const readJson = (f) => {
  try { return JSON.parse(fs.readFileSync(f, "utf8").replace(/^\uFEFF/, "")); } catch { return undefined; }
};
async function readLines(f, wanted = ["{"]) {
  const out = [];
  await eachLine(f, wanted, (j) => out.push(j));
  return out;
}
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const subdirs = (p) => { try { return fs.readdirSync(p, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return []; } };
// A comma separated override, or null when unset or blank.
function envList(env, name) {
  const v = env?.[name];
  if (typeof v !== "string") return null;
  const list = v.split(",").map((s) => s.trim()).filter(Boolean);
  return list.length ? list : null;
}
const envOne = (env, name) => (typeof env?.[name] === "string" && env[name].trim() ? env[name] : null);
const stem = (f) => path.basename(f).replace(/\.[^.]*$/, "");
const counts = (...n) => n.map(num).join(",");

function context(ctx = {}) {
  return { home: ctx.home || os.homedir(), env: ctx.env || {}, platform: ctx.platform || process.platform };
}
// Where VS Code style editors keep extension data, for every OS. Missing ones are skipped by the callers.
function editorStorage({ home, env, platform }, extension) {
  const configs = [path.join(home, "Library", "Application Support"), envOne(env, "XDG_CONFIG_HOME") ?? path.join(home, ".config"), envOne(env, "APPDATA") ?? path.join(home, "AppData", "Roaming")];
  // Every candidate is tried on every OS (a synced or moved profile can sit in any of them); platform only orders them.
  if (platform === "win32") configs.reverse();
  const editors = ["Code", "Code - Insiders", "Cursor", "Windsurf", "VSCodium"];
  // VS Code Remote (SSH, WSL, containers) keeps extension data under ~/.vscode-server/data. The references know no other server folder.
  return [...[...new Set(configs)].flatMap((c) => editors.map((e) => path.join(c, e, "User", "globalStorage", extension))),
    path.join(home, ".vscode-server", "data", "User", "globalStorage", extension)];
}

function agent(id, label, list, parse) {
  const files = (ctx) => {
    try { return [...new Set(list(context(ctx)))].filter(isFile); } catch { return []; }
  };
  return {
    id, label, files,
    async *read(ctx) {
      const c = context(ctx), seen = new Set();
      for (const f of files(c)) {
        let rows;
        try { rows = await parse(f, c); } catch { continue; }
        for (const r of rows ?? []) if (r && !seen.has(r.key)) { seen.add(r.key); yield r; }
      }
    },
  };
}

// ---------- Gemini CLI ----------
// ~/.gemini/tmp/<project>/chats/session-*.json (older) or *.jsonl (newer). ~/.gemini/antigravity* is another collector's.
function geminiTokens(t) {
  const input = pick(t, ["input", "prompt", "input_tokens", "prompt_tokens", "promptTokenCount"]);
  const output = pick(t, ["output", "candidates", "output_tokens", "candidates_tokens", "candidatesTokenCount"]);
  const cached = pick(t, ["cached", "cached_tokens", "cachedContentTokenCount"]);
  const thoughts = pick(t, ["thoughts", "reasoning", "thoughts_tokens", "reasoning_tokens", "thoughtsTokenCount"]);
  const tool = pick(t, ["tool", "tool_tokens", "toolUsePromptTokenCount"]);
  const total = pick(t, ["total", "total_tokens", "totalTokenCount"]);
  // Gemini's prompt count already holds the cached part. Keep them apart only when the total proves they were written apart.
  const apartInLog = cached > 0 && total > 0 && total === input + output + thoughts + tool + cached;
  const cacheRead = apartInLog ? cached : Math.min(cached, input);
  return [(apartInLog ? input : input - cacheRead) + tool, output + thoughts, cacheRead];
}
function geminiRow(session, m, idx, fallbackTime, modelHint) {
  if (m?.type !== "gemini" || !obj(m.tokens)) return null;
  const [i, o, cr] = geminiTokens(m.tokens);
  const time = m.timestamp ?? m.created_at ?? fallbackTime;
  const id = str(m.id) ?? `${when(time)}:${counts(i, o, cr)}:${idx}`;
  return rec(`gemini:${session}:${id}`, time, "google", m.model ?? modelHint, i, o, cr, 0);
}
const gemini = agent("gemini", "Gemini CLI",
  ({ home, env }) => (envList(env, "GEMINI_DATA_DIR") ?? [path.join(home, ".gemini", "tmp")]).flatMap((root) =>
    [...walk(root, /\.jsonl?$/)].filter((f) => !/antigravity/i.test(path.relative(root, f)) && (path.basename(f).startsWith("session-") || path.basename(path.dirname(f)) === "chats"))),
  async (f) => {
    if (f.endsWith(".jsonl")) {
      let session = stem(f), model;
      const byId = new Map();
      (await readLines(f)).forEach((j, idx) => {
        session = str(j.sessionId) ?? str(j.session_id) ?? session;
        if (j.type !== "gemini") return;
        model = str(j.model) ?? model;
        const r = geminiRow(session, j, idx, null, model);
        if (r) byId.set(r.key, r); // a message rewritten later replaces the earlier copy
      });
      return [...byId.values()];
    }
    const doc = obj(readJson(f));
    if (!doc) return [];
    const session = str(doc.sessionId) ?? str(doc.session_id) ?? stem(f);
    const msgs = Array.isArray(doc.messages) ? doc.messages : [doc];
    return msgs.map((m, idx) => geminiRow(session, m, idx, doc.lastUpdated ?? doc.startTime, doc.model));
  });

// ---------- Qwen Code ----------
// ~/.qwen/projects/<project>/chats/*.jsonl and chats/archive/*.jsonl. A record found in both counts once (same uuid).
function qwenTokens(u) {
  const prompt = pick(u, ["promptTokenCount"]);
  const cached = Math.min(pick(u, ["cachedContentTokenCount"]), prompt);
  const thoughts = pick(u, ["thoughtsTokenCount"]);
  const total = pick(u, ["totalTokenCount"]);
  let output;
  if (has(u, "candidatesTokenCount")) {
    // Thoughts are added only as far as the recorded total shows room for them (as ccusage does). OpenAI-compatible providers put thinking
    // inside candidates and record a total of prompt + candidates, or 0 when the provider sent none; then nothing is added.
    const room = total > prompt ? total - prompt : 0, candidates = num(u.candidatesTokenCount);
    output = total > prompt ? Math.min(candidates, room) + Math.min(thoughts, Math.max(0, room - candidates)) : candidates;
  } else output = total > prompt ? total - prompt : thoughts;
  return [prompt - cached, output, cached];
}
const qwen = agent("qwen", "Qwen Code",
  ({ home, env }) => (envList(env, "QWEN_DATA_DIR") ?? [path.join(home, ".qwen")]).flatMap((root) =>
    [...walk(path.join(root, "projects"), /\.jsonl$/)].filter((f) => {
      const d = path.dirname(f);
      return path.basename(d) === "chats" || (path.basename(d) === "archive" && path.basename(path.dirname(d)) === "chats");
    })),
  async (f) => {
    const out = new Map();
    for (const j of await readLines(f, ['"usageMetadata"'])) {
      if (j.type !== "assistant" || !obj(j.usageMetadata)) continue;
      const [i, o, cr] = qwenTokens(j.usageMetadata);
      const session = str(j.sessionId) ?? stem(f);
      const id = str(j.uuid) ?? str(j.id) ?? `${j.timestamp}:${j.model}:${counts(i, o, cr)}`;
      const p = providerFromModel(j.model);
      const r = rec(`qwen:${session}:${id}`, j.timestamp, p === "?" ? "qwen" : p, j.model, i, o, cr, 0);
      if (r) out.set(r.key, r); // a streamed message written again keeps its last numbers
    }
    return [...out.values()];
  });

// ---------- Kimi CLI (~/.kimi) and Kimi Code (~/.kimi-code) ----------
// Old: sessions/<group>/<session>/wire.jsonl with StatusUpdate.token_usage. New: sessions/<ws>/<session>/agents/<agent>/wire.jsonl with usage.record.
function kimiRoots({ home, env }) {
  return envList(env, "KIMI_DATA_DIR") ?? [path.join(home, ".kimi"), envOne(env, "KIMI_CODE_HOME") ?? path.join(home, ".kimi-code")];
}
const kimiModel = (m) => str(m)?.replace(/^kimi-code\//, "");
const kimi = agent("kimi", "Kimi",
  (c) => kimiRoots(c).flatMap((root) => [...walk(path.join(root, "sessions"), /^wire\.jsonl$/)]),
  async (f) => {
    const agentDir = path.dirname(f);
    const out = new Map();
    if (path.basename(path.dirname(agentDir)) === "agents") {
      const own = path.basename(agentDir), session = path.basename(path.dirname(path.dirname(agentDir)));
      let model;
      for (const j of await readLines(f, ['"usage.record"', '"llm.request"'])) {
        if (str(j.agentId) && j.agentId !== own) continue; // a line about another agent belongs to that agent's file
        if (j.type === "llm.request") { model = kimiModel(j.model) ?? model; continue; }
        // Only turn records are per call; session records are running totals.
        if (j.type !== "usage.record" || j.usageScope !== "turn" || !obj(j.usage)) continue;
        const u = j.usage, time = num(j.time) || null;
        const n = [u.inputOther, u.output, u.inputCacheRead, u.inputCacheCreation];
        const r = rec(`kimi:${session}:${own}:${time}:${counts(...n)}`, time, "kimi", kimiModel(j.model) ?? model ?? "kimi-for-coding", ...n);
        if (r) out.set(r.key, r);
      }
      return [...out.values()];
    }
    const session = path.basename(agentDir);
    const cfg = obj(readJson(path.join(path.dirname(path.dirname(path.dirname(agentDir))), "config.json")));
    const model = str(cfg?.default_model) ?? str(cfg?.model) ?? "kimi-for-coding";
    for (const j of await readLines(f, ['"token_usage"'])) {
      const p = j.message?.type === "StatusUpdate" ? obj(j.message.payload) : undefined, u = obj(p?.token_usage);
      if (!u) continue;
      const n = [u.input_other, u.output, u.input_cache_read, u.input_cache_creation];
      const r = rec(`kimi:${session}:${str(p.message_id) ?? `${j.timestamp}:${counts(...n)}`}`, j.timestamp, "kimi", model, ...n);
      if (r) out.set(r.key, r); // the same message reported again keeps its last numbers
    }
    return [...out.values()];
  });

// ---------- Amp ----------
// ~/.local/share/amp/threads/**/T-*.json: usageLedger.events (with cache from the message they point to), else messages[].usage.
const amp = agent("amp", "Amp",
  ({ home, env }) => (envList(env, "AMP_DATA_DIR") ?? [path.join(home, ".local", "share", "amp")]).flatMap((root) => [...walk(path.join(root, "threads"), /\.json$/)]),
  async (f) => {
    const doc = obj(readJson(f));
    if (!doc) return [];
    const thread = str(doc.id) ?? stem(f), created = doc.created;
    const msgs = Array.isArray(doc.messages) ? doc.messages.filter(obj) : [];
    const byId = new Map(msgs.filter((m) => m.messageId != null).map((m) => [String(m.messageId), m]));
    const events = Array.isArray(doc.usageLedger?.events) ? doc.usageLedger.events.filter((e) => obj(e?.tokens)) : [];
    if (events.length) return events.map((e, idx) => {
      const t = e.tokens, m = byId.get(String(e.toMessageId)), u = obj(m?.usage) ?? {};
      const [i, cr, cw] = apart(t.input, t.output, t.cacheReadInputTokens ?? u.cacheReadInputTokens, t.cacheCreationInputTokens ?? u.cacheCreationInputTokens, t.total);
      const id = e.toMessageId != null ? `msg:${e.toMessageId}` : `ev:${str(e.id) ?? idx}`;
      return rec(`amp:${thread}:${id}`, e.timestamp ?? u.timestamp ?? m?.timestamp ?? created, "amp", e.model ?? u.model, i, t.output, cr, cw);
    });
    return msgs.map((m, idx) => {
      const u = obj(m.usage);
      if (m.role !== "assistant" || !u) return null;
      const [i, cr, cw] = apart(u.inputTokens, u.outputTokens, u.cacheReadInputTokens, u.cacheCreationInputTokens, u.totalTokens);
      return rec(`amp:${thread}:msg:${m.messageId ?? `i${idx}`}`, u.timestamp ?? m.timestamp ?? created, "amp", u.model ?? m.model, i, u.outputTokens, cr, cw);
    });
  });

// ---------- Droid (Factory) ----------
// ~/.factory/sessions/**/<id>.settings.json keeps only the running session total, no per-call numbers.
// One row per session, dated when the file was last written (never before the provider was chosen).
// As both references: "custom:Claude-Opus-4.5-Thinking-[Anthropic]-0" -> "claude-opus-4-5-thinking-0".
const droidModel = (m) => str(String(m ?? "").replace(/^custom:/, "").replace(/\[[^\]]*\]/g, "").trim().replace(/-+$/, "").toLowerCase().replace(/[.\s-]+/g, "-"));
const droid = agent("droid", "Droid",
  ({ home, env }) => (envList(env, "DROID_SESSIONS_DIR") ?? [path.join(home, ".factory", "sessions")]).flatMap((root) => [...walk(root, /\.settings\.json$/)]),
  async (f) => {
    const s = obj(readJson(f)), u = obj(s?.tokenUsage);
    if (!u) return [];
    const [i, o, cr, cw, think, total] = [u.inputTokens, u.outputTokens, u.cacheReadTokens, u.cacheCreationTokens, u.thinkingTokens, u.totalTokens].map(num);
    // Thinking may already sit in output. Add it only when the total shows it is extra.
    const output = o + (think > 0 && total === i + o + cr + cw + think ? think : 0);
    const lock = Date.parse(s.providerLockTimestamp ?? ""), mtime = fs.statSync(f).mtimeMs;
    const time = Math.max(Number.isFinite(lock) ? lock : 0, mtime || 0) || null;
    let model = droidModel(s.model);
    if (!model || model === "auto") model = droidModel(s.effectiveFactoryRouterModel?.modelId) ?? model;
    // custom: models use the person's own key; the rest is billed by Factory.
    const byok = /^custom:/.test(String(s.model ?? ""));
    const provider = byok ? (str(s.providerLock) ? providerId(s.providerLock) : providerFromModel(model)) : "droid";
    return [rec(`droid:${path.basename(f).replace(/\.settings\.json$/, "")}`, time, provider, model, i, output, cr, cw)];
  });

// ---------- GitHub Copilot CLI ----------
// ~/.copilot/session-state/<id>/events.jsonl. session.usage_record is one call. session.shutdown holds running totals per model;
// they are used, as differences, only until the first per-call record or accounting watermark, because later totals repeat those calls.
const copilotModel = (m) => str(m)?.replace(/-1m(-internal)?$/, "");
const watermarked = (d) => Object.values(obj(d?.usageAccountingWatermarks) ?? {}).some((v) => num(v) > 0);
const copilot = agent("copilot", "GitHub Copilot CLI",
  ({ home, env }) => [...walk(path.join(envOne(env, "COPILOT_HOME") ?? path.join(home, ".copilot"), "session-state"), /^events\.jsonl$/)],
  async (f) => {
    let session = path.basename(path.dirname(f)), totalsDone = false;
    const prev = new Map(), out = [];
    (await readLines(f, ['"session.'])).forEach((j, idx) => {
      const d = obj(j.data) ?? {};
      if (j.type === "session.start") { session = str(d.sessionId) ?? session; return; }
      if (j.type === "session.usage_record") {
        totalsDone = true;
        const u = obj(d.usage);
        if (!u) return;
        const [i, cr, cw] = split(u.inputTokens, u.cacheReadTokens, u.cacheWriteTokens); // Copilot's input includes both cache buckets
        const a = obj(u.accounting);
        const key = str(a?.sourceSessionId) && num(a.sequence) > 0 ? `copilot:${a.sourceSessionId}:${num(a.sequence)}` : `copilot:${session}:${str(j.id) ?? `line${idx}`}`;
        out.push(rec(key, j.timestamp, "copilot", copilotModel(u.model), i, u.outputTokens, cr, cw));
        return;
      }
      if (j.type === "session.usage_checkpoint" && watermarked(d)) { totalsDone = true; return; }
      if (j.type !== "session.shutdown") return;
      if (watermarked(d)) totalsDone = true;
      if (totalsDone) return;
      for (const [name, m] of Object.entries(obj(d.modelMetrics) ?? {})) {
        const u = obj(m?.usage);
        if (!u) continue;
        const cur = [u.inputTokens, u.outputTokens, u.cacheReadTokens, u.cacheWriteTokens].map(num), before = prev.get(name) ?? [0, 0, 0, 0];
        prev.set(name, cur);
        // A total that went down means a restart we cannot line up; dropping the difference undercounts rather than repeats.
        const delta = cur.map((v, n) => Math.max(0, v - before[n]));
        const [i, cr, cw] = split(delta[0], delta[2], delta[3]);
        out.push(rec(`copilot:${session}:shutdown:${str(j.id) ?? j.timestamp}:${name}`, j.timestamp, "copilot", copilotModel(name), i, delta[1], cr, cw));
      }
    });
    return out;
  });

// ---------- Grok Build ----------
// ~/.grok/sessions/<cwd>/<session>/updates.jsonl, rows with sessionUpdate "turn_completed". usage.json repeats them and is not read.
const grok = agent("grok", "Grok Build",
  ({ home, env }) => [...walk(path.join(envOne(env, "GROK_HOME") ?? path.join(home, ".grok"), "sessions"), /^updates\.jsonl$/)],
  async (f) => {
    const summary = obj(readJson(path.join(path.dirname(f), "summary.json")));
    const fileSession = str(summary?.info?.id) ?? path.basename(path.dirname(f));
    const out = [];
    for (const j of await readLines(f, ['"turn_completed"'])) {
      const p = obj(j.params), up = obj(p?.update), u = obj(up?.usage);
      if (up?.sessionUpdate !== "turn_completed" || !u) continue;
      const meta = obj(p._meta) ?? {}, time = num(meta.agentTimestampMs) || j.timestamp;
      // Grok can export one server event into several sessions: with an eventId the session stays out of the key (as in ccusage),
      // without one the session, time and numbers identify the turn.
      const session = str(p.sessionId) ?? fileSession, event = str(meta.eventId);
      const models = Object.entries(obj(u.modelUsage) ?? {}).filter(([, v]) => obj(v));
      for (const [model, m] of models.length ? models : [[str(summary?.current_model_id) ?? "unknown", u]]) {
        // inputTokens holds cache reads and writes; outputTokens holds reasoning.
        const [i, cr, cw] = split(m.inputTokens, m.cachedReadTokens, m.cacheCreationTokens);
        const key = event ? `grok:ev:${event}:${model}` : `grok:${session}:${when(time)}:${model}:${counts(i, m.outputTokens, cr, cw)}`;
        out.push(rec(key, time, "grok", model, i, m.outputTokens, cr, cw));
      }
    }
    return out;
  });

// ---------- OpenClaw ----------
// Live sessions (2026.9+): <root>/agents/<agentId>/agent/openclaw-agent.sqlite, read through openclawStore() of agents-db.mjs.
// Files: <root>/agents/**/<id>.jsonl, archived <id>.jsonl.deleted.* / .reset.*, and the doctor's import archive (*.jsonl*.imported-*).
// Only <root>/agents is searched: the agent workspace can hold any user file. Codex homes that OpenClaw keeps under an agent
// (agent/codex-home, agent/cli-auth/codex) hold Codex's own logs, not OpenClaw events. Compaction checkpoints
// (<id>.checkpoint.<uuid>.jsonl) are snapshots of earlier lines, not usage.
// One event can sit in SQLite, the migrated JSONL, an archive, a checkpoint and every /fork copy (which keeps ids, times and usage).
// So the key is the event itself (id, the message's own time, input, output), never the session, as in tokscale's openclaw.rs.
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
// Archives may be zstd compressed (.zst); eachLine() decodes them when this Node can, otherwise they are skipped.
const openclawName = (name) => /\.jsonl(\.(deleted|reset)\.[^/\\]+|\.imported-[^/\\]+)?(\.zst)?$/.test(name)
  && !new RegExp(`\\.checkpoint\\.${UUID}$`, "i").test(name.slice(0, name.indexOf(".jsonl")));
function openclawAgentsDirs({ home, env }) {
  return (envList(env, "OPENCLAW_DIR") ?? [".openclaw", ".clawdbot", ".moltbot", ".moldbot"].map((d) => path.join(home, d)))
    .map((root) => (path.basename(root) === "agents" ? root : path.join(root, "agents")));
}
function openclawFiles(c) {
  const dirs = openclawAgentsDirs(c);
  const stores = dirs.flatMap((d) => subdirs(d).map((a) => path.join(d, a, "agent", "openclaw-agent.sqlite")));
  const lines = dirs.flatMap((d) => [...walk(d, /\.jsonl/)].filter((f) => {
    const parts = path.relative(d, f).split(path.sep);
    const codexHome = parts.some((p, n) => parts[n - 1] === "agent" && (p === "codex-home" || (p === "cli-auth" && parts[n + 1] === "codex")));
    return !codexHome && openclawName(path.basename(f));
  }));
  return [...stores, ...lines]; // stores first: their copy of an event wins, and it can name the session's model
}
// OpenClaw's Codex app-server mirror rows repeat the usage of the turn's last Codex response, which the Codex rollout also records.
// They are skipped. When that rollout sits in an agent-scoped codex-home, which the Codex collector does not read, this undercounts.
const codexMirror = (m) => obj(m.__openclaw)?.mirrorOrigin === "codex-app-server" || /^codex-app-server:/.test(str(m.idempotencyKey) ?? "");
// Rows OpenClaw writes itself for bookkeeping (delivery mirrors, gateway notices): not model output.
const openclawArtifact = (m) => m.api === "openclaw-transcript" || (m.provider === "openclaw" && ["delivery-mirror", "gateway-injected"].includes(m.model));
function openclawRows(events, sessionModel, sessionProvider) {
  let model, provider;
  const out = [];
  for (const { j, fallbackTime } of events) {
    if (!obj(j)) continue;
    if (j.type === "model_change" || (j.type === "custom" && j.customType === "model-snapshot")) {
      const s = obj(j.data) ?? j;
      model = str(s.modelId) ?? str(s.model) ?? model;
      provider = str(s.provider) ?? provider;
      continue;
    }
    const m = obj(j.message), u = obj(m?.usage);
    if (j.type !== "message" || m.role !== "assistant" || !u || openclawArtifact(m) || codexMirror(m)) continue;
    model = str(m.model) ?? str(m.modelId) ?? model;
    provider = str(m.provider) ?? provider;
    const mdl = model ?? str(sessionModel), prov = provider ?? str(sessionProvider);
    const [i, cr, cw] = apart(u.input, u.output, u.cacheRead, u.cacheWrite, u.totalTokens);
    const own = m.timestamp ?? j.timestamp, ownMs = when(m.timestamp) ? Date.parse(when(m.timestamp)) : null;
    const id = str(j.id), io = `${num(u.input)}:${num(u.output)}`;
    // A time a store fills in differs between stores and fork copies, so only the message's own time takes part.
    // Without an event id: the response id, else the own time and all numbers (two such calls alike to the ms merge: undercount).
    const key = id ? `openclaw:${id}:${ownMs === null ? "" : `${ownMs}:`}${io}`
      : str(m.responseId) ? `openclaw:resp:${m.responseId}:${io}` : `openclaw:noid:${when(own) ?? ""}:${counts(i, u.output, cr, cw)}`;
    out.push(rec(key, own ?? fallbackTime, prov ? providerId(prov) : providerFromModel(mdl), mdl, i, u.output, cr, cw));
  }
  return out;
}
const openclaw = agent("openclaw", "OpenClaw", openclawFiles, async (f) => {
  if (path.basename(f) === "openclaw-agent.sqlite") {
    return openclawStore(f).flatMap((unit) => openclawRows(unit.events.map(({ text, time }) => {
      try { return { j: JSON.parse(text), fallbackTime: time }; } catch { return {}; }
    }), unit.model, unit.provider));
  }
  return openclawRows((await readLines(f, ['"usage"', '"model_change"', '"model-snapshot"'])).map((j) => ({ j, fallbackTime: null })));
});

// ---------- Cline and Roo Code (VS Code task logs) ----------
// tasks/<id>/ui_messages.json: finished "api_req_started" rows carry tokensIn/out, cacheReads/Writes in a JSON text.
// Aggregate rows (deleted_api_reqs, subagent_usage) and partial rows are skipped.
function taskRows(f, id, inputIsGross, modelFallback) {
  const arr = readJson(f);
  if (!Array.isArray(arr)) return [];
  let fallback;
  return arr.map((e) => {
    if (e?.type !== "say" || e.say !== "api_req_started" || e.partial === true || typeof e.text !== "string") return null;
    let t;
    try { t = JSON.parse(e.text); } catch { return null; }
    if (!obj(t) || !(has(t, "tokensIn") || has(t, "tokensOut"))) return null;
    const ts = num(e.ts) || null;
    let model = str(e.modelInfo?.modelId);
    if (!model || model.toLowerCase() === "unknown") model = (fallback ??= modelFallback?.() ?? "unknown");
    const gross = inputIsGross(ts, str(t.apiProtocol));
    const [i, cr, cw] = gross ? split(t.tokensIn, t.cacheReads, t.cacheWrites) : [t.tokensIn, t.cacheReads, t.cacheWrites];
    const p = str(e.modelInfo?.providerId) ? providerId(e.modelInfo.providerId) : providerFromModel(model);
    return rec(`${id}:${ts}`, ts, p === "?" && str(t.apiProtocol) ? providerId(t.apiProtocol.split("/")[0]) : p, model, i, t.tokensOut, cr, cw);
  });
}
const taskFiles = (root, ...sub) => subdirs(path.join(root, ...sub)).map((d) => path.join(root, ...sub, d, "ui_messages.json"));

// Cline CLI: sessions/<id>/<id>.messages.json, assistant messages with metrics; inputTokens there includes both cache buckets.
function clineCliRows(f) {
  const doc = obj(readJson(f));
  if (!doc || !Array.isArray(doc.messages)) return [];
  const session = str(doc.sessionId) ?? path.basename(path.dirname(f));
  return doc.messages.map((m, idx) => {
    const x = obj(m?.metrics);
    if (m?.role !== "assistant" || !x) return null;
    const time = has(m, "ts") ? num(m.ts) || null : m.timestamp;
    const model = str(m.modelInfo?.id);
    const [i, cr, cw] = split(x.inputTokens, x.cacheReadTokens, x.cacheWriteTokens);
    const p = str(m.modelInfo?.provider) ? providerId(m.modelInfo.provider) : providerFromModel(model);
    return rec(`cline:cli:${session}:${str(m.id) ?? `${when(time)}:${idx}`}`, time, p, model, i, x.outputTokens, cr, cw);
  });
}
const cline = agent("cline", "Cline",
  (c) => (envList(c.env, "CLINE_DATA_DIR") ?? [path.join(c.home, ".cline"), ...editorStorage(c, "saoudrizwan.claude-dev")]).flatMap((root) => [
    ...taskFiles(root, "tasks"), ...taskFiles(root, "data", "tasks"),
    ...["sessions", path.join("data", "sessions")].flatMap((s) => subdirs(path.join(root, s)).map((d) => path.join(root, s, d, `${d}.messages.json`))),
  ]),
  async (f) => {
    if (f.endsWith(".messages.json")) return clineCliRows(f);
    // Cline keeps tokensIn apart from the cache buckets in task logs.
    return taskRows(f, `cline:task:${path.basename(path.dirname(f))}`, () => false);
  });

// Roo Code wrote tokensIn including cache from v3.29.5 (2025-11-02); before that only the OpenAI protocol did.
const ROO_GROSS_FROM = Date.UTC(2025, 10, 2);
const roo = agent("roo", "Roo Code",
  (c) => editorStorage(c, "rooveterinaryinc.roo-cline").flatMap((root) => taskFiles(root, "tasks")),
  async (f) => taskRows(f, `roo:${path.basename(path.dirname(f))}`,
    (ts, protocol) => (ts ?? 0) >= ROO_GROSS_FROM || /(^|\/)openai$/i.test(protocol ?? ""),
    () => {
      // Older Roo logs name the model only inside <model> tags of the conversation history.
      let text;
      try { text = fs.readFileSync(path.join(path.dirname(f), "api_conversation_history.json"), "utf8"); } catch { return undefined; }
      return [...text.matchAll(/<model>([^<]{1,200})<\/model>/g)].pop()?.[1]?.trim();
    }));

// ---------- Codebuff ----------
// ~/.config/manicode{,-dev,-staging}/projects/<project>/chats/<chat-id>/chat-messages.json, assistant messages with metadata.usage.
function codebuffUsage(md) {
  const sources = [obj(md?.usage), obj(md?.codebuff?.usage)].filter(Boolean);
  const first = (keys) => { for (const s of sources) { const v = pick(s, keys); if (v) return v; } return 0; };
  const nested = (outer, inner) => { for (const s of sources) { const v = pick(obj(s[outer]), [inner]); if (v) return v; } return 0; };
  const input = first(["inputTokens", "input_tokens", "promptTokens", "prompt_tokens"]);
  const output = first(["outputTokens", "output_tokens", "completionTokens", "completion_tokens"]);
  const read = first(["cacheReadInputTokens", "cache_read_input_tokens"]);
  // OpenAI-style cached counts (prompt_tokens_details, AI SDK cachedInputTokens) are part of the prompt count.
  const grossRead = Math.max(nested("promptTokensDetails", "cachedTokens"), nested("prompt_tokens_details", "cached_tokens"), first(["cachedInputTokens"]));
  const write = first(["cacheCreationInputTokens", "cache_creation_input_tokens", "cacheCreationTokens", "cache_creation_tokens"]);
  const total = first(["totalTokens", "total_tokens", "total"]);
  const model = str(md?.model) ?? sources.map((s) => str(s.model)).find(Boolean);
  if (!read && grossRead) { const [i, cr, cw] = split(input, grossRead, write); return { model, n: [i, output, cr, cw] }; }
  const [i, cr, cw] = apart(input, output, read, write, total);
  return { model, n: [i, output, cr, cw] };
}
function chatIdTime(id) {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2}(\.\d+)?Z?)$/.exec(id);
  return m ? `${m[1]}T${m[2]}:${m[3]}:${m[4]}` : null;
}
const codebuff = agent("codebuff", "Codebuff",
  ({ home, env }) => (envList(env, "CODEBUFF_DATA_DIR") ?? ["manicode", "manicode-dev", "manicode-staging"].map((c) => path.join(home, ".config", c)))
    .map((r) => (path.basename(r) === "projects" ? r : path.join(r, "projects"))).filter(isDir)
    .flatMap((root) => [...walk(root, /^chat-messages\.json$/)]),
  async (f) => {
    const arr = readJson(f);
    if (!Array.isArray(arr)) return [];
    const chat = path.basename(path.dirname(f)), project = path.basename(path.dirname(path.dirname(path.dirname(f))));
    const channel = path.basename(path.dirname(path.dirname(path.dirname(path.dirname(path.dirname(f))))));
    const session = `${channel}/${project}/${chat}`;
    return arr.map((m, idx) => {
      if (!obj(m) || !["ai", "agent", "assistant"].includes(m.variant ?? m.role)) return null;
      const { model, n } = codebuffUsage(obj(m.metadata));
      const time = m.timestamp ?? m.createdAt ?? m.metadata?.timestamp ?? chatIdTime(chat);
      return rec(`codebuff:${session}:${str(m.id) ?? `${when(time)}:${idx}:${counts(...n)}`}`, time, "codebuff", model, ...n);
    });
  });

export const AGENTS = [gemini, qwen, kimi, amp, droid, copilot, grok, openclaw, cline, roo, codebuff];
