self:
{
  config,
  lib,
  pkgs,
  ...
}:

let
  cfg = config.services.weirwood;
in
{
  options.services.weirwood = {
    enable = lib.mkEnableOption "weirwood, the homelab and network observability service";

    package = lib.mkOption {
      type = lib.types.package;
      default = self.packages.${pkgs.stdenv.hostPlatform.system}.default;
      defaultText = lib.literalExpression "weirwood.packages.\${pkgs.stdenv.hostPlatform.system}.default";
      description = "The weirwood package to use.";
    };

    configFile = lib.mkOption {
      type = lib.types.path;
      example = "/run/secrets/weirwood.toml";
      description = ''
        Path to the weirwood configuration file.
        It is passed to the service as a systemd credential, so it may be owned by root and contain SNMP credentials.
        A string path is read at runtime; a Nix path literal is copied into the world-readable Nix store.
        Its `database` must be an absolute path, and must equal {option}`services.weirwood.database`.
      '';
    };

    database = lib.mkOption {
      type = lib.types.str;
      default = "/var/lib/weirwood/weirwood.db";
      description = ''
        Path to the SQLite database.
        If it does not exist when the service starts, it is created from the schema shipped with the package.
      '';
    };
  };

  config = lib.mkIf cfg.enable {
    environment.systemPackages = [ cfg.package ];

    systemd.services.weirwood = rec {
      description = "weirwood homelab and network observability";

      wants = [ "network-online.target" ];
      after = wants;
      wantedBy = [ "multi-user.target" ];

      preStart = ''
        if [ ! -e ${lib.escapeShellArg cfg.database} ]; then
          ${lib.getExe' pkgs.sqlite "sqlite3"} ${lib.escapeShellArg cfg.database} \
            < ${cfg.package}/share/weirwood/schema.sql
        fi
      '';

      serviceConfig = {
        ExecStart = "${lib.getExe cfg.package} \${CREDENTIALS_DIRECTORY}/config.toml";
        LoadCredential = "config.toml:${cfg.configFile}";
        Restart = "on-failure";

        DynamicUser = true;
        StateDirectory = "weirwood";
        StateDirectoryMode = "0750";
        WorkingDirectory = "/var/lib/weirwood";

        CapabilityBoundingSet = "";
        LockPersonality = true;
        MemoryDenyWriteExecute = true;
        NoNewPrivileges = true;
        PrivateDevices = true;
        PrivateTmp = true;
        ProtectClock = true;
        ProtectControlGroups = true;
        ProtectHome = true;
        ProtectHostname = true;
        ProtectKernelLogs = true;
        ProtectKernelModules = true;
        ProtectKernelTunables = true;
        ProtectSystem = "strict";
        RestrictAddressFamilies = [
          "AF_INET"
          "AF_INET6"
          "AF_UNIX"
        ];
        RestrictNamespaces = true;
        RestrictRealtime = true;
        SystemCallArchitectures = "native";
        SystemCallFilter = [
          "@system-service"
          "~@privileged"
        ];
        UMask = "0027";
      };
    };
  };
}
