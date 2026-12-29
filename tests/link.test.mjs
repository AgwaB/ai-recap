// Share links: the short "#s=" format, the old "#r=" format, and codes from strangers.
// Every person here is made up from a seed; nothing comes from real logs.
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildNames } from "./helpers.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(root, "assets", f), "utf8");
const VIEWER = "https://agwab.github.io/ai-recap/";

// The card code needs a canvas only to measure text. This stand-in gives every letter a width from its font size, which is enough to compare markup.
const canvas = { createElement: () => ({ getContext: () => ({ font: "", measureText(t) { const s = parseFloat(this.font) || 10; return { width: [...String(t)].reduce((a, c) => a + (c.charCodeAt(0) > 255 ? 1 : 0.56) * s, 0) }; } }) }) };
const load = (lang) => new Function("document", "SITE", "LANG", "HOME", read("cards.js") + "\n" + read("link.js") + "\nreturn { CARDS, receipt, typeOf, lookOf, STR, SEQ, DAYS, PALS, b64, slim, KEYS, ok, pack, packNew, packOld, unpack, unpackNew, plain }")(canvas, "", lang, "https://github.com/example/ai-recap");
const K = { ko: load("ko"), en: load("en") };
const L = K.en;

// A small seeded random source, so every run sees the same people.
const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
// Mostly names build.mjs writes today, and a few it does not know, which travel spelled out.
const PLAT_POOL = ["Claude", "Codex", "Cursor", "Gemini", "Kimi", "OpenAI", "Antigravity", "Grok Bot", "Alibaba", "Kiro", "Zephyr Agent", "Grok", "OpenCode", "GitHub Copilot"];
const MODEL_POOL = ["Opus 5.5", "Sonnet 5.5", "GPT-6.1 Sol", "GPT-5.5", "Haiku 5.5", "gemini-4 Neon", "kimi K3", "Nova 2 Ultra", "GPT-7 Codex Max", "Sonnet 6.1", "qwen3.8 Max", "grok-4.7"];
const NAMES = ["", "Sam", "Alex Kim", "민준", "Ana-Lucía", "R. Quinn", "Zoë", "Jordan Rivera", "テスト"];
const HOLIDAY_DATE = { newyear: "01-01", seollal: "01-29", valentine: "02-14", pi: "03-14", fools: "04-01", children: "05-05", chuseok: "10-06", halloween: "10-31", thanks: "11-27", xmas: "12-25", eve: "12-31" };
const md = (y, i) => new Date(Date.UTC(y, 0, 1 + i)).toISOString().slice(5, 10);
const tenths = (counts) => { const all = counts.reduce((a, b) => a + b, 0) || 1; return counts.map((x) => +((x / all) * 100).toFixed(1)); };

