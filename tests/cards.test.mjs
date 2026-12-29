// assets/cards.js: every card for many synthetic people, in both languages, with and without a public address.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { HOLIDAYS, LEANS, loadCards, makePerson } from "./helpers.mjs";

const PEOPLE = 200; // per language
const SITE = "https://example.test/ai-recap/";

// A small checker for the markup: tags nest properly, attributes are quoted, text has no stray < or &.
function wellFormed(text) {
  assert.ok(text.startsWith("<svg ") && text.endsWith("</svg>"), "not one svg");
  const stack = [], tag = /<(\/?)([A-Za-z][\w:-]*)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>/y;
  let i = 0;
  while (i < text.length) {
    if (text[i] === "<") {
      tag.lastIndex = i;
      const m = tag.exec(text);
      assert.ok(m, `bad tag at ${i}: ${text.slice(i, i + 60)}`);
      if (m[1]) assert.equal(stack.pop(), m[2], `closing ${m[2]} does not match`);
      else if (!m[4]) stack.push(m[2]);
      i = tag.lastIndex;
    } else {
      const j = text.indexOf("<", i), chunk = text.slice(i, j < 0 ? text.length : j);
      assert.ok(!/&(?!(?:amp|lt|gt|quot|#\d+);)/.test(chunk), `loose & in text: ${chunk.slice(0, 40)}`);
      assert.ok(!chunk.includes(">"), `loose > in text: ${chunk.slice(0, 40)}`);
      i = j < 0 ? text.length : j;
    }
  }
  assert.deepEqual(stack, [], "unclosed tags");
}
const BAD = /NaN|undefined|Infinity|\bnull\b|\[object/;

// Everything a person can be shown: the cards, the receipt in both sizes, the link previews and a duel.
function drawAll(c, d, other) {
  const s = c.STR[d.lang], out = {};
  for (const [k, f] of Object.entries(c.CARDS)) { const x = f(d, s); if (x) out[k] = x; }
  out.receipt = c.receipt(d, s); out.receiptShort = c.receipt(d, s, 1440);
  out.preview = c.preview(d, s, false); out.previewX = c.preview(d, s, true);
  out.versus = c.versus(d, other, s);
  return out;
}

for (const lang of ["en", "ko"]) {
  describe(`cards in ${lang}`, () => {
    const plain = loadCards(lang), withSite = loadCards(lang, SITE, "https://example.test/project");
    // 14 people who lean hard into one habit, 11 on a holiday, and the rest at random
    const people = Array.from({ length: PEOPLE }, (_, i) => makePerson(1000 + i * 7919, { lang, lean: i < LEANS.length ? LEANS[i] : i < LEANS.length + 11 ? null : (i % 5 === 0 ? LEANS[i % LEANS.length] : null), holiday: i >= LEANS.length && i < LEANS.length + 11 ? Object.keys(HOLIDAYS)[i - LEANS.length] : i % 7 === 0 ? Object.keys(HOLIDAYS)[i % 11] : null }));

    test(`${PEOPLE} people: every card is well-formed markup without NaN, undefined, Infinity or null`, () => {
      let cards = 0;
      people.forEach((d, i) => {
        const c = i % 3 === 0 ? withSite : plain;
        for (const [k, svg] of Object.entries(drawAll(c, d, people[(i + 1) % PEOPLE]))) {
          cards++;
          try { wellFormed(svg); assert.ok(!BAD.test(svg), `has ${svg.match(BAD)?.[0]}`); } catch (e) { e.message = `person ${i} (seed ${1000 + i * 7919}), card ${k}: ${e.message}`; throw e; }
        }
      });
      assert.ok(cards > PEOPLE * 10, `only ${cards} cards were drawn`);
    });

    test("every type of person appears", () => {
      const keys = new Set(people.map((d) => plain.typeOf(d).key));
      assert.deepEqual([...keys].sort(), Object.keys(plain.NOUN).sort());
      for (const d of people) { const t = plain.typeOf(d); assert.ok(t.noun && t.adj && t.why && !BAD.test(`${t.noun}${t.adj}${t.why}`), JSON.stringify(t)); }
    });

    test("every holiday can be drawn, with its name on the peak card and the receipt stamp", () => {
      for (const name of plain.DAYS) {
        const d = makePerson(77, { lang, holiday: name }), s = plain.STR[lang], label = s.dayName[name];
        assert.ok(label, `no name for ${name}`);
        const all = drawAll(plain, d, d);
        assert.ok(all.peak.includes(label.replace(/&/g, "&amp;")), `${name}: peak card does not name the holiday`);
        assert.ok(all.receipt.includes("#c22a1c"), `${name}: no stamp on the receipt`);
        for (const [k, svg] of Object.entries(all)) { wellFormed(svg); assert.ok(!BAD.test(svg), `${name} ${k}`); }
      }
    });

    test("the same data always gives the same drawing, even from a freshly loaded copy", () => {
      const again = loadCards(lang);
      for (const d of people.slice(0, 40)) {
        const copy = structuredClone(d), a = drawAll(plain, d, d), b = drawAll(plain, d, d), z = drawAll(again, copy, copy);
        assert.deepEqual(b, a);
        assert.deepEqual(z, a);
        assert.deepEqual(d, copy, "drawing changed the data");
      }
    });

    test("different people do not all look alike", () => {
      const looks = new Set(people.map((d) => drawAll(plain, d, d).type));
      assert.ok(looks.size > PEOPLE * 0.9);
    });
  });
}

describe("cards: the numbers on the cards", () => {
  test("short() writes big numbers in English and Korean", () => {
    assert.equal(loadCards("en").short(1234567890), "1.23B");
    assert.equal(loadCards("en").short(999), "999");
    assert.equal(loadCards("ko").short(1234567890), "12.3억");
  });
});

describe("cards: a very small year", () => {
  // build.mjs writes the days around the peak in units of 10,000 tokens. It gives every active day at least 1, but the drawings must not divide by 0 either.
  test("a busiest day under 5,000 tokens still draws clean cards", () => {
    for (const lang of ["en", "ko"]) {
      const c = loadCards(lang), d = makePerson(5, { lang });
      d.win = d.win.map(([k, , hot]) => [k, 0, hot]);
      Object.assign(d, { peak: [d.peak[0], 300], tok: 3000, calls: 2, out: 30 });
      for (const [k, svg] of Object.entries(drawAll(c, d, d))) assert.ok(!BAD.test(svg), `${lang} ${k}: has ${svg.match(BAD)?.[0]}`);
    }
  });
});
