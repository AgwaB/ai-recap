// Every way through: what is kept from typed messages, the result folder, publishing, and the one sentence each dead end ends in. All made up.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import { commit, fakeGitHub, hasGit, initRepo, node, publish, published, sandbox } from "./helpers.mjs";

const unix = process.platform !== "win32", root = typeof process.getuid === "function" && process.getuid() === 0;
const claude = (t, i = 1000, o = 100) => ({ type: "assistant", uuid: `u${t}${i}`, timestamp: t, message: { id: `m${t}${i}`, model: "claude-sonnet-4-5", usage: { input_tokens: i, output_tokens: o, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } });
const said = (t, text) => ({ type: "user", timestamp: t, message: { role: "user", content: text } });
const recap = (sb, args = [], env = sb.env) => node({ ...sb, env }, "recap.mjs", ["--no-browser", ...args]);
const noStack = (r) => { assert.ok(!/^\s+at |node:internal|^\w*Error: /m.test(r.stderr), r.stderr); assert.equal(r.stderr.trim().split("\n").length <= 3, true, r.stderr); };
const talk = (dir) => fs.readdirSync(dir).filter((f) => /^talk-\d+\.txt$/.test(f)).map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("");

describe("1: what may leave a typed message, in many languages", () => {
  // [message, a word of it that must not reach the sample]
  const SECRET = [
    ["mi contraseña es gatito y el usuario es pedro", "gatito"], ["la clave del wifi es mariposa azul", "mariposa"],
    ["Kennwort lautet Sommerwind bitte merken", "Sommerwind"], ["Mein Passwort ist Blumenkohl für den Server", "Blumenkohl"],
    ["mot de passe soleil pour le serveur de Marie Dupont", "soleil"], ["a senha do banco é laranja", "laranja"],
    ["мой пароль медведь для сервера", "медведь"], ["パスワードは さくら です 覚えておいて", "さくら"], ["暗証番号は ひみつ です", "ひみつ"],
    ["我的密码是 熊猫 请记住", "熊猫"], ["服务器口令是 长城 不要告诉别人", "长城"], ["비번은 호랑이야 기억해 둬", "호랑이"], ["인증번호 알려줄게 고양이 맞지", "고양이"],
    ["the passphrase is correct horse battery staple", "staple"], ["my ssn is nine eight seven and the bank pin is four four", "nine"],
    ["the PIN for the card is octopus", "octopus"], ["write down the seed phrase walnut ocean", "walnut"],
    ["김민수 고객님 서울 강남구 주소로 배송해 주세요", "김민수"], ["박지훈씨에게 견적서 보내줘 오늘", "박지훈"], ["이 문서는 정우성 씨가 검토할 거예요", "정우성"],
    ["send the box to Baker Street in London please", "Baker"], ["Lieferung an die Hauptstraße in Berlin bitte", "Hauptstraße"], ["envía el paquete a la calle Mayor de Madrid", "Mayor"],
    ["東京都渋谷区神南に 送って ください", "渋谷"], ["寄到北京市朝阳区建国路 谢谢", "朝阳"],
  ];
  // [message, what must be in the sample]
  const PLAIN = [
    ["ログイン画面のレイアウトを直して", "ログイン画面のレイアウトを直して"], ["ボタンの色を変えて、もう少し大きくして", "もう少し大きくして"],
    ["修复登录页面的布局问题", "修复登录页面的布局问题"], ["把按钮改成蓝色，然后更新文档", "然后更新文档"],
    ["arregla el diseño de la página de inicio de sesión", "arregla el diseño de la página de inicio de sesión"],
    ["Füge einen Filter für Bestellungen hinzu", "Füge einen Filter für Bestellungen hinzu"], ["Bitte die Benutzeroberfläche übersichtlicher machen", "Benutzeroberfläche übersichtlicher"],
    ["pin the dependency version in the lockfile", "pin the dependency version"], ["refresh the access token after login", "refresh the access token"],
    ["로그인 화면 레이아웃 고쳐줘", "로그인 화면 레이아웃 고쳐줘"],
  ];
  test("nothing about a secret, a 님/씨 name or a street address reaches the sample; ordinary Japanese, Chinese, Spanish and German do", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    sb.jsonl(".claude/projects/p/s.jsonl", [...SECRET, ...PLAIN].map(([m], i) => said(`2026-04-01T10:${String(i).padStart(2, "0")}:00Z`, m)));
    const dir = sb.at("talk"), r = node(sb, "topics.mjs", ["sample", "--year", "2026", "--size", "all", "--out", dir]);
    assert.equal(r.status, 0, r.stderr);
    const text = talk(dir);
    for (const [, bad] of SECRET) assert.ok(!text.includes(bad), `the sample holds ${bad}`);
    for (const [, good] of PLAIN) assert.ok(text.includes(good), `the sample lacks ${good}:\n${text}`);
  });

  test("everyday replies in the README languages are counted", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const typed = ["続けて", "続けて", "はい", "继续", "继续。", "好的", "sí", "vale", "continúa", "¿por qué?", "gracias"];
    sb.jsonl(".claude/projects/p/s.jsonl", typed.map((m, i) => said(`2026-04-01T10:${String(i).padStart(2, "0")}:00Z`, m)));
    const r = node(sb, "habits.mjs", ["--year", "2026", "--out", sb.at("habits.json")]);
    assert.equal(r.status, 0, r.stderr);
    const h = JSON.parse(r.stdout);
    assert.deepEqual(h.say, { 続けて: 2, 继续: 2, はい: 1, 好的: 1, sí: 1, vale: 1, continúa: 1, "por qué?": 1, gracias: 1 });
    assert.equal(h.yes, 9);
  });

  test("'Nothing to read' says why and that the two cards cannot be made", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const r = node(sb, "topics.mjs", ["sample", "--year", "2026", "--out", sb.at("talk")]);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /^Nothing to read: no conversations .*Pi, Claude Code or Codex.* 2026.*cards/);
  });
});

