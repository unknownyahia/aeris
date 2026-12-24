# Keys, connections, data and logs

Four lists that an auditor asks for, and that help whoever has to repair something at night.

## Keys and passwords

`aeris start` makes all of them by itself, with the random generator of the operating system. They lie as files in the private folder of this computer (`%LOCALAPPDATA%\AERIS\aeris` on Windows), which only you can open. Each program gets only its own, as a file. None ever stands in Git, in a setting, in a log or on the screen.

| Name | What it does | Who has it | How to replace it |
| --- | --- | --- | --- |
| `database-app`, `database-owner`, `database-web`, `database-retention`, `sign-in-database` | Passwords of the five programs at the database | One program each | `aeris new-passwords` |
| `database-admin` | The administrator of the database, only from inside its container | Nobody in normal operation | As above |
| `website-session` | Encrypts the tokens of people (AES-256-GCM) | Website | As above. Everybody signs in again |
| `website-client` | The website proves with it who it is, at the sign-in service | Website, sign-in service | As above |
| `sign-in-admin` | The administrator of the sign-in service | You | As above |
| `backup-key` | Encrypts the backups (AES-256-GCM, a different key for each file worked out with HKDF) | You, on paper | Delete the file, then `aeris backup --key`. Keep the old key as long as you keep old backups |
| `alert-address` | Where alerts go. It can hold a password of a chat program | Backend, website | `aeris alert <address>` |
| `certificates/` | Encrypted connections between the programs (P-256, TLS 1.3) | One program each. The key of the office that signs them is thrown away at once | They last a year. `aeris start` renews them a month before |
| Secrets of devices | A battery tester proves with it who it is, when it sends its results itself | The program of the tester, and the sign-in service in its own database. AERIS shows each one once | `aeris device <name>`. The old one stops at once |
| Keys of the sign-in service | Sign the tokens (ES256) | Sign-in service, in its own database | In its administration, "Realm settings", "Keys" |

Passwords of people are kept by the sign-in service, as fingerprints (Argon2id). Fingerprints of records are SHA-256. No key is used for two things. If a method becomes weak one day: the format of a backup carries a number for its version, sessions simply start again with a new method, and the history gets a second fingerprint next to the first one, because the old ones must stay checkable.

## Who talks to whom

| From | To | Encrypted | How it proves who it is |
| --- | --- | --- | --- |
| Browser | Website, sign-in page | Not on this computer. On a server, https has to stand in front | Session cookie |
| Website | Backend | No, inside the network of Docker | Token of the person |
| Website, backend, sign-in service | Database | TLS 1.3, with our own certificate | Own user, own password |
| A battery tester with an account | Sign-in service, backend | Not on this computer, and from others not at all yet. On a server, https has to stand in front | Own account and secret, then a pass for five minutes |
| Website, backend | Sign-in service | TLS, with our own certificate | Website: own password. Backend: reads only public keys |
| Backend, website | The address for alerts, if you gave one | https | What stands in the address |
| `aeris` | Docker on this computer | Stays inside the computer | Your user |

AERIS calls no other address. No page loads anything from another website, and nothing counts visitors.

## Kinds of data

| Kind | What belongs to it | Who may see it | Rules |
| --- | --- | --- | --- |
| Secret | Passwords, keys, tokens, the links of invitations | Nobody | Never in a log, a page or a setting. Links of invitations work once and for a week. The database keeps only fingerprints |
| Of people | Name, e-mail, who did what | Colleagues, and whoever may see the record | Never in a log. The name of a tester stays on the record, because the record is worth nothing without it |
| Of an organisation | Drones, tests, health, decisions, prices, photos and reports | As `docs/access.md` says | Only over the backend, never kept by the browser (`no-store`), always in the encrypted backup |
| Not sent yet | A test, a photo or a swap that a phone could not send, and a form that somebody has not finished | The person who wrote it, and whoever holds the unlocked phone | In the storage of this browser (IndexedDB), not encrypted by AERIS, and nowhere else. It goes when it is sent, thrown away, after six days (forms), or when the person signs out |
| Public | Facts about a battery model, and three kinds of its documents | Everybody who scans a label | Correct, with the source of every number. Never anything about one single battery |
| The code of a label | 26 random characters on the battery itself | Everybody who holds the battery | It is no secret and opens nothing private. In a log it stands as `/p/{secret}`, so nobody collects them there. It ends when the label is lost |

How long each thing is kept stands in `docs/how-it-works.md`, "What is kept, and for how long".

## Logs

| Program | What it writes | Form |
| --- | --- | --- |
| Website | One line for every request and for every refused one, sign-ins that did not work, errors | JSON |
| Backend | One line for every request with its result, its time and the number of the person and the organisation, errors, alerts, nightly jobs | JSON |
| Sign-in service | Warnings and errors | JSON |
| Database | Errors, questions that took longer than a second | Text |
| Virus scanner | What it stopped, new signatures, errors. It never learns the name of a file | Text |

- Every line has its time with the time zone. The number of a request (`requestId`) is the same at the website and at the backend, and people see it on the error page.
- Who signed in, who could not, and who changed a password stands in the database of the sign-in service for 30 days ("Events" in its administration). It stays out of the log, because people sometimes type their password into the field for the name.
- Docker keeps the last 30 MB of each program. Whoever may use Docker on this computer can read them. `docker logs aeris-backend-1` shows them.
- A log is never a place for a name, an e-mail address, a password, a token or anything that somebody typed.

## Things that cost much time

| What | Why it cannot stop AERIS |
| --- | --- |
| Checking all histories | Runs at night, one thirtieth at a time |
| Long lists | At most 200 lines in one answer, never one question to the database for each line |
| Looking into a file for viruses, and painting a photo | Happens before anything touches the database, one photo at a time, and a file that takes longer than 20 seconds waits for a minute instead |
| Making a backup | Reads a frozen moment, nobody waits for it |
| Any question to the database | It is stopped after 30 seconds, and after 8 seconds when the website asks |

## Weak spots in libraries

`aeris check` compares every library with the lists of known weak spots (npm and OSV), and updates of packages and images are proposed every week (`.github/dependabot.yml`).

| How bad | At the latest |
| --- | --- |
| Critical or high, and AERIS uses that part | 7 days |
| Critical or high, not used | 30 days |
| Everything else | With the next monthly update |
| No longer cared for by its makers | Replaced within 6 months |
