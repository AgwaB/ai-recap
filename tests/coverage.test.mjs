// Logs and numbers of people the first version counted wrong: moved or linked folders, other vendors behind Claude Code, local models,
// odd times and encodings, broken numbers, older Codex and Antigravity logs, Cursor CSVs from Excel, GitHub noreply commits. All made up.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import { spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import zlib from "node:zlib";
import { normal } from "../scripts/prices.mjs";
import { asset, buildNames, commit, gunzipText, hasGit, initRepo, loadCards, node, sandbox } from "./helpers.mjs";

// collect.mjs run: its output and its records as objects.
const collect = (sb, args = [], env = sb.env) => {
  const out = sb.at("r.tsv.gz"), r = node({ ...sb, env }, "collect.mjs", ["run", "--year", "2026", "--out", out, ...args]);
  assert.equal(r.status, 0, r.stderr);
  const rows = gunzipText(out).split("\n").filter((l) => l && l[0] !== "#").map((l) => { const [src, , time, provider, model, ...v] = l.split("\t"); return { src, time, provider, model, v: v.slice(0, 4).map(Number) }; });
  return { res: JSON.parse(r.stdout), rows, out };
};
const detect = (sb, env = sb.env) => { const r = node({ ...sb, env }, "collect.mjs", ["detect", "--year", "2026"]); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout); };
const build = (sb, records) => { fs.mkdirSync(sb.at("out"), { recursive: true }); const r = node(sb, "build.mjs", ["--year", "2026", "--records", records, "--out", sb.at("out", "recap.html")]); assert.equal(r.status, 0, r.stderr); return { json: JSON.parse(fs.readFileSync(sb.at("out", "recap.json"), "utf8")), html: fs.readFileSync(sb.at("out", "recap.html"), "utf8") }; };
const records = (sb, rows) => { const f = sb.at("in.tsv.gz"); fs.writeFileSync(f, zlib.gzipSync(rows.map((r) => r.join("\t")).join("\n") + "\n")); return f; };
const { nice } = buildNames();
const linkJs = () => new Function("document", "SITE", "LANG", fs.readFileSync(asset("cards.js"), "utf8") + "\n" + fs.readFileSync(asset("link.js"), "utf8") + "\nreturn { ok, pack, unpack }")({ createElement: () => ({ getContext: () => ({ font: "", measureText: (t) => ({ width: String(t).length * 10 }) }) }) }, "", "en");
const texts = (svg) => [...String(svg ?? "").matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
const claudeLine = (t, model, i, o, extra = {}) => ({ type: "assistant", uuid: `u${t}${model}${i}`, timestamp: t, message: { id: `m${t}${model}${i}`, model, usage: { input_tokens: i, output_tokens: o, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } }, ...extra });
const piLine = (t, provider, model, i, o, id = `${t}${model}`) => ({ type: "message", timestamp: t, message: { role: "assistant", provider, model, timestamp: Date.parse(t), responseId: id, usage: { input: i, output: o, cacheRead: 0, cacheWrite: 0 } } });
const sum = (rows) => rows.reduce((a, r) => a + r.v.reduce((x, y) => x + y, 0), 0);

describe("1, 2: moved and linked log folders", () => {
  test("CLAUDE_CONFIG_DIR, CODEX_HOME and PI_CODING_AGENT_DIR are read, also by habits.mjs; a folder named twice counts once", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    sb.jsonl("moved/claude/projects/p/a.jsonl", [claudeLine("2026-05-01T10:00:00Z", "claude-sonnet-4-5", 100, 10)]);
    sb.write("moved/claude/stats-cache.json", JSON.stringify({ firstSessionDate: "2026-01-01T00:00:00Z", lastComputedDate: "2026-02-01", dailyModelTokens: [{ date: "2026-01-10", tokensByModel: { "claude-opus-4-5": 500 } }], modelUsage: {} }));
    sb.jsonl("moved/codex/sessions/2026/05/01/rollout.jsonl", [{ timestamp: "2026-05-01T10:00:00Z", type: "turn_context", payload: { model: "gpt-5.5" } }, { timestamp: "2026-05-01T10:00:01Z", type: "event_msg", payload: { type: "token_count", info: { total_token_usage: { input_tokens: 200, cached_input_tokens: 0, output_tokens: 20 }, last_token_usage: { input_tokens: 200, cached_input_tokens: 0, output_tokens: 20 } } } }]);
    const said = ["continue", "yes", "continue", "ok"].map((w, n) => ({ type: "message", timestamp: `2026-05-01T1${n}:00:00Z`, message: { role: "user", content: w } }));
    sb.jsonl("moved/pi/sessions/p/s.jsonl", [piLine("2026-05-01T10:00:00Z", "anthropic", "claude-opus-4-5", 300, 30), ...said]);
    const env = { ...sb.env, CLAUDE_CONFIG_DIR: sb.at("moved/claude"), CODEX_HOME: sb.at("moved/codex"), PI_CODING_AGENT_DIR: sb.at("moved/pi") };
    const { res } = collect(sb, [], env);
    assert.deepEqual(Object.fromEntries(Object.entries(res.stats).map(([k, v]) => [k, v.tokens])), { pi: 330, "claude-code": 110, "codex-cli": 220 });
    assert.ok(gunzipText(sb.at("r.tsv.gz")).includes("#day\tclaude-code\tanthropic\t2026-01-10"), "stats-cache.json of the moved folder");
    const h = node({ ...sb, env }, "habits.mjs", ["--year", "2026", "--out", sb.at("h.json")]);
    assert.equal(JSON.parse(h.stdout).prompts, 4);
    // The usual folder named again through the variable, and a link to it: one folder, read once.
    sb.jsonl(".codex/sessions/x.jsonl", [{ timestamp: "2026-05-02T10:00:00Z", type: "event_msg", payload: { type: "token_count", info: { total_token_usage: { input_tokens: 5, output_tokens: 1 }, last_token_usage: { input_tokens: 5, output_tokens: 1 } } } }]);
    fs.symlinkSync(sb.at(".codex"), sb.at("codex-link"), process.platform === "win32" ? "junction" : "dir");
    assert.equal(detect(sb, { ...sb.env, CODEX_HOME: sb.at("codex-link") }).found.codex.files, 1);
  });

  test("linked files and folders inside log folders are read once each, and a link loop ends", { skip: process.platform === "win32" && "a file link needs extra rights on Windows" }, (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const a = sb.jsonl("elsewhere/a.jsonl", [claudeLine("2026-05-01T10:00:00Z", "claude-sonnet-4-5", 100, 10)]);
    sb.jsonl("elsewhere/dir/b.jsonl", [claudeLine("2026-05-02T10:00:00Z", "claude-sonnet-4-5", 1000, 10)]);
    fs.mkdirSync(sb.at(".claude/projects/p"), { recursive: true });
    fs.symlinkSync(a, sb.at(".claude/projects/p/link.jsonl"));
    fs.symlinkSync(a, sb.at(".claude/projects/p/again.jsonl"));
    fs.symlinkSync(sb.at("elsewhere/dir"), sb.at(".claude/projects/linked"), process.platform === "win32" ? "junction" : "dir");
    fs.symlinkSync(sb.at(".claude/projects"), sb.at(".claude/projects/p/loop"), process.platform === "win32" ? "junction" : "dir");
    assert.equal(detect(sb).found.claude.files, 2);
    assert.equal(collect(sb).res.stats["claude-code"].tokens, 1120);
  });
});

