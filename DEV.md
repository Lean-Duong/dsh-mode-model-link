# Safe local development without restarting the live DSH

The live GUI runs from `D:\dsh` on port 8080. Editing a `link:`-installed plugin
is live, but restarting the gateway from a session it serves kills that session.
The rig in `dev/` avoids both problems: each test instance is a separate
`DSH_HOME`, profile, DSH tool install, and loopback port.

## One cell

```powershell
# from this repo
.\dev\staging.ps1 prepare -VersionId rc1 -Variant min   # creates home + profile
.\dev\staging.ps1 up     -VersionId rc1 -Variant min   # boots on port 3201
.\dev\staging.ps1 smoke  -VersionId rc1 -Variant min   # browser + DOM checks
.\dev\staging.ps1 down   -VersionId rc1 -Variant min   # stops only that port
```

`prepare` refuses to touch `D:\dsh`, and `up`/`smoke` refuse to use ports 3081,
3090, 8080. Tokens and logs land in `D:\dsh-stage\logs\<key>-<port>.*`.
`dev/matrix.json` defines versions (`rc1`, `rc5`, `alpha23`, `alpha30`), variants
(`min`, `full`, `conflict`, `stranger`) and ports. Run `npm test` in the repo
root for the fast unit-level checks before booting anything.

## Workflow

1. Make the source change in this repo; every staged cell with a `link:` spec
   picks it up on next boot (client.js is loaded fresh on page load).
2. Boot/smoke the smallest representative cell first (`rc1-min`).
3. Repeat on `rc5-min`, a full-profile cell, a conflict cell, and one
   published-package (`stranger`) cell. The stranger cell installs the pinned
   commit from a custom index, so it proves a fresh user's install path.
4. Record results in `COMPATIBILITY.md`. Promote to the live profile only with
   the explicit promote script/backup flow, and never restart the gateway from
   a session running on the gateway being restarted.

Custom index for branch testing:
`https://raw.githubusercontent.com/Lean-Duong/dsh-model-per-mode/flash/mode-picker-ux/index.json`
(the index is rewritten by `node scripts/build-index.mjs` after each publish
commit, pointing at that commit's 40-hex SHA).
