# Using core.js

`core.js` does all the work. It knows nothing about pages, files or the network: bytes in, bytes out. `tables.json` holds the names it needs. Works in current browsers and in Node 18 or newer. This is about version 1.3 (`tables.version`).

```js
// browser: core.js defines the global function makeSwitch      Node: const makeSwitch = require('./core.js')
const sw = makeSwitch(tables);                           // tables = the parsed tables.json
const input = { save: Uint8Array, chars: Uint8Array };   // NAME.save and NAME_CharacterData.xml

const info = await sw.inspect(input);         // what is this save? changes nothing
const out  = await sw.off(input, { loan });   // DLC out: out.save, out.chars (both Uint8Array), out.report
const diff = await sw.prove(input, out);      // after off(): switched straight back on, is it the very same save? [] means yes, otherwise the names of the files that differ
const back = await sw.on(input, { sold });    // DLC back, same shape. sold is optional, see below
```

All four are asynchronous. With a save of 400 KB each takes half a second to a second, with a bigger one longer, so run them in a worker.

When a result may be handed out: after `off()` if `report.left` is empty and `prove()` gives `[]`, after `on()` if `report.checks` is empty. The page also opens every new save once more with `inspect()`. If one of these is not right, it gives out no file and asks for a bug report.

## inspect
`{ dlc, parked, had, needsLoan, loan, version, newer, when, sub, subs, players, packs, bank, place, seed }`
- `dlc`: the save's mod list contains Home & Harbor. `parked`: it carries parked DLC things.
- What to offer: `parked` is true: only `on()`, also if `dlc` is true (then the save was played with the DLC left on). `parked` false and `dlc` true: only `off()`. Both false: nothing to do, say so. `had`: both are false, but the save still has traces of the DLC: the game has saved it without the DLC, so the DLC things are gone from it. Then name the game's own backups and the old copy.
- `needsLoan`: the submarine the crew sails now is built from walls of the DLC, `off()` needs `loan`. DLC devices alone don't count.
- `subs`: `[{ name, dlc, current, tier }]`, the submarines the crew owns. `dlc`: built from walls of the DLC, so it can't exist without it. `sub`: the current one. `tier`: 1 to 3, in the game "Tier I" to "Tier III": what the submarine says, or by its price if it says nothing (more than 10,000 marks: 2, more than 20,000: 3). A submarine's class is something else.
- `loan`: only when `parked`. `{ from, to }` if a submarine was borrowed: `from` is parked, `to` was borrowed for it (the crew may sail a third one by now, see `sub`). Otherwise null.
- `newer`: the save was made by a newer game version than the tables know. Warn, don't refuse. The version of the DLC is not in the save. If the DLC has things by now that are not in the tables, `off()` leaves them where they are, the game drops them, and neither `left` nor `prove()` notices.
- `when`: seconds since 1970. `place`: name of the current location. `bank`: marks. `packs`: the mod list.
- If only the save is there so far, pass the bytes of `<CharacterData />` as `chars`. Everything but `players` is right then.

## loan
Only for crews with `needsLoan`. Either a submarine they already own that is not from the DLC: `{ name: 'Typhon2' }`, or a `.sub` file from their own game folder: `{ name: 'Dugong', data: Uint8Array }` (Steam: `steamapps/common/Barotrauma/Content/Submarines`). With `data` the name inside the file counts, not the one you give. Without `loan`, `off()` throws code `loan`, with `error.sub` and `error.own` (names of suitable own submarines).

One from a file must not have a higher tier than the crew's own submarine. If it has, the code is `notsub` and `error.tier` is the highest tier that is allowed. For one of their own any tier will do.

## Report of off()
| Field | Meaning |
|---|---|
| `places` | `[{ name, type, i }]` DLC places that are ordinary outposts for now. `PlayerOutpost` is an outpost the crew owns |
| `stands` | `[{ id, to, where }]` DLC part and the vanilla part standing in for it. `where`: `sub` (in a container on board), `fitted` (on board and in no container) or a person's name |
| `parked` | `[{ id, where, inside }]` DLC things packed away. `where`: `fitted` (built in), `sub` (anywhere else on board) or a person's name. `inside` = how many more things were in it, missing for what somebody carries |
| `missions`, `cargo`, `conditions`, `creatures`, `hires`, `wires` | mission ids, number of bought things on their way, number of conditions, number of animals, number of the DLC's people who are hired but have not come on board yet, number of ordinary wires packed with the DLC parts they connected |
| `crated` | number of ordinary things that lay where the vanilla part has no room for them (in DLC storage, in a limb, in a pocket from a mod). They are in a crate where cargo is delivered for now, or beside it if they are too big for a crate |
| `jobs` | `[{ who, from, to }]` |
| `subs` | `[{ name, how: 'parked' }]` or `[{ name, how: 'loan', to, crates, moved, left }]`. `left`: from a file only, so many things that lay about in it stayed out |
| `parcel` | size of the parcel in characters |
| `state` | the same facts as `inspect()`, for the new save, without `loan` |
| `left` | must be empty. If not, don't offer the download and ask for a bug report |
| `mods` | how many mods are in the save's list besides the game and the DLC. What a mod only brings along with the DLC is lost, and nobody can tell from the save which things those are, so say it |
| `notes` | always empty, not used |

