// Synthetic fixtures for scripts/agents-files.mjs. Every id, model, time and number here is made up.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { AGENTS, when, providerId, providerFromModel } from "../scripts/agents-files.mjs";

const temps = [];
after(() => { for (const d of temps) fs.rmSync(d, { recursive: true, force: true }); });
const tempHome = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "ai-recap-files-")); temps.push(d); return d; };
const put = (root, rel, content) => {
  const f = path.join(root, ...rel.split("/"));
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, typeof content === "string" ? content : JSON.stringify(content));
  return f;
};
const jsonl = (...rows) => rows.map((r) => (typeof r === "string" ? r : JSON.stringify(r))).join("\n") + "\n";
const byId = Object.fromEntries(AGENTS.map((a) => [a.id, a]));
async function read(id, home, env = {}) {
  const out = [];
  for await (const r of byId[id].read({ home, env, platform: process.platform })) out.push(r);
  return out.sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : a.key < b.key ? -1 : 1));
}
const nums = (r) => [r.input, r.output, r.cacheRead, r.cacheWrite];
function shape(r) {
  assert.equal(typeof r.key, "string");
  assert.match(r.time, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  for (const n of nums(r)) assert.ok(Number.isInteger(n) && n >= 0);
  assert.ok(nums(r).some((n) => n > 0));
}
// For logs whose prompt count contains the cache, input + cacheRead + cacheWrite must equal that prompt count exactly.
const noOverlap = (r, prompt) => assert.equal(r.input + r.cacheRead + r.cacheWrite, prompt, `${r.key} counts a cached token twice`);

test("interface: every agent has id, label, files and read; keys are prefixed with the id", () => {
  const ids = AGENTS.map((a) => a.id);
  assert.deepEqual(ids, ["gemini", "qwen", "kimi", "amp", "droid", "copilot", "grok", "openclaw", "cline", "roo", "codebuff"]);
  for (const a of AGENTS) {
    assert.match(a.id, /^[a-z]+$/);
    assert.equal(typeof a.label, "string");
    assert.equal(typeof a.files, "function");
    assert.equal(typeof a.read, "function");
  }
});

test("missing folders give no files and no records, and never throw", async () => {
  const home = path.join(tempHome(), "does-not-exist");
  for (const a of AGENTS) {
    assert.deepEqual(a.files({ home, env: {}, platform: process.platform }), []);
    assert.deepEqual(await read(a.id, home), []);
  }
  assert.deepEqual(byId.gemini.files(undefined).constructor, Array);
});

test("helpers: time, provider names", () => {
  assert.equal(when("2026-01-02T03:04:05Z"), "2026-01-02T03:04:05.000Z");
  assert.equal(when(1767323045), "2026-01-02T03:04:05.000Z");
  assert.equal(when(1767323045000), "2026-01-02T03:04:05.000Z");
  assert.equal(when("nope"), null);
  assert.equal(when(0), null);
  assert.equal(when(undefined), null);
  assert.equal(providerId("Anthropic"), "anthropic");
  assert.equal(providerId("openai-native"), "openai");
  assert.equal(providerId("x-ai"), "xai");
  assert.equal(providerId("vertex_ai"), "google");
  assert.equal(providerId("OpenRouter"), "openrouter");
  assert.equal(providerId(""), "?");
  assert.equal(providerFromModel("anthropic/claude-sonnet-4.5"), "anthropic");
  assert.equal(providerFromModel("gpt-5"), "openai");
  assert.equal(providerFromModel("glm-4.6"), "?");
});

test("gemini: cached part leaves input, thoughts join output, tool tokens join input; rewritten messages keep the last copy", async () => {
  const home = tempHome();
  put(home, ".gemini/tmp/projA/chats/session-2026-03-01T10-00-aaaa.json", {
    sessionId: "sess-a", startTime: "2026-03-01T09:59:00Z", lastUpdated: "2026-03-01T10:05:00Z",
    messages: [
      { id: "u1", type: "user", timestamp: "2026-03-01T10:00:00Z", content: "synthetic" },
      // total = input + output + thoughts + tool, so input already holds the 600 cached tokens
      { id: "g1", type: "gemini", model: "gemini-3-pro", timestamp: "2026-03-01T10:00:05Z", tokens: { input: 1000, output: 50, cached: 600, thoughts: 20, tool: 5, total: 1075 } },
      // total proves cached was written apart from input
      { id: "g2", type: "gemini", model: "gemini-3-pro", timestamp: "2026-03-01T10:01:00Z", tokens: { input: 400, output: 50, cached: 600, thoughts: 0, tool: 0, total: 1050 } },
      { id: "g3", type: "gemini", model: "gemini-3-pro", timestamp: "2026-03-01T10:02:00Z", tokens: { input: 0, output: 0, cached: 0, total: 0 } },
    ],
  });
  put(home, ".gemini/tmp/projB/chats/session-2026-03-02T08-00-bbbb.jsonl", jsonl(
    { sessionId: "sess-b", projectHash: "h", startTime: "2026-03-02T08:00:00Z", kind: "main" },
    { id: "g4", timestamp: "2026-03-02T08:00:10Z", type: "gemini", model: "gemini-3-flash", tokens: { input: 100, output: 10, cached: 40, total: 110 } },
    { $set: { lastUpdated: "2026-03-02T08:00:11Z" } },
    { id: "g4", timestamp: "2026-03-02T08:00:10Z", type: "gemini", model: "gemini-3-flash", tokens: { input: 100, output: 30, cached: 40, total: 130 } },
    { id: "g5", type: "gemini", model: "gemini-3-flash", tokens: { input: 5, output: 5 } },
  ));
  // Antigravity data under ~/.gemini belongs to another collector, and tmp files outside chats are not chat logs.
  put(home, ".gemini/antigravity-cli/conversations/x.jsonl", jsonl({ id: "z", type: "gemini", timestamp: "2026-03-01T00:00:00Z", tokens: { input: 9 } }));
  put(home, ".gemini/tmp/projA/logs.json", [{ type: "gemini", tokens: { input: 9 }, timestamp: "2026-03-01T00:00:00Z" }]);

  const rows = await read("gemini", home);
  rows.forEach(shape);
  assert.deepEqual(rows.map((r) => [r.key, r.provider, r.model, ...nums(r)]), [
    ["gemini:sess-a:g1", "google", "gemini-3-pro", 405, 70, 600, 0],
    ["gemini:sess-a:g2", "google", "gemini-3-pro", 400, 50, 600, 0],
    ["gemini:sess-b:g4", "google", "gemini-3-flash", 60, 30, 40, 0],
  ]);
  noOverlap({ ...rows[0], input: rows[0].input - 5 }, 1000); // prompt 1000 = 395 fresh + 600 cached (+5 tool tokens on top)
  noOverlap(rows[2], 100);
  assert.equal(byId.gemini.files({ home }).length, 2);

  const other = tempHome();
  put(other, "elsewhere/chats/session-x.json", { sessionId: "sx", messages: [{ id: "q", type: "gemini", model: "gemini-3-pro", timestamp: "2026-04-01T00:00:00Z", tokens: { input: 7, output: 1 } }] });
  assert.equal((await read("gemini", home, { GEMINI_DATA_DIR: ` ${path.join(other, "elsewhere")} , ` })).length, 1);
});

test("qwen: cached part leaves input; archive copy counts once; streamed copy keeps last numbers; thinking not counted twice", async () => {
  const home = tempHome();
  const a = { uuid: "q1", sessionId: "s1", timestamp: "2026-05-01T12:00:00Z", type: "assistant", model: "qwen3-coder-plus", usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 40, thoughtsTokenCount: 10, cachedContentTokenCount: 700, totalTokenCount: 1050 } };
  put(home, ".qwen/projects/p1/chats/s1.jsonl", jsonl(
    { uuid: "u0", sessionId: "s1", timestamp: "2026-05-01T11:59:00Z", type: "user", message: { parts: [{ text: "synthetic" }] } },
    a,
    // candidates already include thinking here: total caps output at 30
    { uuid: "q2", sessionId: "s1", timestamp: "2026-05-01T12:01:00Z", type: "assistant", model: "qwen3-coder-plus", usageMetadata: { promptTokenCount: 200, candidatesTokenCount: 30, thoughtsTokenCount: 10, totalTokenCount: 230 } },
    { uuid: "q3", sessionId: "s1", timestamp: "2026-05-01T12:02:00Z", type: "assistant", model: "qwen3-coder-plus", usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 1, totalTokenCount: 51 } },
    { uuid: "q3", sessionId: "s1", timestamp: "2026-05-01T12:02:00Z", type: "assistant", model: "qwen3-coder-plus", usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 9, totalTokenCount: 59 } },
  ));
  put(home, ".qwen/projects/p1/chats/archive/s1.jsonl", jsonl(a));
  put(home, ".qwen/projects/p1/other/s9.jsonl", jsonl({ ...a, uuid: "nope" })); // not a chats folder
  const rows = await read("qwen", home);
  rows.forEach(shape);
  assert.deepEqual(rows.map((r) => [r.key, r.provider, ...nums(r)]), [
    ["qwen:s1:q1", "qwen", 300, 50, 700, 0],
    ["qwen:s1:q2", "qwen", 200, 30, 0, 0],
    ["qwen:s1:q3", "qwen", 50, 9, 0, 0],
  ]);
  noOverlap(rows[0], 1000);
});

