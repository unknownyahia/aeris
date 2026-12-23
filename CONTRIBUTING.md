# How AERIS is written

These are the rules that the code follows. Most of them have a test behind them, and a story: something went wrong once ([mistakes](docs/learning/mistakes.md)), or there were several ways and one was chosen ([decisions](docs/decisions)).

| You need | Look here |
| --- | --- |
| How the whole system fits together | [docs/how-it-works.md](docs/how-it-works.md) |
| Who may see and do what | [docs/access.md](docs/access.md) |
| Web addresses, requests, answers and error codes | [docs/api/openapi.yaml](docs/api/openapi.yaml) |
| Tables, rules and the reasons behind them | the SQL files in `backend/src/main/resources/db/migration`, which begin with comments |
| How a screen looks and behaves | `/ui` while the website runs in development |
| Buttons, tables, messages, the caliper | `website/src/ui`, colours and sizes in `tokens.css` there |

## Backend

1. **Modules.** Inside a module: `api` (what other modules may use), `application` (services), `domain` (rules without Spring), `web` (controllers), `internal` (database, messages). A module uses only the `api` package of another one. The table in `docs/how-it-works.md` says which module may use which, and `ModuleWallsTest` checks it. A new module gets its line in the table first.
2. **Who is asking.** Every service method runs in a transaction, and the transaction carries the organisation and the person (`RowRulesTransactionManager`). A question to the database outside of a transaction fails in every test. Never pass an organisation in from a request body. Never write a query that skips the row rules.
3. **Permission first.** The first line of every public service method asks for a permission by name, for example `access.require(Permission.EVIDENCE_ADD)`. The table is in `docs/access.md`.
4. **Not found means not found.** Something in another organisation is answered with 404, never with 403, so nobody can find out that it exists.
5. **Repeat-safe.** Every POST that creates something takes an `Idempotency-Key`. The same key with the same body returns the first answer. The same key with another body returns 409 `IDEMPOTENCY_CONFLICT`. `Once` does this.
6. **No lost updates.** Every change to a drone or a part takes `If-Match` with the version. A missing header is 428, an old one is 412.
7. **Errors** are problem+json with a stable `code` from the API file, a `detail` in plain English, and `field` when one input is wrong. Never send a stack trace, a table name or a value from another organisation.
8. **Identifiers** are UUID version 7 from `UuidV7`. **Time** is `Instant` in UTC, read from the database clock inside a transaction. **Numbers** with a unit are `BigDecimal`, and the unit is in the field name (`capacityAh`, `massKg`).
9. **Lists** are paged with `limit` (default 50, at most 200) and an opaque `cursor`. Never return an open-ended list. Never run one query per row: a page of two lines and one of two hundred ask the same number of questions. `LargeFleetTest` finds every list in the API file and counts, so a new list only needs ten lines in `tools/lib/large-fleet.sql`.
10. **Calls to other programs** (the virus scanner, an alert) never happen inside a transaction.
11. **Many things, one question.** A list asks little about many things and much about the few that it shows. A function of the database that looks at all things is never called once for each thing. For one battery, ask `is_my_part(id)` and never `id IN (SELECT my_parts())`, which lists all of them first. The same holds for writing: many rows go as one parameter (`jsonb_to_recordset`), a thousand at a time (`Portions`), and one event tells about all of them.

## Database

1. Never change a migration that is already on main. Add the next number. A migration only adds: the program of the last release must still work with it, or nobody could go back ([releasing](docs/releasing.md)).
2. Every table with customer data has row level security, a policy for reading and one for writing, and a check in `backend/src/test/db/rules.sql` that tries to break it.
3. History is add-only. A wrong record is corrected by a new one that points to it.
4. A rule that must never break stands in the database (CHECK, UNIQUE, foreign key, trigger), and not only in Java.
5. Never give a table with a seal another column. The seal covers the whole row, so every old record would look changed. A new fact gets a table of its own. `aeris check` refuses it, and it updates the records of the last release to prove that all of them are whole.

## Website

1. The browser talks only to the website's own server, and that server talks to the backend. No token ever reaches the browser.
2. Pages live in `website/src/app/(aeris)`, each under its own address. They load their data on the server and work without a mouse.
3. Use the building blocks in `src/ui`, and show a new screen in `/ui` with sample data, also with the odd cases.
4. New styles use only the variables of `src/ui/tokens.css`. No new colours, no `!important`. A test checks this.
5. Every list has four states: loading, empty (says what to do next), error (says what happened and offers a retry) and filled. `src/ui/states.tsx` has them.
6. Every text a person reads stands in `src/text/en.ts`, in plain words, without "please" and without internal codes, and the same in Arabic in `ar.ts`. A page finds out its language first (`here()`, `person()` or `tongue()`), and no file reads a word while it loads. Leave room for longer texts and use logical CSS (`margin-inline-start`, not `margin-left`). Tests check all of this.
7. Every number shows its unit. Every measured or estimated value shows where it comes from.
8. A state (`useState`) keeps only what a person has chosen or typed. What follows from the data is worked out each time, because a page lives on after the data has changed. A test checks this.
9. The page behind a label (`src/app/(public)`) runs no program and weighs less than 100 KB. Whatever it needs has to work with links and forms alone, in English and Arabic.
10. Reachable by keyboard, contrast of at least 4.5 to 1 (7 to 1 on phone pages, which are read in the sun), touch targets of at least 44 pixels (60 on phone pages), and labels that a screen reader can read.
11. A form that somebody fills in at the battery sends with `useSend` instead of `useSave`, keeps what was typed with `useTyped`, and takes the time from `useClock`. Then a lost signal, a locked phone and a wrong clock cost nothing.
12. What sticks to the bottom of a page stands above the bar of the phone: `bottom: calc(var(--bar, 0px) + 12px)`. A test checks this.
13. A form never refuses a number that can be true. It says what becomes of it.
14. Whatever moves in space (`src/twin`) stands on a drawing or a plan that says the same, and next to words that say it too. It draws only while something moves and somebody looks.

