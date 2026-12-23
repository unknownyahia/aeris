---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: backend, website
look-again: never
---
# 65. An order to steer counts for three seconds

**The question.** A pilot pushes the stick forward. Then the connection breaks, or the computer goes to sleep. What does the drone do?

**We chose:** after three seconds without a word it keeps its place, and it lands before the battery is empty. As long as the stick is pushed, the browser says so again every 1.2 seconds. Steering is only for the person who took off. Stopping and landing is open to everybody who may change what is in the drone.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| Fly on until the next order | Fewer messages | A lost "stop" is the one message that must not get lost |
| Notice that the connection is gone, and stop then | Nothing to repeat | A line can look alive for minutes after it has died |
| Land at once | On the ground nothing can happen | Below the drone may be a pond, or a person. Whoever stops first can still decide |
| Only the pilot can stop it | Nobody disturbs | Whoever sees the danger is not always the one with the sticks |

**What would change our mind.** Nothing for a drone. Real autopilots do the same and call it a failsafe.

**How we see whether it was right.** The rule stands in one place, [Autopilot.java](../../backend/src/main/java/aeris/flight/domain/Autopilot.java), without a clock and without a network, so its test lets hours pass in a moment. The browser is tested for its part: [`Stop overtakes everything, and the stick has to go back to the middle first`](../../website/tests/twin.test.mjs).