test("kimi: old StatusUpdate and new turn usage.record; session totals and other agents' lines are skipped", async () => {
  const home = tempHome();
  put(home, ".kimi/config.json", { default_model: "kimi-k2-test" });
  put(home, ".kimi/sessions/grp/sessOld/wire.jsonl", jsonl(
    { timestamp: 1772000000.5, message: { type: "TurnBegin", payload: {} } },
    { timestamp: 1772000001.5, message: { type: "StatusUpdate", payload: { message_id: "k1", token_usage: { input_other: 120, output: 30, input_cache_read: 500, input_cache_creation: 40 } } } },
    { timestamp: 1772000002.5, message: { type: "StatusUpdate", payload: { message_id: "k1", token_usage: { input_other: 120, output: 35, input_cache_read: 500, input_cache_creation: 40 } } } },
  ));
  const t = Date.UTC(2026, 5, 1, 9, 0, 0);
  put(home, ".kimi-code/sessions/ws/sessNew/agents/main/wire.jsonl", jsonl(
    { type: "llm.request", time: t - 1000, model: "kimi-code/kimi-k2.6-test" },
    { type: "usage.record", usageScope: "turn", time: t, usage: { inputOther: 10, output: 5, inputCacheRead: 90, inputCacheCreation: 0 } },
    { type: "usage.record", usageScope: "session", time: t + 1, usage: { inputOther: 999, output: 999, inputCacheRead: 999 } },
    { type: "usage.record", usageScope: "turn", agentId: "sub1", time: t + 2, usage: { inputOther: 7, output: 7 } },
  ));
  const rows = await read("kimi", home);
  rows.forEach(shape);
  assert.deepEqual(rows.map((r) => [r.key.split(":").slice(0, 2).join(":"), r.provider, r.model, ...nums(r)]), [
    ["kimi:sessOld", "kimi", "kimi-k2-test", 120, 35, 500, 40],
    ["kimi:sessNew", "kimi", "kimi-k2.6-test", 10, 5, 90, 0],
  ]);
  assert.equal(rows[0].time, "2026-02-25T06:13:22.500Z");

  const custom = tempHome();
  put(custom, "sessions/ws/s/agents/main/wire.jsonl", jsonl({ type: "usage.record", usageScope: "turn", time: t, usage: { inputOther: 1, output: 2 } }));
  const env = { KIMI_CODE_HOME: custom };
  assert.equal((await read("kimi", tempHome(), env)).length, 1);
  assert.equal((await read("kimi", tempHome(), { KIMI_DATA_DIR: `${custom},${path.join(custom, "none")}` })).length, 1);
});