Worth telling the crew, all of it in `stands`:
- `cuttinglaserloader`, `swarmlauncherloader`, `thalescannonloader`: the Pulse Laser, Coilgun or Railgun that stands there now has no ammunition.
- `descendantbattery`, `descendantshuttlebattery`, `descendantsupercapacitor`: the ordinary one holds less power. The batteries also give less, the supercapacitor doesn't.
- everything somebody could throw away or lose, see "Sold stand-ins" in `HOW_IT_WORKS.md`. No shop takes it: it is worn to 89 percent, and the real condition comes back.

## Report of on()
| Field | Meaning |
|---|---|
| `back`, `stands`, `places` | how many parked things, stood-in parts and places are back. `stands` counts the traded ones too |
| `homeless` | ids of things that are in crates where cargo is delivered, or beside them if they are too big: DLC things whose old place is gone or full, what was in a DLC thing that is sold now, and ordinary things that lay in a stand-in where the DLC part can't hold them (ammunition of the ordinary gun, shells number 5 and 6 of a rack, what was in a pocket from a mod) |
| `crates` | how many crates that took. 0 if all of it was too big for one (ammunition boxes and shells always are), missing if nothing is homeless |
| `traded` | `[{ id, as }]`: the stand-in of `id` was gone, but the crew had another ordinary thing of the kind `as`. That one has become the DLC thing |
| `lost` | `[{ id, how }]`, see below |
| `subs` | `[{ name, how: 'back', to, moved, crates, current }]`: `to` = the borrowed one, `moved` = things that came home, `crates` = crates for those without an old place, `current` false: the crew sails another one by now, this one is only back in the list. `returned`, only for one from a file and if there is something to say: so many things that came with it went back out of pockets, bags and other submarines. `stripped`, likewise: so many of its own parts are gone, sold or taken apart (parts with sockets that can be taken off the wall). A DLC submarine that was not in use has only `name` and `how`. `was` = its old name, if somebody has taken that meanwhile |
| `dropped` | ids of missions that are gone: ordinary ones the DLC does not have, DLC ones in an outpost that has turned into something for which the game clears missions, and those of an abandoned outpost where the DLC place is back now |
| `changed` | how many ordinary places have turned into another kind meanwhile. The DLC's goods and animals start anew there. Places the crew has made its own are not in it |
| `claimed` | names of places that the crew has made its own outpost since. Can only happen if they played with the DLC left on. These places stay as they are now |
| `replaced` | names of the crew's own outposts that it has claimed once more since, also only with the DLC left on. The first one is back, with all they had built there |
| `ended` | names of the crew's own outposts that are gone because the crew has finished the campaign meanwhile. The DLC takes them away then as well |
| `older` | true: the same thing is in the character file and on board, so one of the two files is probably from another save of this campaign |
| `wires` | how many loose wires that were left hanging are gone |
| `fresh` | true: nobody played in between, the save is exactly the old one again |
| `state` | as in `off()` |
| `checks` | must be empty. If not, don't offer the download. The switch looks at its own result: every number once, every link and wire points at something, nothing in two places, no label left. And it counts the crew's ordinary things before and after: `lost: ID` means that one would have disappeared |

`lost`, by `how`:
- `sold`: the stand-in was sold, used up or lost, so the DLC thing stays away as well.
- `shipyard`: the crew had that gun or device replaced meanwhile. It is offered again at that mount for free.
- `part`: belongs to such a gun (its loader, its periscope), or was in stock or on order at a mount that is gone.
- `borrowed`: an ordinary part that the crew had built into the borrowed submarine and nobody can carry, or a gun it had on order there. It went away with it. With the id `paid repairs`: repairs somebody had paid for on a submarine borrowed from a file, which the game had not carried out yet.
- `cage`: a caught monster whose cage is not on the submarine the crew sails now. It would stand loose on board, so it stays out.
- `person`: a DLC job, condition or order of somebody who is gone, or whose player has a new character now. `who` is the name.

`tables.label[id]` gives the English name of an item id. Besides `report`, the results of `off()` and `on()` also hold `parcel`, the parked things as an object, for tests and for the page's note about marked things.

## sold
What happens to a DLC thing whose vanilla stand-in the crew has sold, used up or lost while the DLC was off.
- `'stay'`: it stays away as well, `lost` names it (`how: 'sold'`), and what the DLC has built into it is gone with it. So nobody can sell the stand-in and keep the DLC thing. If the crew has another ordinary thing of that kind, on board or in the players' hands, bags or pockets, that one becomes the DLC thing (`traded`).
- `'back'`: it comes back all the same, a button on its wall, anything else in a crate.
- Without the option: `'stay'`. Only saves that version 1.0 or 1.1 of the tool has switched off get `'back'`: nothing in the game had told those crews that a thing stood in for one of the DLC. The parcel says which version made it.

Built-in devices come back in any case, nobody can sell those. The page doesn't pass the option.

## tables.json
Ids as the game writes them, compare them without regard to capital letters. Pairs are always the DLC part first, then the vanilla one.

