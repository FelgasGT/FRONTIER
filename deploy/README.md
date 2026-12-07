# Deploying FRONTIER

Push game changes to `beta` for Beta, or to `main` for live. WinServer2 checks
both branches every ten minutes without opening a console window. It builds the frontend and API from the exact commit
and checks the running web app, API health and `/release.json` before recording
the release. Put changes on the branch that should receive them. A Git revert
followed by a push is the normal way to roll back released code.

On WinServer2, open **Check FRONTIER Deployments** on the desktop to check both
branches immediately. If a check is already running, it continues. The task
keeps its normal scheduled checks. Run it immediately after every successful push from the FRONTIER development chat.

The host installs `deploy/pull.py` and runs it against a local JSON settings
file containing the repository URL and a `branches` map for `beta` and `main`.
Each branch lists its `compose` path, an optional `ambient` audio file outside
Git and `containers` names for `web`, `api` and `db`. Compose credentials,
database volumes and the private ambience file stay on the host. The generated
Compose overrides live alongside the settings file and must be included if
recreating a stack by hand. Normal container restarts reuse the deployed images.

An engine signature change is accepted automatically when the old and new code
produce the same records for materialized systems. Intentional changes to
existing records or the catalogue version need a reviewed world migration before
the new API can start. Do not remove the engine signature check or restore older
pilot data to roll back code.
