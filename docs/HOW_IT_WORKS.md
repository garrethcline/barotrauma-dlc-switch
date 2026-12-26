# The DLC on/off switch: how it works

Turns a multiplayer campaign that uses Home & Harbor into one that people without the DLC can play, and back. Core in `core.js` (plain JavaScript, same code in the browser and in Node), names and numbers in `tables.json`. This is about version 1.3.

## The idea
1. **DLC off:** everything that only exists in the DLC is taken out and packed into one entry of the campaign's own variables (`<Metadata>`, key `campaign.hhpark`). The game keeps entries it doesn't know. When a crew finishes the campaign it clears most of its variables, but none whose name starts with `campaign.`, so the parcel travels inside the save. Nothing is thrown away and there is no third file to lose.
2. **Play without the DLC.**
3. **DLC on:** the parcel is unpacked on top of whatever the crew did meanwhile. Position on the map, XP, talents, money, sub and items are the newest ones. The DLC's world picks up where it was left.

A save that is switched off and straight back on must come out byte for byte the same (unpacked contents, the gzip layer may differ). The page checks that on the visitor's own file before it offers the download.

**Two ways back.** The parcel holds a checksum of everything around it. If it still fits, nobody touched the save and every step is undone exactly. If not, the save was played: then no old part number is trusted, things are found by their label, or by kind and place, and the newest state wins.

**Before the download.** Switching off: the page searches the result for any DLC name that is left and switches it back as a trial; both have to be clean. Switching on: the switch looks at its own result (`checks` in the report): every part number once, every link, wire and container points at something, nothing in two places, no label left. It also counts every ordinary thing the crew has, on board and in pockets, before and after. If one were gone that did not leave with a borrowed submarine and did not turn into a DLC thing (see "Sold stand-ins"), there is no download. That is the net for whatever a mod may have changed. Both are only done when switching on. When switching off, the trial has to do.