test("amp: ledger events take cache from their message; a copied thread counts once", async () => {
  const home = tempHome();
  const ts = "2026-07-01T10:00:00.000Z";
  put(home, ".local/share/amp/threads/T-one.json", {
    id: "T-one", created: Date.parse(ts),
    messages: [
      { role: "user", messageId: 0 },
      { role: "assistant", messageId: 1, usage: { model: "claude-sonnet-4-5", inputTokens: 50, outputTokens: 20, cacheReadInputTokens: 1000, cacheCreationInputTokens: 200, totalTokens: 1270, timestamp: ts } },
    ],
    usageLedger: { events: [{ id: "e1", timestamp: ts, model: "claude-sonnet-4-5", credits: 1, tokens: { input: 50, output: 20, total: 70 }, toMessageId: 1 }] },
  });
  const two = {
    id: "T-two",
    messages: [{ role: "assistant", messageId: 3, usage: { model: "gpt-5", inputTokens: 900, outputTokens: 10, cacheReadInputTokens: 800, totalTokens: 910, timestamp: "2026-07-02T00:00:00Z" } }],
  };
  put(home, ".local/share/amp/threads/T-two.json", two);
  put(home, ".local/share/amp/threads/old/T-two.json", two);
  const rows = await read("amp", home);
  rows.forEach(shape);
  assert.deepEqual(rows.map((r) => [r.key, r.provider, r.model, ...nums(r)]), [
    ["amp:T-one:msg:1", "amp", "claude-sonnet-4-5", 50, 20, 1000, 200],
    // total = input + output here, so the 800 cached tokens were inside input
    ["amp:T-two:msg:3", "amp", "gpt-5", 100, 10, 800, 0],
  ]);
  noOverlap(rows[1], 900);
});

test("droid: one row per session total; thinking added only when the total shows it is extra; a copy counts once", async () => {
  const home = tempHome();
  const a = put(home, ".factory/sessions/proj/aaa.settings.json", {
    model: "custom:Claude-Opus-4.5-[Anthropic]", providerLock: "anthropic", providerLockTimestamp: "2026-02-01T00:00:00Z",
    tokenUsage: { inputTokens: 100, outputTokens: 50, cacheReadTokens: 1000, cacheCreationTokens: 10, thinkingTokens: 5 },
  });
  const b = put(home, ".factory/sessions/proj/bbb.settings.json", {
    model: "gpt-5", providerLock: "openai",
    tokenUsage: { inputTokens: 10, outputTokens: 20, cacheReadTokens: 30, cacheCreationTokens: 0, thinkingTokens: 5, totalTokens: 65 },
  });
  const c = put(home, ".factory/sessions/backup/aaa.settings.json", fs.readFileSync(a, "utf8"));
  const day = new Date("2026-02-03T00:00:00Z");
  for (const f of [a, b, c]) fs.utimesSync(f, day, day);
  const rows = await read("droid", home);
  rows.forEach(shape);
  assert.deepEqual(rows.map((r) => [r.key, r.provider, r.model, r.time, ...nums(r)]), [
    ["droid:aaa", "anthropic", "claude-opus-4-5", day.toISOString(), 100, 50, 1000, 10],
    ["droid:bbb", "droid", "gpt-5", day.toISOString(), 10, 25, 30, 0],
  ]);
});

test("copilot: per-call records, shutdown totals as differences until the first record, one record across two files", async () => {
  const home = tempHome();
  const receipt = { type: "session.usage_record", id: "r1", timestamp: "2026-08-01T12:00:00Z", data: { usage: { model: "gpt-5.4", inputTokens: 1200, outputTokens: 80, cacheReadTokens: 1000, cacheWriteTokens: 100, reasoningTokens: 20, accounting: { sourceSessionId: "s1", sequence: 1 } } } };
  put(home, ".copilot/session-state/s1/events.jsonl", jsonl(
    { type: "session.start", id: "st", timestamp: "2026-08-01T09:00:00Z", data: { sessionId: "s1" } },
    { type: "session.shutdown", id: "sd1", timestamp: "2026-08-01T10:00:00Z", data: { modelMetrics: { "claude-sonnet-4.6-1m": { usage: { inputTokens: 1000, outputTokens: 100, cacheReadTokens: 600, cacheWriteTokens: 200 } } } } },
    { type: "session.resume", id: "rs", timestamp: "2026-08-01T10:30:00Z", data: {} },
    { type: "session.shutdown", id: "sd2", timestamp: "2026-08-01T11:00:00Z", data: { modelMetrics: { "claude-sonnet-4.6-1m": { usage: { inputTokens: 2500, outputTokens: 250, cacheReadTokens: 1500, cacheWriteTokens: 300 } } } } },
    receipt,
    { type: "session.shutdown", id: "sd3", timestamp: "2026-08-01T13:00:00Z", data: { modelMetrics: { "claude-sonnet-4.6-1m": { usage: { inputTokens: 9999, outputTokens: 999 } } } } },
    '{"type":"session.usage_record","id":"r-trunc","data":{"usage":{"inputTokens":5',
  ));
  put(home, ".copilot/session-state/s2/events.jsonl", jsonl({ type: "session.start", data: { sessionId: "s2" } }, receipt));
  const rows = await read("copilot", home);
  rows.forEach(shape);
  assert.deepEqual(rows.map((r) => [r.key, r.model, ...nums(r)]), [
    ["copilot:s1:shutdown:sd1:claude-sonnet-4.6-1m", "claude-sonnet-4.6", 200, 100, 600, 200],
    ["copilot:s1:shutdown:sd2:claude-sonnet-4.6-1m", "claude-sonnet-4.6", 500, 150, 900, 100],
    ["copilot:s1:1", "gpt-5.4", 100, 80, 1000, 100],
  ]);
  assert.ok(rows.every((r) => r.provider === "copilot"));
  noOverlap(rows[0], 1000);
  noOverlap(rows[1], 1500);
  noOverlap(rows[2], 1200);
  // Totals of the whole session add up to the last shutdown before the first record.
  assert.deepEqual([0, 1, 2, 3].map((n) => nums(rows[0])[n] + nums(rows[1])[n]), [700, 250, 1500, 300]);
});

