# AgentHub

A small web app (PWA) to create and manage projects, each backed by a git repo and a GitHub repository, driven by the `claude` and `codex` CLIs. It runs as a docker-compose stack on a VM and is reachable only through Twingate: no ports are published.

## Prerequisites on the VM

- Docker with the compose plugin.
- `claude` and `codex` logged in on the host (run each once). `~/.claude`, `~/.claude.json` and `~/.codex` are mounted into the container. If `~/.claude.json` is absent, run `claude` once to log in first, or the mount will fail.
- A GitHub fine-grained PAT with repo create/push on your account.
- A Twingate account with a Remote Network.

## Setup

```sh
git clone <this repo> && cd agenthub
cp .env.example .env
```

Edit `.env`:

- `HOST_UID=$(id -u)`, `HOST_GID=$(id -g)`, `HOST_HOME=$HOME` (write the values, not the commands).
- `AUTH_PASSWORD_HASH`: run `pnpm --filter @agenthub/server hash-password`, or without local Node: `docker compose run --rm agenthub pnpm --filter @agenthub/server hash-password`. Put the output in single quotes.
- `SESSION_SECRET`: `openssl rand -hex 32`.
- `GH_TOKEN` (the PAT) and `GITHUB_OWNER` (your GitHub user).
- `TWINGATE_NETWORK`, `TWINGATE_ACCESS_TOKEN`, `TWINGATE_REFRESH_TOKEN`: from the Twingate admin console.

## Twingate

1. In the admin console, create a Connector in your Remote Network and generate tokens; put them in `.env`.
2. Create a Resource with address `agenthub` and a TCP 3000 restriction, and assign it to your group.
3. With the Twingate client on, open `http://agenthub:3000`. The connector reaches the app by its compose network alias `agenthub`.

## Run

```sh
docker compose up -d --build   # start / update after git pull
docker compose logs -f         # logs
docker compose down            # stop
```

## Verify

- No published ports: `docker compose ps` shows no port mappings and `ss -tlnp` shows nothing listening on 3000 on the host.
- Log in with your password, then create a project.
- Install the PWA from the phone browser menu ("Add to Home screen").
- Static check of the compose file: `bash scripts/check-compose.sh`.

## Development

```sh
pnpm install
pnpm --filter @agenthub/server dev   # needs a .env (or exported vars)
pnpm --filter @agenthub/web dev
pnpm test
```
