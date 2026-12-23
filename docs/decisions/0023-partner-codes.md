---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: backend, database, website
look-again: when people do not find the code
---
# 23. Organisations find each other with a code

**The question.** An owner wants to share a battery with a shop. How does AERIS know which shop?

**We chose:** the shop tells its partner code, ten characters, by phone or on its invoice. There is no list to look through.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| A list of all organisations | Easy to find somebody | Everybody could see who works with AERIS. For our customers that is a secret |
| The e-mail address of somebody there | Everybody knows it already | AERIS would have to say whether an address is known, and that tells strangers who is a customer |
| Search by name | Natural | Two shops with nearly the same name, and the battery goes to the wrong one |

**What would change our mind.** If people call us because they do not find the code.

**How we see whether it was right.** [`SharingApiTest`](../../backend/src/test/java/aeris/parts/SharingApiTest.java). How long guessing would take is worked out in the [threat model](../security/threat-model.md).
