# Bringing out a version, and going back

A version is a state of AERIS that passed every check. It has a number, a tag in Git (`v0.2.0`) and a chapter in `CHANGELOG.md`.

**Sample data runs on the folder as it is.** So you always see the newest work. **Your own data runs only on versions.** Unfinished work never meets a real battery.

## Bring out a version

```
./aeris release
./aeris release 0.2.0
```

The first line shows what is new and proposes a number. The second one does the work, in about half an hour:

1. All checks.
2. The self-test: a second AERIS starts, is used and attacked like in real life, and is removed.
3. The same in a real browser, on every page.
4. The drill: a second AERIS starts with the old version, is used, gets the new version, is used, and goes back. Every record must still be there.
5. The measuring: how fast this version is with a thousand drones ([numbers](learning/numbers.md)). A version that misses a goal which the last one reached does not come out.
6. The chapter "Next" in `CHANGELOG.md` gets the number and the day.
7. The tag and the programs of this version. Nothing is uploaded anywhere.

If anything fails, there is no version, and nothing has changed.

The last number grows when only mistakes were repaired (0.2.1), the middle one when something new came in (0.3.0), and the first one when something was taken away. Then there is no way back: the file that takes it away says so in its first line, the drill has nothing to do, and what people entered goes along ([decision 69](decisions/0069-a-new-first-number-leaves-the-old-behind.md)).

## Take a version into use

```
./aeris start
```

With your own data, this takes the newest version. Before that it makes a backup. If the new version does not start, AERIS goes back to the old one by itself and says why.

## Go back

```
./aeris rollback
./aeris rollback 0.1.0
./aeris start --new
```

The first line goes back one version, in about a minute. Nothing is taken out of the database, so nobody loses what was entered in the meantime. AERIS then stays there, also after a restart of the computer, until you type the third line.

`./aeris rollback --drill` proves at any time that this works, without touching your AERIS.

## The two rules that make this possible

**Inside a first number, a version only adds to the database.** The old program must be able to work with the new database. So a column or a table goes away one version after the last program that used it, a new column may be empty or has a value of its own, and an old migration is never edited. `aeris check` reads every new migration and refuses what breaks this rule, with the name of the file that still needs the old thing. The drill then proves it with real programs.

To rename something, take three versions: add the new column and write both, read only the new one, remove the old one.

**The sign-in service never goes back.** Keycloak cannot work on the database of a newer Keycloak. So `aeris rollback` keeps the newer one and gives it the settings that the older website needs. The settings in `deploy/sign-in/realm.json` reach a running service with every start.

A new main version of PostgreSQL or Keycloak is a version of its own, with nothing else in it. There, going back means `aeris restore` with the backup from just before.
