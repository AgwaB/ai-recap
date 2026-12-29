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
  getAttribute(k) { return this.attrs[k] ?? null; }
  hasAttribute(k) { return k in this.attrs; }
  removeAttribute(k) { delete this.attrs[k]; }
  contains(e) { for (; e; e = e.parent) if (e === this) return true; return false; }
  append(...c) { for (const x of c) { if (typeof x !== "object") continue; x.parent = this; this.kids.push(x); } }
  replaceChildren(...c) { for (const k of this.kids) k.parent = null; this.kids = []; this.append(...c); }
  replaceWith(n) { const p = this.parent; p.kids[p.kids.indexOf(this)] = n; n.parent = p; this.parent = null; }
  all() { return this.kids.flatMap((k) => [k, ...k.all()]); }
  querySelector(q) { const [tag, c] = q.split("."); return this.all().find((e) => (!tag || e.tagName === tag) && (!c || e.cls.has(c))) ?? null; }
  querySelectorAll() { return []; }
  showModal() { this.open = true; } close() { this.open = false; } focus() { this.doc.active = this; } select() { this.selected = true; }
  click() { if (this.tagName === "a") this.doc.saved.push(this.download); }
  getContext() { return { font: "", measureText(t) { return { width: String(t).length * (parseFloat(this.font) || 10) * 0.55 }; }, drawImage() {} }; }
  toBlob(f) { f(new Blob(["png"], { type: "image/png" })); }
}

