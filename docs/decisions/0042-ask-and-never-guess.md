---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: backend, website
look-again: never
---
# 42. What a file leaves open is asked once, and never guessed

**The question.** `34,250` is 34 and a quarter in Germany and thirty-four thousand in Britain. `07/12/2026` is in December in Doha and in July in Dallas. `09:35` is a different moment in Doha and in London. The file does not say which.

**We chose:** first the rest of the file. One `34.2` or one `13/12/2026` in it makes everything clear, and nobody is asked. When the file stays silent, or says both, the page shows the first such value and asks one question for the whole file. The answer is kept with the import, so in ten years somebody can still see how it was read. The clock is chosen in the form, with the one of Qatar on top.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| Go by the language of the browser | Nobody is ever asked | The file comes from the tester, and the tester does not know the browser. A wrong guess gives 34,250 Ah, or a test in July |
| Allow one form only, `2026-12-07` and a dot | Simple, and always clear | Excel changes both by itself when somebody opens and saves the file |
| Guess what makes sense, because no battery has 34,250 Ah | It works for capacities | It does not work for energy, for resistance or for days, and nobody could say when AERIS guessed |

**What would change our mind.** Nothing. AERIS may ask better, and it does not guess.

**How we see whether it was right.** No test has to be corrected because its day or its decimal sign was read wrongly. The page Reports counts the reasons.
