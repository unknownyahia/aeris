---
status: in force
date: 2026-12-22
written: 2026-12-23
areas: backend, website, deploy
look-again: when it needs more care than it saves
---
# 13. Keycloak looks after signing in

**The question.** People need accounts, passwords, a second step, and protection against guessing. Do we build that?

**We chose:** no. Keycloak does it, a free program that runs on our own computer. It only says who somebody is. AERIS never sees a password.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| Build it ourselves | No large program next to ours | Signing in is where most mistakes hurt, and others have made them already |
| A service in the cloud, such as Auth0 | No work at all | The accounts of our customers would lie with a third company, in another country, with a price for each person |
| Only "Sign in with Google or Microsoft" | No password to forget | Many workshops have neither. It can be added to Keycloak later |

**What would change our mind.** If it needs more care than it saves. It uses about 700 MB of memory and has a new version every three months.

**How we see whether it was right.** The [25 attacks](../../tools/lib/sign-in-check.mjs) of the self-test. Two mistakes with its updates stand in [mistakes 6 and 7](../learning/mistakes.md).
