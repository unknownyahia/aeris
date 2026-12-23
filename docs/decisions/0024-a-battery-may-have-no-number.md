---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: backend, database, website
look-again: when every battery comes with a code of its maker
---
# 24. A battery may have no number, but never without a reason

**The question.** The number of the maker is worn off, glued over, or on two batteries. What is the identity of a battery?

**We chose:** the own code of the organisation. The numbers of the maker are facts about the battery, each with a beginning, an end and a reason. A battery without a number needs a sentence that says why.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| The number of the maker is the identity | No second code | Used batteries have worn plates, and two batteries can carry one number |
| Refuse a battery without a readable number | Clean data | Then people type an invented one |
| Accept an empty field | Quick | Later nobody knows whether the number was missing or somebody was lazy |

**What would change our mind.** When every battery comes with a code of its maker that a phone can read, as the EU wants from 2027 on.

**How we see whether it was right.** [`PartIdentityApiTest`](../../backend/src/test/java/aeris/parts/PartIdentityApiTest.java), and later the share of batteries without a number.
