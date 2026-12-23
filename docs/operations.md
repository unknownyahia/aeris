# Running AERIS

What to look at, what every message means, and how to get everything back. All commands are typed in the AERIS folder. On Windows, write `.\aeris` in place of `./aeris`.

## The commands

| Command | What it does |
| --- | --- |
| `./aeris health` | Says whether everything is well: programs, last backup, last fingerprint of the history, open problems, and how much of the time AERIS was ready |
| `./aeris backup` | Makes an encrypted copy of everything. With a folder (`./aeris backup D:\AERIS-backups`) it goes there from now on |
| `./aeris backup --key` | Shows the key of the backups |
| `./aeris restore --check` | Proves that a backup works: makes one, loads it into a second AERIS, compares every number and removes the copy |
| `./aeris password <name>` | Helps somebody who forgot the password |
| `./aeris device` | Shows all test devices. With a name, it gives that one an account, so it can send its results itself (`docs/devices.md`) |
| `./aeris new-passwords` | Gives every program a new password |
| `./aeris rollback` | Goes back to the version before |
| `./aeris alert <web address>` | From now on, a message goes there when something is wrong. `./aeris alert --test` sends one |

## Do these three things once

1. **Write down the key.** `./aeris backup --key`. The key lies only on this computer. If the computer is gone and nobody has the key, the backups are worth nothing.
2. **Let the backups lie on another disk.** `./aeris backup D:\AERIS-backups`, or a folder of a cloud drive. They are encrypted, so they may lie anywhere.
3. **Say where alerts go.** `./aeris alert https://...`. Slack, Teams, Discord and ntfy.sh all give out such an address. It counts like a password.

`aeris start` makes a backup by itself when the last one is older than 20 hours. A computer that is never switched off needs a daily task. On Windows, type this once, with your own folder:

```
schtasks /Create /SC DAILY /ST 02:30 /TN "AERIS backup" /TR "cmd /c cd /d C:\Users\you\AERIS && aeris.cmd backup"
```

AERIS keeps every backup of the last two days, and the last one of 7 days, 4 weeks and 12 months. Older ones are removed.

## What the alerts mean

Everybody is told once when a problem begins and once when it is over. Every alert also stands in the log.

### not-ready

The backend cannot work for more than two minutes, because the database or the sign-in service does not answer.

1. `./aeris health` names the program that has stopped.
2. `./aeris start` starts it again. It changes nothing else.
3. If it stops again: `docker logs aeris-database-1 --tail 50` or `docker logs aeris-sign-in-1 --tail 50`. A full disk is the usual reason.

### website-not-ready

The website does not answer, or it cannot read its sessions.

1. `./aeris health`
2. `./aeris start`
3. `docker logs aeris-website-1 --tail 50`

### backend-gone

The website cannot reach the backend at all. The backend cannot say so itself.

1. `./aeris health`
2. `./aeris start`
3. `docker logs aeris-backend-1 --tail 50`

### errors

More than one of a hundred requests failed in the last five minutes.

1. `./aeris health`. Often another problem is the reason.
2. `docker logs aeris-backend-1 --since 10m`, and look for `"level":"ERROR"`. The `requestId` is the number that people see on the error page.
3. If it began with a new version: `./aeris rollback`. Nobody loses anything ([Bringing out a version](releasing.md)).

### disk-full

The disk is more than 80% full. At 100% the database stops.

1. Empty the recycle bin, and look for large files with the Windows program "Storage".
2. `docker builder prune` removes what building the programs has left behind. After many versions, that can be 30 GB. It touches no data, and no container of another program. The larger command, which clears everything that Docker does not use, also removes what has only been stopped, whoever it belongs to. Leave that one alone.
3. `docker image ls` shows old versions of AERIS. `docker image rm aeris/website:0.1.0 aeris/backend:0.1.0 aeris/sign-in:0.1.0` removes one. When somebody goes back to it, AERIS builds it again.
4. Move the backups to another disk: `./aeris backup D:\AERIS-backups`.

### no-backup

There has been no backup for 26 hours.

1. `./aeris backup`. It says what is wrong.
2. Is the disk or the cloud folder connected?
3. Is the daily task still there? `schtasks /Query /TN "AERIS backup"`

### virus-scanner

The virus scanner does not answer for more than ten minutes, or it has learned nothing new for more than a week. AERIS goes on working. New photos and reports wait, and only the person who brought them can open them.

1. `./aeris start` starts it again. It needs about a minute until it knows all viruses.
2. `docker logs aeris-scanner-1 --tail 50`. It needs about 1 GB of memory, and a computer with too little stops it.
3. If it learns nothing new: it fetches new signatures from `database.clamav.net`. Does the computer reach the internet, and does a firewall allow this address?

Files that were waiting are checked by themselves as soon as it is back.

### broken-history

A record, a photo or a report was changed or removed outside AERIS. This is serious.

1. Do not repair or delete anything.
2. `./aeris verify-history` names the records and the nights.
3. Go on with [Protected history](protected-history.md), "When something does not fit".

## Somebody cannot sign in

AERIS sends no e-mails yet, so you help.

1. **Be sure who asks.** Call back on a number that you know, or see the person. A voice or an e-mail alone is not enough: whoever gets the new password has the account.
2. `./aeris password sami` (the sign-in name or the e-mail address). It shows a password that works once.
3. Tell it to the person on the phone. AERIS then asks for an own one.

If the person lost the phone with the second step, it is `./aeris password sami --lost-phone`. Take step 1 twice as seriously, because this removes the second lock. The person sets it up again under Settings, "Your account".

Every open session of the person ends, so a lost phone or computer opens nothing any more.

If somebody leaves who could open the private folder of this computer: `./aeris new-passwords` gives every program a new password. Everybody signs in again, everything else stays.

## Getting everything back

On a new computer, or after the disk broke:

1. Put the AERIS folder there, and open a window in it.
2. `./aeris restore D:\AERIS-backups\aeris-20261223T020000Z.backup`
3. Type the key. The backup is read completely and checked before anything happens.

A few minutes later AERIS runs, and people sign in with the same name and password as before. Everything that was entered after the backup is gone, so tell people from when it is.

A backup never goes over an AERIS that has data. The command then says so and changes nothing.

A backup holds the database, the accounts and all photos and reports. `./aeris restore --check` compares every number and every file, byte by byte.

## Numbers for a monitoring program

`http://127.0.0.1:8281/metrics` gives numbers in the form of Prometheus: requests, errors, duration, database connections, and

| Name | Meaning |
| --- | --- |
| `aeris_backup_age_seconds` | Age of the last backup |
| `aeris_checkpoint_age_seconds` | Age of the last fingerprint of the history |
| `aeris_open_alerts` | Open problems |

`/health/live` says whether the program runs, `/health/ready` whether it can work. Both say only up or down. The port can be reached only from this computer.

## What AERIS does by itself

| When | What |
| --- | --- |
| Every minute | Looks at itself, writes down whether it was ready, sends alerts. Shows files to the virus scanner that came while it was away |
| Every hour | The website removes ended sessions |
| Every two hours | The virus scanner fetches new signatures |
| Every night after 2 o'clock, or as soon as the computer is on | Writes the fingerprint of all histories, checks one thirtieth of them and of all files, removes what has expired and files that belonged to nothing for a week |

What is kept and for how long stands in `docs/how-it-works.md`. The logs hold no names, no passwords and nothing that people typed. Docker keeps the last 30 MB of each program.

If the whole computer is off, nobody can send an alert. When AERIS runs on a server, a service that looks from outside (for example UptimeRobot) should ask the website every few minutes.