## What happens to what (DLC off)
| Thing | Without the DLC | When switched back |
|---|---|---|
| Map | same map, same position | same |
| The DLC's 7 kinds of places | ordinary outpost of the side that runs the neighboring places, or the nearest places that belong to anybody. A side that would shoot at the crew (reputation below -60) only gets it if the other one would as well. Same name (the game builds names from the kind of place, so the pattern is changed along). New shops, also where the crew is docked. If the crew has been there before with the DLC off, shops and lockers are as they left them, see "No profit from switching" | the DLC place as it was, with newer travel notes and ordinary missions. Only the number of visits is still the DLC place's own, so the first meeting with the Descendants still happens. If the ordinary outpost was abandoned meanwhile, the missions against whoever lives there now are dropped and named, and those from before are back |
| What the DLC keeps on ordinary places | parked | back. If the crew has killed so many people there meanwhile that the DLC would call the outpost conquered, it is noted as conquered, so claiming it later has its price. If the place has turned into another kind meanwhile, its goods and animals start anew and the rest is back, a shortcut for example. The DLC does it the same way |
| DLC missions, shop stock, cargo, waiting events | parked. Somebody of the DLC's own people who is hired but has not come on board yet waits in the parcel too, otherwise the game would give them only the plain things of their job | back. Events that were over in an outpost only count as over if no step of the world has passed, as in the game. A mission in the outpost itself is dropped if the outpost has turned into something for which the game clears missions, the report names it. One that leads to another place stays, because the DLC gives out parts of its story only once |
| Fitted DLC devices and guns with a vanilla relative (95 kinds, clothes and limbs included) | the vanilla part in the same place, wires in the vanilla order. What was in it stays in it if it fits there. Replaced guns have no ammunition | the DLC part, with what happened to its stand-in since, also what the crew has set a cabinet for. A gunnery station comes back too if the gun it aims has been taken out at a shipyard |
| DLC clothes, false limbs | the vanilla ones, also those that lie about or in a locker. Ordinary things the vanilla one has no room for (a battery in scooter legs) go into a crate on board, whether somebody wears it or not | the DLC ones with what was in them, also the weapon of an arm somebody wears, which the game keeps in their hand. What is still in that crate goes back in. If the crew has sold or lost the vanilla one, see "Sold stand-ins" |
| Other DLC items (weapons, tools, food ...) | parked with everything inside them, ordinary contents such as ammo included | back in their place. If something else lies there by now: in another free slot of the same kind in the same container, a stack stays together, and if there is none, in a crate where cargo is delivered. If the pocket where it was is taken: in another free pocket, or in such a crate |
| DLC storage without a vanilla relative (the 10 kinds under `store` in `tables.json`, for example the creature cage or the torpedo storage) | the storage is parked, the ordinary things in it go into a crate on board so the crew can use them. A monster in a cage is parked with it | back in the storage if nobody has touched them: still in that crate, or still beside it. A monster whose cage is not on the submarine in use stays out, it would stand loose on board, and the report names it |
| Crew members' DLC jobs | nearest vanilla job | the DLC job |
| DLC conditions and orders | parked, and so is every order about a part that is parked | back, orders are about the same part again. Jobs, conditions and orders belong to one character: they don't go to a player's next one or to the new body of somebody who has died, the report says so. When the crew has finished the campaign meanwhile, the game has healed everybody, so what makes ill doesn't come back |
| A sub built of DLC walls | can't exist without the DLC: the whole sub is parked with every DLC thing that has no vanilla relative, the crew borrows another one. Everything that can be carried moves there in crates, but not from a shuttle that was left behind in another level, by the game's own rule: nothing fixed, wired, planted or in a circuit box. Loose DLC clothes and limbs come along as the vanilla ones, unless they lie in DLC storage that is parked itself. Only the fire extinguishers come along too, the game would leave them. Neither a borrowed sub nor the only ordinary one that is left gets free supplies from the game | the DLC sub, moved items back in their places with their wires and links, on the floor where they lay on the floor, new loot in crates. Orders about a part of the borrowed sub are gone |
| A sub borrowed from a file | belongs to the crew for now, without what lies about in it. Its tier may not be higher than that of the crew's own, and a file that says itself that it needs the DLC is not taken | leaves the list again, with everything that came with it, also out of pockets, bags and the crew's other submarines. Everything the crew has put on board comes home, even what they fixed to a wall or wired up. What can't be carried (a gun from the shipyard) goes away with it, the report lists it under `lost`. If parts of the borrowed sub itself are no longer on it, the report says how many (`stripped`) |
| Wires on a socket only the DLC part has | hang loose with one end. A wire that would have no end left goes into the parcel with the DLC parts, otherwise the crew's bots would tidy it up | plugged in again if they still hang there with as many ends as before. If somebody has taken them away, the DLC part comes back without them, and the report says how many |
| Links between parts (`linked`: loader and gun, cabinets side by side) | links to parked parts are taken out | back |
| Upgrades on swapped parts | taken off, the game puts them on again from the campaign's own book | same |
| Six ordinary missions the DLC replaces with empty ones (`gonemissions`) | can be played | dropped, they would only show an error |
| The DLC in the save's list of mods | taken out | back behind the mod it stood behind, or at the end if no mod that stood below it is there any more: that is where the game's own button puts it. If a mod still stands below it, the game may show a warning about the order beside the save, and the page says so. It loads it all the same |

## What stands in for a DLC thing
It is a copy of the DLC part under the id of the vanilla one, in the same place, lined up the way the game lines up a swapped device. What somebody has set on it stays. A value that is still the DLC part's own default becomes the default of the vanilla part, so a stand-in is as strong as the ordinary thing and no stronger. What only the DLC part has is taken out: components, single settings such as the swarm launcher's limit for bots, and lines that say what has to be in it. The game takes such a line from the save, and a Pulse Laser that asks for the ammunition of the DLC's laser would never fire.

