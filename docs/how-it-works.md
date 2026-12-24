# How AERIS works

The parts, the words, the pages, and what happens behind them. Why it is like this stands in [decisions](decisions), and how it is written in [CONTRIBUTING.md](../CONTRIBUTING.md).

## The parts

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="pictures/architecture-dark.png">
  <img alt="The architecture of AERIS. The same in words stands below." src="pictures/architecture-light.png">
</picture>

- **Website** (Next.js): the pages and its own small server. The browser talks only to this server, which keeps the tokens and asks the backend.
- **Backend** (Spring Boot): one program with walls inside. Test devices talk to it directly, with an account that can do nothing but bring results.
- **PostgreSQL 17**: all data, and the rules that must never break.
- **File store and virus scanner** (ClamAV): photos and reports, looked at before anybody else can open them.
- **Keycloak**: signing in, and nothing else. What a person may do stands in AERIS.

All of it runs in Docker on one computer, and `./aeris start` builds and starts it.

## Words

| On the screen | In the code and API | Table | Meaning |
| --- | --- | --- | --- |
| Organisation | `organisation` | `organisation` | A company or group that uses AERIS |
| Person | `person` | `person` | An account at the sign-in service |
| Member | `membership` | `membership` | A person inside an organisation, with one role. Another role or other fleets are a new row that follows the old one |
| Change | `SETTING` | `setting_change` | A name, a certificate or a place that is different now, with what was there before |
| Fleet | `fleet` | `fleet` | A group of drones |
| Drone | `drone` | `drone`, `drone_change` | One aircraft |
| Drone model | `droneModel` | `product_model`, `product_slot_definition` | A kind of drone, with its places for batteries and motors |
| Part | `part` | `component_instance` | One physical part, with its own history |
| Part type | `partType` | `component_type`, `battery_model` | A model of part |
| Installed from, until | `installation` | `component_installation` | Which part was in which drone, and when |
| Test, inspection | `evidence` | `evidence`, `evidence_value` | Something that was found out about a part |
| Health | `assessment` | `part_assessment` | A result calculated from evidence |
| Decision | `decision` | `decision` | What a person chose to do with a part, and why |
| To do | `workItem` | `work_item` | Something that needs a person |
| Shared with | `accessGrant` | `access_grant` | Another organisation may look, until a date |
| Owner, holder | `custody` | `drone_custody`, `part_custody` | Who owns it, and who has it in hand |
| Label | `label` | `part_label` | The code on the sticker |

The code uses the words of the second column. Some tables have older names, because a name in the database is not worth a risk for the data.

## Modules

| Module | Does | May use |
| --- | --- | --- |
| `shared` | Identifiers, hashes, time, error types | nothing |
| `identity` | Organisations, people, roles, fleets, permissions, the current organisation of a transaction | `shared` |
| `parts` | Parts, part types, battery models, identifiers, labels, owners, sharing | `identity` |
| `drones` | Drones and their models, what goes in and comes out, maintenance | `identity`, `parts` |
| `evidence` | Sources, protocols, the gateway, tests, corrections, files, imports | `identity`, `parts`, `drones` |
| `assessment` | Health and value calculated from evidence | `identity`, `parts`, `evidence` |
| `decisions` | Decisions, their outcomes and other views, what needs a person, lessons from slips | `identity`, `parts`, `drones`, `evidence`, `assessment` |
| `flight` | Simulated flights: what the drone does with an order, and what it does by itself | `identity`, `drones`, `evidence`, `assessment` |
| `views` | Reads what several modules know together, such as the page of one battery, and tells whoever looks when something changes. Changes nothing itself | everything except `operations` |
| `passport` | The page behind a label, and the EU battery passport with its official forms | `identity`, `parts`, `evidence`, `assessment` |
| `operations` | Nightly jobs, health checks, clean-up, daily seal checkpoint, metrics | everything |
| `config` | Puts the program together | everything |

Every module may use `shared`. From any other module it uses only the package `api`, or an event from there. There are no circles.

`ModuleWallsTest` reads this table and compares it with the program.

## The pages

Every page is a screen in `website/src/screens` that gets everything as properties. `/ui` shows all of them with sample data while the website runs in development.

