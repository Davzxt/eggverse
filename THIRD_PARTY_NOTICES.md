# Third-party notices

Eggverse is original work. Some features were designed after, or adapted from, the open-source
projects below. Only projects with permissive licenses are used. Nothing from Roblox Corporation
(code, art, icons, sounds, fonts, text or site layout) is part of Eggverse.

## Mercury Core
https://github.com/oldrobloxproyects/MercuryCore · The Unlicense (public domain)

The community features of the website (Flocks, forum, home feed, item and game pages, inventory,
settings and the Crumbs ledger, a log of every Crumbs mint, burn and transfer) follow Mercury Core's
feature set and economy design. The code was written for Eggverse's own stack; no Mercury Core
source files or assets are copied.

## wasmoon and Lua (site/vendor/wasmoon.js, wasmoon.wasm)
https://github.com/ceifa/wasmoon · MIT · Copyright (c) 2023 Gabriel Francisco
https://www.lua.org · MIT · Copyright (c) 1994-2023 Lua.org, PUC-Rio

Lua 5.4 compiled to WebAssembly, version 1.16.0, unchanged. Runs the games' scripts in the worker.

## Rapier (site/vendor/rapier.js)
https://github.com/dimforge/rapier.js · Apache License 2.0 · Copyright Dimforge EURL

The physics of converted games (js/physics.js uses it). @dimforge/rapier3d-compat 0.14.0, minified. The license text is at
https://www.apache.org/licenses/LICENSE-2.0

## Source Sans Pro (site/fonts)
https://github.com/adobe-fonts/source-sans · SIL Open Font License 1.1 · Copyright 2010-2018 Adobe

The in-game text font. The Latin files come unchanged from the @fontsource/source-sans-pro package;
the license is in site/fonts/LICENSE.txt.

## Projects used only as references

These were read for ideas about features and flow. No code from them is in Eggverse:

- Economy-Simulator (MIT / Unlicense): join ticket, trading and inventory flow.
- Retrorium16 (Apache-2.0): route layout of a revival site.
- studio-lite (MIT): how a browser viewer reads place files; its example places were used only to
  test the converter on this machine and are not in the repository.
- rbx-dom pull request 444 (MIT): the layout of Terrain.SmoothGrid. The layout of the older ClusterGridV2 was worked out
  from the data of old public place files, used only to test on this machine; none of them is in the repository.
- rustudio (GPL-3.0): Studio features and workflow.
- RbxJs2016, MegaRbx2016 (AGPL-3.0), 2012-roblox (GPL-3.0), rainway-source (no license file):
  feature lists only.

When code from a permissive project is copied into Eggverse, its license text and copyright line
are added to this file, next to the code it covers.

## Fonts for game GUIs (site/fonts)
Montserrat, Roboto, Roboto Mono, Press Start 2P, Comic Neue, Luckiest Guy, Bangers, Fredoka One, Oswald and Titillium Web,
from the @fontsource packages (Latin files, unchanged). All under the SIL Open Font License 1.1, except Luckiest Guy
(Apache License 2.0). They stand in for the fonts Roblox uses; none of them comes from Roblox.
