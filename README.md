# FRONTIER

FRONTIER is a persistent industrial sci-fi exploration prototype. Chart Morrow, outfit Pathfinder, investigate signals, rescue stranded passengers, and build a homebase and trade fleet.

See the [FRONTIER wiki](wiki/Home.md) for gameplay and deployment notes. Open the `wiki` folder as a vault in Obsidian.

## Run locally

Install Docker with Docker Compose, then run this from the repository root.

```sh
docker compose up --build -d
```

Open [FRONTIER](http://127.0.0.1:8140/) and create a local pilot. This setup starts a fresh development world with its own PostgreSQL volume. Only the web service listens on the host, and it binds to loopback. The included database credentials are for this local setup.

If the web port is already in use, set `FRONTIER_PORT` to an available port before starting. If the configured subnet overlaps an existing network, set `FRONTIER_DEV_SUBNET` to an unused private subnet. Stop the services with `docker compose down` to keep your local saves.

## Project layout

- `game/` contains the browser client, procedural generator, and shared game rules.
- `backend/` contains the Node API, PostgreSQL schema, and image definition.
- `compose.yaml` runs the browser client, API, and database together for local testing.
- `nginx.conf` serves the client and forwards API requests.

## Contributing

Start your feature branch from `beta` and open your pull request against `beta`. If you are working from a fork, select `FelgasGT/FRONTIER` as the base repository and `beta` as the base branch. Describe what changed and how you tested it. File issues for bugs or design changes that need discussion before implementation.

[FRONTIER Beta](https://frontier-beta.gruneteufel.com/) deploys pushed commits from `beta` automatically and has its own pilot accounts and saves. Live releases are promoted separately to `main` when the owner approves them.

Changes to the client can be tested after reloading the browser. Rebuild the API when changing shared game rules or backend code. The server verifies the exact bytes of five shared rules files against the saved world's engine signature. Preserve line endings. Changes to those files require a reviewed migration for worlds you want to keep. Use a fresh, separate development database when experimenting with new rules.

The optional cabin recording is supplied separately. The game falls back to synthesized cabin ambience when the recording is unavailable.
