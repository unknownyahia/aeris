# Mistakes, and what stops them from coming back

Mistakes happen. Making the same one twice is what we do not accept. So every mistake that could happen again stands here, whoever made it, with its cause and with the test, the check or the rule that stops it. Nobody is blamed: the question is always what let it happen, and never who.

The newest stands first. A mistake never leaves this page. `aeris check` fails when one has no guard, or when somebody removes the test that guards against it. How this works: [README.md](README.md).

## 80. The front page said that the checks had failed, and none had
2026-12-24. Found by a check. Behind it: believed and not looked. Areas: tools.

**What happened.** The checks had begun to run on a Mac, too, for every change. The third time, GitHub had no Mac free. After a quarter of an hour it gave up, and the sign on the front page turned red, although every check that ran had passed.

**Why.** We believed that GitHub always has a computer. It has plenty with Linux and Windows, and few Macs.

**What we changed.** The Mac has a workflow of its own. It runs once a week, and the sign on the front page does not wait for it.

**What stops it.** [`the sign on the front page turns red only when AERIS fails, and not when GitHub has no computer free`](../../tools/test/checks.test.mjs)

**What we learned.** A warning that comes without a reason teaches people to look away. Before you add something to a warning, ask what else can set it off.

## 79. The last step of version 1.0.0 stumbled over the folder of an earlier try
2026-12-24. Found after the release. Behind it: only the good case. Areas: tools.

**What happened.** Every check had passed and the tag was there. Then `./aeris release` wanted to lay out the files of the version, and stopped: "is not a working tree".

**Why.** The files of a version lie in a folder that Git keeps a record of. In between, the records of this folder had been replaced by those of a fresh copy. The folder was still there, Git did not know it any more, and refused to take it away. We had only thought of folders that Git knows.

**What we changed.** AERIS clears this folder by itself. It has made it, and nobody else keeps anything there.

**What stops it.** [`An old version comes back when Git has forgotten its folder`](../../tools/test/versions.test.mjs)

**What we learned.** Whoever has made something should also be able to clear it away alone.

## 78. Eighty tests that had passed hid the one that had failed
2026-12-24. Found by a check. Behind it: only the good case. Areas: tools.

**What happened.** A check failed on GitHub, and AERIS showed what it always shows then: the useful part of the log. There stood 80 tests that had passed, and not the one that had failed.

**Why.** Node 22 writes the results of its tests in one form and Node 24 in another. AERIS looks for the failed ones in the first form. This computer has Node 22, and GitHub has Node 24.

**What we changed.** AERIS asks Node for the one form, whatever its version.

**What stops it.** [`a check that failed shows the test that failed, whatever the version of Node`](../../tools/test/checks.test.mjs)

**What we learned.** What a program says when nobody has asked for a form can change with every version.

## 77. A check failed now and then, because two clocks were not of one opinion
2026-12-24. Found by a check. Behind it: only the good case. Areas: backend.

**What happened.** On GitHub, a test of the live line failed that had always passed here. The line says "nothing new" and ends. This time it said so twice. We rebuilt the few lines alone: they did it in every third try.

**Why.** The program waited by one clock, in whole milliseconds, and asked another clock whether the time was over. When a tiny part of a millisecond was left, it went round once more. Nobody was harmed. But then we looked for the same thing elsewhere: a simulated flight is woken when its leg is over, and asks the clock on the wall, too. A computer puts that clock right now and then. When it goes back by a moment, the leg is "not over yet", nobody wakes the flight again, and it never lands.

**What we changed.** The line waits and asks by the same clock. And for a flight, the moment for which it was woken counts, whatever the clock on the wall says.

**What stops it.** [`everyLineSaysItsLastWordOnce`](../../backend/src/test/java/aeris/views/LiveApiTest.java) and [`aFlightGoesOnWhenTheComputerHasPutItsClockBack`](../../backend/src/test/java/aeris/flight/FlightApiTest.java)

**What we learned.** A test that fails now and then is right more often than we like. Ask what it has seen before you run it again.

## 76. The first command of the README was refused on Linux and Mac
2026-12-24. Found after the release. Behind it: the test took another way. Areas: tools, deploy.

**What happened.** Half an hour after AERIS had become public, its checks ran on a Mac for the first time. `./aeris: Permission denied`. Whoever cloned AERIS on Linux or a Mac and typed the first line of the README got the same answer.

**Why.** Linux and Mac run a file only when Git says that it is a program. This file was born on Windows, which has no such mark. And every check on GitHub had started AERIS with `node tools/aeris.mjs`, which nobody types.

**What we changed.** The mark is there, also for `backend/mvnw`. GitHub starts AERIS with `./aeris`, like people do.

**What stops it.** [`whoever has just cloned AERIS can type ./aeris start, and GitHub starts it in the same way`](../../tools/test/checks.test.mjs)

**What we learned.** Try the first line of the README on a computer that has never seen the project, letter by letter.

## 75. The first run on GitHub stopped, because Maven Central had closed its door
2026-12-24. Found by a check. Behind it: only the good case. Areas: tools, deploy.

**What happened.** AERIS became public, and its checks ran on GitHub for the first time. Three of the four parts passed. The one with the browser could not build the backend: too many requests, said Maven Central (429).

**Why.** Maven Central closes its door for half an hour when an address asks for too much, and the computers of GitHub share their addresses with many projects. Each of our parts fetched all jars again, in every run. We had tried these parts on a computer that had the jars already.

**What we changed.** The jars stay from run to run, and the builds in Docker get them as well. With them, the backend is built without any network. We tried that.

**What stops it.** [`on GitHub, each build in Docker finds the jars of the last run in the place where it looks for them`](../../tools/test/checks.test.mjs)

**What we learned.** Whatever fetches the same thing again and again leans on the patience of somebody else. Try a build once on a computer that has nothing yet.

## 74. A drone was "ready to work" with a battery that had to leave it
2026-12-24. Found by using it. Behind it: only the good case. Areas: backend, website, plan.

**What happened.** While we filmed AERIS, somebody decided to reuse a weak battery elsewhere. The work queue was content, because the decision was there. But the battery was still in its drone, with 56%, and the page of that drone said "Ready to work: nothing is open". Nobody was told to take it out.

**Why.** For us, a decision was the end of the story. We had thought of the battery on the shelf, which nobody may put into a drone any more ([decision 51](../decisions/0051-a-decision-keeps-a-battery-on-the-ground.md)), and not of the one that flies on that day.

**What we changed.** As long as such a battery is in its drone, it is a to-do for whoever swaps batteries ([decision 75](../decisions/0075-what-has-to-leave-a-drone.md)). It goes by itself when the battery is out.

**What stops it.** [`whatHasToLeaveADroneIsWorkUntilItIsOut`](../../backend/src/test/java/aeris/decisions/WorkApiTest.java), and for each kind of decision [`whatSomebodyDecidedToMoveHasToComeOutOfItsDrone`](../../backend/src/test/java/aeris/decisions/NeedsTest.java)

**What we learned.** A decision changes nothing by itself. Ask of each one: who has to do something now, and where does this person read it?

## 73. The page offered a key that it did not hear yet
2026-12-24. Found by a check. Behind it: only the good case. Areas: website.

**What happened.** The browser check of version 1.0.1 failed in one place. Somebody pressed "/" to search, and nothing opened. The same test had passed many times before.

**Why.** A page can be read before its programs run, and until then nobody listens to the keyboard. The sign next to "Search" showed the key all the same. On a busy computer this moment was long enough to press the key into it. A person would press again, and wonder.

**What we changed.** The sign appears when the page listens. So whoever sees it can press it.

**What stops it.** [`the page shows the key for the search only when it listens to it`](../../website/browser/search.spec.ts)

**What we learned.** What a page offers has to work at the moment when it offers it.

## 72. One part of the checks leaned on another
2026-12-24. Found by using it. Behind it: the test took another way. Areas: tools, backend.

**What happened.** `./aeris check backend` runs one part of the checks alone, and AGENTS.md recommends it. In a new database, hundreds of its tests failed: the user for the nightly jobs did not exist.

