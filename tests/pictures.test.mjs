// assets/cards.js: what the pictures show is what the data says. Money adds up to the amount in two digits and the caption says so,
// books and rings show their share exactly, the calendar marks exactly the streak, long names stay readable, every accent stands out, and the movement ends in time.
import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, test } from "node:test";
import { execFileSync } from "node:child_process";
import { ROOT, asset, loadCards, makePerson } from "./helpers.mjs";

const unesc = (t) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const box = { x: 84, y: 400, w: 912, h: 1100 };
// The things of money drawn, as [[value, count]] from the largest down.
const drawn = (svg) => { const n = {}; for (const [, v] of svg.matchAll(/data-v="(\d+)"/g)) n[v] = (n[v] ?? 0) + 1; return Object.entries(n).map(([v, k]) => [+v, k]).sort((a, b) => b[0] - a[0]); };
const AMOUNTS = [1, 2, 7, 9, 10, 11, 15, 60, 99, 100, 101, 350, 999, 1000, 1160, 9350, 9999, 15600, 62800, 99999, 251673, 999999, 1e6, 2.5e6, 9.87e6, 1.23e7, 9.9e7, 2.5e8, 4.4e9];

describe("pictures: money", () => {
  // two significant digits, worked out here without cashRound; under $10 whole dollars
  const two = (x) => { if (x < 10) return Math.max(1, Math.round(x)); const p = 10 ** (Math.floor(Math.log10(x)) - 1); return Math.round(x / p) * p; };
  for (const lang of ["en", "ko"]) {
    const c = loadCards(lang), s = c.STR[lang], about = lang === "ko" ? "약 " : "About ";
    test(`${lang}: the money drawn adds up to the amount in two digits, at most two kinds and 18 things, and the caption says "${about.trim()}" exactly when it differs from the headline`, () => {
      const people = Array.from({ length: 120 }, (_, i) => makePerson(500 + i * 104729, { lang })).filter((d) => d.usd);
      const cases = [...AMOUNTS, 1.4, 9.6, 995, 995000, 12345, 62800, 99500].map((usd) => ({ ...people[0], usd })).concat(people);
      let marked = 0, plain = 0;
      for (const d of cases) {
        const card = unesc(c.CARDS.cost(d, s)), got = drawn(card), sum = got.reduce((a, [v, n]) => a + v * n, 0);
        const head = +card.match(/font-family="RDisplay[^"]*"[^>]*>\$([\d,]+)</)[1].replace(/,/g, "");
        assert.equal(sum, two(d.usd), `${d.usd}: drawn ${sum}`);
        const count = got.reduce((a, x) => a + x[1], 0); assert.ok(count >= 1 && count <= 18 && got.length <= 2, `${d.usd}: ${count} things in ${got.length} kinds`);
        const caption = (sum === head ? "" : about) + s.money(got);
        assert.ok(card.includes(">" + caption + "<"), `${d.usd}: headline $${head}, drawn $${sum}, caption should be "${caption}"`);
        sum === head ? plain++ : marked++;
        for (const pic of ["pile", "rain"]) assert.deepEqual(drawn(c.PIC[pic](box, c.PALS[0][0], c.moneyOf(d.usd))), got, `${d.usd} ${pic}`);
      }
      assert.ok(marked > 5 && plain > 5, `${marked} marked, ${plain} plain`);
    });
    test(`${lang}: no cost card under $1`, () => { for (const usd of [0, 0.1, 0.49, 0.99]) assert.equal(c.CARDS.cost({ ...makePerson(2, { lang }), usd }, s), null, `${usd}`); assert.ok(c.CARDS.cost({ ...makePerson(2, { lang }), usd: 1 }, s)); });
  }
  test("the examples: $15,600, $9,350, $251,673, under $10 and above $10 million", () => {
    const c = loadCards("en"), s = c.STR.en, k = loadCards("ko").STR.ko;
    assert.deepEqual(c.moneyOf(15600), [[1e4, 1], [1e3, 6]]);
    assert.deepEqual(c.moneyOf(9350), [[1e3, 9], [100, 4]]);
    assert.deepEqual(c.moneyOf(251673), [[1e5, 2], [1e4, 5]]);
    assert.deepEqual(c.moneyOf(7), [[1, 7]]);
    assert.deepEqual(c.moneyOf(23456789), [[1e7, 2], [1e6, 3]]);
    assert.equal(s.money(c.moneyOf(251673), true), "About 2 × $100,000 bricks + 5 × $10,000 straps");
    assert.equal(k.money(c.moneyOf(251673), true), "약 $100,000 벽돌 2개 + $10,000 묶음 5개");
    assert.equal(k.money(c.moneyOf(9350)), "$1,000 묶음 9개 + $100 지폐 4장");
  });
});

