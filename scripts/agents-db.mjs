// Token counts from agents that keep their history in SQLite databases: OpenCode, Kilo, Goose, Hermes and ZCode.
// Format knowledge (tables, columns, folders, which numbers include which) comes from two MIT projects:
// ccusage by ryoppippi (rust/adapters/*) and tokscale by Junho Yeo (crates/tokscale-core/src/sessions/*). The code here is written fresh.
// Crush is left out on purpose: its database keeps a reliable cost per session but only the last call's prompt and completion size, not totals.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";
import { walk } from "./logs.mjs";

// node:sqlite is missing on some Node builds; then every database adapter yields nothing.
let sqlite;
try { sqlite = await import("node:sqlite"); } catch {}

const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const list = (dir) => { try { return fs.readdirSync(dir); } catch { return []; } };
const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
const uniq = (paths) => { const seen = new Set(); return paths.filter((p) => { const k = real(p); if (seen.has(k)) return false; seen.add(k); return true; }); };
const sha = (v) => crypto.createHash("sha1").update(JSON.stringify(v)).digest("base64url").slice(0, 20);
const num = (x) => { const n = Math.round(Number(x)); return Number.isFinite(n) && n > 0 ? n : 0; };
const json = (s) => { if (s && typeof s === "object") return s; try { return JSON.parse(String(s)); } catch { return null; } };
// A comma separated list of folders from an override variable; empty means "not set".
const envList = (env, name) => String(env?.[name] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
// The same defaults as agents-files.mjs, so every adapter can be called with no arguments.
const context = (ctx = {}) => ({ home: ctx?.home || os.homedir(), env: ctx?.env || {}, platform: ctx?.platform || process.platform });
// COALESCE() needs at least two arguments; SQLite rejects COALESCE(x) and the whole query would return nothing.
const coalesce = (exprs) => (exprs.length === 0 ? "NULL" : exprs.length === 1 ? exprs[0] : `COALESCE(${exprs.join(", ")})`);
const dataHome = (home, env) => (env?.XDG_DATA_HOME && path.isAbsolute(env.XDG_DATA_HOME) ? env.XDG_DATA_HOME : path.join(home, ".local", "share"));

// Seconds, milliseconds, numeric strings, ISO strings and SQLite "YYYY-MM-DD HH:MM:SS" (UTC) become an ISO string, or null.
export function toIso(v) {
  if (v === null || v === undefined || v === "") return null;
  let ms;
  const n = typeof v === "number" ? v : /^\s*\d+(\.\d+)?\s*$/.test(String(v)) ? Number(v) : NaN;
  if (Number.isFinite(n)) ms = n < 1e11 ? n * 1000 : n;
  else {
    let s = String(v).trim();
    if (/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d(:\d\d(\.\d+)?)?$/.test(s)) s = s.replace(" ", "T") + "Z";
    else if (/^\d{4}-\d\d-\d\d$/.test(s)) s += "T00:00:00Z";
    ms = Date.parse(s);
  }
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

// Provider ids as logged, lowercased; only names that clearly mean one of the big vendors are folded together.
const ALIAS = { claude: "anthropic", gemini: "google", "google-vertex": "google", vertex: "google", "vertex-ai": "google", "google-ai-studio": "google", "x-ai": "xai", grok: "xai" };
export function provider(p) {
  const s = String(p ?? "").trim().toLowerCase();
  if (!s || s === "unknown" || s === "null") return "?";
  return ALIAS[s] ?? s;
}

function record(key, time, prov, model, input, output, cacheRead, cacheWrite) {
  const r = { key, time: toIso(time), provider: prov || "?", model: String(model || "?"), input: num(input), output: num(output), cacheRead: num(cacheRead), cacheWrite: num(cacheWrite) };
  if (!r.time || !(r.input || r.output || r.cacheRead || r.cacheWrite)) return null;
  return r;
}

// Opens read-only. ?mode=ro reads a store that is in use (WAL); ?immutable=1 is the fallback when the folder is not writable.
// Rows are read into memory and the handle is always closed before anything is yielded, so temporary folders can be deleted on Windows.
function query(file, fn) {
  if (!sqlite || !isFile(file)) return [];
  for (const q of ["?mode=ro", "?immutable=1"]) {
    let db;
    try {
      db = new sqlite.DatabaseSync(pathToFileURL(file).href + q, { readOnly: true });
      db.prepare("SELECT name FROM sqlite_master LIMIT 1").all();
    } catch { try { db?.close(); } catch {} continue; }
    const out = [];
    try { fn(dbApi(db), (r) => { if (r) out.push(r); }); } catch {}
    try { db.close(); } catch {}
    return out;
  }
  return [];
}
function dbApi(db) {
  const held = [];
  const cols = (table) => { try { return new Set(db.prepare(`PRAGMA table_info("${table}")`).all().map((c) => c.name)); } catch { return new Set(); } };
  return {
    cols,
    has: (table, ...need) => { const c = cols(table); return c.size > 0 && need.every((n) => c.has(n)); },
    // One bad row must not stop the rest: iterate() and handle each row on its own.
    exec(sql) { try { db.exec(sql); return true; } catch { return false; } },
    // The statement is held until the last row: Node 22 may otherwise collect it halfway, and the remaining rows would be lost without a word.
    each(sql, fn) { let it; try { const st = db.prepare(sql); held.push(st); it = st.iterate(); } catch { return; } try { for (;;) { let step; try { step = it.next(); } catch { return; } if (step.done) return; try { fn(step.value); } catch {} } } finally { held.pop(); } },
  };
}

// ---------- OpenCode and Kilo CLI (Kilo is an OpenCode fork with the same message format) ----------
// Message JSON: tokens { input, output, reasoning, cache { read, write } }. input already leaves out cache; reasoning is reported apart from output, so it is added to output here.
// The same call can appear in the legacy storage/message files, the v1 message table, the v2 session_message table, a channel database,
// and in forked sessions that copy the parent's history with new row ids. All carry the same payload, so the key is a fingerprint of
// time, provider, model and the token numbers rather than a row id. Two different calls with identical numbers in the same millisecond
// would collapse into one; that undercounts, which is the safe side.
function opencodeRecord(id, d, fallbackTime) {
  if (!d || typeof d !== "object" || !d.tokens || typeof d.tokens !== "object") return null;
  const t = d.tokens, prov = d.providerID ?? d.model?.providerID, model = d.modelID ?? d.model?.id ?? d.model?.modelID;
  // OpenCode's claude-agent provider runs Claude Code, which writes the same turns to ~/.claude/projects; the Claude collector counts them there.
  if (String(prov ?? "").toLowerCase() === "claude-agent") return null;
  const input = num(t.input), out = num(t.output), reasoning = num(t.reasoning), cr = num(t.cache?.read), cw = num(t.cache?.write);
  // If a total is logged and already equals the four numbers, reasoning is inside output: do not add it twice.
  const inOutput = num(t.total) > 0 && num(t.total) === input + out + cr + cw;
  const created = d.time?.created ?? fallbackTime;
  return record(`${id}:${sha([toIso(created), String(prov ?? ""), String(model ?? ""), input, out, reasoning, cr, cw])}`, created, provider(prov), model, input, inOutput ? out : out + reasoning, cr, cw);
}

function opencodeLike({ id, label, name, envVar, dbEnv, extra }) {
  const roots = ({ home, env }) => { const set = envList(env, envVar); return set.length ? set : [path.join(dataHome(home, env), name)]; };
  const dbName = new RegExp(`^${name}(-[A-Za-z0-9._-]+)?\\.db$`);
  const dbs = (ctx) => {
    const out = [];
    for (const r of roots(ctx)) for (const f of list(r).sort()) if (dbName.test(f) && isFile(path.join(r, f))) out.push(path.join(r, f));
    // OPENCODE_DB points at one database file; a relative value is taken from the data folder.
    const pinned = dbEnv && ctx.env?.[dbEnv];
    if (pinned) out.push(path.isAbsolute(pinned) ? pinned : path.join(roots(ctx)[0], pinned));
    return uniq(out.filter(isFile));
  };
  const legacy = function* (ctx) { for (const r of roots(ctx)) yield* walk(path.join(r, "storage", "message"), /\.json$/); };
  return {
    id, label,
    files(ctx) { ctx = context(ctx); try { return [...dbs(ctx), ...legacy(ctx), ...(extra?.files(ctx) ?? [])]; } catch { return []; } },
    async *read(ctx) {
      ctx = context(ctx);
      const seen = new Set();
      const keep = (r) => (r && !seen.has(r.key) ? (seen.add(r.key), true) : false);
      let files = [];
      try { files = dbs(ctx); } catch {}
      for (const f of files) {
        const rows = query(f, (db, push) => {
          // v1: message(id, session_id, data). Rows with a role other than assistant carry no usage.
          if (db.has("message", "data")) db.each("SELECT data FROM message", ({ data }) => { const d = json(data); if (d && (!d.role || d.role === "assistant")) push(opencodeRecord(id, d)); });
          // v2: session_message(id, session_id, type, data[, time_created]). Completed compactions are real model calls with their own usage.
          if (db.has("session_message", "type", "data")) {
            const tc = db.cols("session_message").has("time_created") ? "time_created" : "NULL AS time_created";
            db.each(`SELECT type, data, ${tc} FROM session_message WHERE type IN ('assistant', 'compaction')`, (row) => {
              const d = json(row.data);
              if (!d || (row.type === "compaction" && d.status !== "completed")) return;
              push(opencodeRecord(id, d, row.time_created));
            });
          }
        });
        for (const r of rows) if (keep(r)) yield r;
      }
      try {
        for (const f of legacy(ctx)) { let d; try { d = JSON.parse(fs.readFileSync(f, "utf8")); } catch { continue; } if (d?.role && d.role !== "assistant") continue; const r = opencodeRecord(id, d); if (keep(r)) yield r; }
      } catch {}
      if (extra) for await (const r of extra.read(ctx)) if (keep(r)) yield r;
    },
  };
}

// ---------- Kilo Code VS Code extension: Cline-style task folders ----------
// tasks/<task id>/ui_messages.json holds "api_req_started" entries whose text is JSON { tokensIn, tokensOut, cacheReads, cacheWrites, apiProtocol }.
// The entry is rewritten in place as the call finishes, so the file holds the final numbers. tokensIn includes cache for calls since
// 2025-11-02 and for OpenAI-protocol calls before that, so cache is taken out of it there. Reasoning is not reported apart.
const GROSS_INPUT_FROM = Date.parse("2025-11-02T00:00:00Z");
const EDITORS = ["Code", "Code - Insiders", "VSCodium", "Cursor", "Windsurf"];
function vscodeTaskRoots({ home, env, platform }, ext) {
  const base = platform === "darwin" ? path.join(home, "Library", "Application Support")
    : platform === "win32" ? (env?.APPDATA || path.join(home, "AppData", "Roaming"))
    : (env?.XDG_CONFIG_HOME && path.isAbsolute(env.XDG_CONFIG_HOME) ? env.XDG_CONFIG_HOME : path.join(home, ".config"));
  const roots = EDITORS.map((e) => path.join(base, e, "User", "globalStorage", ext, "tasks"));
  roots.push(path.join(home, ".vscode-server", "data", "User", "globalStorage", ext, "tasks"));
  return uniq(roots.filter(isDir));
}
function vendorOf(model) {
  const [vendor, rest] = String(model ?? "").split("/");
  if (!rest) return null;
  if (vendor.toLowerCase() === "kilo-auto") return "kilo";
  return provider(vendor);
}
const kiloTasks = {
  files(ctx) { ctx = context(ctx); const out = []; for (const r of vscodeTaskRoots(ctx, "kilocode.kilo-code")) for (const f of walk(r, /^ui_messages\.json$/)) out.push(f); return out; },
  async *read(ctx) {
    for (const f of kiloTasks.files(ctx)) {
      let entries; try { entries = JSON.parse(fs.readFileSync(f, "utf8")); } catch { continue; }
      if (!Array.isArray(entries)) continue;
      const task = path.basename(path.dirname(f));
      // The history file can be large; it is read only for an entry that does not name its model, and at most once per task.
      let taskModel;
      const historyModel = () => {
        if (taskModel !== undefined) return taskModel;
        taskModel = null;
        try { const h = fs.readFileSync(path.join(path.dirname(f), "api_conversation_history.json"), "utf8"); const m = [...h.matchAll(/<model>\s*([^<]+?)\s*<\/model>/g)].pop(); taskModel = m?.[1] ?? null; } catch {}
        return taskModel;
      };
      for (const e of entries) {
        try {
          if (e?.type !== "say" || e.say !== "api_req_started") continue;
          const p = json(e.text); if (!p) continue;
          const time = toIso(e.ts); if (!time) continue;
          const cr = num(p.cacheReads), cw = num(p.cacheWrites), proto = String(p.apiProtocol ?? "").split("/").pop().toLowerCase();
          const gross = Date.parse(time) >= GROSS_INPUT_FROM || proto === "openai";
          const input = gross ? Math.max(0, num(p.tokensIn) - cr - cw) : num(p.tokensIn);
          const model = e.modelInfo?.modelId || historyModel() || "?";
          const prov = e.modelInfo?.providerId ? provider(e.modelInfo.providerId) : vendorOf(model) ?? (proto ? provider(proto) : "?");
          const r = record(`kilo:task:${task}:${time}`, time, prov, model, input, p.tokensOut, cr, cw);
          if (r) yield r;
        } catch {}
      }
    }
  },
};

// ---------- Goose ----------
// sessions.db keeps one running total per session (input, output, total; no cache split). Newer builds add usage_ledger with one dated row
// per call; those rows are yielded one by one and only the part of the session total they do not cover is yielded as a session record.
// That session record is dated by the session's last update, because the store has no per-call time for it.
// total - input - output is left out: neither reference knows whether it is reasoning or cache, so it is not counted.
function gooseDbs({ home, env, platform }) {
  if (env?.GOOSE_PATH_ROOT) return [path.join(env.GOOSE_PATH_ROOT, "data", "sessions", "sessions.db")].filter(isFile);
  const c = [path.join(dataHome(home, env), "goose", "sessions", "sessions.db"), path.join(home, ".local", "share", "goose", "sessions", "sessions.db"), path.join(home, ".local", "share", "Block", "goose", "sessions", "sessions.db")];
  if (platform === "darwin") c.push(path.join(home, "Library", "Application Support", "goose", "sessions", "sessions.db"), path.join(home, "Library", "Application Support", "Block", "goose", "sessions", "sessions.db"));
  if (platform === "win32") c.push(path.join(env?.APPDATA || path.join(home, "AppData", "Roaming"), "Block", "goose", "data", "sessions", "sessions.db"));
  return uniq(c.filter(isFile));
}
const goose = {
  id: "goose", label: "Goose",
  files(ctx) { try { return gooseDbs(context(ctx)); } catch { return []; } },
  async *read(ctx) {
    const seen = new Set();
    for (const f of goose.files(ctx)) {
      const rows = query(f, (db, push) => {
        const sc = db.cols("sessions");
        if (!sc.has("id")) return;
        const pick = (...names) => names.find((n) => sc.has(n));
        const col = (name, fallback = "NULL") => (name ? `"${name}"` : fallback);
        const sessions = new Map();
        db.each(`SELECT id, ${col(pick("model_config_json"))} AS cfg, ${col(pick("provider_name"))} AS prov, ${col(pick("updated_at"))} AS updated, ${col(pick("created_at"))} AS created,
          ${col(pick("accumulated_input_tokens", "input_tokens"), "0")} AS input, ${col(pick("accumulated_output_tokens", "output_tokens"), "0")} AS output,
          ${col(pick("input_tokens"), "0")} AS input2, ${col(pick("output_tokens"), "0")} AS output2 FROM sessions`, (s) => {
          sessions.set(String(s.id), { ...s, model: json(s.cfg)?.model_name?.trim?.() || null, input: s.input ?? s.input2, output: s.output ?? s.output2, all: [0, 0], dated: [0, 0] });
        });
        if (db.has("usage_ledger", "id", "session_id", "created_timestamp", "input_tokens", "output_tokens")) {
          const lc = db.cols("usage_ledger");
          db.each(`SELECT id, session_id, created_timestamp, ${lc.has("model") ? "model" : "NULL AS model"}, input_tokens, output_tokens, ${lc.has("cost_source") ? "cost_source" : "NULL AS cost_source"} FROM usage_ledger`, (l) => {
            const s = sessions.get(String(l.session_id)); if (!s) return;
            const i = num(l.input_tokens), o = num(l.output_tokens);
            s.all[0] += i; s.all[1] += o;
            // carried_forward rows restate earlier usage without a call of their own.
            if (!(Number(l.created_timestamp) > 0) || l.cost_source === "carried_forward") return;
            const model = String(l.model ?? "").trim() || s.model; if (!model) return;
            s.dated[0] += i; s.dated[1] += o;
            push(record(`goose:${s.id}:${l.id}`, l.created_timestamp, provider(s.prov), model, i, o, 0, 0));
          });
        }
        for (const s of sessions.values()) {
          if (!s.model) continue;
          const i = Math.max(num(s.input), s.all[0]) - s.dated[0], o = Math.max(num(s.output), s.all[1]) - s.dated[1];
          push(record(`goose:${s.id}`, s.updated ?? s.created, provider(s.prov), s.model, i, o, 0, 0));
        }
      });
      for (const r of rows) if (!seen.has(r.key)) { seen.add(r.key); yield r; }
    }
  },
};

// ---------- Hermes Agent ----------
// state.db keeps usage only as totals: per session, model and provider in session_model_usage, and per session in sessions for older builds
// or sessions with no usage rows. So one record per such total, dated by its last update (last_seen, else the session's last activity).
// input leaves out cache; reasoning_tokens is part of output_tokens, so output is taken as is.
function hermesDbs({ home, env }) {
  const homes = envList(env, "HERMES_HOME");
  // Native Windows keeps Hermes in %LOCALAPPDATA%\hermes. Only when HERMES_HOME is not set: a set one may be a profile kept apart on purpose.
  const roots = homes.length ? homes : [path.join(home, ".hermes"), ...(env?.LOCALAPPDATA ? [path.join(env.LOCALAPPDATA, "hermes")] : []), path.join(home, "AppData", "Local", "hermes")];
  const out = [];
  for (const r of roots) {
    out.push(path.join(r, "state.db"));
    // Named profiles live in <home>/profiles/<name>/state.db; a HERMES_HOME that already is a profile stays isolated.
    if (path.basename(path.dirname(path.resolve(r))) !== "profiles") for (const p of list(path.join(r, "profiles")).sort()) out.push(path.join(r, "profiles", p, "state.db"));
  }
  return uniq(out.filter(isFile));
}
const hermes = {
  id: "hermes", label: "Hermes Agent",
  files(ctx) { try { return hermesDbs(context(ctx)); } catch { return []; } },
  async *read(ctx) {
    const seen = new Set();
    for (const f of hermes.files(ctx)) {
      const rows = query(f, (db, push) => {
        const sc = db.cols("sessions");
        if (!sc.has("id")) return;
        // Columns are qualified because both tables share names such as input_tokens.
        const c = (set, n, fb = "NULL", t = "s") => (set.has(n) ? `${t}."${n}"` : fb);
        const when = ["last_activity_at", "ended_at", "started_at"].filter((n) => sc.has(n));
        const sessionTime = coalesce(when.map((n) => `s."${n}"`));
        const covered = new Set();
        if (db.has("session_model_usage", "session_id", "model", "input_tokens", "output_tokens")) {
          const uc = db.cols("session_model_usage");
          db.each(`SELECT u.session_id, u.model, ${c(uc, "billing_provider", "NULL", "u")} AS prov, ${c(uc, "task", "NULL", "u")} AS task, u.input_tokens, u.output_tokens,
            ${c(uc, "cache_read_tokens", "0", "u")} AS cr, ${c(uc, "cache_write_tokens", "0", "u")} AS cw, ${coalesce([...(uc.has("last_seen") ? ["u.last_seen"] : []), ...(when.length ? [sessionTime] : [])])} AS t
            FROM session_model_usage u LEFT JOIN sessions s ON s.id = u.session_id`, (u) => {
            if (!String(u.model ?? "").trim()) return;
            covered.add(String(u.session_id));
            push(record(`hermes:${u.session_id}:${u.model}:${u.prov ?? ""}:${u.task ?? ""}`, u.t, provider(u.prov), u.model, u.input_tokens, u.output_tokens, u.cr, u.cw));
          });
        }
        if (sc.has("input_tokens") && sc.has("output_tokens") && sc.has("model")) {
          db.each(`SELECT s.id, s.model, ${c(sc, "billing_provider")} AS prov, s.input_tokens, s.output_tokens, ${c(sc, "cache_read_tokens", "0")} AS cr, ${c(sc, "cache_write_tokens", "0")} AS cw, ${sessionTime} AS t FROM sessions s`, (s) => {
            if (covered.has(String(s.id)) || !String(s.model ?? "").trim()) return;
            push(record(`hermes:${s.id}`, s.t, provider(s.prov), s.model, s.input_tokens, s.output_tokens, s.cr, s.cw));
          });
        }
      });
      for (const r of rows) if (!seen.has(r.key)) { seen.add(r.key); yield r; }
    }
  },
};

// ---------- ZCode (Z.ai) ----------
// cli/db/db.sqlite has one model_usage row per call. input_tokens includes cache read and cache creation, so both are taken out of it.
// If computed_total_tokens shows a row whose input already leaves cache out, it is kept. output_tokens includes reasoning.
// Only rows with status "completed" count; running rows have no final numbers yet.
const zcodeProvider = (p, model) => {
  const s = String(p ?? "").trim().toLowerCase();
  if (!s) return /^glm[-/]/i.test(String(model ?? "")) ? "zai" : "?";
  if (/^(zai|z-ai|zhipu|zai-coding-plan)$|^(builtin|account):zai-/.test(s) || s === "builtin:zai-coding-plan") return "zai";
  // A custom provider is stored as a random id that says nothing about who served the call.
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s)) return "?";
  return provider(s.replace(/^(builtin|account):/, ""));
};
const zcode = {
  id: "zcode", label: "ZCode",
  files(ctx) {
    const { home, env } = context(ctx);
    try { const set = envList(env, "ZCODE_HOME"); return uniq((set.length ? set : [path.join(home, ".zcode")]).map((r) => path.join(r, "cli", "db", "db.sqlite")).filter(isFile)); } catch { return []; }
  },
  async *read(ctx) {
    const seen = new Set();
    for (const f of zcode.files(ctx)) {
      const rows = query(f, (db, push) => {
        if (!db.has("model_usage", "id", "model_id", "input_tokens", "output_tokens")) return;
        const mc = db.cols("model_usage");
        const c = (n, fb = "NULL") => (mc.has(n) ? `"${n}"` : fb);
        if (!mc.has("started_at") && !mc.has("completed_at")) return;
        db.each(`SELECT id, model_id, ${c("provider_id")} AS prov, ${c("status")} AS status, ${coalesce(["started_at", "completed_at"].filter((n) => mc.has(n)).map((n) => `"${n}"`))} AS t,
          input_tokens, output_tokens, ${c("reasoning_tokens", "0")} AS reasoning, ${c("cache_read_input_tokens", "0")} AS cr, ${c("cache_creation_input_tokens", "0")} AS cw, ${c("computed_total_tokens")} AS total FROM model_usage`, (u) => {
          if (mc.has("status") && u.status !== "completed") return;
          const i = num(u.input_tokens), o = num(u.output_tokens), r = num(u.reasoning), cr = num(u.cr), cw = num(u.cw), total = u.total === null ? null : num(u.total);
          const exclusive = total !== null && cr + cw > 0 && total !== i + o && total >= i + o + cr + cw;
          const input = exclusive ? i : Math.max(0, i - cr - cw);
          // In a cache-exclusive row whose total also lists reasoning on its own, reasoning was not in output.
          const output = exclusive && r > 0 && total === i + o + cr + cw + r ? o + r : o;
          push(record(`zcode:${u.id}`, u.t, zcodeProvider(u.prov, u.model_id), u.model_id, input, output, cr, cw));
        });
      });
      for (const r of rows) if (!seen.has(r.key)) { seen.add(r.key); yield r; }
    }
  },
};