On the way back the DLC part comes out of the parcel as it was. Whatever has changed on its stand-in since then goes over to it: condition, position, wires, settings (if the two parts have the same default for them), and the contents as far as the DLC part takes them. If a mod has its own version of the ordinary part, the game has given the stand-in the mod's numbers when it loaded the save: those are the mod's and don't go over. A part that lies in the parcel while the game is updated comes back as it was, without what the update would have corrected in it.

**Marks.** What people carry about is marked, so that nobody throws it away by mistake: the 29 kinds of clothes and limbs, buttons, levers and switches. And no shop takes them, see "No profit from switching". In the inventory they say "DLC not installed" instead of their usual description. That is a text of the game itself (`DescriptionTag` = `ModDownload.Dlc`): everybody reads it in the language of their own game, or in English if it is missing there. Most of them also have an orange picture in the inventory (`InventoryIconColor` = 255,150,40,255, the game keeps it for every single thing). Five kinds have no picture of their own for the inventory: what stands in for the DLC's button, lever, captain cap, security helmet and gunner helmet. They are orange themselves (`SpriteColor`), also on somebody's head, except while they are fixed to a wall. None of these marks goes over to the DLC thing.

**Guns are empty.** Ammunition for a DLC gun is parked with the other DLC items, and the ordinary gun gets none. The crew has to load it: the Pulse Laser in place of the Sarissa Cutting Laser, the Coilgun in place of the Swarm Torpedo Launcher, the Railgun in place of the Thales Arc Cannon.

**Some devices are weaker.** A battery gives 1,000 instead of 2,000 and holds 2,000 instead of 3,000 (shuttle battery: 4,000), a supercapacitor holds 20 instead of 30 and charges at 1,000 instead of 3,000, but gives as much. Fabricators and the deconstructor work at 1.0 instead of 1.2, the oxygen generator makes 400 instead of 600. A false arm with a weapon or tool built in is only an arm.

## Sold stand-ins
The game's shops don't take stand-ins any more since version 1.3 (see the next part), but they can be thrown away, taken apart or lost, and other players or mods may still find a buyer. Gone is gone: a DLC arm, coat or button whose stand-in is nowhere any more does not come back, and the report names it. The switch can't tell how it went. Otherwise a crew could take the ordinary arm apart and have the DLC one back as well. What the DLC has built into the sold thing, the weapon in an arm for example, is gone with it. What the crew had put in, a battery or a magazine, is in a crate. Built-in devices always come back: nobody can sell those. With `on(input, { sold: 'back' })` everything comes back all the same.

**If there is another one of the kind, that one takes over.** The game often picks by kind, a recipe for example that asks for "one body armor" takes the first it finds. So a crew with an ordinary one and a marked one can lose the wrong one without having done anything wrong. That is why the switch looks for another ordinary thing of the same kind when a stand-in is gone: on the submarine in use and its shuttles, on the one the stand-in was on, then in the players' hands, bags and pockets. If there is one, it becomes the DLC thing, in the place and as worn as it is now, and the report names it (`traded`). The number of things is right either way. It leaves alone what somebody wears (with everything in it), what hired crew carry, what is fixed to a wall or wired up, what belongs to a submarine borrowed from a file and what stands in for another DLC thing. Nor does something take over that lay in the parcel all the time: nobody could get at that.