**Why.** The users of the database are made before everything else. In the complete check, the part of the website comes first and made them, and the part of the backend found them there. Alone it did not. Nobody had noticed, because on the computer where AERIS was written another database had them from before.

**What we changed.** The throwaway database makes its users when it starts, as a real AERIS does, and no part of the checks brings them along.

**What stops it.** [`the database of the tests has its users before any part of the checks needs them`](../../tools/test/checks.test.mjs)

**What we learned.** What can be started alone has to be tried alone, and in an empty house.

## 71. The tests in the browser took each other's answers away
2026-12-24. Found by a check. Behind it: the test took another way. Areas: website.

**What happened.** The complete browser check ran the way it will run at GitHub, and five pages failed. AERIS answers one person 300 questions in a minute. A new test tries hundreds of strange addresses, as the same two people as many other tests, so some of those got no answer any more. And the page that they saw said that something was broken at our side, with a number for support. A page that says "Too much at once" was there already, but not every question led to it.

**Why.** The new test had passed alone, and nobody had run all of them together since. How many pages the others open in a minute depends on the computer. On a fast one they would have stumbled without the new test, too.

**What we changed.** Tests that ask more than AERIS answers come last, when nobody else is there. The others open no more pages in a minute than AERIS answers, on any computer. And whoever has asked too much reads exactly that, whichever question was the last one.

**What stops it.** [`whoever asks too much reads that it was a lot, and not that something is broken`](../../website/browser/too-much.spec.ts), and the complete browser check, which now runs at GitHub with every change

**What we learned.** A test that has passed alone has not passed yet.

## 70. Two threads wrote the head of one answer
2026-12-24. Found by a check. Behind it: believed and not looked. Areas: backend, website.

**What happened.** The complete check ran once more, the way it will run at GitHub: for another user, in a fresh copy. One test failed. A line on which AERIS tells what happens to a drone had opened and then said nothing for 32 seconds. So we opened 3,000 such lines. All of them spoke, but two had lost two or three of the eleven headers, among them some that tell the browser what it may do.

**Why.** Two threads work on such an answer. The one of the request leaves through all the filters, and one of these filters writes its headers on the way out. The other thread said the first word, and with the first word the head of the answer goes out. Sometimes both did it at the same moment. We believed that the framework keeps the two apart. And nobody would have noticed: the page waited for a line that was open and silent.

**What we changed.** The thread of the request says the first word, so the head is out before the other thread begins. Of the next 15,000 lines, none lost anything. And when nothing happens, a line says so every 15 seconds. A page that hears nothing for 25 seconds says that it has no connection, and asks again.

**What stops it.** [`theFirstWordIsSaidBeforeTheRequestIsThrough`](../../backend/src/test/java/aeris/views/application/LiveDroneTest.java), and [`the line begins again by itself, rests while nobody looks, and says when it is broken`](../../website/tests/twin.test.mjs)

**What we learned.** A test that fails only sometimes has seen something. Look at it before you run it again.

## 69. A test passed only on the computer where it was written
2026-12-24. Found by a check. Behind it: the test took another way. Areas: website, tools.

**What happened.** Before AERIS went to GitHub, a fresh copy of it ran all checks for the first time in a while. One test of the website failed at once: it could not open the database, because it had lost the password.

**Why.** `aeris check` starts a database of its own, with a password. To save a few seconds, the computer on which AERIS was written used a server that was running already and let everybody in. A setting allowed that. So for a day, no check had seen what everybody else would have seen. And when it failed, the report showed the last lines of the log, and not the test.

**What we changed.** The setting is gone. There is one way to the database for the tests, on every computer. A check that fails shows the test that failed.

**What stops it.** [`on every computer, the tests get a database of their own that asks for a password`](../../tools/test/checks.test.mjs). And from now on every change also runs on a computer at GitHub that has never seen AERIS.

**What we learned.** A shortcut for one computer takes this computer out of the test.

## 68. The marks of the scale were smeared
2026-12-24. Found by using it. Behind it: believed and not looked. Areas: website.

**What happened.** Under the bar of a battery stands a scale with a fine mark for each ampere-hour. For some batteries the marks were sharp, and for others twenty pixels wide and pale. It showed in the film of AERIS, where two batteries follow each other.

**Why.** The scale was drawn 41 units wide and then stretched to the width of the page. A browser smooths the edges of a line before it stretches it, whenever the line does not begin exactly on a pixel. Where it began depended on how many lines of text stood above.

**What we changed.** The marks are drawn where they belong, in per cent of the width, and nothing is stretched any more.

**What stops it.** [`no drawing is stretched, because a browser smears its thin lines`](../../website/tests/ui.test.mjs)

**What we learned.** "It looks right" is only true for the page that somebody has looked at.

## 67. The line on the plan ran ahead of the drone
2026-12-24. Found by using it. Behind it: unclear words. Areas: website.

**What happened.** The small plan of a flight shows the way of the drone as a line. When somebody steered towards the edge of the field, the line was at the edge already, seconds before the drone. It showed in the film of AERIS, picture by picture.

**Why.** A leg says until when it goes on by itself. For a leg that is over, this is the moment when it ended. For the last one, it lies in the future. The plan read the same word for both. The drone in space draws its last leg anew for each picture and was right, and nobody had held the two against each other.

**What we changed.** The plan draws the legs that are over, and the last one up to where the drone is now.

**What stops it.** While somebody steers, a browser compares the end of the line with the drone: [`the way goes to the drone, and not to where it will be`](../../website/browser/flight.spec.ts).

**What we learned.** Two pictures of the same thing have to be held against each other while it moves.

## 66. On a laptop, "Stop" lay below the window
2026-12-24. Found by using it. Behind it: only the good case. Areas: website. The same as 40.

**What happened.** On the page of a flight, "Take off", "Stop" and "Land" lay about 800 pixels below the top. The window of many laptops ends at 657, below the bars of the browser. Whoever steered a drone had to scroll before stopping it. On a small phone, half of "Stop" lay behind the bar with the places. It showed when we made a film of AERIS in a window of an ordinary size.

**Why.** The page was drawn in high windows, and its smallest height was a number that looked good there. Mistake 40 had taught us to look through the window of a person, and the check for it knew only what sticks to the bottom. That a page has to fit as a whole was a new question, because every other page may be longer than its window.

**What we changed.** The instruments stand beside each other, the choice before the take-off is a low bar, and on a phone the orders lie between the two sticks, where the bar was. The camera keeps the drone in the part that the words leave free.

**What stops it.** [`whoever flies never scrolls for a button, on a small laptop, a tablet and a phone`](../../website/browser/flight.spec.ts) tries three windows, on the pad and in the air. And the browser now looks at every page through windows as low as people have them ([`looks`](../../website/playwright.config.ts)).

**What we learned.** Where somebody has to act at once, draw for the smallest window first.

## 65. A strange word in an address was "our mistake"
2026-12-24. Found by a check. Behind it: only the good case. Areas: website.

**What happened.** An address with something wrong behind its question mark, for example a link that a mail program had cut in the middle, showed "Something went wrong at our side". The log called for help each time.

**Why.** The backend refused the word, as it should. The website knew what to do when something does not exist or when nobody is signed in, and took every other refusal for a failure.

**What we changed.** Such an address leads nowhere, like every other wrong one, and the page says so. Whoever opens more pages in a minute than anybody can read is asked to wait.

**What stops it.** [`no address makes a page stumble, whatever somebody types into it`](../../website/browser/too-much.spec.ts) tries every page.

**What we learned.** When two programs talk, every refusal of the one needs its place in the other.

## 64. A page that somebody closed called for help
2026-12-24. Found by a check. Behind it: only the good case. Areas: backend. The same as 18.

**What happened.** Whoever closed the page of a drone while its live line was open left "Unexpected problem" in the log of the backend. An alert could have gone out for it.

**Why.** Mistake 18 had taught AERIS that a caller can be gone. But a line that stays open ends with another message than an ordinary answer, and the lesson knew only the first one.

**What we changed.** Both mean that the caller is gone.

**What stops it.** After the browser has tried out everything, [`no program may have called for help`](../../tools/lib/browser-check.mjs): one error in any log fails the check, whatever its message is.