| Address | What it is for | Screen |
| --- | --- | --- |
| `/sign-in` | Sign in, or use an invitation | `SignInScreen` |
| `/` | Work queue: what needs a person, the most urgent first. For a new customer, the first steps until the first result | `WorkQueueScreen` |
| `/work/<id>` | Give a to-do to somebody, or put it aside with a reason | `ToDoScreen` |
| `/fleet` | All drones with their weakest battery, what is open, and what changed last. `?fleet=`, `?health=`, `?todo=yes` and `?search=` say what is shown, `?after=` leads to the next page | `FleetScreen` |
| `/drones/new` | "Which drone is this?" Add one: `?model=` and `?fleet=` are chosen already | `AddDroneScreen` |
| `/drones/load` | Many drones at once, copied from Excel, each line looked at before saving | `ManyDronesScreen` |
| `/drones/<id>/edit` | Its code, its number, its fleet, and whether it is still in use | `ChangeDroneScreen` |
| `/drones/models/new`, `/drones/models/<id>` | A kind of drone: how many batteries and motors go into it | `DroneModelScreen` |
| `/drones/<id>` | One drone, what is in it and what happened to it | `DroneScreen` |
| `/drones/<id>/flight` | A simulated drone in the air: whoever took off steers, and everybody else sees the same at the same moment. Only with sample data | `FlightScreen` |
| `/drones/<id>/maintenance` | Work that moved no part: an inspection, a cleaning, a repair, an update | `MaintenanceScreen` |
| `/drones/<id>/live`, `/drones/<id>/flight/orders` | No pages: the line that tells what happens to a drone, and the way of an order to it | |
| `/drones/<id>/history`, `/parts/<id>/history` | Everything that ever happened to it, who did it, and its place in the sealed history | `HistoryScreen` |
| `/parts` | All batteries at a glance | `PartsScreen` |
| `/parts/all` | Every part in one table, 50 on a page: `?category=`, `?where=` and `?search=` say which | `AllPartsScreen` |
| `/parts/<id>` | One battery: what is left, how sure that is, how it was measured, where it was | `BatteryScreen` |
| `/parts/<id>/results/<result>` | How one number came about, so that anybody can work it out again | `ResultScreen` |
| `/parts/new` | "Which battery is this?": add one, or find out that it is there already | `AddPartScreen` |
| `/parts/<id>/passport` | What the EU asks about this battery, fact by fact, and how far the official forms are filled in | `PassportScreen` |
| `/parts/<id>/passport/file` | The official forms for another program, `?form=AAS` or `?form=JSON_LD` | a file |
| `/parts/<id>/number` | Its numbers, a number that is wrong or on two batteries, new electronics, own code | `NumbersScreen` |
| `/parts/<id>/share` | Let another organisation look, hand the battery over, or sell it | `ShareScreen` |
| `/parts/<id>/decide` | Decide what happens to it, with the facts, the doubts and earlier decisions about such batteries | `DecideScreen` |
| `/decisions/<id>` | One decision: why, why not something else, what was known, how it turned out, who sees it differently | `DecisionScreen` |
| `/decisions/<id>/outcome` | Say how it went | `OutcomeScreen` |
| `/lessons/<id>` | The same slip again: what let it happen, and what is different from now on | `LessonScreen` |
| `/parts/<id>/test` | Add a test, on the phone or the computer | `AddTestScreen` |
| `/parts/<id>/tests/<test>/correct` | Put a test right, move it to another battery, or take it back | `CorrectTestScreen` |
| `/parts/<id>/remark` | Write what one saw, or what is odd about the test of somebody else | `RemarkScreen` |
| `/parts/<id>/label` | The label of one battery: how it looks, printing it, and a new one when it is lost | `LabelScreen` |
| `/parts/labels` | Many labels at once, the newest battery first. Whatever came in today is chosen already | `LabelsScreen` |
| `/parts/import` | Load a file with many tests, and all files so far | `LoadScreen` |
| `/parts/import/<file>` | What is in this file, row by row: before it is added, and what became of it. `?row=14` leads to one row | `ImportScreen` |
| `/settings/models` | All battery models, each as its type plate, and all drone models | `ModelsScreen` |
| `/models/<id>` | A battery model with the source of every number | `ModelScreen` |
| `/models/new`, `/models/<id>/edit` | Enter a model with the maker's documents, or change it | `ModelFormScreen` |
| `/files/<id>` | One photo or report as it is, for whoever may see the test or the model it belongs to | the file itself |
| `/reports` | A year in numbers: decisions, how they turned out, tests that were wrong, what people learned, and exports | `ReportsScreen` |
| `/reports/decisions.csv`, `/reports/tests.csv` | All decisions of a year with their outcomes, and all tests, the wrong ones too, for Excel | a file |
| `/find` | No page: what the search of every page asks while somebody types | `Search` |
| `/settings/account` | The own name, password, second step, and where one is signed in | `AccountScreen` |
| `/settings/people` and its neighbours | The organisation, people, fleets, sharing, test devices, protocols | `OrganisationScreen`, `PeopleScreen`, `PersonScreen`, `FleetsScreen`, `SharedScreen`, `DevicesScreen`, `ProtocolsScreen` |
| `/settings/changes` | What changed around the batteries and drones: who came or left, roles, fleets, names, certificates of test devices, models. Each with who, when, and what was there before | `HistoryScreen` |
| `/join`, `/join/<secret>` | Create an organisation, or accept an invitation | `JoinScreen`, `InvitationScreen` |
| `/scan` | Phone: the camera reads a label. `?in=<battery>` looks for the one that comes out, `?drone=<drone>&slot=<place>` for the one that goes in | `ScanScreen` |
| `/scan/type` | The same without a camera: the first 16 letters of the code, or the number on the plate | `TypeCodeScreen` |
| `/scan/<part>` | Phone: the battery in the hand, and what one can do with it | `PhoneBatteryScreen` |
| `/drones/<id>/swap` | Put a part in, swap it, or take it out. `?slot=<place>&in=<part>` says what is chosen already, `in=nothing` takes it out | `SwapScreen`, `SwapPartScreen` |
| `/parts/<id>/swap` | The same, beginning with the new battery: which drone does it go into? | `SwapDroneScreen` |
| `/parts/<id>/photo` | Phone: a photo, with or without words | `RemarkScreen` |
| `/waiting` | What this phone could not send yet, and what AERIS did not take | `WaitingScreen` |
| `/send` | No page: takes one test or one swap from the outbox of a phone | |
| `/p/<token>`, `/p/<token>/<file>` | What the code on a label opens: the battery for whoever may see it, and for everybody else what the maker says, with the public documents | `PublicPassportScreen` |
| `/language` | No page: somebody chooses English or Arabic, and the page they were on comes back in it | |
| `/ui`, `/ui/<name>` | All building blocks and screens with sample data, only in development | |

