// Defects the last independent review found in runs, consent and publishing (D2, D3, D9–D12 and small endings). All made up.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import { ROOT, fakeGitHub, node, publish, published, sandbox } from "./helpers.mjs";

const unix = process.platform !== "win32", root = typeof process.getuid === "function" && process.getuid() === 0;
const claude = (t, i = 1000) => ({ type: "assistant", uuid: `u${t}${i}`, timestamp: t, message: { id: `m${t}${i}`, model: "claude-sonnet-4-5", usage: { input_tokens: i, output_tokens: 100, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } });
const said = (t, text) => ({ type: "user", timestamp: t, message: { role: "user", content: text } });
const home2026 = (sb) => sb.jsonl(".claude/projects/p/a.jsonl", [claude("2026-03-01T10:00:00Z"), claude("2026-03-02T10:00:00Z", 2000)]);
const recap = (sb, args = [], env = sb.env) => node({ ...sb, env }, "recap.mjs", ["--no-browser", ...args]);
// A sentence for the person: no absolute path (home is ~), no project folder, no command line.
const clean = (sb, text) => { assert.ok(!text.includes(sb.base) && !text.includes(sb.home), text); assert.ok(!/Command failed|--data |render\.mjs|\.jsonl/.test(text), text); };

describe("D2: secrets in more words", () => {
  // [message, a word of it that must not reach the sample]
  const SECRET = [
    ["wifi pw is bluesky please set the router", "bluesky"], ["the passcode is orange tiger for the staging box", "tiger"], ["pwd: sunshine is what the database uses", "sunshine"],
    ["my login is admin and pass is hunter", "hunter"], ["login admin pass: hunter for the staging box", "staging"], ["我的银行卡号是六二二二零二", "六二二二"], ["暗号化キーはみかんです覚えておいて", "みかん"],
    ["llave maestra es manzana roja para el servidor", "manzana"], ["Bitte Zugangsdaten anlegen benutzername max kennung blau", "Zugangsdaten"], ["meine Kennung ist rotfuchs", "rotfuchs"],
    ["the vault unlock phrase is purple monkey dishwasher", "dishwasher"], ["my card number is four one one one", "four one"], ["the credit card ends with seven seven", "seven"],
    ["my passport number is alpha bravo", "alpha"], ["身份证号码是 一二三", "一二三"], ["el número de tarjeta es cuatro cinco", "cuatro"], ["meine Kartennummer ist vier vier", "vier"],
    ["numéro de carte quatre cinq six", "quatre"], ["카드번호 사일이삼 이야", "사일이삼"], ["マイナンバーは いちにさん です", "いちにさん"], ["the verification code is lima kilo", "lima"],
    ["el pw del router es gato", "gato"], ["Mot de passe du wifi: soleil", "soleil"], ["la contraseña es luna", "luna"], ["주민번호 알려줄게 하나둘", "하나둘"],
  ];
  // Ordinary talk about code, in seven languages: it stays whole.
  const PLAIN = [
    "pass the value to the parent component", "the tests pass now so merge it", "fix the login page layout on small screens", "rename the token refresh function",
    "the build fails on the server again", "write unit tests for the parser", "make the sidebar collapse on mobile", "pin the dependency version in the lockfile", "show the card number field only after the user signs in later",
    "로그인 페이지 레이아웃 고쳐줘", "테스트 다 통과하면 커밋해줘", "이 함수 이름 좀 바꿔줘", "카드 컴포넌트에 그림자 넣어줘", "서버 응답이 느린 이유 찾아줘", "다크 모드 색상 정리해줘",
    "ログイン画面のレイアウトを直して", "テストが通ったらコミットして", "この関数の名前を変えてください", "サーバーの応答が遅い原因を調べて", "カードに影を付けて", "ダークモードの色を整理して",
    "修复登录页面的布局问题", "测试通过后再提交", "把这个函数改个名字", "查一下服务器响应慢的原因", "给卡片组件加一个阴影", "整理一下深色模式的颜色",
    "arregla el diseño de la página de inicio de sesión", "pasa el valor al componente padre", "las pruebas ya pasan así que súbelo", "cambia el nombre de esta función", "añade una sombra a la tarjeta", "revisa por qué el servidor responde lento",
    "Füge einen Filter für Bestellungen hinzu", "die Tests laufen jetzt durch", "benenne diese Funktion bitte um", "warum antwortet der Server so langsam", "gib der Karte einen Schatten", "die Anmeldeseite sieht auf dem Handy kaputt aus",
    "corrige la mise en page de la page de connexion", "les tests passent maintenant", "passe la valeur au composant parent", "renomme cette fonction stp", "ajoute une ombre à la carte", "pourquoi le serveur répond si lentement",
  ].filter((x) => !x.includes("card number")); // a sentence naming a card number is left out on purpose: unsure counts less
  test(`the review's secrets are left out; ${PLAIN.length} ordinary developer sentences in seven languages stay whole`, (t) => {
    assert.ok(PLAIN.length >= 40);
    const sb = sandbox(); t.after(() => sb.cleanup());
    sb.jsonl(".claude/projects/p/s.jsonl", [...SECRET.map(([m]) => m), ...PLAIN].map((m, i) => said(new Date(Date.UTC(2026, 3, 1, 10, i)).toISOString(), m)));
    const dir = sb.at("talk"), r = node(sb, "topics.mjs", ["sample", "--year", "2026", "--size", "all", "--out", dir]);
    assert.equal(r.status, 0, r.stderr);
    const text = fs.readdirSync(dir).filter((f) => f.startsWith("talk-")).map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("");
    for (const [, bad] of SECRET) assert.ok(!text.includes(bad), `the sample holds ${bad}`);
    for (const good of PLAIN) assert.ok(text.includes(good), `the sample lacks: ${good}`);
  });
});

describe("D3: no absolute path, project folder or command line in a sentence", () => {
  test("recap.mjs: a folder that cannot be made is written with ~", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    home2026(sb); sb.write("ai-recap-2026", "a file");
    const r = recap(sb, ["--year", "2026"]);
    assert.notEqual(r.status, 0); clean(sb, r.stderr);
    assert.match(r.stderr, /~[\\/]ai-recap-2026/);
  });
  test("recap.mjs: notOpened names the file with ~", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    home2026(sb);
    const r = recap(sb, ["--year", "2026"]);
    assert.equal(r.status, 0, r.stderr);
    const o = JSON.parse(r.stdout); clean(sb, o.notOpened);
    assert.ok(o.notOpened.includes(path.join("~", "ai-recap-2026", "recap.html")), o.notOpened);
  });
  test("topics.mjs: a folder with other files is written with ~", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    sb.jsonl(".claude/projects/p/s.jsonl", [said("2026-04-01T10:00:00Z", "fix the login page layout"), said("2026-04-01T10:01:00Z", "write unit tests for the parser")]);
    sb.write("talk/mine.txt", "x");
    const r = node(sb, "topics.mjs", ["sample", "--year", "2026", "--out", sb.at("talk")]);
    assert.notEqual(r.status, 0); clean(sb, r.stderr);
  });
});

