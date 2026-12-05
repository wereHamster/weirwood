self:
{ pkgs, ... }:

pkgs.testers.runNixOSTest {
  name = "weirwood";

  nodes.machine = {
    imports = [ self.nixosModules.default ];

    services.prometheus.exporters.node.enable = true;

    services.weirwood = {
      enable = true;
      configFile = pkgs.writeText "weirwood.toml" ''
        database = "/var/lib/weirwood/weirwood.db"
        listen = "127.0.0.1:8080"

        [scrape]
        interval_secs = 2
        timeout_secs = 1

        [[targets]]
        name = "machine"
        kind = "host"
        url = "http://127.0.0.1:9100/metrics"
      '';
    };
  };

  testScript = ''
    machine.wait_for_unit("weirwood.service")
    machine.wait_for_open_port(8080)
    machine.succeed("curl -sf http://127.0.0.1:8080/ | grep -q '<div id=\"root\">'")
    machine.wait_until_succeeds(
        "curl -sf http://127.0.0.1:8080/api/targets | grep -q '\"name\":\"machine\"'"
    )
    machine.wait_until_succeeds(
        "id=$(curl -sf http://127.0.0.1:8080/api/targets | ${pkgs.jq}/bin/jq -r '.[0].id'); "
        + "curl -sf \"http://127.0.0.1:8080/api/targets/$id/query?selector=up\" | grep -q '1.0'"
    )
    machine.systemctl("restart weirwood.service")
    machine.wait_for_unit("weirwood.service")
  '';
}
