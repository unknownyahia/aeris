# How good is AERIS, in numbers

"Good" is only a word until somebody measures it. This page is written by `aeris measure` and never by hand. Every measurement stays in `numbers.json`, also the bad ones. Each version is measured before it comes out, and a version that falls behind its goal does not come out.

**Measured on 2026-12-23**, version 1.0.0-draft, on 2 x Intel(R) Xeon(R) Processor @ 2.10GHz, 8 GB, Linux. A second AERIS with 1,000 drones, 1,500 batteries and 15,000 made-up tests, about twenty times the demo.

| What | Now | Goal | Reached | Before, on the same computer | How |
| --- | --- | --- | --- | --- | --- |
| Open the list of batteries | **306** ms | 1000 ms | yes |  | 20 people work at the same time, and each opens a page every 4 seconds. 95 of 100 pages are faster than this |
| Open one battery | **360** ms | 1000 ms | yes |  | The same |
| Pages in one second, when 20 people do not wait at all | **12** a second | at least 5 a second | yes |  | The most that this computer can do, and it also plays the 20 people |
| Save a test and get its result | **137** ms | 500 ms | yes |  | One after the other. 95 of 100 are faster than this |
| The first page after signing in | **8477** ms | 1000 ms | **no** |  | One person. After 30 seconds nobody waits any more |
| Sign in, from the first page to the last | **149** ms | 3000 ms | yes |  | The middle of 20 |
| What a phone loads to see its first battery | **225** KB | 300 KB | yes |  | Page, programs, styles and letters, packed |
| Start everything on this computer | **64** s | 180 s | yes |  | From nothing running to the first page. The programs are built already |
| Make a backup, load it somewhere else and compare everything | **14** s | 3600 s | yes |  | With all records of this fleet |
| Check every record of every history | **10** s | 600 s | yes |  | What the nights do in thirty parts |
| Memory of all programs together | **2309** MB | 4000 MB | yes |  | Right after all of this |

The times are those of the server. The way to the phone and the drawing of the page come on top, and a program without a browser cannot see them.

## How we work

| What | Now |
| --- | --- |
| Automatic tests | 895, and more than 200 attempts to break the rules of the database |
| Mistakes that we wrote down | 19, all with a guard |
| Found only after a version was out | 1 |
| The same mistake twice | 0 |
| Decisions with their reasons | 35 |

When the mistakes were found: while building 5, by another agent 4, by a check 1, by the drill 3, by measuring 1, by using it 4, after the release 1.

What was behind them: only the good case 6, believed and not looked 4, the wrong thing was measured 3, a change with a long shadow 2, unclear words 2, the test took another way 1, more was open than needed 1.

## What nobody has measured yet

These goals stand in the plan too. A program cannot reach them alone, so they stay open here until somebody can say more than "we believe so".

| Goal | What is missing | Package |
| --- | --- | --- |
| The same battery tested twice agrees within 2 points | A tester and a battery | 2.13 |
| An estimated health is within 3 points of the bench, on 20 batteries that it has never seen | Data of a pilot | 3.4 |
| Advice agrees with two experts in 8 of 10 cases, and never calls a dangerous battery good | Two experts | 3.6 |
| 9 of 10 technicians record a swap in less than 2 minutes, without help | Ten technicians | 2.10 |
| 100 drones send once a second for 24 hours, and no message is lost or counted twice | The live intake | 3.2 |
| AERIS works 99.9% of a month | A server that runs for a month | 5.3 |
| No open serious finding in an attack by professionals | An outside security test | 5.4 |
| Nobody is shut out by the design (WCAG 2.2 AA), in English and Arabic | An audit. An automatic test runs already | 4.11 |
