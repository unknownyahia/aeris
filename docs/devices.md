# A tester that sends its results itself

A person can type the result of a test, or load it from a file. A battery tester that is connected to a computer can also send it itself. For that it needs an account of its own.

Such an account can do one thing: send tests in the name of this one device. It sees no battery, no history and no other device. Whoever steals it can send wrong tests of this device until you switch it off, and nothing more.

## Give it an account

1. In AERIS, under Settings, Test devices, add the tester with its certificate.
2. On the computer that runs AERIS, type `./aeris device`. It shows all devices.
3. Type `./aeris device "Bench 2"` with the name of yours. AERIS shows the account and its secret, once. Write both into the program of the tester.

For a new secret, type the same again. The old one stops at once. To take the account away, type `./aeris device "Bench 2" --off`. It is even faster to switch the device off in the settings: from that moment nothing of it is accepted.

## What the program does

`deploy/examples/send-a-test.mjs` is a complete example with 60 lines. Its four settings:

| Setting | Value |
| --- | --- |
| `AERIS_SIGN_IN` | `http://localhost:8380` |
| `AERIS_BACKEND` | `http://localhost:8280` |
| `AERIS_DEVICE` | the account, `device-` and a long number |
| `AERIS_DEVICE_SECRET` | its secret |

1. **Get a pass.** With the account and the secret, the program asks the sign-in service for a pass. It is good for five minutes.
2. **Send the test** to `POST /api/v3/parts/{battery}/evidence`. For `{battery}`, use what stands on the battery: your own code, such as BAT-0142, or the number of the maker. What a test looks like stands in `docs/api/openapi.yaml` under `NewEvidence`.
3. **Read the answer.** 201 means stored. With 422 AERIS names every mistake at once, each with its field. With 409 it has this test already. Without an answer, send the same again with the same `Idempotency-Key`: AERIS stores it once.

## Good to know

- `externalKey` is the number of the test inside the tester. The same number from the same device never counts twice, also not a year later.
- Two batteries that carry the same number are refused, because AERIS cannot know which one it was. Send the own code then.
- The program must run on the computer that runs AERIS, because nothing else can reach it yet. For other computers, somebody has to put https in front.
- The label of the value comes from the device and never from the program: a tester with a valid certificate measures, a file with logs estimates, and in a demo everything is simulated.
- At most 300 requests in a minute.