test("grok: turn_completed per model, cache taken out of input, repeated event counted once", async () => {
  const home = tempHome();
  const t = Date.UTC(2026, 8, 1, 8, 0, 0);
  const turn = (event, ms, usage) => ({ timestamp: ms, method: "session/update", params: { sessionId: "gs1", update: { sessionUpdate: "turn_completed", usage }, _meta: { eventId: event, agentTimestampMs: ms } } });
  const dir = ".grok/sessions/%2Fsynthetic%2Fproj/gs1";
  put(home, `${dir}/summary.json`, { info: { id: "gs1" }, current_model_id: "grok-4.7" });
  const first = turn("e1", t, { inputTokens: 80000, outputTokens: 2000, totalTokens: 82000, cachedReadTokens: 50000, cacheCreationTokens: 1000, reasoningTokens: 1500, modelUsage: { "grok-4.7-build": { inputTokens: 80000, outputTokens: 2000, cachedReadTokens: 50000, cacheCreationTokens: 1000, reasoningTokens: 1500 } } });
  put(home, `${dir}/updates.jsonl`, jsonl(
    { timestamp: t - 5, method: "session/update", params: { sessionId: "gs1", update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "synthetic" } }, _meta: { totalTokens: 123 } } },
    first, first,
    turn("e2", t + 60000, { inputTokens: 300, outputTokens: 7, cachedReadTokens: 100 }),
  ));
  put(home, `${dir}/usage.json`, { session: { inputTokens: 999999 } });
  const rows = await read("grok", home);
  rows.forEach(shape);
  assert.deepEqual(rows.map((r) => [r.key, r.provider, r.model, ...nums(r)]), [
    ["grok:ev:e1:grok-4.7-build", "grok", "grok-4.7-build", 29000, 2000, 50000, 1000],
    ["grok:ev:e2:grok-4.7", "grok", "grok-4.7", 200, 7, 100, 0],
  ]);
  noOverlap(rows[0], 80000);
  noOverlap(rows[1], 300);
  assert.equal((await read("grok", tempHome(), { GROK_HOME: path.join(home, ".grok") })).length, 2);
});

test("openclaw: model_change sets model and provider; archived reset copy counts once", async () => {
  const home = tempHome();
  const call = { type: "message", id: "x1", timestamp: "2026-10-01T10:00:00Z", message: { role: "assistant", usage: { input: 10, output: 20, cacheRead: 3000, cacheWrite: 100, totalTokens: 3130, cost: { total: 0.1 } } } };
  put(home, ".openclaw/agents/a1/sessions/oc1.jsonl", jsonl(
    { type: "session", id: "s0", timestamp: "2026-10-01T09:59:00Z" },
    { type: "model_change", id: "m0", provider: "Anthropic", modelId: "claude-opus-4-test" },
    call,
    { type: "message", id: "x2", timestamp: "2026-10-01T10:01:00Z", message: { role: "assistant", provider: "openai", model: "gpt-5", usage: { input: 1000, output: 5, cacheRead: 600, cacheWrite: 0, totalTokens: 1005 } } },
    { type: "message", id: "x3", timestamp: "2026-10-01T10:02:00Z", message: { role: "user", usage: { input: 9 } } },
  ));
  put(home, ".openclaw/agents/a1/sessions/oc1.jsonl.reset.2026-10-02T00-00-00.000Z", jsonl({ type: "model_change", provider: "anthropic", modelId: "claude-opus-4-test" }, call));
  const rows = await read("openclaw", home);
  rows.forEach(shape);
  assert.deepEqual(rows.map((r) => [r.key, r.provider, r.model, ...nums(r)]), [
    ["openclaw:x1:10:20", "anthropic", "claude-opus-4-test", 10, 20, 3000, 100],
    // total = input + output: the 600 cached tokens were inside input
    ["openclaw:x2:1000:5", "openai", "gpt-5", 400, 5, 600, 0],
  ]);
  noOverlap(rows[1], 1000);
});

test("cline: task rows keep tokensIn apart from cache; aggregates and partial rows skipped; CLI input includes cache", async () => {
  const home = tempHome();
  const ts = Date.UTC(2026, 10, 1, 0, 0, 0);
  const say = (s, text, extra = {}) => ({ ts: extra.ts ?? ts, type: "say", say: s, text: JSON.stringify(text), ...extra });
  put(home, ".config/Code/User/globalStorage/saoudrizwan.claude-dev/tasks/t1/ui_messages.json", [
    say("text", { tokensIn: 1 }),
    say("api_req_started", { tokensIn: 100, tokensOut: 20, cacheReads: 5, cacheWrites: 10, cost: 0.001 }, { modelInfo: { modelId: "claude-sonnet-4-test", providerId: "anthropic" } }),
    say("api_req_started", { request: "waiting" }, { ts: ts + 1 }),
    say("api_req_started", { tokensIn: 500, tokensOut: 50 }, { ts: ts + 2, partial: true }),
    say("subagent_usage", { tokensIn: 25, tokensOut: 10 }, { ts: ts + 3 }),
    say("deleted_api_reqs", { tokensIn: 15, tokensOut: 5 }, { ts: ts + 4 }),
    say("api_req_started", { tokensIn: 7, tokensOut: 3, cacheReads: 0, cacheWrites: 0 }, { ts: ts + 5, modelInfo: { modelId: "glm-4.6", providerId: "OpenRouter" } }),
  ]);
  put(home, ".cline/data/sessions/cs1/cs1.messages.json", {
    version: 1, sessionId: "cs1",
    messages: [
      { role: "user", timestamp: "2026-11-02T00:00:00Z", content: "synthetic" },
      { role: "assistant", ts: ts + 86400000, id: "a1", modelInfo: { id: "gpt-5", provider: "openai" }, metrics: { inputTokens: 100, outputTokens: 15, cacheReadTokens: 25, cacheWriteTokens: 10 } },
      { role: "assistant", id: "a2", timestamp: "2026-11-02T01:00:00Z", modelInfo: { id: "gpt-5" }, metrics: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, cost: 0.5 } },
    ],
  });
  const rows = await read("cline", home);
  rows.forEach(shape);
  assert.deepEqual(rows.map((r) => [r.key, r.provider, r.model, ...nums(r)]), [
    [`cline:task:t1:${ts}`, "anthropic", "claude-sonnet-4-test", 100, 20, 5, 10],
    [`cline:task:t1:${ts + 5}`, "openrouter", "glm-4.6", 7, 3, 0, 0],
    ["cline:cli:cs1:a1", "openai", "gpt-5", 65, 15, 25, 10],
  ]);
  noOverlap(rows[2], 100);
  const env = { CLINE_DATA_DIR: path.join(home, ".cline") };
  assert.equal((await read("cline", home, env)).length, 1);
});

