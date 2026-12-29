// assets/cards.js: what the cards say is true for every kind of person, and the set is one set.
// 1 one way of writing big numbers; 2 true sentences; 7 the link preview and the duel receipt read in full; 8 a look that stays put and is spread evenly.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { loadCards, makePerson } from "./helpers.mjs";

const unesc = (t) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const texts = (svg) => [...String(svg ?? "").matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map((m) => unesc(m[1]));
const people = (lang, n = 2000) => Array.from({ length: n }, (_, i) => makePerson(5000 + i * 7919, { lang }));
const deck = (c, d, s) => ({ ...Object.fromEntries(Object.entries(c.CARDS).map(([k, f]) => [k, f(d, s)]).filter((x) => x[1])), receipt: c.receipt(d, s), receiptShort: c.receipt(d, s, 1440), versus: c.versus(d, d, s), preview: c.preview(d, s, false) });

describe("1: one way of writing big numbers", () => {
  test("three significant digits, never less than the whole unit, the next unit after rounding", () => {
    const k = loadCards("ko").short, e = loadCards("en").short;
    for (const [n, ko, en] of [[999, "999", "999"], [9999, "9,999", "10K"], [15000, "1.5만", "15K"], [15300, "1.53만", "15.3K"], [999999, "100만", "1.0M"], [8e6, "800만", "8.0M"], [81680000, "8,168만", "81.7M"], [99995000, "1억", "100M"], [116e6, "1.16억", "116M"], [1.53e9, "15.3억", "1.53B"], [11.6e9, "116억", "11.6B"], [329.5e9, "3,295억", "330B"], [999999999999, "1조", "1.0T"], [4.2e12, "4.2조", "4.2T"]]) { assert.equal(k(n), ko, `ko ${n}`); assert.equal(e(n), en, `en ${n}`); }
  });
  for (const lang of ["ko", "en"]) test(`${lang}: 2,000 people: the year's tokens read the same on the total card, receipt, duel and preview; the top model the same on card, bars and receipt`, () => {
    const c = loadCards(lang), s = c.STR[lang];
    for (const d of people(lang)) {
      const all = deck(c, d, s), w = c.short(d.tok), [n, u] = c.big(d.tok), tot = texts(all.total);
      assert.ok(tot.includes(n) || tot.includes(n + u), `total card for ${d.tok}: ${tot.slice(0, 3)}`);
      for (const k of ["receipt", "receiptShort", "versus", "preview"]) assert.ok(texts(all[k]).includes(w), `${k} has ${w} for ${d.tok}`);
      const m = c.short(d.mod[0][1]), model = texts(all.model); assert.ok(model.includes(m) && model.filter((t) => t === m).length >= 2, `model card writes ${m} twice: headline and bar`);
    }
  });
  test("ko: no card shows M, B or K as a unit of tokens; no minus zero and no '0일'", () => {
    const c = loadCards("ko"), s = c.STR.ko;
    for (const d of [...people("ko", 600), { ...makePerson(3, { lang: "ko" }), tok: 3000, out: 30, git: [1, 1, 52, 0] }]) for (const [k, svg] of Object.entries(deck(c, d, s))) for (const t of texts(svg)) {
      if (!t.startsWith("$")) assert.ok(!/\d(\.\d+)?[KMBT](?![A-Za-z0-9])/.test(t), `${k}: ${t}`);
      assert.ok(!/[−-]0(?!\d|\.)/.test(t) && !/(^|\s)0일/.test(t), `${k}: ${t}`);
    }
  });
});

describe("2: true sentences", () => {
  const E = loadCards("en"), SE = E.STR.en, K = loadCards("ko"), SK = K.STR.ko;
  test("English says 1 repo, 1 commit, 1 model, 1 day, 1 time", () => {
    const odd = { ...makePerson(9), git: [1, 1, 40, 2], nm: 1, mod: [["Opus 4.5", 5e8]], tok: 900, out: 9, streak: 3, act: 1, calls: 1, hr: Array.from({ length: 24 }, (_, h) => (h === 2 ? 100 : 0)), hab: { n: 70, say: [["yes", 1], ["ok", 1], ["go", 1]], yes: 1 } };
    odd.hab.say[0][1] = 10;
    for (const d of [odd, ...people("en", 300)]) for (const [k, svg] of Object.entries(deck(E, d, SE))) for (const t of texts(svg)) assert.ok(!/\b1 (repos|commits|models|days|times|hours|minutes|seconds|years)\b/.test(t), `${k}: ${t}`);
    assert.ok(texts(E.CARDS.code(odd, SE)).includes("1 repo · 1 commit"));
    assert.ok(texts(E.CARDS.total(odd, SE)).some((t) => t === "Counting one a second: 15 minutes"), texts(E.CARDS.total(odd, SE)).join("|"));
  });
  test("the model caption never counts fewer models than the card shows", () => {
    for (const d of people("en", 400)) { const n = +texts(E.CARDS.model({ ...d, nm: 0 }, SE)).find((t) => t.startsWith("Out of")).match(/\d+/)[0]; assert.ok(n >= d.mod.length, `${n} < ${d.mod.length}`); }
  });
  test("'top 5' only with at least five active days", () => {
    const d = makePerson(9); for (const [act, top] of [[4, false], [5, true]]) { const t = texts(E.CARDS.peak({ ...d, day: null, act }, SE)).join("|"); assert.equal(/top 5/.test(t), top, t); }
  });
  test("hour and weekday habits only from at least 20 calls on at least 5 days; a usual weekend share is 2 of 7", () => {
    const hr = Array.from({ length: 24 }, (_, h) => (h < 6 ? 16 : 0.2)), d = { ...makePerson(31), hr, we: 0.6 };
    assert.equal(E.typeOf({ ...d, calls: 500, act: 30 }).key, "night");
    for (const x of [{ calls: 19, act: 30 }, { calls: 500, act: 4 }]) { const t = E.typeOf({ ...d, ...x }); assert.ok(!["night", "owl", "morning", "lunch", "weekend"].includes(t.key), t.key); assert.ok(!/a\.m\.|p\.m\.|^(Sun|Mon|Tues|Wednes|Thurs|Fri|Satur)day$/.test(t.adj), t.adj); }
    const flat = { ...makePerson(77, { lean: "weekend" }), we: 0.29, calls: 900, act: 200 }; assert.notEqual(E.typeOf(flat).key, "weekend", "an ordinary week is no weekend warrior");
  });
  test("one model all year has its own words", () => {
    const d = { ...makePerson(5, { lean: "loyal" }), plat: [["Claude", 9e9, "log"]], mod: [["Opus 4.5", 9e9]], nm: 1, git: null, hit: 0.9, out: 0, calls: 0 }; assert.equal(E.typeOf(d).key, "loyal");
    assert.equal(E.typeOf(d).why, "Only ever one model"); assert.equal(K.typeOf(d).why, "1년 내내 한 모델");
  });
  test("monthly winner: '달마다 바뀐' only when it changed; months without use are gaps; the caption explains crown and bar", () => {
    const mon = (names, months) => months.map((m, i) => [m, names[i], 1e8 * (i + 1)]);
    const same = { ...makePerson(9), mon: mon(["A", "A", "A"], [1, 2, 5]) }, moved = { ...makePerson(9), mon: mon(["A", "B", "A"], [1, 2, 3]) };
    assert.ok(!texts(K.CARDS.throne(same, SK)).includes("달마다 바뀐")); assert.ok(texts(K.CARDS.throne(moved, SK)).includes("달마다 바뀐"));
    const shelf = K.PIC.shelves({ x: 84, y: 400, w: 912, h: 1100 }, K.PALS[0][0], same, SK); for (const m of ["3월", "4월"]) assert.ok(texts(shelf).includes(m), `gap ${m} shown`);
    assert.ok(texts(K.CARDS.throne(moved, SK)).some((t) => t.startsWith("왕관은 1위가 바뀐 달")));
  });
  test("a New Year peak draws no days of the year before", () => {
    const d = { ...makePerson(9), day: ["newyear", "01-01", 6e7], peak: ["01-01", 6e7], win: ["12-27", "12-28", "12-29", "12-30", "12-31", "01-01", "01-02", "01-03", "01-04", "01-05", "01-06"].map((k, i) => [k, i < 5 ? 0 : 3000, i === 5 ? 1 : 0]) };
    const labels = texts(E.CARDS.peak(d, SE)).filter((t) => /^\d+$/.test(t)); assert.deepEqual(labels, ["1", "2", "3", "4", "5", "6"]);
  });
  test("the busiest-hour card colours that hour, the after-midnight card midnight to 6", () => {
    const r = E.PALS[0][1], hr = Array.from({ length: 24 }, (_, h) => (h === 14 ? 20 : h < 6 ? 1 : 74 / 17)), b = { x: 84, y: 400, w: 912, h: 1100 };
    const fills = (d) => [...E.PIC.skyline(b, r, d).matchAll(/<rect [^>]*fill="([^"]+)"/g)].map((m) => m[1]);
    const busy = fills({ hr }); assert.deepEqual(busy.map((f, h) => (f === r.hi ? h : -1)).filter((h) => h >= 0), [14]);
    const night = fills({ hr: hr.map((v, h) => (h < 6 ? 10 : 40 / 18)) }); assert.deepEqual(night.map((f, h) => (f === r.hi ? h : -1)).filter((h) => h >= 0), [0, 1, 2, 3, 4, 5]);
  });
});

describe("7: link preview and duel receipt", () => {
  test("the year line is in the ink colour, readable on all 60 rooms and above the disc", () => {
    const c = loadCards("en"), s = c.STR.en, d = makePerson(9);
    for (const pal of c.PALS) for (const r of pal) assert.ok(c.con(r.ink, r.bg) >= 4.5);
    for (const x of people("en", 200)) { const svg = c.preview(x, s, false), [, cx, cy, R] = svg.match(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/).map(Number), line = svg.match(/<text x="60" y="74" font-size="([\d.]+)"[^>]*fill="([^"]+)"/), room = c.lookOf(x).room("total");
      assert.equal(line[2], room.ink); const right = 60 + Math.min(560, s.of(x.y).length * 36 * 0.6); for (let px = 60; px <= right; px += 20) assert.ok(cy - Math.sqrt(R * R - (px - cx) ** 2) > 74, `disc reaches the year line at x ${px}`); }
    assert.ok(d);
  });
  for (const lang of ["ko", "en"]) test(`${lang}: no label on the duel receipt is cut short`, () => {
    const c = loadCards(lang), s = c.STR[lang], p = people(lang, 200);
    p.forEach((a, i) => { const t = texts(c.versus(a, p[(i + 1) % p.length], s)).filter((x) => x.endsWith("...")); assert.deepEqual(t, [], `person ${i}`); });
  });
});