**What we learned.** This one came back because its guard knew one message and not the kind. After a repair, ask which other ways lead to the same place.

## 63. Inputs that nobody types made AERIS stumble
2026-12-24. Found by a check. Behind it: only the good case. Areas: backend.

**What happened.** A text with the sign U+0000 in it, one half of a sign that needs two, the year 999,999,999, or a broken letter behind the question mark: AERIS answered "Something went wrong" instead of naming the place that is wrong. Nothing was saved and nobody saw anything, but each of these would have called somebody for an alert.

**Why.** Every address had tests for the wrong inputs that we could think of. These came out when a program tried 8,300 strange ones, at every address and in every place.

**What we changed.** One place looks at each text and each time that comes in, and refuses what no database can keep. An address that nobody can read is refused in the same words as every other mistake.

**What stops it.** [`everyAddress`](../../backend/src/test/java/aeris/shared/StrangeInputTest.java) takes the addresses and their shapes from the API file, so a new one is tried without telling anybody.

**What we learned.** Nobody can think of all wrong inputs. A program does not have to think of them, it can try them.

## 62. AERIS promised to forget nothing, and forgot five things
2026-12-24. Found in a review. Behind it: believed and not looked. Areas: database, backend.

**What happened.** "Nothing is ever written over" was true for batteries and drones. A look at all tables together found five places where it was not: the name of an organisation, the name of a fleet, the fleets that a person sees, the certificate of a test device, and the places in a drone model.

**Why.** Each table was looked at alone, on the day it was made. Nobody had asked the question about all of them at once. And the program had the right to change every column of fifteen tables, although it changes a few, so nothing stood in its way.

**What we changed.** These five keep their past now, and one page shows it. The rights of the program name every single value that it may change.

**What stops it.** [`nothing that the program may change forgets what was there before`](../../backend/src/test/db/rules.sql) holds a list: each right, and who keeps the past. A new right fails until it has a line there.

**What we learned.** A promise about everything needs a test that looks at everything.

## 61. A check that somebody stopped left a second AERIS behind
2026-12-24. Found while building. Behind it: only the good case. Areas: tools.

**What happened.** `aeris start --check` makes a second AERIS and removes it at the end. Whoever pressed Ctrl and C in the middle kept it: five running programs, three gigabytes of memory, and a folder with passwords. Nothing said so.

**Why.** The clean-up stood in a `finally`, and a signal ends a program without it. We had only ever tried the way to the end.

**What we changed.** One place makes every second system, and that place takes it along when the program ends, however it ends. The throwaway database of the tests does the same.

**What stops it.** [`Whoever stops a check in the middle keeps no second AERIS`](../../tools/test/start.test.mjs)

**What we learned.** Whatever a program puts into the world needs somebody who takes it away again, also after an accident.

## 60. The second language came to everybody
2026-12-23. Found by measuring. Behind it: a change with a long shadow. Areas: website.

**What happened.** With the Arabic words in place, every page worked, and every browser loaded both languages. A page that needs a program became a sixth heavier, also for people who will never read the other language.

**Why.** The words of a screen were one file, and one file more next to it looks harmless in the code. Only the scales show it.

**What we changed.** A browser loads the words of its own language and nothing else.

**What stops it.** [`a browser loads the words of one language, and not of both`](../../website/tests/languages.test.mjs), and `aeris measure`, which has a limit for the weight of a page.

**What we learned.** Weigh a page after every change that reaches all of them, and not only before a release.

## 59. The pages for the password lost their letters
2026-12-23. Found by using it. Behind it: one thing in two places. Areas: deploy, website.

**What happened.** The sign-in service has pages of its own, which borrow the styles of the website. Since this morning they showed the old letters that a browser takes when it knows no better. All tests were green, and the pictures that we took showed only the website.

**Why.** To make the page behind a label lighter, the font had been cut into two files, and the list of fonts got a second name. The sign-in pages did not know that name, and a browser throws the whole list away when one name in it is missing.

**What we changed.** The sign-in pages know every font again. The battery on them is compared with the one of the website, and its plate speaks Arabic too.

**What stops it.** [`every font that the styles of the website name is there, because one that is missing spoils them all`](../../website/tests/sign-in-pages.test.mjs)

**What we learned.** Whoever borrows a file has to be tested together with it.

## 58. The table lost a module that was still there
2026-12-23. Found by a check. Behind it: one thing in two places. Areas: backend, plan.

**What happened.** The old passport pages were taken out, and with them the line of the module `passport` in the table of modules. But the page behind every label lives in the same module, so the module was still there, and all checks had to run again.

**Why.** Whoever removed the line thought of the pages and did not look whether the folder was empty.

**What we changed.** The line is back, with what the module is for now.

**What stops it.** [`everyModuleUsesOnlyWhatTheTableAllowsAndOnlyThroughTheDoor`](../../backend/src/test/java/aeris/ModuleWallsTest.java). It found this one, and takes three seconds when it runs alone.

**What we learned.** After removing something, run the one check that knows about it, before the long round.

## 57. On a slow computer, the drone needed a minute to turn
2026-12-23. Found by using it. Behind it: only the good case. Areas: website.

**What happened.** When the page of a drone opens, the drawing stands up into space within a second and a half. On a computer without a graphics card, it was still busy with that after a minute.

**Why.** A picture that came late counted as a pause, and after a pause time goes on where it stopped. So every picture moved the drone by a sixtieth of a second, also when there were only three pictures a second.

**What we changed.** A late picture shows a larger step. Only a real pause stops the time. And a computer that cannot follow gets fewer points to draw.

**What stops it.** [`a slow computer shows fewer pictures, and is ready at the same moment`](../../website/tests/twin.test.mjs)

**What we learned.** A limit for one case ("the page was away") has to know how it differs from the other case ("the computer is slow").

## 56. Every order to the drone was answered with its whole way
2026-12-23. Found in a review. Behind it: only the good case. Areas: backend, website.

**What happened.** Whoever steers sends ten orders a second. Each answer held the drone with everything that it had done so far. After ten minutes that would have been a megabyte, ten times a second.

**Why.** The answer to an order was the same as the answer to "what does the drone do?", because that was there already. In the tests a flight had five legs.

**What we changed.** An order is answered with the new leg alone, in the same words in which the others hear of it. And a page that opens late gets the newest 500 legs.

**What stops it.** [`aFlightFromTheStartToTheLineAtTheBattery`](../../backend/src/test/java/aeris/flight/FlightApiTest.java) says that an answer has no way in it

**What we learned.** Before an address is finished, multiply: how often is it asked, and how long can the answer get?

## 55. A file that we had removed was still read
2026-12-23. Found while building. Behind it: believed and not looked. Areas: backend, tools.

**What happened.** A file with sample data had left the folder. The backend found it all the same, and stopped, because it speaks of tables that do not exist any more.

**Why.** Maven copies every file into its own folder before it runs. It never takes one away there, and we had looked only at our folder.

**What we changed.** `aeris check` always begins with empty folders. By hand, whoever removes a file removes `backend/target/classes`, too.

**What stops it.** [`Old results and old copies of migrations from another branch would spoil the run`](../../tools/lib/checks.mjs): the check of the backend empties these folders first

**What we learned.** When something is there that should be gone, look for the copy.

## 54. After a large file, AERIS walked as if there were nothing
2026-12-23. Found by a check. Behind it: believed and not looked. Areas: database, backend.

**What happened.** The preview of a file with 10,000 tests needs one second. In two of three runs of all tests, it needed almost five minutes.

**Why.** The database chooses its way for a question by how many rows it believes to be there, and it counts them once a minute. A file with 10,000 tests had just been taken back. The database still believed that this table was empty, and read all of it again for each of the 10,000 rows. "Load a wrong file, take it back, load the right one" is what people do.

**What we changed.** After a large file, the database counts at once. The test that found this now switches off the counting that comes once a minute. So it always works with old numbers, and luck helps nobody.

**What stops it.** [`tenThousandTestsComeInWithOneFile`](../../backend/src/test/java/aeris/demo/LargeFleetTest.java)

**What we learned.** A test that fails sometimes is right. Look for what is different when it fails, and make that the rule.