// The four pictures that came back: the same drawing as git HEAD once the movement is taken off.
const strip = (svg) => svg.replace(/ class="a-\w+" style="[^"]*"/g, "").replace(/<\/?g( data-pic="1")?>/g, "");
let HEAD = null; try { HEAD = execFileSync("git", ["show", "HEAD:assets/cards.js"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); } catch {}
const loadHead = (lang) => { const canvas = { getContext: () => ({ font: "", measureText(t) { return { width: String(t).length * parseFloat(this.font) * 0.55 }; } }) }; return new Function("document", "SITE", "LANG", "HOME", HEAD + "\nreturn { PIC, PALS, CARDS, STR, lookOf }")({ createElement: () => canvas }, "", lang, ""); };
describe("pictures: books, calendar, page and windows as published", { skip: HEAD ? false : "no git history here" }, () => {
  test("each equals git HEAD apart from movement, for many people and every palette", () => {
    for (const lang of ["en", "ko"]) {
      const c = loadCards(lang), h = loadHead(lang); let pages = 0;
      for (let i = 0; i < 60; i++) {
        const d = makePerson(7000 + i * 3571, { lang }), r = c.PALS[i % 10][i % 6], b = { x: 84, y: 300 + (i % 3) * 40, w: 912, h: 1000 + (i % 4) * 60 };
        for (const pic of ["books", "wall", "windows"]) { const a = c.PIC[pic](b, r, d, c.STR[lang]), z = h.PIC[pic](b, r, d, h.STR[lang]); assert.notEqual(a, z, `${pic} has movement`); assert.equal(strip(a), z, `${lang} ${pic} person ${i}`); }
        const page = { ...d, out: Math.round(d.tok * (0.16 + (i % 5) * 0.1)) };
        // the box may differ a little with the headline number: the rows of words are the same
        const words = (svg) => [...svg.matchAll(/<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)" height="18" fill="(#1c1712|#cfc8b8)"/g)].map((m) => m.slice(1).join(" ")), [wa, wb] = [words(c.CARDS.total(page, c.STR[lang])), words(h.CARDS.total(page, h.STR[lang]))], n = Math.min(wa.length, wb.length);
        assert.ok(n > 100); assert.deepEqual(wa.slice(0, n).map((x) => x.split(" ").slice(0, 2).join()), wb.slice(0, n).map((x) => x.split(" ").slice(0, 2).join()), `${lang} page person ${i}: the same dense page`); pages++;
      }
      assert.ok(pages > 40);
      for (const k of ["books"]) assert.deepEqual(c.STR[lang].cacheCap[k], h.STR[lang].cacheCap[k]);
      assert.equal(c.STR[lang].lit, h.STR[lang].lit); // the calendar caption now also names the small dots
    }
  });
});

describe("pictures: shares", () => {
  const c = loadCards("en"), r = c.PALS[2][1];
  test("a hundred books: as many coloured as the per cent", () => {
    for (const hit of [0, 0.004, 0.05, 0.333, 0.5, 0.62, 0.937, 0.996, 1]) { const svg = c.PIC.books(box, r, { hit }), on = [...svg.matchAll(/<rect [^>]*height="([\d.]+)" fill="([^"]+)"/g)].filter((m) => +m[1] > 20 && m[2] !== r.lo && m[2] !== r.ink); assert.equal(on.length, Math.round(hit * 100), `${hit}`); }
  });
  // angle swept by a path of arcs, from its points
  const swept = (d, cx, cy) => { const p = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)(?=[AZ]|$)/g)].map((m) => [+m[1], +m[2]]), ang = ([x, y]) => (Math.atan2(x - cx, cy - y) * 180) / Math.PI; let t = 0; for (let i = 1; i < p.length; i++) { let a = ang(p[i]) - ang(p[i - 1]); if (a <= 0) a += 360; t += a; } return [t, ang(p[0])]; };
  test("rings: one band for the share from twelve o'clock, by its real geometry, tiny and full included", () => {
    const [cx, cy] = [box.x + box.w / 2, box.y + box.h / 2];
    for (const hit of [0.004, 0.01, 0.45, 0.5, 0.73, 0.996, 1]) {
      const svg = c.PIC.dial(box, r, { hit }), band = svg.match(/<path d="([^"]+)" fill="none" stroke="([^"]+)"[^>]*data-share/);
      assert.ok(band && band[2] === r.hi, `${hit}: no band`); const [t, from] = swept(band[1], cx, cy);
      assert.ok(Math.abs(from) < 0.2, `${hit}: starts at ${from}°`); assert.ok(Math.abs(t - hit * 360) < 0.3, `${hit}: sweeps ${t}°`);
      assert.ok(/<circle [^>]*fill="none" stroke="[^"]+"/.test(svg), "the whole quiet ring stands behind it");
    }
    for (const m of [6, 600, 1200, 1419, 1440]) { const svg = c.PIC.day(box, r, { full: ["03-11", m] }, c.STR.en), R0 = Math.min(box.w, box.h) / 2, band = svg.match(/<path d="([^"]+)"[^>]*data-share/); const [t] = swept(band[1], cx, cy); assert.ok(Math.abs(t - (m / 1440) * 360) < 0.3, `${m} min: ${t}° (${R0})`); }
  });
});

describe("pictures: the calendar", () => {
  test("the streak days, and only they, are marked, day-exact in leap years and across months; they light up within 0.6 s", () => {
    const c = loadCards("en"), s = c.STR.en, r = c.PALS[1][1];
    const day = (y, m, dd) => (Date.UTC(y, m - 1, dd) - Date.UTC(y, 0, 1)) / 864e5, run = (y, from, n, len) => "0".repeat(from) + "1".repeat(n) + "0".repeat(Math.max(0, len - from - n));
    const cases = [[2024, run(2024, day(2024, 2, 28), 4, 366)], [2025, run(2025, day(2025, 2, 27), 4, 365)], [2024, run(2024, day(2024, 1, 30), 4, 120)], [2024, "1".repeat(366)], [2025, run(2025, day(2025, 11, 29), 33, 365)], [2025, "1010" + "0".repeat(300) + "1".repeat(61)]];
    for (let i = 0; i < 30; i++) { const d = makePerson(900 + i * 7919); cases.push([d.y, d.map]); }
    for (const [y, map] of cases) {
      const svg = c.PIC.wall(box, r, { y, map }, s), dots = [...svg.matchAll(/<circle [^>]*fill="([^"]+)"([^/]*)\/>/g)], [from, n] = c.bestRun(map);
      assert.equal(dots.length, y % 4 ? 365 : 366, `${y}: a dot for every day`);
      const lit = dots.map((m, i) => (m[1] === r.hi ? i : -1)).filter((i) => i >= 0);
      assert.deepEqual(lit, Array.from({ length: n }, (_, k) => from + k), `${y}: marked days`);
      for (const m of dots) { const t = m[2].match(/--t:([\d.]+)s/); assert.equal(!!t, m[1] === r.hi); if (t) assert.ok(+t[1] + 0.25 <= 0.6, `lights up at ${t[1]}`); }
    }
  });
});

describe("pictures: long model names", () => {
  test("never below a readable size, cut short with ... instead, on every card that prints a model name", () => {
    for (const lang of ["en", "ko"]) {
      const c = loadCards(lang), s = c.STR[lang], name = "W".repeat(60), d = makePerson(22, { lang });
      d.mod = [[name, d.mod[0][1]], ...d.mod.slice(1)]; d.mon = d.mon.map((m, i) => [m[0], i % 2 ? name : m[1], m[2]]); while (d.mon.length < 3) d.mon.push([d.mon.length + 1, name, 1e6]);
      const all = { model: c.CARDS.model(d, s), throne: c.CARDS.throne(d, s), receipt: c.receipt(d, s), receiptShort: c.receipt(d, s, 1440) };
      for (const pic of ["beams", "slabs", "podium"]) all[pic] = c.PIC[pic](box, c.PALS[0][1], d.mod.map(([n, v]) => [n, "1B", v / d.mod[0][1]]).concat([["a", "1", 0.5], ["b", "1", 0.4]]));
      for (const pic of ["shelves", "line"]) all[pic] = c.PIC[pic](box, c.PALS[0][1], d, s);
      for (const [k, svg] of Object.entries(all)) { if (!svg) continue; const hits = [...svg.matchAll(/<text [^>]*font-size="([\d.]+)"[^>]*>(W{3,}[^<]*)</g)]; assert.ok(hits.length, `${lang} ${k}: name not printed`); for (const [, z, t] of hits) { assert.ok(+z >= 33.9, `${lang} ${k}: ${z} units`); assert.ok(t.length < 60 && t.endsWith("..."), `${lang} ${k}: not cut short`); } }
    }
  });
});

// OKLab, to tell how far apart two colours look
const oklab = (h) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b); return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]; };
describe("pictures: colours", () => {
  test("all 60 rooms: the accent stands out 3:1 from the background or 3.5:1 from the grey bars beside it (mid), the text 4.5:1, and where the accent is too faint for words they get the ink", () => {
    const c = loadCards("en"); let n = 0;
    c.PALS.forEach((p, i) => p.forEach((r, j) => { n++; const at = `${i + 1}-${j + 1}`, bg = c.con(r.hi, r.bg), bar = c.con(r.hi, c.mid(r));
      assert.ok(bg >= 3 || bar >= 3.5, `${at}: accent ${r.hi} is ${bg.toFixed(2)}:1 on the background and ${bar.toFixed(2)}:1 next to the bars`);
      assert.ok(c.con(r.ink, r.bg) >= 4.5, `${at}: text ${c.con(r.ink, r.bg).toFixed(2)}:1`);
      assert.ok(c.con(c.pop(r), r.bg) >= 3, `${at}: words in the accent colour cannot be read`);
      const [a, b] = [oklab(r.hi), oklab(r.ink)]; assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) >= 0.08, `${at}: accent ${r.hi} too close to text ${r.ink}`); }));
    assert.equal(n, 60);
  });
});