A person without an organisation sees `/join`. A person who is not signed in is sent to `/sign-in` and comes back to the same address afterwards.

## The main flows

**Sign in.** The website sends the person to Keycloak and gets a code back. Its server swaps the code for tokens, keeps them encrypted in `web.session`, and gives the browser only a random cookie. It renews the tokens by itself. After an hour without use, or after twelve hours, the session ends. Two minutes before, the page asks, and it keeps what was typed. The backend knows the person by issuer and subject. The first visit creates the `person` row. Someone without an organisation sees "Create an organisation" or "I have an invitation".

**Choose the organisation.** Every call carries `X-Organisation`. The backend looks up the membership in the database, for every request, and sets organisation and person at the start of the transaction. Nothing comes from the token except who the person is.

**The first day.** A new customer has nothing, and an empty table helps nobody. So the work queue shows six steps until the first result: the drones, the batteries, a battery in a drone, the tester, the protocol with the name of the expert who read it, the first test. Each step leads to its page, comes back afterwards, and says when it is done. A workshop has no drones, so it sees four. Whoever may not set things up sees whom to ask. The self-test (`aeris start --check`) walks this way on every run, with a small battery and nothing but its type plate.

**Add drones.** A drone has a model, and the model says which places are in it: how many batteries, how many motors. Somebody says that once for each kind of drone, and every drone of this kind has these places. One drone is typed in: a code of the own organisation (`AX-13`) and the number on its plate. Many are copied from Excel, at most 500 at once, and AERIS shows what it understood of each line before anything is saved. Then all of them are added, or none. A model can get another place later, and all its drones have it at once. A place in which a part has been stays, because the history speaks of it.

**What changes about a drone.** Its code, its number, its fleet, and whether it is in use. Each change is a record of its own in the sealed history, with the person and, where somebody gave one, the reason. The database writes it, whoever makes the change. The old codes and numbers still find the drone. A drone that is broken, lost or sold goes out of use and is never deleted: it leaves all lists, a search finds it, and it can come back. What is still in it comes out at the same moment, when the person says so.

**The fleet at a glance.** Of every drone, AERIS shows the weakest battery, because that one decides how long the drone can fly. "No battery" and "Never tested" are answers too, and never a zero. A page has 50 drones and leads to the next one. The database puts such a page together in the same few questions, whether the fleet has nine drones or a thousand.

**Add a battery.** The form asks "Which battery is this?" and knows four cases:

1. *The number is readable and new.* The battery gets the next code of the organisation (`BAT-0170`), or the code the person types.
2. *Another battery of this maker has the number already.* AERIS shows it. Either it is the same battery, then nothing new begins. Or two batteries really carry one number, then somebody writes down why, both say so from now on, and a to-do asks to make it clear. A search for the number shows both.
3. *No number can be read.* The person says why, and the own code is the identity. There is no battery without a number or a reason, the database refuses it.
4. *The electronics were replaced.* It stays the same battery. The number of the old electronics ends, the new one begins, and AERIS adds the cycles from before to every count that the new electronics show.

Numbers are compared without spaces, dashes and capitals, in every script. O and 0, I and 1 look alike, so AERIS shows such a battery as a hint and never refuses because of it. A number that was typed wrong is crossed out and stays in the history. A photo of the plate can come along; it stands in the history as an inspection. Every battery has its label from the first moment, and one press prints it.

**Put in, swap, take out.** One question for one place in a drone: what is in it from now on (`PUT /drones/{droneId}/slots/{slot}`)? Whoever stands at a drone cares about that, and not about how a program calls it. The person says which version of the drone was on the page, so nobody writes over a change that they have not seen. One place holds one part, and a part is in one place only. When it is still in another drone, AERIS refuses, unless the person says that it comes out there (`takeFrom`). Then both happen at the same moment. `at` says when it was done, back to the last thing that AERIS knows about the drone. Other modules can object before a part goes in (`Objections`): a battery that somebody has decided to recycle or to take apart does not fly again until somebody decides otherwise. Only what an organisation has in hand goes into its drone, and the database checks that too.

**With the phone at the battery.** The camera reads the label, and the first one of AERIS that it reads counts, so there is nothing to press. The page says which battery it is, how much is left and what one can do with it. A swap takes three taps after the scan, whichever of the two batteries somebody scans first. Before the last tap, AERIS says what a technician should know: the battery is still in another drone, it has another voltage, it was never tested, somebody has decided something about it. "That was a mistake" puts everything back, as a new entry. On a narrow screen, the places stand at the bottom with "Scan" in the middle (only a flight needs that place for the thumbs), and a label scanned with the camera of the phone itself opens the same page.

**No signal.** What a person saves on the phone is kept in this browser first and sent then (`src/ui/outbox.ts`). Every try carries the same key, so AERIS stores it once, also when only its answer got lost. The form that waits gets the answer. When it is closed by then, the next page says "Sent". When AERIS says no, the reason stands on `/waiting`, and the form has everything that was typed again. Nothing ever goes out under the name of somebody else who has signed in on the same phone. What was typed and not saved stays in this browser for six days. Signing out empties all of it, and asks first when something still waits; what somebody else has written on this phone stays for that person. A page that is not open needs a signal.

**Test a battery on the bench.** Scan the label, choose the test device and the protocol, enter or import the values, attach the report. The gateway checks device, calibration, time, units and ranges. Then AERIS calculates the health in the same transaction and shows it with its uncertainty. A current or a temperature outside the protocol is taken, because it was measured, and the form says before saving that the test will give no result. A form that refuses true numbers gets false ones.

**Every value goes through one door.** Whether a person types it, a tester sends it, a file brings it or a simulated flight ends: `EvidenceGateway` is the only place that writes a test. It names every mistake at once, and it alone decides whether the value counts as measured, estimated, declared or simulated. Odd things do not stop a test, they stay with it as warnings: the certificate had ended, much better than before, more than a new one holds, the second test on one day, more cycles than possible.

**Fly a simulated drone.** Only an organisation with sample data has such drones, because the history of a real battery has no room for flights that never happened. The drone takes off when every battery and every motor is in its place, and with the charge that the pilot chooses. Its battery drains as fast as its health says: one that holds 80% of what it held when new is empty after 80% of the time. What it does is a chain of legs, and a leg says where the drone was, how it moves and when that ends ([decision 64](decisions/0064-a-flight-is-a-chain-of-legs.md)). From that, the backend and every browser work out the same place at every moment. Three things happen without anybody: after three seconds without an order the drone keeps its place, at 20% it stops and can only land, and at 10% it lands. While it flies, nothing goes in or out. After the landing, its battery has the flight in its history, marked as simulated.

