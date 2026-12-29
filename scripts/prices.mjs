#!/usr/bin/env node
// API prices per model, so that the money card works for people who never used Pi (Pi logs what each call cost; other agents do not).
// Maintainer use: turns the models.dev price list into assets/prices.json, USD per million tokens as [input, output, cacheRead, cacheWrite].
// A model that costs more for long prompts gets five more numbers: [..., size, input, output, cacheRead, cacheWrite] for a call whose prompt is above size.
//   node prices.mjs [--from api.json] [--out assets/prices.json] [--date YYYY-MM-DD]
// Without --from it downloads https://models.dev/api.json. Making a recap never goes online: build.mjs reads the committed file.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

// The same model under the names agents log: "anthropic/claude-opus-4.5[1m]", "claude-opus-4-5-20251101" and "claude-opus-4-5" are one.
// Bedrock's "us.anthropic.claude-opus-4-5-20251101-v1:0" (also "global." and "us-gov.") and Vertex's "claude-opus-4-5@20251101" too.
// Only exact matches after this count. Matching by prefix would price "gpt-5" as "gpt-5-pro".
export const normal = (id) =>
  String(id)
    .toLowerCase()
    .replace(/^.*\//, "")
    .replace(/(\[[^\]]*\])+$/, "")
    .replace(/^(?:[a-z]{2,6}(?:-[a-z]+)?\.)?anthropic\./, "")
    .replace(/-v\d+(:\d+)?$/, "")
    .replace(/(-\d{8}|-\d{4}-\d{2}-\d{2}|@\d{8}|-latest)$/, "")
    .replace(/(\d)\.(?=\d)/g, "$1-");

// Price lookup in USD per token from logged[model] (what Pi logged, per token) and the table, per component whichever comes first and is above 0:
// logged first when piFirst, else the table first. prompt is input + cacheRead + cacheWrite of one call, or 0 for a row that holds several.
// Returns null for a model nobody priced, so that it lowers the coverage instead of guessing.
export function pricer(logged = {}, file = path.join(root, "assets/prices.json")) {
  let table = {};
  try {
    for (const [id, p] of Object.entries(JSON.parse(fs.readFileSync(file, "utf8")).models ?? {})) table[normal(id)] = p.map((x, i) => (i === 4 ? x : x / 1e6));
  } catch {}
  return (model, provider, prompt = 0, piFirst = true) => {
    if (provider === "kiro" || /-free$/i.test(model)) return null;
    const own = logged[model], row = table[normal(model)], t = row && (row.length === 9 && prompt > row[4] ? row.slice(5) : row.slice(0, 4));
    if (!own && !t) return null;
    const [a, b] = piFirst ? [own, t] : [t, own];
    return [0, 1, 2, 3].map((i) => (a?.[i] > 0 ? a[i] : b?.[i] ?? 0));
  };
}

// Official prices that models.dev does not carry, USD per million [input, output, cacheRead, cacheWrite (5 minutes)].
// Read on https://platform.claude.com/docs/en/about-claude/pricing on 2026-12-28. Added only where models.dev has no price.
export const OFFICIAL = {
  "claude-mythos-5-2": [8, 40, 0.2, 10],
  "claude-mythos-5-1": [10, 50, 0.25, 12.5],
  "claude-mythos-5": [10, 50, 1, 12.5],
  "claude-sonnet-4-5": [3, 15, 0.3, 3.75],
  "claude-sonnet-4": [3, 15, 0.3, 3.75],
  "claude-opus-4-1": [15, 75, 1.5, 18.75],
  "claude-opus-4": [15, 75, 1.5, 18.75],
};
export const withOfficial = (models) => {
  const have = new Set(Object.keys(models).map(normal)), out = { ...models };
  for (const [id, p] of Object.entries(OFFICIAL)) if (!have.has(normal(id))) out[id] = p;
  return out;
};

// Only the model makers' own price lists. A maker that also resells other makers' models (Alibaba sells Kimi and GLM) is skipped for those.
const MAKERS = ["anthropic", "openai", "google", "xai", "moonshotai", "alibaba", "zai", "deepseek", "mistral", "minimax"];
const ALIAS = { zai: "zhipuai" };

export function table(api) {
  const models = {};
  const taken = {};
  for (const maker of MAKERS) {
    for (const [id, m] of Object.entries(api[maker]?.models ?? {})) {
      const owner = String(m.canonical_model_id ?? "").split("/")[0];
      if (id.includes("/") || (owner && owner !== (ALIAS[maker] ?? maker))) continue;
      const c = m.cost ?? {};
      if (typeof c.input !== "number" || typeof c.output !== "number" || (!c.input && !c.output)) continue;
      const price = [c.input, c.output, c.cache_read ?? c.input, c.cache_write ?? c.input];
      // The first price for long prompts, if any. Its missing cache prices fall back to its own input price, like the base ones.
      const long = (Array.isArray(c.tiers) ? c.tiers : []).filter((t) => t?.tier?.type === "context" && t.tier.size > 0 && typeof t.input === "number" && typeof t.output === "number").sort((a, b) => a.tier.size - b.tier.size)[0];
      if (long) price.push(long.tier.size, long.input, long.output, long.cache_read ?? long.input, long.cache_write ?? long.input);
      // Ids that read as the same model (a dated copy, 4.5 next to 4-5) are kept once, under the shortest id.
      const key = normal(id);
      const prev = taken[key];
      if (prev) {
        const same = JSON.stringify(models[prev]) === JSON.stringify(price);
        if (!same) console.error(`Different prices for ${key}: kept ${prev}, skipped ${maker}/${id}`);
        if (!same || id.length >= prev.length) continue;
        delete models[prev];
      }
      taken[key] = id;
      models[id] = price;
    }
  }
  return models;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const argv = process.argv.slice(2);
  const opt = (n) => argv.flatMap((a, i) => (a === `--${n}` ? [argv[i + 1]] : []))[0];
  const from = opt("from");
  const api = from ? JSON.parse(fs.readFileSync(from, "utf8")) : await (await fetch("https://models.dev/api.json")).json();
  const out = opt("out") ?? path.join(root, "assets/prices.json");
  const date = opt("date") ?? new Date().toISOString().slice(0, 10);
  const models = withOfficial(table(api));
  // One model per line, sorted, so that a price change is a one-line diff.
  const ids = Object.keys(models).sort();
  const lines = ids.map((id, i) => `  ${JSON.stringify(id)}: ${JSON.stringify(models[id])}${i < ids.length - 1 ? "," : ""}`);
  fs.writeFileSync(out, `{ "source": "https://models.dev", "licence": "MIT", "date": "${date}", "models": {\n${lines.join("\n")}\n} }\n`);
  console.log(JSON.stringify({ out, date, models: ids.length }));
}
