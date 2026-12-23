---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: backend, website
look-again: when experts for batteries know better limits
---
# 36. What supports a result and what could speak against it, side by side, and no number for how sure it is

**The question.** A battery has 83% left. How does a person see whether to believe it?

**We chose:** three short lists right below the number: what supports it, what could speak against it, and what would make it surer. The backend finds them with fixed rules (`HowSure.java`, written down in docs/how-it-works.md), so the website, the phone, the passport and a partner's program hear the same. A person weighs them. AERIS never changes the result because of them.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| One number, "87% sure" | Read in a second, easy to sort by | Nobody could say what 87% means, and nobody could check it with a calculator. It would look exact and be made up |
| Only the plus or minus of the test | It is honest and it was there already | It says how exact the device is. It is silent about a mistyped value, the wrong battery, or a second test that disagrees |
| Hide a result as soon as something speaks against it | Nobody relies on a wrong number | Then a remark "looks new" would hide it too, and people would stop writing remarks |
| Let the website find the reasons | Less work today | The phone, the decision and the passport need the same rules, and one rule in two places drifts apart |

**What would change our mind.** Experts of batteries who know better limits: 14 days for a second test, and 10 points in 90 days for "fast" are a starting point, like the 80 and 60 of "Good" and "Weak".

**How we see whether it was right.** How often a corrected test had something against it before somebody corrected it. If it was rarely so, the rules look at the wrong things.
