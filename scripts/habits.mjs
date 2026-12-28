#!/usr/bin/env node
// Which everyday replies the person typed most ("continue", "yes"). Runs only after they agreed to have their conversations analysed. Counts whole messages that match a fixed list, on this computer; writes counts only.
//   node habits.mjs --out habits.json [--year 2026] [--logs <extra pi-style session folder>]...
import fs from "node:fs"; import { sources, typed } from "./logs.mjs";
const argv = process.argv.slice(2), opt = (n) => argv.flatMap((a, i) => (a === `--${n}` ? [argv[i + 1]] : [])), year = String(opt("year")[0] ?? new Date().getFullYear()), S = sources(opt("logs"));
// The only words that can ever leave a prompt: these everyday replies, and only when that is all the person typed.
const SAY = new Map("계속|응|ㅇㅇ|진행|ㄱㄱ|남은 작업?|진행 중?|계속 진행해줘|한글로 말해줘|짧게 말해줘|했음|ㅇㅇ ㄱㄱ|다 진행|응 진행|ㅇㅇ 진행|ㅇㅇ 해보자|끝?|좋음|네|넵|예|엉|오키|ㅇㅋ|좋아|그래|해줘|해봐|해보자|확인해줘|다시|다시 해줘|다시 해봐|고쳐줘|왜?|왜 안돼?|안돼|안 되는데|커밋해줘|푸시해줘|커밋 푸시|쉽게 설명해줘|더 쉽게|추천대로|알아서 해줘|고마워|됐어?|다 됐어?|다음|다음은?|아니|ㄴㄴ|취소|멈춰|테스트해줘|요약해줘|정리해줘|yes|ok|okay|continue|go|go on|go ahead|proceed|next|do it|fix it|try again|again|commit|commit and push|looks good|lgtm|thanks|thank you|why?|explain|done?|keep going|no|stop|run it|ship it|sure|please continue".split("|").map((w) => [w.replace(/[\s?]/g, ""), w])); const plain = (t) => t.toLowerCase().replace(/[\s.!~?,]/g, "");
// The replies above that only say "go on".
const YES = new Set("계속|응|ㅇㅇ|진행|ㄱㄱ|계속 진행해줘|ㅇㅇ ㄱㄱ|다 진행|응 진행|ㅇㅇ 진행|ㅇㅇ 해보자|좋음|네|넵|예|엉|오키|ㅇㅋ|좋아|그래|해줘|해봐|해보자|추천대로|알아서 해줘|yes|ok|okay|continue|go|go on|go ahead|proceed|do it|looks good|lgtm|keep going|ship it|sure|please continue".split("|"));
const say = {}; let prompts = 0, yes = 0; await typed(S, year, (talk) => { for (const [t] of talk) { prompts++; const w = SAY.get(plain(t)); if (!w) continue; say[w] = (say[w] ?? 0) + 1; if (YES.has(w)) yes++; } });
const r = { v: 1, year: +year, prompts, yes, say: Object.fromEntries(Object.entries(say).sort((a, b) => b[1] - a[1])) }; fs.writeFileSync(opt("out")[0] ?? "habits.json", JSON.stringify(r)); console.log(JSON.stringify(r));
