# weirwood

weirwood is a lightweight, self-hosted observability service for homelabs and small networks.
It acts as a central hub that collects health, inventory, and metrics from physical machines, virtual machines, and network equipment such as routers, switches, and access points, and presents them in a simple web UI.
The goal is a single, low-overhead service that gives a clear picture of what is running on the network and how it is doing, without the operational weight of a full monitoring stack.

The repository is a monorepo.
The backend is a Rust workspace under `crates/`, which contains the collector and the HTTP API that serves both the data and the web UI.
The frontend will live in `web/` and be built with Vite, React, and TanStack Router.
The development environment is defined in `flake.nix`; with `direnv` installed, run `direnv allow` to enter it automatically.

## Local development

The git-ignored `weirwood.toml` and `data/` directory hold a local configuration and database.
A relative `database` path is resolved against the directory of the configuration file.

```sh
mkdir -p data
sqlite3 data/weirwood.db < crates/weirwood/schema.sql
cp crates/weirwood/weirwood.example.toml weirwood.toml
cargo run -- weirwood.toml
```

In `weirwood.toml`, set `database = "data/weirwood.db"` and list the hosts that expose a node exporter as `[[targets]]`.
