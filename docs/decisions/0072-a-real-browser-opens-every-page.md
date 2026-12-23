---
status: in force
date: 2026-12-24
written: 2026-12-24
areas: website, tools
look-again: when the tests in the browser take longer than twenty minutes, or when one fails twice without a reason
---
# 72. A real browser opens every page

**The question.** Almost 300 fast tests draw our screens without a browser, and the self-test talks to a running AERIS like a program does. Who notices that a page is wider than a phone, that a button lies under a bar, or that the browser refuses a file? Until now, a person did. 17 of our first 60 mistakes were found only by using AERIS.

**We chose:** Playwright with axe, against a second AERIS with the real programs (`./aeris start --check --browser`). The pages come from the folders of the website, so nobody has to remember a new one. Each of them opens in four looks: English on a computer by day, Arabic on a computer by night, Arabic on a phone by day, English on a small phone by night. So every pair of language, size and light is there once. Next to them stand the ways that people go: a swap without a signal, a flight that a colleague stops, a decision, a lost label, a file with tests that was the wrong one, a battery shown to another organisation. An error in the console of the browser fails a test, too.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| Only fast tests | They need seconds, and they never wait for anything | They know no sizes, no real cookies and no second person |
| Cypress | Pleasant for watching a test while writing it | It lives inside of one page. Our ways need two people in two browsers, a second tab and a lost signal |
| Pictures of all pages, compared with the ones before | It sees every changed pixel | It also sees each change that we want, and then somebody looks at 200 pictures. A tired person accepts all of them |
| Real phones from a service | It is the real thing | It costs money every month, and AERIS would have to be open to the internet |

**What would change our mind.** Tests that sometimes fail without a reason. A check that people learn to ignore is worse than none, so they are never repeated until they pass.

**How we see whether it was right.** [numbers.md](../learning/numbers.md) counts how mistakes are found. "By using it" has to become rare.