describe("8: a look of one's own that stays put", () => {
  const c = loadCards("en"), NAMES = [["turn", 6], ["total", 3], ["peak", 2], ["night", 3], ["streak", 2], ["full", 2], ["model", 3], ["throne", 2], ["cache", 2], ["code", 2], ["cost", 2], ["say", 2], ["topic", 3]];
  const look = (d) => { const L = c.lookOf(d); return [c.PALS.indexOf(L.pal), ...NAMES.map(([n, k]) => L.pick(n, k)), L.pick("theme", 2)].join(","); };
  test("of 2,000 people at most 2% change when the first day is deleted or one more day is used, at most 5% when the second-busiest hour overtakes", () => {
    let first = 0, more = 0, hour = 0; const n = 2000;
    for (const d of people("en", n)) { const base = look(d), per = d.tok / Math.max(1, d.act);
      const a = structuredClone(d), k = a.map.search(/[1-4]/); a.map = a.map.slice(0, k) + "0" + a.map.slice(k + 1); a.tok -= per; a.act -= 1; if (look(a) !== base) first++;
      const b = structuredClone(d); b.map += "1"; b.tok += per; b.act += 1; if (look(b) !== base) more++;
      const e = structuredClone(d), h = [...e.hr.keys()].sort((x, y) => e.hr[y] - e.hr[x]); [e.hr[h[0]], e.hr[h[1]]] = [e.hr[h[1]], e.hr[h[0]] + 0.01]; if (look(e) !== base) hour++; }
    assert.ok(first <= n * 0.02 && more <= n * 0.02 && hour <= n * 0.05, `first day ${first}, one more day ${more}, second hour ${hour} of ${n}`);
  });
  test("palettes and pictures are spread evenly over 2,000 people", () => {
    const P = people("en"), count = (f, k) => { const n = Array(k).fill(0); for (const d of P) n[f(d)]++; return n; };
    const pal = count((d) => c.PALS.indexOf(c.lookOf(d).pal), 10); assert.ok(Math.min(...pal) >= 120 && Math.max(...pal) <= 300, `palettes ${pal}`);
    for (const [name, k] of NAMES.slice(1)) { const n = count((d) => c.lookOf(d).pick(name, k), k); assert.ok(Math.min(...n) >= (2000 / k) * 0.6, `${name}: ${n}`); }
    const th = count((d) => c.lookOf(d).pick("theme", 2), 2); assert.ok(Math.min(...th) >= 300, `GitHub themes ${th}`);
  });
});

