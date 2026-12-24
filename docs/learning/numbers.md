# How good is AERIS, in numbers

"Good" is only a word until somebody measures it. This page is written by `aeris measure` and never by hand. Every measurement stays in `numbers.json`, also the bad ones. Each version is measured before it comes out, and a version that falls behind its goal does not come out.

**Measured on 2026-12-24**, version 1.0.0, on 2 x Intel(R) Xeon(R) Processor @ 2.10GHz, 8 GB, Linux. A second AERIS with 1,000 drones, 1,500 batteries and 15,000 made-up tests, about twenty times the demo.

| What | Now | Goal | Reached | Before, on the same computer | How |
| --- | --- | --- | --- | --- | --- |
| Open the list of batteries | **173** ms | 1000 ms | yes | 195, 237, 306 | 20 people work at the same time, and each opens a page every 4 seconds. 95 of 100 pages are faster than this |
| Open the fleet, the first 50 of 1,000 drones | **189** ms | 1000 ms | yes | 222, 203,  | The same |
| Open one battery | **186** ms | 1000 ms | yes | 173, 194, 360 | The same |
| Pages in one second, when 20 people do not wait at all | **19** a second | at least 5 a second | yes | 19, 20, 12 | The most that this computer can do, and it also plays the 20 people |
| Save a test and get its result | **120** ms | 500 ms | yes | 117, 129, 137 | One after the other. 95 of 100 are faster than this |
| Open the work queue, the first page after signing in | **196** ms | 1000 ms | yes | 196, 203, 8477 | The same |
| Sign in, from the first page to the last | **181** ms | 3000 ms | yes | 156, 186, 149 | The middle of 20 |
| What a phone loads to see its first battery | **270** KB | 300 KB | yes | 270, 270, 225 | Page, programs, styles and the letters that every page needs, packed. Photos come on top |
| What a phone loads to see what is behind a label | **53** KB | 100 KB | yes | 53, 53,  | The public page. No program runs on it, so none is loaded |
| Start everything on this computer | **58** s | 180 s | yes | 54, 61, 64 | From nothing running to the first page. The programs are built already |
| Make a backup, load it somewhere else and compare everything | **12** s | 3600 s | yes | 12, 12, 14 | With all records of this fleet |
| Check every record of every history | **10** s | 600 s | yes | 10, 11, 10 | What the nights do in thirty parts |
| Memory of all programs together | **2284** MB | 4000 MB | yes | 2269, 2323, 2309 | Right after all of this |

The times are those of the server. The way to the phone and the drawing of the page come on top, and a program without a browser cannot see them.

## How we work

| What | Now |
| --- | --- |
| Automatic tests | 880, and more than 200 attempts to break the rules of the database |
| Mistakes that we wrote down | 78, all with a guard |
| Found only after a version was out | 6 |
| The same mistake twice | 6 |
| Decisions with their reasons | 75 |

When the mistakes were found: while building 19, in a review 6, by a check 15, by the drill 3, by measuring 7, by using it 22, after the release 6.

What was behind them: only the good case 28, believed and not looked 17, a change with a long shadow 9, the test took another way 8, the wrong thing was measured 5, one thing in two places 4, more was open than needed 4, unclear words 3.

## What nobody has measured yet

A program cannot find these out alone. So they stay open here until somebody can say more than "we believe so".

| Goal | What is missing |
| --- | --- |
| The same battery tested twice agrees within 2 points | A tester and a battery |
| 9 of 10 technicians record a swap in less than 2 minutes, without help | Ten technicians |
| AERIS works 99.9% of a month | A server that runs for a month |
| No open serious finding in an attack by professionals | Somebody who attacks it |
| Nobody is shut out by the design (WCAG 2.2 AA), in English and Arabic | An audit by people. An automatic test runs already |
