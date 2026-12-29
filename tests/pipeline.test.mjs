// The whole pipeline on synthetic logs in a temporary home: logs -> records -> recap.json -> HTML.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { allText, gunzipText, node, sandbox } from "./helpers.mjs";

const CANARY = "CANARYPROMPTZEBRA";
const SESSION = "sess-CANARYSESSIONID";
const PROJECT = "-secretproj-canarypath";
const day = (d, t = "12:00:00") => `2025-03-${d}T${t}Z`;
let sb, dir, out, json;

const pi = (id, d, u) => ({ type: "message", timestamp: day(d), message: { role: "assistant", provider: "kimi-coding", model: "kimi-k2", timestamp: Date.parse(day(d)), responseId: id, usage: u } });
const claude = (id, d, u, extra = {}) => ({ type: "assistant", uuid: "u-" + Math.random(), timestamp: day(d), message: { id, model: "claude-opus-4-5-20251101", usage: u, ...extra } });
const cu = (i, o, r, w) => ({ input_tokens: i, output_tokens: o, cache_read_input_tokens: r, cache_creation_input_tokens: w });
const codex = (d, t, total, last) => ({ timestamp: day(d, t), type: "event_msg", payload: { type: "token_count", info: total ? { total_token_usage: total, last_token_usage: last } : null } });
const cx = (i, c, o) => ({ input_tokens: i, cached_input_tokens: c, output_tokens: o, reasoning_output_tokens: 0, total_tokens: i + o });

before(() => {
  sb = sandbox();
  dir = sb.at("ai-recap-2025");
  // Pi: two calls, and the same first call again in a second file (a resumed session).
  const piA = pi("resp-1", "10", { input: 100, output: 20, cacheRead: 300, cacheWrite: 0, cost: { total: 0.5, input: 0.1, output: 0.1, cacheRead: 0.3 } });
  sb.jsonl(`.pi/agent/sessions/--${PROJECT}--/${SESSION}-a.jsonl`, [
    { type: "message", timestamp: day("10", "11:59:00"), message: { role: "user", content: `${CANARY} please read /Users/secret-name/${PROJECT}/file` } },
    piA, pi("resp-2", "11", { input: 50, output: 5, cacheRead: 0, cacheWrite: 10 }),
  ]);
  sb.jsonl(`.pi/agent/sessions/--${PROJECT}--/${SESSION}-b.jsonl`, [piA]);
  // Claude Code: one message streamed three times (growing output), a second message, a synthetic one that must be ignored, and many typed "yes".
  const typed = Array.from({ length: 60 }, (_, i) => ({ type: "user", timestamp: day("12", `09:${String(i).padStart(2, "0")}:00`), message: { role: "user", content: "yes" } }));
  sb.jsonl(`.claude/projects/${PROJECT}/${SESSION}.jsonl`, [
    { type: "user", timestamp: day("12", "08:00:00"), message: { role: "user", content: `${CANARY} typed in Claude Code` } }, ...typed,
    claude("msg_A", "12", cu(10, 5, 100, 20)), claude("msg_A", "12", cu(10, 40, 100, 20)), claude("msg_A", "12", cu(10, 120, 100, 20)),
    claude("msg_B", "13", cu(7, 30, 0, 0)),
    claude("msg_S", "13", cu(999, 999, 999, 999), { model: "<synthetic>" }),
  ]);
  // Codex: the same counter event twice (it repeats), then a later one whose "last" is a part of the growing total; cached tokens are inside input_tokens.
  const first = codex("15", "10:00:00", cx(1000, 400, 100), cx(1000, 400, 100));
  sb.jsonl(`.codex/sessions/2025/03/15/rollout-${SESSION}.jsonl`, [
    { timestamp: day("15", "09:59:00"), type: "turn_context", payload: { model: "gpt-5-codex", cwd: `/Users/secret-name/${PROJECT}` } },
    codex("15", "09:59:30", null), first, first, codex("15", "10:05:00", cx(2500, 1000, 250), cx(1500, 600, 150)),
  ]);
  const r = node(sb, "recap.mjs", ["--year", "2025", "--no-browser"]);
  assert.equal(r.status, 0, r.stderr);
  out = JSON.parse(r.stdout);
  dir = out.folder;
  json = JSON.parse(fs.readFileSync(path.join(dir, "recap.json"), "utf8"));
});
after(() => sb?.cleanup());

