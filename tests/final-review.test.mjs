// Regression tests for the defects of the last review (D1-D8, D10). Every home and every name here is made up.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import fs from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { spawn } from "node:child_process";
import { ROOT, asset, loadCards, makePerson, node, sandbox } from "./helpers.mjs";

const VIEW = "https://agwab.github.io/ai-recap/";
const BAD = /NaN|undefined|Infinity|\bnull\b|\[object/;
const linkJs = () => new Function("document", "SITE", "LANG", fs.readFileSync(asset("cards.js"), "utf8") + "\n" + fs.readFileSync(asset("link.js"), "utf8") + "\nreturn { ok, slim, pack, packOld, unpack }")({ createElement: () => ({ getContext: () => ({ font: "", measureText: (t) => ({ width: String(t).length * 10 }) }) }) }, "", "en");
const L = linkJs();
const person = () => { const { hab, topic, ...d } = makePerson(3, { lang: "en" }); return d; };
const publish = (env, args) => spawn(process.execPath, ["--no-warnings", path.join(ROOT, "scripts", "publish.mjs"), ...args], { env, stdio: ["ignore", "pipe", "pipe"] });

// Pi lines: [time, provider, model, input, output, cacheRead, cacheWrite].
const piLog = (sb, rows, file = "s.jsonl") => sb.jsonl(`.pi/agent/sessions/p/${file}`, rows.map(([t, provider, model, i, o, cr = 0, cw = 0], n) => ({ type: "message", timestamp: t, message: { role: "assistant", provider, model, timestamp: Date.parse(t), responseId: `r${file}${n}`, usage: { input: i, output: o, cacheRead: cr, cacheWrite: cw } } })));
const claudeLog = (sb, rows, file = "a.jsonl") => sb.jsonl(`.claude/projects/p/${file}`, rows.map(([t, model, i, o, cr = 0, cw = 0], n) => ({ type: "assistant", uuid: `u${file}${n}`, timestamp: t, message: { id: `msg${file}${n}`, model, usage: { input_tokens: i, output_tokens: o, cache_read_input_tokens: cr, cache_creation_input_tokens: cw } } })));
const recap = (sb, year, extra = [], env = sb.env) => {
  const r = node({ ...sb, env }, "recap.mjs", ["--year", String(year), "--no-browser", "--dir", sb.at("out"), ...extra]);
  return { r, json: r.status === 0 ? JSON.parse(fs.readFileSync(sb.at("out", "recap.json"), "utf8")) : null, html: r.status === 0 ? fs.readFileSync(sb.at("out", "recap.html"), "utf8") : "" };
};
// Every card in both languages has no NaN, and the recap goes through a link that opens again.
async function drawsAndLinks(d) {
  for (const lang of ["en", "ko"]) {
    const c = loadCards(lang), s = c.STR[lang], all = { receipt: c.receipt(d, s), short: c.receipt(d, s, 1440), preview: c.preview(d, s, false), versus: c.versus(d, d, s), type: JSON.stringify(c.typeOf(d)) };
    for (const [k, f] of Object.entries(c.CARDS)) all[k] = f(d, s) || "";
    for (const [k, svg] of Object.entries(all)) assert.ok(!BAD.test(svg), `${lang} ${k}: ${svg.match(BAD)?.[0]}`);
  }
  const code = await L.pack(d);
  assert.ok(await L.unpack(VIEW + code), `link ${code.slice(0, 3)} does not open`);
  return code;
}

describe("D1: model names of 'Other' never leave build.mjs", () => {
  const SECRETS = ["acme", "Acme", "Corp", "Secret", "secret", "coder.gguf", "Toby", "Users", "lmstudio", "models\\"];
  test("not in recap.json, the page, the link, a published page or the publish preview", async (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    piLog(sb, [["2026-05-10T12:00:00Z", "acme-internal", "acme-corp-secret-coder", 9e6, 1e5], ["2026-06-10T12:00:00Z", "lmstudio", "C:\\Users\\Toby Kim\\models\\coder.gguf", 8e6, 1e5]]);
    claudeLog(sb, [["2026-05-11T12:00:00Z", "claude-opus-4-5", 1000, 100], ["2026-07-01T12:00:00Z", "claude-opus-4-5", 1000, 100]]);
    fs.mkdirSync(sb.at("out")); fs.writeFileSync(sb.at("out", "answers.json"), JSON.stringify({ skipped: ["Cursor"] }));
    const { r, json, html } = recap(sb, 2026);
    assert.equal(r.status, 0, r.stderr);
    // The month keeps all its tokens, under the word Other when hidden models used more than the shown one. A hidden model above Opus leaves no model to rank.
    assert.deepEqual(json.mon.map(([m, n, v]) => [m, n, v]), [[5, "Other", 9e6 + 1e5 + 1100], [6, "Other", 8e6 + 1e5], [7, "Opus 4.5", 1100]]);
    assert.deepEqual(json.mod, []); assert.equal(json.nm, 2);
    const site = "https://someone.github.io/my-ai-recap/", idx = sb.at("out", "index.html");
    const p = node(sb, path.join(ROOT, "scripts", "render.mjs"), ["--data", sb.at("out", "recap.json"), "--site", site, "--site-out", idx]);
    assert.equal(p.status, 0, p.stderr);
    const texts = { "recap.json": JSON.stringify(json), "recap.html": html, link: JSON.stringify(await L.unpack(await L.pack(json))) + (await L.pack(json)), "published index.html": fs.readFileSync(idx, "utf8") };
    for (const [name, text] of Object.entries(texts)) for (const bad of SECRETS) assert.ok(!text.includes(bad), `${name} holds ${bad}`);
    // The preview of publish.mjs against a fake GitHub on this computer lists every name that becomes public.
    const gh = createServer((q, res) => { res.setHeader("content-type", "application/json"); if (q.url === "/user") return res.end(JSON.stringify({ login: "someone" })); res.statusCode = 404; res.end("{}"); });
    await new Promise((ok) => gh.listen(0, "127.0.0.1", ok)); t.after(() => gh.close());
    const env = { ...sb.env, RECAP_TOKEN: "test-token", RECAP_API: `http://127.0.0.1:${gh.address().port}`, RECAP_GH: path.join(sb.base, "no-gh") };
    const pub = await new Promise((ok) => { const c = publish(env, ["--dir", sb.at("out")]); let out = ""; c.stdout.on("data", (b) => (out += b)); c.on("close", (code) => ok({ code, out })); });
    assert.equal(pub.code, 0);
    const shown = JSON.parse(pub.out.slice(0, pub.out.lastIndexOf("}") + 1));
    assert.deepEqual(shown.becomesPublic.monthlyModels, ["Other", "Other", "Opus 4.5"]);
    assert.deepEqual(shown.becomesPublic.notCounted, ["Cursor"]);
    for (const bad of SECRETS) assert.ok(!pub.out.includes(bad), `preview holds ${bad}`);
  });

  test("nice() cuts a path at / and at \\", async (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    piLog(sb, [["2026-05-10T12:00:00Z", "openai", "D:\\weights\\private-folder\\gpt-5.5", 1000, 10], ["2026-05-10T13:00:00Z", "openai", "org/team/gpt-5.5", 1000, 10]]);
    const { r, json } = recap(sb, 2026);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(json.mod, [["GPT-5.5", 2020]]);
  });
});

describe("D2: calls that went through the installed Claude Code, Codex or Gemini CLI count once", () => {
  test("Cline with provider claude-code is left to the Claude collector; Cline's own openai-codex sign-in stays; Goose's CLI providers are left out", async (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const ts = Date.UTC(2026, 4, 1, 12);
    const say = (tsn, text, modelInfo) => ({ ts: tsn, type: "say", say: "api_req_started", text: JSON.stringify(text), modelInfo });
    sb.write(".cline/data/tasks/t1/ui_messages.json", JSON.stringify([
      say(ts, { tokensIn: 1200, tokensOut: 300, cacheReads: 50000, cacheWrites: 2000 }, { modelId: "claude-sonnet-4-5", providerId: "claude-code" }),
      say(ts + 1000, { tokensIn: 100, tokensOut: 10, cacheReads: 0, cacheWrites: 0 }, { modelId: "gpt-5.5", providerId: "openai-codex" }),
    ]));
    claudeLog(sb, [["2026-05-01T12:00:00Z", "claude-sonnet-4-5", 1200, 300, 50000, 2000]]);
    const f = sb.at(".local", "share", "goose", "sessions", "sessions.db"); fs.mkdirSync(path.dirname(f), { recursive: true });
    const db = new DatabaseSync(f);
    db.exec("CREATE TABLE sessions (id TEXT, model_config_json TEXT, provider_name TEXT, created_at TEXT, updated_at TEXT, input_tokens INTEGER, output_tokens INTEGER);");
    for (const [id, prov, n] of [["a", "claude-code", 1e6], ["b", "codex", 2e6], ["c", "gemini-cli", 3e6], ["d", "openai", 400]]) db.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, '{"model_name":"m"}', prov, "2026-05-02 08:00:00", "2026-05-02 09:00:00", n, 0);
    db.close();
    const { r, json } = recap(sb, 2026);
    assert.equal(r.status, 0, r.stderr);
    // The Cline adapter files its openai-codex sign-in under openai: 110 from Cline plus Goose's own 400.
    assert.deepEqual(Object.fromEntries(json.plat.map(([n, v]) => [n, v])), { Claude: 53500, OpenAI: 510 });
  });
});