// ---------- OpenClaw store (read by the openclaw adapter in agents-files.mjs) ----------
// OpenClaw 2026.9+ keeps live sessions in <root>/agents/<agentId>/agent/openclaw-agent.sqlite, table transcript_events, one event per
// row as event_json text or as a zstd blob (event_zstd, event_utf8_bytes). Deleted and reset sessions can stay in session_transcript_archives
// as a JSONL blob. The events have the same shape as the JSONL lines, so this returns them as text and agents-files.mjs parses both alike:
// [{ session, model, provider, events: [{ text, time }] }], time being the row's created_at. Zstd rows are skipped when this Node has no
// zlib.zstdDecompressSync (undercount). Without node:sqlite the result is [] and the JSONL files are still read.
const MAX_EVENT_BYTES = 4 * 1024 * 1024, MAX_ARCHIVE_BYTES = 256 * 1024 * 1024;
const zstd = (buf, size) => {
  if (typeof zlib.zstdDecompressSync !== "function") return null;
  try { return zlib.zstdDecompressSync(buf, { maxOutputLength: size }); } catch { return null; }
};
function archiveLines(text) {
  // Archives may keep a record over several physical lines: join lines until they parse.
  const out = [];
  let buf = "";
  for (const line of text.split(/\r?\n/)) {
    buf = buf ? `${buf}\n${line}` : line;
    if (!buf.trim()) { buf = ""; continue; }
    try { JSON.parse(buf); out.push(buf); buf = ""; } catch { if (buf.length > MAX_EVENT_BYTES) buf = ""; }
  }
  return out;
}
export function openclawStore(file) {
  return query(file, (db, push) => {
    // One read snapshot, so an event that moves from the live table into an archive during the read is not lost.
    const tx = db.exec("BEGIN");
    try {
      const ec = db.cols("transcript_events");
      if (ec.has("session_id") && ec.has("event_json")) {
        const blob = ec.has("event_zstd") && ec.has("event_utf8_bytes");
        const join = db.has("session_windows", "session_id", "model_provider", "model") ? "LEFT JOIN session_windows s ON s.session_id = e.session_id"
          : db.has("sessions", "session_id", "model_provider", "model") ? "LEFT JOIN sessions s ON s.session_id = e.session_id" : "";
        let unit;
        db.each(`SELECT e.session_id AS sid, e.event_json AS j, ${ec.has("created_at") ? "e.created_at" : "NULL"} AS t,
            ${blob ? "e.event_zstd AS z, e.event_utf8_bytes AS n" : "NULL AS z, NULL AS n"}, ${join ? "s.model_provider AS sp, s.model AS sm" : "NULL AS sp, NULL AS sm"}
          FROM transcript_events e ${join}
          WHERE e.event_json IS NULL OR instr(e.event_json, '"usage"') > 0 OR instr(e.event_json, '"model_change"') > 0 OR instr(e.event_json, '"model-snapshot"') > 0
          ORDER BY e.session_id, ${ec.has("seq") ? "e.seq" : "e.rowid"}`, (row) => {
          let text = typeof row.j === "string" ? row.j : null;
          if (text === null && row.z instanceof Uint8Array) {
            const n = Number(row.n);
            if (!(n > 0 && n <= MAX_EVENT_BYTES) || row.z.length > MAX_EVENT_BYTES) return;
            const out = zstd(row.z, n);
            if (!out || out.length !== n) return;
            text = out.toString("utf8");
          }
          if (text === null) return;
          const sid = String(row.sid ?? "");
          if (!unit || unit.session !== sid) push((unit = { session: sid, model: row.sm ?? null, provider: row.sp ?? null, events: [] }));
          unit.events.push({ text, time: row.t ?? null });
        });
      }
      if (db.has("session_transcript_archives", "session_id", "encoding", "archive_blob", "archive_sha256")) {
        const ac = db.cols("session_transcript_archives");
        db.each(`SELECT session_id AS sid, encoding AS enc, archive_blob AS b, archive_sha256 AS h, ${ac.has("created_at") ? "created_at" : "NULL"} AS t
          FROM session_transcript_archives ORDER BY session_id${ac.has("generation") ? ", generation" : ""}`, (row) => {
          if (!(row.b instanceof Uint8Array) || row.b.length > MAX_ARCHIVE_BYTES) return;
          // A blob that does not match its own digest is damaged; skip it rather than guess.
          if (crypto.createHash("sha256").update(row.b).digest("hex") !== String(row.h ?? "").toLowerCase()) return;
          const raw = row.enc === "identity" ? Buffer.from(row.b) : row.enc === "zstd" ? zstd(row.b, MAX_ARCHIVE_BYTES) : null;
          if (!raw) return;
          push({ session: String(row.sid ?? ""), model: null, provider: null, events: archiveLines(raw.toString("utf8")).map((text) => ({ text, time: row.t ?? null })) });
        });
      }
    } finally { if (tx) db.exec("ROLLBACK"); }
  });
}

export const AGENTS = [
  opencodeLike({ id: "opencode", label: "OpenCode", name: "opencode", envVar: "OPENCODE_DATA_DIR", dbEnv: "OPENCODE_DB" }),
  opencodeLike({ id: "kilo", label: "Kilo", name: "kilo", envVar: "KILO_DATA_DIR", extra: kiloTasks }),
  goose,
  hermes,
  zcode,
];
