# Founder engine

Five agents that find founders in stealth, score them on evidence and draft the first message. I approve every founder and send every message.

![The approval page, on sample data](docs/desk.png)

## See it run

You need Node 24 or newer. No packages, no accounts, no keys.

```
git clone https://github.com/builtbypiyush/founder-engine
cd founder-engine
npm run demo
```

It runs one full loop on five invented founders: research, score, approve, draft, a moved call, a score that changes after the call. You'll see the ledger refuse the bots three times. Then it opens an approval page you can click through.

`npm test` checks 35 rules against a throwaway ledger.

## The problem

Founders go quiet before they get big. By the time you hear the name, so has everyone else.

A search can list people with "Stealth" on their profile. It can't tell you which three are worth your morning, or why. That takes research, a score you can argue with, and a message that isn't a template.

## How it works

```mermaid
flowchart LR
  C[Control<br/>runs the day] --> S[Scout<br/>finds, researches]
  C --> J[Judge<br/>scores on evidence]
  C --> W[Writer<br/>drafts]
  C --> F[Follow-up<br/>replies, moves]
  S & J & W & F --> L[(Ledger<br/>rules in code)]
  L --> D[Approval page<br/>only the owner]
  D --> L
```

| Part | What it does |
|---|---|
| Five bots | Each gets its own small set of tools. Scout can't score. Judge can't add founders. Nobody can approve |
| Ledger | One SQLite file on your computer. Every rule is code, so a bot that ignores its instructions still gets refused |
| Approval page | Runs on your computer with a new key each time. Approve, read the draft, open it in Gmail, press send yourself |

A founder moves through fixed stages: judged, research, shortlisted, approved, drafted, sent, replied, booked, met. The code decides which moves are allowed and who may make them.

## First real run, 24 Dec 2026

- Scout added 3 new founders and researched 3 (2 new, 1 already on the list), for 4.88 Crustdata credits.
- None of the new ones made the shortlist. Judge parked all 3 it had research on.
- I approved 4 founders from an earlier list. Writer drafted 4 messages. Nothing was sent.

One run. It shows the loop works. It doesn't show that the picks are good.

## Use it for real

The bots run in [OpenMausBot](https://github.com/milind-soni/OpenMausBot), on your own Claude login. I tested with version 0.1.215.

1. Start it from the terminal: `npx openmausbot`. The desktop app refuses changes from setup scripts, so connect first and move to it after.
2. Rewrite `team/skills/founder-voice/SKILL.md` so it sounds like you.
3. In this folder: `npm run connect`. It adds the five bots, gives each one only its own tools, and sets them to ask before anything else.
4. In OpenMausBot, sign in to Crustdata under Apps, MCP servers.
5. `npm run desk` opens the approval page. Fill in who you are and a test inbox.
6. Tell Control: "do the morning run".

It starts in pilot mode: every draft is addressed to your own inbox. Real founders stay in `~/founder-engine-data`, outside this folder.

## What it doesn't do

- It doesn't send. It has no tool for that.
- It doesn't read your inbox, calendar or calls. You paste in replies and notes.
- It doesn't open or scrape LinkedIn pages.
- It isn't a wall. A bot with full control of your computer could reach the ledger file, so keep them on "ask".

The reasons behind the design are in [docs/decisions.md](docs/decisions.md). The scoring is in [docs/scoring.md](docs/scoring.md).

Built by [Piyush Verma](https://github.com/builtbypiyush), with Claude writing the code. MIT licence.