describe("3, 4, 5: providers and model names", () => {
  test("Claude Code pointed at other makers counts for them; Bedrock and Vertex names read and price as Claude; an ARN reads Claude", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const arn = "arn:aws:bedrock:us-east-1:123456789012:application-inference-profile/zq7private";
    sb.jsonl(".claude/projects/p/a.jsonl", [["glm-4.6", 1e3], ["deepseek-chat", 2e3], ["kimi-k2-turbo", 3e3], ["qwen3-coder-plus", 4e3], ["MiniMax-M2", 5e3], ["us.anthropic.claude-sonnet-4-5-20250929-v1:0", 6e5], ["claude-sonnet-4-5@20250929", 4e5], [arn, 10]].map(([m, n], i) => claudeLine(`2026-05-0${1 + (i % 8)}T10:00:00Z`, m, n, 0)));
    const { out } = collect(sb), { json, html } = build(sb, out);
    assert.deepEqual(Object.fromEntries(json.plat.map(([n, v]) => [n, v])), { Claude: 1000010, "Z.ai": 1e3, DeepSeek: 2e3, Kimi: 3e3, Alibaba: 4e3, MiniMax: 5e3 });
    assert.deepEqual(json.mod[0], ["Sonnet 4.5", 1e6]);
    assert.equal(nice(arn, "anthropic"), "Claude");
    assert.ok(json.usd > 0 && json.cov >= 0.98, `usd ${json.usd} cov ${json.cov}`);
    for (const bad of ["zq7private", "123456789012", "arn:", "us.anthropic", "V1:0"]) assert.ok(!html.includes(bad) && !JSON.stringify(json).includes(bad), bad);
  });

  test("public families in their makers' spelling; through local tools and unlisted providers only allowed parts of a public family", () => {
    const want = { "zai glm-5.2": "GLM-5.2", "zai glm-4.7-flash": "GLM-4.7 Flash", "moonshot kimi-k3": "Kimi K3", "alibaba qwen3.8-max": "Qwen3.8 Max", "alibaba qwen3-coder-plus": "Qwen3 Coder Plus", "deepseek deepseek-v4.1-flash": "DeepSeek V4.1 Flash", "google gemini-4-neon": "Gemini 4 Neon", "xai grok-4.20-0309-reasoning": "Grok 4.20", "mistral mistral-large-latest": "Mistral Large", "openrouter meta-llama/llama-4-maverick": "Llama 4 Maverick", "minimax MiniMax-M4": "MiniMax M4",
      "ollama qwen3:32b": "Qwen3 32B", "lmstudio llama-3.3-70b": "Llama 3.3 70B", "ollama qwen3-acme-finance-ft": "Qwen3", "ollama zorblax-private:7b": "", "acmecloud glm-4.6-zorblax-tuned": "GLM-4.6", "openrouter zorblax/zorblax-llm": "", "anthropic zorblax-coder": "", "openai ft:gpt-4o-mini:zorblax::x1": "GPT-4o Mini", "openai gpt-5.5": "GPT-5.5", "openai gpt-5.1-codex-max": "GPT-5.1 Codex Max", "anthropic claude-opus-4-5": "Opus 4.5",
      // The same gate for public services: a deployment, a company proxy or a custom model name never shows; known products without a price do.
      "openai-codex contoso-gpt4-prod": "", "openai acmecorp-sales-bot": "", "zai zai-acme-finance": "", "droid acmecorp-model-7": "", "github-copilot contoso-helper": "", "cursor contoso-fast": "", "amp contoso": "", "openai-codex acme-internal-llm:latest": "",
      "cursor composer-1": "Composer 1", "cursor composer-2.5-fast": "Composer 2.5 Fast", "cursor cursor-grok-4.6-high-fast": "Grok 4.6 Fast", "openai-codex codex-auto-review": "Codex Auto Review", "kimi kimi-for-coding": "Kimi", "openai codex-mini-latest": "Codex Mini",
      // Bedrock's global and government prefixes (D6).
      "anthropic global.anthropic.claude-sonnet-4-5-20250929-v1:0": "Sonnet 4.5", "anthropic us-gov.anthropic.claude-sonnet-4-5-20250929-v1:0": "Sonnet 4.5" };
    assert.deepEqual(Object.fromEntries(Object.keys(want).map((k) => [k, nice(k.slice(k.indexOf(" ") + 1), k.split(" ")[0])])), want);
    for (const id of ["global.anthropic.claude-sonnet-4-5-20250929-v1:0", "us-gov.anthropic.claude-sonnet-4-5-20250929-v1:0", "us.anthropic.claude-sonnet-4-5-20250929-v1:0"]) assert.equal(normal(id), "claude-sonnet-4-5", id); // priced like the plain id
  });

  test("every shown name, month by month, for the rest of the list", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const rows = [["ollama", "qwen3:32b"], ["lmstudio", "llama-3.3-70b"], ["ollama", "qwen3-acme-finance-ft"], ["acmecloud", "glm-4.6-zorblax-tuned"], ["openai", "ft:gpt-4o-mini:zorblax::x1"], ["openai", "gpt-5.5"], ["anthropic", "claude-opus-4-5"], ["ollama", "zorblax-private:7b"], ["anthropic", "zorblax-coder"]];
    const { json } = build(sb, records(sb, rows.map(([p, m], i) => ["pi", "k" + i, `2026-${String(1 + i).padStart(2, "0")}-10T12:00:00`, p, m, 1e6, 0, 0, 0])));
    assert.deepEqual(json.mon.map(([, n]) => n), ["Qwen3 32B", "Llama 3.3 70B", "Qwen3", "GLM-4.6", "GPT-4o Mini", "GPT-5.5", "Opus 4.5", "Other", "Other"]);
  });

  test("nm counts hidden models too; the ranking stops above the first hidden model; a month hidden models won shows Other", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const row = (k, prov, model, n, m = "05") => ["pi", k, `2026-${m}-01T12:00:00`, prov, model, n, 0, 0, 0];
    const { json } = build(sb, records(sb, [row("a", "anthropic", "claude-sonnet-4-5-20250929", 2e6), row("b", "anthropic", "claude-sonnet-4-5", 15e5), row("c", "anthropic", "claude-haiku-4-5", 12e5), row("d", "cline", "acme-local-a", 11e5), row("e", "openai-codex", "gpt-5-codex", 5e5), row("f", "anthropic", "claude-opus-4-5", 1e6, "06"), row("g", "openrouter", "acme/secret-c", 9e5, "06"), row("h", "cline", "acme-local-b", 9e5, "06")]));
    assert.deepEqual(json.mod, [["Sonnet 4.5", 35e5], ["Haiku 4.5", 12e5]]);
    assert.equal(json.nm, 4); // Sonnet, Haiku, Opus and acme-local-a reach a million; the names of the hidden one stay out
    assert.deepEqual(json.mon.map(([m, n]) => [m, n]), [[5, "Sonnet 4.5"], [6, "Other"]]);
  });

  test("a year of one shown and three hidden models is no One-Model Loyalist; the model card counts all four; a link keeps it true", async (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const rows = []; for (let i = 0; i < 300; i++) for (const [p, m] of [["anthropic", "claude-opus-4-5"], ["cline", "acme-local-a"], ["cline", "acme-local-b"], ["openrouter", "acme/secret-c"]]) rows.push(["pi", `${p}${m}${i}`, new Date(Date.UTC(2026, 0, 1 + i, 9 + (i % 9))).toISOString().slice(0, 19), p, m, 1e5, 0, 0, 0]);
    const { json } = build(sb, records(sb, rows)), L = linkJs(), back = await L.unpack(await L.pack(json));
    assert.deepEqual(json.mod, [["Opus 4.5", 3e7]]); assert.equal(json.nm, 4);
    for (const lang of ["en", "ko"]) for (const d of [json, back]) {
      const c = loadCards(lang), s = c.STR[lang], ty = c.typeOf(d);
      assert.notEqual(ty.key, "loyal"); assert.ok(![ "Only ever one model", "1년 내내 한 모델"].includes(ty.why), ty.why);
      assert.ok(texts(c.CARDS.model(d, s)).join(" ").includes(lang === "en" ? "Out of 4 models" : "모두 4개"));
    }
    // One model and nothing hidden: the loyalist, in recap.json and through a link.
    const one = build(sb, records(sb, rows.filter((r) => r[3] === "anthropic"))).json, c = loadCards("en");
    for (const d of [one, await L.unpack(await L.pack(one))]) { assert.equal(c.typeOf(d).key, "loyal"); assert.equal(c.typeOf(d).why, "Only ever one model"); }
  });

  test("a year of only hidden models has no model card and no crowned month, and its link opens without a model", async (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const { json } = build(sb, records(sb, [1, 2, 3, 4].map((m) => ["pi", "k" + m, `2026-0${m}-10T12:00:00`, "cline", "acme-local-a", 1e6, 0, 0, 0])));
    const L = linkJs(), back = await L.unpack(await L.pack(json)), c = loadCards("en");
    assert.deepEqual(json.mod, []); assert.deepEqual(back.mod, []); assert.ok(L.ok(json));
    for (const d of [json, back]) { assert.equal(c.CARDS.model(d, c.STR.en), null); assert.equal(c.CARDS.throne(d, c.STR.en), null); assert.notEqual(c.typeOf(d).key, "loyal"); assert.ok(!c.receipt(d, c.STR.en).includes(c.STR.en.rModel)); }
  });
});

