// Moving cards: each card's own movement, made into an H.264 MP4 inside the page. No worker and no network, as the page allows neither.
const FILM = (() => {
  const FPS = 30, WIDE = 1080, TALL = 1440, TS = 30000, STEP = TS / FPS, LEAD = 2, BARF = 78, SR = 48000;
  // A clip is 4 s and opens on its finished card, so a still preview is never an empty card. In the joined film only the first card does that;
  // there each card lasts one bar of the music (2.6 s), the receipt and the duel two, and a card whose movement and a second at rest need more takes whole bars.
  const plan = (cards, film) => cards.map(({ key, end }, i) => { const lead = film && i ? 0 : LEAD; return { lead, frames: film ? BARF * Math.max(/^(receipt|versus|sample)$/.test(key) ? 2 : 1, Math.ceil((lead + Math.ceil((end / 1000) * FPS) + FPS) / BARF)) : 4 * FPS }; });
  const when = (part, k, end) => { const t = ((k - part.lead) * 1000) / FPS; return k < part.lead || t >= end ? -1 : t; }; // -1: the finished card
  // Asked once. Profiles from best to plainest; null leaves every flow as it was.
  let ok; const can = () => (ok = ok ?? (async () => { if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") return null; for (const codec of ["avc1.640028", "avc1.4d0028", "avc1.42e028"]) { const c = { codec, width: WIDE, height: TALL, bitrate: 6e6, framerate: FPS, avc: { format: "avc" } }; try { if ((await VideoEncoder.isConfigSupported(c)).supported) return c; } catch {} } return null; })().catch(() => null));

  // The file: ftyp, moov before mdat (so it plays while loading and Threads takes it), no edit list. Pictures, and the sound if there is any,
  // go into mdat in turns of about half a second each, so a player never has to jump far between them.
  const u32 = (n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255], u16 = (n) => [(n >>> 8) & 255, n & 255], str = (s) => [...s].map((c) => c.charCodeAt(0)), zero = (n) => Array(n).fill(0);
  const box = (type, ...p) => { const b = p.flat(Infinity); return [...u32(b.length + 8), ...str(type), ...b]; }, full = (type, v, f, ...p) => box(type, v, u32(f).slice(1), ...p), desc = (tag, ...p) => { const b = p.flat(Infinity); return [tag, b.length, ...b]; };
  function mp4({ samples, avcc, width = WIDE, height = TALL, color = [1, 1, 1, 0], sound = null }) {
    const T = [{ s: samples, scale: TS, step: STEP }, ...(sound ? [{ s: sound.samples, scale: sound.rate, step: 1024 }] : [])], M = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].flatMap(u32), size = T.reduce((a, k) => a + k.s.reduce((x, y) => x + y.data.length, 0), 0);
    if (!samples.length || !samples[0].key || (sound && !sound.samples.length) || size + 8 > 0xffffffff) throw new Error("no film");
    // Both tracks are cut on the same half-second grid: chunk j holds the samples that start in [j/2, (j+1)/2) s.
    const runs = T.flatMap((k, ti) => { const r = []; k.s.forEach((_, i) => { const j = Math.floor((2 * i * k.step) / k.scale); if (!r.length || r[r.length - 1].j !== j) r.push({ ti, j, i, n: 0 }); r[r.length - 1].n++; }); return r; }).sort((a, b) => a.j - b.j || a.ti - b.ti);
    const ms = (k) => Math.round((k.s.length * k.step * 1000) / k.scale), mine = (ti) => runs.filter((r) => r.ti === ti), stsc = (ti) => { const e = []; mine(ti).forEach((r, j) => { if (!e.length || e[e.length - 1][1] !== r.n) e.push([j + 1, r.n, 1]); }); return full("stsc", 0, 0, u32(e.length), e.flat().map(u32)); };
    const table = (ti, k) => [full("stts", 0, 0, u32(1), u32(k.s.length), u32(k.step)), ...(ti ? [] : [full("stss", 0, 0, ...(() => { const x = k.s.flatMap((s, i) => (s.key ? [i + 1] : [])); return [u32(x.length), x.map(u32)]; })())]), full("stsz", 0, 0, u32(0), u32(k.s.length), k.s.map((s) => u32(s.data.length))), stsc(ti), full("stco", 0, 0, u32(mine(ti).length), mine(ti).map((r) => u32(r.off ?? 0)))];
    const video = (k) => box("trak", full("tkhd", 0, 3, zero(8), u32(1), zero(4), u32(ms(k)), zero(16), M, u32(width * 65536), u32(height * 65536)),
      box("mdia", full("mdhd", 0, 0, zero(8), u32(TS), u32(k.s.length * STEP), u16(0x55c4), zero(2)), full("hdlr", 0, 0, zero(4), str("vide"), zero(12), str("VideoHandler"), 0),
        box("minf", full("vmhd", 0, 1, zero(8)), box("dinf", full("dref", 0, 0, u32(1), full("url ", 0, 1))),
          box("stbl", full("stsd", 0, 0, u32(1), box("avc1", zero(6), u16(1), zero(16), u16(width), u16(height), u32(0x480000), u32(0x480000), zero(4), u16(1), zero(32), u16(24), u16(0xffff), box("avcC", [...avcc]), box("colr", str("nclx"), u16(color[0]), u16(color[1]), u16(color[2]), color[3] ? 128 : 0), box("pasp", u32(1), u32(1)))), table(0, k)))));
    // AAC in mp4a with its esds: the AudioSpecificConfig the encoder gave, 128 kbps.
    const audio = (k) => box("trak", full("tkhd", 0, 3, zero(8), u32(2), zero(4), u32(ms(k)), zero(12), u16(0x100), zero(2), M, zero(8)),
      box("mdia", full("mdhd", 0, 0, zero(8), u32(k.scale), u32(k.s.length * k.step), u16(0x55c4), zero(2)), full("hdlr", 0, 0, zero(4), str("soun"), zero(12), str("SoundHandler"), 0),
        box("minf", full("smhd", 0, 0, zero(4)), box("dinf", full("dref", 0, 0, u32(1), full("url ", 0, 1))),
          box("stbl", full("stsd", 0, 0, u32(1), box("mp4a", zero(6), u16(1), zero(8), u16(2), u16(16), zero(4), u32(k.scale * 65536), full("esds", 0, 0, desc(3, u16(2), 0, desc(4, 0x40, 0x15, 0, 0x18, 0, u32(128000), u32(128000), desc(5, [...sound.asc])), desc(6, 2))))), table(1, k)))));
    const moov = () => box("moov", full("mvhd", 0, 0, zero(8), u32(1000), u32(Math.max(...T.map(ms))), u32(0x10000), u16(0x100), zero(10), M, zero(24), u32(T.length + 1)), video(T[0]), ...(sound ? [audio(T[1])] : []));
    const ftyp = box("ftyp", str("isom"), u32(0x200), str("isomiso2avc1mp41")); let at = ftyp.length + moov().length + 8;
    for (const r of runs) { r.off = at; for (let i = r.i; i < r.i + r.n; i++) at += T[r.ti].s[i].data.length; }
    return [new Uint8Array(ftyp), new Uint8Array(moov()), new Uint8Array([...u32(size + 8), ...str("mdat")]), ...runs.flatMap((r) => T[r.ti].s.slice(r.i, r.i + r.n).map((x) => x.data))];
  }
  // What the encoder says it wrote goes into colr; codes from ISO/IEC 23091-2.
  const code = (cs) => [{ bt709: 1, bt470bg: 5, smpte170m: 6 }[cs?.primaries] ?? 1, { bt709: 1, smpte170m: 6, linear: 8, "iec61966-2-1": 13 }[cs?.transfer] ?? 1, { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6 }[cs?.matrix] ?? 1, cs?.fullRange ? 1 : 0];

  // The store music, for the joined film only. The score follows the deck: bars of the opening phrase, then the phrase that leads into the checkout,
  // which rings exactly when the receipt comes; a duel after it gets the lead-in again, and the last bar always ends it. A scanner beep marks each new card.
  const roles = (k) => Array.from({ length: Math.max(0, k - 3) }, (_, j) => j % 8).concat([8, 9, 10].slice(Math.max(0, 3 - k)));
  const song = (cards) => { const p = plan(cards, true), at = []; let n = 0; for (const x of p) { at.push(n); n += x.frames / BARF; } const f = cards.findIndex((c) => /^(receipt|sample)$/.test(c.key)), r = f < 0 ? cards.length - 1 : f, beeps = new Set(at.filter((b, i) => i && i !== r));
    return [...roles(at[r]), 11, ...roles(n - at[r] - 2), 12].map((role, b) => ({ role, beep: beeps.has(b) })); };
  const iir = (x, [b0, b1, b2], [a1, a2], y = x) => { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = x[i], w = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = w; y[i] = w; } return y; };
  // A BiquadFilterNode's own formulas (Q in dB for low and high pass), so the voices sound as they do through Web Audio.
  const biquad = (x, type, f, q) => { const w = (2 * Math.PI * f) / SR, c = Math.cos(w), al = type === "bandpass" ? Math.sin(w) / (2 * q) : Math.sin(w) / (2 * 10 ** (q / 20)), a0 = 1 + al, b = type === "lowpass" ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : type === "highpass" ? [(1 + c) / 2, -(1 + c), (1 + c) / 2] : [al, 0, -al]; return iir(x, b.map((v) => v / a0), [(-2 * c) / a0, (1 - al) / a0]); };
  // Every voice is computed here, each different note once, and mixed by hand; only the reverb and the compressor, which act on the whole mix, run in
  // an OfflineAudioContext. Building the same music as thousands of audio nodes took seconds.
  function voices(list, N) {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, LEN = N / SR, B = BARF / FPS / 4, nb = new Float32Array(SR * 2).map(() => rnd() * 2 - 1), ir = [0, 1].map(() => new Float32Array(Math.round(SR * 1.8)).map((_, i, d) => (rnd() * 2 - 1) * Math.pow(1 - i / d.length, 3)));
    const L = new Float32Array(N), R = new Float32Array(N), V = new Float32Array(N), hz = (m) => 440 * 2 ** ((m - 69) / 12), memo = new Map();
    const put = (x, t, g, p, rev) => { const at = Math.round(Math.max(0, t) * SR), a = Math.cos(((p + 1) * Math.PI) / 4) * g, b = Math.sin(((p + 1) * Math.PI) / 4) * g, v = g * rev, n = Math.min(x.length, N - at); for (let i = 0; i < n; i++) { L[at + i] += x[i] * a; R[at + i] += x[i] * b; } if (v) for (let i = 0; i < n; i++) V[at + i] += x[i] * v; };
    const tone = (type, m, d, o) => { const k = JSON.stringify([type, m, d, o.a, o.r, o.dec, o.sus, o.lp, o.q, o.to, o.glide]); let x = memo.get(k); if (x) return x;
      const a = o.a ?? 0.005, r = o.r ?? 0.08, end = Math.max(d, a + 0.01), f0 = hz(m), f1 = o.to ? hz(o.to) : f0, gl = o.glide ?? 0.2, sus = o.sus ?? 0, hold = (t) => (o.dec ? sus + (1 - sus) * Math.exp(-(t - a) / o.dec) : 1), top = hold(end); let ph = 0; x = new Float32Array(Math.ceil((end + r * 2) * SR));
      for (let i = 0; i < x.length; i++) { const t = i / SR, q = ph % 1; x[i] = type === "sine" ? Math.sin(2 * Math.PI * q) : 1 - 4 * Math.abs(((q + 0.25) % 1) - 0.5); ph += (o.to && t < gl ? f0 * (f1 / f0) ** (t / gl) : f1) / SR; }
      if (o.lp) biquad(x, "lowpass", o.lp, o.q ?? 0.7); for (let i = 0; i < x.length; i++) { const t = i / SR; x[i] *= t < a ? t / a : t < end ? hold(t) : top * Math.exp(-(t - end) / (r / 3)); } memo.set(k, x); return x; };
    const n = (type, m, t, d, g, o = {}) => { if (t < LEN) put(tone(type, m, d, o), t, g, o.pan ?? 0, o.rev ?? 0); };
    // A looped noise buffer started at a random point, from the nearest sample as Web Audio does.
    const z = (t, d, g, type, f, o = {}) => { if (t >= LEN) return; const hold = o.hold ?? 0, off = Math.round(rnd() * SR), x = new Float32Array(Math.ceil((hold + d * 2) * SR)); for (let i = 0; i < x.length; i++) x[i] = nb[(off + i) % nb.length]; biquad(x, type, f, o.q ?? 0.7); for (let i = 0; i < x.length; i++) if (i / SR > hold) x[i] *= Math.exp(-(i / SR - hold) / (d / 3)); put(x, t, g, o.pan ?? 0, o.rev ?? 0); };
    const kick = (t, g = 0.9, top = 62) => { n("sine", top, t, 0.16, g, { to: 28, glide: 0.09, r: 0.12 }); z(t, 0.01, g * 0.25, "highpass", 2500); }, hat = (t, g = 0.12, d = 0.035, p = 0.2) => z(t, d, g, "highpass", 8000, { pan: p });
    const G = { G: [43, [59, 62, 66, 69]], E: [40, [59, 62, 64, 67]], A: [45, [60, 64, 67, 71]], D: [38, [60, 64, 66, 69]] }, seq = [..."GEADGEADGADGG"], org = (m, t, d, g, p) => { n("sine", m, t, d, g, { a: 0.01, r: 0.06, pan: p, rev: 0.25 }); n("sine", m + 12, t, d, g * 0.45, { a: 0.01, r: 0.06, pan: p }); n("sine", m + 19, t, d, g * 0.2, { a: 0.01, r: 0.06, pan: p }); }, bell = (m, t, g = 0.12) => { n("sine", m, t, 0.1, g, { dec: 0.22, r: 0.5, rev: 0.6, pan: 0.2 }); n("sine", m + 24, t, 0.04, g * 0.25, { dec: 0.06, r: 0.1, pan: 0.2 }); };
    const M = [[[0, 86], [1, 83], [1.5, 86], [2.5, 90], [3, 88]], [[0, 86], [1, 83], [2, 79], [3, 83]], [[0, 84], [1, 88], [1.5, 86], [2.5, 84], [3, 83]], [[0, 81], [1.5, 78], [2, 81], [3, 86]], [[0, 91], [1, 90], [1.5, 88], [2.5, 86], [3, 83]], [[0, 86], [1.5, 88], [2, 86], [3, 83]], [[0, 84], [0.5, 86], [1, 88], [2, 91], [3, 88]], [[0, 86], [1, 84], [2, 81], [3, 78]], [[0, 83], [1, 86], [1.5, 90], [2.5, 91]], [[0, 88], [1, 91], [2, 88], [3, 84]], [[0, 86], [0.5, 88], [1, 90], [2, 93], [3, 90]]];
    list.forEach(({ role: i, beep }, j) => { const t = (j * BARF) / FPS, [b, ch] = G[seq[i]]; if (beep) n("sine", 96, t, 0.07, 0.09, { r: 0.02, pan: -0.3 });
      if (i === 11) { ch.forEach((m, k) => org(m, t + 0.35, 1.7, 0.06, (k - 1.5) * 0.25)); n("triangle", 43, t + 0.35, 1.4, 0.36, { lp: 600, r: 0.2 }); z(t, 0.06, 0.22, "highpass", 4000); [100, 107, 112].forEach((m, k) => n("sine", m, t + 0.06 + k * 0.012, 0.1, 0.1, { dec: 0.35, r: 0.7, rev: 0.8 })); [91, 95, 98, 103].forEach((m, k) => bell(m, t + 0.35 + k * 0.13, 0.11)); return; }
      if (i === 12) { for (const x of [0, 1.5]) { ch.forEach((m, k) => org(m, t + x * B, B * 0.32, 0.045, (k - 1.5) * 0.25)); n("triangle", x ? 38 : 43, t + x * B, B * 0.9, 0.32, { lp: 600, r: 0.08 }); } [[0, 86], [0.5, 88], [1, 90], [1.5, 91]].forEach(([x, m]) => bell(m, t + x * B)); ch.forEach((m, k) => org(m, t + B * 2.5, 0.8, 0.05, (k - 1.5) * 0.25)); n("triangle", 43, t + B * 2.5, 0.8, 0.34, { lp: 600, r: 0.3 }); bell(95, t + B * 2.5, 0.12); return; }
      n("triangle", b, t, B * 1.3, 0.36, { lp: 600, r: 0.08 }); n("triangle", b + 7, t + B * 1.5, B * 0.4, 0.26, { lp: 600, r: 0.06 }); n("triangle", b + 7, t + B * 2, B * 1.3, 0.33, { lp: 600, r: 0.08 }); n("triangle", b, t + B * 3.5, B * 0.4, 0.26, { lp: 600, r: 0.06 });
      for (const x of [0, 1.5, 2.5, 3.5]) ch.forEach((m, k) => org(m, t + x * B, B * 0.32, 0.045, (k - 1.5) * 0.25)); for (let k = 0; k < 16; k++) hat(t + (k * B) / 4, k % 4 === 2 ? 0.075 : 0.035, 0.03, 0.4); for (const x of [0, 0.75, 1.5, 2.5, 3.25]) z(t + x * B, 0.025, 0.22, "bandpass", 2400, { q: 5, pan: -0.35, rev: 0.2 });
      kick(t, 0.4, 55); kick(t + B * 2, 0.36, 55); M[i].forEach(([x, m]) => bell(m, t + x * B)); });
    return { L, R, V, ir };
  }
  async function mix(list, N) { const { L, R, V, ir } = voices(list, N), c = new OfflineAudioContext(2, N, SR), out = c.createGain(), comp = c.createDynamicsCompressor(), rev = c.createConvolver(), rg = c.createGain(), buf = (...ch) => { const b = c.createBuffer(ch.length, ch[0].length, SR); ch.forEach((x, k) => b.copyToChannel(x, k)); return b; }, play = (b, to) => { const x = c.createBufferSource(); x.buffer = b; x.connect(to); x.start(0); };
    comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.16; out.connect(comp); comp.connect(c.destination); rev.buffer = buf(...ir); rg.gain.value = 0.22; rev.connect(rg); rg.connect(out); play(buf(L, R), out); play(buf(V), rev);
    const b = await c.startRendering(); return [b.getChannelData(0), b.getChannelData(1)]; }
  // Integrated loudness after ITU-R BS.1770 (K-weighting, 400 ms blocks every 100 ms, both gates).
  function lufs(chs) { const seg = SR / 10, S = Math.floor(chs[0].length / seg), e = new Float64Array(S), lo = (z) => -0.691 + 10 * Math.log10(z), mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
    for (const x of chs) { const y = iir(iir(x, [1.53512485958697, -2.69169618940638, 1.19839281085285], [-1.69065929318241, 0.73248077421585], new Float64Array(x.length)), [1, -2, 1], [-1.99004745483398, 0.99007225036621]); for (let k = 0; k < S; k++) for (let i = k * seg; i < (k + 1) * seg; i++) e[k] += y[i] * y[i]; }
    let g = []; for (let k = 0; k + 4 <= S; k++) g.push((e[k] + e[k + 1] + e[k + 2] + e[k + 3]) / (4 * seg)); g = g.filter((z) => lo(z) > -70); const rel = lo(mean(g)) - 10; return lo(mean(g.filter((z) => lo(z) > rel))); }
  // About -15 LUFS, with the peaks low enough that AAC's overshoot stays under -1 dBFS; the last half second fades as the last chord dies away.
  const PEAK = 0.8, ACFG = { codec: "mp4a.40.2", sampleRate: SR, numberOfChannels: 2, bitrate: 128000 };
  const level = (l, r) => { let pk = 0; for (const x of [l, r]) for (let i = 0; i < x.length; i++) pk = Math.max(pk, Math.abs(x[i])); const g = Math.min(10 ** ((-15 - lufs([l, r])) / 20), PEAK / pk), fade = SR / 2; for (const x of [l, r]) for (let i = 0; i < x.length; i++) x[i] *= g * Math.min(1, (x.length - i) / fade); };
  // AAC. Without an edit list a player also plays the encoder's priming samples, so the sound is fed that many samples early: the beeps land on the cards.
  async function aac(l, r, prime, signal) { const out = []; let asc = null, err = null; const e = new AudioEncoder({ output: (k, m) => { const d = m && m.decoderConfig && m.decoderConfig.description; if (d && !asc) asc = new Uint8Array(d.buffer ?? d).slice(); const x = new Uint8Array(k.byteLength); k.copyTo(x); out.push({ data: x }); }, error: (x) => { err = err ?? x; } }), stop = () => { if (e.state !== "closed") e.close(); };
    signal?.addEventListener("abort", stop, { once: true });
    try { e.configure(ACFG); const N = l.length; for (let at = prime; at < N; at += SR) { const n = Math.min(SR, N - at), d = new Float32Array(n * 2); d.set(l.subarray(at, at + n)); d.set(r.subarray(at, at + n), n); const a = new AudioData({ format: "f32-planar", sampleRate: SR, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(((at - prime) * 1e6) / SR), data: d }); try { e.encode(a); } finally { a.close(); } }
      await e.flush(); const want = Math.ceil(N / 1024); if (err || signal?.aborted || !asc || out.length < want - 2) throw err ?? new Error("no sound"); return { samples: out.slice(0, want), asc, rate: SR }; } finally { signal?.removeEventListener("abort", stop); stop(); } }
  // Asked once: AAC can be made here, and how many priming samples this encoder puts first, read back from a click it encodes and decodes. null: no music.
  let heard; const hear = () => (heard = heard ?? (async () => { if ([typeof AudioEncoder, typeof AudioDecoder, typeof AudioData, typeof OfflineAudioContext].includes("undefined") || !(await AudioEncoder.isConfigSupported(ACFG)).supported) return null;
    const l = new Float32Array(16384), got = []; l[8192] = 0.9; const { samples, asc } = await aac(l, l, 0), d = new AudioDecoder({ output: (x) => { const f = new Float32Array(x.numberOfFrames); x.copyTo(f, { planeIndex: 0, format: "f32-planar" }); got.push(...f); x.close(); }, error: () => {} });
    d.configure({ ...ACFG, description: asc }); samples.forEach((s, i) => d.decode(new EncodedAudioChunk({ type: "key", timestamp: Math.round((i * 1024 * 1e6) / SR), data: s.data }))); await d.flush(); d.close(); let at = -1, top = 0.3; got.forEach((v, i) => { if (Math.abs(v) > top) { top = Math.abs(v); at = i; } }); return at >= 8192 && at < 16384 ? at - 8192 : null; })().catch(() => null));
  async function sound(cards, N, signal) { const prime = await hear(); if (prime === null || signal?.aborted) return null; const [l, r] = await mix(song(cards), N); if (signal?.aborted) return null; level(l, r); return aac(l, r, prime, signal); }

  // The movement is read from the page's own CSS animations: the card is laid out out of sight with "in", its animations paused at each moment,
  // and the values they give are written into the drawing. It sits in a closed shadow root, so the card on the page, focus and the screen reader never see it.
  const kebab = (p) => p.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()), SKIP = /^(offset|computedOffset|easing|composite)$/;
  function stage() { const host = document.createElement("div"), root = host.attachShadow({ mode: "closed" }), st = document.createElement("style"), card = document.createElement("div"); host.setAttribute("aria-hidden", "true"); host.inert = true; host.style.cssText = "position:fixed;left:-30000px;top:0;width:270px;height:360px;overflow:hidden;pointer-events:none"; st.textContent = [...document.querySelectorAll("style:not(#fonts)")].map((e) => e.textContent).join("\n"); card.id = "card"; root.append(st, card); document.body.append(host); return { host, card }; }
  function load(card, markup) { card.className = ""; card.innerHTML = markup; card.className = "in"; const svg = card.firstElementChild, all = [...svg.getElementsByTagName("*")], anims = card.getAnimations({ subtree: true }), parts = new Map();
    for (const a of anims) { a.pause(); const i = all.indexOf(a.effect.target), p = parts.get(i) ?? new Set(); for (const k of a.effect.getKeyframes()) for (const x of Object.keys(k)) if (!SKIP.test(x)) p.add(kebab(x)); if (p.has("transform")) p.add("transform-box").add("transform-origin"); if (i >= 0) parts.set(i, p); }
    return { svg, all, anims, parts, end: Math.max(0, ...anims.map((a) => a.effect.getComputedTiming().endTime)) }; }
  function at(s, t) { for (const a of s.anims) a.currentTime = t; const c = s.svg.cloneNode(true), list = c.getElementsByTagName("*"); for (const [i, p] of s.parts) { const cs = getComputedStyle(s.all[i]); for (const x of p) list[i].style.setProperty(x, cs.getPropertyValue(x)); } return new XMLSerializer().serializeToString(c); }
  async function paint(ctx, markup, fonts) { const url = URL.createObjectURL(new Blob([markup.replace("<svg ", `<svg width="${WIDE}" height="${TALL}" `).replace(/(<svg[^>]*>)/, `$1<style>${fonts}</style>`)], { type: "image/svg+xml" })); try { const img = new Image(); img.src = url; await img.decode(); ctx.drawImage(img, 0, 0, WIDE, TALL); } finally { URL.revokeObjectURL(url); } }

  // cards: [{ key, markup }] in the feed shape. One clip each, or film: true for all of them joined. Each different frame is drawn once; frames that hold are
  // encoded again from the same canvas. Progress waits on the encoder, never on animation frames, which stop in a hidden tab.
  // music: the joined film gets the store music, made alongside the pictures; if anything in the sound fails, the film comes out silent.
  async function make(cards, { film = false, music = false, signal, step } = {}) {
    const cfg = await can(); if (!cfg) throw new Error("no encoder"); if (signal?.aborted) throw new DOMException("cancelled", "AbortError");
    const fonts = document.getElementById("fonts").textContent, c = document.createElement("canvas"), ctx = c.getContext("2d", { alpha: false }), samples = []; c.width = WIDE; c.height = TALL;
    let err = null, avcc = null, cs = null, last = -1, wake = () => {};
    const enc = new VideoEncoder({ output: (k, m) => { if (m?.decoderConfig?.description && !avcc) { avcc = new Uint8Array(m.decoderConfig.description.buffer ?? m.decoderConfig.description).slice(); cs = m.decoderConfig.colorSpace; } if (k.timestamp <= last) err = err ?? new Error("frames out of order"); last = k.timestamp; const data = new Uint8Array(k.byteLength); k.copyTo(data); samples.push({ data, key: k.type === "key" }); }, error: (e) => { err = err ?? e; wake(); } });
    const stop = () => { wake(); if (enc.state !== "closed") enc.close(); }, check = () => { if (signal?.aborted) throw new DOMException("cancelled", "AbortError"); if (err) throw err; }, s = stage();
    signal?.addEventListener("abort", stop, { once: true });
    try {
      enc.configure(cfg); const list = cards.map((x) => ({ key: x.key, end: load(s.card, x.markup).end })), parts = plan(list, film), total = parts.reduce((a, p) => a + p.frames, 0), tune = film && music ? sound(list, (total * SR) / FPS, signal).catch(() => null) : null; let f = 0;
      for (const [n, x] of cards.entries()) { const p = parts[n], st = load(s.card, x.markup); let shown = null;
        for (let k = 0; k < p.frames; k++) { const t = when(p, k, st.end); if (t !== shown) { await paint(ctx, t < 0 ? x.markup : at(st, t), fonts); shown = t; } check();
          const v = new VideoFrame(c, { timestamp: Math.round((f * 1e6) / FPS), duration: Math.round(1e6 / FPS) }); try { enc.encode(v, { keyFrame: f % 60 === 0 }); } finally { v.close(); } f++; step?.(f / total);
          while (enc.encodeQueueSize > 2 && !err && !signal?.aborted) await new Promise((r) => { wake = r; if ("ondequeue" in enc) enc.addEventListener("dequeue", r, { once: true }); else enc.flush().then(r, r); }); check(); } }
      await enc.flush(); check(); if (!avcc || samples.length !== total) throw new Error("no film");
      const heard = tune && (await tune); check(); return new Blob(mp4({ samples, avcc, color: code(cs), sound: heard }), { type: "video/mp4" });
    } finally { signal?.removeEventListener("abort", stop); stop(); s.host.remove(); }
  }
  return { can, hear, make, mp4, plan, when, song, lufs, FPS, LEAD, BARF };
})();
