---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: website
look-again: when people press the link more than twice in a row
---
# 57. A link leads to the next drones

**The question.** The fleet has 1,000 drones, and a page shows 50. The plan said that the next ones come while scrolling. Do they?

**We chose:** a link, "The next drones", and one back to the first ones. The address says where one is, so it can be sent to a colleague, and the page works without any program in the browser. Filters and the search bring a drone faster than any scrolling.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| The next ones come while scrolling | No press, and the plan asked for it | Whoever opens a drone and goes back stands at the top again. With a keyboard or a screen reader, one never gets to what stands below the list. The browser holds more and more |
| Page 1, 2, 3 … 20 | One can jump | Nobody knows what is on page 14. The database has to count and skip everything before it |
| All 1,000 at once | The search of the browser finds everything | Heavy on a phone, and the first look takes longest |

**What would change our mind.** People who press the link more than twice in a row. Then the filters are missing something.

**How we see whether it was right.** `aeris measure`: the first page of 1,000 drones, with 20 people at once, in less than a second.
