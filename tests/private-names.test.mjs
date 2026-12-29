// No private model or company name reaches any output, whatever the provider: made-up company words at the start, in the middle and at the end
// of model names, through every provider build.mjs knows, every adapter id and an unknown provider, and a Codex session on a company endpoint.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { test } from "node:test";
import { ROOT, asset, buildNames, node, sandbox } from "./helpers.mjs";
import { AGENTS as FILE_AGENTS } from "../scripts/agents-files.mjs";
import { AGENTS as DB_AGENTS } from "../scripts/agents-db.mjs";

const L = new Function("document", "SITE", "LANG", fs.readFileSync(asset("cards.js"), "utf8") + "\n" + fs.readFileSync(asset("link.js"), "utf8") + "\nreturn { pack, unpack }")({ createElement: () => ({ getContext: () => ({ font: "", measureText: (t) => ({ width: String(t).length * 10 }) }) }) }, "", "en");
const BAD = /contoso|zorblax|initech/i;
// Every place a name could become visible: recap.json, recap.html, the link, a published page and the publish preview.
async function outputs(t, sb) {
  const json = JSON.parse(fs.readFileSync(sb.at("out", "recap.json"), "utf8")), idx = sb.at("out", "index.html");
  const p = node(sb, path.join(ROOT, "scripts", "render.mjs"), ["--data", sb.at("out", "recap.json"), "--site", "https://someone.github.io/my-ai-recap/", "--site-out", idx]);
  assert.equal(p.status, 0, p.stderr);
  const gh = createServer((q, res) => { res.setHeader("content-type", "application/json"); if (q.url === "/user") return res.end(JSON.stringify({ login: "someone" })); res.statusCode = 404; res.end("{}"); });
  await new Promise((ok) => gh.listen(0, "127.0.0.1", ok)); t.after(() => gh.close());
  const env = { ...sb.env, RECAP_TOKEN: "test-token", RECAP_API: `http://127.0.0.1:${gh.address().port}`, RECAP_GH: path.join(sb.base, "no-gh") };
  const preview = await new Promise((ok) => { const c = spawn(process.execPath, ["--no-warnings", path.join(ROOT, "scripts", "publish.mjs"), "--dir", sb.at("out")], { env, stdio: ["ignore", "pipe", "pipe"] }); let out = ""; c.stdout.on("data", (b) => (out += b)); c.on("close", (code) => ok({ code, out })); });
  assert.equal(preview.code, 0);
  const code = await L.pack(json);
  return { json, all: { "recap.json": JSON.stringify(json), "recap.html": fs.readFileSync(sb.at("out", "recap.html"), "utf8"), link: code + JSON.stringify(await L.unpack(code)), "published page": fs.readFileSync(idx, "utf8"), "publish preview": preview.out } };
}

