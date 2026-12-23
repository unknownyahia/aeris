# For AI agents that work on AERIS

People may read it, too. AERIS is a personal project, and most of it was written together with an AI. So the rules for one hold for the other.

| You need | Look here |
| --- | --- |
| What AERIS is, and how to start it | [README.md](README.md) |
| How everything fits together | [docs/how-it-works.md](docs/how-it-works.md) |
| How code, tables, pages and tests are written | [CONTRIBUTING.md](CONTRIBUTING.md) |
| Why it is like this, and what else was possible | [docs/decisions](docs/decisions), or `./aeris why <word>` |
| What went wrong before, and what stops it now | [docs/learning/mistakes.md](docs/learning/mistakes.md) |

## Rules

1. Work only inside this folder. AERIS starts and stops only what carries its own name in Docker. Never clear containers, images or data of other programs.
2. Never print, store or upload passwords, tokens, keys or certificates. `./aeris start` makes all of them by itself, outside of this folder.
3. Start and stop AERIS only with `./aeris start` and `./aeris stop`.
4. Say what is true. Label simulated data as simulated, give no health without qualified evidence, and never write that AERIS is certified, compliant or validated.
5. A migration that is on `main` is never changed.
6. When you find a mistake that could happen again, write it down with its cause and with the test that stops it. When there were real alternatives, write down why not the others. `./aeris check` fails without it.

## Before you say that something is done

- `./aeris check` runs everything: about five minutes. `website`, `backend` or `tools` behind it runs one part.
- `./aeris start --check` starts a second AERIS in Docker, uses it like people do, and removes it again. With `--browser` behind it, a real browser does that, on every page.
- `./aeris measure` says how fast it is with a thousand drones.
