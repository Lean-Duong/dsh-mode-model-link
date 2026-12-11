# Compatibility — dsh-model-per-mode

The safe test is an isolated instance of the **same version as live**
(0.2.2-rc.1, mirrored profile), not an older one. Reproduce with
`dev/staging.ps1 prepare|up|smoke|down` (see [DEV.md](DEV.md)).

| Cell | DSH | Plugin source | Result |
| --- | --- | --- | --- |
| live-copy | 0.2.2-rc.1 (desktop CLI, live profile mirrored) | local `link:` (dev) | PASS — boot, client.js preload, composer slot, labelled chip, 0 pageerror |
| live-published | 0.2.2-rc.5 | published v1.1.0 from custom index (40-hex pin) | PASS — boot/preload/no pageerror; old package has header-only picker, no composer chip expected |

`npm test`: all checks passed. `node scripts/build-index.mjs --check`: `index ok`.

Earlier exploration probed 0.2.2-rc.1/rc.5 with min/full/conflict bundle mixes and
0.2.3-alpha.4 / 0.3.0-alpha.1; all booted with the dev client. That information
is historical: supported range remains `>=0.2.2-rc.1 <0.3.0`, and a simple plugin
needs only the same-version copy above for routine changes.