| Field | Meaning |
|---|---|
| `version`, `game`, `dlc` | version of this tool, and the versions of the game and the DLC the lists come from |
| `names`, `tag`, `accent` | the DLC's names in a list of mods, the label, the color a DLC save has in the game's list |
| `items`, `walls`, `places`, `factions`, `missions`, `events`, `conditions`, `orders`, `npcsets`, `creatures`, `parts`, `jobs` | what only exists with the DLC. `parts` are components of items. `jobs` also says which vanilla job stands in |
| `goneevents`, `gonemissions` | the other way round: events that only exist without the DLC, and missions the DLC has emptied |
| `campaign`, `sections`, `placedata` | what the DLC writes into a campaign (attributes, sections) and into every place |
| `standplace`, `nameformat` | the kind of place that stands in for a DLC place, and which of its name patterns to use |
| `fixed` | DLC items that are fitted or can be fixed to a wall |
| `store` | DLC storage without a stand-in: the ordinary things in it go into a crate |
| `always` | what the game itself puts into a thing: the weapon in an arm |
| `heap` | how many of a kind go into one slot of a crate, for kinds where that is fewer than 8 and fewer than in a cabinet |
| `less` | ordinary things that stack higher only with the DLC (6 foods): how many go into one slot of a crate without it |
| `rows` | containers whose slots differ, a toolbox or a gun with a light for example: how many slots of each kind, one kind after the other. A thing whose slot is taken only goes into another slot of the same kind |
| `renamed` | ordinary items that have another name since an earlier version of the tables, old name first. Empty at the moment |
| `endresearch` | research that the DLC resets when a campaign is finished, each with the recipes it gives |
| `healed` | conditions that the end of a campaign heals: all of the DLC's but the one that does somebody good |
| `stay` | what the game leaves behind when a crew changes submarines. Not used, the switch takes it along |
| `label` | English names |
| `also` | ordinary things that somebody can carry or that can be fixed to a wall and are not under `label`. Together: every ordinary thing that is not built in |
| `stand` | the stand-ins, by the id of the DLC item, see below |

In `stand`, `to` is the vanilla item. `tags`: the vanilla cabinet's own tags, which the game puts in front of what a crew has set it for. `worn`: clothes or a limb. `flat`: no picture of its own for the inventory. `swap`: can be replaced at a shipyard. `tall`: can have any length. `size`, `scale` and `origin` (the point the game lines swapped devices up by) say where it goes. `pins`: the sockets of the vanilla part in order, if the two differ there. `caps`: how many slots each container has. `shut`: for each container, the slots of the DLC part that don't take what the vanilla one has there. `need`: lines about required items that only the DLC part has. `make_tables.py` keeps stand-ins of earlier tables, also of things that a later DLC no longer has, so that old parcels still open. `set`: for each component (`Turret#0`, empty for the thing itself) the settings whose defaults differ. `null` means that the vanilla part has no such setting or no such component.

## Not finished
- A character file from another campaign is accepted, because it holds nothing that names the campaign. Refused are a file that is no character file at all (`notchars`), one from the same campaign with the DLC switched the other way round, and one from another round if somebody carries a label of this tool on the wrong kind of thing (both `mixed`).
- `on(input, { old })` is meant for a save that was opened without the DLC and has no parcel: `old` = the last save with the DLC. Only tried in small tests, never on the game's server. Don't offer it. Its error code is `othermap`.

## Errors
Every error has a `code` and a `message` that can be shown as it is.

| Code | Meaning |
|---|---|
| `notsave` | not a Barotrauma campaign save |
| `damaged`, `xml` | the save is cut off or damaged, or its content can't be read: also an impossible slot number, or things nested more than 500 deep |
| `big` | unpacks to more than 512 MB, the game stops there too. The save, all its submarines together, or the submarine to borrow. Also more than 5,000 files or 3 million parts |
| `single`, `notcampaign` | a single-player campaign; no multiplayer campaign in it, or one without a map or records |
| `nosub` | `on()`: there is no submarine in the save |
| `notchars` | about the character file: damaged, or something else |
| `mixed` | the two files don't belong together, the message says why. If a mod is to blame, the message names the thing and says to put it down, save and try again |
| `nodlc`, `already` | `off()`: the DLC is not on in this save; it carries parked things already |
| `on`, `noparcel` | `on()`: nothing is parked in it and the DLC is on; nothing is parked in it and the DLC is off |
| `parcel` | the parked data is damaged, or a newer version of this tool has made it. Also from `inspect()` |
| `loan` | `off()` needs a submarine to borrow. Has `sub` and `own` |
| `loandlc`, `notsub` | about the submarine to borrow: it is from the DLC as well; the crew can't use it, the message says why. Has `tier` if the tier was too high |
| `full` | the submarine has too many parts to add more |
| `othermap` | only with `old`: the two saves are from different campaigns |
| `internal` | a bug in the tool. `why` holds the original error for the bug report |

## File names
The game finds the character file by name only: `NAME.save` belongs to `NAME_CharacterData.xml`. Both new files must get the same new name, and never the name of the old save.