describe("finish", () => {
  test("ko: a counter after a shortened number takes a space (33.7만 번), after a plain number none (870번)", () => {
    const c = loadCards("ko"), s = c.STR.ko, hr = Array.from({ length: 24 }, (_, h) => (h < 6 ? 5 : 70 / 18));
    assert.ok(texts(c.CARDS.night({ ...makePerson(9), hr, calls: 1123000 }, s)).includes("AI를 33.7만 번 불렀습니다"));
    assert.ok(texts(c.CARDS.night({ ...makePerson(9), hr, calls: 2900 }, s)).includes("AI를 870번 불렀습니다"));
  });
  test("one model: first place with its gold medal, whatever picture the person gets", () => {
    for (const lang of ["ko", "en"]) { const c = loadCards(lang), s = c.STR[lang]; for (let i = 0; i < 40; i++) { const d = makePerson(300 + i * 7919, { lang }), svg = c.CARDS.model({ ...d, mod: [d.mod[0]], nm: 1 }, s); assert.ok(svg.includes('fill="#ffc400"'), `person ${i}: gold medal`); assert.ok(texts(svg).includes("1")); } }
  });
});

test("the big disc of the total card reaches both lower corners", () => { const c = loadCards("en"), m = c.CARDS.total({ ...makePerson(1, { lang: "en" }) }, c.STR.en); for (let i = 1; i < 400; i++) { const d = makePerson(i, { lang: "en" }), svg = c.CARDS.total(d, c.STR.en), k = svg.match(/<circle cx="600" cy="(\d+)" r="840"/); if (!k) continue; const half = Math.sqrt(840 ** 2 - (1920 - +k[1]) ** 2); assert.ok(600 - half <= 0 && 600 + half >= 1080, `cy ${k[1]}`); return; } assert.fail("no such card" + m.length); });
