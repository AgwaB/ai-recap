// assets/app.js in a small stand-in for the browser, opened as a file. A browser may refuse the clipboard there:
// the link then shows in a text box and pictures are saved. The duel code never carries the file's address.
import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, test } from "node:test";
import { asset, makePerson } from "./helpers.mjs";

const VIEW = "https://agwab.github.io/ai-recap/";
const FILE = "file:///Users/zoe-private/R%26D%20recap/recap.html"; // what location.href holds on a file page

class El {
  constructor(tag, doc) { Object.assign(this, { tagName: tag, doc, kids: [], attrs: {}, cls: new Set(), parent: null, textContent: "", innerHTML: "", value: "", hidden: false, disabled: false, open: false, dataset: {}, style: {} }); this.classList = { add: (...c) => c.forEach((x) => this.cls.add(x)), remove: (...c) => c.forEach((x) => this.cls.delete(x)) }; }
  set className(v) { this.cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get className() { return [...this.cls].join(" "); }
  get children() { return this.kids; }
  get isConnected() { let e = this; while (e.parent) e = e.parent; return e === this.doc.root; }
  get offsetWidth() { return 0; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  append(...c) { for (const x of c) { if (typeof x !== "object") continue; x.parent = this; this.kids.push(x); } }
  replaceChildren(...c) { for (const k of this.kids) k.parent = null; this.kids = []; this.append(...c); }
  replaceWith(n) { const p = this.parent; p.kids[p.kids.indexOf(this)] = n; n.parent = p; this.parent = null; }
  all() { return this.kids.flatMap((k) => [k, ...k.all()]); }
  querySelector(q) { const [tag, c] = q.split("."); return this.all().find((e) => (!tag || e.tagName === tag) && (!c || e.cls.has(c))) ?? null; }
  querySelectorAll() { return []; }
  showModal() { this.open = true; } close() { this.open = false; } focus() {} select() { this.selected = true; }
  click() { if (this.tagName === "a") this.doc.saved.push(this.download); }
  getContext() { return { font: "", measureText(t) { return { width: String(t).length * (parseFloat(this.font) || 10) * 0.55 }; }, drawImage() {} }; }
  toBlob(f) { f(new Blob(["png"], { type: "image/png" })); }
}

// Runs cards.js, link.js and app.js as the page does (one script), with the clipboard refusing or accepting.
async function page({ data, site = "", visit = false, refuse = true }) {
  const doc = { saved: [], root: null }, ids = {};
  doc.root = new El("body", doc);
  for (const id of ["payload", "toast", "sheet", "card", "prog", "prev", "next", "bar", "fonts"]) { ids[id] = new El(id === "sheet" ? "dialog" : "div", doc); doc.root.append(ids[id]); }
  ids.payload.textContent = JSON.stringify({ data, lang: "en", site, visit, vs: null, view: VIEW, repo: "https://github.com/example/ai-recap" });
  const copied = [];
  const document = { getElementById: (id) => ids[id], querySelector: (q) => ids[q.slice(1)], createElement: (t) => new El(t, doc), documentElement: {}, fonts: { load: async () => {} } };
  const clipboard = refuse ? { writeText: async () => { throw new Error("NotAllowedError"); }, write: async () => { throw new Error("NotAllowedError"); } } : { writeText: async (t) => { copied.push(t); }, write: async () => { copied.push("picture"); } };
  const navigator = { language: "en", platform: "MacIntel", clipboard };
  const location = { href: FILE, hash: "", reload() {} };
  const window = { open: () => ({}) };
  class Img { async decode() {} }
  const src = [fs.readFileSync(asset("cards.js"), "utf8"), fs.readFileSync(asset("link.js"), "utf8"), fs.readFileSync(asset("app.js"), "utf8")].join("\n") + "\nreturn { ACT, ready: () => window.recapReady };";
  // Toasts and freeing saved pictures wait seconds; those timers must not keep the test running.
  const later = (f, ms) => { const t = setTimeout(f, ms); if (ms >= 1000) t.unref(); return t; };
  const run = new Function("document", "navigator", "location", "window", "addEventListener", "matchMedia", "Image", "ClipboardItem", "setTimeout", src);
  const app = run(document, navigator, location, window, () => {}, () => ({ matches: false }), Img, class { constructor(o) { this.o = o; } }, later);
  for (let i = 0; i < 50 && !app.ready(); i++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(app.ready(), "the page started");
  return { ...app, sheet: ids.sheet, toast: ids.toast, doc, copied };
}
const box = (p) => p.sheet.querySelector("textarea.raw");
const tick = () => new Promise((r) => setTimeout(r, 300));

describe("app.js on a file page", () => {
  const data = makePerson(3, { lang: "en" });

  test("refused clipboard: the share link shows in a text box", async () => {
    const p = await page({ data });
    await p.ACT.page();
    const pill = p.sheet.querySelector("button.pill");
    await pill.onclick();
    assert.ok(box(p), "a text box replaced the copy button");
    assert.ok(box(p).value.startsWith(VIEW + "#s="), box(p).value.slice(0, 50));
  });

  test("the duel code starts with the viewer address, never the file's, whether copied or shown", async () => {
    const shown = await page({ data });
    await shown.ACT.vs();
    const copied = await page({ data, refuse: false });
    await copied.ACT.vs();
    for (const text of [box(shown).value, copied.copied[0]]) {
      assert.ok(text.startsWith(VIEW + "#s="), text.slice(0, 60));
      for (const bad of ["file:", "zoe-private", "recap.html", "Users"]) assert.ok(!text.includes(bad), `duel code holds ${bad}`);
    }
  });

  test("refused clipboard: a published page's link shows in a text box", async () => {
    const p = await page({ data, site: "https://example.test/my-ai-recap/" });
    await p.ACT.link();
    assert.equal(box(p).value, "https://example.test/my-ai-recap/");
  });

  test("refused clipboard: the picture for X is saved instead, and the post still opens", async () => {
    const p = await page({ data });
    p.ACT.x();
    const go = p.sheet.querySelector("button.pill");
    await go.onclick();
    assert.equal(p.doc.saved.length, 1);
    assert.match(p.doc.saved[0], /^ai-recap-\d{4}-x-01-\w+\.png$/);
    assert.equal(p.sheet.open, false);
  });

  test("a recap no link can carry gets no link and no duel code, but a message", async () => {
    const long = { ...data, mod: [["x".repeat(70), 5], ...data.mod.slice(1)] };
    const p = await page({ data: long, refuse: false });
    await p.ACT.page();
    assert.equal(p.sheet.open, false, "no sheet with a dead link");
    assert.match(p.toast.textContent, /cut off or wrong/);
    p.toast.textContent = "";
    await p.ACT.vs();
    assert.deepEqual(p.copied, []);
    assert.match(p.toast.textContent, /cut off or wrong/);
  });

  test("Threads with every card saves numbered files and says to pick them together", async () => {
    const p = await page({ data, refuse: false });
    p.ACT.threads();
    const [, all] = p.sheet.querySelector("div.shapes").children;
    all.onclick();
    await p.sheet.querySelector("button.pill").onclick();
    await tick();
    assert.ok(p.doc.saved.length > 3);
    assert.ok(p.doc.saved.every((f, i) => f.startsWith(`ai-recap-${data.y}-threads-all-${String(i + 1).padStart(2, "0")}-`)));
    assert.match(p.sheet.querySelector("p").textContent, /pick the \d+ files that start with/);
    assert.deepEqual(p.copied, []);
  });
});