describe("recap.mjs on synthetic logs", () => {
  test("leaves the cards as one file in the folder inside the temporary home, and says it did not open them", () => {
    assert.equal(path.dirname(out.folder), sb.home);
    assert.equal(out.year, 2025);
    assert.equal(out.opened, undefined);
    assert.ok(out.notOpened.endsWith(path.join("~", path.relative(sb.home, dir), "recap.html")), out.notOpened); // home is written as ~
    assert.ok(fs.existsSync(path.join(dir, "recap.html")));
  });

  test("the page talks to nothing: no local server, no API, no token", () => {
    const html = fs.readFileSync(path.join(dir, "recap.html"), "utf8");
    for (const bad of ["127.0.0.1", "/api/", "x-recap", '"api":', "open.mjs", "CLIENT_ID", "location.href.split"]) assert.ok(!html.includes(bad), `recap.html contains ${bad}`);
    assert.match(html, /connect-src 'none'/);
    assert.ok(!/connect-src 'self'/.test(html));
  });

  test("counts exact tokens: Pi once, Claude Code by the largest streamed value, Codex per distinct event", () => {
    // input excludes cached tokens, output includes reasoning, the four numbers add up to the total
    const pi = 100 + 20 + 300 + 0 + 50 + 5 + 0 + 10, cc = 10 + 120 + 100 + 20 + 7 + 30, cod = 600 + 100 + 400 + 900 + 150 + 600;
    assert.equal(pi, 485); assert.equal(cc, 287); assert.equal(cod, 2750);
    assert.equal(json.tok, pi + cc + cod);
    assert.equal(json.calls, 6);
    assert.equal(json.out, 20 + 5 + 120 + 30 + 100 + 150);
    assert.equal(json.hit, +(1400 / (1667 + 1400 + 30)).toFixed(3));
    const plat = Object.fromEntries(json.plat.map(([n, t]) => [n, t]));
    assert.deepEqual(plat, { Codex: 2750, Kimi: 485, Claude: 287 });
    assert.deepEqual(json.plat.map((p) => p[0]), ["Codex", "Kimi", "Claude"]);
    assert.deepEqual(out.platforms.map((p) => p[1]), [2750, 485, 287]);
    assert.equal(out.total, "3.52K");
  });

  test("counts days, streak and the peak day", () => {
    assert.equal(json.act, 5);
    assert.equal(json.streak, 4); // 10th to 13th; the 14th is empty and the 15th stands alone
    assert.equal(out.logsFrom, "2025-03-10");
    assert.deepEqual(json.peak, ["03-15", 2750]);
    assert.equal(json.y, 2025);
  });

  test("names models in plain words", () => {
    assert.deepEqual(json.mod.find(([n]) => n === "Opus 4.5"), ["Opus 4.5", 287]);
  });

  test("recap.json and the page hold no prompt text, session ids or paths from the logs", () => {
    const html = fs.readFileSync(path.join(dir, "recap.html"), "utf8");
    const homeName = path.basename(sb.home);
    for (const [name, text] of [["recap.json", fs.readFileSync(path.join(dir, "recap.json"), "utf8")], ["recap.html", html], ["every file in the folder", allText(dir)]]) {
      for (const bad of [CANARY, "CANARYSESSIONID", "canarypath", "secretproj", "secret-name", "typed in Claude Code", "/Users/", homeName, "Müller", sb.base]) {
        assert.ok(!text.includes(bad), `${name} contains ${bad}`);
      }
    }
    // the records file has token counts and model names only
    for (const l of gunzipText(path.join(dir, "here.tsv.gz")).split("\n").filter(Boolean)) {
      const p = l.split("\t");
      assert.ok(l.startsWith("#") || p.length === 9 || (p.length === 10 && p[9] === "many"), `odd row: ${l.slice(0, 20)}`);
      if (!l.startsWith("#")) assert.ok(p.slice(5).every((x) => /^\d+$/.test(x)));
    }
  });

  test("counts no habits or topics without topics.json, even with 60 typed yes", () => {
    assert.equal("hab" in json, false);
    assert.equal("topic" in json, false);
    assert.equal(fs.existsSync(path.join(dir, "habits.json")), false);
    assert.equal(fs.existsSync(path.join(dir, "topics.json")), false);
  });

  test("the logs themselves are left untouched", () => {
    assert.ok(fs.readFileSync(sb.at(".claude", "projects", PROJECT, `${SESSION}.jsonl`), "utf8").includes("msg_A"));
  });

  test("a published page for these same numbers keeps its address; one for other numbers does not", () => {
    const site = "https://example.test/my-ai-recap/", pub = path.join(dir, "published.json"), hash = () => createHash("sha1").update(fs.readFileSync(path.join(dir, "recap.json"))).digest("hex");
    for (const [of, kept] of [["0".repeat(40), false], [hash(), true]]) {
      fs.writeFileSync(pub, JSON.stringify({ site, account: "someone", repo: "my-ai-recap", of, live: true }));
      const r = node(sb, "recap.mjs", ["--year", "2025", "--no-browser", "--reuse"]);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(fs.readFileSync(path.join(dir, "recap.html"), "utf8").includes(`"site":"${site}"`), kept);
    }
    fs.rmSync(pub);
  });

  test("with topics.json present, the same logs do give habits (so the test above proves something)", () => {
    fs.writeFileSync(path.join(dir, "topics.json"), JSON.stringify({ v: 1, year: 2025, messages: 10, size: "quick", top: { web: 5, office: 5 } }));
    const r = node(sb, "recap.mjs", ["--year", "2025", "--no-browser", "--reuse"]);
    assert.equal(r.status, 0, r.stderr);
    const j = JSON.parse(fs.readFileSync(path.join(dir, "recap.json"), "utf8"));
    assert.equal(j.hab.n, 61);
    assert.deepEqual(j.hab.say, [["yes", 60]]);
    assert.equal(j.hab.yes, 60);
    assert.equal(j.topic.t.length, 2);
    const habits = fs.readFileSync(path.join(dir, "habits.json"), "utf8");
    assert.ok(!habits.includes(CANARY));
    assert.ok(!fs.readFileSync(path.join(dir, "recap.json"), "utf8").includes(CANARY));
  });

});

