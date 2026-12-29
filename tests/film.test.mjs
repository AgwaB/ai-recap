// assets/film.js without a browser: the MP4 it writes is read back box by box, the timing rules are counted in frames, the music's score is
// checked for every deck size, and the encoder checks fall back to pictures, or to a silent film, when this browser cannot make H.264 or AAC.
import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, test } from "node:test";
import { asset } from "./helpers.mjs";

function load(VideoEncoder, ...frame) { return new Function("VideoEncoder", "VideoFrame", fs.readFileSync(asset("film.js"), "utf8") + "\nreturn FILM;")(VideoEncoder, frame.length ? frame[0] : VideoEncoder && class {}); }
const F = load(undefined);
const join = (parts) => { const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };

// Boxes as a tree: type, start, size, body. Boxes that only hold boxes are opened; stsd's entry, avc1 and mp4a have fixed fields first.
const OPEN = { moov: 0, trak: 0, mdia: 0, minf: 0, stbl: 0, dinf: 0, edts: 0, stsd: 8, avc1: 78, mp4a: 28 };
function boxes(b, from = 0, to = b.length) { const v = new DataView(b.buffer, b.byteOffset), out = []; for (let at = from; at < to; ) { const size = v.getUint32(at), type = String.fromCharCode(...b.subarray(at + 4, at + 8)); assert.ok(size >= 8 && at + size <= to, `box ${type} fits`); const x = { type, at, size, body: b.subarray(at + 8, at + size) }; if (type in OPEN) x.kids = boxes(b, at + 8 + OPEN[type], at + size); out.push(x); at += size; } return out; }
const find = (list, path) => { let x = { kids: list }; for (const t of path.split("/")) { x = x.kids?.find((k) => k.type === t); if (!x) return null; } return x; };
const u32 = (b, at) => new DataView(b.buffer, b.byteOffset).getUint32(at), u16 = (b, at) => new DataView(b.buffer, b.byteOffset).getUint16(at);
const list = (b, at, n, w) => Array.from({ length: n }, (_, i) => b.subarray(at + i * w * 4, at + (i + 1) * w * 4)).map((x) => Array.from({ length: w }, (_, k) => u32(x, k * 4)));
// Where each sample of a track lies in the file, read from stsc, stco and stsz the way a player does; and the chunks themselves.
function samplesOf(stbl) { const b = (t) => find(stbl.kids, t).body, sizes = list(b("stsz"), 12, u32(b("stsz"), 8), 1).map((x) => x[0]), runs = list(b("stsc"), 8, u32(b("stsc"), 4), 3), offs = list(b("stco"), 8, u32(b("stco"), 4), 1).map((x) => x[0]), out = [], chunks = [];
  let s = 0; offs.forEach((off, c) => { const n = runs.filter((r) => r[0] <= c + 1).at(-1)[1]; chunks.push({ off, first: s, n }); for (let k = 0; k < n; k++) { out.push({ off, size: sizes[s] }); off += sizes[s++]; } }); assert.equal(s, sizes.length, "every sample is in a chunk"); return { out, chunks }; }

const avcc = new Uint8Array([1, 0x64, 0, 0x28, 0xff, 0xe1, 0, 4, 0x67, 0x64, 0, 0x28, 1, 0, 4, 0x68, 0xee, 0x3c, 0x80]), asc = new Uint8Array([0x11, 0x90]);
const pics = (n) => Array.from({ length: n }, (_, i) => ({ data: new Uint8Array(50 + (i % 7) * 13).fill(i & 255), key: i % 60 === 0 }));
const aacs = (n) => Array.from({ length: n }, (_, i) => ({ data: new Uint8Array(20 + (i % 5) * 3).fill(255 - (i & 127)) }));

