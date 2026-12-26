# Barotrauma DLC switch

**Open it here: https://garrethcline.github.io/barotrauma-dlc-switch/**

Some of my crew have Home & Harbor and some don't. With this page we can play the same multiplayer campaign anyway: it makes a copy of the save that runs without the DLC, and later it puts the DLC back. What you do in between stays, and nothing from the DLC is lost.

Unofficial fan tool, not affiliated with the developers of Barotrauma.

## How it goes
1. Save and quit. Load your campaign on the page: it tells you which folder it is in, and you can also drag that whole folder onto it.
2. Download the two new files and move them next to the old ones, not into a subfolder. The old save stays as it is.
3. Turn the DLC off in the main menu, host, and load the new save. The others join as usual and need no files.
4. When everybody has the DLC, drop the newest pair in again and the page puts it back.

Your files never leave your computer. All the work happens in your browser, and the page tells the browser to block every connection. You can also download `index.html` and use it offline.

## Where the DLC things go
- Devices, guns and clothes that have an ordinary counterpart turn into it for the time being, in the same place and with the same wires.
- Everything else (weapons, tools, missions, animals, your own outpost) is packed inside the save itself, so there is no third file to look after.
- If your submarine is from the DLC, you borrow an ordinary one. Your things move over in crates and come home again later.

The long version is in [docs/HOW_IT_WORKS.md](docs/HOW_IT_WORKS.md).

## Before you start
- To put the DLC back, the host needs Home & Harbor. Nobody gets DLC content they don't own.
- It only works with multiplayer campaigns.
- Mods can stay on. The exception is a mod that needs Home & Harbor itself: without the DLC the game drops what comes from it, so don't switch a campaign that uses one.
- It was made for Barotrauma 1.15.41.0 and Home & Harbor 1.29.6.0. If your save is newer, the page says so.
- It was tested on the game's own server code, with saves that hold one of everything the DLC adds. Nobody has played a switched save in the real game yet, so keep your old one.

## Something went wrong?
[Open an issue](https://github.com/garrethcline/barotrauma-dlc-switch/issues) and paste the text the page gives you. Don't attach your save, it has the names and Steam numbers of your crew in it.

## The code
`src/core.js` does the converting, see [docs/API.md](docs/API.md). `src/tables.json` holds the names it needs, `src/page.html` is the page, and `node src/build.js src index.html` puts them into one file. The tests need the game's own files, so they aren't in here.

MIT license.