// Protocol buffers as Antigravity writes them: numbers as varints, everything else length-delimited.
const pb = (fields) => Buffer.concat(fields.map(([n, v]) => { const vi = (x) => { const o = []; do { let b = x % 128; x = Math.floor(x / 128); if (x) b |= 128; o.push(b); } while (x); return Buffer.from(o); }; if (typeof v === "number") return Buffer.concat([vi(n * 8), vi(v)]); const b = Array.isArray(v) ? pb(v) : Buffer.from(v); return Buffer.concat([vi(n * 8 + 2), vi(b.length), b]); }));
const sec = (iso) => Date.parse(iso) / 1000;
function agDb(file, { calls, steps = [], began }) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("CREATE TABLE gen_metadata (idx INTEGER, data BLOB); CREATE TABLE steps (idx INTEGER, step_type INTEGER, metadata BLOB); CREATE TABLE trajectory_metadata_blob (data BLOB);");
  calls.forEach(({ id, at, n }, i) => db.prepare("INSERT INTO gen_metadata VALUES (?, ?)").run(i, pb([[1, [[4, [[2, n], [3, 10], [7, id], [11, id]]], ...(at ? [[9, [[4, [[1, sec(at)]]]]]] : []), [19, "gemini-3.5-flash"]]]])));
  for (const [id, at] of steps) db.prepare("INSERT INTO steps VALUES (0, 15, ?)").run(pb([[1, [[1, sec(at)]]], [9, [[11, id]]]]));
  if (began) db.prepare("INSERT INTO trajectory_metadata_blob VALUES (?)").run(pb([[2, [[1, sec(began)]]]]));
  db.close();
}

