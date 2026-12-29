// API prices from assets/prices.json, so that the money card works without Pi. All usage here is made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { OFFICIAL, normal, pricer, table } from "../scripts/prices.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const scripts = path.join(root, "scripts");
const M = 1e6;

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "recap-prices-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function run(dir, script, args) {
  const env = { ...process.env, HOME: dir, USERPROFILE: dir, TZ: "UTC", CLAUDE_CONFIG_DIR: "", CODEX_HOME: "", PI_CODING_AGENT_DIR: "", PI_CODING_AGENT_SESSION_DIR: "" };
  const r = spawnSync(process.execPath, [path.join(scripts, script), ...args], { env, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}

// USD for [input, output, cacheRead, cacheWrite] tokens at a price from pricer().
const cost = (p, v) => v.reduce((a, n, i) => a + n * p[i], 0);
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("assets/prices.json is small, sorted and in USD per million tokens", () => {
  const file = JSON.parse(fs.readFileSync(path.join(root, "assets/prices.json"), "utf8"));
  assert.equal(file.source, "https://models.dev");
  assert.equal(file.licence, "MIT");
  assert.match(file.date, /^\d{4}-\d{2}-\d{2}$/);
  const ids = Object.keys(file.models);
  assert.deepEqual(ids, ids.slice().sort());
  assert.ok(ids.length > 50);
  for (const p of Object.values(file.models)) assert.ok(p.length === 4 || (p.length === 9 && p[4] > 0), JSON.stringify(p));
  assert.deepEqual(file.models["claude-opus-4-5"], [5, 25, 0.5, 6.25]);
  // Long prompts: above 272k tokens GPT-5.5 costs more, above 100k Haiku 5.5 does.
  assert.deepEqual(file.models["gpt-5.5"], [5, 30, 0.5, 5, 272000, 10, 45, 1, 10]);
  assert.deepEqual(file.models["claude-haiku-5-5"], [0.1, 0.5, 0.01, 0.125, 100000, 0.5, 2.5, 0.05, 0.625]);
  // Official prices models.dev does not carry.
  assert.deepEqual(file.models["claude-sonnet-4-5"], [3, 15, 0.3, 3.75]);
  assert.deepEqual(file.models["claude-opus-4-1"], [15, 75, 1.5, 18.75]);
  assert.deepEqual(file.models["claude-mythos-5-2"], [8, 40, 0.2, 10]);
});

test("names normalise safely", () => {
  assert.equal(normal("anthropic/claude-opus-4.5[1m]"), "claude-opus-4-5");
  assert.equal(normal("claude-opus-4-5-20251101"), "claude-opus-4-5");
  assert.equal(normal("Gemini-2.5-Pro-latest"), "gemini-2-5-pro");
  assert.equal(normal("gpt-4o-2024-11-20"), "gpt-4o");
  assert.equal(normal("openrouter/openai/gpt-5.5"), "gpt-5-5");
});

test("prices are worked out by hand from the table, cache reads included", () => {
  const price = pricer();
  // Claude Opus 4.5: $5 in, $25 out, $0.50 cache read, $6.25 cache write per million.
  close(cost(price("claude-opus-4-5-20251101", "anthropic"), [2 * M, 1 * M, 100 * M, 2 * M]), 10 + 25 + 50 + 12.5);
  close(cost(price("anthropic/claude-opus-4.5[1m]", "anthropic"), [0, 0, 1 * M, 0]), 0.5);
  // GPT-5.5 used through the Codex subscription: priced at API prices, $5 / $30 / $0.50.
  close(cost(price("gpt-5.5", "openai-codex"), [1 * M, 1 * M, 10 * M, 0]), 5 + 30 + 5);
  // Kimi K2.6 through the Kimi coding plan: $0.95 / $4 / $0.16.
  close(cost(price("kimi-k2.6", "kimi-coding"), [1 * M, 1 * M, 10 * M, 0]), 0.95 + 4 + 1.6);
  // Claude Haiku 4.5: $1 / $5 / $0.10 / $1.25.
  close(cost(price("claude-haiku-4-5-20251001", "claude-code"), [1 * M, 1 * M, 10 * M, 0.4 * M]), 1 + 5 + 1 + 0.5);
});

test("unknown, free and Kiro usage stays unpriced; Pi's logged price wins per component", () => {
  const price = pricer({ "claude-opus-4.5": [10 / M, 0, 0, 0] });
  assert.equal(price("claude-unknown-9", "anthropic"), null);
  assert.equal(price("gpt-5.5-turbo-x", "openai"), null); // no prefix matching
  assert.equal(price("claude-opus-4-9", "anthropic"), null); // not "claude-opus-4-5"
  assert.equal(price("deepseek-v4.1-flash-free", "some-provider"), null);
  assert.equal(price("kiro", "kiro"), null);
  // Input at the $10 Pi logged, output and cache read from the table because Pi logged 0 for them.
  close(cost(price("claude-opus-4.5", "anthropic"), [1 * M, 1 * M, 1 * M, 0]), 10 + 25 + 0.5);
});

test("a Claude-only home without any Pi log gets a money card; an unknown model is not priced", (t) => {
  const dir = temp(t);
  const projects = path.join(dir, ".claude", "projects", "project-a");
  fs.mkdirSync(projects, { recursive: true });
  const calls = [
    ["claude-opus-4-5-20251101", 2 * M, 1 * M, 100 * M, 2 * M], // $97.50
    ["claude-haiku-4-5-20251001", 1 * M, 1 * M, 10 * M, 0.4 * M], // $7.50
    ["claude-unknown-9", 1 * M, 0, 0, 0], // no price
  ];
  const lines = calls.map(([model, i, o, cr, cw], n) => JSON.stringify({ type: "assistant", uuid: `u${n}`, timestamp: `2026-04-0${n + 1}T12:00:00.000Z`, message: { id: `msg${n}`, model, usage: { input_tokens: i, output_tokens: o, cache_read_input_tokens: cr, cache_creation_input_tokens: cw } } }));
  fs.writeFileSync(path.join(projects, "session-a.jsonl"), lines.join("\n") + "\n");
  const records = path.join(dir, "records.tsv.gz");
  run(dir, "collect.mjs", ["run", "--year", "2026", "--out", records]);
  assert.ok(!zlib.gunzipSync(fs.readFileSync(records)).toString("utf8").includes("#rate"));
  fs.mkdirSync(path.join(dir, "out"));
  run(dir, "build.mjs", ["--year", "2026", "--records", records, "--out", path.join(dir, "out", "recap.html")]);
  const data = JSON.parse(fs.readFileSync(path.join(dir, "out", "recap.json"), "utf8"));
  assert.equal(data.usd, 105);
  assert.equal(data.cov, +((105 + 12.4) / (105 + 12.4 + 1)).toFixed(2));
  assert.ok(data.cov < 1);
});

test("an unknown model that makes up most of the tokens hides the money card", (t) => {
  const dir = temp(t);
  const rows = [
    ["pi", "k1", "2026-04-01T12:00:00", "anthropic", "claude-opus-4-5", 1 * M, 0, 0, 0],
    ["pi", "k2", "2026-04-01T13:00:00", "made-up", "made-up-model", 9 * M, 0, 0, 0],
  ];
  const records = path.join(dir, "r.tsv.gz");
  fs.writeFileSync(records, zlib.gzipSync(rows.map((r) => r.join("\t")).join("\n") + "\n"));
  const out = JSON.parse(run(dir, "build.mjs", ["--year", "2026", "--records", records, "--out", path.join(dir, "recap.html")]));
  assert.equal(out.usd, null);
  assert.equal(out.priced, 0.1);
});

test("prices.mjs keeps only the makers' own priced models, with cache falling back to input", (t) => {
  const dir = temp(t);
  const api = {
    anthropic: { models: { "claude-b-1": { cost: { input: 3, output: 15, cache_read: 0.3, cache_write: 3.75 } }, "claude-b-1-20260101": { cost: { input: 3, output: 15, cache_read: 0.3, cache_write: 3.75 } }, "claude-a-1": { cost: { input: 1, output: 5 } }, "claude-free": { cost: { input: 0, output: 0 } }, "claude-noprice": {} } },
    alibaba: { models: { "qwen-x": { cost: { input: 0.4, output: 1.2, cache_read: 0.04 } }, "kimi-resold": { canonical_model_id: "moonshotai/kimi-resold", cost: { input: 9, output: 9 } }, "vendor/hosted": { cost: { input: 1, output: 1 } } } },
    zai: { models: { "glm-x": { canonical_model_id: "zhipuai/glm-x", cost: { input: 1, output: 4, cache_read: 0.2, cache_write: 0 } } } },
    openai: { models: { "gpt-y": { cost: { input: 2, output: 10, cache_read: 0.2, tiers: [{ input: 8, output: 30, tier: { type: "context", size: 400000 } }, { input: 4, output: 15, cache_read: 0.4, tier: { type: "context", size: 200000 } }] } } } },
    someone: { models: { "other-model": { cost: { input: 1, output: 1 } } } },
  };
  const from = path.join(dir, "api.json");
  const out = path.join(dir, "prices.json");
  fs.writeFileSync(from, JSON.stringify(api));
  run(dir, "prices.mjs", ["--from", from, "--out", out, "--date", "2026-01-02"]);
  const file = JSON.parse(fs.readFileSync(out, "utf8"));
  assert.equal(file.date, "2026-01-02");
  // The official list is added for what models.dev lacks; the smallest context tier is kept, its missing cache prices falling back to its input.
  const official = Object.fromEntries(Object.entries(OFFICIAL));
  assert.deepEqual(file.models, {
    ...official,
    "claude-a-1": [1, 5, 1, 1],
    "claude-b-1": [3, 15, 0.3, 3.75],
    "glm-x": [1, 4, 0.2, 0],
    "gpt-y": [2, 10, 0.2, 2, 200000, 4, 15, 0.4, 4],
    "qwen-x": [0.4, 1.2, 0.04, 0.4],
  });
  assert.deepEqual(table(api), Object.fromEntries(Object.entries(file.models).filter(([id]) => !(id in OFFICIAL))));
});

test("a long prompt is priced higher only for one call; a model models.dev has wins over the official list", () => {
  const price = pricer();
  // GPT-5.5: $5 / $30 / $0.50 / $5, and $10 / $45 / $1 / $10 for a call whose prompt is above 272,000.
  close(cost(price("gpt-5.5", "openai-codex", 272000, false), [1 * M, 1 * M, 0, 0]), 35);
  close(cost(price("gpt-5.5", "openai-codex", 272001, false), [1 * M, 1 * M, 0, 0]), 55);
  close(cost(price("gpt-5.5", "openai-codex", 0, false), [100 * M, 0, 0, 0]), 500); // a row of several calls never counts as long
  // Pi's logged price first for Pi rows, the table first for the rest.
  const mixed = pricer({ "gpt-5.5": [7 / M, 0, 0, 0] });
  close(cost(mixed("gpt-5.5", "openai", 300000, true), [1 * M, 0, 0, 0]), 7);
  close(cost(mixed("gpt-5.5", "openai", 300000, false), [1 * M, 0, 0, 0]), 10);
  close(cost(mixed("gpt-5.5", "openai", 1000, false), [1 * M, 0, 0, 0]), 5);
});
