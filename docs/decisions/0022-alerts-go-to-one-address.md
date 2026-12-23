---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: deploy, backend, website
look-again: when AERIS runs on a server
---
# 22. An alert goes to one web address

**The question.** How does somebody hear at night that AERIS stands still?

**We chose:** AERIS sends a short message to one web address, once when a problem begins and once when it is over. Slack, Teams, Discord and ntfy all give out such an address for free.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| E-mail | Everybody has it | It needs a mail server with a good name. Without one, the most important message lands in the spam folder |
| Prometheus with Alertmanager and Grafana | What large companies use | Three more programs to look after one. AERIS already offers its numbers in their format, so they can come later |

**What would change our mind.** When a server runs AERIS for customers, a service from outside also has to look whether the server is there at all.

**How we see whether it was right.** Every alert has a chapter in [operations.md](../operations.md) that says what to do, and [`WatchTest`](../../backend/src/test/java/aeris/operations/WatchTest.java) tests each of them.
