# ai-recap

**Your year with AI coding agents, as cards and a receipt.**

A skill for Claude Code, Codex and Pi. It counts the logs already on your computer and opens your year in the browser in about a minute.

![Five sample cards: total tokens, busiest hour, what I worked on most, my type this year, and a receipt](docs/hero.png)

<sub>Sample cards with made-up numbers.</sub>

## Install

Needs [Node.js](https://nodejs.org) 22.15 or newer. Nothing else to install.

**Claude Code and Codex**

```bash
npx skills add AgwaB/ai-recap -g
```

**Pi**

```bash
pi install git:github.com/AgwaB/ai-recap
```

## Use

| Agent | Type |
|---|---|
| Claude Code, Pi | `/ai-recap` |
| Codex | `$ai-recap` |

Or just ask: "make my AI recap".

1. Your cards open in the browser.
2. It asks one question: **Analyse your conversations?** Choose *A little*, *Everything* or *No*. A yes adds two cards, what you worked on most and what you said most, and can use a lot of tokens.
3. Share from the buttons under the card.

It answers in the language you ask in, English by default. The cards come in English and Korean.

## Cards

![Nine more sample cards: peak day, streak, busiest day, model of the year, top model each month, cache, code, API prices, and what I told AI most](docs/cards.png)

You also get one of seven types:

![Seven types: Night Shift Lead, Weekend Warrior, Early Bird, One-Model Loyalist, Model Sommelier, Code Janitor, Speed Reader](docs/types.png)

A card is left out when your logs have too little for it.

## Share

| Button | What it does |
|---|---|
| **X, Threads** | Copies the picture and opens a post with the text filled in. Paste the picture and post. |
| **Instagram** | Saves pictures in feed or story size and copies the caption. |
| **Save** | Saves this card or all of them. |
| **Globe** | Puts your recap on your own GitHub Pages. Optional, and public. |

This repository's address is printed small and faint at the foot of the receipt, never in the text of your post. If you made your page public, the post links to that page.

On a friend's public page, press **VS** to copy their code, then paste it on your own recap to print a head-to-head receipt.

## What it counts

- **Logs on this computer only:** Claude Code, Codex CLI, Pi, Antigravity, and Kiro (an estimate). Agents delete old logs, so earlier months may be missing.
- **Cursor and Grok Bot** keep no usage on your computer. Ask your agent to add them, and it tells you which CSV to download.
- **Tokens** include cache reads, often over 90% of the total.
- **Code** is your own commits this year, without lock files and generated files.
- **API prices** are a rough figure, not what you paid.

## Privacy

- Counting happens on your computer. There is no analytics and no server of ours.
- Your conversations are analysed only if you say yes. What you typed then goes to the model your agent already uses. Links, numbers and messages about secrets are taken out first, but names written as plain words can remain.
- The cards never show prompts, file paths, repository names or account names. After a yes, they show kinds of work, everyday replies such as "continue", and counts.
- Your page goes online only when you press the globe button.

## Update or remove

```bash
npx skills update ai-recap -g
npx skills remove ai-recap -g
```

```bash
pi update git:github.com/AgwaB/ai-recap
pi remove git:github.com/AgwaB/ai-recap
```

Your recap stays in `~/ai-recap-<year>/`. Delete that folder to remove it too.

## Good to know

- Codex asks for permission to run outside its sandbox. Allow it, or the cards cannot open.
- Tested on macOS. Windows and Linux are not tested yet.
- The globe button needs a GitHub account signed in to the [GitHub CLI](https://cli.github.com). Everything else works without one.
- Without an agent: `node scripts/recap.mjs`

## License

Code: [MIT](LICENSE). Fonts (subsets): Black Han Sans, Pretendard and Nanum Gothic Coding, under the SIL Open Font License 1.1.