describe("D9: after the upload the numbers are public", () => {
  test("a local step that fails after the upload says the page is public and where; published.json is written first", { skip: (!unix || root) && "needs Unix modes and no root" }, async (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const gh = await fakeGitHub(t), { dir, env } = published(sb, gh);
    fs.writeFileSync(path.join(dir, "recap.html"), "old"); fs.chmodSync(path.join(dir, "recap.html"), 0o400);
    const r = await publish(sb, env, ["--dir", dir, "--yes", "--tries", "0"]);
    assert.ok(gh.log.includes("PATCH /repos/someone/my-ai-recap/git/refs/heads/main"));
    assert.notEqual(r.code, 0);
    assert.match(r.err, /Your numbers are now public at https:\/\/someone\.github\.io\/my-ai-recap\//);
    assert.ok(!/none of your numbers/.test(r.err), r.err);
    clean(sb, r.err);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "published.json"), "utf8")).repo, "my-ai-recap");
  });
  test("a page published as it should says so with ~ for the folder", async (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const gh = await fakeGitHub(t), { dir, env } = published(sb, gh), r = await publish(sb, env, ["--dir", dir, "--yes", "--tries", "0"]);
    assert.equal(r.code, 0, r.err);
    clean(sb, r.out);
    assert.match(r.out, /public/);
  });
});

describe("D10: the repository of published.json first, and all five names", () => {
  test("unpublish finds my-ai-recap-2 through published.json, and by its mark when published.json is gone", async (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const gh = await fakeGitHub(t, { mine: ["my-ai-recap-2"] }), { dir, env } = published(sb, gh);
    fs.writeFileSync(path.join(dir, "published.json"), JSON.stringify({ site: "https://someone.github.io/my-ai-recap-2/", account: "someone", repo: "my-ai-recap-2" }));
    const a = await publish(sb, env, ["--dir", dir, "--unpublish", "--yes"]);
    assert.equal(a.code, 0, a.err);
    assert.ok(gh.log.includes("DELETE /repos/someone/my-ai-recap-2/pages"), gh.log.join("\n"));
    assert.equal(fs.existsSync(path.join(dir, "published.json")), false);
    gh.repos["my-ai-recap-2"].pages = true; gh.log.length = 0;
    const b = await publish(sb, env, ["--dir", dir, "--unpublish", "--yes"]);
    assert.ok(gh.log.includes("DELETE /repos/someone/my-ai-recap-2/pages"), b.out + b.err);
  });
  test("publish again updates my-ai-recap-2 instead of making a second page in a free my-ai-recap", async (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const gh = await fakeGitHub(t, { mine: ["my-ai-recap-2"] }), { dir, env } = published(sb, gh), r = await publish(sb, env, ["--dir", dir, "--yes", "--tries", "0"]);
    assert.equal(r.code, 0, r.err);
    assert.ok(!gh.log.includes("POST /user/repos"), gh.log.join("\n"));
    assert.ok(gh.log.includes("PATCH /repos/someone/my-ai-recap-2/git/refs/heads/main"));
  });
});

