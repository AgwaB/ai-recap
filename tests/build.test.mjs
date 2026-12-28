// build.mjs on hand-made record rows: model names, platform names, and the price of long prompts. All rows are made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const M = 1e6;

// Writes the rows as a records file, builds, and returns recap.json.
function build(t, rows) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "recap-build-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const records = path.join(dir, "r.tsv.gz");
  fs.writeFileSync(records, zlib.gzipSync(rows.map((r) => r.join("\t")).join("\n") + "\n"));
  const r = spawnSync(process.execPath, [path.join(root, "scripts/build.mjs"), "--year", "2026", "--records", records, "--out", path.join(dir, "recap.html")], { encoding: "utf8", env: { ...process.env, HOME: dir, USERPROFILE: dir, TZ: "UTC" } });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(fs.readFileSync(path.join(dir, "recap.json"), "utf8"));
}
const row = (src, key, model, v, prov = "anthropic", time = "2026-05-01T12:00:00") => [src, key, time, prov, model, ...v];

test("nice(): every way agents write a Claude model reads the same; other names stay", (t) => {
  const d = build(t, [
    row("pi", "a", "anthropic/claude-sonnet-4.5", [1, 0, 0, 0]),
    row("claude-code", "b", "claude-sonnet-4-5-20250929", [2, 0, 0, 0]),
    row("claude-code", "c", "claude-sonnet-4-5[1m]", [3, 0, 0, 0]),
    row("cline", "d", "claude-4.5-sonnet", [4, 0, 0, 0]),
    row("claude-code", "e", "claude-3-7-sonnet-20250219", [50, 0, 0, 0]),
    row("codex-cli", "f", "gpt-5.5", [60, 0, 0, 0], "openai-codex"),
    row("gemini", "g", "gemini-2.5-pro", [70, 0, 0, 0], "google"),
  ]);
  assert.deepEqual(Object.fromEntries(d.mod), { "gemini-2.5 Pro": 70, "GPT-5.5": 60, "Sonnet 3.7": 50, "Sonnet 4.5": 10 });
});

test("platform names for the providers the new agents log; unknown gateways stay Other", (t) => {
  const names = { copilot: "GitHub Copilot", "github-copilot": "GitHub Copilot", amp: "Amp", droid: "Droid", codebuff: "Codebuff", grok: "Grok", xai: "Grok", cline: "Cline", kilo: "Kilo", opencode: "OpenCode", qwen: "Qwen", kimi: "Kimi", moonshotai: "Kimi", zai: "Z.ai", openrouter: "OpenRouter", "amazon-bedrock": "Bedrock", mistral: "Mistral", deepseek: "DeepSeek", minimax: "MiniMax", nous: "Nous", goose: "Goose", hermes: "Hermes", openclaw: "OpenClaw", zcode: "ZCode", roo: "Roo Code", google: "Gemini", openai: "OpenAI", "some-gateway": "Other" };
  const d = build(t, Object.keys(names).map((p, i) => row("x", "k" + i, "m", [i + 1, 0, 0, 0], p)));
  const got = Object.fromEntries(d.plat.map(([n, v]) => [n, v]));
  const want = {};
  Object.entries(names).forEach(([, n], i) => (want[n] = (want[n] ?? 0) + i + 1));
  assert.deepEqual(got, want);
  assert.equal(d.plat.at(-1)[0], "Other");
});

test("the long-prompt price: one long call, one short call, a row of several calls, Pi first only for Pi", (t) => {
  // GPT-5.5 per million: $5 in, $30 out, $0.50 cache read; above a 272,000-token prompt $10 / $45 / $1.
  const d = build(t, [
    ["#rate", "gpt-5.5", 7 / M, 0, 0, 0], // what Pi logged for input
    row("codex-cli", "long", "gpt-5.5", [1 * M, 1 * M, 1 * M, 0], "openai-codex"), // prompt 2M: 10 + 45 + 1 = 56
    row("codex-cli", "short", "gpt-5.5", [200000, 1 * M, 0, 0], "openai-codex"), // prompt 200k: 1 + 30 = 31
    [...row("droid", "many", "gpt-5.5", [1 * M, 0, 0, 0], "droid"), "many"], // a session total is never long: 5, not 10
    row("pi", "pi", "gpt-5.5", [100000, 0, 0, 0], "openai"), // Pi's own price: 0.7
    row("codex-cli", "other", "gpt-5.5", [100000, 0, 0, 0], "openai-codex"), // the table: 0.5
    row("x", "rest", "gpt-5.5", [1 * M, 0, 0, 0], "openai-codex"), // prompt 1M: 10
  ]);
  assert.equal(d.cov, 1);
  assert.equal(d.usd, Math.round(56 + 31 + 5 + 0.7 + 0.5 + 10)); // 103.2
  // A row that holds several calls still counts its tokens and its platform.
  assert.deepEqual(d.plat.find((p) => p[0] === "Droid"), ["Droid", 1 * M, "log"]);
});

test("a quiet busiest day still gives a window the cards and the link can use", (t) => {
  const d = build(t, [row("claude-code", "a", "claude-opus-4-5", [300, 20, 0, 0]), row("claude-code", "b", "claude-opus-4-5", [100, 0, 0, 0], "anthropic", "2026-05-03T12:00:00")]);
  assert.ok(d.win.every(([, v]) => Number.isInteger(v)));
  assert.deepEqual(d.win.filter(([, v]) => v > 0).map(([k, v]) => [k, v]), [["05-01", 1], ["05-03", 1]]);
});
