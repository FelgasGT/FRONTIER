# FRONTIER repository instructions

Use `beta` for development and keep `main` for approved live promotions. For Codex game updates, commit, test and push to `beta` by default unless the owner explicitly requests a preview or asks to hold the push. Deploy game changes from GitHub branch commits.

After each successful Git push from this workspace, run **Check FRONTIER Deployments** on WinServer2 immediately. From PowerShell, run `schtasks.exe /Run /TN "FRONTIER Git Deploy"`. Check the pushed branch's `/release.json` and `/api/health` before reporting a deployment.

See [Git and Deployment](wiki/Git%20and%20Deployment.md) for branch URLs and the release workflow.