// A home with Claude Code calls on two days of 2026.
const home2026 = (sb) => sb.jsonl(".claude/projects/p/a.jsonl", [claude("2026-03-01T10:00:00Z"), claude("2026-03-02T10:00:00Z", 2000)]);

describe("2: the result folder", () => {
  test("is readable by its owner only, and habits.json goes when topics.json goes", { skip: !unix && "Windows has no such modes" }, (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    home2026(sb); sb.jsonl(".claude/projects/p/b.jsonl", Array.from({ length: 60 }, (_, i) => said(`2026-03-03T10:${String(i).padStart(2, "0")}:00Z`, "yes")));
    const dir = sb.at("ai-recap-2026");
    assert.equal(recap(sb, ["--year", "2026"]).status, 0);
    fs.writeFileSync(path.join(dir, "topics.json"), JSON.stringify({ v: 1, year: 2026, messages: 60, size: "quick", top: { web: 60 } }));
    assert.equal(recap(sb, ["--year", "2026", "--reuse"]).status, 0);
    assert.equal(fs.statSync(dir).mode & 0o777, 0o700);
    for (const f of fs.readdirSync(dir)) assert.equal(fs.statSync(path.join(dir, f)).mode & 0o777, 0o600, f);
    assert.ok(fs.existsSync(path.join(dir, "habits.json")));
    fs.rmSync(path.join(dir, "topics.json"));
    assert.equal(recap(sb, ["--year", "2026", "--reuse"]).status, 0);
    assert.equal(fs.existsSync(path.join(dir, "habits.json")), false);
    assert.ok(!JSON.parse(fs.readFileSync(path.join(dir, "recap.json"), "utf8")).hab);
  });
});


