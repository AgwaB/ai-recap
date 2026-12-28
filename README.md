# ai-recap

<p>
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a>
</p>

**Your year with AI coding agents, as cards and a receipt.**

A skill for Claude Code, Codex and Pi. It counts the logs already on your computer and opens your year in the browser in about a minute.

![Five sample cards: total tokens, working on Halloween, lines added and deleted, my type this year with a portrait, and a receipt](docs/hero.png)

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

It answers in the language you ask in, English by default. Name another one after the command: `/ai-recap in Spanish`. The cards themselves come in English and Korean.

## Cards

![Nine more sample cards](docs/cards.png)

**No two people get the same set.** Your own year picks the colours, how each card is drawn and where the words go. These are the same four cards for four people:

![The same four cards for four people, each in different colours, charts and layouts](docs/looks.png)

You also get one of fourteen types, with a portrait of your own and the number that earned it. The shirt is your twelve months.

![Fourteen types with portraits: Night Shift Lead, Night Owl, Early Bird, Lunch Skipper, Weekend Warrior, Deadline Sprinter, One-Model Loyalist, Model Sommelier, Model Hopper, Code Janitor, Code Factory, Repo Octopus, Prolific Author, Speed Reader](docs/types.png)

Worked hard on a holiday? It gets its own card: New Year's Day, Valentine's Day, Pi Day, April Fools', Halloween, Thanksgiving, Christmas or New Year's Eve. The Korean cards have Lunar New Year, Children's Day and Chuseok instead of Thanksgiving.

A card is left out when your logs have too little for it.

## Share

| Button | What it does |
|---|---|
| **X, Threads** | Copies the picture and opens a post with the text filled in. Paste the picture and post. |
| **Instagram** | Saves pictures in feed or story size and copies the caption. |
| **Save** | Saves this card or all of them. |
| **Globe** | Copies a link that shows your cards to anyone. No account and no upload. |

This repository's address is printed small and faint at the foot of the receipt, never in the text of your post. If you made your page public, the post links to that page.

On a friend's link, press **VS** to copy their code, then paste it on your own recap to print a head-to-head receipt.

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
- A shared link carries the numbers on your cards inside the link itself, after the `#`, which browsers do not send to the server. Anyone with the link can see them, and a link cannot be taken back. Cards from your conversations are left out.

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
- Tested on macOS, Windows 11 and Debian 12. On Linux, sharing all cards to Threads saves them as files instead of copying them.
- If you are signed in to the [GitHub CLI](https://cli.github.com), the globe button also offers a page on your own GitHub Pages.
- Without an agent: `node scripts/recap.mjs`

## License

Code: [MIT](LICENSE). Fonts (subsets): Black Han Sans, Pretendard and Nanum Gothic Coding, under the SIL Open Font License 1.1.
