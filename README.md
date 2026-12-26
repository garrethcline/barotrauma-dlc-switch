# Barotrauma DLC switch

**Open it here: https://garrethcline.github.io/barotrauma-dlc-switch/**

Some of my crew have Home & Harbor and some don't. With this page we can play the same multiplayer campaign anyway: it makes a copy of the save that runs without the DLC, and later it puts the DLC back. What you do in between stays, with the few exceptions named below.

Unofficial fan tool, not affiliated with the developers of Barotrauma.

## How it goes
1. Save and quit. Load your campaign on the page: it tells you which folder it is in, and you can also drag that whole folder onto it.
2. Download the two new files and move them next to the old ones, not into a subfolder. The page doesn't change the old save.
3. Open Extra Content in the main menu and turn the DLC off (Disable, then Apply). Host and load the new save. The others join as usual and need no files.
4. When everybody has the DLC, drop the newest pair in again and the page puts it back.

A rented server has no main menu, and the setting in your own game doesn't count there. Get the two files from the server and put the new ones into the same folder. The DLC is an entry in the server's `config_player.xml`: `<package path="DLC/Home &amp; Harbor/filelist.xml" />`, between `<regularpackages>` and `</regularpackages>`, often on two lines. Take the entry out to turn the DLC off, put it back to turn it on, and restart the server.

**Don't load the old save in the game while the DLC is off.** The game would save over it and the DLC outposts in it would be gone. The same goes for every other campaign with the DLC, single-player ones too: the game doesn't ask. It can also turn the DLC off by itself: with a saved mod list that was made without it, after a crash while loading, or when you close the game in the lobby of a host who plays without it. So look at Extra Content before you open a campaign with the DLC, and tell friends who own it too.

Your files never leave your computer. All the work happens in your browser, and the page tells the browser to block every connection. You can also download `index.html` and use it offline.

## Where the DLC things go
- Devices, guns and clothes that have an ordinary counterpart turn into it for the time being, in the same place and with the same wires. The guns are empty then, so load ordinary ammunition. Wires that hang loose for now belong to a DLC part: leave them where they are.
- Everything else (weapons, tools, missions, animals, your own outpost) is packed inside the save itself, so there is no third file to look after.
- If your submarine is from the DLC, you borrow an ordinary one. If you take it from the game folder, its tier can't be higher than that of your own, and a gun you buy for it goes away with it. So does everything that came with it, also out of your bags. Your things move over in crates and come home again later.

The long version is in [docs/HOW_IT_WORKS.md](docs/HOW_IT_WORKS.md).

## Before you start
- The developers have announced guest slots for a patch in mid-January 2027. If the host owns the DLC, one player without it can join on a server for up to 4 players, two on one for 5 to 8, and three from 9 players on. Until then, and if more of you don't have it, this page does the job.
- To put the DLC back, the host needs Home & Harbor. Nobody gets DLC content they don't own.
- It only works with multiplayer campaigns.
- Things in your inventory that say "DLC not installed" stand in for DLC things. Most of them are orange. Shops don't buy them. Don't throw them away or take them apart: what is gone stays gone. The DLC things come back as good as they were.
- Mods can stay on. Save your mod list in the game first: loading it when you switch back puts the DLC in its old place. A mod that needs Home & Harbor can't stay on. If a mod has an extra part just for the DLC, everything from that part is gone for good once the DLC is off, so empty such bags and lockers first.
- It was made for Barotrauma 1.15.41.0 and Home & Harbor 1.29.6.0. If your save comes from a newer version of the game, the page says so. It doesn't know what a later update adds to the DLC. Such things would be lost, so wait until this page is updated too.
- It was tested on the game's own server code, with saves that hold nearly every item the DLC adds. Nobody has played a switched save in the real game yet, so keep your old one.

## Something went wrong?
[Open an issue](https://github.com/garrethcline/barotrauma-dlc-switch/issues) and paste the text the page gives you. Don't attach your save, it has the names and Steam numbers of your crew in it.

## The code
`src/core.js` does the converting, see [docs/API.md](docs/API.md). `src/tables.json` holds the names it needs, `src/page.html` is the page, and `node src/build.js src index.html` puts them into one file. The tests aren't in here, most of them need the game's own files.

MIT license.
