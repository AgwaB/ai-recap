// Where agents keep their logs, and how to read them line by line. Used by collect.mjs, habits.mjs and topics.mjs.
import fs from "node:fs"; import path from "node:path"; import os from "node:os"; import zlib from "node:zlib"; import crypto from "node:crypto";
const PI_DIRS = [".pi/agent/sessions", ".pi/agent/subagent-sessions", ".pi/agent/subagent-runs", ".gjc/agent/sessions", ".omp/agent/sessions", ".agent-workflow/executors"];
// Moved folders (CLAUDE_CONFIG_DIR, CODEX_HOME, PI_CODING_AGENT_DIR) are read as well as the usual places; a folder reached twice is read once.
const moved = (env, k, home) => (typeof env[k] === "string" && env[k].trim() ? [path.resolve(env[k].trim().replace(/^~(?=$|[\\/])/, home))] : []);
export const sources = (extra = [], env = process.env, home = os.homedir()) => {
  const at = (...p) => path.join(home, ...p), set = (k) => moved(env, k, home);
  const pi = [...set("PI_CODING_AGENT_DIR").map((d) => path.join(d, "sessions")), ...set("PI_CODING_AGENT_SESSION_DIR")], claude = set("CLAUDE_CONFIG_DIR"), codex = set("CODEX_HOME");
  return {
    pi: { label: "Pi and Pi-style agents", dirs: [...PI_DIRS.map((d) => at(d)), ...pi, ...extra], match: /\.jsonl(\.bak.*)?$/ },
    claude: { label: "Claude Code", dirs: [at(".claude/projects"), at(".config/claude/projects"), ...claude.map((d) => path.join(d, "projects"))], match: /\.jsonl$/ },
    codex: { label: "Codex CLI", dirs: [at(".codex/sessions"), at(".codex/archived_sessions"), ...codex.flatMap((d) => [path.join(d, "sessions"), path.join(d, "archived_sessions")])], match: /\.jsonl(\.zst)?$/ },
    antigravity: { label: "Antigravity", dirs: [at(".gemini/antigravity-cli/conversations"), at(".gemini/antigravity-acp/conversations")], match: /\.db$/ },
    kiro: { label: "Kiro (estimate)", dirs: [at(".kiro/sessions")], match: /messages\.jsonl$/ },
  };
};
// Where Claude Code keeps stats-cache.json: the moved folder first.
export const claudeHome = (env = process.env, home = os.homedir()) => moved(env, "CLAUDE_CONFIG_DIR", home)[0] ?? path.join(home, ".claude");
const real = (p) => { try { return fs.realpathSync(p); } catch { return null; } };
// Linked files and folders are followed. Each real file and folder is read once, so a loop or a second way to the same place counts nothing twice.
export function* walk(dir, match, seen = new Set()) {
  const r = real(dir); if (!r || seen.has(r)) return; seen.add(r);
  let entries; try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const p = path.join(dir, e.name); let dirent = e;
    if (e.isSymbolicLink()) { try { dirent = fs.statSync(p); } catch { continue; } }
    if (dirent.isDirectory()) { if (e.name !== "node_modules" && e.name !== ".git") yield* walk(p, match, seen); }
    else if (dirent.isFile() && match.test(e.name)) { const f = e.isSymbolicLink() ? real(p) : r === dir ? p : path.join(r, e.name); if (f && !seen.has(f)) { seen.add(f); yield p; } }
  }
}
// Every file of a source, each real file once over all its folders.
export function* files(src) { const seen = new Set(); for (const d of src.dirs) yield* walk(d, src.match, seen); }
// A byte order mark is skipped; a UTF-16 file (it starts with one) is read whole and turned into UTF-8 first.
export async function eachLine(file, wanted, fn) {
  let s = fs.createReadStream(file, { highWaterMark: 1 << 20 });
  if (file.endsWith(".zst")) { if (!zlib.createZstdDecompress) return false; s = s.pipe(zlib.createZstdDecompress()); }
  let parts = [], first = true, wide = null; const take = (b) => { if (wanted.some((w) => b.includes(w))) { let j; try { j = JSON.parse(b.toString("utf8")); } catch { return; } fn(j); } };
  const lines = (c) => { let a = 0, i; while ((i = c.indexOf(10, a)) >= 0) { const seg = c.subarray(a, i); take(parts.length ? Buffer.concat([...parts, seg]) : seg); parts = []; a = i + 1; } if (a < c.length) parts.push(Buffer.from(c.subarray(a))); };
  try {
    for await (let c of s) {
      if (first) { first = false; if (c[0] === 0xef && c[1] === 0xbb && c[2] === 0xbf) c = c.subarray(3); else if ((c[0] === 0xff && c[1] === 0xfe) || (c[0] === 0xfe && c[1] === 0xff)) wide = []; }
      if (wide) wide.push(c); else lines(c);
    }
    if (wide) { const b = Buffer.concat(wide); lines(Buffer.from(new TextDecoder(b[0] === 0xff ? "utf-16le" : "utf-16be").decode(b))); }
    if (parts.length) take(Buffer.concat(parts));
  } catch { return false; }
  return true;
}
const text = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.map((b) => b?.text ?? (typeof b?.content === "string" ? b.content : "")).join("\n") : ""), when = (t) => (typeof t === "number" ? new Date(t).toISOString() : String(t ?? ""));
// What the person typed, one list of [text, time] per session. One prompt only means another agent started the session. Long or repeated text is a pasted brief, not something they typed.
export async function typed(S, year, take) { const said = new Set(); const read = async (src, wanted, prompt) => { for (const f of files(src)) { const talk = []; await eachLine(f, wanted, (e) => { const [t, time] = prompt(e) || []; if (t?.trim() && String(time).startsWith(year)) talk.push([t, time]); }); if (talk.length < 2) continue; const mine = talk.filter(([t, time]) => { const k = crypto.createHash("sha1").update(time + t).digest("base64url").slice(0, 14); if (t.length > 600 || /^\s*[<[{#]/.test(t) || said.has(k)) return false; said.add(k); return true; }); if (mine.length) take(mine); } };
  await read(S.pi, ['"role":"user"'], (e) => e.message?.role === "user" && [text(e.message.content), when(e.timestamp ?? e.message.timestamp)]);
  await read(S.claude, ['"type":"user"'], (e) => e.type === "user" && !e.isMeta && !e.isSidechain && !/"tool_result"/.test(JSON.stringify(e.message?.content ?? "").slice(0, 200)) && [text(e.message?.content), e.timestamp]);
  await read(S.codex, ['"user_message"'], (e) => e.payload?.type === "user_message" && [e.payload.message ?? "", e.timestamp]);
}
