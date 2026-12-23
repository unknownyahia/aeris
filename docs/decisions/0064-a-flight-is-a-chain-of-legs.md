---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: backend, website, database
look-again: when a simulated drone has to fly around something
---
# 64. A simulated flight is a chain of legs

**The question.** A simulated drone moves all the time. Several people look at it, and all of them should see the same, smoothly. What goes over the line, and what is stored?

**We chose:** only the changes. A leg is a piece of the flight in which nobody changes anything: it says where the drone was, how it moves and when that ends. From this, its place at every moment can be worked out exactly. The backend and the browser know the same formula ([Leg.java](../../backend/src/main/java/aeris/flight/api/Leg.java) and [leg.ts](../../website/src/twin/leg.ts)), so the browser draws sixty pictures a second and hears something only when the pilot does something.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| Send the place twenty times a second | Easy to understand, no formula in the browser | A drone that stands still in the air for ten minutes would send 12,000 messages to each viewer, and it still jerks when one comes late |
| Let the browser of the pilot fly it | No server in between, no delay | The others would have to believe that browser, and with it the drone would fall out of the sky when the window closes |
| A physics engine on both sides | Wind, weight, collisions | Two engines never agree to the last digit. And nobody asked for wind |

**What would change our mind.** Trees to fly around, or several drones that avoid each other. Then the drone needs more than a formula.

**How we see whether it was right.** Eleven legs, with the places worked out in small steps by a third program, stand in [legs.json](../api/legs.json). Both programs are tested against them, to a hundredth of a millimetre: [`everyExampleOfTheContractComesOutTheSame`](../../backend/src/test/java/aeris/flight/domain/LegTest.java) and [`the browser and the backend work out the same place from the same leg`](../../website/tests/twin.test.mjs).