describe("pictures: movement", () => {
  const css = fs.readFileSync(asset("page.css"), "utf8"), DUR = { fade: 0.36, up: 0.36, fill: 0.7, side: 0.36, drop: 0.36, fall: 0.44, rise: 0.5, draw: 0.8, lit: 0.25, mark: 0.36, pulse: 0.42, pulsex: 0.42, pulsey: 0.42 };
  test("every card ends its movement within 1.45 s, with one accent at most, and page.css knows every kind", () => {
    for (const lang of ["en", "ko"]) {
      const c = loadCards(lang), s = c.STR[lang];
      for (let i = 0; i < 80; i++) {
        const d = makePerson(3000 + i * 6007, { lang, holiday: i % 9 === 0 ? c.DAYS[i % 11] : null });
        const all = { ...Object.fromEntries(Object.entries(c.CARDS).map(([k, f]) => [k, f(d, s)]).filter((x) => x[1])), receipt: c.receipt(d, s), versus: c.versus(d, d, s) };
        for (const [k, svg] of Object.entries(all)) {
          let accents = 0, moves = 0;
          for (const [, kind, t] of svg.matchAll(/class="a-(\w+)" style="--t:([\d.]+)s[";]/g)) {
            assert.ok(kind in DUR, `${k}: unknown movement ${kind}`); assert.ok(+t + DUR[kind] <= 1.45, `${k}: ${kind} ends at ${+t + DUR[kind]} s`);
            moves++; if (+t >= 0.95) { accents++; assert.equal(+t, 1, `${k}: the accent comes at 1.0 s`); }
          }
          assert.ok(accents <= 1, `${k}: ${accents} accents`); assert.ok(moves > 0, `${k}: nothing moves`);
        }
      }
    }
    for (const kind of Object.keys(DUR)) assert.ok(css.includes(`.a-${kind}`) || kind.startsWith("pulse"), `page.css has no .a-${kind}`);
    assert.ok(/@media\(prefers-reduced-motion:no-preference\)\{#card\.in/.test(css), "movement only without reduced motion, only on the shown card");
  });
});
