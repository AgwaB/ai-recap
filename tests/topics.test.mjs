// topics.mjs: what may leave a typed message, and that the text folder is deleted after counting.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { node, sandbox } from "./helpers.mjs";

let sb, n = 0;
before(() => {
  sb = sandbox();
  const at = (day, minute) => `2025-04-${day}T${minute}:00Z`;
  const say = (time, text) => ({ type: "message", timestamp: time, message: { role: "user", content: text } });
  const morning = [
    "Refactor the settings screen layout gently please", // plain words stay as they are
    "Please fix the login page at https://example.test/docs/page now", // a link becomes _
    "Move the button to port 8080 on the settings screen", // a number becomes _
    "the password is hunter2 please remember it for later", // about a secret: the whole message is left out
    "here is my api key sk-live-ZZZ999 so you can deploy it", // same
    "비밀번호는 알려주지 않을게요 그냥 진행해 주세요", // same, in Korean
    "mail me at bob@corp.test about the deploy tonight", // an address becomes _
    "design simple small clean tidy neat quick light plain basic words", // ten plain words in a row look pasted: left out
    "<system>reminder text that was not typed by a person</system>", // starts with a tag: not typed by a person
    "long ".repeat(130), // over 600 characters: a pasted brief
  ];
  const evening = ["Write the release notes for the mobile app", "Summarize the weekly meeting plan for the team"];
  sb.jsonl(".pi/agent/sessions/one/typed.jsonl", [
    ...morning.map((t, i) => say(at("01", `10:${String(10 + i).padStart(2, "0")}`), t)),
    ...evening.map((t, i) => say(at("02", `20:0${i}`), t)),
    // an assistant line must never be read as typed text
    { type: "message", timestamp: at("02", "20:30"), message: { role: "assistant", content: "ASSISTANTWORDS should never appear" } },
  ]);
  // a session with one prompt only is another agent's session, not typed by the person
  sb.jsonl(".claude/projects/p/lonely.jsonl", [{ type: "user", timestamp: at("03", "10:00"), message: { role: "user", content: "LONELYPROMPT is the only one here" } }]);
});
after(() => sb?.cleanup());

const sample = (dir, ...extra) => node(sb, "topics.mjs", ["sample", "--year", "2025", "--out", dir, ...extra]);
const folder = () => path.join(sb.base, `talk-${++n}`);
const readTalk = (dir) => fs.readdirSync(dir).filter((f) => /^talk-\d+\.txt$/.test(f)).map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("");

describe("topics.mjs sample", () => {
  test("keeps plain words and removes links, numbers, addresses and messages about secrets", () => {
    const dir = folder(), r = sample(dir, "--size", "all");
    assert.equal(r.status, 0, r.stderr);
    const text = readTalk(dir);
    assert.ok(text.includes("Refactor the settings screen layout gently please"));
    assert.ok(text.includes("Please fix the login page at _ now"));
    assert.ok(text.includes("Move the button to port _ on the settings screen"));
    assert.ok(text.includes("mail me at _ about the deploy tonight"));
    assert.ok(text.includes("Write the release notes for the mobile app"));
    for (const bad of ["https", "example", "docs/page", "8080", "hunter2", "password", "sk-live", "ZZZ999", "비밀번호", "bob", "corp", "design simple", "reminder", "ASSISTANTWORDS", "LONELYPROMPT", "long long"]) {
      assert.ok(!text.includes(bad), `the sample contains ${bad}`);
    }
    // every line is "number| words" and nothing else
    for (const l of text.split("\n").filter(Boolean)) assert.match(l, /^\d+\| /);
  });

  test("writes an index of two stretches of work with the number of typed messages in each", () => {
    const dir = folder();
    assert.equal(sample(dir, "--size", "all").status, 0);
    const index = JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8"));
    // Eight typed messages in the morning (two were not typed by a person), two in the evening.
    assert.deepEqual(index, { year: 2025, messages: 10, size: "all", blocks: [[1, 8], [2, 2]] });
    const { labels } = JSON.parse(sample(folder(), "--size", "quick").stdout);
    assert.ok(Object.keys(labels).includes("web") && Object.keys(labels).includes("other"));
    assert.equal(Object.keys(labels).length, 18);
  });

  test("refuses to write into a folder that holds other files", () => {
    const dir = folder();
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, "mine.txt"), "keep me");
    const r = sample(dir, "--size", "quick");
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /holds other files/);
    assert.equal(fs.readFileSync(path.join(dir, "mine.txt"), "utf8"), "keep me");
  });

  test("says so when nothing was typed that year", () => {
    const r = node(sb, "topics.mjs", ["sample", "--year", "1999", "--out", folder()]);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /Nothing to read/);
  });
});

describe("topics.mjs count", () => {
  const prepare = (labels) => {
    const dir = folder(), file = path.join(sb.base, `labels-${n}.json`);
    assert.equal(sample(dir, "--size", "all").status, 0);
    fs.writeFileSync(file, JSON.stringify(labels));
    return { dir, file, out: path.join(sb.base, `topics-${n}.json`) };
  };

  test("counts the agent's labels by messages, then deletes the text folder and the labels file", () => {
    const { dir, file, out } = prepare({ 1: "web", 2: "office" });
    const r = node(sb, "topics.mjs", ["count", "--labels", file, "--from", dir, "--out", out]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(fs.readFileSync(out, "utf8")), { v: 1, year: 2025, messages: 10, size: "all", top: { web: 8, office: 2 } });
    assert.deepEqual(JSON.parse(r.stdout), { percent: { web: 80, office: 20 } });
    assert.equal(fs.existsSync(dir), false, "the text folder is still there");
    assert.equal(fs.existsSync(file), false, "the labels file is still there");
    assert.ok(!fs.readFileSync(out, "utf8").includes("Refactor"));
  });

  test("accepts only the fixed labels", () => {
    for (const bad of ["my-company", "Web", "toString", "__proto__", "", null, 7]) {
      const { dir, file, out } = prepare({ 1: "web", 2: bad });
      const r = node(sb, "topics.mjs", ["count", "--labels", file, "--from", dir, "--out", out]);
      assert.notEqual(r.status, 0, `label ${JSON.stringify(bad)} was accepted`);
      assert.match(r.stderr, /no valid label/);
      assert.equal(fs.existsSync(out), false);
      assert.ok(fs.existsSync(path.join(dir, "talk-01.txt")), "nothing is deleted when the labels are wrong");
    }
    const { dir, file, out } = prepare({ 1: "web" }); // a number without a label
    assert.notEqual(node(sb, "topics.mjs", ["count", "--labels", file, "--from", dir, "--out", out]).status, 0);
  });
});