describe("film.js: the MP4 file", () => {
  const n = 130, samples = pics(n), file = join(F.mp4({ samples, avcc, color: [1, 13, 1, 0] })), top = boxes(file);

  test("ftyp, then moov, then mdat; without sound one video track, no edit list", () => {
    assert.deepEqual(top.map((x) => x.type), ["ftyp", "moov", "mdat"]);
    assert.equal(String.fromCharCode(...top[0].body.subarray(0, 4)), "isom");
    assert.equal(find(top, "moov").kids.filter((k) => k.type === "trak").length, 1);
    assert.equal(String.fromCharCode(...find(top, "moov/trak/mdia/hdlr").body.subarray(8, 12)), "vide");
    assert.doesNotMatch(Buffer.from(find(top, "moov").body).toString("latin1"), /edts|elst|smhd|soun/);
  });

  test("30 frames a second, the length in every header, the picture size and the colours that were encoded", () => {
    const mvhd = find(top, "moov/mvhd").body, mdhd = find(top, "moov/trak/mdia/mdhd").body, tkhd = find(top, "moov/trak/tkhd").body;
    assert.deepEqual([u32(mvhd, 12), u32(mvhd, 16)], [1000, Math.round((n * 1000) / 30)]);
    const scale = u32(mdhd, 12), stts = find(top, "moov/trak/mdia/minf/stbl/stts").body;
    assert.deepEqual([u32(stts, 4), u32(stts, 8)], [1, n]); assert.equal(scale / u32(stts, 12), 30); assert.equal(u32(mdhd, 16), n * u32(stts, 12));
    assert.deepEqual([u32(tkhd, 76) / 65536, u32(tkhd, 80) / 65536], [1080, 1440]); assert.equal(u32(tkhd, 20), Math.round((n * 1000) / 30));
    const avc1 = find(top, "moov/trak/mdia/minf/stbl/stsd/avc1");
    assert.deepEqual([u16(avc1.body, 24), u16(avc1.body, 26)], [1080, 1440]);
    assert.deepEqual([...find(avc1.kids, "avcC").body], [...avcc]);
    const colr = find(avc1.kids, "colr").body; assert.equal(String.fromCharCode(...colr.subarray(0, 4)), "nclx"); assert.deepEqual([u16(colr, 4), u16(colr, 6), u16(colr, 8), colr[10]], [1, 13, 1, 0]);
  });

  test("the sample tables lead to every frame's bytes in mdat, half a second per chunk, keyframes marked", () => {
    const stbl = find(top, "moov/trak/mdia/minf/stbl"), b = (t) => find(stbl.kids, t).body, { out, chunks } = samplesOf(stbl);
    assert.deepEqual([...Array(u32(b("stss"), 4))].map((_, i) => u32(b("stss"), 8 + i * 4)), [1, 61, 121]);
    assert.deepEqual(chunks.map((c) => c.n), [...Array(8).fill(15), 10]); assert.equal(chunks[0].off, top[2].at + 8, "the first chunk starts where mdat's bytes start");
    out.forEach((s, i) => assert.deepEqual(file.subarray(s.off, s.off + s.size), samples[i].data, `frame ${i}`)); assert.equal(out.at(-1).off + out.at(-1).size, file.length);
  });

  test("refuses a film that does not start on a keyframe, or has no frames", () => {
    assert.throws(() => F.mp4({ samples: [{ data: new Uint8Array(4), key: false }], avcc }));
    assert.throws(() => F.mp4({ samples: [], avcc }));
  });
});

describe("film.js: the MP4 file with sound", () => {
  const n = 1014, a = Math.ceil((n / 30) * 48000 / 1024), video = pics(n), sound = aacs(a), file = join(F.mp4({ samples: video, avcc, sound: { samples: sound, asc, rate: 48000 } })), top = boxes(file), trak = find(top, "moov").kids.filter((k) => k.type === "trak");

  test("two tracks, pictures then AAC sound, still with moov first and no edit list", () => {
    assert.deepEqual(top.map((x) => x.type), ["ftyp", "moov", "mdat"]); assert.equal(trak.length, 2);
    assert.deepEqual(trak.map((t) => String.fromCharCode(...find(t.kids, "mdia/hdlr").body.subarray(8, 12))), ["vide", "soun"]);
    assert.deepEqual(trak.map((t) => u32(find(t.kids, "tkhd").body, 12)), [1, 2]); assert.equal(u32(find(top, "moov/mvhd").body, 96), 3, "next track id");
    assert.doesNotMatch(Buffer.from(find(top, "moov").body).toString("latin1"), /edts|elst/);
    assert.equal(u16(find(trak[1].kids, "tkhd").body, 36), 0x100, "sound at full volume"); assert.ok(find(trak[1].kids, "mdia/minf/smhd"));
  });

  test("mp4a at 48 kHz stereo with an esds that carries the encoder's AudioSpecificConfig, 1024 samples per frame", () => {
    const stbl = find(trak[1].kids, "mdia/minf/stbl"), mp4a = find(stbl.kids, "stsd/mp4a"), mdhd = find(trak[1].kids, "mdia/mdhd").body, stts = find(stbl.kids, "stts").body;
    assert.deepEqual([u16(mp4a.body, 16), u16(mp4a.body, 18), u32(mp4a.body, 24) / 65536], [2, 16, 48000]);
    const esds = [...find(mp4a.kids, "esds").body.subarray(4)]; assert.equal(esds[0], 3); const dc = esds.indexOf(4, 5); assert.deepEqual(esds.slice(dc + 2, dc + 4), [0x40, 0x15], "MPEG-4 audio"); const ds = esds.indexOf(5, dc + 2); assert.deepEqual(esds.slice(ds + 1, ds + 2 + asc.length), [asc.length, ...asc]); assert.deepEqual(esds.slice(-3), [6, 1, 2]);
    assert.equal(u32(mdhd, 12), 48000); assert.equal(u32(mdhd, 16), a * 1024); assert.deepEqual([u32(stts, 4), u32(stts, 8), u32(stts, 12)], [1, a, 1024]);
    assert.ok(!find(stbl.kids, "stss"), "every AAC frame stands alone");
    assert.ok(Math.abs((a * 1024) / 48000 - n / 30) < 0.05, "sound and pictures end within 50 ms of each other");
  });

  test("both tracks' tables lead to their bytes; chunks of about half a second take turns in time order", () => {
    const [v, s] = trak.map((t) => samplesOf(find(t.kids, "mdia/minf/stbl"))), all = [...v.chunks.map((c) => ({ ...c, at: Math.floor((2 * c.first) / 30), t: 0 })), ...s.chunks.map((c) => ({ ...c, at: Math.floor((2 * c.first * 1024) / 48000), t: 1 }))].sort((x, y) => x.off - y.off);
    v.out.forEach((x, i) => assert.deepEqual(file.subarray(x.off, x.off + x.size), video[i].data, `frame ${i}`)); s.out.forEach((x, i) => assert.deepEqual(file.subarray(x.off, x.off + x.size), sound[i].data, `sound ${i}`));
    assert.equal(all[0].off, top[2].at + 8); for (let i = 1; i < all.length; i++) { const p = all[i - 1]; assert.equal(all[i].off, p.off + (p.t ? s : v).out.slice(p.first, p.first + p.n).reduce((x, y) => x + y.size, 0), "no gaps between chunks"); assert.ok(all[i].at >= p.at, "in time order"); }
    for (let i = 1; i < all.length; i++) assert.notEqual(all[i].t, all[i - 1].t, "the tracks take turns");
    assert.ok(v.chunks.every((c) => c.n <= 15) && s.chunks.every((c) => c.n <= 24), "half a second per chunk");
  });
});