## 53. AERIS became ten times slower, and nobody noticed
2026-12-23. Found by measuring. Behind it: the wrong thing was measured. Areas: backend, database, website, tools. The same as 19.

**What happened.** With 1,000 drones and twenty people at once, the list of batteries opened in 0.3 seconds when we measured it the first time. Six steps later it needed 3.4 seconds, one battery 5.9, and the first page 8.8.

**Why.** No single step did it. Each one added some questions to a page, and every question first listed all 1,600 batteries of the organisation to see whether this one is among them. That takes some milliseconds, and a page asked sixty times. The website made a new format for each day that it wrote, hundreds on one page. Our test allowed a second for each question, so nothing ever failed. And we measured the whole system only before a version, and not after each step.

**What we changed.** The rules of the database look at the one battery first. It keeps where every battery stands, instead of reading all tests for each list. A format is made once. The same pages now need between 0.2 and 0.4 seconds.

**What stops it.** [`everyPageOfALargeFleetIsFast`](../../backend/src/test/java/aeris/demo/LargeFleetTest.java) allows 0.3 seconds instead of one, and [`each way to write a day or a number is made once, and only in one file`](../../website/tests/ui.test.mjs)

**What we learned.** Slowness comes in small steps, and each step looks harmless. A limit has to stand close to what is normal today.

## 52. Our advice for a full disk would have removed other programs
2026-12-23. Found by using it. Behind it: a change with a long shadow. Areas: tools, plan.

**What happened.** The page about problems said what to do when the disk is full: a Docker command that clears whatever nobody uses. It also removes the containers of every other program that has just been stopped. Whoever builds something else on the same computer would have lost it.

**Why.** The page was true for the data of AERIS, and nobody asked what else lies in the same place. Our own workspace has nothing else in it. We noticed when its disk was full today and we wanted to follow our own advice.

**What we changed.** The page names a smaller command. It removes only what building left behind. For us, that was 30 of 44 GB.

**What stops it.** [`no page and no tool clears the containers or the data of other programs on this computer`](../../tools/test/checks.test.mjs)

**What we learned.** Whoever clears up asks first who else lives here.

## 51. The test for strangers knocked with empty hands
2026-12-23. Found while building. Behind it: the test took another way. Areas: backend.

**What happened.** One test tries every address that changes something, in the name of a person from another organisation. It sent no content along. So AERIS answered "something is missing" before it had looked at who was asking, and the test was content. For 21 of 32 addresses it proved nothing.

**Why.** The test accepted four different refusals, and it never looked whether something had happened.

**What we changed.** Every request now has a content that a person could really send, made from the API file. Afterwards, everything that the owner sees is compared with before. No hole was found.

**What stops it.** [`noAddressChangesAnythingOfAnotherOrganisation`](../../backend/src/test/java/aeris/identity/SeparationTest.java)

**What we learned.** A test that wants a refusal has to make sure that it is the right one.

## 50. The work queue asked the database once for every line
2026-12-23. Found by measuring. Behind it: only the good case. Areas: backend. The same as 19.

**What happened.** A page with 200 to-dos put 213 questions to the database. With the eight to-dos of the demo, nobody notices.

**Why.** For each line, AERIS looked up the last decision alone. The rule against that stood in our rules since the first day, and only a person could notice when somebody broke it. After mistake 19 we looked at how long a page takes, and on a fast computer 213 small questions are fast enough.

**What we changed.** One question for all lines. And a test now counts the questions of every list that the API file names, for two lines and for two hundred. It finds new lists by itself.

**What stops it.** [`aLongPageAsksNoMoreQuestionsThanAShortOne`](../../backend/src/test/java/aeris/demo/LargeFleetTest.java)

**What we learned.** A rule that no program checks is a wish.

## 49. An empty drone was "ready to work"
2026-12-23. Found by using it. Behind it: only the good case. Areas: website.

**What happened.** The page of a new drone without a battery said "Ready to work: nothing is open", "Next test: Now", and "0 of 0 parts assessed".

**Why.** Nothing was open, so the sentence was right for a computer. Every drone of the demo has a battery, so nobody had ever seen this page.

**What we changed.** It says "No battery is in it", and leaves out what makes no sense without one.

**What stops it.** [`a drone with two batteries leaves open which one is swapped`](../../website/tests/drones.test.mjs) also looks at one without any

**What we learned.** Look at every page once with nothing in it, once with one thing and once with two.

## 48. Every drone of the demo had moved to another fleet today
2026-12-23. Found by using it. Behind it: a change with a long shadow. Areas: database, tools.

**What happened.** Since that day, the history of a drone says when it moves to another fleet. In the demo, all twelve had moved on the day when it was loaded.

**Why.** The sample records put each drone in first and set its fleet afterwards. Until today, nobody wrote that down. The records for measuring did the same with a thousand drones.

**What we changed.** Both put the drones into their fleets from the beginning.

**What stops it.** [`aHistoryReadsLikeASmallStory`](../../backend/src/test/java/aeris/demo/DemoStoryTest.java)

**What we learned.** Whoever begins to write something down sees for the first time what the own programs do. Read the first page of the new book.

## 47. The second battery stood before the first
2026-12-23. Found while building. Behind it: believed and not looked. Areas: backend, database.

**What happened.** When a kind of drone got a second battery, its places stood in the wrong order, and taking the new place away again was refused: "A part has been in this place".

**Why.** The order came from the codes of the places. The old one is called `BATTERY_PRIMARY` and the new one `BATTERY_2`, and digits come before letters. A code was asked for something that it does not know.

**What we changed.** Each place has a number that says where it stands.

**What stops it.** [`aKindOfDroneKeepsTheCodesAndNamesOfItsPlaces`](../../backend/src/test/java/aeris/drones/DroneRegisterApiTest.java)

**What we learned.** An order that matters is written down, and not guessed from names.

## 46. Plus or minus 0.05 became plus or minus 0.1
2026-12-23. Found by using it. Behind it: only the good case. Areas: website.

**What happened.** Somebody typed 4.60 Ah, plus or minus 0.05. The page said "4.6 ± 0.1 Ah", twice as uncertain as the test was.

**Why.** Every page rounded to one digit after the point. That is right for the 41 Ah of the demo, and wrong for a battery of 5 Ah.

**What we changed.** A value has as many digits as its uncertainty, as laboratories write it.

**What stops it.** [`a measured value has as many digits as its uncertainty`](../../website/tests/ui.test.mjs)

**What we learned.** How a number is rounded is part of what it says.

## 45. Whoever had only the type plate had to invent an address
2026-12-23. Found by using it. Behind it: only the good case. Areas: website, backend, database. The same as 37.

**What happened.** Each number of a battery model needs a source, and each source needed a web address. A new customer stands in front of a battery with a plate on it. So they had to type an address that they made up, and a made-up source is worse than none.

**Why.** The one battery of our demo has a data sheet on a website. The form, the backend and the database all took that for the rule.

**What we changed.** The address may stay empty. "Type plate" is a source with a name, a day and the words that stand on it. And a new customer with nothing but a plate now walks through AERIS in every self-test.

**What stops it.** [`aTypePlateIsASourceWithoutAWebAddress`](../../backend/src/test/java/aeris/parts/PartTypeApiTest.java)

**What we learned.** What a form demands and people do not have, they invent. Ask of every field that must be filled in: who does not have this?

## 44. A new customer could do nothing
2026-12-23. Found by using it. Behind it: only the good case. Areas: plan, website, backend.

**What happened.** We started AERIS without the sample data for the first time, as a company would. The first page said "Nothing needs you". Nowhere could one enter a kind of drone, and without a kind there is no drone. After that was built, the way back from it led to the wrong form. And after the first test, when its protocol still waited for a signature, the page said "Nothing needs you" again.

**Why.** Every page, every test and every look at the screen began with the demo: one company with twelve drones, where everything is set up. The plan was written from the pages of the prototype, and there the drones had always been in the database. So nobody had planned what comes before the first drone.

**What we changed.** Drones and their models can be entered, one or five hundred. The first page shows six steps, until there is a first result. And `aeris start --check` walks this way every time: a new account, a new organisation, a small battery with nothing but a plate, up to the first number.