// Runs cards.js, link.js and app.js as the page does (one script), with the clipboard refusing or accepting.
// phone: a touch screen. oldDialog: Safari before 15.4, where <dialog> is a plain element without open, showModal or close. popups: false when the browser blocks new windows.
// film: a stand-in for FILM.make, as if this browser could make clips (node has no video encoder); tunes: false when it could not make the music.
// share: navigator.share on a phone. reduce: less motion asked for.
async function page({ data, site = "", visit = false, refuse = true, phone = false, oldDialog = false, popups = true, film = null, tunes = true, share = null, reduce = false, lang = "en" }) {
  const doc = { saved: [], root: null, active: null }, ids = {}, on = {};
  doc.root = new El("body", doc);
  for (const id of ["payload", "toast", "sheet", "card", "prog", "prev", "next", "bar", "fonts", "say"]) { ids[id] = new El(id === "sheet" ? "dialog" : "div", doc); doc.root.append(ids[id]); }
  if (oldDialog) { delete ids.sheet.open; Object.assign(ids.sheet, { showModal: undefined, close: undefined }); }
  ids.payload.textContent = JSON.stringify({ data, lang, site, visit, vs: null, view: VIEW, repo: "https://github.com/example/ai-recap" });
  const copied = [];
  const document = { getElementById: (id) => ids[id], querySelector: (q) => ids[q.slice(1)], createElement: (t) => new El(t, doc), documentElement: {}, body: doc.root, get activeElement() { return doc.active; }, fonts: { load: async () => {} } };
  const clipboard = refuse ? { writeText: async () => { throw new Error("NotAllowedError"); }, write: async () => { throw new Error("NotAllowedError"); } } : { writeText: async (t) => { copied.push(t); }, write: async () => { copied.push("picture"); } };
  const navigator = { language: "en", platform: "MacIntel", clipboard, ...(share ? { share, canShare: (d) => d.files.length <= 10 } : {}) };
  const location = { href: FILE, hash: "", reload() {} };
  const opened = [], window = { open: (u) => { opened.push(u); return popups ? {} : null; } };
  class Img { async decode() {} }
  const src = [fs.readFileSync(asset("cards.js"), "utf8"), fs.readFileSync(asset("link.js"), "utf8"), fs.readFileSync(asset("film.js"), "utf8"), film ? `FILM.can = async () => ({ codec: 'avc1.640028' }); FILM.make = MAKE; FILM.hear = async () => ${tunes ? 2112 : null};` : "", fs.readFileSync(asset("app.js"), "utf8")].join("\n") + "\nreturn { ACT, ready: () => window.recapReady };";
  // Toasts and freeing saved pictures wait seconds; those timers must not keep the test running.
  const later = (f, ms) => { const t = setTimeout(f, ms); if (ms >= 1000) t.unref(); return t; };
  const run = new Function("document", "navigator", "location", "window", "addEventListener", "matchMedia", "Image", "ClipboardItem", "setTimeout", "MAKE", src);
  const listen = (type, f) => (on[type] ??= []).push(f), fire = (type, e = {}) => (on[type] ?? []).forEach((f) => f(e));
  const app = run(document, navigator, location, window, listen, (q) => ({ matches: (phone && /coarse/.test(q)) || (reduce && /reduce/.test(q)) }), Img, class { constructor(o) { this.o = o; } }, later, film);
  for (let i = 0; i < 50 && !app.ready(); i++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(app.ready(), "the page started");
  return { ...app, sheet: ids.sheet, toast: ids.toast, card: ids.card, prev: ids.prev, next: ids.next, doc, copied, opened, location, fire };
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

  test("a recap no link can carry gets no link and no duel code, but words for its maker", async () => {
    const long = { ...data, mod: [["x".repeat(70), 5], ...data.mod.slice(1)] };
    const p = await page({ data: long, refuse: false });
    await p.ACT.page();
    assert.equal(p.sheet.open, false, "no sheet with a dead link");
    assert.match(p.toast.textContent, /A link can't carry this recap/);
    assert.doesNotMatch(p.toast.textContent, /Ask for it again/, "the maker has nobody to ask");
    p.toast.textContent = "";
    await p.ACT.vs();
    assert.deepEqual(p.copied, []);
    assert.match(p.toast.textContent, /A link can't carry this recap/);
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

describe("app.js for more people, screens and browsers", () => {
  const data = makePerson(3, { lang: "en" });

  test("on a touch screen the post sheet says how to paste there, not with keys", async () => {
    for (const k of ["x", "threads"]) {
      const p = await page({ data, phone: true });
      p.ACT[k]();
      const note = p.sheet.querySelector("p").textContent;
      assert.doesNotMatch(note, /⌘V|Ctrl\+V/, note);
      assert.match(note, /hold the text box in (X|Threads) and tap Paste/, note);
    }
    const desk = await page({ data });
    desk.ACT.x();
    assert.match(desk.sheet.querySelector("p").textContent, /press ⌘V in X/);
  });

  test("after saving it says that saving started and where to look, never 'Saved'", async () => {
    const p = await page({ data });
    p.ACT.save();
    await p.sheet.querySelector("button.pill").onclick();
    await tick();
    assert.equal(p.doc.saved.length, 1);
    assert.match(p.toast.textContent, /Saving started.*downloads/);
  });

  test("a blocked pop-up shows the address as a button and leaves the recap page alone", async () => {
    const p = await page({ data, popups: false, refuse: false });
    p.ACT.x();
    await p.sheet.querySelector("button.pill").onclick();
    assert.equal(p.location.href, FILE, "the recap page stays");
    assert.equal(p.opened.length, 1);
    const a = p.sheet.querySelector("a.pill");
    assert.ok(p.sheet.open && a, "a sheet with a link to press");
    assert.ok(a.href.startsWith("https://x.com/intent/tweet?text="), a.href);
    assert.equal(a.target, "_blank");
    const q = await page({ data, popups: false });
    q.ACT.mine();
    assert.equal(q.sheet.querySelector("a.pill").href, "https://github.com/example/ai-recap");
  });

  test("arrow keys do nothing while a sheet is open; with it shut they turn the card", async () => {
    const p = await page({ data });
    const label = () => p.card.getAttribute("aria-label");
    const first = label();
    p.ACT.save();
    p.fire("keydown", { key: "ArrowRight" });
    assert.equal(label(), first, "the card behind the sheet stayed");
    p.fire("keydown", { key: "Escape" });
    assert.equal(p.sheet.open, false, "Escape shuts it");
    p.fire("keydown", { key: "ArrowRight" });
    assert.notEqual(label(), first);
  });

  test("at the last card the keyboard's place moves to Previous instead of a disabled button", async () => {
    const p = await page({ data });
    p.next.focus();
    for (let i = 0; i < 30 && !p.next.disabled; i++) p.next.onclick();
    assert.equal(p.next.disabled, true);
    assert.equal(p.doc.active, p.prev);
    for (let i = 0; i < 30 && !p.prev.disabled; i++) p.prev.onclick();
    assert.equal(p.doc.active, p.next);
  });

  test("each card is named by its place, title, number and caption, without the labels inside the drawing", async () => {
    const p = await page({ data });
    const names = [];
    for (let i = 0; i < 30; i++) { names.push(p.card.getAttribute("aria-label")); if (p.next.disabled) break; p.next.onclick(); }
    const n = names.length;
    names.forEach((t, i) => assert.ok(t.startsWith(`${i + 1} / ${n}. `), t));
    const total = names.find((t) => t.includes("AI tokens I used in"));
    assert.match(total, /^1 \/ \d+\. AI tokens I used in \d{4}\. [\d.]+[KMBT]?\. .+/);
    const night = names.find((t) => /after midnight/.test(t));
    if (night) assert.doesNotMatch(night, /\b0 1 2 3\b/, "the hour ticks are not read");
    assert.ok(names.every((t) => t.length < 600), "short enough to listen to");
    assert.match(names.at(-1), /TOKEN MART, .*TOTAL/, "the receipt is read row by row");
  });

  test("the sheet's picture choices have short names", async () => {
    const p = await page({ data });
    p.ACT.x();
    assert.deepEqual(p.sheet.querySelector("div.shapes").children.map((b) => b.attrs["aria-label"]), ["This card", `All ${p.card.getAttribute("aria-label").match(/\/ (\d+)/)[1]} in one`]);
    p.ACT.insta();
    assert.deepEqual(p.sheet.querySelector("div.shapes").children.map((b) => b.attrs["aria-label"]), ["Feed", "Story"]);
  });

  test("without dialog.showModal (Safari 15.0 to 15.3) the sheet still opens, shuts with Escape and with ×", async () => {
    const p = await page({ data, oldDialog: true });
    p.ACT.save();
    assert.ok(p.sheet.hasAttribute("open") && p.sheet.cls.has("plain"), "shown as a plain box");
    assert.ok(p.doc.root.cls.has("held"), "the page under it takes no clicks");
    p.fire("keydown", { key: "Escape" });
    assert.equal(p.sheet.hasAttribute("open"), false);
    assert.equal(p.doc.root.cls.has("held"), false);
    p.ACT.x();
    p.sheet.querySelector("button.shut").onclick();
    assert.equal(p.sheet.hasAttribute("open"), false);
  });

  test("printing puts the receipt on the card, and the card comes back after", async () => {
    const p = await page({ data });
    const before = p.card.innerHTML;
    p.fire("beforeprint");
    assert.match(p.card.innerHTML, /TOKEN MART/);
    p.fire("afterprint");
    assert.equal(p.card.innerHTML, before);
  });
});

describe("page.html and page.css", () => {
  const html = fs.readFileSync(asset("page.html"), "utf8"), css = fs.readFileSync(asset("page.css"), "utf8");
  test("with JavaScript off, or a browser too old for the script, the page says so in both languages", () => {
    const off = /<noscript>([\s\S]*?)<\/noscript>/.exec(html)?.[1] ?? "";
    assert.match(off, /자바스크립트/); assert.match(off, /needs JavaScript/);
    const old = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((t) => t.includes("recapRan")) ?? "";
    assert.match(old, /too old/); assert.match(old, /새 브라우저/);
    assert.doesNotMatch(old, /=>|\?\.|\?\?|\b(let|const)\b|`/, "the warning itself runs in any browser");
    assert.match(fs.readFileSync(asset("app.js"), "utf8"), /^window\.recapRan = true;/m);
  });
  test("printing shows the card without buttons; buttons and pills grow with their text", () => {
    const print = /@media print\{([\s\S]*)\}\s*$/.exec(css)?.[1] ?? "";
    assert.match(print, /#bar[^{]*\{display:none!important\}/);
    assert.match(css, /\.pill\{min-height:46px/); assert.match(css, /\.ic\{min-width:46px;min-height:46px/); assert.match(css, /#bar\{[^}]*flex-wrap:wrap/);
    assert.doesNotMatch(css, /(^|[{;])height:(46|52)px/, "no fixed button heights");
  });
});

describe("app.js: fingers", () => {
  const inside = { closest: (q) => (q === "#wrap" ? {} : null) }, outside = { closest: () => null };
  const swipe = (p, dx, dy = 0, { target = inside, fingers = 1 } = {}) => { p.fire("touchstart", { target, touches: Array.from({ length: fingers }, () => ({ clientX: 200, clientY: 300 })) }); p.fire("touchend", { changedTouches: [{ clientX: 200 + dx, clientY: 300 + dy }] }); };
  const place = (p) => +p.card.attrs["aria-label"].split(" / ")[0];
  test("a swipe to the left goes on, to the right goes back; short, steep, two-finger swipes and the ends do nothing", async () => {
    const p = await page({ data: makePerson(3, { lang: "en" }), phone: true }); assert.equal(place(p), 1);
    swipe(p, -120); assert.equal(place(p), 2); swipe(p, -120); assert.equal(place(p), 3); swipe(p, 120); assert.equal(place(p), 2);
    swipe(p, -30); swipe(p, -120, 200); swipe(p, -120, 0, { fingers: 2 }); swipe(p, -120, 0, { target: outside }); assert.equal(place(p), 2);
    swipe(p, 120); assert.equal(place(p), 1); swipe(p, 120); assert.equal(place(p), 1, "the first card stays");
  });
  test("a swipe behind an open sheet does nothing", async () => { const p = await page({ data: makePerson(3, { lang: "en" }), phone: true }); p.ACT.save(); swipe(p, -120); assert.equal(place(p), 1); });
  test("the progress bar is dark on light cards and white on dark ones", () => { const css = fs.readFileSync(asset("page.css"), "utf8"); assert.match(css, /#prog\.dark i\.on\{background:#000b\}/); });
});

// Chrome keeps a card's parts on their own layers while the class "in" holds their movement, and draws them slightly blurred.
describe("app.js: the movement ends", () => {
  test("'in' comes off once the card's animations have finished, also when cards change quickly, and never from a later card", async () => {
    const p = await page({ data: makePerson(3, { lang: "en" }) }), runs = [], flush = () => new Promise((r) => setTimeout(r, 0));
    p.card.getAnimations = () => { const r = {}; r.finished = new Promise((ok, no) => Object.assign(r, { ok, no })); r.finished.catch(() => {}); runs.push(r); return [{ finished: r.finished }]; };
    p.next.onclick(); assert.ok(p.card.cls.has("in"));
    p.next.onclick(); runs[0].ok(); await flush();
    assert.ok(p.card.cls.has("in"), "the first card's end took 'in' off the card that came later");
    p.next.onclick(); runs[1].no(new Error("AbortError")); await flush();
    assert.ok(p.card.cls.has("in"), "a cancelled movement took 'in' off");
    runs[2].ok(); await flush();
    assert.equal(p.card.cls.has("in"), false, "'in' stayed after the movement ended");
  });
});

// Moving cards. Node has no video encoder, so FILM.make is a stand-in here; the clips themselves are checked in tests/film.test.mjs.
describe("app.js: moving cards", () => {
  const data = makePerson(3, { lang: "en" }), mp4 = () => new Blob(["mp4"], { type: "video/mp4" });
  const made = () => { const calls = []; const f = async (cards, o) => { calls.push({ keys: cards.map((c) => c.key), film: !!o.film, music: !!o.music }); o.step?.(0.5); return mp4(); }; f.calls = calls; return f; };
  const btn = (p, text) => p.sheet.all().find((b) => b.tagName === "button" && !b.hidden && b.textContent === text);
  const kinds = (p) => p.sheet.querySelector("div.kinds");
  const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); };
  const n = (p) => +p.card.getAttribute("aria-label").match(/\/ (\d+)/)[1];

  test("Threads, all: numbered .mp4 clips by default, then a second tap opens Threads; Pictures keeps the picture files", async () => {
    const make = made(), p = await page({ data, film: make }); await settle(); p.ACT.threads();
    assert.ok(kinds(p).hidden, "no choice for one card: it is copied as a picture");
    p.sheet.querySelector("div.shapes").children[1].onclick();
    assert.equal(kinds(p).hidden, false); assert.equal(kinds(p).k, "move");
    await btn(p, "Make video").onclick();
    assert.equal(p.doc.saved.length, n(p)); p.doc.saved.forEach((f, i) => assert.match(f, new RegExp(`^ai-recap-2025-threads-all-${String(i + 1).padStart(2, "0")}-[a-z]+\\.mp4$`)));
    assert.ok(make.calls.every((c) => c.keys.length === 1 && !c.film), "one clip per card");
    assert.equal(p.opened.length, 0, "nothing opened before the second tap"); assert.match(p.sheet.querySelector("p").textContent, /pick the \d+ files that start with ai-recap-2025-threads-all/);
    btn(p, "Open Threads").onclick(); assert.equal(p.opened.length, 1);
    const q = await page({ data, film: made() }); await settle(); q.ACT.threads(); q.sheet.querySelector("div.shapes").children[1].onclick(); kinds(q).children[1].onclick();
    await btn(q, "Open Threads").onclick(); assert.ok(q.doc.saved.length && q.doc.saved.every((f) => f.endsWith(".png")), q.doc.saved.join());
  });

  test("Threads, this card: copied as a picture as before; 'Save as a video' saves its clip", async () => {
    const p = await page({ data, film: made(), refuse: false }); await settle(); p.ACT.threads();
    await btn(p, "Save as a video").onclick(); assert.deepEqual(p.doc.saved, ["ai-recap-2025-threads-01-total.mp4"]); assert.match(p.sheet.querySelector("p").textContent, /attach the saved video, ai-recap-2025-threads-01-total\.mp4/);
    p.ACT.threads(); await btn(p, "Open Threads").onclick(); assert.deepEqual(p.copied, ["picture"]);
  });

  test("X, all in one: one joined .mp4, never copied; Pictures keeps the collage that is copied", async () => {
    const make = made(), p = await page({ data, film: make, refuse: false }); await settle(); p.ACT.x(); p.sheet.querySelector("div.shapes").children[1].onclick();
    assert.match(p.sheet.querySelector("p").textContent, /saved as one video/);
    await btn(p, "Make video").onclick();
    assert.deepEqual(p.doc.saved, ["ai-recap-2025-x-all.mp4"]); assert.equal(make.calls.length, 1); assert.ok(make.calls[0].film); assert.equal(make.calls[0].keys.length, n(p)); assert.deepEqual(p.copied, []);
    btn(p, "Open X").onclick(); assert.ok(p.opened[0].startsWith("https://x.com/intent/tweet?text="));
    p.ACT.x(); p.sheet.querySelector("div.shapes").children[1].onclick(); kinds(p).children[1].onclick(); await btn(p, "Open X").onclick(); assert.deepEqual(p.copied, ["picture"]);
  });

  test("Save: pictures by default; Video saves a clip of this card or every card", async () => {
    const p = await page({ data, film: made() }); await settle(); p.ACT.save(); assert.equal(kinds(p).k, "still");
    await btn(p, "This card").onclick(); await tick(); assert.deepEqual(p.doc.saved, ["ai-recap-2025-01-total.png"]);
    p.ACT.save(); kinds(p).children[0].onclick(); await btn(p, `All ${n(p)}`).onclick(); assert.equal(p.doc.saved.length, 1 + n(p)); assert.ok(p.doc.saved.slice(1).every((f) => /^ai-recap-2025-\d\d-[a-z]+\.mp4$/.test(f)));
  });

  test("phone: made on the first tap, shared on the second, one file each time; a cancelled share window is no error", async () => {
    const shared = []; let says = ""; const share = async (d) => { shared.push(d.files.map((f) => [f.name, f.type])); if (says) throw Object.assign(new Error(says), { name: says }); };
    const p = await page({ data, phone: true, film: made(), share }); await settle(); await p.ACT.share();
    assert.deepEqual(p.sheet.all().filter((b) => b.tagName === "button" && b.cls.has("pill")).map((b) => b.textContent), ["This card, moving", `All ${n(p)} in one video`, "This card, as a picture"]);
    await btn(p, "This card, moving").onclick(); assert.equal(shared.length, 0, "the share window waits for a fresh tap");
    says = "AbortError"; await btn(p, "Share").onclick(); assert.ok(p.sheet.open, "still there to try again"); assert.equal(p.doc.saved.length, 0); assert.equal(p.toast.cls.has("on"), false);
    says = ""; await btn(p, "Share").onclick(); assert.equal(p.sheet.open, false);
    await p.ACT.share(); await btn(p, `All ${n(p)} in one video`).onclick(); says = "DataError"; await btn(p, "Share").onclick(); assert.deepEqual(p.doc.saved, ["ai-recap-2025-all.mp4"], "any other failure saves it");
    says = ""; await p.ACT.share(); await btn(p, "This card, as a picture").onclick(); await btn(p, "Share").onclick();
    assert.ok(shared.every((f) => f.length === 1), "one file per share");
    assert.deepEqual(shared.map((f) => f[0]), [["ai-recap-2025-01-total.mp4", "video/mp4"], ["ai-recap-2025-01-total.mp4", "video/mp4"], ["ai-recap-2025-all.mp4", "video/mp4"], ["ai-recap-2025-01-total.png", "image/png"]]);
  });

  test("closing the sheet while clips are made stops them: nothing saved, said or opened later, and a new start works", async () => {
    let signal; const make = (_cards, o) => { signal = o.signal; return new Promise((_ok, no) => o.signal.addEventListener("abort", () => setTimeout(() => no(Object.assign(new Error("cancelled"), { name: "AbortError" }))))); };
    const p = await page({ data, film: make }); await settle(); p.ACT.x(); p.sheet.querySelector("div.shapes").children[1].onclick();
    const run = btn(p, "Make video").onclick(); await settle();
    assert.ok(btn(p, "Video").disabled && btn(p, "Pictures").disabled, "a second start is impossible while it runs"); assert.ok(p.sheet.querySelector("div.shapes").children.every((b) => b.disabled));
    p.sheet.querySelector("button.shut").onclick(); assert.ok(signal.aborted); await run; await tick();
    assert.deepEqual([p.doc.saved, p.opened, p.toast.cls.has("on"), p.sheet.open], [[], [], false, false]);
    const q = await page({ data, film: made() }); await settle(); q.ACT.x(); q.sheet.querySelector("div.shapes").children[1].onclick(); await btn(q, "Make video").onclick(); assert.deepEqual(q.doc.saved, ["ai-recap-2025-x-all.mp4"]);
  });

  test("a clip that fails turns the choice to pictures and says so in one sentence", async () => {
    const p = await page({ data, film: async () => { throw new Error("EncodingError"); } }); await settle(); p.ACT.threads(); p.sheet.querySelector("div.shapes").children[1].onclick();
    await btn(p, "Make video").onclick();
    assert.equal(kinds(p).k, "still"); assert.match(p.toast.textContent, /Couldn't make the video/); assert.deepEqual(p.doc.saved, []); assert.ok(btn(p, "Open Threads") && !btn(p, "Open Threads").disabled);
  });

  test("no encoder, or less motion asked for: no choice and no clip, every flow as before", async () => {
    for (const o of [{}, { film: made(), reduce: true }]) {
      const p = await page({ data, ...o }); await settle(); p.ACT.threads(); assert.ok(kinds(p).hidden); assert.equal(btn(p, "Save as a video"), undefined);
      p.sheet.querySelector("div.shapes").children[1].onclick(); assert.ok(kinds(p).hidden); assert.ok(btn(p, "Open Threads")); p.ACT.save(); assert.equal(kinds(p), null);
      const shared = [], q = await page({ data, phone: true, share: async (d) => shared.push(d.files.length), ...o }); await settle(); await q.ACT.share(); assert.deepEqual(shared, [1], "one tap shares the picture"); assert.equal(q.sheet.open, false);
    }
  });

  test("music: one switch, on by default, only for the joined film; turned off the film is made without it, and the choice holds while the page is open", async () => {
    const make = made(), p = await page({ data, film: make, phone: true, share: async () => {} }); await settle(); p.ACT.x();
    const sw = () => p.sheet.querySelector("button.tune");
    assert.ok(sw().hidden, "not for one card"); p.sheet.querySelector("div.shapes").children[1].onclick(); assert.equal(sw().hidden, false); assert.equal(sw().attrs["aria-pressed"], "true"); assert.equal(sw().kids.at(-1).textContent, "Music");
    kinds(p).children[1].onclick(); assert.ok(sw().hidden, "not for the collage picture"); kinds(p).children[0].onclick(); assert.equal(sw().hidden, false);
    await btn(p, "Make video").onclick(); assert.equal(make.calls[0].music, true, "on by default");
    p.ACT.x(); p.sheet.querySelector("div.shapes").children[1].onclick(); sw().onclick(); assert.equal(sw().attrs["aria-pressed"], "false"); await btn(p, "Make video").onclick(); assert.equal(make.calls[1].music, false);
    p.ACT.threads(); p.sheet.querySelector("div.shapes").children[1].onclick(); assert.ok(sw().hidden, "Threads gets one clip per card, without music");
    await p.ACT.share(); const group = p.sheet.querySelector("div.with"); assert.ok(group, "the switch shares a frame with all in one");
    assert.deepEqual(group.children.map((b) => b.textContent || b.kids.at(-1).textContent), [`All ${n(p)} in one video`, "Music"]); assert.equal(sw().attrs["aria-pressed"], "false", "still off"); assert.equal(sw().attrs["aria-label"], `Music (All ${n(p)} in one video)`);
    sw().onclick(); await btn(p, `All ${n(p)} in one video`).onclick(); assert.equal(make.calls.at(-1).music, true); assert.equal(make.calls.at(-1).film, true);
    p.ACT.save(); assert.equal(sw(), null);
  });

  test("where the music cannot be made the switch never shows and the film is made silent", async () => {
    const make = made(), p = await page({ data, film: make, tunes: false, phone: true, share: async () => {} }); await settle(); p.ACT.x(); p.sheet.querySelector("div.shapes").children[1].onclick();
    assert.ok(p.sheet.querySelector("button.tune").hidden); await btn(p, "Make video").onclick(); assert.equal(make.calls[0].music, false);
    await p.ACT.share(); assert.ok(p.sheet.querySelector("button.tune").hidden); assert.equal(p.sheet.querySelector("div.with"), null, "no frame for a switch that is not there");
  });
});

describe("the words a post starts with", () => {
  const posted = async (o, k = "x") => { const p = await page({ refuse: false, ...o }); p.ACT[k](); await p.sheet.querySelector("button.pill").onclick(); return new URL(p.opened[0]).searchParams; };
  const weight = (t) => [...t].reduce((n, c) => n + (c.codePointAt(0) < 0x1100 ? 1 : 2), 0);
  const person = { ...makePerson(3, { lang: "en" }), y: 2026, tok: 332875489834, streak: 140, act: 311, mod: [["Opus 5.5", 98176880853], ["GPT-5.5", 20554131690]], nm: 52, git: [75, 7250, 5250787, 1022799], usd: 257128, cov: 0.98, calls: 1317842, hr: Array.from({ length: 24 }, (_, i) => (i < 6 ? 4.6 : 72.4 / 18)) };

  test("the year in numbers, in the language of the cards, without a word about the skill", async () => {
    const ko = (await posted({ data: person, lang: "ko" })).get("text"), en = (await posted({ data: person }, "threads")).get("text");
    assert.match(ko, /^나의 2026 AI recap\n\n토큰 3,329억 개\n311일 사용, 140일 연속\n가장 많이 쓴 모델 Opus 5\.5\n28%는 새벽에 사용\n/);
    assert.match(ko, /\nAPI 정가로 약 \$257,000\n\n올해 나의 유형: \S/);
    assert.match(en, /^My 2026 AI recap\n\n333B tokens\n311 days, 140 in a row\nTop model: Opus 5\.5\n28% between midnight and 6 a\.m\.\n/);
    assert.match(en, /\nAbout \$257,000 at API prices\n\nMy type: \S/);
    assert.ok(!/[가-힣]/.test(en)); assert.equal(ko.split("7,250").length, 2, "commits are said once, as a line or in the type"); for (const t of [ko, en]) assert.doesNotMatch(t, /github|ㅋ|undefined|NaN/i);
  });

  test("what has no card has no line", async () => {
    const t = (await posted({ data: { ...person, mod: [], nm: 0, git: null, usd: null, streak: 1, act: 1, hr: Array(24).fill(0), calls: 0 } })).get("text");
    assert.match(t, /^My 2026 AI recap\n\n333B tokens\n1 day\n\nMy type: [^\n]+$/);
  });

  test("it fits a free X post with the page link, whoever the person is", async () => {
    for (let i = 1; i <= 25; i++) for (const lang of ["ko", "en"]) { const q = await posted({ data: { ...makePerson(i, { lang }), ...(i % 5 ? {} : { mod: [["M".repeat(60), 9e9]] }) }, lang, site: "https://someone.github.io/ai-recap-2026/" }); assert.ok(weight(q.get("text")) + 24 <= 280, q.get("text")); assert.match(q.get("text"), /tokens?\n|토큰/); }
  });
});
