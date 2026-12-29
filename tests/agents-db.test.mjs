// Synthetic databases and files only: every id, path and number below is made up.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { AGENTS, toIso, provider } from "../scripts/agents-db.mjs";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ai-recap-db-"));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let n = 0;
const newHome = () => { const h = path.join(tmp, `home${++n}`); fs.mkdirSync(h, { recursive: true }); return h; };
const agent = (id) => AGENTS.find((a) => a.id === id);
const read = async (id, ctx) => { const out = []; for await (const r of agent(id).read({ env: {}, platform: "linux", ...ctx })) out.push(r); return out; };
const sum = (rs) => rs.reduce((a, r) => ({ input: a.input + r.input, output: a.output + r.output, cacheRead: a.cacheRead + r.cacheRead, cacheWrite: a.cacheWrite + r.cacheWrite }), { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
const pick = (r) => ({ input: r.input, output: r.output, cacheRead: r.cacheRead, cacheWrite: r.cacheWrite });
function makeDb(file, sql, rows = []) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(sql);
  for (const [q, ...args] of rows) db.prepare(q).run(...args);
  db.close();
}
const digest = (f) => crypto.createHash("sha1").update(fs.readFileSync(f)).digest("hex");

const T1 = Date.parse("2026-03-01T10:00:00Z"), T2 = Date.parse("2026-03-02T11:00:00Z"), T3 = Date.parse("2026-03-03T12:00:00Z");
const v1 = (created, tokens, extra = {}) => JSON.stringify({ role: "assistant", modelID: "claude-sonnet-4", providerID: "anthropic", time: { created }, tokens, ...extra });

test("interface: every agent has id, label, files and read", () => {
  assert.deepEqual(AGENTS.map((a) => a.id), ["opencode", "kilo", "goose", "hermes", "zcode"]);
  for (const a of AGENTS) {
    assert.match(a.id, /^[a-z]+$/);
    assert.equal(typeof a.label, "string");
    assert.equal(typeof a.files, "function");
    assert.equal(typeof a.read, "function");
  }
});

test("missing folders give no files and no records", async () => {
  const home = path.join(tmp, "does-not-exist");
  for (const a of AGENTS) {
    for (const platform of ["linux", "darwin", "win32"]) {
      assert.deepEqual(a.files({ home, env: {}, platform }), []);
      assert.deepEqual(await read(a.id, { home, platform }), []);
    }
  }
});

test("helpers: times and provider ids", () => {
  assert.equal(toIso(1772359200), "2026-03-01T10:00:00.000Z");
  assert.equal(toIso(1772359200000), "2026-03-01T10:00:00.000Z");
  assert.equal(toIso("2026-03-01 10:00:00"), "2026-03-01T10:00:00.000Z");
  assert.equal(toIso("nonsense"), null);
  assert.equal(toIso(0), null);
  assert.equal(provider("X-AI"), "xai");
  assert.equal(provider("google-vertex"), "google");
  assert.equal(provider("openai-codex"), "openai-codex");
  assert.equal(provider(""), "?");
});

test("opencode: v1 fork copy, legacy file overlap, channel database, v2, claude-agent mirror", async () => {
  const home = newHome();
  const root = path.join(home, ".local", "share", "opencode");
  const a = v1(T1, { input: 100, output: 50, reasoning: 5, cache: { read: 1000, write: 20 } });
  const b = v1(T2, { input: 7, output: 3, reasoning: 0, cache: { read: 0, write: 0 } });
  makeDb(path.join(root, "opencode.db"), "CREATE TABLE message (id TEXT PRIMARY KEY, session_id TEXT, data TEXT); CREATE TABLE session_message (id TEXT PRIMARY KEY, session_id TEXT, type TEXT, data TEXT, time_created INTEGER, seq INTEGER);", [
    ["INSERT INTO message VALUES (?, ?, ?)", "msg_a", "ses_root", a],
    // A fork copies the parent's history into a new session with new row ids.
    ["INSERT INTO message VALUES (?, ?, ?)", "msg_a_copy", "ses_fork", a],
    ["INSERT INTO message VALUES (?, ?, ?)", "msg_b", "ses_fork", b],
    ["INSERT INTO message VALUES (?, ?, ?)", "msg_user", "ses_root", JSON.stringify({ role: "user", time: { created: T1 } })],
    ["INSERT INTO message VALUES (?, ?, ?)", "msg_bad", "ses_root", "{not json"],
    // v2 assistant turn: model nested, reasoning apart from output.
    ["INSERT INTO session_message VALUES (?, ?, ?, ?, ?, ?)", "sm_1", "ses_v2", "assistant", JSON.stringify({ time: { created: T3 }, model: { id: "gpt-5", providerID: "openai" }, tokens: { input: 40, output: 10, reasoning: 30, cache: { read: 200, write: 0 } } }), T3, 1],
    ["INSERT INTO session_message VALUES (?, ?, ?, ?, ?, ?)", "sm_1_copy", "ses_v2_fork", "assistant", JSON.stringify({ time: { created: T3 }, model: { id: "gpt-5", providerID: "openai" }, tokens: { input: 40, output: 10, reasoning: 30, cache: { read: 200, write: 0 } } }), T3, 1],
    ["INSERT INTO session_message VALUES (?, ?, ?, ?, ?, ?)", "sm_c", "ses_v2", "compaction", JSON.stringify({ status: "completed", model: { id: "gpt-5", providerID: "openai" }, tokens: { input: 9, output: 1, cache: { read: 0, write: 0 } } }), T3 + 1000, 2],
    ["INSERT INTO session_message VALUES (?, ?, ?, ?, ?, ?)", "sm_run", "ses_v2", "compaction", JSON.stringify({ status: "running", model: { id: "gpt-5", providerID: "openai" }, tokens: { input: 999, output: 999 } }), T3 + 2000, 3],
    // Mirrored from Claude Code: counted by the Claude collector, not here.
    ["INSERT INTO session_message VALUES (?, ?, ?, ?, ?, ?)", "sm_mirror", "ses_v2", "assistant", JSON.stringify({ time: { created: T3 + 5000 }, model: { id: "opus", providerID: "claude-agent" }, tokens: { input: 5000, output: 5000, cache: { read: 0, write: 0 } } }), T3 + 5000, 4],
    ["INSERT INTO session_message VALUES (?, ?, ?, ?, ?, ?)", "sm_user", "ses_v2", "user", JSON.stringify({ tokens: { input: 1 } }), T3, 5],
  ]);
  // The same call again in a channel database.
  makeDb(path.join(root, "opencode-beta.db"), "CREATE TABLE message (id TEXT PRIMARY KEY, session_id TEXT, data TEXT);", [["INSERT INTO message VALUES (?, ?, ?)", "msg_b", "ses_fork", b]]);
  // Legacy files: one duplicates msg_a (ids live in the file, not in the database payload), one exists only here.
  const legacy = path.join(root, "storage", "message", "ses_root");
  fs.mkdirSync(legacy, { recursive: true });
  fs.writeFileSync(path.join(legacy, "msg_a.json"), JSON.stringify({ id: "msg_a", sessionID: "ses_root", ...JSON.parse(a) }));
  fs.writeFileSync(path.join(legacy, "msg_old.json"), JSON.stringify({ id: "msg_old", sessionID: "ses_root", role: "assistant", modelID: "gemini-2.5-pro", providerID: "google", time: { created: T1 - 86400000 }, tokens: { input: 11, output: 2, reasoning: 1, cache: { read: 0, write: 0 } } }));
  fs.writeFileSync(path.join(legacy, "broken.json"), "{");

  const rs = await read("opencode", { home });
  assert.equal(rs.length, 5);
  assert.deepEqual(sum(rs), { input: 100 + 7 + 40 + 9 + 11, output: 55 + 3 + 40 + 1 + 3, cacheRead: 1200, cacheWrite: 20 });
  const first = rs.find((r) => r.time === new Date(T1).toISOString());
  assert.deepEqual(pick(first), { input: 100, output: 55, cacheRead: 1000, cacheWrite: 20 });
  assert.equal(first.provider, "anthropic");
  assert.equal(first.model, "claude-sonnet-4");
  assert.ok(rs.every((r) => r.key.startsWith("opencode:")));
  assert.equal(new Set(rs.map((r) => r.key)).size, rs.length);
  assert.ok(!rs.some((r) => r.provider === "claude-agent"));
  assert.ok(agent("opencode").files({ home, env: {}, platform: "linux" }).some((f) => f.endsWith("opencode-beta.db")));
});

test("opencode: the same call keeps the same key in the database and in a legacy file", async () => {
  const home = newHome(), root = path.join(home, "data");
  const a = v1(T1, { input: 1, output: 2, reasoning: 0, cache: { read: 3, write: 4 } });
  makeDb(path.join(root, "opencode.db"), "CREATE TABLE message (id TEXT, session_id TEXT, data TEXT);", [["INSERT INTO message VALUES (?, ?, ?)", "m1", "s1", a]]);
  const dbOnly = await read("opencode", { home, env: { OPENCODE_DATA_DIR: root } });
  fs.rmSync(path.join(root, "opencode.db"));
  fs.mkdirSync(path.join(root, "storage", "message", "s1"), { recursive: true });
  fs.writeFileSync(path.join(root, "storage", "message", "s1", "m1.json"), JSON.stringify({ id: "m1", sessionID: "s1", ...JSON.parse(a) }));
  const fileOnly = await read("opencode", { home, env: { OPENCODE_DATA_DIR: root } });
  assert.equal(dbOnly.length, 1);
  assert.deepEqual(fileOnly, dbOnly);
});

test("opencode: XDG_DATA_HOME and OPENCODE_DB are honoured, total guard keeps reasoning from counting twice", async () => {
  const home = newHome(), xdg = path.join(home, "xdg"), pinned = path.join(home, "elsewhere", "custom.db");
  makeDb(path.join(xdg, "opencode", "opencode.db"), "CREATE TABLE message (id TEXT, session_id TEXT, data TEXT);", [["INSERT INTO message VALUES (?, ?, ?)", "m1", "s1", v1(T1, { input: 10, output: 20, reasoning: 5, total: 30, cache: { read: 0, write: 0 } })]]);
  makeDb(pinned, "CREATE TABLE message (id TEXT, session_id TEXT, data TEXT);", [["INSERT INTO message VALUES (?, ?, ?)", "m2", "s2", v1(T2, { input: 1, output: 1, reasoning: 0, cache: { read: 0, write: 0 } })]]);
  const rs = await read("opencode", { home, env: { XDG_DATA_HOME: xdg, OPENCODE_DB: pinned } });
  assert.equal(rs.length, 2);
  assert.deepEqual(pick(rs[0]), { input: 10, output: 20, cacheRead: 0, cacheWrite: 0 });
});

test("opencode: missing table or column, corrupt database and a store in use (WAL)", async () => {
  const home = newHome(), root = path.join(home, ".local", "share", "opencode");
  // No data column: skipped without error.
  makeDb(path.join(root, "opencode.db"), "CREATE TABLE message (id TEXT, session_id TEXT); CREATE TABLE session_message (id TEXT, session_id TEXT); INSERT INTO message VALUES ('m', 's');");
  // Not a database at all.
  fs.writeFileSync(path.join(root, "opencode-broken.db"), Buffer.alloc(4096, 7));
  // A database that another process holds open in WAL mode.
  const live = path.join(root, "opencode-live.db");
  const writer = new DatabaseSync(live);
  writer.exec("PRAGMA journal_mode=WAL; CREATE TABLE message (id TEXT, session_id TEXT, data TEXT);");
  writer.prepare("INSERT INTO message VALUES (?, ?, ?)").run("m9", "s9", v1(T2, { input: 5, output: 6, reasoning: 0, cache: { read: 7, write: 8 } }));
  try {
    const rs = await read("opencode", { home });
    assert.equal(rs.length, 1);
    assert.deepEqual(pick(rs[0]), { input: 5, output: 6, cacheRead: 7, cacheWrite: 8 });
  } finally { writer.close(); }
});

test("databases are opened read-only and left unchanged", async () => {
  const home = newHome(), file = path.join(home, ".local", "share", "opencode", "opencode.db");
  makeDb(file, "CREATE TABLE message (id TEXT, session_id TEXT, data TEXT);", [["INSERT INTO message VALUES (?, ?, ?)", "m1", "s1", v1(T1, { input: 1, output: 1, cache: { read: 0, write: 0 } })]]);
  const before = digest(file), names = fs.readdirSync(path.dirname(file)).sort();
  assert.equal((await read("opencode", { home })).length, 1);
  assert.equal(digest(file), before);
  assert.deepEqual(fs.readdirSync(path.dirname(file)).sort(), names);
  fs.rmSync(file); // fails on Windows if a handle were left open
});

test("kilo: CLI database and VS Code task files", async () => {
  const home = newHome();
  makeDb(path.join(home, ".local", "share", "kilo", "kilo.db"), "CREATE TABLE message (id TEXT PRIMARY KEY, session_id TEXT, data TEXT);", [
    ["INSERT INTO message VALUES (?, ?, ?)", "r1", "s1", JSON.stringify({ id: "msg-1", role: "assistant", providerID: "kilo", modelID: "minimax/m2.5", time: { created: T1 }, tokens: { input: 1200, output: 300, reasoning: 40, cache: { read: 75, write: 25 } } })],
    ["INSERT INTO message VALUES (?, ?, ?)", "r2", "s1", JSON.stringify({ role: "assistant", providerID: "anthropic", modelID: "claude-sonnet-4", time: { created: T2 }, tokens: { input: 10, output: 5, cache: { read: 0, write: 0 } } })],
  ]);
  const task = path.join(home, "Library", "Application Support", "Code", "User", "globalStorage", "kilocode.kilo-code", "tasks", "task-1");
  fs.mkdirSync(task, { recursive: true });
  fs.writeFileSync(path.join(task, "ui_messages.json"), JSON.stringify([
    { type: "say", say: "api_req_started", ts: "2026-02-18T12:00:00Z", text: JSON.stringify({ tokensIn: 40, tokensOut: 15, cacheReads: 7, cacheWrites: 3, apiProtocol: "anthropic" }) },
    // Before 2025-11-02 an Anthropic-protocol tokensIn leaves cache out.
    { type: "say", say: "api_req_started", ts: Date.parse("2025-06-01T00:00:00Z"), text: JSON.stringify({ tokensIn: 40, tokensOut: 15, cacheReads: 7, cacheWrites: 3, apiProtocol: "anthropic" }) },
    { type: "say", say: "text", ts: "2026-02-18T12:00:01Z", text: "hello" },
    { type: "say", say: "api_req_started", ts: "2026-02-18T12:00:02Z", text: "{broken" },
  ]));
  fs.writeFileSync(path.join(task, "api_conversation_history.json"), "<environment_details>\n<model>anthropic/claude-sonnet-4</model>\n</environment_details>");

  const rs = await read("kilo", { home, platform: "darwin" });
  assert.equal(rs.length, 4, rs.map((r) => r.key).join(" "));
  const byTime = Object.fromEntries(rs.map((r) => [r.time, r]));
  assert.deepEqual(pick(byTime[new Date(T1).toISOString()]), { input: 1200, output: 340, cacheRead: 75, cacheWrite: 25 });
  assert.equal(byTime[new Date(T1).toISOString()].provider, "kilo");
  assert.deepEqual(pick(byTime["2026-02-18T12:00:00.000Z"]), { input: 30, output: 15, cacheRead: 7, cacheWrite: 3 });
  assert.equal(byTime["2026-02-18T12:00:00.000Z"].provider, "anthropic");
  assert.equal(byTime["2026-02-18T12:00:00.000Z"].model, "anthropic/claude-sonnet-4");
  assert.deepEqual(pick(byTime["2025-06-01T00:00:00.000Z"]), { input: 40, output: 15, cacheRead: 7, cacheWrite: 3 });
  assert.ok(rs.every((r) => r.key.startsWith("kilo:")));
  // On Linux the VS Code folder is somewhere else, so only the CLI database is found.
  assert.equal((await read("kilo", { home, platform: "linux" })).length, 2);
});

test("goose: dated ledger rows plus the rest of the session total", async () => {
  const home = newHome(), root = path.join(home, "goose-root");
  makeDb(path.join(root, "data", "sessions", "sessions.db"), `
    CREATE TABLE sessions (id TEXT PRIMARY KEY, model_config_json TEXT, provider_name TEXT, created_at TEXT, updated_at TEXT,
      total_tokens INTEGER, input_tokens INTEGER, output_tokens INTEGER, accumulated_total_tokens INTEGER, accumulated_input_tokens INTEGER, accumulated_output_tokens INTEGER);
    CREATE TABLE usage_ledger (id INTEGER PRIMARY KEY, session_id TEXT, created_timestamp INTEGER, model TEXT, input_tokens INTEGER, output_tokens INTEGER, total_tokens INTEGER, cost_source TEXT);`, [
    ["INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", "g1", '{"model_name":"claude-sonnet-4"}', "anthropic", "2026-04-01 08:00:00", "2026-04-02 09:00:00", 1600, 1000, 500, 1600, 1000, 500],
    ["INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", "g2", '{"model_name":"gpt-5"}', "openai", "2026-05-01 08:00:00", null, 30, 20, 10, null, null, null],
    ["INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", "g3", null, "openai", "2026-05-01 08:00:00", null, 30, 20, 10, null, null, null],
    ["INSERT INTO usage_ledger VALUES (?, ?, ?, ?, ?, ?, ?, ?)", 1, "g1", Date.parse("2026-04-01T08:30:00Z") / 1000, "claude-sonnet-4", 300, 100, 400, null],
    ["INSERT INTO usage_ledger VALUES (?, ?, ?, ?, ?, ?, ?, ?)", 2, "g1", Date.parse("2026-04-01T08:40:00Z") / 1000, null, 50, 0, 50, "carried_forward"],
  ]);
  const rs = await read("goose", { home, env: { GOOSE_PATH_ROOT: root } });
  assert.equal(rs.length, 3);
  const by = Object.fromEntries(rs.map((r) => [r.key, r]));
  assert.deepEqual(pick(by["goose:g1:1"]), { input: 300, output: 100, cacheRead: 0, cacheWrite: 0 });
  assert.equal(by["goose:g1:1"].time, "2026-04-01T08:30:00.000Z");
  assert.deepEqual(pick(by["goose:g1"]), { input: 700, output: 400, cacheRead: 0, cacheWrite: 0 });
  assert.equal(by["goose:g1"].time, "2026-04-02T09:00:00.000Z");
  assert.deepEqual(pick(by["goose:g2"]), { input: 20, output: 10, cacheRead: 0, cacheWrite: 0 });
  assert.equal(by["goose:g2"].time, "2026-05-01T08:00:00.000Z");
  assert.equal(by["goose:g2"].provider, "openai");
});

test("goose: an old sessions table without ledger or accumulated columns", async () => {
  const home = newHome();
  makeDb(path.join(home, ".local", "share", "goose", "sessions", "sessions.db"), "CREATE TABLE sessions (id TEXT, model_config_json TEXT, created_at TEXT, input_tokens INTEGER, output_tokens INTEGER);", [
    ["INSERT INTO sessions VALUES (?, ?, ?, ?, ?)", "old", '{"model_name":"qwen3"}', "2026-01-05T10:00:00Z", 40, 4],
  ]);
  const rs = await read("goose", { home });
  assert.equal(rs.length, 1);
  assert.deepEqual(pick(rs[0]), { input: 40, output: 4, cacheRead: 0, cacheWrite: 0 });
  assert.equal(rs[0].provider, "?");
});

const HERMES_SQL = `
  CREATE TABLE sessions (id TEXT PRIMARY KEY, model TEXT, billing_provider TEXT, started_at REAL, ended_at REAL, last_activity_at REAL,
    input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER, cache_write_tokens INTEGER, reasoning_tokens INTEGER, actual_cost_usd REAL);
  CREATE TABLE session_model_usage (session_id TEXT, model TEXT, billing_provider TEXT, task TEXT, input_tokens INTEGER, output_tokens INTEGER,
    cache_read_tokens INTEGER, cache_write_tokens INTEGER, reasoning_tokens INTEGER, first_seen REAL, last_seen REAL);`;

test("hermes: per-model totals, session totals for the rest, profiles and cost-only sessions", async () => {
  const home = newHome(), hh = path.join(home, ".hermes");
  const s = (iso) => Date.parse(iso) / 1000;
  makeDb(path.join(hh, "state.db"), HERMES_SQL, [
    ["INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", "h1", "gpt-5", "openrouter", s("2026-06-01T00:00:00Z"), null, s("2026-06-03T00:00:00Z"), 999, 999, 999, 999, 0, null],
    ["INSERT INTO session_model_usage VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", "h1", "gpt-5", "openrouter", "main", 100, 60, 400, 0, 20, s("2026-06-01T00:00:00Z"), s("2026-06-02T00:00:00Z")],
    ["INSERT INTO session_model_usage VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", "h1", "claude-haiku-4.5", "anthropic", "compress", 30, 5, 0, 10, 0, null, null],
    ["INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", "h2", "kimi-k2", "", s("2026-07-01T00:00:00Z"), s("2026-07-01T05:00:00Z"), null, 8, 2, 1, 0, 0, null],
    // Cost without tokens is left out.
    ["INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", "h3", "gpt-5", "openai", s("2026-07-01T00:00:00Z"), null, null, 0, 0, 0, 0, 0, 1.5],
  ]);
  makeDb(path.join(hh, "profiles", "work", "state.db"), HERMES_SQL, [
    ["INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", "p1", "gemini-2.5-pro", "gemini", s("2026-08-01T00:00:00Z"), null, null, 3, 4, 5, 6, 0, null],
  ]);
  const rs = await read("hermes", { home });
  assert.equal(rs.length, 4, rs.map((r) => r.key).join(" "));
  const by = Object.fromEntries(rs.map((r) => [r.key, r]));
  // reasoning (20) is already part of output (60).
  assert.deepEqual(pick(by["hermes:h1:gpt-5:openrouter:main"]), { input: 100, output: 60, cacheRead: 400, cacheWrite: 0 });
  assert.equal(by["hermes:h1:gpt-5:openrouter:main"].time, "2026-06-02T00:00:00.000Z");
  assert.deepEqual(pick(by["hermes:h1:claude-haiku-4.5:anthropic:compress"]), { input: 30, output: 5, cacheRead: 0, cacheWrite: 10 });
  assert.equal(by["hermes:h1:claude-haiku-4.5:anthropic:compress"].time, "2026-06-03T00:00:00.000Z");
  assert.deepEqual(pick(by["hermes:h2"]), { input: 8, output: 2, cacheRead: 1, cacheWrite: 0 });
  assert.equal(by["hermes:h2"].time, "2026-07-01T05:00:00.000Z");
  assert.equal(by["hermes:h2"].provider, "?");
  assert.deepEqual(pick(by["hermes:p1"]), { input: 3, output: 4, cacheRead: 5, cacheWrite: 6 });
  assert.equal(by["hermes:p1"].provider, "google");
});

test("hermes: an empty state.db and HERMES_HOME", async () => {
  const home = newHome(), hh = path.join(home, "custom-hermes");
  makeDb(path.join(hh, "state.db"), HERMES_SQL);
  assert.equal(agent("hermes").files({ home, env: { HERMES_HOME: hh }, platform: "linux" }).length, 1);
  assert.deepEqual(await read("hermes", { home, env: { HERMES_HOME: hh } }), []);
});

test("zcode: completed rows only, cache taken out of inclusive input", async () => {
  const home = newHome();
  makeDb(path.join(home, ".zcode", "cli", "db", "db.sqlite"), `
    CREATE TABLE model_usage (id TEXT PRIMARY KEY, session_id TEXT, model_id TEXT, provider_id TEXT, status TEXT, started_at INTEGER, completed_at INTEGER,
      input_tokens INTEGER, output_tokens INTEGER, reasoning_tokens INTEGER, cache_read_input_tokens INTEGER, cache_creation_input_tokens INTEGER, computed_total_tokens INTEGER);
    CREATE TABLE session (id TEXT PRIMARY KEY, directory TEXT);`, [
    ["INSERT INTO model_usage VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", "u1", "s1", "glm-5", "builtin:zai-coding-plan", "completed", T1, T1 + 500, 1000, 200, 50, 600, 100, 1200],
    ["INSERT INTO model_usage VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", "u2", "s1", "glm-5", null, "completed", T2, null, 300, 20, 0, 100, 0, null],
    // Already cache-exclusive: the total lists cache apart.
    ["INSERT INTO model_usage VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", "u3", "s1", "my-model", "3f2b6c1a-0000-4000-8000-000000000001", "completed", T3, null, 10, 5, 0, 20, 0, 35],
    ["INSERT INTO model_usage VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", "u4", "s1", "glm-5", "zai", "running", T3, null, 999, 999, 0, 0, 0, null],
  ]);
  const rs = await read("zcode", { home });
  assert.equal(rs.length, 3);
  const by = Object.fromEntries(rs.map((r) => [r.key, r]));
  assert.deepEqual(pick(by["zcode:u1"]), { input: 300, output: 200, cacheRead: 600, cacheWrite: 100 });
  assert.equal(by["zcode:u1"].provider, "zai");
  assert.deepEqual(pick(by["zcode:u2"]), { input: 200, output: 20, cacheRead: 100, cacheWrite: 0 });
  assert.equal(by["zcode:u2"].provider, "zai");
  assert.deepEqual(pick(by["zcode:u3"]), { input: 10, output: 5, cacheRead: 20, cacheWrite: 0 });
  assert.equal(by["zcode:u3"].provider, "?");
});

test("zcode: a table missing required columns yields nothing", async () => {
  const home = newHome();
  makeDb(path.join(home, "z", "cli", "db", "db.sqlite"), "CREATE TABLE model_usage (id TEXT, model_id TEXT, started_at INTEGER); INSERT INTO model_usage VALUES ('x', 'glm-5', 1);");
  assert.deepEqual(await read("zcode", { home, env: { ZCODE_HOME: path.join(home, "z") } }), []);
});

// ---------- Regression tests for the review findings F4, F5, F9 and F10 ----------
test("F4 hermes and zcode: a table with a single time column still yields its rows (no one-argument COALESCE)", async () => {
  const home = newHome();
  const s = Date.parse("2026-06-01T00:00:00Z") / 1000;
  makeDb(path.join(home, ".hermes", "state.db"), "CREATE TABLE sessions (id TEXT PRIMARY KEY, model TEXT, billing_provider TEXT, started_at REAL, input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER, cache_write_tokens INTEGER);", [
    ["INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?, ?, ?)", "h1", "claude-sonnet-4", "anthropic", s, 1200, 300, 50, 20],
  ]);
  const hs = await read("hermes", { home });
  assert.deepEqual(hs.map((r) => [r.key, r.time, ...Object.values(pick(r))]), [["hermes:h1", "2026-06-01T00:00:00.000Z", 1200, 300, 50, 20]]);
  // session_model_usage without last_seen, joined to sessions with one time column.
  const home2 = newHome();
  makeDb(path.join(home2, ".hermes", "state.db"), `CREATE TABLE sessions (id TEXT PRIMARY KEY, started_at REAL);
    CREATE TABLE session_model_usage (session_id TEXT, model TEXT, input_tokens INTEGER, output_tokens INTEGER);`, [
    ["INSERT INTO sessions VALUES (?, ?)", "h2", s], ["INSERT INTO session_model_usage VALUES (?, ?, ?, ?)", "h2", "gpt-5", 7, 3],
  ]);
  assert.deepEqual((await read("hermes", { home: home2 })).map((r) => [r.key, r.time, r.input, r.output]), [["hermes:h2:gpt-5::", "2026-06-01T00:00:00.000Z", 7, 3]]);

  const home3 = newHome();
  makeDb(path.join(home3, ".zcode", "cli", "db", "db.sqlite"), "CREATE TABLE model_usage (id TEXT, model_id TEXT, status TEXT, started_at INTEGER, input_tokens INTEGER, output_tokens INTEGER, cache_read_input_tokens INTEGER, cache_creation_input_tokens INTEGER);", [
    ["INSERT INTO model_usage VALUES (?, ?, ?, ?, ?, ?, ?, ?)", "z1", "glm-5", "completed", T1, 100, 10, 15, 25],
  ]);
  assert.deepEqual((await read("zcode", { home: home3 })).map((r) => [r.key, r.time, ...Object.values(pick(r))]), [["zcode:z1", new Date(T1).toISOString(), 60, 10, 15, 25]]);
});

test("F5 hermes: native Windows %LOCALAPPDATA%\\hermes and <home>/AppData/Local/hermes, unless HERMES_HOME is set", async () => {
  const home = newHome(), local = path.join(newHome(), "Local");
  const row = (id) => [["INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", id, "gpt-5", "openai", 1780000000, null, null, 5, 1, 0, 0, 0, null]];
  makeDb(path.join(local, "hermes", "state.db"), HERMES_SQL, row("w1"));
  makeDb(path.join(home, "AppData", "Local", "hermes", "state.db"), HERMES_SQL, row("w2"));
  const keys = (await read("hermes", { home, env: { LOCALAPPDATA: local }, platform: "win32" })).map((r) => r.key).sort();
  assert.deepEqual(keys, ["hermes:w1", "hermes:w2"]);
  // The same folder reached twice counts once.
  assert.equal((await read("hermes", { home, env: { LOCALAPPDATA: path.join(home, "AppData", "Local") }, platform: "win32" })).length, 1);
  const set = newHome();
  makeDb(path.join(set, "state.db"), HERMES_SQL);
  assert.deepEqual(await read("hermes", { home, env: { HERMES_HOME: set, LOCALAPPDATA: local }, platform: "win32" }), []);
});

test("F9 database adapters default home, env and platform like the file adapters", async () => {
  const home = newHome();
  makeDb(path.join(home, ".local", "share", "opencode", "opencode.db"), "CREATE TABLE message (id TEXT PRIMARY KEY, session_id TEXT, data TEXT);", [
    ["INSERT INTO message VALUES (?, ?, ?)", "m1", "s1", v1(T1, { input: 10, output: 5, cache: { read: 0, write: 0 } })],
  ]);
  const saved = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  process.env.HOME = home; process.env.USERPROFILE = home;
  try {
    assert.equal(os.homedir(), home);
    for (const a of AGENTS) {
      for (const ctx of [undefined, {}, { env: {} }]) {
        const out = [];
        for await (const r of a.read(ctx)) out.push(r);
        assert.equal(out.length, a.id === "opencode" ? 1 : 0, `${a.id} ${JSON.stringify(ctx)}`);
        assert.ok(Array.isArray(a.files(ctx)));
      }
    }
  } finally {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});

test("F10 kilo: the conversation history is read only for an entry that does not name its model", async () => {
  const home = newHome();
  const task = (id, entries) => {
    const dir = path.join(home, ".config", "Code", "User", "globalStorage", "kilocode.kilo-code", "tasks", id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "ui_messages.json"), JSON.stringify(entries));
    fs.writeFileSync(path.join(dir, "api_conversation_history.json"), "<model>anthropic/claude-sonnet-4</model>");
  };
  const e = (ts, extra = {}) => ({ type: "say", say: "api_req_started", ts, text: JSON.stringify({ tokensIn: 10, tokensOut: 1, apiProtocol: "anthropic" }), ...extra });
  task("named", [e(T1, { modelInfo: { modelId: "gpt-5", providerId: "openai" } }), e(T1 + 1, { modelInfo: { modelId: "gpt-5", providerId: "openai" } })]);
  task("unnamed", [e(T2), e(T2 + 1)]);
  const orig = fs.readFileSync, reads = [];
  fs.readFileSync = function (f, ...rest) { if (String(f).endsWith("api_conversation_history.json")) reads.push(path.basename(path.dirname(String(f)))); return orig.call(this, f, ...rest); };
  let rs;
  try { rs = await read("kilo", { home, platform: "linux" }); } finally { fs.readFileSync = orig; }
  assert.equal(rs.length, 4);
  assert.deepEqual(reads, ["unnamed"]);
  assert.deepEqual(rs.map((r) => r.model).sort(), ["anthropic/claude-sonnet-4", "anthropic/claude-sonnet-4", "gpt-5", "gpt-5"]);
});

test("openclaw store helper: read-only, closes its handle, tolerates a store without transcript tables", async () => {
  const { openclawStore } = await import("../scripts/agents-db.mjs");
  const home = newHome(), f = path.join(home, "openclaw-agent.sqlite");
  makeDb(f, "CREATE TABLE other (x);");
  const before = digest(f);
  assert.deepEqual(openclawStore(f), []);
  assert.deepEqual(openclawStore(path.join(home, "missing.sqlite")), []);
  assert.equal(digest(f), before);
  fs.rmSync(f); // fails on Windows if a handle stayed open
});

test("no row is lost when memory is cleaned up while a database is read (Node 22 dropped the statement)", () => {
  const home = newHome(), db = path.join(home, ".local", "share", "opencode", "opencode.db");
  makeDb(db, "CREATE TABLE message (id TEXT PRIMARY KEY, session_id TEXT, data TEXT);", Array.from({ length: 40 }, (_, i) => ["INSERT INTO message VALUES (?, ?, ?)", `m${i}`, "s", v1(T1 + i * 1000, { input: 100 + i, output: 1, reasoning: 0, cache: { read: 0, write: 0 } })]));
  // Every row is parsed as JSON, so a cleanup there falls between two rows.
  const code = `const parse = JSON.parse; JSON.parse = (...a) => { globalThis.gc(); return parse(...a); }; const { AGENTS } = await import(${JSON.stringify(new URL("../scripts/agents-db.mjs", import.meta.url).href)}); let n = 0; for await (const r of AGENTS[0].read({ home: ${JSON.stringify(home)}, env: {}, platform: "linux" })) n++; console.log(n);`;
  const r = spawnSync(process.execPath, ["--no-warnings", "--expose-gc", "--input-type=module", "-e", code], { encoding: "utf8" });
  assert.equal(r.stdout.trim(), "40", r.stderr);
});
