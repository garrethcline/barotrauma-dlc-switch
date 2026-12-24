# The DLC on/off switch: how it works

Turns a multiplayer campaign that uses Home & Harbor into one that people without the DLC can play, and back. Core in `core.js` (plain JavaScript, same code in the browser and in Node), names and numbers in `tables.json`.

## The idea
1. **DLC off:** everything that only exists in the DLC is taken out and packed into one entry of the campaign's own variables (`<Metadata>`, key `campaign.hhpark`). The game keeps entries it doesn't know, and when a crew finishes the campaign it wipes everything except what starts with `campaign.`, so the parcel travels inside the save. Nothing is thrown away and there is no third file to lose.
2. **Play without the DLC.**
3. **DLC on:** the parcel is unpacked on top of whatever the crew did meanwhile. Position on the map, XP, talents, money, sub and items are the newest ones. The DLC's world picks up where it was left.

A save that is switched off and straight back on must come out byte for byte the same (unpacked contents, the gzip layer may differ). The page checks that on the visitor's own file before it offers the download.

**Two ways back.** The parcel holds a checksum of everything around it. If it still fits, nobody touched the save and every step is undone exactly. If not, the save was played: then no old part number is trusted, things are found by their label, or by kind and place, and the newest state wins.

**Before the download** the switch looks at its own result (`checks` in the report): every part number once, every link, wire and container points at something, nothing in two places, no label left.

## What happens to what (DLC off)
| Thing | Without the DLC | When switched back |
|---|---|---|
| Map | same map, same position | same |
| The DLC's 7 kinds of places | ordinary outpost of the side that runs the neighboring places, or the nearest places that belong to anybody. Same name (the game builds names from the kind of place, so the pattern is changed along) | the DLC place as it was, with newer travel notes and ordinary missions |
| What the DLC keeps on ordinary places | parked | back, unless the place turned into another kind meanwhile |
| DLC missions, shop stock, cargo, waiting events | parked | back |
| Fitted DLC devices and guns with a vanilla relative (95 kinds, clothes and limbs included) | the vanilla part in the same place, wires in the vanilla order | the DLC part, with what happened to its stand-in since |
| DLC clothes, false limbs | the vanilla ones, also those that lie about or in a locker. Ordinary things the vanilla one has no room for (a battery in scooter legs) go into a crate on board, whether somebody wears it or not | the DLC ones with what was in them. What is still in that crate goes back in. If the crew has lost or sold the vanilla one, the DLC one is in a crate, with what is still in the switch's crate in it again (see "Sold stand-ins") |
| Other DLC items (weapons, tools, food ...) | parked with everything inside them, ordinary contents such as ammo included | back in their place. If something else lies there by now: in another free slot of the same container, a stack stays together, and if there is none, in a crate where cargo is delivered |
| DLC storage without a vanilla relative (the 10 kinds under `store` in `tables.json`, for example the creature cage or the torpedo storage) | the storage is parked, the ordinary things in it go into a crate on board so the crew can use them. The game throws bulky things (toolboxes, ammunition boxes) out of crates, those lie beside it | back in the storage if nobody has touched them: still in that crate, or still beside it |
| Crew members' DLC jobs | nearest vanilla job | the DLC job |
| DLC conditions and orders | parked, and so is every order about a part that is parked | back, orders are about the same part again. Jobs and conditions belong to one character: they don't go to a player's next one, the report says so |
| A sub built of DLC walls | can't exist without the DLC: the whole sub is parked with every DLC thing that has no vanilla relative, the crew borrows another one. Everything that can be carried moves there in crates, loose DLC clothes and limbs as the vanilla ones, by the game's own rule: nothing fixed, wired, planted or in a circuit box. Only the fire extinguishers come along too, the game would leave them. A borrowed sub gets no free supplies | the DLC sub, moved items back in their places with their wires and links, on the floor where they lay on the floor, new loot in crates. Orders about a part of the borrowed sub are gone |
| A sub borrowed from a file | belongs to the crew for now | leaves the list again. Everything the crew has put on board comes home, even what they fixed to a wall or wired up. What can't be carried (a gun from the shipyard) goes away with it, the report lists it under `lost` |
| Wires on a socket only the DLC part has | hang loose with one end. A wire that would have no end left goes into the parcel with the DLC parts, otherwise the crew's bots would tidy it up | plugged in again if they still hang there with as many ends as before |
| Links between parts (`linked`: loader and gun, cabinets side by side) | links to parked parts are taken out | back |
| Upgrades on swapped parts | taken off, the game puts them on again from the campaign's own book | same |
| Six ordinary missions the DLC replaces with empty ones (`gonemissions`) | can be played | dropped, they would only show an error |

**Sold stand-ins.** Every stand-in is an ordinary thing, so the crew can sell it. The DLC part comes back all the same, and the crew keeps the money: in the game nobody can see which coat stands in for one from the DLC. With `on(input, { sold: 'stay' })` sold is sold, and the report names the part.

**When the crew changed submarines while the DLC was off** (tested with and without taking the items along, on an ordinary sub, a borrowed one of their own and one from a file, and there and back again)
- The submarine they chose last stays their submarine. Only if it is still the borrowed one, the DLC submarine takes over again. Otherwise it just returns to the list of owned submarines.
- Fitted DLC parts go back into the submarine they came from, if the crew still owns it.
- Loose DLC things go back into the container they were in, wherever that container is now.
- If the submarine or the container is gone: crates on the current submarine, and the report lists them under `homeless`.

**What the crew puts into its own bags stays in them.** An ordinary thing from the DLC submarine that somebody has put into a toolbox meanwhile comes home in that toolbox, not in its old cabinet. The same goes for a thing of the borrowed submarine that ended up in the crew's own bag or pocket: they keep it.