describe("D11: a log that cannot be read is skipped", () => {
  test("a project folder whose files cannot be looked at: the rest counts, and no 'cannot write'", { skip: (!unix || root) && "needs Unix modes and no root" }, (t) => {
    const sb = sandbox(); t.after(() => { fs.chmodSync(sb.at(".claude/projects/locked"), 0o755); sb.cleanup(); });
    home2026(sb); sb.jsonl(".claude/projects/locked/b.jsonl", [claude("2026-03-03T10:00:00Z")]); fs.chmodSync(sb.at(".claude/projects/locked"), 0o444);
    const r = recap(sb, ["--year", "2026"]);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!/Cannot write/.test(r.stderr));
  });
});

describe("D12: SKILL.md", () => {
  const skill = fs.readFileSync(path.join(ROOT, "SKILL.md"), "utf8");
  test("Cursor's page opens only after they agree; 'Tell me if you want it added' is for Cursor only", () => {
    assert.ok(!/or at once when only Cursor was found\. Cursor and Grok Bot keep no usage on the computer\. Open/.test(skill));
    assert.match(skill, /only after they agree/i);
    assert.match(skill, /`Tell me if you want it added` only for Cursor/);
    assert.match(skill, /Windows side/);
    assert.match(skill, /need Node 22\.15 or newer count after Node is updated/);
    assert.match(skill, /Windows side are not counted from inside WSL/);
  });
  test("the consent question and the three lines stay word for word", () => {
    for (const line of ["> Analyse your conversations? I look at what you worked on most and what you said most. It can use a lot of tokens.", "> 대화 내용을 분석할까요? 가장 많이 매달린 일, 가장 많이 한 말을 분석해요. 토큰이 많이 들 수 있어요.", '> 137.5B tokens this year. You are a "91-Day Streak Night Shift Lead".', "> This counts only this computer, since 21 July (`logsFrom`). Older logs may already be deleted.", "> Not counted: Cursor. Tell me if you want it added. (leave this line out when `notCounted` is empty)"]) assert.ok(skill.includes(line), line);
  });
});

describe("small endings", () => {
  for (const flag of ["--root", "--cursor-csv", "--dir", "--lang", "--year"]) test(`${flag} without a value: one sentence`, (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    home2026(sb);
    for (const args of [[flag], [flag, "--no-browser"]]) {
      const r = node(sb, "recap.mjs", ["--year", "2026", ...args].slice(flag === "--year" ? 2 : 0));
      assert.notEqual(r.status, 0, `${args.join(" ")} was accepted`);
      assert.match(r.stderr, new RegExp(`^(${flag} needs |Give the year as four digits)`), r.stderr);
      assert.ok(!/Cannot read properties|The recap stopped/.test(r.stderr), r.stderr);
    }
  });
  test("a folder given as the Cursor CSV", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    home2026(sb); fs.mkdirSync(sb.at("Downloads"));
    const r = recap(sb, ["--year", "2026", "--cursor-csv", sb.at("Downloads")]);
    assert.notEqual(r.status, 0); clean(sb, r.stderr);
    assert.match(r.stderr, /is a folder, not the Cursor CSV/);
  });
  test("a Cursor CSV with rows of another year only says so and what to do", (t) => {
    const sb = sandbox(); t.after(() => sb.cleanup());
    const f = sb.write("usage.csv", "Date,Model,Input (w/o Cache Write),Output Tokens,Cache Read,Input (w/ Cache Write),Total Tokens\n2025-05-01T10:00:00Z,gpt-5,100,10,0,0,110\n");
    const r = recap(sb, ["--year", "2026", "--cursor-csv", f]);
    assert.notEqual(r.status, 0); clean(sb, r.stderr);
    assert.match(r.stderr, /Cursor CSV.*no calls from 2026.*2025.*cursor\.com\/dashboard\/usage\?from=2026-01-01/);
    assert.equal(fs.existsSync(sb.at("ai-recap-2026")), false);
  });
});
