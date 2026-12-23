# How AERIS learns

Nine principles hold for everything here: for the plan, the code, the screens, the way we work, and for what AERIS does for its customers. They were set on 23 December 2026.

| Principle | What it means here | Where it lives |
| --- | --- | --- |
| 1. Never the same mistake twice | See it, find its cause, change something, prove that it holds | [mistakes.md](mistakes.md). `aeris check` fails when a mistake has no guard |
| 2. Everything can change | Nothing is built as if it were final. Every decision says what would change it | "What would change our mind" in every decision. A version only adds to the database, so we can always go on and always go back |
| 3. The whole history | Nothing is deleted: no test, no decision, no measurement, no mistake | Git, the sealed history of every battery, `numbers.json`, and this folder |
| 4. Why, and why not | Every decision names the reason and the ways that we did not take | [docs/decisions](../decisions). At least two other ways, each with its good side |
| 5. An open mind | The best argument wins, whoever has it | Every decision names the good side of the ways that were not taken. Decisions come back when their day has come: `./aeris why --again` |
| 6. Nothing is hidden | What does not work stands next to what works | "What is still open" next to every attack in the [threat model](../security/threat-model.md), the goals that nobody has reached in [numbers.md](numbers.md), and what was never tried in the [README](../../README.md) |
| 7. Learn from what exists | Before building, look at how others solved it: standards, papers, open programs, our own code | Decisions name their sources: [MADR](https://adr.github.io/madr/), [OWASP](../security/asvs-level-2.md), the maker of a tool, a law |
| 8. Not too much and not too little | The smallest thing that does the whole job | What nobody uses goes away ([decision 63](../decisions/0063-one-way-for-everything.md)). And the worst case is tried first: a thousand drones, an empty company, two people at the same moment |
| 9. Measure, do not guess | "Fast", "safe" and "good" need a number | `aeris measure`, [numbers.md](numbers.md). A version that falls behind its goal does not come out |

## The loop

```
See it  ->  find the cause  ->  plan a way around it  ->  build it  ->  prove it  ->  look again
```

1. **See it, and do not live with it.** A test fails, a number is over its goal, a person stumbles. Whoever sees it writes it down, however small.
2. **Find the cause.** Ask "why" until the answer is something that we can change. "Somebody was careless" is never the answer. The question is what let it happen.
3. **Plan.** Is there a way that makes this kind of mistake impossible? Then take it. Otherwise a test, a check or a rule that notices it early.
4. **Build it and prove it.** The guard has to fail without the repair. Try it once.
5. **Look again.** [numbers.md](numbers.md) counts what is behind our mistakes. The kind that comes most often gets the next guard.

## Write down a mistake

At the top of `mistakes.md`, with the next number:

```
## 20. What went wrong, in one line
2026-12-23. Found by a check. Behind it: only the good case. Areas: backend, website.

**What happened.** What somebody saw, in two or three sentences.

**Why.** The cause, not the person.

**What we changed.**

**What stops it.** [`the name of the test`](../../path/to/the/test)

**What we learned.** One sentence that helps somebody with another problem.
```

The words after "Found" and "Behind it" come from a short list, so they can be counted. `aeris check` names the list when a word is not in it. When an old mistake came back, add its number at the end of the line: `The same as 12.` That is the number that has to stay zero, and it asks for a better guard.

## Write down a decision

A new file in `docs/decisions`, with the next number. The form follows [MADR](https://adr.github.io/madr/), which many projects use, in our own words. Look at [decision 9](../decisions/0009-a-history-that-proves-itself.md) for an example. A decision is never deleted or rewritten. When another one takes its place, its status becomes `replaced by 40`, and the new one says why.

Not everything is a decision. Write one when somebody could ask in a year "why on earth did they do it like this?".

## What was learned finds whoever needs it

- `./aeris why photo` shows everything that was learned about photos. Whoever begins to change something types this first.
- `./aeris why --again` shows the decisions whose day has come.
- `./aeris check` fails when a mistake has no guard any more, when a decision has no alternatives, or when a link leads nowhere.

## A look at everything at once

Before version 1.0.0, each principle was held against the whole of AERIS: every table, every address, every page, every document. A new part gets this look when it is made. The whole gets it before each new first number.

| Principle | What we looked at | What we found, and what came of it |
| --- | --- | --- |
| 1. Never the same mistake twice | What is behind our mistakes | "Only the good case" comes most often. So a program now tries what nobody types ([decision 74](../decisions/0074-a-program-tries-what-nobody-types.md)). One old mistake had come back in another form ([64](mistakes.md)), and its guard knows the kind now, and not only the message |
| 2. Everything can change | What an update takes away, and whether people lose anything | Every record goes along, sealed and complete. When a version has to leave the program before it behind, it says so in advance ([decision 69](../decisions/0069-a-new-first-number-leaves-the-old-behind.md)) |
| 3. The whole history | Every right of the program to change a value | Five things forgot what they had been before. Now a list says for each right who keeps the past ([decision 73](../decisions/0073-the-organisation-keeps-its-past-too.md)) |
| 4. Why, and why not | Every decision | Each names at least two other ways and their good side. A check counts them |
| 5. An open mind | Which decisions are due again | None on this day. Each says what would bring it back |
| 6. Nothing is hidden | What the documents promise | Selling a whole drone works in the database and has no page. [access.md](../access.md) says so now |
| 7. Learn from what exists | What others use for tests in a browser and for strange input | Playwright and axe came in ([decision 72](../decisions/0072-a-real-browser-opens-every-page.md)), Schemathesis did not, with the reason |
| 8. Not too much and not too little | Functions, styles, columns and addresses that nobody uses | Three small pieces of the website and eight columns of the database went away. Nothing had read them any more |
| 9. Measure, do not guess | Every goal, with a thousand drones | [numbers.md](numbers.md) |

## In AERIS itself

The same loop is what AERIS does for its customers. A to-do shows a problem, the tests show the cause, a person decides and writes why, and weeks later AERIS asks how it turned out. [How AERIS works](../how-it-works.md) says where each principle shows in the product.