describe("3: publish.mjs", () => {
  test("nothing with numbers is uploaded before GitHub Pages is accepted; a refusal says what stays public and where to delete it", async (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const gh = await fakeGitHub(t, { pages: 422 }), { dir, env } = published(sb, gh), r = await publish(sb, env, ["--dir", dir, "--yes", "--tries", "0"]);
    assert.notEqual(r.code, 0);
    assert.ok(!gh.log.some((l) => /git\/(blobs|trees|commits)/.test(l)), gh.log.join("\n"));
    assert.match(r.err, /^GitHub Pages is not available.*someone\/my-ai-recap.*none of your numbers.*https:\/\/github\.com\/someone\/my-ai-recap\/settings/);
    assert.match(r.err, /Your current plan does not support GitHub Pages/);
  });

  test("a new page: Pages first, then one commit with the files, and published.json for the owner only", async (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const gh = await fakeGitHub(t), { dir, env } = published(sb, gh), r = await publish(sb, env, ["--dir", dir, "--yes", "--tries", "0"]);
    assert.equal(r.code, 0, r.err);
    const at = (k) => gh.log.indexOf(k);
    assert.ok(at("POST /user/repos") < at("POST /repos/someone/my-ai-recap/pages") && at("POST /repos/someone/my-ai-recap/pages") < gh.log.findIndex((l) => l.endsWith("/git/blobs")) && at("PATCH /repos/someone/my-ai-recap/git/refs/heads/main") > 0, gh.log.join("\n"));
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "published.json"), "utf8")).site, "https://someone.github.io/my-ai-recap/");
    if (unix) assert.equal(fs.statSync(path.join(dir, "published.json")).mode & 0o777, 0o600);
  });

  test("a connection lost during the upload names what stays public", async (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const gh = await fakeGitHub(t, { drop: "/git/blobs" }), { dir, env } = published(sb, gh), r = await publish(sb, env, ["--dir", dir, "--yes", "--tries", "0"]);
    assert.equal(r.code, 5);
    assert.ok(gh.log.indexOf("POST /repos/someone/my-ai-recap/pages") < gh.log.findIndex((l) => l.endsWith("/git/blobs")), gh.log.join("\n"));
    assert.match(r.err, /^Lost the connection to GitHub.*someone\/my-ai-recap.*public.*none of your numbers.*run it again/i);
    assert.match(r.err, /Cannot reach GitHub/);
  });

  for (const [name, message, sentence] of [
    ["a company-managed account", "Enterprise Managed Users cannot create public repositories.", /^This GitHub account is managed by a company/],
    ["a token without the right", "Resource not accessible by personal access token", /^This GitHub sign-in may not create repositories/],
  ]) test(`${name}: one plain sentence, the raw text after it`, async (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const gh = await fakeGitHub(t, { create: message }), { dir, env } = published(sb, gh), r = await publish(sb, env, ["--dir", dir, "--yes", "--tries", "0"]);
    assert.equal(r.code, 4);
    assert.match(r.err, sentence);
    assert.ok(r.err.indexOf(message) > r.err.indexOf("\n"), r.err);
  });

  test("all names taken: says which, and how to choose one", async (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const gh = await fakeGitHub(t, { taken: 5 }), { dir, env } = published(sb, gh), r = await publish(sb, env, ["--dir", dir]);
    assert.notEqual(r.code, 0);
    assert.match(r.err, /my-ai-recap to my-ai-recap-5 are all taken.*--repo/);
  });

  test("unpublish without a page says there is none", async (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const gh = await fakeGitHub(t), { dir, env } = published(sb, gh), r = await publish(sb, env, ["--dir", dir, "--unpublish", "--yes"]);
    assert.match(r.out + r.err, /No ai-recap page found for someone\. Nothing changed\./);
    assert.ok(!/not made by ai-recap/.test(r.out + r.err));
  });

  test("only a GitHub Enterprise sign-in: says so instead of 'not signed in'", { skip: !unix && "needs a shell script as gh" }, async (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const fake = path.join(sb.base, "gh"); fs.writeFileSync(fake, `#!/bin/sh\nif [ "$1 $2" = "auth status" ] && [ "$3" = "" ]; then echo "ghe.corp.example" >&2; echo "  ✓ Logged in to ghe.corp.example account alice (keyring)" >&2; exit 0; fi\necho "You are not logged into any accounts on github.com" >&2; exit 1\n`); fs.chmodSync(fake, 0o755);
    const gh = await fakeGitHub(t), { dir, env } = published(sb, gh, { RECAP_GH: fake }); delete env.RECAP_TOKEN;
    const r = await publish(sb, env, ["--dir", dir]);
    assert.equal(r.code, 3);
    assert.match(r.err, /^Only a company GitHub \(GitHub Enterprise\) is signed in/);
    assert.ok(!r.err.includes("ghe.corp.example"), "the company's host stays out");
  });
});