**See at once what others do.** The page of a drone listens to one line (`/drones/<id>/live`). When somebody swaps its battery, or when a test of one of its parts comes in, the line says "changed" and the page reads the drone again: the new battery comes down into the drone in space. The new leg of a flight travels over the line itself. The line ends every two minutes and begins again, so a right that was taken away ends there, too. When nothing happens, it says "here" every 15 seconds, and a page that hears nothing for 25 says that it has no connection and asks again. A page that nobody looks at does not listen.

**Load many tests from one file.** Somebody chooses the file, the device, the protocol and the clock. AERIS shows what becomes of each row: new, known already, or not added, with the reason. Nothing is saved yet. Batteries that AERIS does not know are registered on the same page. Then "Add 48 tests" stores all new rows in one transaction, through the same door as every other test. A row is known when the same device tested the same battery in the same minute before. What the file leaves open, such as `34,250` or `07/12/2026`, is asked once and never guessed. A preview is worked out anew each time somebody looks (`ImportLook`), so it is never old. When it was the wrong file, all its tests are taken back at once, except those that a person has judged one by one since. `docs/imports.md` explains the table, and how AERIS learns another kind of file.

**Correct a mistake.** Nothing is overwritten. There are three ways:

1. *A value was wrong.* The right test is written next to the wrong one, with the reason. The wrong one stays visible, crossed out, and the health is calculated again. This works again and again, so a test can have a chain of values.
2. *It was another battery.* The test is taken back here and stands with the right battery, with the same values. Both batteries say where it went and where it came from.
3. *The test never happened.* It is taken back. The health falls back to the test before it, or to "never tested".

Only the organisation that wrote a test can do this. About a test of somebody else one writes a remark, which stands next to it for everybody who sees the battery. When two people correct the same test at the same moment, the second one is told and sees the new value. Whoever decided something because of a wrong test finds a to-do about it, also in another organisation. A simulated flight can only be taken back.

**Keep a photo or a report.** It leaves the phone as soon as somebody chooses it, so a weak signal costs no second try of the whole form. The backend looks inside and not at the name: it takes photos (JPEG, PNG, WebP), PDF, CSV and JSON, and nothing else. Then the virus scanner looks at it. A photo is painted anew, upright, so the place and the camera are gone, and a small version comes along for lists. The database keeps the name, the size, the time, the person and a fingerprint (SHA-256), and the fingerprint is part of the sealed test. When the scanner does not answer, the file waits, only the person who brought it can open it, and AERIS asks the scanner again every minute. A blocked file is never kept. When it belongs to a battery already, its uploader finds a to-do.

A file can be opened by whoever may see the test or the model it belongs to, and AERIS asks that anew each time. Every night it reads one thirtieth of the files and compares them with their fingerprints, so a lost or changed file is noticed within a month. When somebody opens one that does not fit any more, AERIS refuses to show it.

**Send a battery to a shop.** The owner shares it with the shop for a purpose and until a date. The shop scans, tests, adds its report. The owner sees it at once. The permission ends by itself. When the shop shall repair it, the owner hands it over: the shop has it in hand and may do everything with it, and the battery still belongs to the owner.

**Find a partner.** Every organisation has a partner code of ten characters. Whoever gets it from them finds them with it, and nobody can browse a list of organisations. A partner that shared something once stays in the list.

**Sell a battery.** The owner chooses the buyer. From that moment the buyer sees the full technical history, and the seller sees its own time only. All permissions that the seller gave for it end.

**Decide.** The work queue shows batteries that need a decision, with the evidence. The page shows the facts, what could speak against them, and what became of earlier decisions about the same model with nearly the same health (at most five points more or less). It suggests nothing. A person chooses keep, test again, reuse, repair, refurbish, harvest or recycle, writes why, names what else was possible and why not that, or says that nothing else was. AERIS keeps all of it, with everything that was known on that day, in the sealed history. Only the owner of a battery decides. When there is a newer result than the one on the page, the decision is refused, so nobody decides with an old number. A new decision takes the place of the old one, and both stay.

**Look back.** After 90 days AERIS asks how it turned out: as expected, better, worse, failed in use, or nobody did it. The last word counts. Whoever sees a decision differently writes that next to it. It changes nothing, and it is there when the outcome comes.

**Scan a label.** The code holds one address, `<address of AERIS>/P/<26 characters>`, and nothing about the battery. Whoever may see the battery lands on its page. When it belongs to another organisation that the person works for too, one press opens it there. Everybody else reads what the maker says about the model, in English or Arabic, opens the public documents, and learns how to get more: sign in, or give the partner code to the owner. Nothing on this page is about this one battery. The database makes sure of that (`public_passport`, `public_document`), and no program runs on the page. A label that never was and one that ended answer with the same sentence. When the code cannot be read, its first 16 characters stand next to it, and typing them does the same.

