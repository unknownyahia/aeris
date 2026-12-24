# AERIS

[![The checks of the newest version](https://github.com/unknownyahia/aeris/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/unknownyahia/aeris/actions/workflows/checks.yml)

**How much life is left in a drone battery, how sure is that, and what should happen to it next?**

The battery of a large farm drone can weigh more than ten kilograms, and it gets weaker with every flight. At some point somebody has to decide: keep flying it, give it an easier job on the ground, repair it, or recycle it. AERIS is a web app for that person. It turns a test on the bench into one number, says how sure this number is and what speaks against it, and keeps the decision together with its reasons. Three months later it asks how it turned out.

![Two minutes through AERIS. The work queue with the weakest battery on top. That battery: 56% left, what supports the number, what speaks against it, and the whole calculation. A decision with its reasons, and how earlier decisions turned out. The fleet, and a drone in 3D whose battery is lifted out. The phone of the technician, where this decision stands as work to do: he scans a label and swaps the battery, and the page of the drone changes from red to green. A test that waits on the phone until there is a signal. A file with twelve tests, looked at row by row. The history of a battery. A simulated flight over a farm that a colleague stops. A battery shared with a repair shop. What a stranger sees behind the label, in English and Arabic. The battery passport. All batteries by night, and the same page in Arabic](docs/pictures/aeris.gif)

*Two minutes, from the first page to the passport. Every person, drone and battery in it is made up, and the flight is simulated.*

## Try it

You need [Docker](https://docs.docker.com/get-started/get-docker/), [Git](https://git-scm.com) and [Node.js 22 or newer](https://nodejs.org). Nothing else has to be installed.

```sh
git clone https://github.com/unknownyahia/aeris.git
cd aeris
./aeris start       # on Windows: .\aeris start
./aeris password    # the people of the sample fleet, and their passwords
```

The first start builds everything and takes about ten minutes. After that it takes one. Open <http://localhost:3206> and be one of them:

| Sign in as | and try this |
| --- | --- |
| **noor**, who runs the fleet | Press "Decide now" on the first page. Then open drone AX-07 and lift out its battery |
| **sami**, a technician | See what noor's decision put into his queue. Then open AX-07 and fly it with the arrow keys and W, A, S, D. Open a second browser as noor, watch him, and stop him |
| **hana**, from a repair shop | See that she finds exactly one battery: the one that was shared with her |

`./aeris stop` ends it and keeps the data.

## What it does

- **One number that somebody can check.** Measured capacity divided by capacity when new, with its plus and minus. There is no number without a real test, a calibrated device and a protocol that somebody has read. Next to it stands what supports it, and what could speak against it.
- **A person decides.** AERIS suggests nothing. It asks why, what else was possible and why not that. What has to leave a drone becomes work for the technician, and after 90 days AERIS asks how it went.
- **A history that nobody can change quietly.** Every record carries the fingerprint of the one before. A wrong test is crossed out and stays, with the right one next to it.
- **A phone at the bench.** The camera reads the label. A swap takes three taps. Without a signal, everything waits on the phone and goes out once.
- **A drone in 3D, and in the air.** Every battery and motor can be lifted out. A simulated drone flies over a farm with two sticks, everybody sees it live, and a colleague can stop it. It is marked as simulated wherever it appears.
- **More than one company.** A battery can be shared, handed to a repair shop or sold. Each side sees what it may see, and no more.
- **The battery passport.** From February 2027, the EU wants one for large batteries. AERIS shows its 50 facts, each with its source or as "not known yet", and hands them on in the official forms.
- **English and Arabic**, by day and by night, on a computer and on a phone, with a mouse, a keyboard or a screen reader.

<p>
  <img alt="39 batteries as cells, each filled to what is left, in green, orange and red, by night" src="docs/pictures/batteries.png" width="49%">
  <img alt="The page of a battery in Arabic, from right to left" src="docs/pictures/arabic.png" width="49%">
  <img alt="Everything that happened to one battery, with a sentence that says that its history is intact" src="docs/pictures/history.png" width="49%">
  <img alt="Nine of eleven decisions turned out well: how the decisions of a year went" src="docs/pictures/decisions.png" width="49%">
</p>

## How it is built

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/architecture-dark.png">
  <img alt="The architecture of AERIS. People use the website in a browser. The website, written with Next.js, signs them in with Keycloak and asks the backend. The backend is one Spring Boot program with walls inside: evidence, assessment, decisions, passport, identity, parts, drones, flight, views and operations. Test devices send their results straight to it. PostgreSQL 17 enforces the rules that must never break. An amber line follows a measured number from the test device to the passport." src="docs/pictures/architecture-light.png">
</picture>

Java 21 and Spring Boot 4, PostgreSQL 17, Next.js 16 with React 19 and three.js, Keycloak, ClamAV and Docker. [How AERIS works](docs/how-it-works.md) tells the rest.

## Worth a look, if you write software

- **The database keeps the promises.** Which organisation sees which row is decided in PostgreSQL, so a forgotten line in Java leaks nothing. About 300 [attempts to break its rules](backend/src/test/db/rules.sql) run with every check.
- **A seal that notices the administrator, too.** Somebody with every right in the database could change an old record and forge every seal after it. The fingerprint that left the database the night before gives it away. [What that proves, and what it does not](docs/protected-history.md).
- **A flight is a chain of legs.** The server sends only what the pilot changes, and every browser works out the same place at the same moment. When the pilot is silent for three seconds, the drone keeps its place. [Why it is like that](docs/decisions/0064-a-flight-is-a-chain-of-legs.md).
- **A 3D model that grows out of a drawing.** The page comes with a flat drawing from the server, and the model is built from the same points and stands up from it. So a slow phone sees the drone at once. [More](docs/decisions/0067-the-drone-in-space-grows-out-of-the-drawing.md).
- **Exactly once, over a weak signal.** A test that was typed in a cellar is stored once, even when only the answer got lost. [More](docs/decisions/0049-the-outbox-of-the-phone.md).
- **A browser without secrets.** The tokens stay on the server of the website. The browser holds a random word, and the page behind a label runs no program at all.
- **One command for its whole life.** Start, encrypted backup, restore, a way back after an update: `./aeris help`. Each of them proves itself in a drill before a version comes out.
- **75 decisions and 80 mistakes.** Each [decision](docs/decisions) names the ways that were not taken and what is good about them. Each [mistake](docs/learning/mistakes.md) names its cause and the test that stops it from coming back. `./aeris why backup` asks both.

## How it is tested

`./aeris check` runs everything on your computer, and the same runs for every change on GitHub: on Linux as a whole, and on Windows without Docker. Once a week a Mac does it, too.

| Part | What runs |
| --- | --- |
| Backend, against a real PostgreSQL | about 590 tests. One of them sends 8,300 strange requests, spread over every address |
| Website | about 280 tests |
| In a real browser | about 250 tests: each page in both languages, by day and by night, on a computer and on a phone, also for people who see or move badly, and the ways that people go |
| As a whole | a second AERIS starts, is used, backed up, restored and removed |
| How fast | with 1,000 drones and 15,000 tests, [measured](docs/learning/numbers.md) before each version |

## What it is not

Everything in it is made up: the fleet, the people, the batteries and their tests. So this is what nobody has tried yet:

- a real battery, a real battery tester or a real drone. The flight is a simulation, and AERIS sends nothing to an aircraft
- the test method. It is a draft that no expert has signed. And no lawyer has read the passport
- a real phone. AERIS starts on one computer and opens only there, so the pages for the phone were tried in a browser of that size, with a film for a camera. For a real one it needs a web address with https, and nobody has set that up yet
- a label printer, and a graphics card. The tests drew every drone without one
- starting it on Windows or on a Mac, as thoroughly as on Linux. All tests of the code pass there, but GitHub has no Docker for them

It is a personal project and not a product. Nobody has certified anything about it.

## Find your way

| Folder | What is in it |
| --- | --- |
| [`website`](website) | Next.js: the pages, the look, the drone in 3D, and the tests in a browser |
| [`backend`](backend) | Spring Boot: ten modules with walls between them, and the SQL of the database |
| [`tools`](tools) | the command `aeris`, in plain Node.js |
| [`deploy`](deploy) | what runs in Docker, and the pages for signing in |
| [`docs`](docs) | how it works, who may see what, the API, security, decisions, mistakes, numbers |

[CONTRIBUTING.md](CONTRIBUTING.md) says how the code is written, and [CHANGELOG.md](CHANGELOG.md) what is new.

## Who made it

The idea and the direction are mine. Claude Code was my development tool, and it wrote most of the code and the tests.

## Licence

[MIT](LICENSE). The letters are Archivo, B612 Mono and IBM Plex Sans Arabic, under the SIL Open Font License. The official passport forms come from the [IDTA](https://industrialdigitaltwin.org).