describe("6, 7: Antigravity and Codex", () => {
  test("Antigravity: each call at its own time (call, step by response id, start of the conversation), file time last; ACP conversations count", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const f = sb.at(".gemini/antigravity-cli/conversations/c1.db");
    agDb(f, { calls: [{ id: "r1", at: "2026-03-01T09:00:00Z", n: 100 }, { id: "r2", n: 200 }, { id: "r3", n: 300 }], steps: [["r2", "2026-03-02T10:00:00Z"]], began: "2026-02-28T08:00:00Z" });
    agDb(sb.at(".gemini/antigravity-acp/conversations/c2.db"), { calls: [{ id: "r4", n: 400 }] });
    for (const x of [f, sb.at(".gemini/antigravity-acp/conversations/c2.db")]) fs.utimesSync(x, new Date("2026-11-20T12:00:00Z"), new Date("2026-11-20T12:00:00Z"));
    const times = Object.fromEntries(collect(sb).rows.map((r) => [r.v[0], r.time]));
    assert.deepEqual(times, { 100: "2026-03-01T09:00:00", 200: "2026-03-02T10:00:00", 300: "2026-02-28T08:00:00", 400: "2026-11-20T12:00:00" });
  });

  test("Codex: running totals only, equal first calls of two sessions, forks, and the model from session_meta", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const tc = (time, total, last) => ({ timestamp: time, type: "event_msg", payload: { type: "token_count", info: { total_token_usage: total, ...(last ? { last_token_usage: last } : {}) } } });
    const u = (i, o) => ({ input_tokens: i, cached_input_tokens: 0, output_tokens: o });
    sb.jsonl(".codex/sessions/old.jsonl", [{ timestamp: "2026-04-01T09:00:00Z", type: "session_meta", payload: { id: "s0", model: "gpt-5.5" } }, tc("2026-04-01T09:00:01Z", u(1000, 100)), tc("2026-04-01T09:00:02Z", u(2500, 300)), tc("2026-04-01T09:00:03Z", u(2500, 300))]);
    sb.jsonl(".codex/sessions/a.jsonl", [tc("2026-04-02T09:00:00Z", u(8000, 120), u(8000, 120))]);
    sb.jsonl(".codex/sessions/b.jsonl", [tc("2026-04-02T15:00:00Z", u(8000, 120), u(8000, 120))]);
    // A fork copies the calls of its parent, here with other times, and adds its own.
    sb.jsonl(".codex/sessions/p.jsonl", [tc("2026-04-03T09:00:00Z", u(50, 5), u(50, 5)), tc("2026-04-03T09:01:00Z", u(150, 10), u(100, 5))]);
    sb.jsonl(".codex/sessions/q.jsonl", [tc("2026-04-03T09:08:00Z", u(50, 5), u(50, 5)), tc("2026-04-03T09:09:00Z", u(150, 10), u(100, 5)), tc("2026-04-03T09:10:00Z", u(1150, 20), u(1000, 10))]);
    const { rows } = collect(sb);
    const old = rows.filter((r) => r.time.startsWith("2026-04-01"));
    assert.deepEqual(old.map((r) => [r.model, r.v[0], r.v[1]]), [["gpt-5.5", 1000, 100], ["gpt-5.5", 1500, 200]]);
    assert.equal(sum(rows.filter((r) => r.time.startsWith("2026-04-02"))), 16240);
    assert.equal(sum(rows.filter((r) => r.time.startsWith("2026-04-03"))), 55 + 105 + 1010);
  });
});