## No profit from switching
Switching is there to play with friends, not to earn something. Off and straight on changes nothing at all, and whoever plays in between keeps what they earn in the game. What the switch itself would have given away is closed:
- **No shop takes a stand-in.** The game's shops buy nothing below 90 percent (`CargoManager.IsItemSellable`), so a stand-in that somebody could carry to one is worn to 89 percent. For arms, legs, clothes, helmets, buttons, levers and switches the condition means nothing else, and none of them can be mended. The DLC thing comes back in its real condition, less what the stand-in has lost since: half of it gone is half of the real one.
- **A submarine borrowed from a file brings no goods along.** What lies about in it, on the floor, in cabinets (more than 8 slots) or on workbenches, stays out. What a holder, a rack or a device is loaded with comes along if the game's own submarines are loaded with it, and about twice as much as the best loaded one has: 4 batteries, oxygen tanks, fuel rods, diving masks and suits, 16 fire extinguishers, 12 ammunition boxes of a kind, 24 shells of a kind. In a device also what a mod has made as its ammunition or fuel. Better kinds than those stay out, a thorium rod for example, and so does what is hidden or in a locked cabinet. A hundred things at most, the devices first. Batteries and oxygen tanks are so few because a dock fills them up again. Artifacts, genetic material and DLC things never: shops take the first two even when they are worn (`allowsellingwhenbroken`). What can be carried is at 89 percent, so no shop takes it. The game's own submarines lose a few costumes, bottles and tools by that.
- **What came with the file leaves with it,** wherever it is by then: in a pocket, in a bag, on somebody's body, on another submarine of the crew. What the crew had put into such a thing stays theirs, in its old place or in a crate, and the report says how many things went back (`returned`). Only what they have wired up with parts of their own on another submarine stays there. A save that version 1.2 or older has switched off keeps the promise of its time: there they keep what they hold.
- The crew's own second submarine is theirs, none of this happens there.
- **A place that stands in for a DLC place is the same one the next time.** Its shops, what is in its lockers and who lives there are noted in the save when the DLC comes back (`campaign.hhpark.outposts`), and are put back when the DLC goes off again. Meanwhile a shop earns what it earns in the game: a tenth of its money with every step of the world. The switch reads the game's own count of them (`worldstepcount` on the map): at least one for a trip, five at most for one round, none for standing at the dock. After more than ten steps without a visit the game forgets what a shop had, so the shops are new then. Which lockers are empty it never forgets (`Map.ProgressWorld` clears the shops only). When the crew has finished the campaign, the place is a new one. What a crew has taken from an outpost before they claimed it, or before the Descendants came, counts too: those lockers are empty from the first switch on.
- **After a finished campaign** the research that hangs on the story starts anew, see below.
- Taking a stand-in apart never gives more than the DLC thing would, all kinds compared. What somebody unscrews from a borrowed submarine and takes apart does give them the material: that is work like any other in the game, and the report says how many parts are missing (`stripped`).

## Things without a place
They go where cargo is delivered: into crates of the switch, 20 stacks to a crate. A stack in a crate has at most 8 things, and fewer where the game takes fewer (36 kinds, `heap` in `tables.json`, oxygen tanks for example one by one). The game throws out what is too much when it loads the save. It also throws out bulky things (toolboxes, ammunition boxes), so those lie beside the crate. A few foods stack lower without the DLC (`less`). Crates that are empty after switching back are taken away, also out of somebody's hands.

**Ammunition and shells.** A DLC loader doesn't take the ammunition of the ordinary gun, and the DLC's shell rack has 4 slots, the ordinary one 6. What the crew has loaded there meanwhile and the DLC part can't hold goes to cargo when switching back (boxes and shells are too big for a crate, so they lie there loose), `homeless` names it, and the slot is free for what was in it before. The same goes for the fourth slot of a charging dock.

**Pockets from a mod.** If a mod gives clothes or limbs more pockets, nobody can tell from the save whether the DLC thing and the ordinary one both have them. Switching off, ordinary things in such pockets go into a crate on board. Switching back, what the crew has put into them meanwhile goes to cargo and is named, and what was in them before is in them again.

**What the crew puts into its own bags stays in them.** An ordinary thing from the DLC submarine that somebody has put into a toolbox meanwhile comes home in that toolbox, not in its old cabinet. A thing that came with a submarine from a file is not theirs, it leaves with that submarine (see "No profit from switching").

## When the crew changed submarines while the DLC was off
(tested with and without taking the items along, on an ordinary sub, a borrowed one of their own and one from a file, and there and back again)
- The submarine they chose last stays their submarine. Only if it is still the borrowed one, the DLC submarine takes over again. Otherwise it just returns to the list of owned submarines.
- Fitted DLC parts go back into the submarine they came from, if the crew still owns it, also under another name.
- Loose DLC things go back into the container they were in, wherever that container is now.
- If the submarine or the container is gone: crates on the current submarine, and the report lists them under `homeless`.