test("roo: tokensIn includes cache from 2025-11-02 or with the OpenAI protocol; model from history tags", async () => {
  const home = tempHome();
  const newTs = Date.UTC(2026, 0, 10), oldTs = Date.UTC(2025, 5, 1);
  const say = (ts, text, extra = {}) => ({ ts, type: "say", say: "api_req_started", text: JSON.stringify(text), ...extra });
  const dir = "Library/Application Support/Code/User/globalStorage/rooveterinaryinc.roo-cline/tasks/r1";
  put(home, `${dir}/ui_messages.json`, [
    say(newTs, { tokensIn: 1000, tokensOut: 40, cacheReads: 700, cacheWrites: 100, apiProtocol: "anthropic" }, { modelInfo: { modelId: "claude-sonnet-4-test", providerId: "anthropic" } }),
    say(oldTs, { tokensIn: 300, tokensOut: 10, cacheReads: 900, cacheWrites: 50, apiProtocol: "anthropic" }),
    say(oldTs + 1, { tokensIn: 500, tokensOut: 10, cacheReads: 400, cacheWrites: 0, apiProtocol: "openai" }),
  ]);
  put(home, `${dir}/api_conversation_history.json`, [{ role: "user", content: [{ type: "text", text: "<environment_details><model>claude-3-7-sonnet-test</model></environment_details>" }] }]);
  const rows = await read("roo", home);
  rows.forEach(shape);
  assert.deepEqual(rows.map((r) => [r.key, r.provider, r.model, ...nums(r)]), [
    [`roo:r1:${oldTs}`, "anthropic", "claude-3-7-sonnet-test", 300, 10, 900, 50],
    [`roo:r1:${oldTs + 1}`, "anthropic", "claude-3-7-sonnet-test", 100, 10, 400, 0],
    [`roo:r1:${newTs}`, "anthropic", "claude-sonnet-4-test", 200, 40, 700, 100],
  ]);
  noOverlap(rows[1], 500);
  noOverlap(rows[2], 1000);
});

test("codebuff: anthropic-style usage stays apart, OpenAI-style cached tokens leave input, chat id gives the time", async () => {
  const home = tempHome();
  const msg1 = { id: "c1", variant: "ai", metadata: { model: "anthropic/claude-sonnet-4.5", usage: { inputTokens: 100, outputTokens: 20, cacheReadInputTokens: 500, cacheCreationInputTokens: 50 } } };
  put(home, ".config/manicode/projects/proj/chats/2026-01-05T10-00-00.000Z/chat-messages.json", [
    { id: "u1", variant: "user", content: "synthetic" },
    msg1, msg1,
    { id: "c2", variant: "ai", timestamp: "2026-01-05T10:05:00Z", metadata: { codebuff: { usage: { model: "gpt-5", prompt_tokens: 1000, completion_tokens: 30, prompt_tokens_details: { cached_tokens: 800 } } } } },
    { id: "c3", variant: "ai", timestamp: "2026-01-05T10:06:00Z", metadata: { usage: {} } },
  ]);
  const rows = await read("codebuff", home);
  rows.forEach(shape);
  assert.deepEqual(rows.map((r) => [r.key, r.provider, r.model, r.time, ...nums(r)]), [
    ["codebuff:manicode/proj/2026-01-05T10-00-00.000Z:c1", "codebuff", "anthropic/claude-sonnet-4.5", "2026-01-05T10:00:00.000Z", 100, 20, 500, 50],
    ["codebuff:manicode/proj/2026-01-05T10-00-00.000Z:c2", "codebuff", "gpt-5", "2026-01-05T10:05:00.000Z", 200, 30, 800, 0],
  ]);
  noOverlap(rows[1], 1000);
});

test("malformed, truncated and empty files never throw and do not stop the good ones", async () => {
  const home = tempHome();
  const garbage = ["", "not json at all", '{"truncated": ', "[1,2", "null", "42", '"text"', "[]", "{}", '{"messages": 5, "tokens": "x", "usage": [], "data": null}'];
  const spots = [
    ".gemini/tmp/p/chats/session-#.json", ".gemini/tmp/p/chats/session-#.jsonl", ".qwen/projects/p/chats/#.jsonl",
    ".kimi/sessions/g/s#/wire.jsonl", ".kimi-code/sessions/w/s#/agents/main/wire.jsonl", ".local/share/amp/threads/T-#.json",
    ".factory/sessions/p/#.settings.json", ".copilot/session-state/s#/events.jsonl", ".grok/sessions/p/s#/updates.jsonl", ".grok/sessions/p/s#/summary.json",
    ".openclaw/agents/a/sessions/#.jsonl", ".config/Code/User/globalStorage/saoudrizwan.claude-dev/tasks/t#/ui_messages.json",
    ".cline/sessions/c#/c#.messages.json", ".config/Code/User/globalStorage/rooveterinaryinc.roo-cline/tasks/r#/ui_messages.json",
    ".config/manicode/projects/p/chats/c#/chat-messages.json", ".kimi/config.json",
  ];
  garbage.forEach((g, n) => spots.forEach((s) => put(home, s.replaceAll("#", String(n)), g)));
  // Wrong types inside otherwise valid records.
  put(home, ".grok/sessions/p/bad-types/updates.jsonl", jsonl(
    { params: { update: { sessionUpdate: "turn_completed", usage: { modelUsage: { m: null, n: "x" }, inputTokens: "abc", outputTokens: -5 } } }, timestamp: "garbage" },
    { params: { update: { sessionUpdate: "turn_completed", usage: { inputTokens: 5 } }, _meta: { eventId: "no-time" } } },
    { params: { update: { sessionUpdate: "turn_completed", usage: { inputTokens: 0, outputTokens: 0 } }, _meta: { eventId: "zero", agentTimestampMs: 1772000000000 } } },
    "\u0000\u0001 binary junk",
    // the only good row in this file, after the bad ones
    { params: { sessionId: "ok", update: { sessionUpdate: "turn_completed", usage: { inputTokens: 10, outputTokens: 1, cachedReadTokens: 4 } }, _meta: { eventId: "good", agentTimestampMs: 1772000000000 } } },
    '{"params":{"update":{"sessionUpdate":"turn_completed","usage":{"inputTokens":7',
  ));
  put(home, ".copilot/session-state/types/events.jsonl", jsonl(
    { type: "session.usage_record", timestamp: "2026-01-01T00:00:00Z", data: { usage: "x" } },
    { type: "session.shutdown", timestamp: "2026-01-01T00:00:00Z", data: { modelMetrics: { a: null, b: { usage: 7 } } } },
  ));
  put(home, ".local/share/amp/threads/T-types.json", { id: "t", messages: [null, 3, { role: "assistant", usage: "x" }], usageLedger: { events: [null, { tokens: 5 }] } });
  put(home, ".config/manicode/projects/p/chats/types/chat-messages.json", [null, 1, { variant: "ai", metadata: "x" }]);
  put(home, ".factory/sessions/p/types.settings.json", { tokenUsage: "x" });

  for (const a of AGENTS) {
    const rows = await read(a.id, home);
    rows.forEach(shape);
    if (a.id === "grok") assert.deepEqual(rows.map((r) => [r.key, ...nums(r)]), [["grok:ev:good:unknown", 6, 1, 4, 0]]);
    else assert.deepEqual(rows, [], `${a.id} yielded rows from garbage`);
  }
});

