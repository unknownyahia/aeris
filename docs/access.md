# Who may do what, and who may see what

The database itself enforces the parts marked with (DB), and the checks in `backend/src/test/db/rules.sql` try to break them.

## In short

- A drone and a part always have exactly one **owner**. A part also has a **holder**: whoever has it in hand, for example a repair shop. (DB)
- Access follows the part, and authorship stays on the record. Whoever owns the part today sees its full technical history, and every record keeps the name of the organisation that wrote it. (DB)
- Other organisations see something only through a permission with a purpose and an end date, for at most 366 days. (DB)
- After a sale, the old owner keeps the records of its own time and sees nothing newer. (DB)
- A repair shop always keeps the records it wrote itself. (DB)
- Anyone who scans a label sees facts about the battery model, never the health or the history of that one battery. (DB)

## Roles inside an organisation

| May | Owner | Fleet manager | Technician | Assessor | Auditor | Device |
| --- | --- | --- | --- | --- | --- | --- |
| See drones, parts, evidence, results and decisions (`READ`) | yes | yes | yes, own fleets | yes | yes | no |
| Add drones, parts and labels (`ASSET_ADD`) | yes | yes | yes | no | no | no |
| Install, remove, replace, record maintenance, fly a simulated drone (`PART_CHANGE`) | yes | yes | yes | no | no | no |
| Add tests, photos and files (`EVIDENCE_ADD`) | yes | yes | yes | yes | no | its own source only |
| Correct any test (`EVIDENCE_CORRECT`) | yes | yes | only own, within 24 hours | yes | no | no |
| Set up test devices, battery models and drone models (`SETUP`) | yes | yes | no | yes | no | no |
| Decide what happens to a part (`DECIDE`) | yes | yes | no | yes | no | no |
| Sell or hand over drones and parts (`TRANSFER`) | yes | yes | no | no | no | no |
| Give another organisation access (`SHARE`) | yes | yes | no | no | no | no |
| Export records (`EXPORT`) | yes | yes | no | yes | yes | no |
| Manage fleets, move a drone, take it out of use (`FLEETS`) | yes | yes | no | no | no | no |
| Manage people, roles and the organisation (`PEOPLE`) | yes | no | no | no | no | no |

One person can belong to several organisations, with a different role in each. An organisation always keeps at least one owner. (DB)

## What each audience sees of one battery

| Information | Anyone with the label | Repairer or recycler with permission | The owner today | A former owner | Authority, on request |
| --- | --- | --- | --- | --- | --- |
| Model: maker, chemistry, capacity, voltage, weight, warranty, public EU fields | yes | yes | yes | yes | yes |
| Model: composition in detail, spare parts, dismantling, safety | no | yes | yes | yes | yes |
| Test reports that prove the model follows the law | no | no | no | no | yes |
| Serial number, production date and place | no | yes | yes | yes | yes |
| Measured health, test results, number of cycles | no | yes | yes | up to the sale | yes |
| Photos and test files | no | yes, of that part | yes | up to the sale | yes |
| Drones it was in, and when | no | no | yes, for its own drones | for its own drones | yes |
| Who owns it, who worked on it | no | no | yes | for its own time | yes |
| What was decided, and why | no | no | yes | its own | no |
| What else was possible, other views, how it turned out, prices | no | no | its own | its own | no |

The three audiences follow Annex XIII of the EU Batteries Regulation: public model data (point 1), legitimate interest (points 2 and 4) and authorities (point 3). The EU has not yet published the final rule on what repairers may see.

## Details that prevent surprises