**What stops it.** The step [`A new customer gets from nothing to the first result`](../../tools/lib/start-check.mjs)

**What we learned.** Sample data shows how it looks when everything is done. Somebody has to begin with nothing, too.

## 43. The website came with its whole source
2026-12-23. Found after the release. Behind it: more was open than needed. Areas: website, deploy, tools.

**What happened.** The image of the website held all of its source files, in all versions until then. Nobody could reach them through the website, and no password was in them. But they had no business there, and every update carried them along.

**Why.** The builder of the website could not see which files a setting is read from, so it took everything. It said so in a warning, at every single build. `aeris start` and `aeris check` show only what fails, and so nobody ever read it.

**What we changed.** The builder knows now what it can leave out. A build with a warning fails the check, and an image with the source in it is not made at all.

**What stops it.** [`build without a warning`](../../tools/lib/checks.mjs), and `deploy/website/Dockerfile`

**What we learned.** When a program hides what another one says, it has to read it first.

## 42. The question lost its buttons, because the menu has a rule for every button
2026-12-23. Found by using it. Behind it: a change with a long shadow. Areas: website.

**What happened.** On a phone, "Sign out" stands in a menu. When something still waits, a question comes first. Its two buttons had no border and no colour, so nobody could see which one is the safe one.

**Why.** The question stands inside the menu, and the menu had one rule for every button in it. The place for the name on a computer had the same.

**What we changed.** Both rules name their own buttons only.

**What stops it.** [`the question before signing out keeps its own buttons, wherever it stands`](../../website/tests/ui.test.mjs)

**What we learned.** A rule for "every button in here" also holds for what somebody puts in here next year.

## 41. "In the same moment" was two moments
2026-12-23. Found by using it. Behind it: believed and not looked. Areas: backend, database. The same as 31.

**What happened.** The page before a swap promises that a battery comes out of the other drone in the same moment. In the database, it came out 60 thousandths of a second before it went in. For that long, the battery was nowhere.

**Why.** Each of the two steps asked the clock for itself. The test had the words "in the same moment" in its name and never looked at the times.

**What we changed.** Both steps get one time. And because this is the second time that a page promised something without a test for it, it is a rule now: a sentence that promises something has a test with this promise.

**What stops it.** [`aBatteryThatIsStillInAnotherDroneComesOutThereInTheSameMoment`](../../backend/src/test/java/aeris/drones/PlaceApiTest.java) compares the two times

**What we learned.** The name of a test proves nothing. Read what it compares.

## 40. The chosen battery lay under the bar of the phone
2026-12-23. Found by a check. Behind it: the test took another way. Areas: website.

**What happened.** On a phone, a small panel at the bottom shows the battery that somebody has touched, with a button "Open". The new bar with the places covered half of it, and of the button too.

**Why.** Both stick to the bottom, and neither knew about the other. Our check for people who see or move badly had looked at every page and found nothing, because its window was as high as the whole page. In such a window nothing ever covers anything.

**What we changed.** The bar says how high it is, and what sticks to the bottom of a page stands above it. The check now also looks through a window as small as a phone, at the top, in the middle and at the end of every page.

**What stops it.** [`on a phone, nothing that sticks to the bottom of a page lies under the bar`](../../website/tests/ui.test.mjs)

**What we learned.** A check has to look through the same window as a person.

## 39. Whoever signed out threw away what a colleague had written
2026-12-23. Found while building. Behind it: only the good case. Areas: website.

**What happened.** A phone keeps what it could not send. When Sami had no signal, and the next morning Layla signed in on the same phone and signed out again, the swaps of Sami were gone, and nobody would ever have known.

**Why.** Signing out empties the whole storage of the browser. That is right for what belongs to the person who leaves. We had thought of a phone as something that belongs to one person.

**What we changed.** Only the own things go. What somebody else has written stays until that person signs in again.

**What stops it.** [`whoever signs out takes along the own things, and leaves those of somebody else`](../../website/tests/outbox.test.mjs)

**What we learned.** Ask for everything that is deleted: whose is it?

## 38. The same test could have been written twice
2026-12-23. Found while building. Behind it: one thing in two places. Areas: website.

**What happened.** Two good things did not know about each other. The form keeps what somebody types, and the outbox keeps what could not go out. After a lost signal and a closed browser, the test went out by itself, and the form still had the same numbers in it: "You began this at 13:12". Whoever pressed "Save" there made a second test.

**Why.** The form threw its numbers away only when it got the answer, and a closed form never gets one.

**What we changed.** What stood in the form goes along into the outbox and is in one place only. When AERIS says no, it comes back.

**What stops it.** [`what stood in the form goes along with the test, and comes back when AERIS says no`](../../website/tests/outbox.test.mjs)

**What we learned.** When something is kept, say at which moment it changes hands.

## 37. The form refused numbers that were true
2026-12-23. Found by using it. Behind it: only the good case. Areas: website.

**What happened.** When a test had begun at 31 °C, nobody could save it: "Start between 20 and 25 °C". The form for corrections did the same. A wrong current was not mentioned at all, the page said "Good. Like the last test", and after saving there was no result.

**Why.** The form was made for tests that follow the protocol. It mixed up two questions: can this number be true, and does it count?

**What we changed.** What was measured is taken. The form says at once what the protocol wants and that the test will give no result, for the temperature and for the current.

**What stops it.** [`the form takes numbers that are true, and says at once when they give no result`](../../website/tests/screens.test.mjs)

**What we learned.** A form that refuses true numbers gets false ones.

## 36. A guest could put the battery of somebody else into an own drone
2026-12-23. Found while building. Behind it: more was open than needed. Areas: backend, database.

**What happened.** An owner lets a buyer look at a battery. The buyer could write down that this battery is in a drone of the buyer now. The owner would then have found it "in a drone of another organisation". It was possible in all versions until then.

**Why.** The database asked who owns the drone, and only whether the person may see the battery. Seeing and having in hand were the same to it.

**What we changed.** Only the owner, or whoever got the battery handed over, puts it into a drone. The service asks, and the database asks again.

**What stops it.** [`aGuestPutsNobodysBatteryIntoAnOwnDrone`](../../backend/src/test/java/aeris/drones/PlaceApiTest.java), and [the rules of the database](../../backend/src/test/db/rules.sql)

**What we learned.** When a line connects two things, ask about the rights to both.

## 35. On a phone, "Sign out" had disappeared from the pages
2026-12-23. Found after the release. Behind it: believed and not looked. Areas: website.

**What happened.** On a narrow screen, the settings, the own account and "Sign out" were missing on every page, in all versions until then. Two pages still had the button, and both lay behind the name of the organisation, where nobody looks for it. The checklist for safety said about signing out: "in sight on every page: yes".

**Why.** The places move to another edge on a phone, and what stands below them on a computer was simply hidden. The answer in the checklist came from reading the file, on a computer.

**What we changed.** The bar at the bottom has "More", with everything that was missing.

**What stops it.** [`on a phone the camera lies under the thumb, and there is a way out`](../../website/tests/phone.test.mjs)

**What we learned.** "Every page" also means every width.

## 34. The weight of a page left out its letters
2026-12-23. Found after the release. Behind it: the wrong thing was measured. Areas: tools, website.

**What happened.** The first numbers said that a phone loads 225 KB to see its first battery, and that the goal of 300 KB is reached. In truth it was more than 310 KB. The page behind a label was measured with a real browser, the two ways to count did not agree, and so it came out.

**Why.** `aeris measure` looked for styles, programs and letters in the page. The address of the letters stands only in the header of the answer. The line in the table said "page, programs, styles and letters", and nobody had compared it with a browser.

**What we changed.** The header counts too. The letters themselves became much lighter, so today the goal is really reached. The old number stays in the table as it was measured.

**What stops it.** [`a page weighs what a browser fetches for it, also what only the header names`](../../tools/test/measure.test.mjs)

**What we learned.** A new way to measure is compared once with another way before anybody believes it.

## 33. One word fetched more than the whole page
2026-12-23. Found by measuring. Behind it: believed and not looked. Areas: website.

**What happened.** The page behind a label should weigh less than 100 KB. It weighed 115 KB. In the English page, the link "العربية" is one word, and for it every phone fetched a font of 43 KB. The Latin letters came with widths and weights that no page uses.