describe("8, 9, 10: times, encodings, numbers and older Claude logs", () => {
  test("times with an offset, without a zone (local time) and in seconds", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    sb.jsonl(".claude/projects/p/a.jsonl", [claudeLine("2026-05-01T23:30:00+09:00", "claude-sonnet-4-5", 1, 0), claudeLine("2026-05-02T23:30:00", "claude-sonnet-4-5", 2, 0)]);
    const pi = piLine("2026-05-03T10:00:00Z", "anthropic", "claude-opus-4-5", 3, 0); pi.message.timestamp = sec("2026-05-03T10:00:00Z"); delete pi.timestamp;
    sb.jsonl(".pi/agent/sessions/p/s.jsonl", [pi]);
    const times = Object.fromEntries(collect(sb, [], { ...sb.env, TZ: "Asia/Seoul" }).rows.map((r) => [r.v[0], r.time]));
    assert.deepEqual(times, { 1: "2026-05-01T14:30:00", 2: "2026-05-02T14:30:00", 3: "2026-05-03T10:00:00" });
  });

  test("a byte order mark and UTF-16 files", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const text = (n) => [claudeLine(`2026-05-0${n}T10:00:00Z`, "claude-sonnet-4-5", 10 * n, 1), claudeLine(`2026-05-0${n}T11:00:00Z`, "claude-sonnet-4-5", 10 * n + 1, 1)].map((x) => JSON.stringify(x)).join("\n") + "\n";
    sb.write(".claude/projects/p/bom.jsonl", "\uFEFF" + text(1));
    fs.writeFileSync(sb.at(".claude/projects/p/le.jsonl"), Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text(2), "utf16le")]));
    assert.deepEqual(collect(sb).rows.map((r) => r.v[0]).sort(), [10, 11, 20, 21]);
  });

  test("numbers that are no count become 0; one call above a billion tokens is left out and counted", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const line = (t2, usage) => JSON.stringify({ type: "assistant", uuid: t2, timestamp: t2, message: { id: t2, model: "claude-sonnet-4-5", usage } });
    sb.write(".claude/projects/p/a.jsonl", [line("2026-05-01T10:00:00Z", { input_tokens: 100, output_tokens: 10 }), line("2026-05-01T11:00:00Z", { input_tokens: 5, output_tokens: 10, cache_read_input_tokens: -50 }).replace('"input_tokens":5', '"input_tokens":1e400'), line("2026-05-01T12:00:00Z", { input_tokens: 1e15, output_tokens: 1 })].join("\n") + "\n");
    const { res, rows } = collect(sb);
    assert.deepEqual(rows.map((r) => r.v).sort(), [[0, 10, 0, 0], [100, 10, 0, 0]]);
    assert.equal(res.tooLarge, 1);
  });

  test("Claude lines without message.id are one answer by requestId", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const l = (uuid, o) => ({ type: "assistant", uuid, requestId: "req_1", timestamp: "2026-05-01T10:00:00Z", message: { model: "claude-sonnet-4-5", usage: { input_tokens: 100, output_tokens: o } } });
    sb.jsonl(".claude/projects/p/a.jsonl", [l("u1", 20), l("u2", 50)]);
    assert.deepEqual(collect(sb).rows.map((r) => r.v), [[100, 50, 0, 0]]);
  });

  test("a year known only from all-time totals stops with one sentence that says what was found", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    sb.write(".claude/stats-cache.json", JSON.stringify({ firstSessionDate: "2026-03-01T00:00:00Z", lastComputedDate: "2026-04-29", modelUsage: { "claude-opus-4-5": { inputTokens: 1e6, outputTokens: 2e6, cacheReadInputTokens: 3e7, cacheCreationInputTokens: 1e6 } } }));
    const r = node(sb, "recap.mjs", ["--year", "2026", "--no-browser", "--dir", sb.at("out")]);
    assert.equal(r.status, 1);
    assert.equal(r.stderr.trim(), "Only Claude Code's all-time totals were found for 2026 (34,000,000 tokens), with no days or calls, so there is nothing the cards could show.");
    assert.equal(r.stdout, ""); assert.equal(fs.existsSync(sb.at("out", "recap.html")), false);
  });
});

