---
status: in force
date: 2026-12-22
written: 2026-12-23
areas: website, database
look-again: on 2027-06-01
---
# 15. The browser holds only a random word

**The question.** After signing in, something has to remember who sits there. Where?

**We chose:** in the database, encrypted. The browser gets a random word in a cookie that no script can read. The server of the website keeps the tokens and renews them.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| The tokens in the browser | The usual way of many examples | Any foreign script in the page could steal them |
| The tokens encrypted in the cookie | No table needed | A session could not be ended from outside, and the cookie would be sent with every picture |
| A finished library for sessions | Less code of our own | The ones for Next.js keep the tokens in the cookie, or cannot renew them for two requests at the same moment |

**What would change our mind.** If such a library learns both, ours can go. It is about 500 lines.

**How we see whether it was right.** Signing out ends the session everywhere: [`an old cookie opens nothing`](../../tools/lib/start-check.mjs).
