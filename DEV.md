# Safe plugin dev in 4 commands

Test on a **separate instance of the same DSH version** — never restart the live
gateway from a session it serves. `dev/staging.ps1` makes an isolated copy of the
live profile under `D:\dsh-stage` (own `DSH_HOME`, profile, port 3212); `D:\dsh`
and ports 3081/3090/8080 are never touched.

```powershell
# from the repo root
.\dev\staging.ps1 prepare    # mirror live profile + link this plugin
.\dev\staging.ps1 up         # boot copy on 127.0.0.1:3212 (desktop DSH 0.2.2-rc.1)
.\dev\staging.ps1 smoke      # browser checks: 200, client.js, chip, 0 pageerror
.\dev\staging.ps1 down       # stop only this cell
```

`npm test` first for fast unit checks. Logs/token: `D:\dsh-stage\logs\live-copy-*`.
To check the fresh-user path: `... -Variant published` (installs the pinned
published commit; its old header-only picker has no composer chip — expected).
Re-run `prepare` whenever the live profile's bundle list changes. For details see
[COMPATIBILITY.md](COMPATIBILITY.md); for promoting, copy the tested package into
the live profile and restart the gateway **from outside this session**, then
refresh the GUI and check the chip.
