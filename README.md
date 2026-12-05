# weirwood

weirwood is a lightweight, self-hosted observability service for homelabs and small networks.
It acts as a central hub that collects health, inventory, and metrics from physical machines, virtual machines, and network equipment such as routers, switches, and access points, and presents them in a simple web UI.
The goal is a single, low-overhead service that gives a clear picture of what is running on the network and how it is doing, without the operational weight of a full monitoring stack.

The repository is a monorepo.
The backend is a Rust workspace under `crates/`, which contains the collector and the HTTP API that serves both the data and the web UI.
The frontend lives in `web/` and is built with Vite, React, TanStack Router, TanStack Query, and StyleX.
Its build output is embedded into the backend binary, so a single process serves everything.
The development environment is defined in `flake.nix`; with `direnv` installed, run `direnv allow` to enter it automatically.

## Installation

The flake exports the daemon, with the web UI embedded, as `packages.<system>.default`, and a NixOS module as `nixosModules.default`.
The module runs weirwood as a systemd service.

```nix
{
  inputs.weirwood.url = "github:wereHamster/weirwood";

  outputs = { nixpkgs, weirwood, ... }: {
    nixosConfigurations.server = nixpkgs.lib.nixosSystem {
      modules = [
        weirwood.nixosModules.default
        {
          services.weirwood = {
            enable = true;
            configFile = "/run/secrets/weirwood.toml";
          };
        }
      ];
    };
  };
}
```

The configuration file is passed to the service as a systemd credential, so it can be a root-owned secret that contains SNMP credentials.
Its `database` must be a path inside `/var/lib/weirwood`, e.g. `/var/lib/weirwood/weirwood.db`, the only directory the service can write to.
The package ships `share/weirwood/weirwood.example.toml` as a starting point.

`nix flake check` runs a NixOS VM test of the module on Linux.

## Local development

The git-ignored `weirwood.toml` and `data/` directory hold a local configuration and database.
A relative `database` path is resolved against the directory of the configuration file.
weirwood creates the database and its tables on startup if they do not exist.

```sh
mkdir -p data
cp crates/weirwood/weirwood.example.toml weirwood.toml
pnpm install
pnpm --dir web build
cargo run -- weirwood.toml
```

In `weirwood.toml`, set `database = "data/weirwood.db"` and list the hosts that expose a node exporter as `[[targets]]`.

Debug builds read `web/dist` from disk on every request, so a running daemon serves the output of the latest `pnpm --dir web build` without a restart.
Release builds embed `web/dist` at compile time, so build the frontend first.
For hot reloading, run `pnpm --dir web dev`, which proxies `/api` to the daemon on port 9215.
Set `WEIRWOOD_API` (e.g. `WEIRWOOD_API=http://server:9215 pnpm --dir web dev`) to develop the UI against a remote daemon.

## Query API

Charts are built from a single endpoint, so new charts need no backend changes.
`GET /api/targets/{id}/query` takes a Prometheus series selector (`selector`, e.g. `node_network_receive_bytes_total{device=~"en.*"}`), an optional per-second `rate=true` for counters, an optional aggregation (`agg=sum|avg|min|max` with `by=label,...`), and a time window (`from`, `to`, `points`).
The chart definitions and derived values live in `web/src/metrics.ts`.
