// Claude Code's stats cache fills in the days whose transcripts were deleted. All data here is made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "scripts");
const OPUS = "claude-opus-4-8";

// A home folder with Claude Code transcripts ([time, model, in, out, cacheRead, cacheWrite]) and an optional stats cache (object or raw text).
function home(t, calls, cache) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "recap-history-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const projects = path.join(dir, ".claude", "projects", "project-a");
  fs.mkdirSync(projects, { recursive: true });
  const lines = calls.map(([time, model, i, o, cr, cw], n) => JSON.stringify({ type: "assistant", uuid: `u${n}`, timestamp: time, message: { id: `msg${n}`, model, usage: { input_tokens: i, output_tokens: o, cache_read_input_tokens: cr, cache_creation_input_tokens: cw } } }));
  fs.writeFileSync(path.join(projects, "session-a.jsonl"), lines.join("\n") + "\n");
  if (cache !== undefined) fs.writeFileSync(path.join(dir, ".claude", "stats-cache.json"), typeof cache === "string" ? cache : JSON.stringify(cache));
  return dir;
}

function run(dir, script, args) {
  const env = { ...process.env, HOME: dir, USERPROFILE: dir, TZ: "UTC", CLAUDE_CONFIG_DIR: "", CODEX_HOME: "", PI_CODING_AGENT_DIR: "", PI_CODING_AGENT_SESSION_DIR: "" };
  const r = spawnSync(process.execPath, [path.join(scripts, script), ...args], { env, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}

// Collects and builds; returns the special record rows and recap.json.
function recap(dir, year = 2026) {
  const records = path.join(dir, "records.tsv.gz");
  fs.mkdirSync(path.join(dir, "out"), { recursive: true });
  run(dir, "collect.mjs", ["run", "--year", String(year), "--out", records]);
  const rows = zlib.gunzipSync(fs.readFileSync(records)).toString("utf8").split("\n").filter((l) => l.startsWith("#")).map((l) => l.split("\t"));
  const out = JSON.parse(run(dir, "build.mjs", ["--year", String(year), "--records", records, "--out", path.join(dir, "out", "recap.html")]));
  const data = JSON.parse(fs.readFileSync(path.join(dir, "out", "recap.json"), "utf8"));
  return { rows, out, data };
}

const usage = (i, o, cr, cw) => ({ inputTokens: i, outputTokens: o, cacheReadInputTokens: cr, cacheCreationInputTokens: cw });
const days = (rows) => rows.filter((r) => r[0] === "#day").map((r) => [r[3], r[4], ...r.slice(5).map(Number)]);
const sum = (a) => a.reduce((x, y) => x + y, 0);

test("a cache from before the transcripts adds its days, with cache tokens spread by input + output", (t) => {
  // modelUsage: input + output = 4000, which the two days add up to.
  const dir = home(t, [["2026-05-10T12:00:00.000Z", OPUS, 10, 20, 30, 40]], {
    firstSessionDate: "2026-03-01T09:00:00.000Z",
    lastComputedDate: "2026-03-02",
    dailyModelTokens: [{ date: "2026-03-01", tokensByModel: { [OPUS]: 1000 } }, { date: "2026-03-02", tokensByModel: { [OPUS]: 3000 } }],
    modelUsage: { [OPUS]: usage(400, 3600, 8000, 2000) },
  });
  const { rows, out, data } = recap(dir);
  assert.deepEqual(days(rows), [
    ["2026-03-01", OPUS, 100, 900, 2000, 500],
    ["2026-03-02", OPUS, 300, 2700, 6000, 1500],
  ]);
  assert.equal(rows.filter((r) => r[0] === "#summary").length, 0);
  assert.equal(data.tok, 14000 + 100);
  assert.equal(data.act, 3);
  assert.equal(data.streak, 2);
  assert.equal(out.from, "2026-03-01");
  assert.deepEqual(data.mon.map((m) => [m[0], m[2]]), [[3, 14000], [5, 100]]);
  assert.equal(data.peak[0], "03-02");
  // The cache has no times: calls, hours and weekdays come from the one transcript call only.
  assert.equal(data.calls, 1);
  assert.equal(data.hr[12], 100);
  assert.equal(sum(data.wd), 100);
});

test("a cache that overlaps the transcripts skips the days that have transcripts", (t) => {
  const dir = home(t, [["2026-05-10T12:00:00.000Z", OPUS, 1, 1, 1, 1], ["2026-05-10T13:00:00.000Z", OPUS, 1, 1, 1, 1]], {
    firstSessionDate: "2026-05-09T09:00:00.000Z",
    lastComputedDate: "2026-05-11",
    dailyModelTokens: [
      { date: "2026-05-09", tokensByModel: { [OPUS]: 100 } },
      { date: "2026-05-10", tokensByModel: { [OPUS]: 100 } },
      { date: "2026-05-11", tokensByModel: { [OPUS]: 100 } },
    ],
    modelUsage: { [OPUS]: usage(30, 270, 0, 0) },
  });
  const { rows, data } = recap(dir);
  assert.deepEqual(days(rows), [
    ["2026-05-09", OPUS, 10, 90, 0, 0],
    ["2026-05-11", OPUS, 10, 90, 0, 0],
  ]);
  assert.equal(data.tok, 200 + 8);
  assert.equal(data.act, 3);
  assert.equal(data.streak, 3);
  assert.equal(data.calls, 2);
});

test("a cache that starts in the previous year adds only this year's days", (t) => {
  const dir = home(t, [["2026-06-01T12:00:00.000Z", OPUS, 1, 0, 0, 0]], {
    firstSessionDate: "2025-12-30T09:00:00.000Z",
    lastComputedDate: "2026-01-02",
    dailyModelTokens: [{ date: "2025-12-30", tokensByModel: { [OPUS]: 1 } }, { date: "2026-01-01", tokensByModel: { [OPUS]: 1 } }, { date: "2026-01-02", tokensByModel: { [OPUS]: 1, "claude-new-model": 50 } }],
    // 10 cache reads over 3 days: rounding the running sum (3.3, 6.7, 10) gives 3 + 4 + 3, so the days still add up to the total.
    modelUsage: { [OPUS]: usage(3, 0, 10, 0) },
  });
  const { rows, out, data } = recap(dir);
  assert.deepEqual(days(rows), [
    ["2026-01-01", OPUS, 1, 0, 4, 0],
    ["2026-01-02", OPUS, 1, 0, 3, 0],
    // Not in modelUsage: the day's number counts as input.
    ["2026-01-02", "claude-new-model", 50, 0, 0, 0],
  ]);
  assert.equal(out.from, "2026-01-01");
  assert.equal(data.tok, 5 + 4 + 50 + 1);
  assert.equal(data.act, 3);
});

test("a cache without dailyModelTokens keeps the all-time summary", (t) => {
  const dir = home(t, [["2026-05-10T12:00:00.000Z", OPUS, 1, 2, 3, 4]], {
    firstSessionDate: "2026-02-01T09:00:00.000Z",
    lastComputedDate: "2026-03-01",
    modelUsage: { [OPUS]: usage(100, 200, 300, 400) },
  });
  const { rows, data } = recap(dir);
  assert.deepEqual(rows.filter((r) => r[0] === "#summary").map((r) => r.slice(1)), [["claude-code", "anthropic", OPUS, "100", "200", "300", "400"]]);
  assert.equal(days(rows).length, 0);
  assert.equal(data.tok, 1000 + 10);
  assert.equal(data.act, 1);
});

test("a broken cache file is ignored", (t) => {
  const dir = home(t, [["2026-05-10T12:00:00.000Z", OPUS, 1, 2, 3, 4]], '{"dailyModelTokens": [');
  const { rows, data } = recap(dir);
  assert.equal(rows.filter((r) => r[0] === "#day" || r[0] === "#summary").length, 0);
  assert.equal(data.tok, 10);
});

test("a record file from before this change, with #summary and #rate rows, still builds", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "recap-history-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const rows = [
    ["#summary", "claude-code", "anthropic", "claude-sonnet-4-6", 1000, 2000, 0, 0],
    ["#rate", "made-up-model", 0.000001, 0.000002, 0, 0],
    ["pi", "k1", "2026-04-01T12:00:00", "made-up-provider", "made-up-model", 1000, 1000, 0, 0],
  ];
  const records = path.join(dir, "old.tsv.gz");
  fs.writeFileSync(records, zlib.gzipSync(rows.map((r) => r.join("\t")).join("\n") + "\n"));
  const out = JSON.parse(run(dir, "build.mjs", ["--year", "2026", "--records", records, "--out", path.join(dir, "recap.html")]));
  assert.equal(out.tokens, 5000);
  assert.equal(out.calls, 1);
  assert.equal(out.days, 1);
});