// The system opener is replaced by a script on PATH that writes down what it was given. Windows uses PowerShell and is not faked here.
describe("recap.mjs opens recap.html with the system's opener", { skip: process.platform === "win32" }, () => {
  const fake = (code) => {
    const bin = path.join(sb.base, `bin-${code}`), log = path.join(sb.base, `opened-${code}.txt`);
    fs.mkdirSync(bin, { recursive: true });
    for (const name of ["open", "xdg-open"]) { fs.writeFileSync(path.join(bin, name), `#!/bin/sh\nprintf '%s\\n' "$@" > "$RECAP_TEST_OPENED"\nexit ${code}\n`); fs.chmodSync(path.join(bin, name), 0o755); }
    return { env: { ...sb.env, PATH: bin + path.delimiter + sb.env.PATH, RECAP_TEST_OPENED: log }, log };
  };
  // A folder with a space, & and letters outside ASCII, given as one argument.
  const folder = () => sb.at("R&D recap ünï");

  test("passes the path as one argument and reports it as opened", () => {
    const { env, log } = fake(0);
    const r = node({ ...sb, env }, "recap.mjs", ["--year", "2025", "--dir", folder()]);
    assert.equal(r.status, 0, r.stderr);
    const o = JSON.parse(r.stdout), page = path.join(folder(), "recap.html");
    assert.equal(o.opened, page);
    assert.equal(o.notOpened, undefined);
    assert.equal(fs.readFileSync(log, "utf8"), page + "\n");
  });

  test("says so, with the path, when the opener fails", () => {
    const { env } = fake(3);
    const r = node({ ...sb, env }, "recap.mjs", ["--year", "2025", "--dir", folder(), "--reuse"]);
    assert.equal(r.status, 0, r.stderr);
    const o = JSON.parse(r.stdout);
    assert.equal(o.opened, undefined);
    assert.ok(o.notOpened.includes(path.join("~", path.relative(sb.home, folder()), "recap.html")), o.notOpened);
  });
});

describe("recap.mjs refuses", () => {
  test("a year without logs, and says so", () => {
    const r = node(sb, "recap.mjs", ["--year", "1999", "--no-browser", "--dir", sb.at("empty-1999")]);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /No AI agent logs from 1999/);
  });
});
