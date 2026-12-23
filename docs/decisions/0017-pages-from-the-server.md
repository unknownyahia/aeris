---
status: in force
date: 2026-12-22
written: 2026-12-23
areas: website
look-again: when more than one person works on the design
---
# 17. Pages come finished from the server, with our own building blocks

**The question.** How is the website built?

**We chose:** Next.js makes each page on the server. Buttons, tables and forms are our own, and all colours stand in one file.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| A program in the browser that loads everything (single page) | Feels like an app | A phone in a field would first load a megabyte, and tokens would have to be in the browser |
| A finished set of components, such as Material or shadcn | A hundred parts on the first day | AERIS would look like a thousand other tools, and half of the code would be there to change that look |
| A tool without code | Quick first pages | The health of a battery with its uncertainty is not in any box |

**What would change our mind.** If more than one person works on the design, a library for the difficult parts (calendars, long tables) can come in below our own look.

**How we see whether it was right.** The weight of a page in [the numbers](../learning/numbers.md), and no violation in the automatic test for people who cannot see well.