// A recap shaped the way build.mjs writes one. kind: sparse, typical, worst, or mixed (any of them).
function person(seed, kind = "mixed") {
  const r = rng(seed), int = (a, b) => a + Math.floor(r() * (b - a + 1)), pick = (a) => a[Math.floor(r() * a.length)], shuffle = (a) => a.map((x) => [r(), x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
  if (kind === "mixed") kind = pick(["sparse", "typical", "typical", "worst"]);
  const worst = kind === "worst", sparse = kind === "sparse", y = worst ? 2028 : pick([2024, 2025, 2026]);
  const leap = y % 4 === 0, len = worst ? 366 : sparse ? int(20, 140) : int(150, leap ? 366 : 365), first = worst ? 0 : int(0, Math.floor(len / 3)), density = worst ? 1 : sparse ? 0.15 + r() * 0.3 : 0.4 + r() * 0.55;
  const day = Array.from({ length: len }, (_, i) => (i === len - 1 || i === first || (i > first && r() < density) ? Math.round(Math.exp(14 + r() * 6)) : 0));
  const active = day.filter((x) => x).sort((a, b) => a - b), level = (v) => (!v ? 0 : 1 + Math.min(3, Math.floor((active.findIndex((x) => x >= v) / active.length) * 4)));
  const map = day.map(level).join(""), peakI = day.indexOf(Math.max(...day));
  let streak = 0, run = 0; for (const v of day) { run = v ? run + 1 : 0; streak = Math.max(streak, run); }
  const holiday = worst || r() < 0.3 ? pick(Object.keys(HOLIDAY_DATE).filter((k) => K.en.DAYS.includes(k))) : null;
  const end = Math.min(peakI + 4, len - 1), win = Array.from({ length: 11 }, (_, k) => { const i = end - 10 + k; return [md(y, i), Math.round((day[i] ?? 0) / 1e4), r() < 0.4 ? 1 : 0]; });
  if (!win.some((w) => w[1] > 0)) win[10][1] = 1;
  const hours = Array.from({ length: 24 }, (_, h) => (r() < (sparse ? 0.4 : 0.95) || h === 14 ? int(1, 900) : 0)), week = Array.from({ length: 7 }, () => int(sparse ? 0 : 50, 800)), calls = hours.reduce((a, b) => a + b, 0);
  const np = worst ? 10 : sparse ? int(1, 2) : int(2, 6), plats = shuffle(PLAT_POOL).slice(0, np).map((n) => [n, Math.round(Math.exp(15 + r() * 9)), n === "Kiro" ? "est" : r() < 0.1 ? "account" : "log"]).sort((a, b) => b[1] - a[1]);
  if (!sparse && r() < 0.3) plats.push(["Other", int(1000, 5e7), "log"]);
  const tok = plats.reduce((a, p) => a + p[1], 0), nmod = worst ? 5 : sparse ? int(1, 2) : int(2, 5), models = shuffle(MODEL_POOL).slice(0, nmod).map((n) => [n, Math.round(tok * r())]).sort((a, b) => b[1] - a[1]);
  const months = [...new Set(Array.from({ length: worst ? 12 : sparse ? int(1, 4) : int(3, 12) }, () => int(1, 12)))].sort((a, b) => a - b), mon = (worst ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : months).map((m) => [m, pick(models)[0], Math.round(Math.exp(16 + r() * 7))]);
  const usd = worst || r() < 0.5 ? int(5, 120000) : null;
  const d = {
    v: 1, lang: r() < 0.5 ? "ko" : "en", y, who: worst ? "Jordan Rivera" : pick(NAMES), tok, out: Math.round(tok * (0.001 + r() * 0.05)), hit: +(0.4 + r() * 0.59).toFixed(3), calls,
    plat: plats, miss: worst ? ["Windsurf", "Zed"] : r() < 0.2 ? ["Cursor"] : [], mod: models, nm: int(1, 18), win, peak: [md(y, peakI), day[peakI]],
    day: holiday ? [holiday, HOLIDAY_DATE[holiday], int(1e5, 9e9)] : null, wd: tenths(week), hr: tenths(hours), we: +((week[0] + week[6]) / week.reduce((a, b) => a + b, 0)).toFixed(3),
    streak, act: active.length, map, full: [md(y, int(0, len - 1)), int(200, 1440)], mon, git: worst || r() < 0.6 ? [int(1, 60), int(1, 4000), int(0, 2e6), int(0, 9e5)] : null, usd, cov: usd ? +(0.61 + r() * 0.39).toFixed(2) : +(r() * 0.6).toFixed(2),
  };
  if (r() < 0.5) Object.assign(d, { hab: { n: 300, say: [["synthetic-phrase-ZQX", 40], ["yes", 20], ["ok", 12]], yes: 30 }, topic: { all: true, t: [["debug", 40], ["ui", 30], ["infra", 20]] } });
  return d;
}
const only = (d) => Object.fromEntries(L.KEYS.map((k) => [k, d[k] ?? null]));
const link = async (d) => VIEWER + (await L.pack(d));

test("synthetic people are valid recaps", () => {
  for (let i = 0; i < 300; i++) assert.ok(L.ok(L.slim(person(i))), `person ${i}`);
});

test("lengths: a full year stays under 500 characters", async (t) => {
  const sizes = {};
  for (const kind of ["sparse", "typical", "worst"]) {
    const n = [];
    for (let i = 0; i < 200; i++) { const u = await link(person(1000 + i, kind)); assert.ok(u.includes("#s="), `${kind} ${i} uses the new format`); n.push(u.length); }
    n.sort((a, b) => a - b);
    sizes[kind] = { min: n[0], median: n[100], max: n.at(-1) };
  }
  const old = await L.packOld(person(1000, "worst"));
  t.diagnostic(`full link lengths ${JSON.stringify(sizes)}; old format for the first worst case: ${VIEWER.length + 3 + old.length}`);
  assert.ok(sizes.worst.max < 500, `worst ${sizes.worst.max}`);
});

for (const lang of ["ko", "en"]) {
  test(`round trip keeps every card the same (${lang}, 250 people)`, () => {
    const C = K[lang], s = C.STR[lang];
    for (let i = 0; i < 250; i++) {
      const d = person(5000 + i), before = C.slim(d), code = C.packNew(d);
      assert.ok(code, `person ${i} fits the new format`);
      const after = C.unpackNew(code);
      assert.deepEqual(after, only(before), `person ${i} data`);
      assert.deepEqual(C.typeOf(after), C.typeOf(before), `person ${i} type`);
      const la = C.lookOf(after), lb = C.lookOf(before);
      assert.deepEqual(la.pal, lb.pal, `person ${i} palette`);
      for (const k of C.SEQ) assert.deepEqual(la.room(k), lb.room(k));
      for (const k of ["colours", "turn", "theme", "total", "peak", "night", "streak", "cache", "full", "model", "throne", "code", "cost", "say"]) assert.equal(la.pick(k, 6), lb.pick(k, 6), `person ${i} layout ${k}`);
      for (const [k, f] of Object.entries(C.CARDS)) assert.equal(f(after, s), f(before, s), `person ${i} card ${k}`);
      assert.equal(C.receipt(after, s), C.receipt(before, s), `person ${i} receipt`);
      assert.equal(C.receipt(after, s, 1440), C.receipt(before, s, 1440));
    }
  });
}

test("pack falls back to the old format when a value does not fit, and that still opens", async () => {
  const d = { ...person(77, "typical"), hit: 0.12345 };
  const frag = await L.pack(d);
  assert.ok(frag.startsWith("#r="));
  assert.deepEqual(await L.unpack(VIEWER + frag), only(L.slim(d)));
});

// Made with pack() as it was before the "#s=" format. It must keep opening.
const OLD_CODE = "7VS7bttAEPwVYerR4faeJFsVKVLYQNwRKgiJsQRTosCHFSPIvwdHxaTi-BPCguDN7OwtFzv7E68ohHhDYbTxxPXQosBT3Q-rx7rr2zOIoX1BkYmxzoeY5UQ7DiiMdUFrrYnDcUChVS6G2FVN06PwzhohLk01oChLbJpq3NegF2O1vsma9hlblti0-_oHaHKtP1Jfj10LykLU_TARD8Oh7mbmj2BLnI59j6LEZuz6tkNC2v1UwcNl7FdOedDNNaRMXx6f1l7J6r2KLMaF_Naez_Vwk-XvsnTP-YQiENfjeUqu7Vo0mFrESZgAAVPLFsCA1vmoKe-IBVNPF8CBPsT8LsSDIWZLkgDG7D4gglmuZQEyMJ1nRT4VNp-NnuvaEpe6ekkNWy5PyYzdEvvqLTGXI_gZfU19Fa0MxSuhBGUpkeKUo1iK2xKHLsUoQ60yauWpp2-hTsFKaJRnEgQljMowqIxeeQaVM6rIbMItgzJ0KqdTQqssjQoUlac8qZQ6zZ-JQvRDN_2RE6LaTWNqiVN1QQH92WOc2P-vf14gvo9NM41GWGsDihU9-WkaeeFf5pDZHCwN78zm7wh7T0guZjaa40cfZvdue04LphRHMdrytoZ420dbYuz3KG77Zte-pknI7K_f";
const OLD_DATA = {"v":1,"y":2025,"who":"Test Person","tok":8123456789,"out":23460000,"hit":0.912,"calls":54321,"plat":[["Claude",5123000000,"log"],["Codex",2900000000,"log"],["Kiro",100000000,"est"],["Other",1000000,"log"]],"miss":["Cursor"],"mod":[["Opus 4.5",4123000000],["GPT-5.1 Codex",2877000000],["Sonnet 4.5",912300000]],"nm":6,"win":[["03-10",1234,0],["03-11",2345,0],["03-12",34570,1],["03-13",4567,1],["03-14",56790,1],["03-15",678,0],["03-16",7890,1],["03-17",8901,1],["03-18",901,0],["03-19",123,0],["03-20",2345,0]],"peak":["03-14",567890123],"day":["pi","03-14",567890123],"wd":[10.2,15.1,16.3,17,14.4,13,14],"hr":[1.2,0.8,0.5,0.2,0.1,0.3,1.1,2.5,4.4,6.1,7.2,6.8,5.5,6.9,7.7,8.1,7.3,6.2,4.9,4.1,3.3,2.6,1.9,0.3],"we":0.271,"streak":41,"act":233,"map":"000000000000000000000241302413024130241302413024130241302413024130241302413024130241302413024130241302413024130241302413024130241302413024130241302413024130241302413024130241302413024130241302413024130241302413024130241302413024130241302413024130241302413024130241302413024130241302413024130241302413","full":["06-02",1310],"mon":[[1,"Sonnet 4.5",112300000],[2,"Opus 4.5",512300000],[3,"Opus 4.5",1912000000],[4,"GPT-5.1 Codex",812300000]],"git":[14,1203,345678,123456],"usd":4321,"cov":0.83};

test("an old #r= code still opens: as a link, a fragment and a bare code", async () => {
  for (const t of [OLD_CODE, `#r=${OLD_CODE}`, `${VIEWER}#r=${OLD_CODE}`, `  ${VIEWER}#r=${OLD_CODE}\n`]) assert.deepEqual(await L.unpack(t), OLD_DATA);
  // and it carries the same people as the new one
  const fresh = L.packNew(OLD_DATA);
  assert.ok(fresh && fresh.length < OLD_CODE.length / 2);
  assert.deepEqual(L.unpackNew(fresh), OLD_DATA);
});

test("a new code opens as a link, a fragment and a bare code; bare codes are told apart", async () => {
  const d = person(42, "typical"), frag = await L.pack(d), code = frag.slice(3);
  assert.ok(frag.startsWith("#s="));
  for (const t of [code, frag, VIEWER + frag, `${code}\n`]) assert.deepEqual(await L.unpack(t), only(L.slim(d)));
  // The first byte of a new code ends in the bits 111, which no deflate stream can start with.
  for (let i = 0; i < 300; i++) {
    const p = person(9000 + i);
    assert.equal(L.b64.dec(L.packNew(p))[0] & 7, 7);
    assert.notEqual(L.b64.dec(await L.packOld(p))[0] & 7, 7);
  }
});

// Made with the published link.js (the first "#s=" release). It must keep opening as well.
const PUB_CODE = "Dxkb-7_P8kAA_AFpv8A64eQyHRUkq2cghUMSgqAe4EWqBAfRIAz8AWkXFJXgJ00WoBNKYkPogIbAUBvcMFnoAM0biNAFA6YgeNjo4dZqE0tCSUk2BujrzWL7tPmde0rxYrjMoiZxJKao8HZUMulPU2X0eqyGCxlMIFCBDLZmXcjEr4ubo5N6jJgtJhoeyY0igDEebsHKI83YOUR5dhWj0A8TEY9vlANDvF8_dymLLNNRk5HiQJocLpg";
const PUB_DATA = { ...OLD_DATA, who: "민준 Zoë", plat: [...OLD_DATA.plat.slice(0, 3), ["Zephyr Agent", 12340000, "account"], OLD_DATA.plat[3]], mod: [["Opus 5.5", 4123000000], ["GPT-6.1 Sol", 2877000000], ["Nova 2 Ultra", 912300000]], map: "0000002413024130241302413024130241302413", mon: [[1, "Sonnet 4.5", 112300000], [2, "Opus 5.5", 512300000], [3, "Opus 5.5", 1912000000], [4, "GPT-6.1 Sol", 812300000]] };

test("a published #s= code still opens", async () => {
  for (const t of [PUB_CODE, `#s=${PUB_CODE}`, `${VIEWER}#s=${PUB_CODE}`]) assert.deepEqual(await L.unpack(t), PUB_DATA);
});

test("a link with something glued after the code, or percent-encoded, still opens; a wrong one still does not", async () => {
  const d = person(42, "typical"), want = only(L.slim(d)), s = VIEWER + (await L.pack(d)), r = `${VIEWER}#r=${OLD_CODE}`, code = s.split("#s=")[1];
  for (const tail of [".", ",", ")", "]", '"', "'", "\u201d", "\u2019", "!", "?", " and more", "&utm_source=chat&utm_medium=x", "?igsh=MWQ1ZGUxMzBkMA==", "%22", "%2C", "%E2%80%9D"]) {
    assert.deepEqual(await L.unpack(s + tail), want, `new + ${tail}`);
    assert.deepEqual(await L.unpack(r + tail), OLD_DATA, `old + ${tail}`);
    assert.deepEqual(await L.unpack(`(${s}${tail}`), want, `in brackets + ${tail}`);
  }
  for (const t of [`${VIEWER}#s%3D${code}`, `${VIEWER}%23s%3D${code}`, `${VIEWER}%23s=${code}.`, `#s%3d${code}`, `${VIEWER}#${encodeURIComponent("s=" + code + ".")}`]) assert.deepEqual(await L.unpack(t), want, t.slice(0, 50));
  assert.deepEqual(await L.unpack(`${VIEWER}#r%3D${OLD_CODE}`), OLD_DATA);
  assert.deepEqual(await L.unpack(`${PUB_CODE}.`), PUB_DATA, "a bare code with a full stop");
  for (const bad of [s.slice(0, -6), s.slice(0, -6) + ".", `${VIEWER}#s=`, `${VIEWER}#s=.`, `${VIEWER}#s=%ZZ${code}`, s.replace(code.slice(20, 24), "!!!!"), "%", "%E0%A4%A", `${VIEWER}#r=${OLD_CODE.slice(0, 200)}.`]) assert.equal(await L.unpack(bad), null, bad.slice(0, 60));
  assert.equal(L.plain("#s%3Dab%2Ecd%E2%80%9D%"), "#s=ab.cd%E2%80%9D%", "only ASCII is decoded; a stray % stays");
});

test("more than 30 platforms: the smallest join Other before packing, the total stays, and the link opens", async () => {
  const d = person(11, "typical"), many = Array.from({ length: 40 }, (_, i) => [i < 3 ? ["Claude", "Codex", "Cursor"][i] : `Agent ${i}`, (40 - i) * 1e6 + 7, i % 7 ? "log" : "account"]);
  many.splice(5, 0, ["Other", 3e6, "log"]);
  d.plat = many;
  const frag = await L.pack(d), back = await L.unpack(frag);
  assert.ok(frag.startsWith("#s="), "still the short format");
  assert.equal(back.plat.length, 30);
  assert.deepEqual(back.plat.slice(0, 29).map((p) => p[0]), many.filter((p) => p[0] !== "Other").slice(0, 29).map((p) => p[0]), "the 29 largest keep their place");
  assert.equal(back.plat[29][0], "Other");
  assert.equal(back.plat[29][1], L.slim({ ...d, plat: [["Other", many.filter((p, i) => i >= 30 || p[0] === "Other").reduce((a, p) => a + p[1], 0), "est"]] }).plat[0][1]);
  assert.equal(back.plat[29][2], "est", "mixed sources are an estimate");
  assert.equal(back.tok, d.tok);
  const thirty = { ...d, plat: many.slice(0, 30) };
  assert.deepEqual((await L.unpack(await L.pack(thirty))).plat.map((p) => p[0]), thirty.plat.map((p) => p[0]), "30 are kept as they are");
});

test("conversation cards and lang never go into a link", async () => {
  const d = { ...person(3, "worst"), lang: "ko", hab: { n: 999, say: [["SECRET-PHRASE-ONE", 50], ["two", 20], ["three", 10]], yes: 5 }, topic: { all: true, t: [["SECRET-TOPIC", 60], ["b", 20], ["c", 10]] } };
  for (const frag of [await L.pack(d), `#r=${await L.packOld(d)}`]) {
    const back = await L.unpack(frag);
    assert.ok(back);
    for (const k of ["hab", "topic", "lang"]) assert.equal(k in back, false, k);
    assert.equal(/SECRET|hab|topic/.test(JSON.stringify(back)), false);
  }
  // inside the old format's deflated JSON there is no trace either
  const raw = await new Response(new Blob([L.b64.dec(await L.packOld(d))]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
  assert.equal(/SECRET|"hab"|"topic"|"lang"/.test(raw), false);
  // and the new format's bytes, read as text, carry no trace
  assert.equal(/SECRET/.test(Buffer.from(L.b64.dec(L.packNew(d))).toString("latin1")), false);
});

test("6,000 random, cut and altered codes never throw, never hang, never return a bad recap", { timeout: 120000 }, async () => {
  const r = rng(12345), int = (a, b) => a + Math.floor(r() * (b - a + 1)), A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const news = Array.from({ length: 40 }, (_, i) => L.packNew(person(20000 + i))), olds = [OLD_CODE, await L.packOld(person(1, "typical")), await L.packOld(person(2, "sparse"))];
  const mutate = (code) => {
    const b = L.b64.dec(code), k = int(0, 6);
    if (k === 0) return L.b64.enc(b.subarray(0, int(0, b.length - 1))); // cut short
    if (k === 1) { b[int(0, b.length - 1)] ^= 1 << int(0, 7); return L.b64.enc(b); } // one bit flipped
    if (k === 2) { for (let j = int(1, 8); j > 0; j--) b[int(0, b.length - 1)] = int(0, 255); return L.b64.enc(b); } // bytes replaced
    if (k === 3) return L.b64.enc(Uint8Array.from([...b, ...Array.from({ length: int(1, 5) }, () => int(0, 255))])); // bytes added at the end
    if (k === 4) return code.slice(0, int(0, code.length)) + Array.from({ length: int(0, 20) }, () => A[int(0, 63)]).join(""); // text cut and padded
    if (k === 5) return L.b64.enc(Uint8Array.from({ length: int(1, 400) }, (_, j) => (j ? int(0, 255) : (int(0, 31) << 3) | 7))); // random body behind a new-format first byte
    return Array.from({ length: int(0, 900) }, () => A[int(0, 63)]).join(""); // random text
  };
  const extra = ["", "#s=", "#r=", "#s=!!!", "https://x/#s=" + "A".repeat(5000), "A".repeat(9000), "#r=" + "_".repeat(3), null, undefined, 42, {}, "ü", "#s=Dw", "#s=D_"];
  let n = 0, opened = 0;
  const check = async (t) => {
    const out = await L.unpack(t);
    if (out !== null) { opened++; assert.ok(L.ok(out), `bad recap from ${String(t).slice(0, 60)}`); assert.deepEqual(Object.keys(out), L.KEYS); }
    const sync = typeof t === "string" ? L.unpackNew(t.split(/#[rs]=/).pop()) : L.unpackNew(t);
    if (sync !== null) assert.ok(L.ok(sync));
    n++;
  };
  for (const t of extra) await check(t);
  for (let i = 0; i < 6000; i++) await check(mutate(i % 5 === 0 ? olds[i % olds.length] : news[i % news.length]));
  assert.ok(n >= 6000);
  // Flipping one bit of a long code often still gives a valid recap; that is fine as long as it passes the checks.
  assert.ok(opened > 0);
});

test("pack and unpack never throw on odd input", async () => {
  for (const d of [{ ...person(5), hr: Array(24).fill(0) }, { ...person(6), map: "" }, { ...person(7), peak: null }, { ...person(8), y: 1999 }]) {
    const frag = await L.pack(d).catch((e) => e);
    assert.equal(typeof frag, "string");
    assert.equal(await L.unpack(frag), null); // the recap itself is not valid, so neither format opens it
  }
});

test("render.mjs --vs reads new and old codes with the same checks, and refuses a broken one", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ai-recap-link-"));
  try {
    const env = { ...process.env, HOME: tmp, USERPROFILE: tmp }, me = person(11, "typical"), friend = person(12, "worst"), data = path.join(tmp, "recap.json");
    fs.writeFileSync(data, JSON.stringify(me));
    const render = (code) => spawnSync(process.execPath, [path.join(root, "scripts/render.mjs"), "--data", data, "--out", path.join(tmp, "recap.html"), "--vs", code], { env, encoding: "utf8" });
    const payload = () => JSON.parse(fs.readFileSync(path.join(tmp, "recap.html"), "utf8").match(/<script id="payload" type="application\/json">(.*?)<\/script>/s)[1]);
    for (const code of [L.packNew(friend), `${VIEWER}#s=${L.packNew(friend)}`]) { const p = render(code); assert.equal(p.status, 0, p.stderr); assert.deepEqual(payload().vs, only(L.slim(friend))); }
    for (const code of [OLD_CODE, `${VIEWER}#r=${OLD_CODE}`]) { const p = render(code); assert.equal(p.status, 0, p.stderr); assert.deepEqual(payload().vs, OLD_DATA); }
    const bad = render(L.packNew(friend).slice(0, 40));
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /duel code/);
    // the page carries link.js between the cards and the app
    const html = fs.readFileSync(path.join(tmp, "recap.html"), "utf8");
    assert.ok(html.includes("const { b64, four, slim, KEYS, ok, pack,"));
    assert.equal(/\/\*(CARDS|LINK|APP|DATA)\*\//.test(html), false);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("the link's name lists hold build.mjs platform names and the model names nice() gives for priced models", () => {
  const src = read("link.js"), list = (name) => JSON.parse(src.match(new RegExp(`const ${name} = (\\[[\\s\\S]*?\\]);`))[1]);
  const build = fs.readFileSync(path.join(root, "scripts/build.mjs"), "utf8");
  const PLATFORM = new Function(`${build.match(/const PLATFORM = \{[^;]*\};/)[0]} return PLATFORM;`)();
  const plats = list("PLATS"), models = list("MODELS");
  assert.deepEqual([...new Set(plats)].sort(), [...new Set([...Object.values(PLATFORM), "Other"])].sort());
  const { nice } = buildNames();
  const priced = new Set(Object.keys(JSON.parse(read("prices.json")).models).map((m) => nice(m)));
  // The first release's 102 names stay as they were, in their places; what came later is a nice() name of a priced model.
  assert.equal(crypto.createHash("sha1").update(JSON.stringify(models.slice(0, 102))).digest("hex"), "1788f440f94de1aff6948c5406972ec51afd24c3");
  for (const m of models.slice(102)) assert.ok(priced.has(m), `${m} is not a nice() name of a priced model`);
  assert.ok(models.length <= 127, "a place must still fit in 7 bits");
  assert.equal(new Set(models).size, models.length);
});
