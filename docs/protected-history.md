# Protected history

A used battery is worth what its history is worth. So AERIS makes it provable that nobody changed a record later. This page says how, what it proves, and what it does not prove.

## How it works

1. **Nothing is ever overwritten.** The database refuses to change or delete a test, a result, a decision, an installation, an owner or a number, whoever asks. A mistake gets a new record that corrects the old one, and both stay.
2. **Every record gets a seal.** The seal is a fingerprint (SHA-256) of the record together with the seal before it. So all records of a drone or a battery form one chain. Whoever changes a record breaks its seal. Whoever repairs that seal breaks all the ones after it.
3. **Every night one fingerprint of all chains leaves the database.** AERIS writes it as one line into `history-checkpoints.jsonl`, in the folder `checkpoints` of the private folder (`%LOCALAPPDATA%\AERIS\aeris` on Windows). If the computer was off at night, it does so as soon as it is on again.
4. **Every night AERIS checks one thirtieth of all chains,** so each one is checked every month. A page checks the chain of its own drone or battery each time somebody opens it, and says "History intact" or what is wrong.

## Check it yourself

```
./aeris verify-history
./aeris verify-history D:\copies\history-checkpoints.jsonl
```

This works out every fingerprint again from the database of today and compares it with the file. It also checks every single record against its seal. It is a separate program, not a part of the backend that it checks.

## Keep a copy somewhere else

Whoever can change the whole database and also the file with the checkpoints can forge both. So the file is worth most in a place that this person cannot reach. Copy it once a week to another computer, a USB stick in a drawer, or the mailbox of a colleague. The file holds only fingerprints, so nobody learns anything from it.

## What this proves

- A record that was saved before a checkpoint is still the same record today, if the checkpoint fits.
- A record that is missing, was changed, or was slipped in without AERIS is found and named.
- If somebody rewrote a chain perfectly, the checkpoints narrow down the nights between which it happened.

## What this does not prove

- That a value was right when somebody typed it in. AERIS says who entered it, with which device, and when. It cannot say whether the battery was really on that device.
- That nobody changed a record between the moment it was saved and the next checkpoint, if this person could also repair the chain. That is at most one day.
- Anything about records that never came into AERIS.
- Anything, if both the database and every copy of the checkpoints were in the hands of the same person.

## When something does not fit

1. Do not repair anything, and do not delete anything. AERIS does not repair it either.
2. Do not decide anything about the batteries that are named, and tell their owners that you are looking into it.
3. Make a copy of the database and of the checkpoint file, and note who did it and when.
4. Look at the last backup from before the first night that does not fit (`./aeris verify-history` names the nights). Compare the records that are named.
5. Find out who had access to the database in those nights. In normal operation nobody works in the database directly: the backend is not allowed to change a record, and people have no account there.