**Why.** We had looked at the sizes of the files in the folder, and not at what a browser fetches when.

**What we changed.** This word uses the letters that every phone has. All fonts hold only what AERIS uses. The page weighs 54 KB.

**What stops it.** [`the letters are light: this page has to open in a field, with one bar of signal`](../../website/tests/labels.test.mjs), and `aeris measure` weighs this page before every version

**What we learned.** Look at what goes over the line, not at what lies in the folder.

## 32. What was right when the page opened stayed, although it was not right any more
2026-12-23. Found after the release. Behind it: only the good case. Areas: website.

**What happened.** Many labels go on sheets, one goes on the roll. The page chose the paper once, when it opened and no battery was chosen yet. Whoever then chose 39 batteries got 39 pages instead of two. The same mistake stood in the photos, too: a photo that was still being checked when the page opened kept its little clock, also when the check was over.

**Why.** A page of React keeps the first value of a state for ever. Both previews showed the page as it is when everything is there already.

**What we changed.** What follows from the data is worked out each time. Only what a person has chosen is kept.

**What stops it.** [`what follows from the data is worked out each time, not once`](../../website/tests/ui.test.mjs)

**What we learned.** A page has a life. Look at it when it opens empty, and again after something has changed.

## 31. The label promised more than it can do
2026-12-23. Found by measuring. Behind it: believed and not looked. Areas: website, plan.

**What happened.** The plan wanted a label that can be read when a fifth of it is gone, and the first version of the page said so: "It can still be read when a corner is gone." We painted over codes and tried to read them. A fifth may be missing in one corner. In the three others stands a large square, and without one of them no reader finds the code, not even when only a tenth is gone.

**Why.** "Up to 30% may be damaged" stands in every text about such codes. It is true for the small squares and not for the three large ones.

**What we changed.** The page does not say it any more. Next to the code stand 16 letters to type, and one press prints two of each, for two sides of the battery.

**What stops it.** [`a scratch and a dirty corner do no harm`](../../website/tests/labels.test.mjs), which also proves what does harm

**What we learned.** What a page promises to people needs a test, like what a program does.

## 30. Every page would have come out of the printer as small as a label
2026-12-23. Found by measuring. Behind it: a change with a long shadow. Areas: website.

**What happened.** The labels printed well, at 50 by 30 millimetres. So did the history of a battery, on the same tiny pages.

**Why.** The size of the paper stood in the styles without a name, and without a name it holds for every page of the website.

**What we changed.** Both sizes have names, "label" and "sheet", and only what is a label uses them. Everything else prints as before.

**What stops it.** [`only labels come out of the printer as small as a label`](../../website/tests/labels.test.mjs)

**What we learned.** A rule without a name holds everywhere. After a change to the styles, look also at a page that has nothing to do with it.

## 29. The table to try did not fit the demo
2026-12-23. Found by using it. Behind it: believed and not looked. Areas: backend, website.

**What happened.** The demo should show how a file comes in, with one strange value as an example. On the picture of the finished page, six of eight rows said "The cycles do not fit to the test before". A person would have thought that AERIS complains about everything. And the days in the file were fixed: in a demo of next spring, all its tests would have been older than the batteries.

**Why.** The numbers in the file were made up without looking at the batteries of the demo. The demo counts all its days back from today, and the file did not.

**What we changed.** The table comes from the page itself, "Take a table to try", made on the day somebody takes it. Its numbers fit the last test of each battery.

**What stops it.** [`theTableToTryFitsTheDemoAndHasOneMistakeOfEachKind`](../../backend/src/test/java/aeris/demo/DemoStoryTest.java)

**What we learned.** An example is part of the product. It needs a test like everything else, and it must not get old.

## 28. The reason was there, and the page did not show it
2026-12-23. Found by using it. Behind it: the test took another way. Areas: website, backend.

**What happened.** Somebody chooses a file without the column "battery". The backend answers with the whole truth: which names are missing, and to take the template. The page said "AERIS cannot read this file." and nothing else. When another file was chosen, this sentence stayed, next to a file that nobody had looked at yet.

**Why.** The backend writes one mistake into the answer itself, and several into a list. The page read only the list. In the previews everything looked right, because their answers were written by hand, and always with a list.

**What we changed.** The website reads both. A sentence about what somebody sent is shown, a sentence about a broken request is not. Choosing another file takes the old sentence away.

**What stops it.** [`a form gets the reason, the field and the sentence of the backend`](../../website/tests/api-client.test.mjs)

**What we learned.** An answer that we wrote ourselves proves only that we understand ourselves. Try each kind of trouble once with the real system.

## 27. One more column would have broken every old seal
2026-12-23. Found while building. Behind it: a change with a long shadow. Areas: database, tools.

**What happened.** A test that was taken back should say that its whole file went. The easy way was a new column in the table of the tests that were taken back. After the update, AERIS would have called all these old records changed by a stranger, for every customer, in the first night.

**Why.** The seal covers the whole row. A new column makes another row of an old one. No test could notice it, because in the tests every record is as young as the table.

**What we changed.** The fact is worked out from the file and needs no column. A table with a seal keeps its shape for ever, and new facts get a table of their own.

**What stops it.** [`A sealed table keeps its shape, because the seal covers the whole row`](../../tools/test/versions.test.mjs), and `aeris check` now loads the records of the last release, updates them, and looks at every seal.

**What we learned.** Test an update with old data, not only with new. What is right for a fresh system can be wrong for one that has lived.

## 26. The question for many at once told strangers what exists
2026-12-23. Found by a check. Behind it: a change with a long shadow. Areas: backend.

**What happened.** A file brings tests for hundreds of batteries, so the question "may I test this one?" became a question for many at once. In the new version, a stranger got "you may not" instead of "there is nothing here", and learned with it that the battery exists.

**Why.** The new question looked first at the right and then at the battery. In the old one, the order was the other way round, and nothing in the code said why.

**What we changed.** First whether it exists for this person, then whether the person may, then the locks. The order stands in one place, for one battery and for many.

**What stops it.** [`aDeviceOfAnotherOrganisationFindsNothing`](../../backend/src/test/java/aeris/evidence/DeviceApiTest.java), which was there before and found it

**What we learned.** When one question becomes a question for many, all the old tests for one have to go through it.

## 25. A to-do could wait for somebody who cannot do it
2026-12-23. Found while building. Behind it: only the good case. Areas: backend.

**What happened.** A to-do could be given to any colleague. A decision given to a technician would have waited for ever: the technician may not decide, and for everybody else it had left the list. The same with somebody who leaves the company.

**Why.** The first version asked only whether the person belongs to the organisation. We thought of giving, and not of what happens afterwards.

**What we changed.** Only somebody who may solve a to-do can get it. When this person leaves or gets another role, the to-do waits for everybody again.

**What stops it.** [`nothingWaitsForSomebodyWhoCannotSolveIt`](../../backend/src/test/java/aeris/decisions/WorkApiTest.java)

**What we learned.** Whatever belongs to a person needs an answer to the question: and when this person is gone?

## 24. The good news stood where nobody saw it
2026-12-23. Found while building. Behind it: believed and not looked. Areas: website.

**What happened.** Somebody decides about a battery and presses "Save decision" at the end of a long form. The form went away, "Saved" came, and the person saw an empty page: the message stood far above.

**Why.** A long form becomes a short page at that moment, and the browser stays where it was. The pictures of the finished screens cannot show it, because nobody had scrolled in them.

**What we changed.** One building block, `Saved`, takes the place of a form. It comes into view by itself and is read out.

**What stops it.** [`after a form is saved, the good news comes into view`](../../website/tests/decisions.test.mjs)

**What we learned.** Fill in a new form once like a person does, from the top to the button, and look at the window and not at the whole page.

## 23. The same question to the database was written twice
2026-12-23. Found while building. Behind it: one thing in two places. Areas: database.

**What happened.** The hourly round needs to know which organisations there are. We wrote a function for it. The same function had been there since the second migration, word for word, and nobody used it.

**Why.** It had been made ahead for later. When later came, nobody looked for it.

**What we changed.** The new one is gone, and the old one is used.