- A battery that is inside a drone is sold with the drone. To sell it alone, take it out first. (DB)
- Only who has a part in hand puts it into a drone: the owner, or the shop that got it handed over. A guest with a permission sees the battery, and cannot fly it. (DB)
- A battery that somebody has decided to recycle or to take apart goes into no drone, whoever asks. Whoever may decide can decide otherwise first.
- A technician who is limited to one fleet sees the drones of that fleet and all loose parts. Of a battery in a drone of another fleet, the technician sees nothing: no test, no result, no photo and no decision, also not with the exact address. (DB)
- A photo or report follows the test it belongs to: whoever sees the test opens the file, and nobody else. Until the virus check has looked at it, only the person who brought it can open it. (DB)
- A file with many tests, its rows and the page about it stay with the organisation that loaded it. Whoever has such a battery sees its tests and not the file. Somebody who is limited to some fleets sees only the own files, because a file can be about batteries of all fleets. (DB)
- What a document of a battery model is decides who opens it, so nobody can choose wrongly: the declaration of conformity, due diligence and what to do with waste are for everybody who scans a label. Taking it apart, safety and spare parts are for whoever has such a battery or a permission for it. Test reports are for authorities, so in AERIS only the organisation that entered the model sees them. (DB)
- A new label is made by whoever has the battery in hand: the owner, or the shop that got it handed over. The old one opens nothing any more, for everybody. A guest with a permission prints the label and cannot replace it. (DB)
- Behind a label, a stranger reads the facts of the model and its public documents. Whoever is signed in and may not see the battery learns only that the own organisation has no permission, and which code to give to the owner. (DB)
- A permission can be withdrawn at any moment. It stops working at once. (DB)
- One partner has one permission for one battery. A new one takes the place of the old one. (DB)
- When a battery is sold, every permission that the old owner gave for it ends in the same moment. (DB)
- What a battery is (its numbers, own code, facts from the plate, new electronics) is said by its owner or by whoever has it in hand, not by a guest with a permission. (DB)
- When two organisations have batteries with the same number, each learns only that there is another one, not whose it is. (DB)
- Organisations find each other only with a partner code. Its owner can make a new one, then the old one leads nowhere. (DB)
- A test belongs to the organisation that wrote it, also after the battery was sold. Nobody else corrects it or takes it back. Others write a remark. (DB)
- A technician corrects only what the same person entered, and only for 24 hours after it was stored. After that, somebody with the permission does it.
- Whoever buys a battery reads what the seller decided about it and why. What else was possible, who saw it differently, how it turned out and what it brought stay with the seller. A shop with a permission reads none of it. (DB)
- A to-do belongs to one organisation, and a technician who is limited to some fleets does not see those about batteries in other fleets. (DB)
- A question about a slip in the tests of one person is seen by that person and by those who correct tests, and by nobody else in the organisation.
- A drone model belongs to the organisation that entered it, too. Whoever has or had such a drone reads it, and only its own organisation changes it. (DB)
- Each organisation gives its own codes to its drones, so two of them can both have an AX-01. Nobody learns from a refusal what others have. Only the owner of a drone changes its code, its number, its fleet, or whether it is in use. (DB)
- Whoever buys a drone reads its earlier codes and numbers. How the seller had sorted it into fleets stays with the seller. (DB)
- Whoever is limited to some fleets puts new drones only into these, because they would never see one in another fleet again. (DB)
- When a drone goes out of use while something is still in it, the person needs the permission to take parts out, too.
- A battery model belongs to the organisation that entered it. Whoever has such a battery reads the model too. Only its own organisation changes it, and models that come with AERIS are changed by nobody. (DB)
- A device with an account of its own can do one thing: send tests of its own source to `POST /parts/{partId}/evidence`. It never sees anything, not even the health that its test leads to. Only whoever runs AERIS gives it the account (`aeris device`), and switching the device off stops it at once. (DB)
- A simulated drone flies only in an organisation with sample data. Whoever took off steers it. Everybody who may change what is in the drone may stop it and let it land. Everybody who sees the drone sees the flight, and people of other organisations do not learn who flies.
- What changed in an organisation (people, roles, fleets, names, devices, models) is read by everybody in it, and by nobody outside. (DB)
- The rights of the program name every single value that it may change. For each one, a check in `rules.sql` says who keeps what was there before. (DB)
- A battery is sold on its page. A whole drone can be sold in the database only (`transfer_drone`, with its checks): there is no page for it yet.
- A person cannot type values for a source that sends them itself, such as the simulation. A simulated flight is always marked as simulated. (DB)
- Prices never leave the organisation, not even with the part.
