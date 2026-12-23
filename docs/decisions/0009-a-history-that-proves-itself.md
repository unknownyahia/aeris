---
status: in force
date: 2026-12-22
written: 2026-12-23
areas: database, backend, tools
look-again: when somebody wants a proof that does not depend on us
---
# 9. The history proves by itself that nobody changed it

**The question.** A used battery is worth what its history is worth. Why should a buyer believe it?

**We chose:** seals and a fingerprint outside. Every record is sealed together with the one before it, the database refuses changes, and every night one fingerprint of all histories leaves the database.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| A list of who changed what | Usual, and easy to read | Whoever can change the record can also change the list |
| A blockchain | Nobody controls it alone | It costs money for every record, it can never forget anything about people, and it proves no more than a fingerprint in a second place |
| A stamp from an outside service for every night | Proves the time to strangers too | It needs the internet and a contract. The file of fingerprints is made so that this can be added later |

**What would change our mind.** When a court, an authority or a large customer wants a proof that does not depend on us, the nightly fingerprint also goes to an outside time stamp service.

**How we see whether it was right.** [`it finds a perfect forgery`](../../tools/lib/start-check.mjs): the self-test forges a history with all rights, and AERIS finds it. [What it does not prove](../protected-history.md) is written down too.