describe("film.js: timing", () => {
  const ends = { total: 610, peak: 1360, cost: 900, type: 1400, receipt: 0, versus: 1360, cache: 1500 };
  test("a clip is 4 s at 30 fps; its first 2 frames are the finished card, then the movement from its start, then the finished card to the end", () => {
    for (const [key, end] of Object.entries(ends)) { const [p] = F.plan([{ key, end }]); assert.equal(p.frames, 120); assert.equal(F.FPS, 30);
      assert.equal(F.when(p, 0, end), -1); assert.equal(F.when(p, 1, end), -1); if (end) { assert.equal(F.when(p, 2, end), 0); assert.equal(F.when(p, 3, end), 1000 / 30); } assert.equal(F.when(p, 119, end), -1); }
  });
  test("the joined film runs on the music's bars: one bar (2.6 s, 78 frames) a card, two for the receipt and the duel; only the first card opens finished", () => {
    const cards = Object.entries(ends).map(([key, end]) => ({ key, end })), plan = F.plan(cards, true);
    assert.equal(F.BARF, 78); assert.deepEqual(plan.map((p) => p.lead), [2, 0, 0, 0, 0, 0, 0]); assert.deepEqual(plan.map((p) => p.frames), [78, 78, 78, 78, 156, 156, 78]);
    plan.forEach((p, i) => { const { end } = cards[i]; assert.ok(p.frames >= p.lead + Math.ceil((end / 1000) * 30) + 30, `${cards[i].key} rests a second after moving`); assert.equal(F.when(p, p.frames - 1, end), -1); if (end && i) assert.equal(F.when(p, 0, end), 0); });
    assert.equal(F.when(plan[0], 0, 610), -1); assert.equal(F.when(plan[0], 1, 610), -1);
  });
  test("a card whose movement and a second at rest do not fit a bar takes the next whole number of bars", () => {
    assert.deepEqual(F.plan([{ key: "total", end: 1500 }, { key: "peak", end: 1600 }, { key: "peak", end: 1601 }, { key: "receipt", end: 4200 }, { key: "peak", end: 4300 }], true).map((p) => p.frames / 78), [1, 1, 2, 2, 3]);
  });
});

