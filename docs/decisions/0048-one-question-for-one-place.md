---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: backend, website
look-again: when two batteries have to be swapped as a pair
---
# 48. One question for one place in a drone

**The question.** People put a battery in, swap it, or take it out. At first there was one address for each, with its own rules and its own words. Which question does the phone ask?

**We chose:** one question for one place, "what is in it from now on?", and one address for it: `PUT /drones/{droneId}/slots/{slot}`. The answer says what came out, what went in and where it came from. The person sends the version of the drone that was on the page, so nobody writes over a change that they have not seen. A battery that is still in another drone comes out there at the same moment, but only when the person has read that. Whatever stands in the history is still "installed", "replaced" or "removed", as before.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| Three addresses: install, remove, replace | They were there already | The phone has to know first which of the three it is, and it is another one a second later when somebody else was faster |
| Take the battery out of the other drone without asking | One line less to read | It is the one moment when somebody notices that the wrong battery is in the hand |
| Always refuse a battery that is still in another drone | Nothing happens by mistake | In a field, people swap first and write later. Then the phone would send them to another page, twice |
| "Undo" deletes the entry | The history looks tidy | Nothing is ever deleted (decision 9). Going back is a new entry, with its reason |

**What would change our mind.** A drone in which two batteries have to be swapped as a pair, because one without the other is dangerous. Then one question needs two places.

**How we see whether it was right.** A swap takes three taps after the scan, and a test counts them. In a workshop we would look how often people press "That was a mistake".
