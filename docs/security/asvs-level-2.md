# The OWASP checklist

OWASP is the open community for safe web applications. Its Application Security Verification Standard (ASVS) 5.0.0 has 253 questions for level 2, the level for applications that hold business data. This page answers all of them.

**195 yes, 17 no, 41 not applicable.** Looked at on 23 December 2026.

The questions stand here in short words. The full ones, with the reasons, are at [OWASP](https://github.com/OWASP/ASVS/tree/v5.0.0/5.0/en). A "yes" always names a test, or the file where it is done. `aeris check` fails when such a file is gone, or when a number is missing.

## What is open

| When | Numbers | What it is |
| --- | --- | --- |
| Before AERIS runs on a server on the internet | 3.5.4, 12.2.1, 12.2.2, 12.3.1, 12.3.3, 13.3.1, 16.4.2, 16.4.3 | What a server needs: https everywhere, two host names, a safe for passwords, logs in a second place |
| When a customer asks for it | 6.3.3 | An organisation can demand the second step from everybody |
| Stays like this, on purpose | 3.3.1, 3.3.3, 7.5.2, 12.3.4, 13.2.1, 14.2.1, 14.3.1, 14.3.3 | The reason stands in the line |

## V1 Encoding and sanitising

| Number | Level | What it asks | Answer | Where to see it |
| --- | --- | --- | --- | --- |
| 1.1.1 | 2 | Text is decoded once, before it is checked | yes | [openapi.yaml](../api/openapi.yaml), [EvidenceApiTest.java](../../backend/src/test/java/aeris/evidence/EvidenceApiTest.java): the framework decodes, our code never does it again |
| 1.1.2 | 2 | Text is encoded at the last moment, by whoever shows it | yes | [eslint.config.mjs](../../website/eslint.config.mjs) forbids the ways around React |
| 1.2.1 | 1 | What goes into a page is encoded for its place | yes | [eslint.config.mjs](../../website/eslint.config.mjs), [server.test.mjs](../../website/tests/server.test.mjs) |
| 1.2.2 | 1 | Parts of an address are encoded, and only safe kinds of addresses exist | yes | [addresses.ts](../../website/src/server/addresses.ts), [client.ts](../../website/src/api/client.ts), [server.test.mjs](../../website/tests/server.test.mjs). Addresses that people type must start with http: [WebAddress.java](../../backend/src/main/java/aeris/shared/typed/WebAddress.java), [PartTypeApiTest.java](../../backend/src/test/java/aeris/parts/PartTypeApiTest.java) |
| 1.2.3 | 1 | Data is written as JSON by a library, never by hand | yes | [ProblemWriter.java](../../backend/src/main/java/aeris/shared/web/ProblemWriter.java), [client.ts](../../website/src/api/client.ts) |
| 1.2.4 | 1 | Typed text never becomes part of a question to the database | yes | [SeparationTest.java](../../backend/src/test/java/aeris/identity/SeparationTest.java), [EvidenceApiTest.java](../../backend/src/test/java/aeris/evidence/EvidenceApiTest.java), [rules.sql](../../backend/src/test/db/rules.sql) |
| 1.2.5 | 1 | No typed text reaches a command of the operating system | yes | [shell.mjs](../../tools/lib/shell.mjs): the tools pass a list of words, the programs start no commands |
| 1.2.6 | 2 | LDAP | not applicable | Not used |
| 1.2.7 | 2 | XPath | not applicable | Not used |
| 1.2.8 | 2 | LaTeX | not applicable | Not used |
| 1.2.9 | 2 | Typed text in search patterns | not applicable | No pattern is built from typed text |
| 1.3.1 | 1 | HTML that people write in an editor | not applicable | There is no such editor. Everything is plain text |
| 1.3.2 | 1 | No eval and nothing like it | yes | [eslint.config.mjs](../../website/eslint.config.mjs), [headers.ts](../../website/src/server/headers.ts) |
| 1.3.3 | 2 | What goes to a dangerous place is cleaned first | yes | [RequestIdFilter.java](../../backend/src/main/java/aeris/shared/web/RequestIdFilter.java), [addresses.ts](../../website/src/server/addresses.ts), [server.test.mjs](../../website/tests/server.test.mjs) |
| 1.3.4 | 2 | SVG pictures from people | not applicable | Not accepted |
| 1.3.5 | 2 | Markdown, templates or styles from people | not applicable | Not accepted |
| 1.3.6 | 2 | Nobody can make our server call an address of their choice | yes | [settings.ts](../../website/src/server/settings.ts): it calls only addresses from its own settings |
| 1.3.7 | 2 | Templates from people | not applicable | The pages of the sign-in service are fixed files |
| 1.3.8 | 2 | JNDI | not applicable | Not used |
| 1.3.9 | 2 | Memcache | not applicable | Not used |
| 1.3.10 | 2 | Format strings from people | not applicable | All of them stand in the code |
| 1.3.11 | 2 | Text inside e-mails | not applicable | AERIS sends no e-mails |
| 1.4.1 | 2 | Safe use of memory | yes | [pom.xml](../../backend/pom.xml), [package.json](../../website/package.json): Java and TypeScript look after that |
| 1.4.2 | 2 | Numbers cannot overflow | yes | [EvidenceCheckTest.java](../../backend/src/test/java/aeris/evidence/domain/EvidenceCheckTest.java), [openapi.yaml](../api/openapi.yaml): every number has its limits |
| 1.4.3 | 2 | Memory and connections are given back | yes | [database.ts](../../website/src/server/database.ts), [ActorScope.java](../../backend/src/main/java/aeris/identity/api/ActorScope.java) |
| 1.5.1 | 1 | XML | not applicable | No XML is read |
| 1.5.2 | 2 | Reading data creates only the expected things | yes | [application.properties](../../backend/src/main/resources/application.properties): unknown fields are refused, [EvidenceApiTest.java](../../backend/src/test/java/aeris/evidence/EvidenceApiTest.java) |

## V2 Validation and business rules

| Number | Level | What it asks | Answer | Where to see it |
| --- | --- | --- | --- | --- |
| 2.1.1 | 1 | The rules for inputs are written down | yes | [openapi.yaml](../api/openapi.yaml), [EvidenceCheckTest.java](../../backend/src/test/java/aeris/evidence/domain/EvidenceCheckTest.java) |
| 2.1.2 | 2 | Rules for inputs that belong together are written down | yes | [EvidenceCheckTest.java](../../backend/src/test/java/aeris/evidence/domain/EvidenceCheckTest.java), [docs/battery-test-protocol.md](../battery-test-protocol.md) |
| 2.1.3 | 2 | Limits for people and for the whole system are written down | yes | [docs/how-it-works.md](../how-it-works.md), section Limits |
| 2.2.1 | 1 | Every input is checked against those rules | yes | [EvidenceCheckTest.java](../../backend/src/test/java/aeris/evidence/domain/EvidenceCheckTest.java), [IdentityApiTest.java](../../backend/src/test/java/aeris/identity/IdentityApiTest.java) |
| 2.2.2 | 1 | The check happens on the server | yes | [EvidenceApiTest.java](../../backend/src/test/java/aeris/evidence/EvidenceApiTest.java) |
| 2.2.3 | 2 | Inputs that do not fit together are refused | yes | [EvidenceCheckTest.java](../../backend/src/test/java/aeris/evidence/domain/EvidenceCheckTest.java), [PartIdentityApiTest.java](../../backend/src/test/java/aeris/parts/PartIdentityApiTest.java), [rules.sql](../../backend/src/test/db/rules.sql) |
| 2.3.1 | 1 | Steps cannot be skipped | yes | [rules.sql](../../backend/src/test/db/rules.sql), [IdentityApiTest.java](../../backend/src/test/java/aeris/identity/IdentityApiTest.java), [sessions.test.mjs](../../website/tests/sessions.test.mjs) |
| 2.3.2 | 2 | The limits are enforced | yes | [WebProtectionTest.java](../../backend/src/test/java/aeris/shared/WebProtectionTest.java), [server.test.mjs](../../website/tests/server.test.mjs), [IdentityApiTest.java](../../backend/src/test/java/aeris/identity/IdentityApiTest.java) |
| 2.3.3 | 2 | A change happens completely or not at all | yes | [EvidenceApiTest.java](../../backend/src/test/java/aeris/evidence/EvidenceApiTest.java), [ImportApiTest.java](../../backend/src/test/java/aeris/evidence/ImportApiTest.java) for a file with many tests, [TransactionGuard.java](../../backend/src/test/java/aeris/testing/TransactionGuard.java) |
| 2.3.4 | 2 | Nobody gets the same thing twice when two people are fast | yes | [PlaceApiTest.java](../../backend/src/test/java/aeris/drones/PlaceApiTest.java), [IdentityApiTest.java](../../backend/src/test/java/aeris/identity/IdentityApiTest.java), [CorrectionApiTest.java](../../backend/src/test/java/aeris/evidence/CorrectionApiTest.java) |
| 2.4.1 | 2 | Programs cannot flood us | yes | [limits.ts](../../website/src/server/limits.ts), [RequestLimit.java](../../backend/src/main/java/aeris/shared/RequestLimit.java), [start-check.mjs](../../tools/lib/start-check.mjs) |

## V3 The website in the browser

| Number | Level | What it asks | Answer | Where to see it |
| --- | --- | --- | --- | --- |
| 3.2.1 | 1 | An answer that is not a page cannot be opened as one | yes | [headers.ts](../../website/src/server/headers.ts), [server.test.mjs](../../website/tests/server.test.mjs), [WebProtectionTest.java](../../backend/src/test/java/aeris/shared/WebProtectionTest.java) |
| 3.2.2 | 1 | Text is shown as text | yes | [eslint.config.mjs](../../website/eslint.config.mjs) |
| 3.3.1 | 1 | Cookies are Secure and their names say so | **no** | The cookies of the website: yes, [cookies.ts](../../website/src/server/cookies.ts), [sessions.test.mjs](../../website/tests/sessions.test.mjs). Keycloak names its own cookies without the prefix, and that cannot be changed |
| 3.3.2 | 2 | SameSite fits each cookie | yes | [cookies.ts](../../website/src/server/cookies.ts), [sessions.test.mjs](../../website/tests/sessions.test.mjs) |
| 3.3.3 | 2 | Cookies begin with __Host- | **no** | As 3.3.1. On a server the sign-in service gets its own host name, which nobody shares |
| 3.3.4 | 2 | Scripts cannot read the session | yes | [cookies.ts](../../website/src/server/cookies.ts), [sessions.test.mjs](../../website/tests/sessions.test.mjs) |
| 3.4.1 | 1 | Browsers use only https from the first visit on | yes | [headers.ts](../../website/src/server/headers.ts), [server.test.mjs](../../website/tests/server.test.mjs): as soon as the address is https |
| 3.4.2 | 1 | Other websites may not read our answers | yes | [WebProtectionTest.java](../../backend/src/test/java/aeris/shared/WebProtectionTest.java), [start-check.mjs](../../tools/lib/start-check.mjs) |
| 3.4.3 | 2 | A Content-Security-Policy | yes | [headers.ts](../../website/src/server/headers.ts), [server.test.mjs](../../website/tests/server.test.mjs), [start-check.mjs](../../tools/lib/start-check.mjs). The page behind a label runs no script at all |
| 3.4.4 | 2 | nosniff on every answer | yes | [headers.ts](../../website/src/server/headers.ts), [server.test.mjs](../../website/tests/server.test.mjs), [WebProtectionTest.java](../../backend/src/test/java/aeris/shared/WebProtectionTest.java) |
| 3.4.5 | 2 | Other websites do not learn which page somebody came from | yes | [headers.ts](../../website/src/server/headers.ts), [server.test.mjs](../../website/tests/server.test.mjs) |
| 3.4.6 | 2 | No page can be put into a frame | yes | [headers.ts](../../website/src/server/headers.ts), [start-check.mjs](../../tools/lib/start-check.mjs) |
| 3.5.1 | 1 | Changes come only from our own pages | yes | [proxy.ts](../../website/src/proxy.ts), [server.test.mjs](../../website/tests/server.test.mjs), [start-check.mjs](../../tools/lib/start-check.mjs) |
| 3.5.2 | 1 | Not relying on questions before a request (CORS) | yes | [proxy.ts](../../website/src/proxy.ts) looks at Origin itself |
| 3.5.3 | 1 | Looking never changes anything | yes | [proxy.ts](../../website/src/proxy.ts), [openapi.yaml](../api/openapi.yaml). Signing in is the exception: OpenID Connect comes back with GET, and [sessions.test.mjs](../../website/tests/sessions.test.mjs) shows that a false way back opens nothing |
| 3.5.4 | 2 | Different programs have different host names | **no** | On one computer both are localhost. On a server they need two names |
| 3.5.5 | 2 | Messages between windows are checked | not applicable | Our windows talk over a channel that other websites cannot reach |
| 3.7.1 | 2 | Only living browser technology | yes | [package.json](../../website/package.json) |
| 3.7.2 | 2 | Nobody is sent to a foreign address | yes | [addresses.ts](../../website/src/server/addresses.ts), [server.test.mjs](../../website/tests/server.test.mjs) |

## V4 API

| Number | Level | What it asks | Answer | Where to see it |
| --- | --- | --- | --- | --- |
| 4.1.1 | 1 | Every answer says what it is | yes | [Contract.java](../../backend/src/test/java/aeris/testing/Contract.java) compares it for every answer |
| 4.1.2 | 2 | Only pages move people from http to https | not applicable | Nothing answers on http except on this computer. Not on a server yet |
| 4.1.3 | 2 | People cannot fake the headers that our own servers set | yes | [proxy.ts](../../website/src/proxy.ts), [server.test.mjs](../../website/tests/server.test.mjs) |
| 4.2.1 | 2 | Two servers never read one request as two | yes | [start-check.mjs](../../tools/lib/start-check.mjs): two lengths in one request are refused |
| 4.3.1 | 2 | GraphQL | not applicable | Not used |
| 4.3.2 | 2 | GraphQL | not applicable | Not used |
| 4.4.1 | 1 | WebSocket | not applicable | Not used |
| 4.4.2 | 2 | WebSocket | not applicable | Not used |
| 4.4.3 | 2 | WebSocket | not applicable | Not used |
| 4.4.4 | 2 | WebSocket | not applicable | Not used |

## V5 Files

| Number | Level | What it asks | Answer | Where to see it |
| --- | --- | --- | --- | --- |
| 5.1.1 | 2 | The rules for files are written down | yes | [docs/how-it-works.md](../how-it-works.md), Keep a photo or a report, Load many tests from one file, and Limits. [docs/access.md](../access.md) |
| 5.2.1 | 1 | Only files of a size that we can handle | yes | [proxy.ts](../../website/src/proxy.ts), [FileService.java](../../backend/src/main/java/aeris/evidence/application/FileService.java): 25 MB, and what a photo may need in memory ([PhotosTest.java](../../backend/src/test/java/aeris/evidence/internal/PhotosTest.java)). A table with tests: 5 MB, 10,000 rows and 2,000 batteries ([ImportLook.java](../../backend/src/main/java/aeris/evidence/application/ImportLook.java), [CsvTable.java](../../backend/src/main/java/aeris/evidence/domain/CsvTable.java)) |
| 5.2.2 | 1 | The content fits the name | yes | [FileType.java](../../backend/src/main/java/aeris/evidence/domain/FileType.java) looks inside, and AERIS gives the name an ending that fits ([FileTypeTest.java](../../backend/src/test/java/aeris/evidence/domain/FileTypeTest.java)). Photos are painted anew ([PhotosTest.java](../../backend/src/test/java/aeris/evidence/internal/PhotosTest.java)) |
| 5.2.3 | 2 | Packed files are checked before unpacking | not applicable | Packed files are not accepted |
| 5.3.1 | 1 | Files of people are never run | yes | They lie in a folder that no program runs from or shows by itself ([FileStore.java](../../backend/src/main/java/aeris/evidence/internal/FileStore.java), [compose.yaml](../../deploy/compose.yaml)). The browser is told that nothing in them may run ([files.ts](../../website/src/server/files.ts)) |
| 5.3.2 | 1 | Our own names for files, never those of people | yes | [FileStore.java](../../backend/src/main/java/aeris/evidence/internal/FileStore.java): a random number |
| 5.4.1 | 2 | The name of a downloaded file comes from us | yes | [FileName.java](../../backend/src/main/java/aeris/evidence/domain/FileName.java), [FileApiTest.java](../../backend/src/test/java/aeris/evidence/FileApiTest.java): the address holds a number, and the answer says the name |
| 5.4.2 | 2 | Names of files are encoded | yes | [FileController.java](../../backend/src/main/java/aeris/evidence/web/FileController.java), [FileApiTest.java](../../backend/src/test/java/aeris/evidence/FileApiTest.java) |
| 5.4.3 | 2 | A virus check | yes | [VirusScanner.java](../../backend/src/main/java/aeris/evidence/internal/VirusScanner.java), [FileApiTest.java](../../backend/src/test/java/aeris/evidence/FileApiTest.java), [start-check.mjs](../../tools/lib/start-check.mjs) |

## V6 Signing in

| Number | Level | What it asks | Answer | Where to see it |
| --- | --- | --- | --- | --- |
| 6.1.1 | 1 | How guessing passwords is stopped is written down | yes | [threat-model.md](threat-model.md) |
| 6.1.2 | 2 | A list of words that are easy to guess for us | yes | [make-list.mjs](../../deploy/sign-in/passwords/make-list.mjs) |
| 6.1.3 | 2 | All ways of signing in are written down | yes | [threat-model.md](threat-model.md), section The one way in |
| 6.2.1 | 1 | At least 8 characters | yes | 12. [realm.json](../../deploy/sign-in/realm.json), [sign-in-check.mjs](../../tools/lib/sign-in-check.mjs) |
| 6.2.2 | 1 | People can change their password | yes | [AccountScreen.tsx](../../website/src/screens/AccountScreen.tsx), [sessions.test.mjs](../../website/tests/sessions.test.mjs) |
| 6.2.3 | 1 | That needs the old one | yes | [realm.json](../../deploy/sign-in/realm.json): maxAuthAge(0) asks for it first |
| 6.2.4 | 1 | Not one of the 3,000 most used | yes | [make-list.mjs](../../deploy/sign-in/passwords/make-list.mjs), [sign-in-check.mjs](../../tools/lib/sign-in-check.mjs) |
| 6.2.5 | 1 | No rules about capitals and signs | yes | [realm.json](../../deploy/sign-in/realm.json) |
| 6.2.6 | 1 | The password is hidden while typing | yes | [template.ftl](../../deploy/sign-in/theme/login/template.ftl), and a button shows it |
| 6.2.7 | 1 | Pasting and password managers work | yes | [template.ftl](../../deploy/sign-in/theme/login/template.ftl) does nothing against them |
| 6.2.8 | 1 | The password is checked exactly as typed | yes | [sign-in-check.mjs](../../tools/lib/sign-in-check.mjs): other capitals or half of it do not work |
| 6.2.9 | 2 | 64 characters are possible | yes | [sign-in-check.mjs](../../tools/lib/sign-in-check.mjs): 128 are the limit |
| 6.2.10 | 2 | Nobody has to change a password without a reason | yes | [realm.json](../../deploy/sign-in/realm.json) |
| 6.2.11 | 2 | Our own words are refused | yes | [make-list.mjs](../../deploy/sign-in/passwords/make-list.mjs), [sign-in-check.mjs](../../tools/lib/sign-in-check.mjs) |
| 6.2.12 | 2 | Stolen passwords are refused | yes | [make-list.mjs](../../deploy/sign-in/passwords/make-list.mjs), [sign-in-check.mjs](../../tools/lib/sign-in-check.mjs) |
| 6.3.1 | 1 | Guessing is slowed down as written | yes | [realm.json](../../deploy/sign-in/realm.json), [sign-in-check.mjs](../../tools/lib/sign-in-check.mjs) |
| 6.3.2 | 1 | No accounts that everybody knows | yes | [private.mjs](../../tools/lib/private.mjs), [start.test.mjs](../../tools/test/start.test.mjs): every password is random. The demo people exist only with sample data |
| 6.3.3 | 2 | A second step for everybody | **no** | Everybody can switch it on ([AccountScreen.tsx](../../website/src/screens/AccountScreen.tsx)), nobody has to. An organisation will be able to demand it when a customer asks for that |
| 6.3.4 | 2 | No hidden second way in | yes | [sign-in-check.mjs](../../tools/lib/sign-in-check.mjs) |
| 6.4.1 | 1 | First passwords are random and end soon | yes | [IdentityApiTest.java](../../backend/src/test/java/aeris/identity/IdentityApiTest.java): people choose their own. Links of invitations are random, work once and for a week |
| 6.4.2 | 1 | No secret questions | yes | [realm.json](../../deploy/sign-in/realm.json) |
| 6.4.3 | 2 | A safe way for a forgotten password | yes | [start-check.mjs](../../tools/lib/start-check.mjs), [operations.md](../operations.md): whoever runs AERIS gives a password that works once. The second step stays |
| 6.4.4 | 2 | A lost second step needs the same proof | yes | [operations.md](../operations.md), section Somebody cannot sign in |
| 6.5.1 | 2 | A number works once | yes | [realm.json](../../deploy/sign-in/realm.json): otpPolicyCodeReusable is false |
| 6.5.2 | 2 | Recovery codes are kept safely | not applicable | There are none |
| 6.5.3 | 2 | The secret of the second step is random | yes | [realm.json](../../deploy/sign-in/realm.json): Keycloak makes it |
| 6.5.4 | 2 | Codes are long enough | yes | [realm.json](../../deploy/sign-in/realm.json): six digits |
| 6.5.5 | 2 | A number ends after 30 seconds | yes | [realm.json](../../deploy/sign-in/realm.json). The one before and the one after also work, because clocks differ |
| 6.6.1 | 2 | Codes by SMS | not applicable | Not used |
| 6.6.2 | 2 | Codes by another way | not applicable | Not used |
| 6.6.3 | 2 | Guessing such codes | not applicable | Not used |
| 6.8.1 | 2 | Two sign-in services cannot be confused | yes | [WhoIsAskingFilter.java](../../backend/src/main/java/aeris/identity/internal/WhoIsAskingFilter.java): a person is the service and the number together |
| 6.8.2 | 2 | Signatures are always checked | yes | [IdentityApiTest.java](../../backend/src/test/java/aeris/identity/IdentityApiTest.java), [sessions.test.mjs](../../website/tests/sessions.test.mjs), [sign-in-check.mjs](../../tools/lib/sign-in-check.mjs) |
| 6.8.3 | 2 | SAML | not applicable | Not used |
| 6.8.4 | 2 | Stronger sign-in for some functions | not applicable | No function asks for it |

## V7 Sessions

| Number | Level | What it asks | Answer | Where to see it |
| --- | --- | --- | --- | --- |
| 7.1.1 | 2 | How long sessions last is written down, with the reason | yes | [docs/how-it-works.md](../how-it-works.md), section Limits. One hour, because workshops share computers |
| 7.1.2 | 2 | How many sessions one person may have is written down | yes | [threat-model.md](threat-model.md): any number, because people use a phone and a computer |
| 7.1.3 | 2 | All programs that keep sessions are written down | yes | [docs/how-it-works.md](../how-it-works.md), section The main flows |
| 7.2.1 | 1 | Sessions are checked on the server | yes | [sessions.ts](../../website/src/server/sessions.ts) |
| 7.2.2 | 1 | Every session has its own random word | yes | [sessions.ts](../../website/src/server/sessions.ts), [sessions.test.mjs](../../website/tests/sessions.test.mjs) |
| 7.2.3 | 1 | It is long enough | yes | [sealed.ts](../../website/src/server/sealed.ts): 256 random bits |
| 7.2.4 | 1 | Signing in again gives a new one | yes | [sessions.test.mjs](../../website/tests/sessions.test.mjs) |
| 7.3.1 | 2 | It ends without use | yes | [sessions.test.mjs](../../website/tests/sessions.test.mjs) |
| 7.3.2 | 2 | It ends in any case after some time | yes | [sessions.test.mjs](../../website/tests/sessions.test.mjs) |
| 7.4.1 | 1 | After signing out, it is worthless | yes | [sessions.test.mjs](../../website/tests/sessions.test.mjs), [start-check.mjs](../../tools/lib/start-check.mjs) |
| 7.4.2 | 1 | Switching off an account ends its sessions | yes | [sessions.test.mjs](../../website/tests/sessions.test.mjs): at the latest after five minutes, with the next renewal |
| 7.4.3 | 2 | After a new password, all others can be ended | yes | [AccountScreen.tsx](../../website/src/screens/AccountScreen.tsx), [sessions.test.mjs](../../website/tests/sessions.test.mjs) |
| 7.4.4 | 2 | Signing out is in sight on every page | yes | [layout.tsx](../../website/src/ui/layout.tsx), on a phone under "More": [phone.test.mjs](../../website/tests/phone.test.mjs) |
| 7.4.5 | 2 | Administrators can end sessions | yes | [start-check.mjs](../../tools/lib/start-check.mjs): the sign-in service tells AERIS at once |
| 7.5.1 | 2 | Important changes need the password again | yes | [realm.json](../../deploy/sign-in/realm.json): max_auth_age. The second step may follow within two minutes after signing in |
| 7.5.2 | 2 | People see their sessions and can end them with the password | **no** | They see and end them ([AccountScreen.tsx](../../website/src/screens/AccountScreen.tsx)), but without typing the password. Whoever lost a phone must be fast |
| 7.6.1 | 2 | Both services agree on how long a session lasts | yes | [start.test.mjs](../../tools/test/start.test.mjs), [sessions.test.mjs](../../website/tests/sessions.test.mjs) |
| 7.6.2 | 2 | Nobody gets a session without wanting it | yes | [sessions.test.mjs](../../website/tests/sessions.test.mjs): a link on another website shows our own page first |

## V8 Who may do what

| Number | Level | What it asks | Answer | Where to see it |
| --- | --- | --- | --- | --- |
| 8.1.1 | 1 | The rules are written down | yes | [docs/access.md](../access.md) |
| 8.1.2 | 2 | Also for single fields | yes | [docs/access.md](../access.md), section What each audience sees |
| 8.2.1 | 1 | Every function asks for its permission | yes | [RolesTest.java](../../backend/src/test/java/aeris/identity/RolesTest.java), [RoleTableTest.java](../../backend/src/test/java/aeris/identity/RoleTableTest.java), [DeviceApiTest.java](../../backend/src/test/java/aeris/evidence/DeviceApiTest.java) |
| 8.2.2 | 1 | Every thing belongs to somebody, and only that one sees it | yes | [SeparationTest.java](../../backend/src/test/java/aeris/identity/SeparationTest.java), [rules.sql](../../backend/src/test/db/rules.sql) |
| 8.2.3 | 2 | Single fields are hidden from people who may not see them | yes | [HistoryApiTest.java](../../backend/src/test/java/aeris/views/HistoryApiTest.java), [rules.sql](../../backend/src/test/db/rules.sql), [PublicPassportTest.java](../../backend/src/test/java/aeris/passport/PublicPassportTest.java) |
| 8.3.1 | 1 | The server decides, not the browser | yes | [RolesTest.java](../../backend/src/test/java/aeris/identity/RolesTest.java), [IdentityApiTest.java](../../backend/src/test/java/aeris/identity/IdentityApiTest.java) |
| 8.4.1 | 2 | One organisation can never touch another one | yes | [rules.sql](../../backend/src/test/db/rules.sql), [SeparationTest.java](../../backend/src/test/java/aeris/identity/SeparationTest.java), [SharingApiTest.java](../../backend/src/test/java/aeris/parts/SharingApiTest.java) |

## V9 Tokens

| Number | Level | What it asks | Answer | Where to see it |
| --- | --- | --- | --- | --- |
| 9.1.1 | 1 | The signature is checked first | yes | [IdentityApiTest.java](../../backend/src/test/java/aeris/identity/IdentityApiTest.java), [sign-in-check.mjs](../../tools/lib/sign-in-check.mjs) |
| 9.1.2 | 1 | Only one kind of signature is accepted | yes | [JwtVerificationConfiguration.java](../../backend/src/main/java/aeris/config/JwtVerificationConfiguration.java), [sign-in-check.mjs](../../tools/lib/sign-in-check.mjs) |
| 9.1.3 | 1 | The keys come from one fixed address | yes | [JwtVerificationConfiguration.java](../../backend/src/main/java/aeris/config/JwtVerificationConfiguration.java), [JwtKeySourceTest.java](../../backend/src/test/java/aeris/config/JwtKeySourceTest.java) |
| 9.2.1 | 1 | Only while they are valid | yes | [IdentityApiTest.java](../../backend/src/test/java/aeris/identity/IdentityApiTest.java) |
| 9.2.2 | 2 | Only the right kind of token | yes | [sign-in-check.mjs](../../tools/lib/sign-in-check.mjs): the token for signing in does not open the backend. [sign-in-service.ts](../../website/src/server/sign-in-service.ts): a sign-out needs its own kind |
| 9.2.3 | 2 | Only tokens made for this program | yes | [IdentityApiTest.java](../../backend/src/test/java/aeris/identity/IdentityApiTest.java), [sign-in-check.mjs](../../tools/lib/sign-in-check.mjs) |
| 9.2.4 | 2 | Every token names its program | yes | [realm.json](../../deploy/sign-in/realm.json), [sign-in-check.mjs](../../tools/lib/sign-in-check.mjs) |

## V10 OAuth and OpenID Connect

| Number | Level | What it asks | Answer | Where to see it |
| --- | --- | --- | --- | --- |
| 10.1.1 | 2 | Tokens go only where they are needed | yes | [sessions.test.mjs](../../website/tests/sessions.test.mjs): never to the browser |
| 10.1.2 | 2 | Answers fit to the question of this browser | yes | [sign-in-service.ts](../../website/src/server/sign-in-service.ts), [sessions.test.mjs](../../website/tests/sessions.test.mjs) |
| 10.2.1 | 2 | Nobody can push a foreign code into a browser | yes | [sessions.test.mjs](../../website/tests/sessions.test.mjs), [sign-in-check.mjs](../../tools/lib/sign-in-check.mjs) |
| 10.2.2 | 2 | Two sign-in services cannot be mixed up | yes | [sign-in-service.ts](../../website/src/server/sign-in-service.ts): there is one, and its name is checked |
| 10.3.1 | 2 | The backend takes only tokens made for it | yes | [IdentityApiTest.java](../../backend/src/test/java/aeris/identity/IdentityApiTest.java), [sign-in-check.mjs](../../tools/lib/sign-in-check.mjs) |
| 10.3.2 | 2 | The backend follows what the token allows | yes | [WhoIsAskingFilter.java](../../backend/src/main/java/aeris/identity/internal/WhoIsAskingFilter.java): the token says who, the database says what |
| 10.3.3 | 2 | People are known by a number that is never given again | yes | [WhoIsAskingFilter.java](../../backend/src/main/java/aeris/identity/internal/WhoIsAskingFilter.java), [IdentityApiTest.java](../../backend/src/test/java/aeris/identity/IdentityApiTest.java) |
| 10.3.4 | 2 | Stronger sign-in for some functions | not applicable | No function asks for it |
| 10.4.1 | 1 | Only one address to come back to | yes | [sign-in-check.mjs](../../tools/lib/sign-in-check.mjs) |
| 10.4.2 | 1 | A code works once | yes | [sign-in-check.mjs](../../tools/lib/sign-in-check.mjs) |
| 10.4.3 | 1 | A code ends soon | yes | [realm.json](../../deploy/sign-in/realm.json): after a minute |
| 10.4.4 | 1 | Only the one way that we use is open | yes | [sign-in-check.mjs](../../tools/lib/sign-in-check.mjs) |
| 10.4.5 | 1 | Tokens for renewing work once | yes | [sign-in-check.mjs](../../tools/lib/sign-in-check.mjs) |
| 10.4.6 | 2 | PKCE is demanded | yes | [sign-in-check.mjs](../../tools/lib/sign-in-check.mjs) |
| 10.4.7 | 2 | Strangers cannot register programs | yes | [sign-in-check.mjs](../../tools/lib/sign-in-check.mjs) |
| 10.4.8 | 2 | Renewing ends one day | yes | [realm.json](../../deploy/sign-in/realm.json): after twelve and a half hours |
| 10.4.9 | 2 | People can end renewing | yes | [AccountScreen.tsx](../../website/src/screens/AccountScreen.tsx), [sessions.test.mjs](../../website/tests/sessions.test.mjs) |
| 10.4.10 | 2 | Every program proves who it is | yes | [sign-in-check.mjs](../../tools/lib/sign-in-check.mjs). Battery testers with an account: [start-check.mjs](../../tools/lib/start-check.mjs) |
| 10.4.11 | 2 | The website asks only for what it needs | yes | [realm.json](../../deploy/sign-in/realm.json) |
| 10.5.1 | 2 | An old answer cannot be used again | yes | [sessions.test.mjs](../../website/tests/sessions.test.mjs) |
| 10.5.2 | 2 | A person is known by a number that never changes | yes | [sign-in-service.ts](../../website/src/server/sign-in-service.ts) |
| 10.5.3 | 2 | A false sign-in service is noticed | yes | [sign-in-service.ts](../../website/src/server/sign-in-service.ts), [sessions.test.mjs](../../website/tests/sessions.test.mjs) |
| 10.5.4 | 2 | Only answers made for this website | yes | [sessions.test.mjs](../../website/tests/sessions.test.mjs) |
| 10.5.5 | 2 | False sign-out messages are refused | yes | [sessions.test.mjs](../../website/tests/sessions.test.mjs) |
| 10.6.1 | 2 | Only the safe form of an answer | yes | [sign-in-check.mjs](../../tools/lib/sign-in-check.mjs) |
| 10.6.2 | 2 | Nobody can sign others out | yes | [start-check.mjs](../../tools/lib/start-check.mjs): the sign-in service asks first |
| 10.7.1 | 2 | People agree before a program gets their data | not applicable | There is one program, and it is our own |
| 10.7.2 | 2 | They read what they agree to | not applicable | As above |
| 10.7.3 | 2 | They can take it back | not applicable | As above |

## V11 Encryption

| Number | Level | What it asks | Answer | Where to see it |
| --- | --- | --- | --- | --- |
| 11.1.1 | 2 | How keys are handled is written down | yes | [keys-and-data.md](keys-and-data.md) |
| 11.1.2 | 2 | A list of all keys and methods | yes | [keys-and-data.md](keys-and-data.md) |
| 11.2.1 | 2 | Only known libraries | yes | [sealed.ts](../../website/src/server/sealed.ts), [sealed-file.mjs](../../tools/lib/sealed-file.mjs): OpenSSL inside Node.js, and the Java library |
| 11.2.2 | 2 | Methods and keys can be exchanged | yes | [keys-and-data.md](keys-and-data.md), [sealed-file.mjs](../../tools/lib/sealed-file.mjs) |
| 11.2.3 | 2 | At least 128 bits of security everywhere | yes | [realm.json](../../deploy/sign-in/realm.json), [administration.json](../../deploy/sign-in/administration.json), [sign-in-check.mjs](../../tools/lib/sign-in-check.mjs): ES256, AES-256, SHA-256, P-256 |
| 11.3.1 | 1 | No weak methods | yes | [sealed.ts](../../website/src/server/sealed.ts), [sealed-file.mjs](../../tools/lib/sealed-file.mjs) |
| 11.3.2 | 1 | AES with GCM | yes | [sealed.ts](../../website/src/server/sealed.ts), [sealed-file.mjs](../../tools/lib/sealed-file.mjs) |
| 11.3.3 | 2 | A changed byte is noticed | yes | [sessions.test.mjs](../../website/tests/sessions.test.mjs), [backup.test.mjs](../../tools/test/backup.test.mjs) |
| 11.4.1 | 1 | No MD5 or SHA-1 | yes | [sealed.ts](../../website/src/server/sealed.ts), [rules.sql](../../backend/src/test/db/rules.sql). The number of the second step uses HMAC-SHA-1, as its standard says |
| 11.4.2 | 2 | Passwords are kept with a slow method | yes | [sign-in-check.mjs](../../tools/lib/sign-in-check.mjs): Argon2id |
| 11.4.3 | 2 | Fingerprints are long enough | yes | [rules.sql](../../backend/src/test/db/rules.sql): SHA-256 |
| 11.4.4 | 2 | Keys made from passwords | not applicable | All keys are random |
| 11.5.1 | 2 | Secrets are really random | yes | [sealed.ts](../../website/src/server/sealed.ts), [private.mjs](../../tools/lib/private.mjs) |
| 11.6.1 | 2 | Keys are made with good methods | yes | [certificates.mjs](../../tools/lib/certificates.mjs), [realm.json](../../deploy/sign-in/realm.json) |

## V12 Safe connections

| Number | Level | What it asks | Answer | Where to see it |
| --- | --- | --- | --- | --- |
| 12.1.1 | 1 | Only new versions of TLS | yes | [database/start.sh](../../deploy/database/start.sh): TLS 1.3 |
| 12.1.2 | 2 | Only good cipher suites | yes | [database/start.sh](../../deploy/database/start.sh): TLS 1.3 has no others |
| 12.1.3 | 2 | Certificates of clients | not applicable | Programs use passwords |
| 12.2.1 | 1 | https for everything that people reach | **no** | On this computer nothing leaves the machine. Not on a server yet |
| 12.2.2 | 1 | Certificates that every browser knows | **no** | Only when it runs on a server |
| 12.3.1 | 2 | Every connection is encrypted | **no** | Database and sign-in service: yes. Website to backend: not yet, inside the network of Docker |
| 12.3.2 | 2 | Certificates are checked | yes | [compose.yaml](../../deploy/compose.yaml): verify-full, [PrivateTrust.java](../../backend/src/main/java/aeris/shared/PrivateTrust.java) |
| 12.3.3 | 2 | Also between our own programs | **no** | As 12.3.1 |
| 12.3.4 | 2 | Our programs trust only our own certificates | **no** | Database and backend: yes. The website also trusts the public ones, because alerts go to the internet |

## V13 Settings

| Number | Level | What it asks | Answer | Where to see it |
| --- | --- | --- | --- | --- |
| 13.1.1 | 2 | Who talks to whom is written down | yes | [keys-and-data.md](keys-and-data.md) |
| 13.2.1 | 2 | Programs prove who they are with something that changes | **no** | Each one has its own random password. They change when somebody types aeris new-passwords, and not by themselves |
| 13.2.2 | 2 | Every program may do only what it needs | yes | [roles.sql](../../backend/db/roles.sql), [rules.sql](../../backend/src/test/db/rules.sql) |
| 13.2.3 | 2 | No passwords from the factory | yes | [private.mjs](../../tools/lib/private.mjs), [start.test.mjs](../../tools/test/start.test.mjs) |
| 13.2.4 | 2 | A list of addresses that AERIS may call | yes | [settings.ts](../../website/src/server/settings.ts), [compose.yaml](../../deploy/compose.yaml), [keys-and-data.md](keys-and-data.md) |
| 13.2.5 | 2 | The servers follow that list | yes | [settings.ts](../../website/src/server/settings.ts), [JwtKeySourceTest.java](../../backend/src/test/java/aeris/config/JwtKeySourceTest.java) |
| 13.3.1 | 2 | A safe for passwords | **no** | Files in a closed folder, handed over by Docker. A real safe comes with a server |
| 13.3.2 | 2 | Everybody sees only the own passwords | yes | [compose.yaml](../../deploy/compose.yaml), [start.test.mjs](../../tools/test/start.test.mjs) |
| 13.4.1 | 1 | No Git folder in the programs | yes | [website/Dockerfile](../../deploy/website/Dockerfile), [backend/Dockerfile](../../deploy/backend/Dockerfile) |
| 13.4.2 | 2 | Nothing for developers is switched on | yes | [website/Dockerfile](../../deploy/website/Dockerfile), [preview.ts](../../website/src/app/%28aeris%29/ui/preview.ts) |
| 13.4.3 | 2 | No lists of files | yes | [proxy.ts](../../website/src/proxy.ts), [start-check.mjs](../../tools/lib/start-check.mjs) |
| 13.4.4 | 2 | No TRACE | yes | [start-check.mjs](../../tools/lib/start-check.mjs), [WebProtectionTest.java](../../backend/src/test/java/aeris/shared/WebProtectionTest.java) |
| 13.4.5 | 2 | Numbers and descriptions are not public | yes | [compose.yaml](../../deploy/compose.yaml), [start-check.mjs](../../tools/lib/start-check.mjs), [IdentityApiTest.java](../../backend/src/test/java/aeris/identity/IdentityApiTest.java) |

## V14 Protecting data

| Number | Level | What it asks | Answer | Where to see it |
| --- | --- | --- | --- | --- |
| 14.1.1 | 2 | Kinds of data are named | yes | [keys-and-data.md](keys-and-data.md), section Kinds of data |
| 14.1.2 | 2 | Every kind has its rules | yes | [keys-and-data.md](keys-and-data.md), [docs/how-it-works.md](../how-it-works.md) |
| 14.2.1 | 1 | No secrets in an address | **no** | An invitation is a link with a secret in it. It works once, ends after a week, and never stands in a log. The code of a label stands in its address too, and opens only what the maker says |
| 14.2.2 | 2 | Nothing private is kept on the way | yes | [WebProtectionTest.java](../../backend/src/test/java/aeris/shared/WebProtectionTest.java), [answers.ts](../../website/src/server/answers.ts): no-store |
| 14.2.3 | 2 | Nothing goes to strangers | yes | [headers.ts](../../website/src/server/headers.ts): a page can talk only to AERIS |
| 14.2.4 | 2 | The rules for each kind are kept | yes | [rules.sql](../../backend/src/test/db/rules.sql), [server.test.mjs](../../website/tests/server.test.mjs), [start-check.mjs](../../tools/lib/start-check.mjs) |
| 14.3.1 | 1 | After signing out, nothing private stays in the browser | **no** | After signing out: nothing stays ([signout/route.ts](../../website/src/app/auth/signout/route.ts)). When a session ends by itself, the page stays behind a closed window, and what could not go out yet waits in the browser, so that nobody loses it |
| 14.3.2 | 2 | Browsers do not keep private pages | yes | [answers.ts](../../website/src/server/answers.ts), [WebProtectionTest.java](../../backend/src/test/java/aeris/shared/WebProtectionTest.java) |
| 14.3.3 | 2 | Nothing private in the storage of the browser | **no** | A phone keeps what could not go out yet, and for six days what somebody has typed ([keep.ts](../../website/src/ui/keep.ts)). Otherwise a lost signal costs the work of an hour. Never a token, and signing out empties it |

## V15 Code and structure

| Number | Level | What it asks | Answer | Where to see it |
| --- | --- | --- | --- | --- |
| 15.1.1 | 1 | How fast weak libraries are replaced is written down | yes | [keys-and-data.md](keys-and-data.md), section Weak spots in libraries |
| 15.1.2 | 2 | A list of all libraries | yes | [checks.mjs](../../tools/lib/checks.mjs) writes it with every check |
| 15.1.3 | 2 | What costs much time is written down | yes | [keys-and-data.md](keys-and-data.md), section Things that cost much time |
| 15.2.1 | 1 | No library is older than that | yes | [checks.mjs](../../tools/lib/checks.mjs) refuses versions with a serious weakness |
| 15.2.2 | 2 | Such work cannot stop AERIS | yes | [roles.sql](../../backend/db/roles.sql), [limits.ts](../../website/src/server/limits.ts), [NightShiftTest.java](../../backend/src/test/java/aeris/operations/NightShiftTest.java) |
| 15.2.3 | 2 | Nothing in the program that nobody needs | yes | [sign-in/Dockerfile](../../deploy/sign-in/Dockerfile): 21 functions of Keycloak are left out. [preview.ts](../../website/src/app/%28aeris%29/ui/preview.ts) |
| 15.3.1 | 1 | Answers hold only what is needed | yes | [Contract.java](../../backend/src/test/java/aeris/testing/Contract.java): one field too many fails a test |
| 15.3.2 | 2 | Our servers do not follow redirects | yes | [sign-in-service.ts](../../website/src/server/sign-in-service.ts), [JwtVerificationConfiguration.java](../../backend/src/main/java/aeris/config/JwtVerificationConfiguration.java), [AlertPost.java](../../backend/src/main/java/aeris/operations/internal/AlertPost.java) |
| 15.3.3 | 2 | Nobody can change a field that is not meant to be changed | yes | [application.properties](../../backend/src/main/resources/application.properties): unknown fields are refused, [IdentityApiTest.java](../../backend/src/test/java/aeris/identity/IdentityApiTest.java) |
| 15.3.4 | 2 | The address of a visitor cannot be faked | yes | [limits.ts](../../website/src/server/limits.ts), [server.test.mjs](../../website/tests/server.test.mjs) |
| 15.3.5 | 2 | Kinds of values are never guessed | yes | [eslint.config.mjs](../../website/eslint.config.mjs), [tsconfig.json](../../website/tsconfig.json) |
| 15.3.6 | 2 | No tricks with JavaScript objects | yes | [sign-in-service.ts](../../website/src/server/sign-in-service.ts), [limits.ts](../../website/src/server/limits.ts): lists with words from outside are a Map |
| 15.3.7 | 2 | The same word twice in an address is refused | yes | [RequestShapeFilter.java](../../backend/src/main/java/aeris/shared/web/RequestShapeFilter.java), [WebProtectionTest.java](../../backend/src/test/java/aeris/shared/WebProtectionTest.java) |

## V16 Logs and errors

| Number | Level | What it asks | Answer | Where to see it |
| --- | --- | --- | --- | --- |
| 16.1.1 | 2 | What is written where is written down | yes | [keys-and-data.md](keys-and-data.md), section Logs |
| 16.2.1 | 2 | Every line says when, where, who and what | yes | [RequestLogFilter.java](../../backend/src/main/java/aeris/shared/web/RequestLogFilter.java), [WebProtectionTest.java](../../backend/src/test/java/aeris/shared/WebProtectionTest.java) |
| 16.2.2 | 2 | Clocks agree, and every time has its zone | yes | [log.ts](../../website/src/server/log.ts), [compose.yaml](../../deploy/compose.yaml): all programs use the clock of one computer |
| 16.2.3 | 2 | Logs go only to the places in the list | yes | [compose.yaml](../../deploy/compose.yaml), [keys-and-data.md](keys-and-data.md) |
| 16.2.4 | 2 | A program can read them | yes | [log.ts](../../website/src/server/log.ts), [compose.yaml](../../deploy/compose.yaml): JSON, except for the database |
| 16.2.5 | 2 | No secrets in them | yes | [start-check.mjs](../../tools/lib/start-check.mjs), [server.test.mjs](../../website/tests/server.test.mjs) |
| 16.3.1 | 2 | Every sign-in is written down, also the ones that fail | yes | [realm.json](../../deploy/sign-in/realm.json): eventsEnabled, 30 days |
| 16.3.2 | 2 | Refused requests are written down | yes | [RequestLogFilter.java](../../backend/src/main/java/aeris/shared/web/RequestLogFilter.java), [proxy.ts](../../website/src/proxy.ts) |
| 16.3.3 | 2 | Tries to get around a rule are written down | yes | [proxy.ts](../../website/src/proxy.ts), [RequestLogFilter.java](../../backend/src/main/java/aeris/shared/web/RequestLogFilter.java) |
| 16.3.4 | 2 | Unexpected errors are written down | yes | [ProblemResolver.java](../../backend/src/main/java/aeris/shared/web/ProblemResolver.java), [answers.ts](../../website/src/server/answers.ts) |
| 16.4.1 | 2 | Nobody can write false lines into them | yes | [log.ts](../../website/src/server/log.ts), [compose.yaml](../../deploy/compose.yaml): JSON encodes every sign |
| 16.4.2 | 2 | Nobody can read or change them later | **no** | Whoever may use Docker on this computer can |
| 16.4.3 | 2 | They are also kept on another computer | **no** | Only when it runs on a server |
| 16.5.1 | 2 | Errors tell people nothing about the inside | yes | [IdentityApiTest.java](../../backend/src/test/java/aeris/identity/IdentityApiTest.java), [server.test.mjs](../../website/tests/server.test.mjs) |
| 16.5.2 | 2 | AERIS stays safe when another service is gone | yes | [sessions.test.mjs](../../website/tests/sessions.test.mjs), [WatchTest.java](../../backend/src/test/java/aeris/operations/WatchTest.java) |
| 16.5.3 | 2 | When something breaks, the door stays closed | yes | [BackendHttpSecurityConfiguration.java](../../backend/src/main/java/aeris/config/BackendHttpSecurityConfiguration.java), [IdentityApiTest.java](../../backend/src/test/java/aeris/identity/IdentityApiTest.java) |

## V17 Video

| Number | Level | What it asks | Answer | Where to see it |
| --- | --- | --- | --- | --- |
| 17.1.1 | 2 | TURN | not applicable | No video in this system |
| 17.2.1 | 2 | Keys for video | not applicable | As above |
| 17.2.2 | 2 | Encryption of video | not applicable | As above |
| 17.2.3 | 2 | Foreign pictures | not applicable | As above |
| 17.2.4 | 2 | Broken pictures | not applicable | As above |
| 17.3.1 | 2 | A flood of requests for video | not applicable | As above |
| 17.3.2 | 2 | Broken requests for video | not applicable | As above |