describe("D3, D4: years the cards could not draw", () => {
  test("only Claude Code day summaries (no calls): the cards hide what cannot be known, and the link opens", async (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const daily = Array.from({ length: 40 }, (_, i) => ({ date: new Date(Date.UTC(2025, 2, 1 + i * 2)).toISOString().slice(0, 10), tokensByModel: { "claude-opus-4-5": 1e6 + i } }));
    sb.write(".claude/stats-cache.json", JSON.stringify({ firstSessionDate: "2025-03-01T00:00:00Z", lastComputedDate: "2025-06-01", dailyModelTokens: daily, modelUsage: { "claude-opus-4-5": { inputTokens: 1e7, outputTokens: 3e7, cacheReadInputTokens: 5e7, cacheCreationInputTokens: 0 } } }));
    const { r, json } = recap(sb, 2025);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(json.calls, 0); assert.equal(json.act, 40); assert.equal(json.wd, null);
    await drawsAndLinks(json);
    const c = loadCards("en"), s = c.STR.en;
    assert.ok(!c.CARDS.night(json, s), "no night card without times");
    for (const card of [c.receipt(json, s), c.versus(json, json, s)]) assert.ok(!card.includes(s.rNight.toUpperCase()) && !card.includes(s.rNight), "no night row");
    const t2 = c.typeOf(json);
    assert.ok(!["night", "owl", "morning", "lunch", "weekend"].includes(t2.key), t2.key);
    for (let h = 0; h < 24; h++) assert.notEqual(t2.adj, s.adj.hour(h));
    for (let w = 0; w < 7; w++) assert.notEqual(t2.adj, s.adj.weekday(w));
  });

  for (const [name, make, plat] of [
    ["Kiro", (sb) => sb.jsonl(".kiro/sessions/s1/messages.jsonl", [{ id: "k1", timestamp: "2026-04-01T10:00:00Z", payload: { key: "contextUsage", value: { usagePercentage: 12 } } }, { id: "k2", timestamp: "2026-04-02T10:00:00Z", payload: { key: "contextUsage", value: { usagePercentage: 30 } } }]), null],
    // A local model of a public family keeps that family's name. A private one, and Kiro's estimate, name no model: no model card, months read Other, no crown.
    ["ollama", (sb) => piLog(sb, [["2026-04-01T10:00:00Z", "ollama", "qwen2.5-coder:32b", 5000, 300], ["2026-04-03T22:00:00Z", "ollama", "qwen2.5-coder:32b", 7000, 100]]), "Qwen2.5 Coder 32B"],
    ["private ollama", (sb) => piLog(sb, [["2026-04-01T10:00:00Z", "ollama", "acme-finance:32b", 5000, 300], ["2026-04-03T22:00:00Z", "ollama", "acme-finance:32b", 7000, 100]]), null],
  ]) test(`a ${name}-only home finishes, names its top model only when it may, draws and links`, async (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    make(sb);
    const { r, json } = recap(sb, 2026);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(json.mod.map(([n]) => n), plat ? [plat] : []);
    assert.ok(json.mon.every(([, n]) => n === (plat ?? "Other")));
    const c = loadCards("en");
    assert.equal(!!c.CARDS.model(json, c.STR.en), !!plat); assert.equal(!!c.CARDS.throne({ ...json, mon: [1, 2, 3].map((m) => [m, plat ?? "Other", 1e6]) }, c.STR.en), !!plat);
    await drawsAndLinks(json);
  });
});

