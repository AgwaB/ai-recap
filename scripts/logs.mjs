// Where agents keep their logs, and how to read them line by line. Used by collect.mjs, habits.mjs and topics.mjs.
import fs from "node:fs"; import path from "node:path"; import os from "node:os"; import zlib from "node:zlib"; import crypto from "node:crypto";
const at = (...p) => path.join(os.homedir(), ...p);
const PI_DIRS = [".pi/agent/sessions", ".pi/agent/subagent-sessions", ".pi/agent/subagent-runs", ".gjc/agent/sessions", ".omp/agent/sessions", ".agent-workflow/executors"].map((d) => at(d));
export const sources = (extra = []) => ({
  pi: { label: "Pi and Pi-style agents", dirs: [...PI_DIRS, ...extra], match: /\.jsonl(\.bak.*)?$/ },
  claude: { label: "Claude Code", dirs: [at(".claude/projects"), at(".config/claude/projects")], match: /\.jsonl$/ },
  codex: { label: "Codex CLI", dirs: [at(".codex/sessions"), at(".codex/archived_sessions")], match: /\.jsonl(\.zst)?$/ },
  antigravity: { label: "Antigravity", dirs: [at(".gemini/antigravity-cli/conversations")], match: /\.db$/ },
  kiro: { label: "Kiro (estimate)", dirs: [at(".kiro/sessions")], match: /messages\.jsonl$/ },
});
export function* walk(dir, match) {
  let entries; try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) { const p = path.join(dir, e.name); if (e.isDirectory()) { if (e.name !== "node_modules" && e.name !== ".git") yield* walk(p, match); } else if (e.isFile() && match.test(e.name)) yield p; }
}
export async function eachLine(file, wanted, fn) {
  let s = fs.createReadStream(file, { highWaterMark: 1 << 20 });
  if (file.endsWith(".zst")) { if (!zlib.createZstdDecompress) return false; s = s.pipe(zlib.createZstdDecompress()); }
  let parts = []; const take = (b) => { if (wanted.some((w) => b.includes(w))) { let j; try { j = JSON.parse(b.toString("utf8")); } catch { return; } fn(j); } };
  try { for await (const c of s) { let a = 0, i; while ((i = c.indexOf(10, a)) >= 0) { const seg = c.subarray(a, i); take(parts.length ? Buffer.concat([...parts, seg]) : seg); parts = []; a = i + 1; } if (a < c.length) parts.push(Buffer.from(c.subarray(a))); } if (parts.length) take(Buffer.concat(parts)); } catch { return false; }
  return true;
}
const text = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.map((b) => b?.text ?? (typeof b?.content === "string" ? b.content : "")).join("\n") : ""), when = (t) => (typeof t === "number" ? new Date(t).toISOString() : String(t ?? ""));
// What the person typed, one list of [text, time] per session. One prompt only means another agent started the session. Long or repeated text is a pasted brief, not something they typed.
export async function typed(S, year, take) { const said = new Set(); const read = async (src, wanted, prompt) => { for (const d of src.dirs) for (const f of walk(d, src.match)) { const talk = []; await eachLine(f, wanted, (e) => { const [t, time] = prompt(e) || []; if (t?.trim() && String(time).startsWith(year)) talk.push([t, time]); }); if (talk.length < 2) continue; const mine = talk.filter(([t, time]) => { const k = crypto.createHash("sha1").update(time + t).digest("base64url").slice(0, 14); if (t.length > 600 || /^\s*[<[{#]/.test(t) || said.has(k)) return false; said.add(k); return true; }); if (mine.length) take(mine); } };
  await read(S.pi, ['"role":"user"'], (e) => e.message?.role === "user" && [text(e.message.content), when(e.timestamp ?? e.message.timestamp)]);
  await read(S.claude, ['"type":"user"'], (e) => e.type === "user" && !e.isMeta && !e.isSidechain && !/"tool_result"/.test(JSON.stringify(e.message?.content ?? "").slice(0, 200)) && [text(e.message?.content), e.timestamp]);
  await read(S.codex, ['"user_message"'], (e) => e.payload?.type === "user_message" && [e.payload.message ?? "", e.timestamp]);
}