describe("4: recap.mjs without logs", () => {
  const empty = (sb, y = "2026") => assert.equal(fs.existsSync(sb.at(`ai-recap-${y}`)), false, "an empty folder was left behind");
  test("only Cursor: says so and gives the CSV page at once", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    fs.mkdirSync(sb.at(".cursor"));
    const r = recap(sb, ["--year", "2026"]);
    assert.notEqual(r.status, 0); noStack(r); empty(sb);
    assert.match(r.stderr, /^Only Cursor was found.*https:\/\/cursor\.com\/dashboard\/usage\?from=2026-01-01&to=2026-12-31.*--cursor-csv/);
  });
  test("only agents it cannot read: names them", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    sb.write(".aider.chat.history.md", "# aider\n"); fs.mkdirSync(sb.at(".continue"));
    const r = recap(sb, ["--year", "2026"]);
    assert.notEqual(r.status, 0); noStack(r); empty(sb);
    assert.match(r.stderr, /Aider and Continue/);
  });
  test("other years have records: names them", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    sb.jsonl(".claude/projects/p/a.jsonl", [claude("2024-05-01T10:00:00Z"), claude("2025-05-01T10:00:00Z")]);
    const r = recap(sb, ["--year", "2026"]);
    assert.notEqual(r.status, 0); noStack(r); empty(sb);
    assert.match(r.stderr, /from 2024 and 2025.*--year 2025/);
  });
  test("nothing: says which agents were looked for", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const r = recap(sb, ["--year", "2026"]);
    assert.notEqual(r.status, 0); noStack(r); empty(sb);
    for (const a of ["Claude Code", "Codex", "Pi", "Gemini CLI", "OpenCode", "Cursor"]) assert.ok(r.stderr.includes(a), a);
  });
  test("--year takes four digits only, and leaves no folder", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    for (const y of ["26", "abc", "2026-03", "last"]) { const r = recap(sb, ["--year", y]); assert.notEqual(r.status, 0); assert.match(r.stderr, /^Give the year as four digits, like 2026\./); empty(sb, y); }
  });
});

// Node sees another day: Date without arguments is FAKE_NOW, in this process and the scripts it starts.
const clock = (sb, now) => { const f = path.join(sb.base, "clock.mjs"); fs.writeFileSync(f, "const R = Date, T = R.parse(process.env.FAKE_NOW); globalThis.Date = class extends R { constructor(...a) { a.length ? super(...a) : super(T); } static now() { return T; } };\n"); return { ...sb.env, NODE_OPTIONS: `--import ${new URL(`file://${f}`).href}`, FAKE_NOW: now }; };

describe("5: January", () => {
  test("without --year, a January with nothing last year takes this year", { skip: !unix && "NODE_OPTIONS with a file URL" }, (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    sb.jsonl(".claude/projects/p/a.jsonl", [claude("2027-01-02T10:00:00Z"), claude("2027-01-04T10:00:00Z")]);
    const r = recap(sb, [], clock(sb, "2027-01-05T12:00:00Z"));
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).year, 2027);
    assert.equal(fs.existsSync(sb.at("ai-recap-2026")), false);
  });
  test("a January with logs last year still means last year", { skip: !unix && "NODE_OPTIONS with a file URL" }, (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    sb.jsonl(".claude/projects/p/a.jsonl", [claude("2026-12-02T10:00:00Z"), claude("2027-01-04T10:00:00Z")]);
    const r = recap(sb, [], clock(sb, "2027-01-05T12:00:00Z"));
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).year, 2026);
  });
});

