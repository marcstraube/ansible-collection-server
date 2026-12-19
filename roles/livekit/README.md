# marcstraube.server.livekit

Installs and configures [LiveKit](https://livekit.io/), a self-hosted
WebRTC media server (SFU) for audio and video calls, with its embedded TURN
server.

## Description

LiveKit forwards the audio and video of every participant of a room to the
others. Applications such as Element Call (Matrix calls through
lk-jwt-service) or modules of Foundry Virtual Tabletop create rooms through
the server API and hand their users access tokens signed with an API key of
the server. LiveKit ships no distribution packages, so the role installs:

- `binary` (default, every platform): the release archive of
  `livekit_version` for the host architecture (x86_64 or aarch64), checked
  against the SHA-256 checksum of the release in `livekit_checksum`, as
  `/usr/local/bin/livekit-server`
- `aur` (optional, Arch Linux on x86_64 only): the AUR package `livekit`,
  built from source on the host, as `/usr/bin/livekit-server`; it follows
  the upstream releases on the schedule of its maintainer (see
  [Updates](#updates))

The binary method is the default on Arch Linux as well: it installs the
release the role pins, checked against its checksum, builds nothing on the
host and also runs on aarch64. The AUR package compiles LiveKit with `go`
and `mage` (make dependencies that stay installed), which takes several
minutes and the memory of a Go build.

LiveKit runs as the system user `livekit` from the unit `livekit.service`
of the role, with sandboxing options (a read-only file system, a private
`/tmp` and devices, a system call filter, an own user namespace without
capabilities; with a port below `1024` only `CAP_NET_BIND_SERVICE` instead
of the own user namespace, see [TURN](#turn)). With the `aur` method the unit of
the role in `/etc/systemd/system` overrides the unit of the AUR package in
`/usr/lib/systemd/system`.

The role writes `/etc/livekit/config.yaml` and the API keys of
`livekit_keys` to `/etc/livekit/keys.yaml`, readable for root only. systemd
copies the key file into the credentials directory of the unit at every start
(`LoadCredential`), owned by `livekit` and without access for others, as
LiveKit requires; `config.yaml` refers to it as
`${CREDENTIALS_DIRECTORY}/keys` and holds no secret of the role (see
[Extra Configuration](#extra-configuration) for settings of your own).

The signaling listener (server API, WebSocket of the clients) serves plain
HTTP on `livekit_port` of `livekit_bind_addresses` (default `127.0.0.1`): a
TLS reverse proxy serves it to the clients (see
[Reverse Proxy](#reverse-proxy)). The media connections go directly to the
host, over a UDP port range or a single UDP port, and over ICE/TCP; the
embedded TURN server (off by default) relays them for clients behind
firewalls that block those ports.

The role manages neither the web server nor the firewall: see
[Reverse Proxy](#reverse-proxy) and [Firewall](#firewall).

## Requirements

- ansible-core >= 2.19
- systemd 250 or later (`LoadCredential`, `$CREDENTIALS_DIRECTORY`); every
  supported platform ships it
- `aur`: x86_64, and an AUR build user with passwordless `pacman` through sudo, as set up
  by
  [`marcstraube.common.package_management`](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/package_management/README.md)
  (`aur_builder_user`, default `aur_builder`)
- A TLS reverse proxy in front of the signaling port, e.g.
  [`marcstraube.server.nginx`](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/nginx/README.md)
  or
  [`marcstraube.server.apache`](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/apache/README.md)
- TURN over TLS: a certificate for `livekit_turn_domain`, e.g. from
  [`marcstraube.server.certbot`](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/certbot/README.md)
  or
  [`marcstraube.common.pki`](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/pki/README.md)

### Required Collections

- `community.general`
- `kewlfft.aur` (Arch Linux, `aur` method)

## Supported Platforms

| Platform                  | Notes                                           |
|---------------------------|-------------------------------------------------|
| Arch Linux                | Release archive; AUR package `livekit` optional |
| Debian Trixie             | Release archive                                 |
| EL 9 (Rocky, Alma, RHEL)  | Release archive                                 |
| EL 10 (Rocky, Alma, RHEL) | Release archive                                 |

Other distributions in the same os_family (EndeavourOS, Manjaro, Ubuntu, Mint,
Fedora) should work but are not actively tested. Use distro-specific vars
overrides if needed.

## Role Variables

### Role Control

| Variable                  | Default | Description                        |
|---------------------------|---------|------------------------------------|
| `livekit_enabled`         | `false` | Enable the role                    |
| `livekit_service_enabled` | `true`  | Enable and start `livekit.service` |

### Installation

| Variable                 | Default                     | Description                                  |
|--------------------------|-----------------------------|----------------------------------------------|
| `livekit_install_method` | `'binary'`                  | `binary` or `aur` (Arch Linux only)          |
| `livekit_download_url`   | GitHub releases (see below) | Base URL of the release archives             |
| `livekit_version`        | `'1.14.1'`                  | Release of the binary method                 |
| `livekit_checksum`       | SHA-256 per archive         | Checksum per architecture (`amd64`, `arm64`) |

`aur` builds and installs the AUR package instead of the release archive
and fails on other platforms and on Arch Linux other than x86_64. `livekit_download_url`
defaults to `https://github.com/livekit/livekit/releases/download`. The
binary method fetches
`<livekit_download_url>/v<version>/livekit_<version>_linux_<arch>.tar.gz`; a
mirror that keeps the upstream layout works as well. A checksum that does
not match fails the run before anything changes. The `aur` method ignores
`livekit_version` and `livekit_checksum`.

### API Keys

| Variable       | Default | Description                              |
|----------------|---------|------------------------------------------|
| `livekit_keys` | `[]`    | API keys: `name` and `secret` (required) |

Every entry is a key name (letters, digits and `. _ -`) and a secret of at
least 32 characters from the vault:

```yaml
livekit_keys:
  - name: 'matrix'
    secret: '{{ vault_livekit_matrix_secret }}'
  - name: 'foundryvtt'
    secret: '{{ vault_livekit_foundryvtt_secret }}'
```

`openssl rand -base64 33` prints a suitable secret. Give each application
its own key only so it can be rotated on its own: a key carries no
restriction to rooms or applications, every key can create, list and delete
every room and sign tokens for any room. An application that holds a key
controls the whole server.

### Signaling

| Variable                 | Default         | Description                                 |
|--------------------------|-----------------|---------------------------------------------|
| `livekit_port`           | `7880`          | Port of the signaling listener (plain HTTP) |
| `livekit_bind_addresses` | `['127.0.0.1']` | Addresses of the signaling listener         |

`livekit_bind_addresses` applies to the signaling listener and the metrics
listener only. Keep the default with a reverse proxy on the same host; with a
proxy on another host, bind an internal address that only the proxy reaches
(see [Reverse Proxy](#reverse-proxy)).

### Media

| Variable                       | Default | Description                                                 |
|--------------------------------|---------|-------------------------------------------------------------|
| `livekit_rtc_tcp_port`         | `7881`  | TCP port of ICE over TCP; `0` turns it off                  |
| `livekit_rtc_port_range_start` | `50000` | First UDP port of the media connections                     |
| `livekit_rtc_port_range_end`   | `60000` | Last UDP port of the media connections                      |
| `livekit_rtc_udp_port`         | `0`     | Single UDP port for all media (UDP mux); replaces the range |
| `livekit_rtc_use_external_ip`  | `false` | Find the public address through STUN and announce it        |
| `livekit_rtc_node_ip`          | `''`    | Address announced to the clients; empty: of the host        |

LiveKit gives every media connection a UDP port of the range. With
`livekit_rtc_udp_port` all media connections share one UDP port instead,
which needs one firewall rule only. `livekit_rtc_use_external_ip` (upstream
default `false` as well) is for hosts behind NAT, such as cloud instances
with an internal address or a server at home behind a router that forwards
the media ports: LiveKit asks public STUN servers for the address and
announces it. Without it LiveKit announces the address of the host, which
clients outside the network cannot reach. `livekit_rtc_node_ip` announces a fixed address
instead and is ignored while `livekit_rtc_use_external_ip` is `true`.

The media ports listen on all addresses: `livekit_bind_addresses` does not
apply to them. ICE over TCP always listens on all addresses; the UDP
candidates can only be limited through `rtc.interfaces` or `rtc.ips` in
`livekit_config_extra`. Limit who reaches them with the firewall.

### TURN

| Variable                                    | Default           | Description                           |
|---------------------------------------------|-------------------|---------------------------------------|
| `livekit_turn_enabled`                      | `false`           | Enable the embedded TURN server       |
| `livekit_turn_domain`                       | `''`              | Host name of TURN (required for TLS)  |
| `livekit_turn_udp_port`                     | `3478`            | UDP port; `0` turns TURN over UDP off |
| `livekit_turn_tls_port`                     | `0`               | TLS port; `0` turns TURN over TLS off |
| `livekit_turn_cert_file`                    | `''`              | Certificate (full chain, PEM)         |
| `livekit_turn_key_file`                     | `''`              | Private key (PEM)                     |
| `livekit_turn_external_tls`                 | `false`           | A proxy in front terminates TLS       |
| `livekit_turn_proxy_protocol`               | `false`           | Expect a PROXY header on the TLS port |
| `livekit_turn_proxy_protocol_trusted_cidrs` | loopback (v4, v6) | Proxies allowed to send the header    |
| `livekit_turn_relay_range_start`            | `30000`           | First UDP relay port                  |
| `livekit_turn_relay_range_end`              | `40000`           | Last UDP relay port                   |

Three ways to run TURN, see [TURN](#turn-1) under Notes.

### Rooms

| Variable                         | Default | Description                                               |
|----------------------------------|---------|-----------------------------------------------------------|
| `livekit_room_auto_create`       | `true`  | Create a room when the first participant joins            |
| `livekit_room_empty_timeout`     | `300`   | Seconds a room without participants stays open            |
| `livekit_room_departure_timeout` | `20`    | Seconds a room stays open after the last participant left |

See [Room Creation](#room-creation) for the default of
`livekit_room_auto_create`.

### Webhooks

| Variable                  | Default | Description                                               |
|---------------------------|---------|-----------------------------------------------------------|
| `livekit_webhook_urls`    | `[]`    | URLs LiveKit posts room events to                         |
| `livekit_webhook_api_key` | `''`    | Name of the key of `livekit_keys` that signs the webhooks |

LiveKit signs every webhook with the secret of `livekit_webhook_api_key`;
the receiver checks the signature with the same key. lk-jwt-service, for
example, expects the key it signs its tokens with. The signature protects
the content, it does not hide it: the events name rooms and participants, so
use `https://` for a receiver that is not on the same host or a trusted
network.

### Metrics

| Variable                     | Default | Description                  |
|------------------------------|---------|------------------------------|
| `livekit_prometheus_enabled` | `false` | Serve Prometheus metrics     |
| `livekit_prometheus_port`    | `6789`  | Port of the metrics listener |

The metrics listener uses `livekit_bind_addresses` like the signaling
listener and has no authentication by default. LiveKit offers Basic Auth for
it through `livekit_config_extra` (`prometheus.username` and
`prometheus.password`, both or neither; LiveKit refuses to start with only
one of them):

```yaml
livekit_config_extra:
  prometheus:
    username: 'metrics'
    password: '{{ vault_livekit_metrics_password }}'
```

The password then sits in `config.yaml` (see
[Extra Configuration](#extra-configuration)).

### Logging and Service

| Variable               | Default  | Description                                                                    |
|------------------------|----------|--------------------------------------------------------------------------------|
| `livekit_log_level`    | `'info'` | `debug`, `info`, `warn` or `error`                                             |
| `livekit_stop_timeout` | `60`     | Seconds a stop waits for the participants to leave (see [Restarts](#restarts)) |

### Extra Configuration

| Variable               | Default | Description                                        |
|------------------------|---------|----------------------------------------------------|
| `livekit_config_extra` | `{}`    | Settings merged recursively over those of the role |

```yaml
livekit_config_extra:
  rtc:
    ips:
      includes:
        - '192.0.2.0/24'
  room:
    max_participants: 50
```

LiveKit has no command that checks a configuration and refuses to start on
a key it does not know. The role writes only keys that exist in the release
it pins and in 1.13.11; a key in `livekit_config_extra` has to exist in
the installed release (see `config-sample.yaml` of that release). The run
waits for the health check after a start and shows the end of the journal
when LiveKit does not come up. The settings of the role stay with the role
(see [Validation](#validation)).

`config.yaml` is readable for the group `livekit`. A secret of an upstream
setting in `livekit_config_extra` (a Redis or metrics password) is stored
there in plain text. A run with `--diff` never shows the changes of
`config.yaml`, so such a secret does not reach the output of the run.

### Validation

Before any change the role checks the settings: unique key names and secrets
of at least 32 characters, ports from 1 to 65535, ranges whose start lies
below their end, ports and ranges that do not overlap (TCP and UDP
separately), TURN over TLS with `livekit_turn_domain` and either a
certificate and key (regular files, after following links) or
`livekit_turn_external_tls`, a webhook key from `livekit_keys`, lists that
are lists (not mappings or strings), addresses and networks of the right
form, and the release version and checksum of the binary method. The
failure messages never show a secret: a key entry is named by its index,
and an invalid key name, webhook URL or webhook key is not repeated.

`livekit_config_extra` must not set the settings the role writes: `keys`,
`key_file`, `port`, `bind_addresses` and the keys of the `rtc`, `turn`,
`room`, `logging`, `webhook` and `prometheus` sections that have a role
variable (`rtc.tcp_port`, `turn.udp_port`, `prometheus.port`, ...). The
failure names the role variable to use instead. Other keys of these
sections, such as `rtc.ips`, `turn.bind_addresses` or
`prometheus.username`, stay open.

## Tags

| Tag                 | Scope                                |
|---------------------|--------------------------------------|
| `livekit`           | All role tasks                       |
| `livekit:install`   | Release or AUR package, service user |
| `livekit:configure` | `config.yaml` and the key file       |
| `livekit:service`   | Unit, start and health check         |

## Example Playbook

```yaml
- name: LiveKit
  hosts: livekit_servers
  become: true
  vars:
    livekit_enabled: true
    livekit_keys:
      - name: 'matrix'
        secret: '{{ vault_livekit_matrix_secret }}'
    livekit_rtc_use_external_ip: true
  roles:
    - marcstraube.server.livekit
```

The collection playbook `marcstraube.server.livekit` runs the role for the
host group `livekit_servers`.

## Testing

```bash
molecule test -p livekit-archlinux
```

The default scenario runs one instance per platform: the AUR package without
TURN, moved to the binary method by side effect (Arch Linux); the release
archive with TURN over UDP and over TLS on port 5349, webhooks, metrics and
debug logging (Debian); the UDP mux port without ICE over TCP, rooms without
auto-create and extra settings (Rocky Linux 9); and TURN over UDP and over
TLS on port 443 (Rocky Linux 10). The TURN certificates are self-signed and
readable for root only. Debian and Rocky Linux 9 converge the release before
the role default; side effect runs the role with invalid settings, which
fail before any change, checks the AUR package and moves the Arch Linux and
update instances to the role default. Verify checks the version, the unit,
the process user, its user namespace and capabilities, the configuration
and the permissions of the key files, that the signaling port listens on
`127.0.0.1` only, the media and TURN listeners, the health check, and
creates and lists a room through the server API with access tokens signed
with each configured key, while a token with another secret is refused. On
Debian and Rocky Linux 10 it reads the certificate of TURN over TLS.

## Notes

### Reverse Proxy

LiveKit serves the server API and the WebSocket of the clients (`/rtc`) on
the signaling port without TLS. The clients and applications use
`wss://<host>` and `https://<host>`, so a TLS reverse proxy forwards a host
name of its own to the signaling port, WebSocket upgrades included. Long
calls keep the WebSocket open for hours: raise the read timeout of the
proxy.

Proxy on the same host (default `livekit_bind_addresses: ['127.0.0.1']`)
with `marcstraube.server.nginx`:

```yaml
nginx_sites:
  - name: 'livekit.example.com'
    server_names:
      - 'livekit.example.com'
    type: 'proxy'
    proxy_pass: 'http://127.0.0.1:7880'
    websocket: true
    # LiveKit trusts the first X-Forwarded-For entry and CF-Connecting-IP:
    # replace the first with the client address, drop the second
    proxy_headers:
      X-Forwarded-For: '$remote_addr'
      CF-Connecting-IP: ''
    ssl:
      enabled: true
      certificate: '/etc/letsencrypt/live/livekit.example.com/fullchain.pem'
      certificate_key: '/etc/letsencrypt/live/livekit.example.com/privkey.pem'
    http_redirect: true
```

The same as plain nginx configuration:

```nginx
server {
    listen 443 ssl;
    http2 on;
    server_name livekit.example.com;
    ssl_certificate     /etc/letsencrypt/live/livekit.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/livekit.example.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:7880;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header CF-Connecting-IP "";
        proxy_read_timeout 1d;
        proxy_send_timeout 1d;
    }
}
```

Apache 2.4.47 or later (`mod_proxy`, `mod_proxy_http`, `mod_proxy_wstunnel`,
`mod_headers`, `mod_ssl`):

```apache
<VirtualHost *:443>
    ServerName livekit.example.com
    SSLEngine on
    SSLCertificateFile    /etc/letsencrypt/live/livekit.example.com/fullchain.pem
    SSLCertificateKeyFile /etc/letsencrypt/live/livekit.example.com/privkey.pem

    # mod_proxy appends the client address to X-Forwarded-For; drop what
    # the client sent, so the client address is the first entry
    RequestHeader unset X-Forwarded-For
    RequestHeader unset CF-Connecting-IP

    ProxyPreserveHost On
    ProxyRequests Off
    ProxyTimeout 86400
    ProxyPass        / http://127.0.0.1:7880/ upgrade=websocket
    ProxyPassReverse / http://127.0.0.1:7880/
</VirtualHost>
```

Proxy on another host: bind the signaling listener to an internal address
of the LiveKit host that the proxy reaches, and let only the proxy through
the firewall to that port:

```yaml
# LiveKit host
livekit_bind_addresses:
  - '10.0.0.20'
```

The proxy then forwards to `http://10.0.0.20:7880` instead of
`http://127.0.0.1:7880` in the examples above. The traffic between proxy and
LiveKit is not encrypted: keep it on a private network or a WireGuard
tunnel.

LiveKit takes the client address from the `CF-Connecting-IP` header, else
from the first `X-Forwarded-For` entry, else from `X-Real-IP`. A client can
send these headers itself: a proxy that appends to `X-Forwarded-For`
(`$proxy_add_x_forwarded_for`, the default of many configurations) leaves a
forged first entry in place. The proxy therefore replaces
`X-Forwarded-For` with the client address and drops `CF-Connecting-IP`, as
in the examples above.

The media ports and TURN do not pass through this proxy; clients reach them
directly on the LiveKit host (or through a TLS-terminating proxy on port
`443` for TURN over TLS, see below).

### TURN

The embedded TURN server relays the media of clients whose network blocks
the UDP ports or ICE over TCP. LiveKit announces TURN over TLS to the
clients always as `turns:<livekit_turn_domain>:443`, whatever
`livekit_turn_tls_port` is: the clients reach it on port `443` only. Either
LiveKit listens on `443` itself, or a proxy on `443` terminates TLS and
forwards to `livekit_turn_tls_port`. TURN binds to `0.0.0.0` (the upstream
default of `turn.bind_addresses`), independent of `livekit_bind_addresses`.
Go opens that socket for both protocols, so IPv6 clients reach the TURN
port as well, but LiveKit opens relays on IPv4 only: an IPv6 relay needs an
IPv6 address in `turn.bind_addresses` (through `livekit_config_extra`) and
an IPv6 node address, which the role does not set up. Supported setups:

- **UDP:** `livekit_turn_udp_port` (default `3478`); no certificate needed.
- **TLS with a certificate of the host:** `livekit_turn_tls_port: 443`
  (nothing else may listen on `443` of the TURN address; behind NAT, such
  as a home server, the router forwards TCP port `443` of the public
  address to it, like the UDP ports of TURN and the media),
  `livekit_turn_domain` and the certificate and key:

  ```yaml
  livekit_turn_enabled: true
  livekit_turn_domain: 'turn.example.com'
  livekit_turn_tls_port: 443
  livekit_turn_cert_file: '/etc/letsencrypt/live/turn.example.com/fullchain.pem'
  livekit_turn_key_file: '/etc/letsencrypt/live/turn.example.com/privkey.pem'
  ```

  A port below 1024 such as `443` gives LiveKit `CAP_NET_BIND_SERVICE` and
  drops `PrivateUsers=true` from the unit: in its own user namespace a
  process has no capabilities in the network namespace of the host.

  systemd hands the certificate and the key to LiveKit at the start
  (`LoadCredential`), so they stay readable for root only. LiveKit loads
  them only when it starts: a renewed certificate takes effect with a
  restart. With `marcstraube.server.certbot`, give the certificate a deploy
  hook that restarts LiveKit; with `marcstraube.common.pki`, restart
  LiveKit after a new certificate. A restart waits for the participants
  (see [Restarts](#restarts)).

  ```yaml
  certbot_certificates:
    - name: 'turn.example.com'
      domains:
        - 'turn.example.com'
      deploy_hook: 'systemctl restart livekit.service'
  ```

- **TLS terminated by a proxy in front:** a TCP proxy on port `443` holds
  the certificate of `livekit_turn_domain`, terminates TLS and forwards plain
  TCP to `livekit_turn_tls_port` (e.g. a server of the nginx stream module
  with `listen ... ssl`; to share `443` with the web server, `ssl_preread`
  in front of it picks the server by the SNI name):

  ```yaml
  livekit_turn_enabled: true
  livekit_turn_domain: 'turn.example.com'
  livekit_turn_tls_port: 5349
  livekit_turn_external_tls: true
  # The proxy sends a PROXY protocol header with the client address
  livekit_turn_proxy_protocol: true
  livekit_turn_proxy_protocol_trusted_cidrs:
    - '127.0.0.0/8'
  ```

  Without the PROXY protocol LiveKit sees the address of the proxy and
  reports it to the client, which Firefox rejects for a loopback address.
  With `livekit_turn_proxy_protocol` every connection to the port has to
  carry the header; only the networks in
  `livekit_turn_proxy_protocol_trusted_cidrs` may send it.

TURN relays the media over the UDP ports `livekit_turn_relay_range_start`
to `livekit_turn_relay_range_end`. Move the upstream default
`30000`–`40000` when another service on the host uses a UDP port in it; TCP
ports, such as the default port `30000` of Foundry Virtual Tabletop, do not
collide with it. The role refuses a relay range that overlaps the media
range or another port of LiveKit.

### Room Creation

`livekit_room_auto_create` is `true` (the upstream default): LiveKit creates
a room when the first participant joins with a valid token, so applications
that only hand out tokens and never call `CreateRoom` work. The role keeps
it on deliberately, since one server usually serves several applications and
not all of them create their rooms through the API.

lk-jwt-service (Element Call) recommends `room.auto_create: false`: its
tokens carry no `roomCreate` permission, and auto-create lets a token still
in its validity re-create a room after the call has ended. lk-jwt-service
creates its rooms through the API itself. Set
`livekit_room_auto_create: false` when every application on the server
creates its rooms through the API.

### Restarts

On `SIGTERM` LiveKit waits until every participant has left before it
exits. A restart (a changed configuration, a new release or a new TURN
certificate) therefore blocks for up to `livekit_stop_timeout` seconds while
calls are running; systemd then ends LiveKit and the clients try to
reconnect while it starts again. Rooms live in the memory of the process
and are gone after a restart. Restart in a quiet hour, or raise
`livekit_stop_timeout` to let running calls finish (the Ansible run waits
as long).

### Updates

Binary method: a new `livekit_version` (with its `livekit_checksum`) is an
update. The role downloads and checks the release, replaces the binary and
restarts LiveKit. The `update-livekit-version` workflow of the collection
bumps the default when upstream publishes a release; the default moves with
the collection, so pin `livekit_version` and `livekit_checksum` in the
inventory to update only on purpose. LiveKit keeps no data, so a lower
version is a downgrade without further steps in LiveKit: set
`livekit_version` and `livekit_checksum` of the lower release (from its
`checksums.txt`) in the inventory and run the role again. The role keeps
only the release of the installed binary, so the run downloads the lower
release again from `livekit_download_url`. Read the upgrade notes of a
new minor release: they may change the behavior for clients and tokens.

AUR method: `livekit` updates with the system upgrade through the AUR
helper, which rebuilds it from source, on the schedule of its maintainer;
`livekit_version` does not pin it. The role installs the package only when
it is missing. The package ships `/etc/livekit/config.yaml` as a backup file
(the upstream sample), which the role replaces: since the file then differs
from the package, pacman keeps it on an update and writes a new sample as
`config.yaml.pacnew` when the package changes it (safe to delete; the role
does not read it). pacman also reports the permissions of `/etc/livekit`
(`0750`, group `livekit`) as different from the package (`0755`) and leaves
them as they are.

### Firewall

The role manages no firewall rules. With
[`marcstraube.common.firewalld`](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/firewalld/README.md),
open the media ports and, with TURN, its ports to the clients:

| Port                                    | Protocol | Purpose                                       |
|-----------------------------------------|----------|-----------------------------------------------|
| `livekit_rtc_port_range_start`–`_end`   | UDP      | Media (or `livekit_rtc_udp_port`)             |
| `livekit_rtc_tcp_port`                  | TCP      | Media over ICE/TCP                            |
| `livekit_turn_udp_port`                 | UDP      | TURN over UDP                                 |
| `443`                                   | TCP      | TURN over TLS (LiveKit or the proxy in front) |
| `livekit_turn_relay_range_start`–`_end` | UDP      | TURN relay                                    |

The signaling port stays closed with a proxy on the same host; with a proxy
on another host, open it to that host only. The clients reach the signaling
through the HTTPS port of the proxy.

The same holds for TURN over TLS behind a proxy
(`livekit_turn_external_tls`): the clients connect to port `443` of the
proxy. With the proxy on the same host `livekit_turn_tls_port` stays
closed; with the proxy on another host, open `livekit_turn_tls_port` to the
address of that proxy only, e.g. with a rich rule:

```yaml
firewalld_rich_rules:
  - zone: 'public'
    rule: 'rule family="ipv4" source address="10.0.0.10" port port="5349" protocol="tcp" accept'
```

```yaml
firewalld_zone_ports:
  - zone: 'public'
    ports:
      - '50000-60000/udp'
      - '7881/tcp'
      - '3478/udp'
      - '30000-40000/udp'
```

### Files

| Path                                      | Content                                     |
|-------------------------------------------|---------------------------------------------|
| `/etc/livekit/config.yaml`                | Configuration (root:livekit, `0640`)        |
| `/etc/livekit/keys.yaml`                  | API keys (root, `0600`)                     |
| `/etc/systemd/system/livekit.service`     | Unit of the role                            |
| `/usr/local/bin/livekit-server`           | Binary of the binary method                 |
| `/usr/local/lib/livekit/`                 | Release archive and unpacked release        |
| `/usr/bin/livekit-server`                 | Binary of the AUR package (`aur`)           |
| `/usr/lib/systemd/system/livekit.service` | Unit of the AUR package (`aur`, overridden) |

The AUR package also installs a unit of its own (overridden by the unit of
the role) and the upstream sample as `/etc/livekit/config.yaml`, which the
role replaces (see [Updates](#updates)).

## References

Related roles:

- [marcstraube.server.nginx](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/nginx/README.md)
  — TLS reverse proxy for the signaling port, TLS-terminating TCP proxy for
  TURN over TLS
- [marcstraube.server.apache](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/apache/README.md)
  — TLS reverse proxy for the signaling port
- [marcstraube.server.certbot](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/certbot/README.md)
  — certificates for the proxy and TURN over TLS
- [marcstraube.common.pki](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/pki/README.md)
  — certificates from an internal CA
- [marcstraube.common.firewalld](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/firewalld/README.md)
  — firewall rules for the media and TURN ports
- [marcstraube.common.package_management](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/package_management/README.md)
  — AUR build user on Arch Linux

External:

- [LiveKit self-hosting](https://docs.livekit.io/home/self-hosting/)
- [LiveKit configuration sample](https://github.com/livekit/livekit/blob/master/config-sample.yaml)
- [LiveKit releases](https://github.com/livekit/livekit/releases)
- [AUR package livekit](https://aur.archlinux.org/packages/livekit)
- [lk-jwt-service security notes](https://github.com/element-hq/lk-jwt-service/blob/main/docs/security.md)

## License

MIT

## Author

Marc Straube