// Decks as the page makes them: cards, the receipt, sometimes a duel after it.
const deck = (n, duel = false) => [...Array.from({ length: n - 1 }, (_, i) => ({ key: ["total", "peak", "night", "say", "topic", "model"][i % 6], end: 600 })), { key: "receipt", end: 1360 }, ...(duel ? [{ key: "versus", end: 1360 }] : [])];
describe("film.js: the music's score fits every deck", () => {
  test("for the usual 12 cards it is the chosen tune bar for bar: 11 card bars, the checkout on the receipt, the ending, a beep on cards 2 to 11", () => {
    const s = F.song(deck(12)); assert.deepEqual(s.map((b) => b.role), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]); assert.deepEqual(s.map((b) => b.beep), [false, ...Array(10).fill(true), false, false]);
  });
  for (const duel of [false, true]) test(`1 to 20 cards${duel ? " with a duel after the receipt" : ""}: as long as the film, checkout exactly on the receipt, led into, beeps only on new cards, the ending last`, () => {
    for (let n = 1; n <= 20; n++) { const cards = deck(n, duel), plan = F.plan(cards, true), s = F.song(cards), at = []; let b = 0; for (const p of plan) { at.push(b); b += p.frames / 78; }
      assert.equal(s.length, b, `${n}: one bar of music per bar of film`); const r = cards.findIndex((c) => c.key === "receipt");
      assert.equal(s[at[r]].role, 11, `${n}: the checkout rings when the receipt comes`); assert.equal(s.at(-1).role, 12, `${n}: it ends`); assert.equal(s.filter((x) => x.role === 11 || x.role === 12).length, 2);
      assert.deepEqual(s.slice(Math.max(0, at[r] - 3), at[r]).map((x) => x.role), [8, 9, 10].slice(3 - Math.min(3, at[r])), `${n}: the lead-in phrase comes right before it`);
      if (duel) assert.deepEqual(s.slice(-3, -1).map((x) => x.role), [9, 10], `${n}: the duel is led into the ending too`);
      assert.deepEqual(s.flatMap((x, i) => (x.beep ? [i] : [])), at.filter((x, i) => i && i !== r), `${n}: a beep on each new card but the first and the receipt`);
      assert.ok(s.every((x) => x.role >= 0 && x.role <= 12)); }
  });
  test("a card that takes two bars gets no beep on its second", () => {
    const s = F.song([{ key: "total", end: 500 }, { key: "peak", end: 2500 }, { key: "night", end: 500 }, { key: "receipt", end: 0 }]); assert.deepEqual(s.map((b) => b.beep), [false, true, false, true, false, false]); assert.deepEqual(s.map((b) => b.role), [0, 8, 9, 10, 11, 12]);
  });
  test("a deck of only the receipt is the checkout and the ending", () => { assert.deepEqual(F.song([{ key: "receipt", end: 1360 }]).map((b) => [b.role, b.beep]), [[11, false], [12, false]]); });
});

describe("film.js: loudness", () => {
  const sine = (amp, s = 4) => Float32Array.from({ length: 48000 * s }, (_, i) => amp * Math.sin((2 * Math.PI * 997 * i) / 48000));
  test("BS.1770: a 997 Hz tone at -20 dBFS in both channels reads about -20 LUFS + 3 dB for two channels, and 6 dB less level reads 6 LU less", () => {
    const a = F.lufs([sine(0.1), sine(0.1)]), b = F.lufs([sine(0.05), sine(0.05)]); assert.ok(Math.abs(a - (-20 - 3.01 + 3.01 + 0.0)) < 0.7, String(a)); assert.ok(Math.abs(a - b - 6.02) < 0.05, `${a} ${b}`);
  });
  test("silence between notes is gated out", () => { const x = sine(0.1, 2), y = new Float32Array(48000 * 6); y.set(x); const d = F.lufs([y, y]) - F.lufs([x, x]); assert.ok(d < 0 && d > -0.6, String(d)); });
});

describe("film.js: can this browser make clips, and music", () => {
  test("no VideoEncoder: no clips", async () => { assert.equal(await F.can(), null); });
  test("profiles are tried from High to Baseline at 1080x1440, and the answer is kept", async () => {
    const asked = []; class VE { static async isConfigSupported(c) { asked.push(c.codec); assert.deepEqual([c.width, c.height, c.framerate, c.avc.format], [1080, 1440, 30, "avc"]); return { supported: c.codec === "avc1.4d0028" }; } }
    const G = load(VE); assert.equal((await G.can()).codec, "avc1.4d0028"); await G.can(); assert.deepEqual(asked, ["avc1.640028", "avc1.4d0028"]);
  });
  test("an encoder that says no, or throws, means no clips", async () => {
    assert.equal(await load(class { static async isConfigSupported() { return { supported: false }; } }).can(), null);
    assert.equal(await load(class { static isConfigSupported() { throw new TypeError("no"); } }).can(), null);
    assert.equal(await load(class {}, undefined).can(), null, "VideoFrame missing");
  });
  test("no AudioEncoder, AudioDecoder or OfflineAudioContext here: no music, and the film is made silent", async () => { assert.equal(await F.hear(), null); });
});
