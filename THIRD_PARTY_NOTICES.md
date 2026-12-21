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

## rbxl-playtest-web (the game client in client/, served at /client/)
https://github.com/zulcoding/rbxl-playtest-web · MIT License · Copyright (c) 2026 Rizky (zulcoding)

The Eggverse Player is built on this project's engine (renderer, physics, Luau runtime, GUI and
Studio code). Its license is kept in client/LICENSE and the notices of its own dependencies
(luau-web, three.js and others) in client/THIRD-PARTY.md. Eggverse changes: three.js r162 with a
WebGL1 path, the 6-part Eggo with an egg head, a place-file converter written for Eggverse
(client/src/eggverse/rbxToBundle.ts), the Yolk Park demo, Eggverse Asset Delivery, the launcher,
English text and older global functions (wait, spawn, delay, tick, Debris) for classic games.

## Projects used only as references

These were read for ideas about features and flow. No code from them is in Eggverse:

- Economy-Simulator (MIT / Unlicense): join ticket, trading and inventory flow.
- Retrorium16 (Apache-2.0): route layout of a revival site.
- studio-lite (MIT): how a browser viewer reads place files; its example places were used only to
  test the converter on this machine and are not in the repository.
- rustudio (GPL-3.0): Studio features and workflow.
- RbxJs2016, MegaRbx2016 (AGPL-3.0), 2012-roblox (GPL-3.0), rainway-source (no license file):
  feature lists only.

When code from a permissive project is copied into Eggverse, its license text and copyright line
are added to this file, next to the code it covers.