describe("6: an older Node", () => {
  test("logs this Node cannot read are named in notCounted", { skip: !unix && "NODE_OPTIONS with a file URL" }, (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    home2026(sb);
    sb.write(".codex/sessions/2026/03/01/rollout-a.jsonl.zst", "x"); sb.write(".gemini/antigravity-cli/conversations/c.db", "x");
    const old = path.join(sb.base, "old.mjs"); fs.writeFileSync(old, 'import zlib from "node:zlib"; delete zlib.createZstdDecompress;\n');
    const r = recap(sb, ["--year", "2026"], { ...sb.env, NODE_OPTIONS: `--no-experimental-sqlite --import ${new URL(`file://${old}`).href}` });
    assert.equal(r.status, 0, r.stderr);
    const { notCounted } = JSON.parse(r.stdout);
    assert.ok(notCounted.includes("Codex CLI (needs Node 22.15 or newer)"), notCounted);
    assert.ok(notCounted.includes("Antigravity (needs Node 22.15 or newer)"), notCounted);
  });
});

describe("7: records and folders", () => {
  test("a half-written records file is counted again on --reuse", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    home2026(sb);
    const first = recap(sb, ["--year", "2026"]); assert.equal(first.status, 0, first.stderr);
    const f = sb.at("ai-recap-2026", "here.tsv.gz"), b = fs.readFileSync(f); fs.writeFileSync(f, b.subarray(0, b.length >> 1));
    const r = recap(sb, ["--year", "2026", "--reuse"]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).total, JSON.parse(first.stdout).total);
  });
  test("a home that cannot be written: one sentence and the --dir way", { skip: (!unix || root) && "needs Unix modes and no root" }, (t) => {
    const sb = sandbox(); t.after(() => { fs.chmodSync(sb.home, 0o755); sb.cleanup(); });
    home2026(sb); fs.chmodSync(sb.home, 0o555);
    const r = recap(sb, ["--year", "2026"]);
    assert.notEqual(r.status, 0); noStack(r);
    assert.match(r.stderr, /^Cannot write to .*ai-recap-2026.*--dir /);
  });
  test("a file in the way: one sentence and the --dir way", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    home2026(sb); sb.write("ai-recap-2026", "a file");
    const r = recap(sb, ["--year", "2026"]);
    assert.notEqual(r.status, 0); noStack(r);
    assert.match(r.stderr, /a file with that name is in the way.*--dir /);
    assert.equal(fs.readFileSync(sb.at("ai-recap-2026"), "utf8"), "a file");
  });
});