**What stops it.** [`no question to the database is written twice`](../../backend/src/test/db/rules.sql)

**What we learned.** Look for what is there before writing something new. And something that is made ahead has to be written down where it will be needed.

## 22. A repair shop could read why the owner had decided
2026-12-23. Found while building. Behind it: more was open than needed. Areas: database, backend.

**What happened.** The rules say that decisions and reasons belong to the owner of a battery. In the database, everybody who may see a battery could also read its decisions: a shop with a permission for one test would have read "Too weak, we sell it cheaply". And a buyer would have read how the seller judged the deal afterwards, and what it brought.

**Why.** The row rule of the table was copied from the tests, which every guest may see. Nothing showed decisions yet, so nobody noticed.

**What we changed.** The decision and its reason are for the owner of today and for whoever decided. What else was possible, other views, outcomes and prices stay with the organisation that decided.

**What stops it.** [`a shop with a permission tests the battery and does not read what the owner decided`](../../backend/src/test/db/rules.sql) and [`aBuyerReadsWhyAndNotHowTheSellerFelt`](../../backend/src/test/java/aeris/decisions/DecisionApiTest.java)

**What we learned.** Each kind of record gets its own line in the table "What each audience sees", and its own test that a guest and a buyer try to read it.

## 21. A message nobody could read on a dark ground
2026-12-23. Found while building. Behind it: believed and not looked. Areas: website.

**What happened.** The new page of a result showed "A newer result has replaced this one" in the dark area at the top. Its explanation was white on a light ground.

**Why.** The building block for messages sets its ground and takes the colour of its words from around it. So far it had only stood on light grounds. The test of all pairs of colours could not see it, because it knows the pairs and not where they meet.

**What we changed.** A message brings its own colours, for the ground and for the words.

**What stops it.** [`a message brings its own ground and its own words`](../../website/tests/ui.test.mjs)

**What we learned.** Look at a picture of every new page, by day and by night. Whatever sets its ground sets its words too.

## 20. A motor was shown as a battery
2026-12-23. Found while building. Behind it: only the good case. Areas: website, plan.

**What happened.** The new page of a drone leads to everything that is in it. Behind the link to a motor stood "Battery MOT-0311, rechargeable lithium battery", and "Nobody has measured the capacity yet".

**Why.** Until that day, only the list of batteries led to this page. The page never asked what kind of part it shows, and the plan had no page for a motor.

**What we changed.** A motor has a page of its own. It says what the motor is, where it was and what happened, and that AERIS knows no checked method for it.

**What stops it.** [`a motor is no battery, and nobody guesses its health`](../../website/tests/screens.test.mjs)

**What we learned.** A new link is a new way in. Open it with everything that can stand behind it, and not only with the thing we had in mind.

## 19. With 1,500 batteries, the list needed seven seconds
2026-12-23. Found by measuring. Behind it: only the good case. Areas: backend, database, deploy, tools.

**What happened.** `aeris measure` ran for the first time, with a thousand made-up drones and twenty people at once. The page "Parts" answered with an error.

**Why.** There were three causes. The list asked for each battery alone who owns it, and each of these questions looked at all batteries again. The result of a test was searched without an index. And the database compiled large questions before it answered them, 400 milliseconds each time. With the fifty batteries of the demo, all of this takes no time.

**What we changed.** One question for all owners, an index, only the newest tests are read, and the database does not compile. The list went from 7.2 seconds to 0.1.

**What stops it.** [`everyPageOfALargeFleetIsFast`](../../backend/src/test/java/aeris/demo/LargeFleetTest.java) in every check, and [`measured(version)`](../../tools/aeris.mjs) before every version

**What we learned.** Try everything with the largest customer, and not with the demo. Whatever looks at all things for each thing seems harmless as long as there are few.

## 18. A phone that lost its signal looked like a failure of AERIS
2026-12-23. Found while building. Behind it: only the good case. Areas: backend, website.

**What happened.** When the line broke while a photo was on its way, the backend wrote an error with 140 lines into the log and counted a failed request. In a workshop with a weak signal, AERIS would have sent an alert every day, and soon nobody would have read them.

**Why.** Everything that nobody had thought of counts as "unexpected", and nobody had thought of a phone in a field. We found it only while writing the test for mistake 16.

**What we changed.** A line that breaks is an answer of its own. It stands in the log with one line, and no alert follows.

**What stops it.** [`aLineThatBreaksIsNoMistakeOfAeris`](../../backend/src/test/java/aeris/evidence/FileApiTest.java)

**What we learned.** An alert that comes for nothing costs more than none. For every new way in, try what happens when it breaks in the middle.

## 17. Two checks at the same time spoiled each other
2026-12-23. Found by a check. Behind it: only the good case. Areas: tools.

**What happened.** Two runs of all checks were going at the same time in one folder. Both built the backend into the same place, and both failed for reasons that had nothing to do with the code.

**Why.** Nothing knew that another check was running. We had only thought of one person who does one thing after the other.

**What we changed.** The first check leaves a note while it works, and a second one stops at once and says why.

**What stops it.** [`Only one check runs at a time`](../../tools/test/learning.test.mjs)

**What we learned.** Whatever uses one shared place needs to say that it is busy.

## 16. A photo over a weak signal held up everybody else
2026-12-23. Found while building. Behind it: the wrong thing was measured. Areas: backend, website.

**What happened.** To save memory, the backend took four files at a time. A photo from a field with a weak signal can need a minute and a half. Two technicians with two photos each would have kept everybody else waiting, and then refused them.

**Why.** We counted files, because that is easy. What is short is memory, and a photo of 4 MB needs a sixth of a file of 25 MB.

**What we changed.** The limit is 100 MB on their way in at the same time, whatever the number of files.

**What stops it.** [`slowPhotosHoldUpNobody`](../../backend/src/test/java/aeris/evidence/FileApiTest.java)

**What we learned.** A limit counts what is really short: memory, time or space, and not the number of things.

## 15. A program that forgot a field was not told which one
2026-12-23. Found by using it. Behind it: unclear words. Areas: backend.

**What happened.** A request without two of its fields was refused with "body: Must not be null", twice. Whoever connects a battery tester to AERIS could only have guessed.

**Why.** Spring reports the same mistake in two ways, depending on how many other rules a method has. We had tested only one of them.

**What we changed.** Both ways name the field.

**What stops it.** [`whateverIsMissingIsNamed`](../../backend/src/test/java/aeris/evidence/EvidenceApiTest.java)

**What we learned.** An error message is part of the product. Test its words, and not only its number.

## 14. The page said "larger than 25 MB" about a photo of 6 MB
2026-12-23. Found by using it. Behind it: unclear words. Areas: website, backend.

**What happened.** A photo with too many points was refused, which was right. The page gave the reason of another rule, which was wrong, and it offered to try the same photo again.

**Why.** Two different reasons shared one code, because both are "too large".

**What we changed.** Each reason has a code and a sentence of its own that says what to do. "Try again" stands only where the same file can get another answer.

**What stops it.** [`another try is offered only where the same file can get another answer`](../../website/tests/files.test.mjs) and [`PHOTO_TOO_LARGE`](../../backend/src/test/java/aeris/evidence/internal/PhotosTest.java)

**What we learned.** One reason, one code, one sentence. A person has to know what to do next.

## 13. An assessor could fill in a form that nobody would take
2026-12-23. Found by using it. Behind it: only the good case. Areas: website.

**What happened.** The page "Add a battery" opened for somebody whose role adds no batteries. The backend refused the form, after everything was typed.

**Why.** The button was hidden for this role, but the address still worked. We had looked at the page only as somebody who may use it.

**What we changed.** Without the permission, the page does not exist.

**What stops it.** [`a form opens only for somebody who may send it`](../../website/tests/screens.test.mjs)

**What we learned.** Open every page once as every role, by its address and not by its button.

## 12. A page on the server called a helper of the browser
2026-12-23. Found while building. Behind it: believed and not looked. Areas: website.

**What happened.** The page of a battery answered with an error as soon as the battery had a photo.

**Why.** Next.js replaces everything in a file marked "use client" by a reference. Components may be that, a small function may not. Neither the compiler nor the tests of the screens notice it, only the finished website.

