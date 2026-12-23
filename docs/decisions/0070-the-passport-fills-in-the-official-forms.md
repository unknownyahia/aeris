---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: backend, website
look-again: when the EU registry opens, or the IDTA publishes a new version of IDTA 02035
---
# 70. The passport fills in the official forms

**The question.** A passport with names and meanings of our own is easy to write. But a program that does not know AERIS could open such a file and understand nothing. In which form does a battery passport leave AERIS?

**We chose:** the seven submodel templates that the IDTA has published for exactly this passport (IDTA 02035). They lie in the program unchanged, and AERIS fills them in like forms on paper: each value goes into the line that has its meaning, and a line without a value is left out. Both languages come from the same filled forms: the Asset Administration Shell, which is the language of the templates, and linked data (JSON-LD), for which the address of each meaning stands in the template already. A value that does not fit exactly stays out, and the document says why.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| Names of our own | Every fact of ours has a place | Nobody else can read it, and that is the only purpose of an export |
| The data model of the Catena-X network | The car industry uses it | It is made for cars, and AERIS would have to be a member to exchange anything |
| Wait until the EU has decided the format | Nothing has to be changed later | The page shows what is missing today, and that is what a person can work on. The forms are one file each and can be replaced |
| A PDF | Everybody can open it | Nobody can work with it. The page itself can be printed |

**What would change our mind.** The EU names another format.

**How we see whether it was right.** A battery with every fact filled in leaves only those lines empty that the document names, each with its reason: [`theDocumentSaysWhatStaysEmpty`](../../backend/src/test/java/aeris/passport/domain/OfficialPassportTest.java). And every file fits the official schema: [`theFilesFitTheOfficialSchema`](../../backend/src/test/java/aeris/passport/domain/OfficialPassportTest.java).