## What the base game does with leftovers it doesn't know (read in the source, then tried)
- Unknown kind of place: becomes "None" with a warning. Unknown faction: none.
- Unknown missions, stock, cargo, event history: silently dropped.
- Unknown items, conditions, orders, half-finished recipes, queued events: error messages.
- `pendingswap` naming a DLC item: that item is lost.
- `pendinglocationtypechange` naming a DLC mission: crash while loading.
- An ordinary thing whose container disappears lies on the floor where the container was.
- Three workstations (`chefsworkstation`, `electriciansworkstation`, `securityworkstation`) only have storage with the DLC. What is inside lies beside them without it.
- Kept as they are: campaign variables, `unlockedrecipe`, event log, `exhaustedEventSets`, `PreviousSwapState`, talents, `lifetimestock`.
- Dropped when a DLC save is loaded without the DLC: the campaign attributes `DescendantsSpreadingEnabled`, `PlayerHasOwnedOutpost`, `LastAssignedUniqueId`, `ShortcutsUnlocked`, `DescendantsWorldStepsPerSpreadAttempt`, `DescendantsMaxDistanceFromShortcut`, the sections `ItemSwapStorage` and `ResearchManager`, `PersistentOutpostData` on every place, the save's color in the list.

## File format
- `.save` = gzip of: name length (int32), name (UTF-16LE), size (int32), bytes, repeated. `gamesession.xml` has a BOM. Subs are `NAME.sub`, gzipped XML. Characters are in a second file, `NAME_CharacterData.xml`.
- In subs, things lie side by side and containers list numbers: slots separated by commas, stacks by semicolons (`contained="12;13,,14"`). In characters' pockets, things lie inside each other (`<inventory>`), slot in attribute `i`.
- The game renumbers all parts whenever it saves. So the tool never relies on numbers: it puts a small label (`hhpark12`) into the `Tags` of the parts it needs to find again. The game keeps extra tags. Labels are removed on the way back. `hhpark12x` means the part had no tags before, `hhpark0` marks things that belong to a borrowed sub. Labels from an earlier switch (a sub that was copied out of such a save) come off first.
- The parcel is JSON, gzipped, as base64 behind `H1:`. `v` is its version, 2 at the moment. Version 1 is from before the page was public and still opens. A higher one is refused with "made by a newer version".
- Sockets of a device are matched by their order, not by name.

## Proven so far (game's own server code, December 24)
Circles: DLC off, two trips without it, DLC on, two trips with it. Counted right after switching back. On the later trips the game itself loses and makes things, with or without the switch.

| The crew ... | DLC things before / after |
|---|---|
| one of everything: owned outpost, swapped guns, false limbs, DLC crew, pet, missions, purchases | 550 / 550 |
| the same crew once more, DLC guns now installed | 557 / 557 |
| the save played in the real game, with four mods | none on board |
| one of everything together with the four mods | 554 / 554 |
| sails the DLC's Knuckleduster, borrows the Dugong from a file | 641 / 641 |
| sails the DLC's Logistical Supremacy, borrows its own Typhon 2 | 599 / 599 |
| sails a submarine with a DLC wall and a docked shuttle, borrows the Dugong | 550 / 550 |
| buys another submarine while the DLC is off and takes everything along | 550 / 550 |
| the same, and back to the old one on the second trip | 550 / 550 |
| buys another one, everything stays on the old one | 550 / 550 |
| borrows one from a file, then buys another one and takes everything along | 641 / 641 |
| borrows its own second one, then buys another one | 599 / 599 |
| finishes the campaign with the DLC off | 550 / 550 |
| **busy:** does about 170 things before each trip without the DLC | 550 / 550 |
| busy on a submarine borrowed from a file | 641 / 641 |
| busy, with other guns from the shipyard | 550 / 548, 2 replaced guns are offered at their mounts for free |
| busy on its own second submarine, which is full of DLC things itself, with other guns | 1,135 / 1,134, 1 replaced gun is offered at its mount for free |
| eighteen more circles with a busy crew: ordinary and borrowed submarines, with mods, with a change of submarines, with the end of the campaign, in a second round | all back, replaced guns are offered at their mounts for free |
| **four chains** with a busy crew, on ordinary, borrowed and their own second submarines and with mods: two or three circles in a row, each one starts with the save that was played last, with trips with the DLC in between | all back in all 11 circles, replaced guns are offered at their mounts for free |
| 99 shorter circles with a busy crew, from 24 different saves and with 12 different submarines to borrow or change to, DLC back after the second trip | all back in all 99, replaced guns are offered at their mounts for free |
| forgets to turn the DLC off in the game and plays the copy with the DLC on, then switches back: ordinary, busy and borrowed | 550 / 550, 550 / 549 and 1 replaced gun is offered for free, 641 / 641 |
| two circles converted by the finished page in Chrome instead of Node | 550 / 550 |

**Busy** means: upgrades bought, people let go and hired, things carried into other containers, dropped, bought, sold, fixed somewhere else and taken apart, clothes passed on, wires pulled and laid, all with the game's own functions, half of it with the parts that stand in for DLC ones.

In all of them every ordinary thing is accounted for as well, and off and straight back on is the very same save for all saves and crews tried.

Not proven yet: the real game client and other versions of the game or the DLC.

## Limits, on purpose
- Multiplayer campaigns only in the first version.
- It doesn't unlock anything: without the DLC nobody gets DLC content, and switching back needs the DLC as usual.
- A DLC gun that the crew has replaced at a shipyard meanwhile is not forced back. It is offered again as an option at that mount. The same goes for one that was only on order, and its loader always goes with the gun.
- The switch doesn't know mods. Their things stay where they are, but a mod that needs Home & Harbor itself can't work without it, and the game drops what comes from it when it loads the save.