**What we changed.** The helpers have a file of their own, and a test looks at every page for this mistake.

**What stops it.** [`a page on the server never calls a helper from a file for the browser`](../../website/tests/ui.test.mjs)

**What we learned.** When no tool can see a kind of mistake, write the small test that can.

## 11. One photo could stop the whole backend
2026-12-23. Found while building. Behind it: the wrong thing was measured. Areas: backend, deploy.

**What happened.** A photo of 6 MB with 50 megapixels, saved in the way that gets sharp step by step, needed more memory than the backend had, which was 1 GB. It was stopped and started again, for everybody.

**Why.** We limited how large a file is, and not how large it becomes. All pictures of our tests were friendly.

**What we changed.** The size is read before anything unfolds, and every kind of picture has its own weight. One picture may need 200 MB. The container got more room, after we had measured the worst cases.

**What stops it.** [`aHugePictureIsRefusedBeforeItUnfolds` and `aPictureThatNeedsTooMuchMemoryIsRefusedToo`](../../backend/src/test/java/aeris/evidence/internal/PhotosTest.java)

**What we learned.** For everything that comes from outside, build the worst one yourself and send it.

## 10. A technician of one fleet could read the tests of another
2026-12-23. Found while building. Behind it: more was open than needed. Areas: backend, database.

**What happened.** A technician who is limited to some fleets saw no batteries of other fleets in any list. With the exact address, the tests, results and decisions about them opened all the same.

**Why.** The rule for batteries knew about fleets. The rule for tests only asked whether the test belongs to the own organisation. Nobody had written a test for this door, because no page led there.

**What we changed.** One function in the database says which batteries are hidden, and the rules of tests, results, decisions and files all use it.

**What stops it.** [`onlyWhoSeesTheBatteryOpensItsReport`](../../backend/src/test/java/aeris/evidence/FileApiTest.java) and part 7c, [`Files belong to somebody and to something`](../../backend/src/test/db/rules.sql)

**What we learned.** When something may not be seen, everything that hangs on it may not be seen either. Ask it at the exact address.

## 9. A small file made going back impossible
2026-12-23. Found by the drill. Behind it: a change with a long shadow. Areas: database, tools.

**What happened.** The version before did not start any more after the newer program had run once.

**Why.** The battery models that come with AERIS stood in a file that runs again and again. An older program refuses a database that was filled from a file which it does not have.

**What we changed.** The models stand in a numbered file. The check of every migration knows this rule now.

**What stops it.** [`A file that runs again and again is never new, because an older program would not start any more`](../../tools/test/versions.test.mjs)

**What we learned.** Every change to the database is tried out with the program of yesterday.

## 8. Every form of the website was refused, and all tests passed
2026-12-23. Found after the release. Behind it: the test took another way. Areas: website, backend, tools.

**What happened.** In the first version nobody could save anything. The backend refused every form as too large.

**Why.** The backend refuses a request that does not say how long it is. Next.js turned our requests into streams, which do not say it. The self-test had asked the backend itself, so it never took the way of a person: browser, website, backend.

**What we changed.** The website sends every request in one piece. The self-test presses a real form.

**What stops it.** [`A form of the website is saved, once, and a wrong one says why`](../../tools/lib/start-check.mjs) and [`a request with a body says its length in advance, and hands over no stream`](../../website/tests/api-client.test.mjs)

**What we learned.** At least one test goes the whole way of a person, through every program, before a version comes out.

## 7. An old sign-in service did not start after a new one
2026-12-23. Found by the drill. Behind it: believed and not looked. Areas: deploy, tools.

**What happened.** After going back to the older version, nobody could sign in, because the sign-in service did not start.

**Why.** Keycloak changes its database when a newer one starts, and an older one cannot read that. We had believed that going back means all programs go back.

**What we changed.** Going back keeps the newer sign-in service and gives it the settings that the older website needs.

**What stops it.** [`The old version comes back, and every record is there, also the new ones`](../../tools/lib/drill.mjs)

**What we learned.** A program of somebody else has its own rules about going back. Read them, and then try.

## 6. A smaller sign-in service locked everybody out
2026-12-23. Found by the drill. Behind it: a change with a long shadow. Areas: deploy.

**What happened.** We had switched off 26 functions of the sign-in service that AERIS does not use. A new AERIS worked. An AERIS that existed already let nobody in any more.

**Why.** Keycloak had written the steps of signing in into its database, and those steps name five of the functions.

**What we changed.** These five stay, with a comment that says why.

**What stops it.** [`The new version takes over, and every record is there`](../../tools/lib/drill.mjs), where people sign in with their old accounts

**What we learned.** Taking something away is tried out on a system that is already in use, and not only on a new one.

## 5. The first command did not run on Windows
2026-12-22. Found by using it. Behind it: believed and not looked. Areas: tools.

**What happened.** Somebody pasted our command into the window, and Windows refused it: scripts are not allowed there.

**Why.** The command was written on another system. On Windows the same word starts another file.

**What we changed.** AERIS has one command of its own, and on Windows it calls the right file.

**What stops it.** [The file that Windows starts](../../aeris.cmd). It says what to install when something is missing

**What we learned.** A command for somebody else is tried on their kind of computer. Where that is not possible, say so.

## 4. The seals could have been forged by the one they protect against
2026-12-22. Found in a review. Behind it: only the good case. Areas: plan, database.

**What happened.** The first plan protected the history with a chain of fingerprints inside the same database. Whoever can change the records there can also write a new chain.

**Why.** We had asked whether a mistake would be found, and not whether a liar would.

**What we changed.** Every night one fingerprint of all chains leaves the database.

**What stops it.** [`A fingerprint of all histories lies outside the database, and it finds a perfect forgery`](../../tools/lib/start-check.mjs)

**What we learned.** A protection is worth what it does against somebody who knows it.

## 3. The plan called a result proven that was compared with itself
2026-12-22. Found in a review. Behind it: the wrong thing was measured. Areas: plan, backend.

**What happened.** The health of a battery is its measured capacity divided by its rated one. The first plan wanted to prove it by comparing it with the same measurement.

**Why.** "Accurate" was written down as a goal before anybody had said what is compared with what.

**What we changed.** A measured result says only what was measured, with its uncertainty. An estimate has to come close to a bench test that it has never seen, on batteries that it has never seen.

**What stops it.** The rule in [decision 11](../decisions/0011-health-is-one-measured-number.md), and [`everyResultOfTheDemoIsWhatTheMethodCalculates`](../../backend/src/test/java/aeris/demo/DemoStoryTest.java), which promises no more than arithmetic

**What we learned.** Say first what is compared with what. A method never sees the answer that it is judged by.

## 2. A repair shop could not have tested its first battery
2026-12-22. Found in a review. Behind it: only the good case. Areas: plan, database, backend.

**What happened.** The first customer in the plan was a repair shop. In the code, a test needed a drone, and the batteries of a repair shop lie on a table.

**Why.** The plan described the customer, and the code described the prototype. Nobody had walked through the first day of the customer with the tables next to it.

**What we changed.** A test belongs to the battery, wherever the battery is.

**What stops it.** [`aLooseBatteryIsTestedAndTheHealthIsThereAtOnce`](../../backend/src/test/java/aeris/evidence/EvidenceApiTest.java)

**What we learned.** Before building, play through the first day of the first customer, step by step, with the tables open.

## 1. The plan kept code that sends stop commands
2026-12-22. Found in a review. Behind it: believed and not looked. Areas: plan, backend.

**What happened.** The first plan wanted to take over a program of the prototype, to receive reports of real drones. That program accepted only a simulated drone within 25 metres, and it answered a low battery with a command to stop.

**Why.** We judged the code by what it is called ("physical reports") and not by what it does at its end.

**What we changed.** It stayed out. Ten useful checks were written down as ideas, without their code.

**What stops it.** That program is not in this repository. A simulated drone of AERIS takes orders only in an organisation with sample data: [`whatIsMissingKeepsItOnTheGround`](../../backend/src/test/java/aeris/flight/FlightApiTest.java)

**What we learned.** Before taking over code, read what it sends out, and to whom.
