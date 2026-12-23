---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: backend
look-again: when a tester is chosen whose files have a number for each test
---
# 41. The same device, battery and minute is the same test

**The question.** The same file comes twice, or the file of December holds the tests of November again. How does AERIS know what is there already?

**We chose:** a tester can test one battery only once at a time. So a test with the same device, the same battery, the same kind and the same minute is the same test. When the value is the same too, the row is "known already" and nothing happens. When the value is another one, the row is refused: two different results for one moment cannot both be right, and a correction is the way to change one. This also holds when somebody typed the test by hand before, or corrected it since.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| Compare the fingerprint of the file | Exact, and one line of code | A file that was opened and saved in Excel has another fingerprint, and the file of the next month always has |
| Ask for a number of each test | The usual way between programs | A table made by hand has none. Testers that have one can use it, and AERIS keeps it (`externalKey`) |
| Store everything and let people sort it out | Nothing is ever refused | One battery with every test twice looks as if somebody had measured twice. "A second test says the same" would be a lie |

**What would change our mind.** A tester that really measures two batteries with the same number in the same minute, or files that round the time to whole hours.

**How we see whether it was right.** How often "known already" stands next to a row that somebody then types by hand.
