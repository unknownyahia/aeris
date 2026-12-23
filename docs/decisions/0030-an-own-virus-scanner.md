---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: backend, deploy
look-again: when a small computer has no room for it
---
# 30. A virus scanner of our own looks at every file

**The question.** A report comes from somebody else's computer. What if there is a virus in it?

**We chose:** ClamAV, a free scanner, in a program of its own that reaches nothing. Until it has looked, only the person who brought the file can open it.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| A service on the internet | Knows more viruses | Every report of our customers would be sent to a stranger |
| The scanner of the computer (Windows Defender) | It is there already | It does not look into Docker, and it takes a file away without telling AERIS |
| No scanner, because AERIS never runs a file | No extra gigabyte of memory | The file runs on the computer of the person who opens it. That person trusts AERIS |

**What would change our mind.** If its gigabyte of memory is too much for a small computer, a switch could turn it off, and the page would say so.

**How we see whether it was right.** [`theVirusThatEveryScannerKnowsEndsAsBlocked`](../../backend/src/test/java/aeris/evidence/FileApiTest.java), and the self-test with the real scanner.
