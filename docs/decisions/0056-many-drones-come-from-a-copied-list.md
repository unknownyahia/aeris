---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: website, backend
look-again: when a customer has more than 500 drones
---
# 56. Many drones come in as a copied list, all or none

**The question.** A company has 40 drones in an Excel list. How do they get into AERIS?

**We chose:** mark the lines, copy them, and put them into one field. AERIS shows what it understood of each line, and what is wrong with it. Then all of them are added in one step, or none. The model and the fleet are chosen once for the whole list.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| Load a file, as with tests | One way for everything | Tests come again and again from the same device, so a file pays. A list of drones is copied once in a lifetime, and saving it as the right kind of file is what people stumble over |
| One form for each drone | Nothing to learn | An hour of typing, and typing makes mistakes. The form is still there for the next single one |
| Add the good lines and leave out the others | Goes on at once | Then a part of the list is in, and nobody knows tomorrow which one |

**What would change our mind.** Customers whose lists change every week. Then the program that keeps the list should talk to AERIS itself.

**How we see whether it was right.** 40 drones are in after two minutes, and no line had to be typed again.