// ---------- Regression tests for the review findings (F1-F3, F6-F8) and the follow-up tasks ----------
// node:sqlite and zlib zstd are used only to build fixtures; tests that need them say so when this Node lacks them.
const sqlite = await import("node:sqlite").catch(() => null);
import zlib from "node:zlib";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const OC_MS = Date.UTC(2026, 9, 5, 10, 0, 1);
const ocEvent = (id, usage, extra = {}) => ({ type: "message", id, timestamp: new Date(OC_MS).toISOString(), message: { role: "assistant", provider: "anthropic", model: "claude-opus-4-test", usage, timestamp: OC_MS, ...extra } });
const OC_CALL = ocEvent("a1", { input: 100, output: 50, cacheRead: 200, cacheWrite: 0, totalTokens: 350 });
function ocDb(file, rows, archives = []) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new sqlite.DatabaseSync(file);
  db.exec(`CREATE TABLE session_windows (session_id TEXT PRIMARY KEY, session_key TEXT, created_at INTEGER, updated_at INTEGER, model_provider TEXT, model TEXT, agent_harness_id TEXT);
    CREATE TABLE transcript_events (session_id TEXT NOT NULL, seq INTEGER NOT NULL, event_json TEXT, created_at INTEGER NOT NULL, event_zstd BLOB, event_utf8_bytes INTEGER, PRIMARY KEY (session_id, seq));
    CREATE TABLE session_transcript_archives (session_id TEXT NOT NULL, generation TEXT NOT NULL, encoding TEXT NOT NULL, archive_blob BLOB NOT NULL, archive_sha256 TEXT NOT NULL, created_at INTEGER NOT NULL, published_at INTEGER, PRIMARY KEY (session_id, generation));`);
  for (const r of rows) {
    if (r.window) { db.prepare("INSERT OR REPLACE INTO session_windows VALUES (?, ?, 0, 0, ?, ?, NULL)").run(r.session, r.session, r.window[0], r.window[1]); continue; }
    const text = typeof r.event === "string" ? r.event : JSON.stringify(r.event);
    if (r.zstd) db.prepare("INSERT INTO transcript_events VALUES (?, ?, NULL, ?, ?, ?)").run(r.session, r.seq, r.created, zlib.zstdCompressSync(Buffer.from(text)), Buffer.byteLength(text));
    else db.prepare("INSERT INTO transcript_events VALUES (?, ?, ?, ?, NULL, NULL)").run(r.session, r.seq, text, r.created);
  }
  for (const a of archives) {
    const blob = Buffer.from(a.lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
    db.prepare("INSERT INTO session_transcript_archives VALUES (?, ?, 'identity', ?, ?, ?, NULL)").run(a.session, a.generation, blob, crypto.createHash("sha256").update(blob).digest("hex"), a.created);
  }
  db.close();
}

test("F1 openclaw: a /fork copy of an event counts once", async () => {
  const home = tempHome();
  put(home, ".openclaw/agents/main/sessions/sess-a.jsonl", jsonl({ type: "session", id: "s" }, OC_CALL));
  put(home, ".openclaw/agents/main/sessions/sess-fork.jsonl", jsonl({ type: "session", id: "s" }, OC_CALL));
  const rows = await read("openclaw", home);
  assert.deepEqual(rows.map((r) => [r.key, ...nums(r)]), [[`openclaw:a1:${OC_MS}:100:50`, 100, 50, 200, 0]]);
});

test("F2 openclaw: compaction checkpoint snapshots are not read", async () => {
  const home = tempHome();
  put(home, ".openclaw/agents/main/sessions/sess-a.jsonl", jsonl(OC_CALL));
  put(home, ".openclaw/agents/main/sessions/sess-a.checkpoint.11111111-1111-4111-8111-111111111111.jsonl", jsonl(OC_CALL, ocEvent("only-in-checkpoint", { input: 9, output: 9 })));
  put(home, ".openclaw/agents/main/sessions/sess-b.checkpoint.22222222-2222-4222-9222-222222222222.jsonl.reset.2026-10-06T00-00-00.000Z", jsonl(ocEvent("only-in-checkpoint-2", { input: 8, output: 8 })));
  // A name that merely contains "checkpoint" is an ordinary session.
  put(home, ".openclaw/agents/main/sessions/my.checkpoint.notes.jsonl", jsonl(ocEvent("plain", { input: 1, output: 1 })));
  const rows = await read("openclaw", home);
  assert.deepEqual(rows.map((r) => [r.key, ...nums(r)]).sort(), [[`openclaw:a1:${OC_MS}:100:50`, 100, 50, 200, 0], [`openclaw:plain:${OC_MS}:1:1`, 1, 1, 0, 0]]);
});

test("F3 qwen: thoughts are not added when the total is 0 or missing (OpenAI-compatible providers keep them inside candidates)", async () => {
  const home = tempHome();
  const row = (uuid, u) => ({ uuid, sessionId: "s1", timestamp: "2026-05-01T12:00:00Z", type: "assistant", model: "qwen3-coder-plus", usageMetadata: u });
  put(home, ".qwen/projects/p1/chats/s1.jsonl", jsonl(
    row("zero", { promptTokenCount: 1000, candidatesTokenCount: 200, thoughtsTokenCount: 50, totalTokenCount: 0 }),
    row("missing", { promptTokenCount: 1000, candidatesTokenCount: 200, thoughtsTokenCount: 50 }),
    // Gemini-style: the total lists thoughts apart, so they are added.
    row("apart", { promptTokenCount: 1000, candidatesTokenCount: 200, thoughtsTokenCount: 50, totalTokenCount: 1250 }),
    // The total shows room for only part of the thoughts.
    row("partial", { promptTokenCount: 1000, candidatesTokenCount: 200, thoughtsTokenCount: 50, totalTokenCount: 1220 }),
    // No candidates and no total: the thoughts are all there is.
    row("thoughts-only", { promptTokenCount: 10, thoughtsTokenCount: 7, totalTokenCount: 0 }),
  ));
  const rows = await read("qwen", home);
  assert.deepEqual(Object.fromEntries(rows.map((r) => [r.key.split(":").pop(), r.output])), { zero: 200, missing: 200, apart: 250, partial: 220, "thoughts-only": 7 });
});