describe("11, 13, 14: the records file, Cursor CSVs and detect", () => {
  test("records are written under a temporary name: a run that stops leaves the last file as it was", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    sb.jsonl(".claude/projects/p/a.jsonl", [claudeLine("2026-05-01T10:00:00Z", "claude-sonnet-4-5", 1, 0)]); // logs are read before the CSV, which then fails
    const out = sb.at("r.tsv.gz"); fs.writeFileSync(out, "last good file");
    const r = node(sb, "collect.mjs", ["run", "--year", "2026", "--out", out, "--cursor-csv", sb.at("missing.csv")]);
    assert.notEqual(r.status, 0);
    assert.equal(fs.readFileSync(out, "utf8"), "last good file");
    assert.equal(fs.existsSync(out + ".part"), false);
  });

  test("Cursor CSV: a date without a time counts at noon, equal rows are separate calls, ';' as Excel writes it, overlapping exports count once", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const a = sb.write("a.csv", "Date,Model,Input (w/o Cache Write),Output Tokens,Cache Read,Input (w/ Cache Write),Total Tokens\n2026-05-01,gpt-5,100,10,0,0,110\n2026-05-02,gpt-5,100,10,0,0,110\n2026-05-02,gpt-5,100,10,0,0,110\n");
    const b = sb.write("b.csv", "\uFEFFDate;Model;Input (w/o Cache Write);Output Tokens;Cache Read;Input (w/ Cache Write);Total Tokens\n2026-05-02;gpt-5;100;10;0;0;110\n2026-05-03T08:00:00Z;gpt-5;1.000;5;0;0;1.005\n");
    const { rows } = collect(sb, ["--cursor-csv", a, "--cursor-csv", b]);
    assert.deepEqual(rows.map((r) => [r.time, r.v[0]]).sort(), [["2026-05-01T12:00:00", 100], ["2026-05-02T12:00:00", 100], ["2026-05-02T12:00:00", 100], ["2026-05-03T08:00:00", 1000]]);
  });

  test("detect names agents it does not read, logs this Node cannot read and the years of the files; run names the years of its records", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    sb.write(".aider.chat.history.md", "# aider chat\n"); fs.mkdirSync(sb.at(".continue")); fs.mkdirSync(sb.at(".codeium/windsurf"), { recursive: true }); fs.mkdirSync(sb.at(".junie"));
    sb.jsonl(".claude/projects/p/a.jsonl", [claudeLine("2025-05-01T10:00:00Z", "claude-sonnet-4-5", 1, 0)]);
    fs.utimesSync(sb.at(".claude/projects/p/a.jsonl"), new Date("2025-05-01T10:00:00Z"), new Date("2025-05-01T10:00:00Z"));
    const d = detect(sb);
    assert.deepEqual(d.notRead, ["Aider", "Continue", "Windsurf", "Junie"]);
    assert.deepEqual(d.cannotRead, {});
    assert.deepEqual(d.fileYears, { 2025: 1 });
    assert.deepEqual(collect(sb).res.years, { 2025: 1 });
  });
});

