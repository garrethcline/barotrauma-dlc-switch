# Using core.js

`core.js` does all the work. It knows nothing about pages, files or the network: bytes in, bytes out. `tables.json` holds the names it needs. Works in current browsers and in Node 18 or newer.

```js
// browser: core.js defines the global function makeSwitch      Node: const makeSwitch = require('./core.js')
const sw = makeSwitch(tables);                      // tables = the parsed tables.json
const input = { save: Uint8Array, chars: Uint8Array };   // NAME.save and NAME_CharacterData.xml

const info = await sw.inspect(input);               // what is this save? changes nothing
const out  = await sw.off(input, { loan });         // DLC out.  out.save, out.chars (both Uint8Array), out.report
const back = await sw.on(input, { sold });          // DLC back. same shape. sold is optional, see below
const diff = await sw.prove(input, out);            // after off(): switched straight back on, is it the very same save? [] means yes
```

Everything is asynchronous. A big save takes 1 to 3 seconds, so run it in a worker.

`sold`: what happens to a DLC thing whose vanilla stand-in the crew has sold, lost or used up while the DLC was off. Without the option it comes back all the same. With `'stay'` it stays away and `lost` names it (`how: 'sold'`).

## inspect
`{ dlc, parked, needsLoan, loan, version, newer, when, sub, subs, players, packs, bank, place, seed }`
- `dlc`: the save's mod list contains Home & Harbor. `parked`: it carries parked DLC things.
- What to offer: `parked` is true: only `on()`. `parked` false and `dlc` true: only `off()`. Both false: nothing to do, say so.
- `needsLoan`: the crew's own submarine is built from DLC parts, `off()` needs `loan`.
- `subs`: `[{ name, dlc, current }]`, the submarines the crew owns. `sub`: the current one.
- `loan`: only when `parked`: `{ from, to }` while a borrowed submarine is in use, else null.
- `newer`: the save was made by a newer game version than the tables know. Warn, don't refuse.
- `when`: seconds since 1970. `place`: name of the current location. `bank`: marks.

## loan
Only for crews with `needsLoan`. Either a submarine they already own that is not from the DLC: `{ name: 'Typhon2' }`, or a `.sub` file from their own game folder: `{ name: 'Dugong', data: Uint8Array }` (Steam: `steamapps/common/Barotrauma/Content/Submarines`). With `data` the name inside the file counts, not the one you give. Without it `off()` throws code `loan`, with `error.sub` and `error.own` (names of suitable own submarines).

## Report of off()
| Field | Meaning |
|---|---|
| `places` | `[{ name, type, i }]` DLC places that are ordinary outposts for now. `PlayerOutpost` is an outpost the crew owns |
| `stands` | `[{ id, to, where }]` DLC part and the vanilla part standing in for it. `where`: `fitted`, `sub`, or a person's name |
| `parked` | `[{ id, where, inside }]` DLC things packed away, `inside` = how many more things were in it |
| `missions`, `cargo`, `conditions`, `creatures`, `wires` | mission ids, number of bought things on their way, number of conditions, number of animals, number of ordinary wires packed with the DLC parts they connected |
| `crated` | number of ordinary things that lay in a DLC cabinet or limb and are in a crate where cargo is delivered for now (beside it if they are too big for a crate) |
| `jobs` | `[{ who, from, to }]` |
| `subs` | `[{ name, how: 'parked' }]` or `[{ name, how: 'loan', to, crates, moved }]` |
| `parcel` | size of the parcel in characters |
| `state` | the same facts as `inspect()`, for the new save |
| `left` | must be empty. If not, don't offer the download and ask for a bug report |

## Report of on()
| Field | Meaning |
|---|---|
| `back`, `stands`, `places` | how many parked things, stood-in parts and places are back |
| `homeless` | ids of things whose old place is gone or full. They are in crates where cargo is delivered (`crates` = how many) |
| `lost` | `[{ id, how }]`: `shipyard` = the crew had that part replaced meanwhile, it is offered again at that mount for free. `part` = belonged to such a part. `borrowed` = an ordinary part that was built into the borrowed submarine and went away with it. `person` = a DLC job or condition of somebody who is gone, or whose player has a new character now, with `who`. `sold` = only with the option `sold: 'stay'` |
| `subs` | `[{ name, how: 'back', to, moved, crates, current }]`, `current` false: the crew sails another one by now, this one is only back in the list |
| `dropped` | ordinary missions the DLC does not have |
| `changed` | places that turned into another kind meanwhile, the DLC starts them afresh |
| `fresh` | true: nobody played in between, the save is exactly the old one again |
| `checks` | must be empty. If not, don't offer the download. The switch looks at its own result: every number once, every link and wire points at something, nothing in two places, no label left |

`tables.label[id]` gives the English name of an item id. Besides `report`, the result also holds `parcel`, the parked things as an object: only for tests.

## Not finished
- A character file from another campaign is accepted, because it holds nothing that names the campaign. Refused are a file that is no character file at all (`notchars`) and one from the same campaign with the DLC switched the other way round (`mixed`).
- `on(input, { old })` is meant for a save that was opened without the DLC and has no parcel: `old` = the last save with the DLC. Only tried in one small test, never on the game's server. Don't offer it. Its error code is `othermap`.

## Errors
`notchars` is always about the character file, `loan`, `loandlc` and `notsub` about the submarine to borrow, the others about the save. Every error has a `code` and a `message` that can be shown as it is: `notsave`, `damaged`, `big` (unpacks to more than 512 MB, the game stops there too), `xml`, `single`, `notcampaign`, `nosub`, `notchars`, `mixed`, `nodlc`, `on`, `noparcel`, `already`, `parcel`, `loan`, `loandlc`, `notsub`, `full`, `othermap`. The code `internal` is a bug in the tool: `why` holds the original error for the bug report.

## File names
The game finds the character file by name only: `NAME.save` belongs to `NAME_CharacterData.xml`. Both new files must get the same new name, and never the name of the old save.