A submarine to borrow from a file may not have a higher tier than the crew's own. The tier (I, II or III, not to be mixed up with the class) is what the submarine says, or by its price if it says nothing, as in the game. Without this rule everybody would sail the best submarine there is for nothing. One of their own the crew has paid for, so any will do.

## The DLC left on by mistake
The game asks before it loads a switched-off save with the DLC on. If somebody plays it that way, the DLC finds nothing of its own in there and starts from zero. Switching back puts both together:
- Research: what is further along stays. Things in the DLC's swap storage are added up. Of the DLC's own counters the higher number stays, and what is unlocked stays unlocked.
- Missions, shop stock, conditions and animals that are there again come back only once.
- A player who has been away since and still has a DLC thing from that day no longer blocks the way back. A character file only counts as the one from before the switch if somebody in it still has what is parked.
- If the crew has made a place its own outpost meanwhile, that stays as it is now and the report names it (`claimed`). If it was their own outpost before and they have claimed it once more, the first one comes back with all they had built there, and the report names the place (`replaced`). Everywhere else the parked notes of the DLC come back in place of its new ones, with a shortcut opened and an outpost conquered in that time, unless the place has turned into another kind: then the new ones stay, with the shortcut it had.

## The campaign finished while the DLC is off
The game starts every place anew then and counts the round. The switch sees that when the DLC comes back, and does what the DLC does at the end of a campaign: the crew's own outposts are gone except for their shortcut and belong to the side again that had them at first, and the report names them (`ended`). The spread of the Descendants and the opened shortcuts start from the beginning, places that the Descendants had taken over are what they were at first, and places that were theirs at first are theirs again. Events, waiting events and missions of the finished round stay out, so the story can happen again. The research that hangs on the story (`endresearch` in `tables.json`) is open again and the recipes it gave are gone. A save that version 1.2 or older has switched off doesn't say which round it was, there everything comes back as before.

## Saves that version 1.0 or 1.1 has switched off
They still open. Nothing in the game had told those crews which things stand in for DLC ones, and version 1.1 brought back everything. So for these saves it stays that way: a DLC thing comes back even if its stand-in was sold (`sold: 'back'`). That works once for each old save, then the new rules hold. The weapon of an arm somebody wears goes back into the arm, and what version 1.1 had put into a crate too high is found where the game threw it. The parcel says which version made it.

## What the base game does with leftovers it doesn't know (read in the source, then tried)
- **It writes the save again as soon as it has loaded it, without a backup.** So an old save with the DLC in it must not be loaded while the DLC is off. The game also goes on without the DLC, and without a question, if a saved mod list that doesn't have it was loaded or if Steam no longer has it installed. Tried on the game's server on December 26: right after loading, before anybody had played, the 6 DLC places had become "None" and 13 DLC missions and the DLC's notes about 128 places were gone.
- Unknown kind of place: becomes "None" with a warning. Unknown faction: none.
- Unknown missions, stock, cargo, event history: silently dropped.
- Unknown job: an error message, and the game gives that person a random one.
- Unknown items, conditions, orders, half-finished recipes, queued events: error messages.
- `pendingswap` naming a DLC item: that item is lost.
- `pendinglocationtypechange` naming a DLC mission: crash while loading.
- An ordinary thing whose container disappears lies on the floor where the container was. In somebody's pockets it disappears with it.
- Three workstations (`chefsworkstation`, `electriciansworkstation`, `securityworkstation`) only have storage with the DLC. What is inside lies beside them without it.
- Kept as they are: campaign variables, `unlockedrecipe`, event log, `exhaustedEventSets`, `PreviousSwapState`, talents, `lifetimestock`.
- Dropped when a DLC save is loaded without the DLC: the campaign attributes `DescendantsSpreadingEnabled`, `PlayerHasOwnedOutpost`, `LastAssignedUniqueId`, `ShortcutsUnlocked`, `DescendantsWorldStepsPerSpreadAttempt`, `DescendantsMaxDistanceFromShortcut`, `DescendantsToAdd`, the sections `ItemSwapStorage` and `ResearchManager`, `PersistentOutpostData` on every place, the save's color in the list. Attributes and sections of the campaign that this tool has never heard of are copied into the parcel as well, and put back if they are gone.