describe("8: not the person's own computer, or no way to open the page", () => {
  test("a cloud session (CLAUDE_CODE_REMOTE) makes no year of it", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    home2026(sb);
    const r = recap(sb, ["--year", "2026"], { ...sb.env, CLAUDE_CODE_REMOTE: "true" });
    assert.notEqual(r.status, 0); noStack(r);
    assert.match(r.stderr, /^This runs on a cloud computer, not yours/);
    assert.equal(fs.existsSync(sb.at("ai-recap-2026")), false);
  });
  test("a container with only today's logs makes no year of it; with older logs it does", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const now = new Date().toISOString(), y = now.slice(0, 4);
    sb.jsonl(".claude/projects/p/a.jsonl", [claude(now)]);
    const env = { ...sb.env, container: "docker" }, r = recap(sb, ["--year", y], env);
    assert.notEqual(r.status, 0); noStack(r);
    assert.match(r.stderr, /^This runs on a cloud computer, not yours/);
    assert.equal(fs.existsSync(sb.at(`ai-recap-${y}`)), false);
    sb.jsonl(".claude/projects/p/b.jsonl", [claude(`${y}-01-01T12:00:00Z`)]);
    if (now.slice(0, 10) !== `${y}-01-01`) assert.equal(recap(sb, ["--year", y], env).status, 0);
  });

  const opener = (sb, names) => { const bin = path.join(sb.base, "bin"), log = path.join(sb.base, "opened.txt"); fs.mkdirSync(bin, { recursive: true }); for (const n of names) { fs.writeFileSync(path.join(bin, n), `#!/bin/sh\necho "${n} $1" >> "${log}"\n`); fs.chmodSync(path.join(bin, n), 0o755); } return { bin, log }; };
  const opened = (log) => (fs.existsSync(log) ? fs.readFileSync(log, "utf8") : "");
  test("over SSH: does not open it on a screen nobody sees, and says where the file is and how to open it", { skip: !unix && "fake opener is a shell script" }, (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    home2026(sb); const { bin, log } = opener(sb, ["open", "xdg-open"]);
    const r = node({ ...sb, env: { ...sb.env, PATH: bin + path.delimiter + sb.env.PATH, SSH_CONNECTION: "10.0.0.1 5000 10.0.0.2 22" } }, "recap.mjs", ["--year", "2026"]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(opened(log), "");
    const o = JSON.parse(r.stdout);
    assert.match(o.notOpened, /SSH.*on this computer.*recap\.html.*Copy it to your own computer/);
  });
  test("no program to open a browser: plain words, no ENOENT", { skip: !unix && "PATH without an opener" }, (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    home2026(sb); const { bin } = opener(sb, []);
    const r = node({ ...sb, env: { ...sb.env, PATH: bin } }, "recap.mjs", ["--year", "2026"]);
    assert.equal(r.status, 0, r.stderr);
    const o = JSON.parse(r.stdout);
    assert.ok(!/ENOENT|spawn/.test(o.notOpened), o.notOpened);
    assert.match(o.notOpened, /no program that opens a browser.*on this computer.*recap\.html/);
  });
  test("WSL: opens with wslview and says that logs on the Windows side are not counted", { skip: !unix && "fake opener is a shell script" }, (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    home2026(sb); const { bin, log } = opener(sb, ["wslview", "xdg-open", "open"]);
    const r = node({ ...sb, env: { ...sb.env, PATH: bin + path.delimiter + sb.env.PATH, WSL_DISTRO_NAME: "Ubuntu" } }, "recap.mjs", ["--year", "2026"]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(opened(log), /^wslview .*recap\.html/);
    assert.ok(JSON.parse(r.stdout).notCounted.some((x) => /Windows side/.test(x)));
  });
});

describe("9: --root", { skip: !hasGit && "git is not installed" }, () => {
  test("repositories outside the home folder count when named with --root", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    home2026(sb);
    const repo = path.join(sb.base, "work", "app"); initRepo(sb, repo); commit(sb, repo, { "a.txt": "one\ntwo\n" }, { date: "2026-03-01T12:00:00Z" });
    const r = recap(sb, ["--year", "2026", "--root", path.join(sb.base, "work")]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(fs.readFileSync(sb.at("ai-recap-2026", "git.json"), "utf8")), { repos: 1, commits: 1, added: 2, deleted: 0 });
  });
});

describe("11: no raw stack traces", () => {
  test("topics.mjs count after the folder was deleted, render.mjs without data, habits.mjs into a missing folder", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    fs.writeFileSync(sb.at("labels.json"), "{}");
    const a = node(sb, "topics.mjs", ["count", "--labels", sb.at("labels.json"), "--from", sb.at("gone"), "--out", sb.at("topics.json")]);
    assert.notEqual(a.status, 0); noStack(a); assert.match(a.stderr, /topics\.mjs sample/);
    const b = node(sb, "render.mjs", ["--data", sb.at("none.json"), "--out", sb.at("x.html")]);
    assert.notEqual(b.status, 0); noStack(b);
    const c = node(sb, "habits.mjs", ["--year", "2026", "--out", sb.at("no", "such", "habits.json")]);
    assert.notEqual(c.status, 0); noStack(c);
    const d = node(sb, "topics.mjs", ["count", "--labels", sb.at("nolabels.json"), "--from", sb.at("gone"), "--out", sb.at("topics.json")]);
    assert.notEqual(d.status, 0); noStack(d);
  });
});

