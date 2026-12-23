---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: backend, website, database
look-again: when an organisation needs more than twenty models
---
# 28. Every value of a battery model keeps the words of its maker

**The question.** Where do the 41 Ah come from that every health is compared with?

**We chose:** a person types them from the page of the maker, and AERIS keeps the words, the address and the day. A click opens the page.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| Read the pages of the makers by program | No typing | Pages change, and makers write the same thing in ten ways. A wrong capacity makes every battery of the model look better or worse |
| Let an AI read the data sheet | Fast, and often right | "Often" is not enough for the number below the line. It may prepare the form one day, and a person confirms every value |
| Only the number | Least work | Then nobody can check it, and an invented number lives on for years |

**What would change our mind.** When an organisation needs more than about twenty models.

**How we see whether it was right.** [`PartTypeApiTest`](../../backend/src/test/java/aeris/parts/PartTypeApiTest.java). Slips such as mAh for Ah are caught while typing.
