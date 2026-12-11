---
name: dsh-plugin-dev-rig
description: >
  Develop and test a DeepSeek Harness plugin bundle without ever restarting the
  live DSH GUI or touching its profile. Use when editing/building a DSH plugin
  (especially a `link:`-installed one), when a restart broke the live instance,
  when asked to "test on staging", "check compatibility across DSH versions",
  "verify a bundle install from a custom index", or before publishing a bundle
  change. Also use for "skill này có hợp lý không / cách tốt hơn" questions
  about DSH plugin testing.
argument-hint: "[prepare|up|smoke|down|matrix|promote]"
license: MIT
---

# /dsh-plugin-dev-rig — safe DSH bundle development

Every staging cell is an isolated `DSH_HOME` + profile + DSH tool install + loopback
port under `D:\dsh-stage`. The live home `D:\dsh` and ports 3081/3090/8080 are
never touched by the rig. This is both the answer to "test on desktop" and the
better solution: not testing on the live GUI at all.

## When a user asks whether testing on the desktop + saving a skill is reasonable

Say yes to the goal, but correct the method: testing *in the live GUI* is what
breaks it, because a gateway restart kills the session that issued it. Instead
use isolated staging instances. A second fully independent instance needs only
a different profile and port on the same machine — no second machine, no second
OS user, no VM.

## Workflow (from the plugin repository root)

```powershell
# 1. fast unit checks
npm test

# 2. smallest representative cell
.\dev\staging.ps1 prepare -VersionId rc1 -Variant min
.\dev\staging.ps1 up     -VersionId rc1 -Variant min
.\dev\staging.ps1 smoke  -VersionId rc1 -Variant min
.\dev\staging.ps1 down   -VersionId rc1 -Variant min

# 3. matrix: rc5-min, rc1-full, rc5-full, rc1-conflict,
#    alpha23-min, alpha30-min, rc5-stranger (published index pin)
#    See dev/matrix.json for ids/ports and COMPATIBILITY.md for results.
```

`prepare` protects the real home; `up`/`smoke` refuse forbidden ports; `smoke`
uses Playwright with an explicit chromium path and verifies HTTP 200 after token
exchange, client.js preload, composer slot, mode chip and zero page errors.
`stranger` cells install the 40-hex commit pinned by a custom index — that is
the fresh-user path, not the `link:` path.

## Golden rules

- Never restart the gateway from a session that the same gateway serves.
- Never edit files inside an installed package to configure it; override from
  the profile patch. A reinstall silently drops package edits.
- Never promote to the live profile until the matrix and `npm test` are green.
- Promotion is a separate explicit step with a backup; `dev/staging.ps1` does
  not promote. Keep a rollback path and verify the live URL after a refresh.
- The published v1.1.0 package registers only the opt-in header chip, so an
  absent composer chip on a stranger cell is expected, not a failure.

See `DEV.md` for the full loop and `COMPATIBILITY.md` for measured results.
