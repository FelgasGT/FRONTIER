# Git and Deployment

The game deploys from the [FRONTIER GitHub repository](https://github.com/FelgasGT/FRONTIER).

| Branch | Deployment |
| --- | --- |
| `beta` | [FRONTIER Beta](https://frontier-beta.gruneteufel.com/) |
| `main` | [FRONTIER live](https://frontier.gruneteufel.com/) |

Make changes on a branch based on `beta` and target pull requests at `beta`. Promote changes to `main` only with the owner's approval. Beta and live have separate pilot accounts and saves.

WinServer2 checks GitHub every ten minutes in the background. The deployed release comes from the exact pushed commit, whether the push came from this chat, another Git client, or a merged pull request.

## Check immediately

After every successful push from the FRONTIER development chat, run **Check FRONTIER Deployments** on the WinServer2 desktop. On that host, the equivalent command is:

```powershell
schtasks.exe /Run /TN "FRONTIER Git Deploy"
```

The check covers both branches. An in-progress check keeps running, and the automatic schedule stays active. Build time still applies.

Check the environment's `/release.json` for the expected commit SHA and `/api/health` for API readiness. For a code rollback, revert the release commit on its branch and push the revert. Changes to persisted world generation may require a reviewed migration.

[[Home]]
