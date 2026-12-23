---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: website, backend
look-again: when somebody wants a third language, or when people miss the values in an Arabic refusal
---
# 71. Two languages from one set of screens

**The question.** AERIS starts in Qatar, where a technician may prefer Arabic and a manager English, in the same organisation and about the same battery. Eighty screens said their words with one line at the top, `const t = text.battery`, and that line runs only once, when the file loads. How does every page speak the language of the person who reads it, from right to left where it has to?

**We chose:** `text` stays what every screen uses, but it is now a view that looks each word up when somebody needs it. The language comes from the request on the server and from the page itself in a browser. The Arabic file has the type of the English one, so a missing word is a mistake that nobody can ship. The address of a page is the same in both languages, and a cookie remembers the choice. A browser loads only the words of its own language. The backend writes the few sentences that it makes from data, the history, in both languages. Why it refuses something, it says in English only: the website has an Arabic sentence for each of the codes.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| A library for languages (next-intl, i18next) | Known to many people, with tools for translators | Our words are functions with rules for plurals and dates in TypeScript, and the compiler checks them. The library would bring files without that check, and more to load |
| The language in the address, `/ar/parts` | A search engine finds both | Everything lies behind a sign-in. A link that one colleague sends to another would open in the language of the sender |
| A hook in every component, `const t = useText().battery` | The usual way in React | Eighty files change, and helpers that are no components could not use it |
| Every sentence of the backend in Arabic, more than two hundred | Arabic refusals would name the values too | Each one would have to be kept right twice. The code says enough to act, and the history, which people read every day, is done |
| Arabic digits, ٣٤٫٠ | Common in some countries | The plate, the label and the display of the tester show 34.0, and people compare them. Whoever types ٣٤٫٠ is understood |

**What would change our mind.** A third language with other rules, or people who cannot act on an Arabic refusal.

**How we see whether it was right.** All pages are drawn in Arabic, and no sentence of the English file may stand on them: [`no sentence of the English file stands on any Arabic page`](../../website/tests/languages.test.mjs).