### Connect a screen

A screen is a component that gets everything as properties. The properties are the shapes of the API, so the compiler finds every mistake. A page does three things: load, allow, show.

```tsx
// src/app/(aeris)/parts/[id]/page.tsx
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { api, who, may, now } = await here(); // session, organisation and permissions, from src/server/here.ts
  const at = { params: { path: { partId: id } } };
  const part = await need(api.GET("/parts/{partId}", at));
  const [type, tests, results, integrity] = await Promise.all([
    need(api.GET("/part-types/{typeId}", { params: { path: { typeId: part.type.id } } })),
    need(api.GET("/parts/{partId}/evidence", at)),
    need(api.GET("/parts/{partId}/assessments", at)),
    need(api.GET("/parts/{partId}/integrity", at)),
  ]);
  return <BatteryScreen {...{ who, may, now, part, integrity }} model={type.battery ?? null} tests={tests.items} results={results.items} />;
}
```

A form gets its `save` as a Server Action. It uses `act`, which checks that the person is signed in and never sends anybody to another page, so what was typed stays. The backend decides everything else. The form shows the reason next to the field.

```ts
"use server";
export async function decide(organisation: string, partId: string, key: string, decision: NewDecision): Promise<Result<Decision>> {
  return act(organisation, (api) => api.POST("/parts/{partId}/decisions", { params: { path: { partId }, header: { "Idempotency-Key": key } }, body: decision }));
}
```

`here`, `need` and `act` are in `src/server/here.ts`. The page binds what it knows: `save={decide.bind(null, who.organisationId, part.id)}`. The organisation always comes from the page and not from a cookie, because a person can have two windows open. Forms send with `useSave` from `src/ui`: it makes the key, so pressing again after a lost connection creates one thing, and it shows what went wrong. When everything is saved, `Saved` takes the place of the form: it comes into view by itself, because a long form is suddenly a short page.

After a change in `docs/api/openapi.yaml`, run `npm run api:types` in `website`.

## Safety

1. No script, style or event handler stands inside a page. The Content-Security-Policy refuses it, and a page never gets an exception. Links inside AERIS use `Link` from `@/ui/link`.
2. Every request that changes something goes through `src/proxy.ts`, which checks where it comes from, how large it is and how many there were. Looking (GET) never changes anything.
3. A log never holds a name, an e-mail address, a password, a token or anything that somebody typed.
4. A new door (a file, a device, a public address, a key, a new connection) gets its line in `docs/security/threat-model.md` and `keys-and-data.md`, and the lines it changes in `asvs-level-2.md`. A "yes" there names a test or a file.

## Honesty

1. A value is MEASURED, ESTIMATED, DECLARED or SIMULATED, and the screen says which.
2. No result without enough evidence. Say "Not enough data" and list what is missing.
3. Simulated data never mixes with real data in one result.
4. Never write that AERIS is certified, compliant, validated or approved.
5. A sentence on a page that promises something ("once", "by itself", "in the same moment", "never") has a test that compares exactly that.

## Tests

1. Each new address has at least these tests: it works, a person without the permission is refused, another organisation gets 404, a wrong input names the field, and a repeated request changes nothing. `StrangeInputTest` finds the new address in the API file and sends it a few hundred inputs that nobody types.
2. Rules in `domain` have small, fast tests with the edge cases: zero, limits, missing values, equal times.
3. A test that needs records creates them itself, through the services or through `TestDatabase`. Tests never depend on their order.
4. Website logic is tested with `node --test` in `website/tests`. `load.mjs` there loads any TypeScript file, and `show(component, props)` gives its HTML and its text. Tests of sessions use a real database, and `aeris check website` brings it.
5. What only a real browser can show is tested in `website/browser` with Playwright: `./aeris start --check --browser`, with `flight` behind it for one file. `pages.spec.ts` opens every page that it finds in `src/app`, in both languages, by day and by night, on a computer and on a small phone, and looks at it with the rules for screen readers and keyboards (axe). A new page with an id in its address needs one line there: on which page a link to it stands.
6. Never delete, skip or weaken a test to get past a check. If a test is wrong, fix it and say why.

## Learn

1. Look first for what exists: in this code, in a library that we have, in a standard, in a paper, in how others solved it. Name it when you use it.
2. Try the worst case before somebody else does: the largest customer (`LargeFleetTest`), the newest customer who has nothing yet (`tools/lib/new-customer.mjs`), the slowest line, the strangest file, two people at the same moment, every role at the exact address.
3. The sample data is one customer with large batteries, twelve drones and everything set up. Whoever tries only that sees only that. Look at a new page also with a battery of 5 Ah, with nothing in it, and with a thousand lines.
4. When a test finds a mistake that could happen again, ask why until the answer is something that we can change. Then write it down (`docs/learning/README.md`), with the guard for the whole kind and not only for this case.
5. When there were real alternatives, write down why not the others (`docs/decisions`).
6. A word like "fast", "small" or "safe" needs a number or a test. Otherwise leave it out.

## Leave the place clean

- Small functions, clear names, comments only for the reason behind something surprising.
- Remove code that your change makes useless, but nothing else.
- No new library without a real need.