## File format
- `.save` = gzip of: name length (int32), name (UTF-16LE), size (int32), bytes, repeated. `gamesession.xml` has a BOM. Subs are `NAME.sub`, gzipped XML. Characters are in a second file, `NAME_CharacterData.xml`.
- In subs, things lie side by side and containers list numbers: slots separated by commas, stacks by semicolons (`contained="12;13,,14"`). In characters' pockets, things lie inside each other (`<inventory>`), slot in attribute `i`.
- The game may give every part another number whenever it loads a submarine: one after the other, behind those that are taken already. In one test loading and saving alone changed none of 230, and after two trips 206 of 227 had another one. So the tool doesn't rely on numbers: it puts a small label (`hhpark12`) into the `Tags` of the parts it needs to find again. The game keeps extra tags. Labels are removed on the way back. `hhpark12x` means the part had no tags before, `hhpark0` marks things that belong to a borrowed sub. Labels from an earlier switch (a sub that was copied out of such a save) come off first.
- The parcel is JSON, gzipped, as base64 behind `H1:`. `v` is its version, 4 at the moment, so that an old copy of the page refuses it. Version 1 is from before the page was public, version 2 from tool 1.1, version 3 from tool 1.2. All of them still open. A higher one is refused with "made by a newer version". `tool` is the version of the switch that made it. Whose things it holds is noted as a short checksum only (of account, address or name), because the game sends `NAME.save` to everybody who joins.
- Sockets of a device are matched by their order, not by name.
- The game sends `NAME.save` to everybody who joins, and their game refuses it above 50 MiB. That is far away: the sample with nearly every item of the DLC has 392 KB before switching off and 434 KB after.

## Proven so far
On the game's own server code, 1.15.41.0 with Home & Harbor 1.29.6.0. A circle is: DLC off, two trips without it, DLC on, two trips with it. Counted right after switching back. On the later trips the game itself loses and makes things, with or without the switch.

The numbers are DLC things before / after with version 1.3, on December 26, 2026. "Gone" means that the thing standing in for it was thrown away or taken apart, and the report names every one of them. "Offered" means that the crew had another gun put in there: the DLC gun is offered at its mount again for free.

| The crew ... | DLC things |
|---|---|
| has nearly every item of the DLC (310 of 316 kinds), its own outpost, swapped guns, false limbs, DLC crew, a pet, missions, purchases | 550 / 550 |
| is the same once more, DLC guns now installed | 557 / 557 |
| comes from a campaign played in the real game, with four mods | none on board |
| is like the first one, together with the four mods | 554 / 554 |
| wears every robot arm with its weapon drawn, robot legs and new eyes, and is ill | 32 / 32 |
| the same with the crude and damaged arms | 33 / 33 |
| sails the DAV Knuckleduster of the DLC, borrows the Dugong from a file | 641 / 641 |
| sails the DTV Logistical Supremacy of the DLC, borrows its own Typhon 2 | 599 / 599 |
| sails a submarine with a DLC wall and a docked shuttle, borrows the Dugong | 550 / 550 |
| buys another submarine while the DLC is off and takes everything along | 550 / 550 |
| the same, and back to the old one on the second trip | 550 / 550 |
| buys another one, everything stays on the old one | 550 / 550 |
| borrows one from a file, then buys another one and takes everything along | 641 / 641 |
| borrows its own second one, then buys another one | 599 / 599 |
| finishes the campaign with the DLC off | 550 / 550 |
| loads the ordinary guns, racks and charging docks | 557 / 557 |
| the same on its own second submarine, which is full of DLC things itself | 1,135 / 1,135 |
| has clothes and limbs with pockets from a mod, and fills them (three circles) | 550 / 550, 541 / 541, 641 / 641 |
| plays with the DLC left on by mistake | 550 / 550 |
| the same on a borrowed submarine | 641 / 641 |
| **busy:** does about 170 things before each trip without the DLC | 550 / 518, 32 gone |
| busy with robot arms | 32 / 32 |
| busy on a submarine borrowed from a file | 641 / 634, 7 gone |
| busy, with other guns from the shipyard | 550 / 523, 25 gone, 2 offered |
| busy on its own second submarine, with other guns | 1,135 / 1,127, 7 gone, 1 offered |
| busy with the DLC left on by mistake | 550 / 523, 25 gone, 2 offered |

