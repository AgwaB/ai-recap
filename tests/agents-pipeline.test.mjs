// The new agents end to end: made-up OpenCode, Gemini CLI, Copilot CLI, Grok Build and Goose data in a temporary home -> recap.json.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { gunzipText, node, sandbox } from "./helpers.mjs";

let sb, out, json, detect;
const db = (file, sql, rows) => { fs.mkdirSync(path.dirname(file), { recursive: true }); const d = new DatabaseSync(file); d.exec(sql); for (const [q, ...a] of rows) d.prepare(q).run(...a); d.close(); };

before(() => {
  sb = sandbox();
  // OpenCode: a call through OpenCode's own service, and one that names no provider (it must not be lost).
  const oc = (created, providerID, modelID, tokens) => JSON.stringify({ role: "assistant", providerID, modelID, time: { created }, tokens });
  db(sb.at(".local", "share", "opencode", "opencode.db"), "CREATE TABLE message (id TEXT PRIMARY KEY, session_id TEXT, data TEXT);", [
    ["INSERT INTO message VALUES (?, ?, ?)", "m1", "s1", oc(Date.parse("2026-03-01T10:00:00Z"), "opencode", "claude-sonnet-4-5", { input: 1000, output: 200, reasoning: 50, cache: { read: 3000, write: 0 } })], // 4250
    ["INSERT INTO message VALUES (?, ?, ?)", "m2", "s1", oc(Date.parse("2026-03-01T10:05:00Z"), undefined, "mystery-model", { input: 10, output: 5, reasoning: 0, cache: { read: 0, write: 0 } })], // 15
  ]);
  // Gemini CLI: the cached part leaves input, thoughts and tool tokens are added.
  sb.write(".gemini/tmp/proj/chats/session-2026-03-02T10-00-aaaa.json", JSON.stringify({ sessionId: "ga", messages: [
    { id: "g1", type: "gemini", model: "gemini-2.5-pro", timestamp: "2026-03-02T10:00:05Z", tokens: { input: 1000, output: 50, cached: 600, thoughts: 20, tool: 5, total: 1075 } }, // 405 + 70 + 600
  ] }));
  // Copilot CLI: a session total from a shutdown (several calls), then one call.
  sb.jsonl(".copilot/session-state/c1/events.jsonl", [
    { type: "session.start", id: "st", timestamp: "2026-03-03T09:00:00Z", data: { sessionId: "c1" } },
    { type: "session.shutdown", id: "sd1", timestamp: "2026-03-03T10:00:00Z", data: { modelMetrics: { "gpt-5.5": { usage: { inputTokens: 1000, outputTokens: 100, cacheReadTokens: 600, cacheWriteTokens: 200 } } } } }, // 200 + 100 + 600 + 200
    { type: "session.usage_record", id: "r1", timestamp: "2026-03-03T12:00:00Z", data: { usage: { model: "gpt-5.5", inputTokens: 1200, outputTokens: 80, cacheReadTokens: 1000, cacheWriteTokens: 100, accounting: { sourceSessionId: "c1", sequence: 1 } } } }, // 100 + 80 + 1000 + 100
  ]);
  // Grok Build: one finished turn.
  const gdir = ".grok/sessions/%2Fsynthetic/gs1";
  sb.write(`${gdir}/summary.json`, JSON.stringify({ info: { id: "gs1" }, current_model_id: "grok-4.7" }));
  sb.jsonl(`${gdir}/updates.jsonl`, [{ timestamp: Date.parse("2026-03-04T08:00:00Z"), method: "session/update", params: { sessionId: "gs1", update: { sessionUpdate: "turn_completed", usage: { inputTokens: 300, outputTokens: 7, cachedReadTokens: 100 } }, _meta: { eventId: "e1", agentTimestampMs: Date.parse("2026-03-04T08:00:00Z") } } }]); // 200 + 7 + 100
  // Goose: an old store with a session total and no provider.
  db(sb.at(".local", "share", "goose", "sessions", "sessions.db"), "CREATE TABLE sessions (id TEXT, model_config_json TEXT, provider_name TEXT, created_at TEXT, updated_at TEXT, input_tokens INTEGER, output_tokens INTEGER);", [
    ["INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?, ?)", "gs", '{"model_name":"some-local-model"}', null, "2026-03-05 08:00:00", "2026-03-05 09:00:00", 700, 300],
  ]);
  const d = node(sb, "collect.mjs", ["detect", "--year", "2026"]);
  assert.equal(d.status, 0, d.stderr);
  detect = JSON.parse(d.stdout);
  const r = node(sb, "recap.mjs", ["--year", "2026", "--no-browser"]);
  assert.equal(r.status, 0, r.stderr);
  out = JSON.parse(r.stdout);
  json = JSON.parse(fs.readFileSync(path.join(out.folder, "recap.json"), "utf8"));
});
after(() => sb?.cleanup());

test("detect lists the new agents like the others", () => {
  for (const [id, label] of [["opencode", "OpenCode"], ["gemini", "Gemini CLI"], ["copilot", "GitHub Copilot CLI"], ["grok", "Grok Build"], ["goose", "Goose"]]) {
    assert.equal(detect.found[id]?.label, label, id);
    assert.equal(detect.found[id].files, 1, id);
    assert.match(detect.found[id].oldestFile, /^\d{4}-\d{2}-\d{2}$/);
  }
});

test("every agent reaches recap.json under its platform name, with exact totals", () => {
  const plat = Object.fromEntries(json.plat.map(([n, t]) => [n, t]));
  assert.deepEqual(plat, { OpenCode: 4250 + 15, "GitHub Copilot": 1100 + 1280, Gemini: 1075, Goose: 1000, Grok: 307 });
  assert.equal(json.tok, 4265 + 2380 + 1075 + 1000 + 307);
  assert.equal(json.act, 5);
});

test("a provider of \"?\" becomes the agent, and rows of several calls are marked", () => {
  const rows = gunzipText(path.join(out.folder, "here.tsv.gz")).split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split("\t"));
  assert.ok(!rows.some((p) => p[3] === "?"));
  assert.deepEqual(rows.filter((p) => p[0] === "opencode").map((p) => p[3]).sort(), ["opencode", "opencode"]);
  assert.deepEqual(rows.filter((p) => p[0] === "goose").map((p) => [p[3], p[9]]), [["goose", "many"]]);
  assert.deepEqual(rows.filter((p) => p[0] === "copilot").map((p) => p[9] ?? "").sort(), ["", "many"]);
  assert.deepEqual(rows.filter((p) => ["gemini", "grok"].includes(p[0])).map((p) => [p[0], p[9] ?? ""]).sort(), [["gemini", ""], ["grok", "many"]]);
});
