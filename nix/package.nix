{
  lib,
  stdenvNoCC,
  rustPlatform,
  nodejs,
  pnpm,
  fetchPnpmDeps,
  pnpmConfigHook,
  pkg-config,
  aws-lc,
  sqlite,
}:

let
  fs = lib.fileset;
  root = ../.;

  web = stdenvNoCC.mkDerivation (finalAttrs: {
    pname = "weirwood-web";
    version = "0.1.0";

    src = fs.toSource {
      inherit root;
      fileset = fs.unions [
        ../pnpm-workspace.yaml
        ../pnpm-lock.yaml
        ../web
      ];
    };

    nativeBuildInputs = [
      nodejs
      pnpm
      pnpmConfigHook
    ];

    pnpmDeps = fetchPnpmDeps {
      inherit (finalAttrs) pname version src;
      inherit pnpm;
      fetcherVersion = 5;
      hash = "sha256-ukjd8GiZXuzKqfyOPnWSkDYQgaZoprka3ccLYYxS5cc=";
    };

    buildPhase = ''
      runHook preBuild
      pnpm --filter @weirwood/web build
      runHook postBuild
    '';

    installPhase = ''
      runHook preInstall
      cp -r web/dist $out
      runHook postInstall
    '';
  });
in
rustPlatform.buildRustPackage {
  pname = "weirwood";
  version = "0.1.0";

  src = fs.toSource {
    inherit root;
    fileset = fs.unions [
      ../Cargo.toml
      ../Cargo.lock
      ../crates
    ];
  };

  cargoLock.lockFile = ../Cargo.lock;

  nativeBuildInputs = [ pkg-config ];
  buildInputs = [
    aws-lc
    sqlite
  ];

  preBuild = ''
    mkdir -p web
    cp -r ${web} web/dist
  '';

  postInstall = ''
    install -Dm644 crates/weirwood/schema.sql $out/share/weirwood/schema.sql
    install -Dm644 crates/weirwood/weirwood.example.toml $out/share/weirwood/weirwood.example.toml
  '';

  passthru = { inherit web; };

  meta = {
    description = "Self-hosted homelab and network observability";
    homepage = "https://github.com/wereHamster/weirwood";
    mainProgram = "weirwood";
  };
}