**Busy** means: upgrades bought, people let go and hired, things carried into other containers, dropped, bought, sold, thrown away, fixed somewhere else and taken apart, clothes passed on, wires pulled and laid, all with the game's own functions, half of it with the parts that stand in for DLC ones. Sold is only what the game's own shop would take: no stand-in was ever among it.

- 36 shorter circles with a busy crew from six different saves, DLC back after the second trip, and 24 more on five different submarines borrowed from a file: every thing back or named.
- In all of them every ordinary thing is accounted for as well, and off and straight back on is the very same save for all saves and crews tried.
- More than 10,000 made-up campaigns in Node, with several rounds of off, play and on, judged by a program that does not know this switch.
- The campaign finished with the DLC off was compared with the same one finished with the DLC on: the same places, sides, notes and events.
- Earlier versions: 99 short circles, four chains of two or three circles in a row and twenty more long ones on December 24, 2026.

Only tried on small made-up saves so far: the tier rule, research and storage put together, what became of a place meanwhile (abandoned, another kind, claimed), shops and lockers of an outpost that stands in a second time, and whether the count of ordinary things notices a loss.

Not proven yet: the real game client and other versions of the game or the DLC.

## Known differences that stay
- Guns without ammunition and weaker devices while the DLC is off, see above.
- The first time the DLC goes off, a DLC place becomes a new ordinary outpost. That has six ordinary shops with their usual money, the DLC place has one, and its lockers are full, as at every other ordinary outpost a crew comes to for the first time. Only what they had taken from it before it was the DLC's is not there again.
- Six ordinary foods (Crawler Torso, Mudraptor Exhaust Tube, Endworm Parasite, Hammerhead Spawn Meat, Mantis Roe, Moloch Milk) go up to 32 to a slot of a cabinet and 8 to a pocket only with the DLC, otherwise 4 or 1. Without it the game throws what is too much out of the slot when it loads the save: on the floor, or into a duffel bag if somebody carried it.

## Limits, on purpose
- Multiplayer campaigns only.
- It doesn't unlock anything: without the DLC nobody gets DLC content, and to play the save that is switched back the DLC is needed as usual.
- A DLC gun that the crew has replaced at a shipyard meanwhile is not forced back. It is offered again as an option at that mount. The same goes for one that was only on order, and its loader always goes with the gun. The ordinary gun that only stood in there is not offered: nobody has paid for it.
- The switch doesn't know mods. They can stay on, and their things stay where they are, also what they keep in a place on the map. A mod that needs Home & Harbor itself can't work without it. If a mod only has an extra part for the DLC, that part is gone while the DLC is off. In both cases the game drops what comes from it when it loads the save, for good and with everything in its bags. The switch can't tell which things those are, so the page only says that there are mods and what to do.
- The switch knows the DLC as it was in version 1.29.6.0. Things that a later update adds are not in `tables.json`: they stay in the save when the DLC goes off, the game drops them there, and no check notices it. The save only says which version of the game wrote it, so the page can warn about a newer game but not about a newer DLC. After an update the tables have to be made again first.