test("made-up company names in model names reach no output, through every provider, every adapter id and an unknown provider", async (t) => {
  const sb = sandbox(); t.after(() => sb.cleanup());
  const { PLATFORM } = buildNames(), ids = [...FILE_AGENTS, ...DB_AGENTS].map((a) => a.id), srcs = ["pi", "claude-code", "codex-cli", "antigravity", "cursor-csv", ...ids];
  const provs = [...new Set([...Object.keys(PLATFORM), ...ids, "contoso-cloud", "initech"])];
  // At the start, in the middle and at the end; plain, as a deployment, a path, a tag, a custom: id and a fine-tune.
  const models = ["contoso-gpt4-prod", "gpt-5-contoso-prod", "claude-sonnet-4-5-contoso", "Zorblax Sales Bot", "acme/zorblax-llm:latest", "custom:Contoso-Model-7", "ft:gpt-4o-mini:initech::x1", "qwen3-zorblax-finance", "zorblax", "kimi-for-initech", "us.contoso.claude-opus-4-5-v1:0", "composer-zorblax", "codex-contoso-review", "initech-auto"];
  // The gate itself, for every pair: what build.mjs would show for it.
  const { nice } = buildNames();
  for (const p of provs) for (const m of models) assert.ok(!BAD.test(nice(m, p)), `${p} ${m} shows as ${nice(m, p)}`);
  const rows = []; let k = 0;
  for (const p of provs) for (const m of models) { k++; rows.push([srcs[k % srcs.length], "k" + k, `2026-${String(1 + (k % 12)).padStart(2, "0")}-${String(1 + (k % 28)).padStart(2, "0")}T12:00:00`, p, m, 1e6 + k, 1000, 0, 0].join("\t")); }
  // A little of a public model, so the cards have something to show.
  rows.push(["claude-code", "pub", "2026-05-05T12:00:00", "anthropic", "claude-opus-4-5", 1e5, 0, 0, 0].join("\t"));
  fs.mkdirSync(sb.at("out")); fs.writeFileSync(sb.at("in.tsv.gz"), zlib.gzipSync(rows.join("\n") + "\n"));
  const b = node(sb, "build.mjs", ["--year", "2026", "--records", sb.at("in.tsv.gz"), "--out", sb.at("out", "recap.html")]);
  assert.equal(b.status, 0, b.stderr);
  const { json, all } = await outputs(t, sb);
  for (const [where, text] of Object.entries(all)) assert.ok(!BAD.test(text), `${where} holds ${text.match(BAD)?.[0]}`);
  // Only public names are left, and every model counts in nm.
  for (const [n] of [...json.mod, ...json.mon.map((m) => [m[1]])]) assert.ok(/^(GPT-[\d.]+( Mini)?|GPT-4o Mini|Claude|Opus 4\.5|Qwen3|Kimi|Composer|Other)$/.test(n), n);
  assert.ok(json.nm >= provs.length);
});

test("a Codex session on a company endpoint (session_meta model_provider) counts under Other and its model name stays out", async (t) => {
  const sb = sandbox(); t.after(() => sb.cleanup());
  const tc = (i) => ({ timestamp: `2026-05-01T10:${String(i).padStart(2, "0")}:00Z`, type: "event_msg", payload: { type: "token_count", info: { total_token_usage: { input_tokens: 2e5 * (i + 1), cached_input_tokens: 0, output_tokens: 3000 * (i + 1) }, last_token_usage: { input_tokens: 2e5, cached_input_tokens: 0, output_tokens: 3000 } } } });
  sb.jsonl(".codex/sessions/2026/05/01/rollout-a.jsonl", [{ timestamp: "2026-05-01T10:00:00Z", type: "session_meta", payload: { id: "s1", model_provider: "contoso-azure" } }, { timestamp: "2026-05-01T10:00:00Z", type: "turn_context", payload: { model: "contoso-gpt4-prod" } }, ...Array.from({ length: 30 }, (_, i) => tc(i))]);
  sb.jsonl(".codex/sessions/2026/05/02/rollout-b.jsonl", [{ timestamp: "2026-05-02T10:00:00Z", type: "session_meta", payload: { id: "s2", model_provider: "openai" } }, { timestamp: "2026-05-02T10:00:00Z", type: "turn_context", payload: { model: "gpt-5.5" } }, { ...tc(0), timestamp: "2026-05-02T10:01:00Z" }]);
  const r = node(sb, "recap.mjs", ["--year", "2026", "--no-browser", "--dir", sb.at("out")]);
  assert.equal(r.status, 0, r.stderr);
  const { json, all } = await outputs(t, sb);
  for (const [where, text] of Object.entries(all)) assert.ok(!BAD.test(text), `${where} holds ${text.match(BAD)?.[0]}`);
  assert.deepEqual(json.plat.map(([n]) => n), ["Codex", "Other"]);
  assert.deepEqual(json.mod, []); // the hidden model used more than GPT-5.5, so no ranking would be true
  assert.equal(json.nm, 1);
});