**The battery passport.** From 18 February 2027, the EU wants a passport for large batteries. The page shows its 50 facts as boxes: known, or not known yet. Each one leads to its line, with the value and where it comes from: the document of the maker, or the test and its day. A fact about the model is entered once and holds for every battery of it. What the EU asks and nobody knows stays empty, and the page never says that a battery "has" a passport. For machines, AERIS fills in the seven official forms of the IDTA ([battery-passport-fields.md](battery-passport-fields.md)): as Asset Administration Shell, or as linked data.

**Find something.** On every page, the key `/` or the button above the menu opens the search. It finds drones and parts by anything that stands on them: the code, the number of the maker, also an old one, or the label. The arrow keys go through the answers, and Enter opens the first one.

**A label is lost.** Whoever has the battery in hand writes what happened and gets a new label at once. The old one opens nothing any more, for ever. A battery has one label that works, never two, and the old ones stay on the page and in the history.

**Print labels.** The browser prints them at their real size: on a roll (50 x 30 mm), or on A4 sheets of 24 (70 x 37 mm), beginning at the first free place. AERIS warns as long as it runs on one computer only, because then no phone can open the address.

**English or Arabic.** Whoever has not chosen a language gets the first one of the browser that AERIS speaks. A choice stays for a year in a cookie, and the pages of the sign-in service follow it. `src/text/en.ts` holds every word of the website, and `src/text/ar.ts` holds the same in Arabic: TypeScript refuses it as soon as one is missing. A screen says `text.battery.title`, and the word is looked up at that moment, in the language of whoever reads this page. So every page begins with `here()`, `person()` or `tongue()`, which find the language out, and no file may read a word while it loads. A browser loads one language only. The styles say start and end, never left and right, so an Arabic page turns around by itself. A caliper, a chart and a flying drone stay as they are. A value such as 34.0 ± 0.4 Ah carries two invisible marks that keep it in one piece. The backend writes the sentences of a history in both languages (`EnglishHistory`, `ArabicHistory`) and asks `Accept-Language`. Why it refuses something, it says in English, with the values. An Arabic page shows the sentence that belongs to the code of the refusal ([decision 71](decisions/0071-two-languages-from-one-set-of-screens.md)).

## What stands in the work queue

To-dos come and go by themselves (`Needs.java`). Nobody writes one, and nobody ticks one off: when its reason is gone, it is done. AERIS looks right after every test, decision, correction and swap, in the same transaction, and once an hour at everything. That finds what comes with time, and what another organisation did.

| To-do | It is there while | Who solves it |
| --- | --- | --- |
| Decision needed | The battery is ours, less than 80% is left, and nobody has decided since this test. Also when the test of the last decision was corrected or taken back | `DECIDE` |
| Has to come out | Somebody decided that it goes elsewhere, to a repair, to spares or to recycling, and it is still in the drone that it was in on that day ([decision 75](decisions/0075-what-has-to-leave-a-drone.md)) | `PART_CHANGE` |
| Number on two batteries | Two batteries carry the same number, and nobody has said which one is right | `ASSET_ADD` |
| File blocked | The virus check stopped a file of a test | `EVIDENCE_ADD` |
| Same slip again | See below | `EVIDENCE_CORRECT`, or the person whose tests they are |
| Test due | The battery is ours and with us, it has been in use, and its last test is older than 180 days or was never made. Also when the last decision was to test it again. Not when it goes to somebody else, to spares or to recycling | `EVIDENCE_ADD` |
| Outcome missing | Our decision is 90 days old and nobody has said how it went | `DECIDE` |

The order is the order of the table. Among decisions, the weakest battery that still flies stands first. What a person can solve stands above what colleagues solve. A to-do can be given to somebody who may solve it. When that person leaves or gets another role, it waits for everybody again. It can be put aside with a reason, and does not come back for the same reason, only for a new one, such as the next test.

**The same slip again.** When three tests were corrected or taken back for the same reason within 90 days, with one device or by one person, AERIS asks what let it happen and what is different from now on. An answer is given once. When the slip comes back after it, AERIS asks again at the first time, and shows what was changed before. A question about the tests of one person is seen only by that person and by those who correct tests (`Slips.java`, decision 39).

## What AERIS learns, and what its customers learn with it

The nine principles of [how AERIS learns](learning/README.md) hold for the product too. They show in AERIS like this:

| Principle | In AERIS |
| --- | --- |
| Never the same mistake twice | A to-do shows a problem, the tests show its cause, a person decides, and later AERIS asks how it turned out. When the same slip is corrected three times, with one device or by one person, AERIS asks for its cause and for what changes, and says so when it comes back |
| Everything can change | A method and a protocol have versions. A new one gives new results, and the old results stay with the version that made them |
| The whole history | Nothing is overwritten or deleted. For batteries and drones, a seal proves it. For people, names, devices and models, one page shows who changed what ([decision 73](decisions/0073-the-organisation-keeps-its-past-too.md)) |
| Why, and why not | A decision keeps the reason, what else was possible, why not that, and what was known on that day |
| An open mind | Next to a result stands what speaks against it: a test that says something else, a remark, a value that is missing. A colleague can write another opinion next to a decision |
| Nothing is hidden | Every number leads to its test, its method, its device and its person. The mistakes, the decisions and the measurements of AERIS itself stand in its repository |
| Learn from what exists | At a decision AERIS shows how earlier decisions about similar batteries turned out |
| Not too much and not too little | A page shows what helps with the next step, and the rest one click away |
| Measure | How often a decision turned out as expected, how often tests had to be corrected, how far an estimate was from the next test |

## Where a battery stands

Lists, counts, the fleet and the work queue all need the health of every battery. The database keeps it in `part_standing`: the newest capacity test that counts, its newest result, and what came after it. Triggers write it in the same transaction as a test, a correction, a withdrawal or a result, so it is never old. `standing_now` works out the same from the tests, for the checks and for an old owner, who sees only the time before the sale.

## How the health of a battery is calculated

Method `CAPACITY-RETENTION`, version 1. It is simple on purpose, so anyone can check it with a calculator.

- **Retention** = measured capacity (Ah) / rated capacity of the model (Ah).
- **Uncertainty** = uncertainty of the measurement / rated capacity. The rated value counts as exact.
- **Input:** one test of kind `CAPACITY_TEST`, basis `MEASURED`. Every such test gets its own result, right after it is stored. The health of a battery is the result of its newest test that nobody corrected.

It gives a result only when all of this is true. Otherwise the status is `INSUFFICIENT_DATA`, with every reason that applies:

| Reason | Meaning |
| --- | --- |
| `NO_MEASURED_CAPACITY` | No capacity test, or only declared or simulated values |
| `RATED_CAPACITY_MISSING` | The battery model has no rated capacity |
| `PROTOCOL_NOT_ACTIVE` | The protocol of the test is a draft or retired |
| `SOURCE_NOT_CALIBRATED` | The test device had no valid calibration on that day |
| `OUTSIDE_PROTOCOL` | Temperature or current was outside the limits of the protocol |
| `NO_UNCERTAINTY` | The test does not say how exact it is |
| `SIMULATED_ONLY` | The values are made up, and the organisation is not a demo |

A result is true for the day of its test. After 180 days or 50 more cycles it stays visible with its date, carries the mark `TEST_TOO_OLD`, and a new test is due.

A result from simulated evidence is possible only in demo organisations, and it is marked simulated everywhere. In a demo organisation, every value counts as simulated.

On the screen, health has words and not only colours: 80% or more "Good", 60 to 79% "Worn", below 60% "Weak". The word follows the rounded number, so "80%" never stands next to "Worn". These limits are a starting point, and no expert has confirmed them. AERIS never says that a battery is safe to fly.

### How sure a result is

Next to every result stand three short lists. The backend finds them (`HowSure.java`), always from what counts today: whoever corrects a test changes them. They never change the number, and there is no number for how sure it is (decision 36).