describe("D5, D8: names a link can carry", () => {
  test("build.mjs cuts names to 60 characters (who to 40) without splitting a character, and drops control characters", async (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const long = "Qwen2.5-Coder-32B-Instruct-abliterated-Q4_K_M-imatrix-v2-final-😀😀.gguf";
    piLog(sb, [["2026-05-10T12:00:00Z", "openai", long, 1e6, 10], ["2026-05-11T12:00:00Z", "openai", "gpt-5.5\u0001\u0007", 1000, 10], ["2026-05-12T12:00:00Z", "openai", "o\uD800pus", 1000, 10]]);
    fs.mkdirSync(sb.at("out")); fs.writeFileSync(sb.at("out", "answers.json"), JSON.stringify({ name: "Zoë " + "😀".repeat(30) }));
    const { r, json } = recap(sb, 2026);
    assert.equal(r.status, 0, r.stderr);
    for (const [n] of [...json.mod, ...json.mon.map((m) => [m[1]])]) { assert.ok(n.length <= 60, n); assert.ok(!/[\u0000-\u001f\u007f]|\p{Cs}/u.test(n), JSON.stringify(n)); }
    assert.ok(json.who.length <= 40 && !/\p{Cs}/u.test(json.who), json.who);
    assert.ok(json.mod.some(([n]) => n === "GPT-5.5"));
    await drawsAndLinks(json);
  });

  test("ok() turns away control characters and lone surrogates, in new and old links", async () => {
    const base = person();
    assert.ok(L.ok(base));
    for (const bad of ["Opus\u0001 5.5", "Opus \uD800 5.5"]) {
      const d = { ...base, mod: [[bad, 5]] };
      assert.equal(L.ok(d), false, JSON.stringify(bad));
      assert.equal(await L.unpack(await L.pack(d)), null);
      assert.equal(await L.unpack("#r=" + (await L.packOld(d))), null);
    }
  });
});

