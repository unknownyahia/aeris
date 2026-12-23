---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: website
look-again: when browsers throw away what we keep
---
# 49. What cannot be sent waits in the browser

**The question.** Drones fly where there is no signal. What happens to a test or a swap that somebody saves there?

**We chose:** everything that a person saves on the phone goes through one outbox. It is kept in the browser first (IndexedDB) and sent then, to one address of the website (`/send`). Every try carries the same key, so AERIS stores it once, also when only the answer got lost. The outbox tries again when the signal is back, when somebody looks at the page, and every few seconds up to a minute. What somebody typed and did not save is kept in the same way, for six days. Each thing carries the mark of its person, and signing out takes the own things away.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| "It did not work, try again" | Nothing lies on the phone | After the third time, people write it on paper, and the paper stays in the car |
| A service worker now, so that AERIS opens without a signal | The page also opens after the phone was off | It keeps pages and programs of AERIS on the phone, and an old one can show old facts. That needs work of its own, and the outbox stays the same under it |
| Background Sync, the browser sends by itself | Sends when no page is open | Only one family of browsers has it. iPhones do not |
| `localStorage` | Two lines of code | It holds no photos, stops at 5 MB, and stops the page while it writes |
| Encrypt what lies there | A lost phone tells less | The key would lie next to it. The lock and the encryption of the phone do this better |
| An app from a store | It can do all of this | Two more programs to build, test and update. The website does what a technician needs |

**What would change our mind.** Browsers that throw away what we keep: then we ask them to keep it (`navigator.storage.persist`). A customer whose rules forbid data on phones: then the outbox becomes a setting.

**How we see whether it was right.** In a workshop: how many things waited longer than an hour, and whether one was ever lost. The page `/waiting` shows it to the person.