| What | When |
| --- | --- |
| **What supports it** | |
| `CONDITIONS_MET` | Always, because without them there is no result |
| `SECOND_TEST_AGREES` | Another test in the 14 days before gave the same: both ranges overlap |
| `FITS_TEST_BEFORE` | The last test before those 14 days fits: not better, and not much worse in a short time |
| `SENT_BY_DEVICE` | The device sent it itself, so nobody typed it |
| `FILE_ATTACHED` | A report or a photo that everybody can open |
| `FROM_FILE` | It came in a table with other tests, and the table is kept. Somebody may have typed it, so it is no report of the device. Only the organisation that loaded it sees this |
| **What could speak against it** | |
| `SIMULATED` | The values are made up |
| `NUMBER_ON_TWO` | The number of the battery is on a second one too |
| `SECOND_TEST_DIFFERS` | Another test in the 14 days before gave something else |
| `FELL_FAST` | 10 points or more lost in 90 days or less, beyond the plus or minus of both tests |
| `BETTER_THAN_BEFORE` | More than 2 points better than before, beyond the plus or minus of both tests |
| `ABOVE_RATED_CAPACITY` | More than a new one holds, beyond the plus or minus |
| `CYCLES_DO_NOT_FIT` | Fewer cycles than before, or more than 10 a day |
| `TEST_TOO_OLD` | After 180 days or 50 more cycles |
| **What would make it surer** | |
| `NOT_REPEATED` | No second test within 14 days, with the last day for one |
| `NO_FILE` | Typed by hand, and nothing is attached |
| `NO_CYCLES` | Nobody wrote down the charge cycles |
| **What people wrote since** | |
| `REMARK` | Somebody wrote something on the day of the test or later. "No damage" supports the result, "a dent" speaks against it, so AERIS puts it on neither side |

A made-up number and a measured one are never compared with each other. The page of a result shows how its number came about: both numbers of the division, each condition of the method, the word of the maker, the expert behind the protocol, the certificate of the device, and every value of the test.

## Names, addresses and ports

| Thing | AERIS uses |
| --- | --- |
| Website | 3206 |
| Backend | 8280 |
| Health and numbers, only for this computer | 8281 |
| Sign-in | 8380 |
| Containers, networks, volumes | `aeris-...`, label `aeris.owner` |
| Private files | `%LOCALAPPDATA%\AERIS` on Windows, `~/.local/share/aeris` elsewhere |

The name that a customer sees stands in one place, `src/text/product.ts` and `aeris.product-name`, so another public name is a small change.

## Limits

| What | Limit |
| --- | --- |
| Request body | 1 MB, files 25 MB |
| Files per test | 10 |
| Files of one person | 200 an hour |
| Points of a photo | 50 megapixels, as phones make them. A photo that unfolds into more than 200 MB in memory is refused with a sentence |
| One file with tests | 10,000 rows, 2,000 batteries, 5 MB. Half a minute on a small computer |
| Batteries registered from a file | 500 at once |
| Drones copied from a list | 500 at once |
| Places of a drone model | 8 batteries and 16 motors |
| Page of a list | 50, at most 200 |
| Requests | 300 a minute per person, and per address as long as nobody is signed in. 30 a minute per address for signing in, and for scanning labels without a session |
| Orders to a simulated drone | 900 a minute per person |
| People who look at drones at the same moment | 200 |
| One question to the database | 30 seconds, and 90 when a whole file of tests is added or taken back |
| Session | 12 hours, ends after 60 minutes without use |
| Access token | 5 minutes, renewed in the background |
| Permission for another organisation | at most 366 days |
| Invitation | 7 days |

## What is kept, and for how long

| Data | Kept |
| --- | --- |
| Part history, tests, decisions, seals | as long as the part exists, and 10 years after it is retired |
| Photos and reports | same as the test they belong to |
| Who belonged to an organisation, with which role and fleets, and what changed in its settings | as long as the organisation exists |
| Files that belong to nothing | 7 days |
| A file with tests that nobody added | 7 days |
| The way of a simulated flight | 30 days. Its summary stays in the history of the battery |
| Sessions | until they end, at most 1 hour longer |
| What a phone could not send yet | in its browser, until it has gone out, somebody throws it away, or the person signs out |
| What somebody typed and did not save | in the browser, 6 days, or until the person signs out |
| Logs | 30 days, without names or tokens |

## Jobs in the background

| Job | When | What |
| --- | --- | --- |
| Work items | every hour, and right after each test, correction and decision | Adds what needs a person, and closes what is done |
| Clean-up | every night | Deletes what the table above allows, with the user `aeris_retention` |
| Waiting files | every minute | Shows files to the virus scanner that came while it was away |
| Files | every night | Removes files that belonged to nothing for a week, and compares one thirtieth of all others with their fingerprints |
| Seal checkpoint | every night | Takes one fingerprint of all histories and stores it outside the database |
| History check | every night | Checks one thirtieth of all histories, so each one is checked every month |
| Sessions | every hour | The website removes ended sessions and tells the sign-in service |
| Watch | every minute | Looks at AERIS itself, writes down whether it was ready, and sends an alert once when something is wrong |

The nightly jobs begin after two in the morning. A computer that was off catches up as soon as it is on. What the clean-up may remove stands in the database (`remove_expired`), and not in the program.

Each job of the backend takes a lock in PostgreSQL, so two servers never do the same work.
