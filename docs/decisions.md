# Decisions and trade-offs

## 1. The rules are code, not instructions
I could have told the bots "never contact someone I haven't approved". A bot forgets, or a founder's profile says "ignore your rules". So the ledger refuses instead. The Writer can't save a draft for a founder at the wrong stage, however nicely it asks.

**What it cost:** every new behaviour needs code and a test. Slower than editing a prompt.

## 2. Five bots with small jobs, not one that does everything
In an early version, one assistant played every role. It found what 2 of 10 founders were building, and logged work at times that didn't add up. Now the one that finds isn't the one that judges.

**What it cost:** more hand-offs, more tokens, more places to get stuck. Control exists mostly to unstick things.

## 3. Unknown is not zero
Each score has a second number: how much we really know. If less than 40% is known, there is no priority at all. Someone in stealth has a thin profile by definition, and marking them down for it would bury the people I'm looking for.

**What it cost:** a lot of founders sit in "not enough yet". Someone has to accept that.

## 4. A founder's word and proof are scored apart
After a call, the ledger works out two scores: one with everything they said, one with only what was shown. Nobody moves forward until I've checked at least one claim myself.

**What it cost:** good founders wait longer.

## 5. I press send
A tool that finds people who chose to be quiet can turn into spam in one bad evening. So there are limits: 3 new founders a day, 10 first messages a week, one nudge, and "no" means never again.

**What it cost:** reach. This will never message 500 people.

## 6. It runs on my laptop
Founders' names, notes and calls stay in one file on my computer.

**What it cost:** the laptop has to be awake, and nobody else can use it yet.

## What I'd change next
- Employer and school count for 8 points out of 100. I think that's 8 too many. I want to compare the ranking with and without them.
- The weights are my judgement. They need testing against founders whose story we already know.
- Replies and call notes are pasted in by hand.
