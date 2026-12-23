---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: website
look-again: when somebody wants to see the real shape of a drone
---
# 67. The drone in space grows out of the drawing

**The question.** The page of a drone has a drawing of it from above. Now there is also a drone in space. Where does its shape come from?

**We chose:** from the same points ([shape.ts](../../website/src/twin/shape.ts)). The program builds arms, motors, propellers and batteries from them, for one motor or for sixteen. The view begins exactly over the drawing, so the drawing seems to stand up. It is made with three.js alone, which loads only when the page is already there.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| A finished model from a 3D program | More detail, looks real | It would show one drone, and every customer has another one. A picture that shows the wrong number of motors is worse than none |
| A game engine, translated for the browser | Beautiful light, and tools for everything | A long wait before the first picture, and it speaks to no screen reader |
| React components for 3D (react-three-fiber) | Less code | Three more libraries for one drone and one field. The stage under both pages has less than 200 lines |

**What would change our mind.** A maker who gives us the real shape of its drone.

**How we see whether it was right.** Without 3D, the drawing stays and nothing is missing: every part is also a button and a line in the list. The automatic test for accessibility finds nothing in both cases. And [`any number of motors fits into the picture, and no propeller touches the next one`](../../website/tests/drones.test.mjs).