describe("D6: odd Cursor CSV files", () => {
  test("a CSV without a Model column is refused on copy and not kept; a short Total row is skipped and reruns work", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    claudeLog(sb, [["2026-05-11T12:00:00Z", "claude-opus-4-5", 1000, 100]]);
    const bad = path.join(sb.base, "bad.csv"), good = path.join(sb.base, "good.csv");
    fs.writeFileSync(bad, "Date,Model Name,Total Tokens\n2026-05-01,gpt-5,100\n");
    fs.writeFileSync(good, "Date,Model,Input (w/o Cache Write),Output Tokens,Cache Read,Input (w/ Cache Write),Total Tokens\n2026-05-01T10:00:00Z,gpt-5,100,10,0,0,110\nTotal\n");
    const a = node(sb, "recap.mjs", ["--year", "2026", "--no-browser", "--dir", sb.at("out"), "--cursor-csv", bad]);
    assert.notEqual(a.status, 0);
    assert.doesNotMatch(a.stderr, /TypeError/);
    assert.ok(!fs.existsSync(sb.at("out")) || !fs.readdirSync(sb.at("out")).some((f) => f.endsWith(".csv"))); // a folder this run made goes with it
    const b = node(sb, "recap.mjs", ["--year", "2026", "--no-browser", "--dir", sb.at("out"), "--cursor-csv", good]);
    assert.equal(b.status, 0, b.stderr);
    const c = node(sb, "recap.mjs", ["--year", "2026", "--no-browser", "--dir", sb.at("out")]);
    assert.equal(c.status, 0, c.stderr);
    assert.deepEqual(JSON.parse(fs.readFileSync(sb.at("out", "recap.json"), "utf8")).plat.map((p) => [p[0], p[1]]), [["Claude", 1100], ["Cursor", 110]]);
  });
});

describe("D7: the last evening of the year west of UTC", () => {
  test("a call on 31 December at 20:00 in Los Angeles (1 January UTC) counts for the year", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    claudeLog(sb, [["2026-06-01T12:00:00Z", "claude-opus-4-5", 100, 10], ["2027-01-01T04:00:00Z", "claude-opus-4-5", 5000, 500]]);
    const { r, json } = recap(sb, 2026, [], { ...sb.env, TZ: "America/Los_Angeles" });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(json.tok, 5610);
    assert.equal(json.map.length, 365);
  });
});

describe("D10: duel codes from chat", () => {
  test("render.mjs fails when --vs has no value", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const data = path.join(sb.base, "recap.json");
    fs.writeFileSync(data, JSON.stringify(person()));
    for (const args of [["--vs"], ["--vs", "--site", "https://example.test/"]]) {
      const r = node(sb, "render.mjs", ["--data", data, "--out", path.join(sb.base, "x.html"), ...args]);
      assert.notEqual(r.status, 0, args.join(" "));
    }
  });

  test("SKILL.md quotes the code and keeps the published address", () => {
    const skill = fs.readFileSync(path.join(ROOT, "SKILL.md"), "utf8"), line = skill.split("\n").find((l) => l.includes("--vs"));
    assert.match(line, /--vs '<code>'/);
    assert.match(line, /published\.json/);
    assert.match(line, /--site/);
  });
});
