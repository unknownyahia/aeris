---
status: in force
date: 2026-12-24
written: 2026-12-24
areas: backend
look-again: when a strange input finds its way past this test
---
# 74. A program tries what nobody types

**The question.** "Only the good case" is behind a third of our mistakes. Each address has tests for wrong inputs, but only for those that somebody thought of. How do we meet the others before a stranger does?

**We chose:** one test that reads the API file. For each address it makes a body with everything in it, with real things of a real organisation. Then it puts one strange value after the other into every place: nothing, a list, a text of 20,000 letters, a sign that is none, a number of 26 digits, the year 999,999,999. The path, the words behind the question mark and the headers get the same. AERIS may refuse all of it, but only in the words of the contract, and it never answers 500. That is about 8,300 requests in less than a minute, with every check.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| [Schemathesis](https://schemathesis.io) | Made for this, and it knows more tricks. It also makes inputs up by chance and shrinks them | A second language with its own packages, and it talks to a system from outside. It would need our people, our batteries and our signed tokens first. Our tests have all of that already, and compare each answer with the same file |
| RESTler of Microsoft Research | Finds chains of requests that hurt together | The same, and it needs hours |
| More tests by hand | Each one says why it is there | It stays with what somebody thinks of. That is the mistake itself |

The list of strange values is short and fixed, so the test finds the same today and tomorrow. Inputs made by chance would find more, and sometimes fail for somebody who changed nothing.

**What would change our mind.** A strange input that finds its way past this test. Then Schemathesis runs next to it, once a night.

**How we see whether it was right.** [Mistake 63](../learning/mistakes.md) was found on the first day. After that, this kind should only be found by [`everyAddress`](../../backend/src/test/java/aeris/shared/StrangeInputTest.java).
