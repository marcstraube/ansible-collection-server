# marcstraube.server.lk_jwt_service

Installs and configures
[lk-jwt-service](https://github.com/element-hq/lk-jwt-service), the LiveKit
authorization service of MatrixRTC, which lets Element Call and other Matrix
clients hold voice and video calls on a LiveKit SFU.

## Description

Matrix clients do not get keys for the LiveKit SFU. They ask their
homeserver for access to a call; the homeserver passes the request on to
lk-jwt-service, which checks that the user is in the Matrix room of the
call, creates the LiveKit room on the SFU and returns a LiveKit access token
signed with an API key of the SFU. LiveKit reports participants who leave
through a webhook, and lk-jwt-service then sends their delayed leave event,
so they do not linger in the call.

Since 0.11.0 lk-jwt-service runs only as an application service of the
homeserver. The registration lives on the homeserver (for Synapse
`synapse_app_services` of
[`marcstraube.server.synapse`](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/synapse/README.md),
see [Homeserver Registration](#homeserver-registration)); this role gets
the same two tokens from the vault and never changes the homeserver host.

lk-jwt-service ships no distribution packages. The role installs the release
binary of `lk_jwt_service_version` for the host architecture (x86_64 or
aarch64) as `/usr/local/bin/lk-jwt-service`, checked against the SHA-256
checksum pinned in `lk_jwt_service_checksum`, and runs it as the system user
`lk-jwt-service` from the unit `lk-jwt-service.service` of the role, with
sandboxing options (a read-only file system, a private `/tmp` and devices, a
system call filter, an own user namespace without capabilities; with a port
below `1024` only `CAP_NET_BIND_SERVICE` instead of the own user
namespace).

lk-jwt-service takes its configuration from environment variables. The role
writes them to `/etc/lk-jwt-service/config.env`. The LiveKit API secret and
the two tokens never enter the environment: the role writes them to files
readable for root only, systemd copies them into the credentials directory
of the unit at every start (`LoadCredential`), owned by `lk-jwt-service`
and without access for others, and the service reads them from there
(`LIVEKIT_SECRET_FROM_FILE`, `LIVEKIT_AS_REGISTRATION_FILE`). The Redis
password, which lk-jwt-service reads from its environment only, sits in an
environment file of its own, readable for root only.

The HTTP listener serves plain HTTP on `lk_jwt_service_bind` (default
`127.0.0.1:8080`). The homeserver reaches it there when it runs on the same
host; everything else goes through a TLS reverse proxy (see
[Reverse Proxy](#reverse-proxy)). The role manages neither the web server
nor the firewall.

## Requirements

- ansible-core >= 2.19
- systemd 250 or later (`LoadCredential`, `%d`); every supported platform
  ships it
- A homeserver that runs lk-jwt-service as an application service: Synapse
  1.167.0 or later with `msc4502_enabled` and `msc4512_enabled`, e.g.
  [`marcstraube.server.synapse`](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/synapse/README.md),
  which enables both for the registration below
- A LiveKit SFU with an API key for the service, e.g.
  [`marcstraube.server.livekit`](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/livekit/README.md)
- A TLS reverse proxy for the public paths, e.g.
  [`marcstraube.server.nginx`](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/nginx/README.md)
  or
  [`marcstraube.server.apache`](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/apache/README.md)
- Optional: Redis or Valkey, e.g.
  [`marcstraube.server.valkey`](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/valkey/README.md)

### Required Collections

None beyond `ansible.builtin`.

## Supported Platforms

| Platform                  | Notes          |
|---------------------------|----------------|
| Arch Linux                | Release binary |
| Debian Trixie             | Release binary |
| EL 9 (Rocky, Alma, RHEL)  | Release binary |
| EL 10 (Rocky, Alma, RHEL) | Release binary |

Other distributions in the same os_family (EndeavourOS, Manjaro, Ubuntu, Mint,
Fedora) should work but are not actively tested. Use distro-specific vars
overrides if needed.

## Role Variables

### Role Control

| Variable                         | Default | Description                               |
|----------------------------------|---------|-------------------------------------------|
| `lk_jwt_service_enabled`         | `false` | Enable the role                           |
| `lk_jwt_service_service_enabled` | `true`  | Enable and start `lk-jwt-service.service` |

### Installation

| Variable                      | Default                     | Description                                  |
|-------------------------------|-----------------------------|----------------------------------------------|
| `lk_jwt_service_download_url` | GitHub releases (see below) | Base URL of the release binaries             |
| `lk_jwt_service_version`      | `'0.11.0'`                  | Release                                      |
| `lk_jwt_service_checksum`     | SHA-256 per binary          | Checksum per architecture (`amd64`, `arm64`) |

`lk_jwt_service_download_url` defaults to
`https://github.com/element-hq/lk-jwt-service/releases/download`. The role
fetches `<lk_jwt_service_download_url>/v<version>/lk-jwt-service_linux_<arch>`;
a mirror that keeps the upstream layout works as well. The release publishes
no checksum file and no signature: the checksums are the digests GitHub
records for the uploaded binaries, which the update workflow of the
collection checks against the download.

The role compares the installed binary with the checksum on every run. A
binary that differs, another release or one changed on the host, is
downloaded again and replaced only when the download matches; a download
that does not match fails the run and leaves the installed binary and the
service as they were.

### LiveKit

| Variable                        | Default | Description                                      |
|---------------------------------|---------|--------------------------------------------------|
| `lk_jwt_service_livekit_url`    | `''`    | Public `wss://` URL of the SFU (required)        |
| `lk_jwt_service_livekit_key`    | `''`    | Name of the LiveKit API key (required)           |
| `lk_jwt_service_livekit_secret` | `''`    | Secret of the API key, from the vault (required) |

`lk_jwt_service_livekit_url` must be exactly the `url` of the `m.livekit`
transport of the homeserver (`synapse_matrix_rtc_transports`), scheme and
trailing slash included. The service reaches the server API of the SFU under
the same URL with `https://` instead of `wss://`, so the host has to reach
the public address of the SFU (or a name that resolves to it internally).
The key and the secret are one entry of `livekit_keys` of the SFU; the
secret needs at least 32 characters. LiveKit signs its webhooks with the
same key (see [LiveKit](#livekit-1)). The role also accepts `ws://`; the
service then calls the server API of the SFU over plain `http://`, with
signed admin tokens in clear: use it only on loopback or a trusted network.

### Homeserver

| Variable                                        | Default | Description                                     |
|-------------------------------------------------|---------|-------------------------------------------------|
| `lk_jwt_service_hs_server_name`                 | `''`    | Server name of the homeserver (required)        |
| `lk_jwt_service_as_token`                       | `''`    | `as_token` of the registration, from the vault  |
| `lk_jwt_service_hs_token`                       | `''`    | `hs_token` of the registration, from the vault  |
| `lk_jwt_service_cs_api_url_overrides`           | `{}`    | Client-Server API URL per server name           |
| `lk_jwt_service_remote_can_publish_homeservers` | `[]`    | Servers whose users may publish over federation |

`lk_jwt_service_hs_server_name` is the Matrix domain, the domain part of the
user IDs (`server_name` of Synapse), not necessarily the host Synapse runs
on. The service finds the Client-Server API of a server name through its
`.well-known` file; `lk_jwt_service_cs_api_url_overrides` names it directly,
for example the local listener of a homeserver on the same host:

```yaml
lk_jwt_service_cs_api_url_overrides:
  example.com: 'http://127.0.0.1:8008'
```

An `http://` override sends the `as_token` in clear; keep it to loopback or
a trusted network.

Both tokens are required, single words of at least 16 characters that
differ from each other (`openssl rand -hex 32`), and must be the tokens of
the registration on the homeserver.

`lk_jwt_service_remote_can_publish_homeservers` decides whose users may
send audio and video through your SFU when their request comes in over
federation; users of your own server always may. The default is empty
(nobody), which is also the upstream default since 0.11.0; the role sets it
explicitly, so a release that changes the default changes nothing. List the
server names of friends whose servers run no SFU of their own, or `['*']`
for every server (each of them can then use your SFU and its bandwidth for
calls, see the upstream
[security notes](https://github.com/element-hq/lk-jwt-service/blob/main/docs/security.md#remote-publishing)):

```yaml
lk_jwt_service_remote_can_publish_homeservers:
  - 'friends.example.org'
```

### Listener

| Variable              | Default            | Description                           |
|-----------------------|--------------------|---------------------------------------|
| `lk_jwt_service_bind` | `'127.0.0.1:8080'` | Address and port of the HTTP listener |

An IPv4 address or an IPv6 address in brackets (`'[::1]:8080'`), with the
port. Keep the default when the homeserver, LiveKit and the reverse proxy
run on the same host; otherwise bind an internal address that only they
reach (see [Reverse Proxy](#reverse-proxy)). The listener has no TLS.

### Redis

| Variable                        | Default | Description                                |
|---------------------------------|---------|--------------------------------------------|
| `lk_jwt_service_redis_url`      | `''`    | `redis://` or `rediss://` URL, no password |
| `lk_jwt_service_redis_password` | `''`    | Password of Redis, from the vault          |

Without Redis the service keeps the delegated leave events in memory: after
a restart, participants who drop off a running call without hanging up stay
in it until their client's own delayed leave expires. With Redis they
survive restarts. lk-jwt-service connects at the start and does not start
when Redis is not reachable or refuses the password. The password goes to
its own variable, never into the URL; it must not contain a single quote.

```yaml
lk_jwt_service_redis_url: 'redis://127.0.0.1:6379/2'
lk_jwt_service_redis_password: '{{ vault_lk_jwt_service_redis_password }}'
```

### Delayed Leave Events and Logging

| Variable                               | Default  | Description                                         |
|----------------------------------------|----------|-----------------------------------------------------|
| `lk_jwt_service_sanity_check_interval` | `0`      | Seconds between checks for missed webhooks (0: off) |
| `lk_jwt_service_log_level`             | `'info'` | `debug`, `info`, `warn` or `error`                  |

### Extra Configuration

| Variable                      | Default | Description                   |
|-------------------------------|---------|-------------------------------|
| `lk_jwt_service_config_extra` | `{}`    | Further environment variables |

```yaml
lk_jwt_service_config_extra:
  # A homeserver or Redis with a certificate of an internal CA (replaces
  # the system CAs for outgoing connections)
  SSL_CERT_FILE: '/etc/pki/internal-ca.pem'
  # Outgoing connections through a proxy
  HTTPS_PROXY: 'http://proxy.example.com:3128'
  NO_PROXY: '127.0.0.1,localhost'
  # Participants may change their own LiveKit name and metadata
  LIVEKIT_CAN_UPDATE_OWN_METADATA: 'true'
```

Values are strings or numbers (`'true'` in quotes) without line breaks or
single quotes. The file is readable for root only, but a run with `--diff`
never shows its changes, so a secret in a value does not reach the output.
See the upstream
[configuration](https://github.com/element-hq/lk-jwt-service/blob/main/docs/configuration.md)
for the variables of the installed release.

### Validation

Before any change the role checks the settings: the architecture, the
release version (0.10.0 or later) and its checksum, a `ws://` or `wss://` LiveKit URL, a key
name and a secret of at least 32 characters, both tokens set and different,
a server name, server names (or `['*']`) for remote publishing, http(s) URLs
for the API overrides, an address and port to bind, a Redis URL without a
password and a password only with a URL, the interval and the log level.
The failure messages never show the secret, the tokens, the Redis URL or
password, or a value of `lk_jwt_service_config_extra`.

`lk_jwt_service_config_extra` must not set the variables of the role
(`LIVEKIT_URL`, `LIVEKIT_KEY`, `LIVEKIT_SECRET`, `LIVEKIT_HS_SERVER_NAME`,
`LIVEKIT_AS_TOKEN`, `LIVEKIT_JWT_BIND`, `LIVEKIT_REDIS_URL`, ...), nor the
ones that would replace them (`LIVEKIT_KEY_FILE`, `LIVEKIT_JWT_PORT`,
`LIVEKIT_FULL_ACCESS_HOMESERVERS`, which the role sets for releases before
0.11.0); the failure names the role variable to use instead.

## Tags

| Tag                        | Scope                            |
|----------------------------|----------------------------------|
| `lk-jwt-service`           | All role tasks                   |
| `lk-jwt-service:install`   | Release binary, service user     |
| `lk-jwt-service:configure` | Environment file, secret, tokens |
| `lk-jwt-service:service`   | Unit, start and health check     |

## Example Playbook

```yaml
- name: LiveKit JWT Service
  hosts: lk_jwt_service_servers
  become: true
  vars:
    lk_jwt_service_enabled: true
    lk_jwt_service_livekit_url: 'wss://matrix-rtc.example.com/livekit/sfu'
    lk_jwt_service_livekit_key: 'matrix'
    lk_jwt_service_livekit_secret: '{{ vault_livekit_matrix_secret }}'
    lk_jwt_service_hs_server_name: 'example.com'
    lk_jwt_service_as_token: '{{ vault_synapse_lk_jwt_as_token }}'
    lk_jwt_service_hs_token: '{{ vault_synapse_lk_jwt_hs_token }}'
    lk_jwt_service_cs_api_url_overrides:
      example.com: 'http://127.0.0.1:8008'
  roles:
    - marcstraube.server.lk_jwt_service
```

The collection playbook `marcstraube.server.lk_jwt_service` runs the role
and nginx for the host group `lk_jwt_service_servers`;
`marcstraube.server.matrix` runs the whole Matrix stack (Synapse, Element
Web, lk-jwt-service, LiveKit, nginx) for `matrix_servers`.

## Testing

```bash
molecule test -p lk-jwt-service-archlinux
```

The default scenario runs one instance per platform: the previous release,
updated to the role default by side effect (Arch Linux and Rocky Linux 10);
Redis (Valkey) with a password, API overrides, remote publishing for listed
servers, the sanity check, debug logging and extra variables (Debian); a
listener on port 880 with `CAP_NET_BIND_SERVICE` (Rocky Linux 9); remote
publishing for every server (Rocky Linux 10). No SFU and no homeserver run:
lk-jwt-service contacts them only per request. Side effect runs the role
with invalid settings and with a wrong checksum, which fail without a
change to the binary, the files or the running service, updates the
previous release and replaces a binary changed on the host. Verify checks
the binary against the checksum of the role default, the unit, the process
user, its user namespace and capabilities, the environment file, the
permissions of the secrets and their credentials (another user cannot read
them), that the listener answers on the bind address only, the health check,
that the application service ping answers for `hs_token` only (the tokens
reached the service, in the right order), and that the journal shows the
secret files in use, the Redis connection and no secret.

## Notes

### Homeserver Registration

lk-jwt-service needs a registration on the homeserver with the same two
tokens. With `marcstraube.server.synapse` on the homeserver host (same
tokens from the vault on both sides):

```yaml
# Synapse host
synapse_matrix_rtc_transports:
  - type: 'm.livekit'
    url: 'wss://matrix-rtc.example.com/livekit/sfu'
  # Older clients (see Reverse Proxy)
  - type: 'livekit'
    url: 'wss://matrix-rtc.example.com/livekit/sfu'
    livekit_service_url: 'https://matrix-rtc.example.com/livekit/jwt'
synapse_matrix_rtc_advertise_msc4195_stable: true
synapse_app_services:
  - id: 'lk-jwt-service'
    url: null
    as_token: '{{ vault_synapse_lk_jwt_as_token }}'
    hs_token: '{{ vault_synapse_lk_jwt_hs_token }}'
    sender_localpart: '_lk_jwt_service'
    namespaces:
      users:
        - exclusive: false
          regex: '.*'
    io.element.msc4502.scopes:
      - 'urn:matrix:client:io.element.msc4502:rooms:is_joined'
    io.element.msc4512.proxy_prefix: 'rtc/livekit'
    # Where Synapse reaches lk-jwt-service: lk_jwt_service_bind on the
    # same host, the proxy path of the lk-jwt-service host otherwise
    io.element.msc4512.proxy_url: 'http://127.0.0.1:8080'
```

The synapse role enables `msc4502_enabled` and `msc4512_enabled` for this
entry. `url: null` keeps room events away from the service;
`regex: '.*'` with `exclusive: false` lets it look up the room membership of
any local user and manage their delayed leave events without claiming the
users. Synapse forwards `/_matrix/client/…/rtc/livekit/*` and
`/_matrix/federation/…/rtc/livekit/*` to `proxy_url` with the full path and
`hs_token`.

### LiveKit

The SFU needs the API key of the service and sends its webhooks to
`/sfu_webhook`, signed with the same key. With
`marcstraube.server.livekit` on the same host:

```yaml
livekit_keys:
  - name: 'matrix'
    secret: '{{ vault_livekit_matrix_secret }}'
livekit_webhook_urls:
  - 'http://127.0.0.1:8080/sfu_webhook'
livekit_webhook_api_key: 'matrix'  # pragma: allowlist secret
```

With LiveKit on another host the webhook URL points to an address of this
host that LiveKit reaches (`lk_jwt_service_bind` on an internal address, or
a proxy path limited to the LiveKit host). Without the webhook, participants
who drop off a call stay in it until the sanity check
(`lk_jwt_service_sanity_check_interval`) or their own delayed leave removes
them.

lk-jwt-service creates the LiveKit rooms through the server API itself and
recommends `livekit_room_auto_create: false` on the SFU when no other
application needs auto-create (see the
[livekit README](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/livekit/README.md#room-creation)).

### Reverse Proxy

lk-jwt-service has three kinds of callers:

- The homeserver, on the application service paths
  `/_matrix/client/…/rtc/livekit/*` and `/_matrix/federation/…/rtc/livekit/*`
  with `hs_token`. On the same host Synapse uses
  `http://127.0.0.1:8080` directly and nothing passes the proxy.
- LiveKit, on `/sfu_webhook`, signed with the API key; on the same host
  directly.
- Older clients and servers that do not use the endpoints of the homeserver
  yet: they call `/sfu/get`, `/get_token` and `/delegate_delayed_leave` of
  the service directly, under the `livekit_service_url` of the deprecated
  `livekit` transport. Only these need a public path.

The examples serve the SFU and the legacy endpoints on one host name,
`matrix-rtc.example.com`, with the SFU under `/livekit/sfu/` and
lk-jwt-service under `/livekit/jwt/`. Only the four public endpoints pass;
the application service paths and the webhook stay off the internet.

`marcstraube.server.nginx`:

```yaml
nginx_sites:
  - name: 'matrix-rtc.example.com'
    server_names:
      - 'matrix-rtc.example.com'
    type: 'custom'
    ssl:
      enabled: true
      certificate: '/etc/letsencrypt/live/matrix-rtc.example.com/fullchain.pem'
      certificate_key: '/etc/letsencrypt/live/matrix-rtc.example.com/privkey.pem'
    http_redirect: true
    locations:
      # LiveKit SFU: wss://matrix-rtc.example.com/livekit/sfu
      - path: '/livekit/sfu/'
        config: |
          proxy_pass http://127.0.0.1:7880/;
          proxy_http_version 1.1;
          proxy_set_header Upgrade $http_upgrade;
          proxy_set_header Connection $connection_upgrade;
          proxy_set_header Host $host;
          proxy_set_header X-Forwarded-For $remote_addr;
          proxy_set_header CF-Connecting-IP "";
          proxy_read_timeout 1d;
          proxy_send_timeout 1d;
      # lk-jwt-service for older clients:
      # https://matrix-rtc.example.com/livekit/jwt
      - path: '~ ^/livekit/jwt/(sfu/get|get_token|delegate_delayed_leave|healthz)$'
        config: |
          proxy_pass http://127.0.0.1:8080/$1$is_args$args;
          proxy_http_version 1.1;
          proxy_set_header Host $host;
          proxy_set_header X-Forwarded-For $remote_addr;
          proxy_set_header X-Forwarded-Proto $scheme;
```

The same as plain nginx configuration:

```nginx
server {
    listen 443 ssl;
    http2 on;
    server_name matrix-rtc.example.com;
    ssl_certificate     /etc/letsencrypt/live/matrix-rtc.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/matrix-rtc.example.com/privkey.pem;

    location /livekit/sfu/ {
        proxy_pass http://127.0.0.1:7880/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header CF-Connecting-IP "";
        proxy_read_timeout 1d;
        proxy_send_timeout 1d;
    }

    location ~ ^/livekit/jwt/(sfu/get|get_token|delegate_delayed_leave|healthz)$ {
        proxy_pass http://127.0.0.1:8080/$1$is_args$args;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Apache 2.4.47 or later (`mod_proxy`, `mod_proxy_http`, `mod_proxy_wstunnel`,
`mod_headers`, `mod_ssl`):

```apache
<VirtualHost *:443>
    ServerName matrix-rtc.example.com
    SSLEngine on
    SSLCertificateFile    /etc/letsencrypt/live/matrix-rtc.example.com/fullchain.pem
    SSLCertificateKeyFile /etc/letsencrypt/live/matrix-rtc.example.com/privkey.pem

    RequestHeader unset X-Forwarded-For
    RequestHeader unset CF-Connecting-IP

    ProxyPreserveHost On
    ProxyRequests Off
    ProxyTimeout 86400
    ProxyPass        /livekit/sfu/ http://127.0.0.1:7880/ upgrade=websocket
    ProxyPassReverse /livekit/sfu/ http://127.0.0.1:7880/
    ProxyPassMatch   "^/livekit/jwt/(sfu/get|get_token|delegate_delayed_leave|healthz)$" "http://127.0.0.1:8080/$1"
</VirtualHost>
```

`https://matrix-rtc.example.com/livekit/jwt/healthz` answers `200` when the
path works. The legacy endpoints check the identity of the user with its
homeserver over the Server-Server API, so the host needs outbound HTTPS to
your own and other homeservers.

Homeserver on another host: point `proxy_url` of the registration to a
path of the proxy on the lk-jwt-service host and let only the homeserver
through. Synapse appends the full request path to `proxy_url`:

```yaml
# Synapse host, in the synapse_app_services entry
io.element.msc4512.proxy_url: 'https://matrix-rtc.example.com/livekit/as'
```

```nginx
location /livekit/as/_matrix/ {
    allow 192.0.2.10;  # Synapse host
    deny all;
    proxy_pass http://127.0.0.1:8080/_matrix/;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
}
```

```apache
<Location "/livekit/as/_matrix/">
    Require ip 192.0.2.10
    ProxyPass "http://127.0.0.1:8080/_matrix/"
</Location>
```

With `marcstraube.server.nginx` the location goes into `locations` of the
site like the others. lk-jwt-service in turn reaches the homeserver through
its public `.well-known` delegation, or through
`lk_jwt_service_cs_api_url_overrides`.

### Restarts

A new release, a changed setting, secret or token restarts the service.
Running calls continue on the SFU; delegated leave events kept in memory
are lost without Redis (see [Redis](#redis)), and clients that request a
token during the restart retry.

### Updates

A new `lk_jwt_service_version` (with its `lk_jwt_service_checksum`) is an
update: the role downloads and checks the binary, replaces it and restarts
the service. The `update-lk-jwt-service-version` workflow of the collection
bumps the default when upstream publishes a release; the default moves with
the collection, so pin `lk_jwt_service_version` and
`lk_jwt_service_checksum` in the inventory to update only on purpose.
lk-jwt-service keeps no data on disk, so a lower version is a downgrade
without further steps: set the version and the checksums of that release
(the digests on its release page) and run the role again. The role
supports 0.10.0 and later (the 0.10 line gets security backports such as
0.10.1); for releases before 0.11.0 it also sets
`LIVEKIT_FULL_ACCESS_HOMESERVERS` to `lk_jwt_service_hs_server_name`,
without which they do not start.

lk-jwt-service is 0.x and breaks compatibility in minor releases: 0.11.0
dropped the standalone mode (the application service registration is
required, with Synapse 1.167.0 or later), removed
`LIVEKIT_FULL_ACCESS_HOMESERVERS` and made remote publishing opt-in. Read
the breaking changes of a new minor release before the update, and update
the homeserver first when the release needs a newer one.

### Firewall

The role manages no firewall rules. With the default bind address no port
of lk-jwt-service needs to be open; the clients reach it through the HTTPS
port of the proxy. With a homeserver or LiveKit on another host and
`lk_jwt_service_bind` on an internal address, open the port to those hosts
only, e.g. with
[`marcstraube.common.firewalld`](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/firewalld/README.md):

```yaml
firewalld_rich_rules:
  - zone: 'public'
    rule: 'rule family="ipv4" source address="10.0.0.20" port port="8080" protocol="tcp" accept'
```

The listener has no TLS: keep such traffic on a private network or a
WireGuard tunnel, or use the proxy path above.

### Files

| Path                                         | Content                                   |
|----------------------------------------------|-------------------------------------------|
| `/usr/local/bin/lk-jwt-service`              | Release binary                            |
| `/etc/lk-jwt-service/config.env`             | Environment of the service (root, `0600`) |
| `/etc/lk-jwt-service/livekit-secret`         | LiveKit API secret (root, `0600`)         |
| `/etc/lk-jwt-service/registration.yaml`      | `as_token` and `hs_token` (root, `0600`)  |
| `/etc/lk-jwt-service/redis.env`              | Redis password, if set (root, `0600`)     |
| `/etc/systemd/system/lk-jwt-service.service` | Unit of the role                          |
| `/run/credentials/lk-jwt-service.service/`   | Secret and tokens while the service runs  |

## References

Related roles:

- [marcstraube.server.synapse](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/synapse/README.md)
  — homeserver with the application service registration
- [marcstraube.server.livekit](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/livekit/README.md)
  — LiveKit SFU, API key and webhook
- [marcstraube.server.nginx](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/nginx/README.md)
  — TLS reverse proxy for the public paths
- [marcstraube.server.apache](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/apache/README.md)
  — TLS reverse proxy for the public paths
- [marcstraube.server.valkey](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/valkey/README.md)
  — Redis-compatible store for the delegated leave events
- [marcstraube.common.firewalld](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/firewalld/README.md)
  — firewall rules for a listener on an internal address

External:

- [lk-jwt-service](https://github.com/element-hq/lk-jwt-service)
- [lk-jwt-service deployment](https://github.com/element-hq/lk-jwt-service/blob/main/docs/deployment.md)
- [lk-jwt-service configuration](https://github.com/element-hq/lk-jwt-service/blob/main/docs/configuration.md)
- [lk-jwt-service security notes](https://github.com/element-hq/lk-jwt-service/blob/main/docs/security.md)
- [lk-jwt-service releases](https://github.com/element-hq/lk-jwt-service/releases)
- [Element Call self-hosting](https://github.com/element-hq/element-call/blob/main/docs/self_hosting.md)

## License

MIT

## Author

Marc Straube
