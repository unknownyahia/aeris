---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: backend, tools
look-again: when a tester can only send a fixed key
---
# 25. A battery tester has an account that can do one thing

**The question.** A tester should send its results itself. How does AERIS know that it is this tester?

**We chose:** an account of its own at the sign-in service, made by whoever runs AERIS. It can send tests of this one device and see nothing.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| A long key in the settings of AERIS (API key) | Every program can do that | We would have to build storing, renewing and blocking keys ourselves, and the sign-in service can do all of it |
| A certificate for each device | The strongest proof | Nobody in a workshop can renew a certificate |
| The tester uses the account of a person | Nothing to build | Then every test carries the name of somebody who was not there |

**What would change our mind.** If the makers of testers can only send a fixed key, we accept one in front of the account.

**How we see whether it was right.** `A tester sends its results itself, and can do nothing else` in the self-test, and [`DeviceApiTest`](../../backend/src/test/java/aeris/evidence/DeviceApiTest.java).