test("F6 openclaw: only <root>/agents is searched; the workspace and agent-owned Codex homes are not", async () => {
  const home = tempHome();
  put(home, ".openclaw/workspace/notes/exported-session.jsonl", jsonl(ocEvent("w1", { input: 7, output: 3 })));
  put(home, ".openclaw/agents/main/agent/codex-home/sessions/2026/10/05/rollout-x.jsonl", jsonl(ocEvent("c1", { input: 6, output: 3 })));
  put(home, ".openclaw/agents/main/agent/cli-auth/codex/default/sessions/rollout-y.jsonl", jsonl(ocEvent("c2", { input: 5, output: 3 })));
  put(home, ".openclaw/agents/main/sessions/sess-a.jsonl", jsonl(OC_CALL));
  const rows = await read("openclaw", home);
  assert.deepEqual(rows.map((r) => r.key), [`openclaw:a1:${OC_MS}:100:50`]);
  assert.deepEqual(byId.openclaw.files({ home }).map((f) => path.basename(f)), ["sess-a.jsonl"]);
});

test("F7 openclaw: rows mirrored from a Codex app-server turn are not counted (Codex keeps its own rollout)", async () => {
  const home = tempHome();
  put(home, ".openclaw/agents/main/sessions/sess-a.jsonl", jsonl(
    ocEvent("m1", { input: 400, output: 300, cacheRead: 800, cacheWrite: 0, totalTokens: 1500 }, { provider: "openai", model: "gpt-5.2-codex", idempotencyKey: "codex-app-server:thread-1:turn-7:assistant", __openclaw: { mirrorOrigin: "codex-app-server", mirrorIdentity: "turn-7:assistant" } }),
    ocEvent("m2", { input: 40, output: 30 }, { provider: "openai", model: "gpt-5.2-codex", __openclaw: { mirrorOrigin: "codex-app-server" } }),
    ocEvent("m3", { input: 41, output: 31 }, { provider: "openai", model: "gpt-5.2-codex", idempotencyKey: "codex-app-server:thread-1" }),
    ocEvent("p1", { input: 10, output: 5 }),
  ));
  const rows = await read("openclaw", home);
  assert.deepEqual(rows.map((r) => [r.key, ...nums(r)]), [[`openclaw:p1:${OC_MS}:10:5`, 10, 5, 0, 0]]);
});

test("F8 droid: custom model names are normalized like the references (no double hyphen)", async () => {
  const home = tempHome();
  put(home, ".factory/sessions/p/x.settings.json", { model: "custom:Claude-Opus-4.5-Thinking-[Anthropic]-0", providerLock: "anthropic", providerLockTimestamp: "2026-02-01T00:00:00Z", tokenUsage: { inputTokens: 1, outputTokens: 1 } });
  put(home, ".factory/sessions/p/y.settings.json", { model: "custom:Claude-Sonnet-4-[Anthropic]", providerLock: "anthropic", providerLockTimestamp: "2026-02-01T00:00:00Z", tokenUsage: { inputTokens: 1, outputTokens: 1 } });
  const rows = await read("droid", home);
  assert.deepEqual(rows.map((r) => r.model).sort(), ["claude-opus-4-5-thinking-0", "claude-sonnet-4"]);
});