describe("12: git-stats.mjs", { skip: !hasGit && "git is not installed" }, () => {
  test("addresses without case; repositories behind a link; noreply commits only by my own noreply address, its id or login, or my github.user with the repository's name", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    sb.write(".gitconfig", "[user]\n\tname = Test Person\n\temail = Tester@Example.test\n[github]\n\tuser = tpgh\n");
    const repo = sb.at("ssd/code/app"); initRepo(sb, repo, "Tester@Example.test");
    const lines = (f) => "x\n".repeat(2 ** "abcdefgh".indexOf(f[0])); // a different number of lines for each commit, so the sum tells which ones counted
    const c = (f, email, name, day) => commit(sb, repo, { [f]: lines(f) }, { email, name, date: `2026-02-${day}T12:00:00Z` });
    c("a.txt", "tester@example.test", "Test Person", "01"); // mine, other case
    c("b.txt", "1234+tester@users.noreply.github.com", "Alex Stranger", "02"); // a stranger whose login is the name part of my address: not mine
    c("c.txt", "123+someone@users.noreply.github.com", "Test Person", "03"); // my name alone: not mine
    c("d.txt", "77+tpgh@users.noreply.github.com", "Test Person", "04"); // my github.user and this repository's user.name: mine
    c("e.txt", "78+tpgh@users.noreply.github.com", "Somebody", "05"); // my github.user with another name: not mine
    const other = sb.at("ssd/code/web"); initRepo(sb, other, "55+tp@users.noreply.github.com");
    for (const [f, email, day] of [["f.txt", "55+tp@users.noreply.github.com", "06"], ["g.txt", "55+renamed@users.noreply.github.com", "07"], ["h.txt", "tp@users.noreply.github.com", "08"]]) commit(sb, other, { [f]: lines(f) }, { email, name: "X", date: `2026-02-${day}T12:00:00Z` });
    fs.mkdirSync(sb.at("root")); fs.symlinkSync(sb.at("ssd/code"), sb.at("root/code"), process.platform === "win32" ? "junction" : "dir");
    const r = node(sb, "git-stats.mjs", ["--root", sb.at("root"), "--year", "2026", "--out", sb.at("g.json")]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), { repos: 2, commits: 5, added: 1 + 8 + 32 + 64 + 128, deleted: 0 });
  });

  test("a repository slower than the time limit is left out and counted", { skip: process.platform === "win32" && "needs a shell script as git" }, (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const repo = sb.at("root/app"); initRepo(sb, repo);
    commit(sb, repo, { "a.txt": "1\n" }, { date: "2026-02-01T12:00:00Z" });
    const gitBin = spawnSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).stdout.trim(), bin = sb.at("bin"); fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, "git"), `#!/bin/sh\nfor a in "$@"; do [ "$a" = log ] && sleep 5; done\nexec "${gitBin}" "$@"\n`, { mode: 0o755 });
    const r = node({ ...sb, env: { ...sb.env, PATH: `${bin}${path.delimiter}${sb.env.PATH}` } }, "git-stats.mjs", ["--root", sb.at("root"), "--year", "2026", "--out", sb.at("g.json"), "--timeout", "1", "--email", "me@example.test"]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), { repos: 0, commits: 0, added: 0, deleted: 0, slow: 1 });
  });

  test("recap.mjs names the slow repositories by number in notCounted", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    sb.jsonl(".claude/projects/p/a.jsonl", [claudeLine("2026-05-01T10:00:00Z", "claude-sonnet-4-5", 100, 10)]);
    const args = ["--year", "2026", "--no-browser", "--dir", sb.at("out")];
    assert.equal(node(sb, "recap.mjs", args).status, 0);
    fs.writeFileSync(sb.at("out", "git.json"), JSON.stringify({ repos: 1, commits: 3, added: 30, deleted: 0, slow: 2 }));
    const r = node(sb, "recap.mjs", [...args, "--reuse"]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout).notCounted, ["2 repositories too slow to read (their commits are left out)"]);
  });
});
