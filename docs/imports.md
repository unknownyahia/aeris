# Many tests from one file

Whoever has fifty results does not type them. On the page Parts, "Load test results" takes a table, shows every row, and saves nothing before somebody presses "Add 48 tests".

To try it, open the demo and press "Take a table to try". It fits the batteries of the demo, and it has the mistakes that happen to everybody: a value in mAh, a letter O instead of a zero, the same row twice.

## The table

One row for each test. Make it in Excel, in Google Sheets or in the program of the tester, and save it as CSV. In Excel that is "CSV UTF-8". The names stand in the first row, in any order. Capitals and spaces do not matter: "Capacity (Ah)" is `capacity_ah`.

| Column | What stands there | Needed? |
| --- | --- | --- |
| `battery` | Your own code, the serial number of the maker, or any other number on the battery | always |
| `tested_at` | Day and time, like `2026-12-07 09:35` | for tests |
| `capacity_ah` | What came out of the full battery, in Ah | this one or the next |
| `resistance_mohm` | Resistance of the whole pack, in mΩ | this one or the one before |
| `capacity_uncertainty_ah` | Plus or minus, in Ah. Without it, the number in the form counts for all rows | |
| `energy_wh`, `current_a`, `cutoff_v`, `start_c`, `max_c` | What your protocol asks for: energy, discharge current, cut-off voltage, temperature at the start and the highest one | |
| `cycles` | Charge cycles so far | |
| `note` | What somebody should know | |

Other columns stay out, and the page names them. Nobody believes that something was read when it was not.

A table with nothing but the column `battery` is a list. AERIS registers the batteries that it does not know yet. That is the fast way to begin with a hundred of them.

At most 10,000 rows, 2,000 batteries and 5 MB. Make two files of a larger one.

## What becomes of a row

| Result | When |
| --- | --- |
| **New** | It comes in. A strange value comes in too, with a sentence next to it: "More than the test before. Is it the same battery?" |
| **Known already** | The same device tested this battery in this minute before, and the value is the same. So the same file twice adds nothing |
| **Not added** | AERIS does not know the battery, a value cannot be true, or it cannot read the row. The reason stands there, with a proposal where there is one: "Did you mean 25.3 Ah?" |

Every row is in one of these three, and the numbers above the table add up to the number of rows.

- **A battery that AERIS does not know** can be registered on the same page. Its tests are new rows after that. When a number is nearly the same as one that AERIS knows, it is not chosen by itself: BAT-O142 is probably BAT-0142.
- **All or nothing.** Either all new rows come in or none. Nobody has to find out which half is there.
- **What the file leaves open, AERIS asks.** `34,250` can be 34 and a quarter or thirty-four thousand, and `07/12/2026` can be in July or in December. When another row of the same file makes it clear, nobody is asked. When nothing does, the page asks once for the whole file. It never guesses.
- **The clock.** A time without a zone is the time of the clock that somebody chose in the form. A time that says it itself, like `2026-12-07T09:35+03:00`, is taken as it is.

## When it was the wrong file

"Take back 48 tests" takes all of them back at once, with a reason. Whoever added the file can do it for 24 hours, and whoever corrects tests can always do it. The tests stay readable with their reason, the results are calculated without them, and the right file can come in at once. A test that somebody has corrected or taken back alone before stays as that person left it.

## Where a test came from

Every test knows its file and its row. On the page of a battery, "File" leads to the row. AERIS keeps the file itself, with its fingerprint, so somebody can still look in ten years.

A file that nobody confirmed goes away after seven days.

## Teach AERIS another kind of file

The files of a certain tester look different. One class teaches AERIS to read them:

1. Get at least three real files of this tester: a good one, one with a broken test, one from another version of its program. Never write a reader from a description alone.
2. Write one class like `BenchCsv` (`backend/src/main/java/aeris/evidence/domain`). It implements `ImportAdapter`: a name, a version, and `read`, which gives back the rows. What it cannot know, it asks: one question for each.
3. Add it to the list in `ImportLook`, and its name to `adapter` in the contract.
4. Its test reads the three real files, without the names of customers.

What a row means for AERIS, whether it is new, known or refused, is the same for every kind of file and needs no second line. When the same file would be read in another way than before, the version goes up. Both stand next to every import.