test("openclaw store: one call in SQLite, live JSONL, a fork, a checkpoint and deleted archives gives exactly one record", { skip: !sqlite && "node:sqlite is missing" }, async () => {
  const home = tempHome(), agents = path.join(home, ".openclaw", "agents");
  const noTime = { type: "message", id: "t1", message: { role: "assistant", model: "claude-opus-4-test", provider: "anthropic", usage: { input: 3, output: 2 } } };
  const fromWindow = { type: "message", id: "w1", message: { role: "assistant", usage: { input: 11, output: 4, cacheRead: 5 }, timestamp: OC_MS + 1000 } };
  const mirror = ocEvent("m1", { input: 400, output: 300 }, { idempotencyKey: "codex-app-server:th:tu:assistant" });
  const rows = [
    { session: "sess-b", window: ["openai", "gpt-5-test"] },
    { session: "sess-a", seq: 0, event: { type: "model_change", id: "mc", provider: "anthropic", modelId: "claude-opus-4-test" }, created: OC_MS - 5000 },
    { session: "sess-a", seq: 1, event: OC_CALL, created: OC_MS },
    { session: "sess-a", seq: 2, event: noTime, created: OC_MS + 10 },
    { session: "sess-a", seq: 3, event: '{"usage":"broken",}', created: OC_MS + 11 },
    { session: "sess-a", seq: 4, event: mirror, created: OC_MS + 12 },
    // the fork copy: same ids, times and usage, but the store fills in a later created_at
    { session: "sess-fork", seq: 0, event: OC_CALL, created: OC_MS + 900000 },
    { session: "sess-fork", seq: 1, event: noTime, created: OC_MS + 900010 },
    { session: "sess-b", seq: 0, event: fromWindow, created: OC_MS + 1000 },
  ];
  const zstd = typeof zlib.zstdCompressSync === "function";
  if (zstd) rows.push({ session: "sess-z", seq: 0, event: ocEvent("z1", { input: 21, output: 2 }), created: OC_MS, zstd: true });
  ocDb(path.join(agents, "main", "agent", "openclaw-agent.sqlite"), rows, [
    { session: "sess-old", generation: "g1", created: OC_MS + 2000, lines: [{ type: "session", id: "s" }, OC_CALL, ocEvent("arch-only", { input: 30, output: 3 })] },
  ]);
  put(agents, "main/sessions/sess-a.jsonl", jsonl({ type: "session", id: "s" }, OC_CALL, noTime));
  put(agents, "main/sessions/sess-fork.jsonl", jsonl(OC_CALL));
  put(agents, "main/sessions/sess-a.checkpoint.11111111-1111-4111-8111-111111111111.jsonl", jsonl(OC_CALL));
  put(agents, "main/sessions/sess-old.jsonl.deleted.1791194500000", jsonl(OC_CALL));
  put(agents, "main/session-sqlite-import-archive/agent-main.sess-a.jsonl.imported-2026-10-06", jsonl(OC_CALL));
  if (typeof zlib.zstdCompressSync === "function") fs.writeFileSync(path.join(agents, "main", "sessions", "sess-a.jsonl.reset.x.zst"), zlib.zstdCompressSync(Buffer.from(jsonl(OC_CALL))));

  const got = await read("openclaw", home);
  got.forEach(shape);
  const by = Object.fromEntries(got.map((r) => [r.key, r]));
  // The one call, everywhere: exactly one record with its own numbers and time.
  assert.equal(got.filter((r) => r.key.startsWith("openclaw:a1:")).length, 1);
  assert.deepEqual(nums(by[`openclaw:a1:${OC_MS}:100:50`]), [100, 50, 200, 0]);
  assert.equal(by[`openclaw:a1:${OC_MS}:100:50`].time, new Date(OC_MS).toISOString());
  assert.equal(by[`openclaw:a1:${OC_MS}:100:50`].model, "claude-opus-4-test");
  // No time of its own: keyed by id and usage only, dated by the first store row.
  assert.deepEqual(nums(by["openclaw:t1:3:2"]), [3, 2, 0, 0]);
  assert.equal(by["openclaw:t1:3:2"].time, new Date(OC_MS + 10).toISOString());
  // Model and provider from session_windows when the transcript names none.
  assert.deepEqual([by[`openclaw:w1:${OC_MS + 1000}:11:4`].provider, by[`openclaw:w1:${OC_MS + 1000}:11:4`].model], ["openai", "gpt-5-test"]);
  assert.deepEqual(nums(by[`openclaw:arch-only:${OC_MS}:30:3`]), [30, 3, 0, 0]);
  const expected = [`openclaw:a1:${OC_MS}:100:50`, `openclaw:arch-only:${OC_MS}:30:3`, "openclaw:t1:3:2", `openclaw:w1:${OC_MS + 1000}:11:4`];
  if (zstd) expected.push(`openclaw:z1:${OC_MS}:21:2`);
  assert.deepEqual(got.map((r) => r.key).sort(), expected.sort());
  // The database is left as it was.
  const db = path.join(agents, "main", "agent", "openclaw-agent.sqlite"), before = fs.readFileSync(db);
  await read("openclaw", home);
  assert.ok(before.equals(fs.readFileSync(db)));
});

test("openclaw store: without node:sqlite the JSONL files are still read", () => {
  const home = tempHome();
  put(home, ".openclaw/agents/main/sessions/sess-a.jsonl", jsonl(OC_CALL));
  const mod = new URL("../scripts/agents-files.mjs", import.meta.url).href;
  const code = `const { AGENTS } = await import(${JSON.stringify(mod)}); let sqlite = true; try { await import("node:sqlite"); } catch { sqlite = false; }
    const out = []; for await (const r of AGENTS.find((a) => a.id === "openclaw").read({ home: ${JSON.stringify(home)}, env: {} })) out.push([r.key, r.input, r.output, r.cacheRead]);
    console.log(JSON.stringify({ sqlite, out }));`;
  const res = JSON.parse(execFileSync(process.execPath, ["--no-experimental-sqlite", "--no-warnings", "--input-type=module", "-e", code], { encoding: "utf8", cwd: path.dirname(fileURLToPath(import.meta.url)) }));
  assert.deepEqual(res, { sqlite: false, out: [[`openclaw:a1:${OC_MS}:100:50`, 100, 50, 200]] });
});

test("cline and roo: VS Code Remote's ~/.vscode-server folder is searched", async () => {
  const home = tempHome();
  const ts = Date.UTC(2026, 10, 1);
  const say = (text) => [{ ts, type: "say", say: "api_req_started", text: JSON.stringify(text), modelInfo: { modelId: "claude-sonnet-4-test", providerId: "anthropic" } }];
  put(home, ".vscode-server/data/User/globalStorage/saoudrizwan.claude-dev/tasks/t1/ui_messages.json", say({ tokensIn: 10, tokensOut: 2 }));
  put(home, ".vscode-server/data/User/globalStorage/rooveterinaryinc.roo-cline/tasks/r1/ui_messages.json", say({ tokensIn: 10, tokensOut: 2, cacheReads: 4 }));
  assert.deepEqual((await read("cline", home)).map((r) => [r.key, ...nums(r)]), [[`cline:task:t1:${ts}`, 10, 2, 0, 0]]);
  assert.deepEqual((await read("roo", home)).map((r) => [r.key, ...nums(r)]), [[`roo:r1:${ts}`, 6, 2, 4, 0]]);
});

test("grok: a session copied under a new id counts once when the turn has an eventId; without one the session stays in the key", async () => {
  const home = tempHome();
  const t = Date.UTC(2026, 8, 1, 8, 0, 0);
  const turn = (session, event) => ({ timestamp: t, params: { sessionId: session, update: { sessionUpdate: "turn_completed", usage: { inputTokens: 300, outputTokens: 7, cachedReadTokens: 100 } }, _meta: { ...(event ? { eventId: event } : {}), agentTimestampMs: t } } });
  put(home, ".grok/sessions/p/gs1/updates.jsonl", jsonl(turn("gs1", "e1"), turn("gs1")));
  put(home, ".grok/sessions/p/gs2/updates.jsonl", jsonl(turn("gs2", "e1"), turn("gs2")));
  const rows = await read("grok", home);
  assert.deepEqual(rows.map((r) => r.key).sort(), ["grok:ev:e1:unknown", `grok:gs1:${new Date(t).toISOString()}:unknown:200,7,100,0`, `grok:gs2:${new Date(t).toISOString()}:unknown:200,7,100,0`]);
  assert.ok(rows.every((r) => r.input === 200 && r.output === 7 && r.cacheRead === 100));
});
