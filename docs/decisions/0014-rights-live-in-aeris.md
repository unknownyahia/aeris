---
status: in force
date: 2026-12-22
written: 2026-12-23
areas: backend, database
look-again: never
---
# 14. What somebody may do stands in AERIS and not in the token

**The question.** The token of the sign-in service can carry roles and lists. Should it?

**We chose:** no. The token says who the person is. AERIS looks up organisation and role in its own database, for every request.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| Roles and drones in the token | One question less for each request | The token would be too long from about 12 drones on, and a right that was taken away would still work until the token ends |
| Groups in Keycloak | One place for people | Then an owner needs access to the sign-in service to invite a technician |

**What would change our mind.** Only if looking it up takes longer than ten milliseconds.

**How we see whether it was right.** [`aThousandDronesFitIntoOneShortToken`](../../backend/src/test/java/aeris/identity/SeparationTest.java), and a removed right stops at the next click ([`RolesTest`](../../backend/src/test/java/aeris/identity/RolesTest.java)).
