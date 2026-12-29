// The whole recap fits in a link. What came from conversations (hab, topic) and lang never go in.
// New links: "#s=" + base64url of a small bit-packed binary. Old links: "#r=" + base64url of deflated JSON, still read.
// A plain script without imports: the page, render.mjs --vs and the tests all run this same file.
const { b64, four, slim, KEYS, ok, pack, packNew, packOld, unpack, unpackNew, plain } = (() => {
  const b64 = {
    enc: (a) => { let t = ""; for (let i = 0; i < a.length; i += 8192) t += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(t).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); },
    dec: (t) => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)),
  };
  const pipe = async (a, S) => new Uint8Array(await new Response(new Blob([a]).stream().pipeThrough(S)).arrayBuffer());

  // Four digits are plenty for the drawings. Printed counts (tok, calls, git, streak, peak, holiday, full) stay exact.
  const four = (n) => +Number(n).toPrecision(4);
  // A link holds 30 platforms. With more, the smallest ones and "Other" become one "Other", so the total stays the same.
  const fold = (p) => {
    if (!Array.isArray(p) || p.length <= 30) return p;
    const keep = new Set(p.filter((x) => x[0] !== "Other").sort((a, b) => b[1] - a[1]).slice(0, 29)), rest = p.filter((x) => !keep.has(x));
    return [...p.filter((x) => keep.has(x)), ["Other", rest.reduce((a, x) => a + x[1], 0), rest.every((x) => x[2] === rest[0][2]) ? rest[0][2] : "est"]];
  };
  const slim = ({ hab, topic, lang, ...d }) => ({ ...d, out: four(d.out), plat: fold(d.plat).map(([n, v, b]) => [n, four(v), b]), mod: d.mod.map(([n, v]) => [n, four(v)]), win: d.win.map(([k, v, h]) => [k, four(v), h]), mon: d.mon.map(([m, n, v]) => [m, n, four(v)]) });

  // Codes come from strangers: every field is checked, and nothing unknown is kept.
  const HOLIDAYS = ["newyear", "seollal", "valentine", "pi", "fools", "children", "chuseok", "halloween", "thanks", "xmas", "eve"];
  const days = () => (typeof DAYS !== "undefined" ? DAYS : HOLIDAYS); // cards.js has the list when it is loaded
  const isN = (...a) => a.every((x) => typeof x === "number" && Number.isFinite(x) && x >= 0 && x < 1e18), isS = (x, n = 60) => typeof x === "string" && x.length <= n && !/[\u0000-\u001f\u007f]|\p{Cs}/u.test(x), isDay = (x) => /^\d\d-\d\d$/.test(x), list = (a, n, f) => Array.isArray(a) && a.length <= n && a.every((x) => Array.isArray(x) && f(x));
  // Names hold no control characters or lone surrogates (pictures could not be saved). A year known only from day summaries has no calls and no hours.
  const ok = (d) => !!d && d.v === 1 && Number.isInteger(d.y) && d.y > 2000 && d.y < 2200 && isS(d.who, 40) && isN(d.tok, d.out, d.hit, d.calls, d.nm, d.we, d.streak, d.act, d.cov) && d.hit <= 1 && d.we <= 1 && Array.isArray(d.hr) && d.hr.length === 24 && isN(...d.hr) && (d.hr.some((x) => x > 0) || d.calls === 0) && list(d.mod, 5, ([n, v]) => isS(n) && isN(v)) && list(d.plat, 30, ([n, v, b]) => isS(n) && isN(v) && isS(b)) && Array.isArray(d.miss) && d.miss.length <= 20 && d.miss.every((x) => isS(x)) && list(d.win, 11, ([k, v, h]) => isDay(k) && isN(v, h)) && d.win.some((x) => x[1] > 0) && Array.isArray(d.peak) && isDay(d.peak[0]) && isN(d.peak[1]) && (!d.day || (Array.isArray(d.day) && days().includes(d.day[0]) && isDay(d.day[1]) && isN(d.day[2]))) && (!d.wd || (Array.isArray(d.wd) && d.wd.length === 7 && isN(...d.wd))) && typeof d.map === "string" && /^[0-4]{1,366}$/.test(d.map) && (!d.full || (isDay(d.full[0]) && isN(d.full[1]))) && list(d.mon, 12, ([m, n, v]) => Number.isInteger(m) && m > 0 && m < 13 && isS(n) && isN(v)) && (!d.git || (Array.isArray(d.git) && d.git.length === 4 && isN(...d.git))) && (!d.usd || isN(d.usd));
  const KEYS = ["v", "y", "who", "tok", "out", "hit", "calls", "plat", "miss", "mod", "nm", "win", "peak", "day", "wd", "hr", "we", "streak", "act", "map", "full", "mon", "git", "usd", "cov"];
  const keep = (d) => (ok(d) ? Object.fromEntries(KEYS.map((k) => [k, d[k]])) : null);

  // ---- The old format: deflated JSON after "#r=". Kept so every link already shared still opens.
  const packOld = async (d) => b64.enc(await pipe(new TextEncoder().encode(JSON.stringify(slim(d))), new CompressionStream("deflate-raw")));
  const unpackOld = async (bytes) => {
    const rd = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(), parts = [];
    let size = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; if ((size += value.length) > 3e4) { rd.cancel().catch(() => {}); return null; } parts.push(value); }
    return keep(JSON.parse(await new Blob(parts).text()));
  };

  // ---- The new format. A code stores the place of a name in these lists. From the first release on they are append-only:
  // never reorder or remove entries, add new ones at the end. Anything not in a list is spelled out, so an unknown platform or model still travels.
  // Platform names exactly as build.mjs PLATFORM writes them, plus "Other"; most likely first.
  const PLATS = ["Claude", "Codex", "Cursor", "Gemini", "Antigravity", "GitHub Copilot", "OpenAI", "Kiro", "Other", "Grok", "OpenCode", "Kimi", "Qwen", "Alibaba", "Z.ai", "Amp", "Droid", "Cline", "Roo Code", "Kilo", "OpenRouter", "Grok Bot", "Codebuff", "Goose", "Hermes", "OpenClaw", "ZCode", "DeepSeek", "Mistral", "MiniMax", "Bedrock", "Nous"];
  // Current models as build.mjs nice() names them, from assets/prices.json; most likely first. Later entries are the makers' own spellings that nice() gives now;
  // the older spellings stay so old links open. At most 127 entries: a place must fit in 7 bits, as in the first links.
  const MODELS = ["Opus 5.5", "Opus 5.6", "Sonnet 5.5", "Sonnet 5.6", "Haiku 5.5", "Fable 5.2", "Fable 5.1", "Fable 5", "Mythos 5.2", "Mythos 5.1", "Mythos 5", "Opus 5", "Sonnet 5", "Opus 4.8", "Opus 4.7", "Opus 4.6", "Opus 4.5", "Sonnet 4.6", "Sonnet 4.5", "Haiku 4.5", "Opus 4.1", "Opus 4", "Sonnet 4",
    "GPT-6.1 Sol", "GPT-6 Astra", "GPT-6.2 Sol", "GPT-6.3 Astra", "GPT-6.2 Astra", "GPT-6.1 Terra", "GPT-6 Luna", "GPT-6 Sol", "GPT-5.6 Sol", "GPT-5.6 Terra", "GPT-5.6 Luna", "GPT-5.6", "GPT-5.5", "GPT-5.5 Pro", "GPT-5.4", "GPT-5.4 Mini", "GPT-5.4 Nano", "GPT-5.4 Pro", "GPT-5.3 Codex", "GPT-5.2", "GPT-5.2 Pro", "GPT-5.1", "GPT-4.1", "GPT-4.1 Mini", "GPT-4o", "GPT-4o Mini",
    "gemini-4 Neon", "gemini-4 Carbon", "gemini-4 Hydrogen", "gemini-4 Argon", "gemini-3.8 Flash", "gemini-3.7 Flash", "gemini-3.6 Flash", "gemini-3.5 Flash", "gemini-3.5 Flash Lite", "gemini-3.1 Pro Preview", "gemini-3.1 Flash Lite", "gemini-3 Flash Preview", "gemini-2.5 Pro", "gemini-2.5 Flash", "gemini-2.5 Flash Lite", "gemini Pro Latest", "gemini Flash Latest",
    "grok-4.7", "grok-4.6", "grok-4.5", "grok-4.3", "kimi K3.1 Pro", "kimi K3", "kimi K2.7 Code", "kimi K2.6",
    "qwen3.8 Max", "qwen3.8 Flash", "qwen3.7 Max", "qwen3.7 Plus", "qwen3.7 Flash", "qwen4 Max", "qwen3.6 Plus", "qwen3.6 Flash", "qwen3.5 Plus", "qwen3.5 Flash", "qwen3 Coder Flash", "qwen Max", "qwen Plus", "qwen Flash",
    "glm-5.4", "glm-5.3", "glm-5.2", "glm-5.1", "glm-5", "glm-5 Turbo", "glm-4.7", "glm-4.6", "glm-4.5", "glm-4.5 Air", "deepseek V4 Pro", "deepseek V4 Flash", "deepseek Flash", "?",
    "Gemini 4 Neon", "Gemini 4 Carbon", "Gemini 4 Hydrogen", "Gemini 4 Argon", "Gemini 3.8 Flash", "Gemini 3.7 Flash", "Gemini 3.6 Flash", "Gemini 3.5 Flash", "Gemini 3.1 Pro Preview", "Gemini 2.5 Pro", "Gemini 2.5 Flash", "Grok 4.20", "Grok 4.7", "Kimi K3", "Kimi K3.1 Pro", "Kimi K2.6", "Qwen3.8 Max", "Qwen3 Coder Flash", "GLM-5.2", "GLM-5.4", "GLM-4.7", "DeepSeek V4 Pro", "DeepSeek V4 Flash", "MiniMax M4", "Mistral Large"];
  const BASES = ["log", "est", "account"];
  // 63 letters in 6 bits each; anything else is the 64th code followed by its 16-bit UTF-16 unit.
  const CHARS = " .-0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPRSTUVWXY";
  const VERSION = 1, MAX_CODE = 2000, MAX_OLD = 8000; // characters; a full year is about 450 in the new format and 1,100 in the old one
  const DIM = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  // A recap with a value the new format cannot hold exactly is sent in the old format instead.
  const need = (c) => { if (!c) throw new Error("unfit"); };
  const bitsFor = (n) => (n ? n.toString(2).length : 0);

  function writer() {
    const bytes = [];
    let cur = 0, used = 0;
    const put = (v, w) => {
      need(Number.isSafeInteger(v) && v >= 0 && v < 2 ** w);
      for (let i = w - 1; i >= 0; i--) {
        cur = (cur << 1) | (Math.floor(v / 2 ** i) % 2);
        if (++used === 8) { bytes.push(cur); cur = 0; used = 0; }
      }
    };
    const done = () => Uint8Array.from(used ? [...bytes, cur << (8 - used)] : bytes);
    return { put, done };
  }
  function reader(b) {
    let pos = 0;
    const total = b.length * 8;
    const get = (w) => {
      if (pos + w > total) throw new Error("short");
      let v = 0;
      for (let i = 0; i < w; i++, pos++) v = v * 2 + ((b[pos >> 3] >> (7 - (pos & 7))) & 1);
      return v;
    };
    // Only the zero bits that fill the last byte may follow.
    const end = () => total - pos < 8 && get(total - pos) === 0;
    return { get, end };
  }

  // Each kind of value is one pair of functions: e (write) and d (read). Reads check every bound before they build anything.
  // A whole number: its bit length in a few bits, then the bits after the leading 1. Small counts use a 4-bit length (up to 32,767).
  const uint = (head = 6) => ({
    e: (w, n) => { need(Number.isSafeInteger(n) && n >= 0); const L = bitsFor(n); w.put(L, head); if (L > 1) w.put(n - 2 ** (L - 1), L - 1); },
    d: (r) => { const L = r.get(head); if (L > 53) throw new Error("big"); return L < 2 ? L : 2 ** (L - 1) + r.get(L - 1); },
  });
  const big = uint(6), small = uint(4);
  const fromSig = (M, E) => (E >= 0 ? M * 10 ** E : M / 10 ** -E);
  // Four significant digits: a mantissa 1000-9999 (or 0) and a power of ten from -8 to 23.
  // The power is written as a change from the last one, since neighbours (a ranking, twelve months) are mostly the same size: 0 same, 10x one up or down, 11xxxxx any.
  const sig4 = () => {
    let last = 6;
    return {
      e: (w, v) => {
        need(typeof v === "number" && v >= 0 && Number.isFinite(v));
        if (v === 0) return w.put(0, 14);
        const [m, e] = v.toExponential(3).split("e"), M = Math.round(+m * 1000), E = +e - 3;
        need(E >= -8 && E <= 23 && fromSig(M, E) === v);
        w.put(M, 14);
        if (E === last) w.put(0, 1);
        else if (Math.abs(E - last) === 1) w.put(E > last ? 5 : 4, 3);
        else { w.put(3, 2); w.put(E + 8, 5); }
        last = E;
      },
      d: (r) => {
        const M = r.get(14);
        if (!M) return 0;
        if (M < 1000 || M > 9999) throw new Error("m");
        const E = !r.get(1) ? last : !r.get(1) ? last + (r.get(1) ? 1 : -1) : r.get(5) - 8;
        if (E < -8 || E > 23) throw new Error("e");
        last = E;
        return fromSig(M, E);
      },
    };
  };
  // Fixed decimals, as build.mjs rounds them: 0.912 is 912 thousandths.
  const scaled = (s, bits) => ({
    e: (w, v) => { const k = Math.round(v * s); need(typeof v === "number" && k / s === v); if (bits) w.put(k, bits); else small.e(w, k); },
    d: (r) => (bits ? r.get(bits) : small.d(r)) / s,
  });
  const date = {
    e: (w, t) => { const m = /^(\d\d)-(\d\d)$/.exec(t); need(m && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= 31); w.put(+m[1], 4); w.put(+m[2], 5); },
    d: (r) => { const m = r.get(4), d = r.get(5); if (m < 1 || m > 12 || d < 1) throw new Error("date"); return `${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`; },
  };
  // The peak and the holiday are nearly always among the eleven days of the window: 1 and the place there, or 0 and the date.
  const dayIn = (win) => ({
    e: (w, t) => { const i = win.findIndex((x) => x[0] === t); w.put(i < 0 ? 0 : 1, 1); if (i < 0) date.e(w, t); else w.put(i, 4); },
    d: (r) => { if (!r.get(1)) return date.d(r); const i = r.get(4); if (i >= win.length) throw new Error("win"); return win[i][0]; },
  });
  const nextDay = (t) => { const m = +t.slice(0, 2), d = +t.slice(3); return d < DIM[m - 1] ? `${t.slice(0, 3)}${String(d + 1).padStart(2, "0")}` : `${String((m % 12) + 1).padStart(2, "0")}-01`; };
  const text = (max) => ({
    e: (w, s) => {
      need(typeof s === "string" && s.length <= max);
      w.put(s.length, 6);
      for (let i = 0; i < s.length; i++) { const k = CHARS.indexOf(s[i]); if (k >= 0) w.put(k, 6); else { w.put(63, 6); w.put(s.charCodeAt(i), 16); } }
    },
    d: (r) => {
      const n = r.get(6);
      if (n > max) throw new Error("long");
      let s = "";
      for (let i = 0; i < n; i++) { const k = r.get(6); s += k < 63 ? CHARS[k] : String.fromCharCode(r.get(16)); }
      return s;
    },
  });
  // A name is its place in the list, or 0 and the name spelled out.
  // With recent on, a name used before in this code is 1 and how many other names were used since (in unary), so the model of the month costs a bit or two.
  const names = (dict, recent) => {
    const used = [], width = bitsFor(dict.length);
    const mark = (s) => { if (recent) { const i = used.indexOf(s); if (i >= 0) used.splice(i, 1); used.unshift(s); } return s; };
    return {
      e: (w, s) => {
        const j = recent ? used.indexOf(s) : -1;
        if (recent) w.put(j < 0 ? 0 : 1, 1);
        if (j >= 0) { for (let q = 0; q < j; q++) w.put(1, 1); w.put(0, 1); return mark(s); }
        const i = dict.indexOf(s);
        w.put(i + 1, width);
        if (i < 0) text(60).e(w, s);
        mark(s);
      },
      d: (r) => {
        if (recent && r.get(1)) { let j = 0; while (r.get(1)) if (++j >= used.length) throw new Error("name"); if (!used.length) throw new Error("name"); return mark(used[j]); }
        const i = r.get(width);
        if (i > dict.length) throw new Error("name");
        return mark(i ? dict[i - 1] : text(60).d(r));
      },
    };
  };
  // Where a platform's numbers come from: 0 log, 10 est, 110 account, 111 and the word.
  const basis = {
    e: (w, b) => { const k = BASES.indexOf(b); if (k === 0) w.put(0, 1); else if (k === 1) w.put(2, 2); else if (k === 2) w.put(6, 3); else { w.put(7, 3); text(60).e(w, b); } },
    d: (r) => (!r.get(1) ? BASES[0] : !r.get(1) ? BASES[1] : !r.get(1) ? BASES[2] : text(60).d(r)),
  };
  // Shares in tenths of a percent (0-1000), Rice coded with the parameter that fits this person's numbers best.
  const tenths = (n) => ({
    e: (w, a) => {
      need(Array.isArray(a) && a.length === n);
      const k10 = a.map((v) => Math.round(v * 10));
      need(k10.every((k, i) => k >= 0 && k <= 1000 && k / 10 === a[i]));
      const cost = (k) => k10.reduce((t, v) => t + (v >> k) + 1 + k, 0);
      let k = 0;
      for (let j = 1; j < 8; j++) if (cost(j) < cost(k)) k = j;
      w.put(k, 3);
      for (const v of k10) { for (let q = v >> k; q > 0; q--) w.put(1, 1); w.put(0, 1); w.put(v & ((1 << k) - 1), k); }
    },
    d: (r) => {
      const k = r.get(3), out = [];
      for (let i = 0; i < n; i++) {
        let q = 0;
        while (r.get(1)) if (++q > 1000 >> k) throw new Error("rice");
        const v = q * 2 ** k + r.get(k);
        if (v > 1000) throw new Error("rice");
        out.push(v / 10);
      }
      return out;
    },
  });
  // Every day of the year as 0-4, with the quiet days before the first one counted, then the rest packed one of three ways, whichever is shortest:
  // 0: base 5, three days in 7 bits.  1: one bit "was it used", then 2 bits for each used day.  2: no quiet day at all, 2 bits each.
  const dayMap = {
    e: (w, t) => {
      need(typeof t === "string" && /^[0-4]{1,366}$/.test(t));
      const lead = t.search(/[1-4]/) < 0 ? t.length : t.search(/[1-4]/), body = [...t.slice(lead)].map(Number), used = body.filter((x) => x).length;
      const size = [Math.ceil(body.length / 3) * 7, body.length + used * 2, used === body.length ? body.length * 2 : Infinity];
      const mode = size.indexOf(Math.min(...size));
      w.put(t.length, 9); w.put(lead, 9); w.put(mode, 2);
      if (mode === 0) for (let i = 0; i < body.length; i += 3) w.put((body[i] ?? 0) * 25 + (body[i + 1] ?? 0) * 5 + (body[i + 2] ?? 0), 7);
      if (mode === 1) for (const x of body) { w.put(x ? 1 : 0, 1); if (x) w.put(x - 1, 2); }
      if (mode === 2) for (const x of body) w.put(x - 1, 2);
    },
    d: (r) => {
      const n = r.get(9), lead = r.get(9), mode = r.get(2);
      if (n < 1 || n > 366 || lead > n || mode > 2) throw new Error("map");
      const body = [];
      while (body.length < n - lead) {
        if (mode === 0) { const g = r.get(7); if (g > 124) throw new Error("map"); body.push(Math.floor(g / 25), Math.floor(g / 5) % 5, g % 5); }
        else if (mode === 1) body.push(r.get(1) ? r.get(2) + 1 : 0);
        else body.push(r.get(2) + 1);
      }
      if (body.slice(n - lead).some((x) => x)) throw new Error("map"); // the padding of the last group must be empty
      return "0".repeat(lead) + body.slice(0, n - lead).join("");
    },
  };
  const maybe = (w, x) => { w.put(x == null ? 0 : 1, 1); return x != null; };

  // The fields in the order of KEYS. read() below mirrors this line by line.
  function write(d) {
    const w = writer(), plat = names(PLATS), model = names(MODELS, true), holiday = names(HOLIDAYS), num = sig4();
    w.put(VERSION, 5); w.put(7, 3); // the low three bits 111 can never start a deflate stream, so a bare code tells which format it is
    need(d.v === 1); w.put(d.y - 2000, 8);
    text(40).e(w, d.who);
    big.e(w, d.tok); num.e(w, d.out); scaled(1000, 10).e(w, d.hit); big.e(w, d.calls);
    need(Array.isArray(d.plat) && d.plat.length <= 30); w.put(d.plat.length, 5);
    for (const [n, v, b] of d.plat) { plat.e(w, n); num.e(w, v); basis.e(w, b); }
    need(Array.isArray(d.miss) && d.miss.length <= 20); w.put(d.miss.length, 5);
    for (const n of d.miss) plat.e(w, n);
    // The released format holds one to five models. A year without a model it may name sends "?" with 0, which reads back as no model.
    const mods = Array.isArray(d.mod) && !d.mod.length ? [["?", 0]] : d.mod;
    need(Array.isArray(mods) && mods.length >= 1 && mods.length <= 5); w.put(mods.length, 3);
    for (const [n, v] of mods) { model.e(w, n); num.e(w, v); }
    small.e(w, d.nm);
    need(Array.isArray(d.win) && d.win.length <= 11); w.put(d.win.length, 4);
    d.win.forEach(([k, v, h], i) => { if (i && k === nextDay(d.win[i - 1][0])) w.put(1, 1); else { if (i) w.put(0, 1); date.e(w, k); } num.e(w, v); need(h === 0 || h === 1); w.put(h, 1); });
    need(Array.isArray(d.peak)); dayIn(d.win).e(w, d.peak[0]); big.e(w, d.peak[1]);
    if (maybe(w, d.day)) { need(Array.isArray(d.day)); holiday.e(w, d.day[0]); dayIn(d.win).e(w, d.day[1]); const top = d.day[1] === d.peak[0] && d.day[2] === d.peak[1]; w.put(top ? 1 : 0, 1); if (!top) big.e(w, d.day[2]); }
    if (maybe(w, d.wd)) tenths(7).e(w, d.wd);
    tenths(24).e(w, d.hr);
    scaled(1000, 10).e(w, d.we); small.e(w, d.streak); small.e(w, d.act);
    dayMap.e(w, d.map);
    if (maybe(w, d.full)) { need(Array.isArray(d.full)); date.e(w, d.full[0]); small.e(w, d.full[1]); }
    need(Array.isArray(d.mon) && d.mon.length <= 12);
    const months = d.mon.map((m) => m[0]), rising = months.every((m, i) => Number.isInteger(m) && m >= 1 && m <= 12 && (!i || m > months[i - 1]));
    w.put(rising ? 1 : 0, 1);
    if (rising) w.put(months.reduce((a, m) => a + 2 ** (m - 1), 0), 12); else { w.put(months.length, 4); for (const m of months) w.put(m, 4); }
    for (const [, n, v] of d.mon) { model.e(w, n); num.e(w, v); }
    if (maybe(w, d.git)) { need(Array.isArray(d.git) && d.git.length === 4); small.e(w, d.git[0]); for (const x of d.git.slice(1)) big.e(w, x); }
    if (maybe(w, d.usd)) big.e(w, d.usd);
    scaled(100, 0).e(w, d.cov);
    return w.done();
  }

  function read(bytes) {
    const r = reader(bytes), plat = names(PLATS), model = names(MODELS, true), holiday = names(HOLIDAYS), num = sig4(), many = (n, f) => Array.from({ length: n }, f);
    if (r.get(5) !== VERSION || r.get(3) !== 7) throw new Error("version");
    const d = { v: 1, y: 2000 + r.get(8) };
    d.who = text(40).d(r);
    d.tok = big.d(r); d.out = num.d(r); d.hit = scaled(1000, 10).d(r); d.calls = big.d(r);
    const np = r.get(5); if (np > 30) throw new Error("plat");
    d.plat = many(np, () => { const n = plat.d(r), v = num.d(r); return [n, v, basis.d(r)]; });
    const nmiss = r.get(5); if (nmiss > 20) throw new Error("miss");
    d.miss = many(nmiss, () => plat.d(r));
    const nmod = r.get(3); if (nmod < 1 || nmod > 5) throw new Error("mod");
    d.mod = many(nmod, () => { const n = model.d(r); return [n, num.d(r)]; }); if (nmod === 1 && d.mod[0][0] === "?" && !d.mod[0][1]) d.mod = [];
    d.nm = small.d(r);
    const nw = r.get(4); if (nw > 11) throw new Error("win");
    d.win = [];
    for (let i = 0; i < nw; i++) { const k = i && r.get(1) ? nextDay(d.win[i - 1][0]) : date.d(r), v = num.d(r); d.win.push([k, v, r.get(1)]); }
    d.peak = [dayIn(d.win).d(r), big.d(r)];
    if (r.get(1)) { const name = holiday.d(r), at = dayIn(d.win).d(r); d.day = [name, at, r.get(1) ? d.peak[1] : big.d(r)]; } else d.day = null;
    d.wd = r.get(1) ? tenths(7).d(r) : null;
    d.hr = tenths(24).d(r);
    d.we = scaled(1000, 10).d(r); d.streak = small.d(r); d.act = small.d(r);
    d.map = dayMap.d(r);
    d.full = r.get(1) ? [date.d(r), small.d(r)] : null;
    let months = [];
    if (r.get(1)) { const mask = r.get(12); for (let m = 1; m <= 12; m++) if (mask & (1 << (m - 1))) months.push(m); }
    else { const n = r.get(4); if (n > 12) throw new Error("mon"); months = many(n, () => r.get(4)); }
    d.mon = months.map((m) => { const n = model.d(r); return [m, n, num.d(r)]; });
    d.git = r.get(1) ? [small.d(r), big.d(r), big.d(r), big.d(r)] : null;
    d.usd = r.get(1) ? big.d(r) : null;
    d.cov = scaled(100, 0).d(r);
    if (!r.end()) throw new Error("trailing");
    return d;
  }

  // Same data, field by field: what decides whether the new code is used.
  const same = (a, b) => JSON.stringify(KEYS.map((k) => a[k] ?? null)) === JSON.stringify(KEYS.map((k) => b[k] ?? null));
  const unpackNew = (code) => { try { const t = String(code).trim(); if (!/^[A-Za-z0-9_-]+$/.test(t) || t.length > MAX_CODE) return null; return keep(read(b64.dec(t))); } catch { return null; } };
  // The new code, or null when this recap holds something it cannot carry exactly.
  const packNew = (d) => { try { const s = slim(d), code = b64.enc(write(s)), back = unpackNew(code); return back && same(back, s) ? code : null; } catch { return null; } };
  // What goes after the address: "#s=..." when it fits, the old "#r=..." otherwise.
  const pack = async (d) => { const c = packNew(d); return c ? `#s=${c}` : `#r=${await packOld(d)}`; };
  // Links come back percent-encoded ("#s%3D…", "%23s=…") from some apps; only the plain ASCII letters are decoded, so a stray % never throws.
  const plain = (t) => String(t).replace(/%([2-7][0-9A-Fa-f])/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  // A whole link, a "#s=" or "#r=" fragment, or a bare code of either kind. Null for anything that is not a valid recap; never throws.
  // The code is the run of code letters after "#s=" or "#r=": a full stop, comma, bracket or quote from a chat, or "&utm_source=…" and "?igsh=…" an app glued on, ends it.
  const unpack = async (t) => {
    try {
      const x = plain(t), at = [...x.matchAll(/#[rs]=([A-Za-z0-9_-]*)/g)].pop(), c = at ? at[1] : /^[A-Za-z0-9_-]*/.exec(x.trim())[0];
      if (!c || c.length > MAX_OLD) return null;
      const bytes = b64.dec(c);
      return (bytes[0] & 7) === 7 ? unpackNew(c) : await unpackOld(bytes);
    } catch { return null; }
  };
  return { b64, four, slim, KEYS, ok, pack, packNew, packOld, unpack, unpackNew, plain };
})();
