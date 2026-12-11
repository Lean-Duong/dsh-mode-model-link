# Compatibility matrix — dsh-model-per-mode

Measured with the isolated staging rig in `dev/` (separate `DSH_HOME`, DSH
tool install and port per cell; the live `D:\dsh` home was never modified).
Run `dev/staging.ps1 prepare|up|smoke|down` to reproduce; ports are assigned in
`dev/matrix.json` and guarded against the real instance ports.

| Cell | DSH | Plugin source | Other bundles | Result |
| --- | --- | --- | --- | --- |
| rc1-min | 0.2.2-rc.1 | local `link:` (dev) | base + web-app | PASS — boot, client.js preload, composer slot, mode chip, no pageerror |
| rc1-full | 0.2.2-rc.1 | local `link:` (dev) | full live-profile mirror | PASS — same checks |
| rc1-conflict | 0.2.2-rc.1 | local `link:` (dev) | full mirror + claude-style + design-studio | PASS — same checks |
| rc5-min | 0.2.2-rc.5 | local `link:` (dev) | base + web-app | PASS — same checks |
| rc5-full | 0.2.2-rc.5 | local `link:` (dev) | full live-profile mirror | PASS — same checks |
| alpha23-min | 0.2.3-alpha.4 | local `link:` (dev) | base + web-app | PASS — same checks (outside declared `engines.dsh`, still works) |
| alpha30-min | 0.3.0-alpha.1 | local `link:` (dev) | base + web-app | PASS — same checks (outside declared range; pnpm warns, runtime unaffected) |
| rc5-stranger | 0.2.2-rc.5 | published v1.1.0 from index (40-hex commit pin) | base + web-app | PASS — boot/preload/no pageerror; old package uses header-only picker, so no composer chip is expected on this cell |

`npm test`: all checks passed (named/legacy configs, every `/mode` verb, pin and
reset writes, plan/build observer, JSON routes, client slots, label selectors,
`chipPlacement`, listener teardown). `node scripts/build-index.mjs --check`:
`index ok`.

Notes:
- The published v1.1.0 bundle registers only the opt-in header slot, so its chip
  is absent on a default host that does not mount that slot. That is expected
  for the stranger cell; the new dev client registers `conversation.input.left`
  (a list slot) and shows the chip without opt-in.
- Out-of-range DSH builds (0.2.3/0.3.0 alphas) were probed for information only;
  supported range stays `>=0.2.2-rc.1 <0.3.0`.
