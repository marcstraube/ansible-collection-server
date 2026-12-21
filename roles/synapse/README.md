# marcstraube.server.synapse

Installs and configures [Synapse](https://element-hq.github.io/synapse/latest/),
the Matrix homeserver of Element, with PostgreSQL, federation, discovery,
MatrixRTC (Element Call), application services and initial accounts.

## Description

Synapse serves the Matrix client and federation APIs. The role installs it
in one of two ways (`synapse_install_method`):

- `package` (default): the distribution package, `matrix-synapse` from the
  Arch Linux `extra` repository or `matrix-synapse-py3` from the Debian
  repository of the Matrix.org Foundation (`packages.matrix.org`)
- `container`: the official image `docker.io/matrixdotorg/synapse` in a
  rootless Podman container under the system user `synapse`

Rocky Linux has no package of Synapse, and the Arch Linux and Debian packages
exist for x86_64 only: there the role falls back to the container method,
whatever `synapse_install_method` says. The role never installs Synapse with
pip.

The role writes `homeserver.yaml` from its variables, the log
configuration, the secret files and the registration files of the
application services. Synapse listens on `127.0.0.1:8008` with the client
and federation APIs; a TLS reverse proxy on the same host publishes both
(see [Reverse Proxy](#reverse-proxy)). Open registration stays off: the
role creates the accounts of `synapse_users`, further accounts come from
the Admin API or an application service.

With the package method the role keeps the unit of the package
(`synapse.service` on Arch Linux, `matrix-synapse.service` on Debian) and
adds a drop-in with the sandboxing of the upstream example units, the
secrets as systemd credentials and the dependency on a local PostgreSQL
unit. With the container method the role writes `synapse.service`, which
runs the image as the `synapse` user with the host network, without
capabilities and with `no-new-privileges`.

## Requirements

- ansible-core >= 2.19
- Synapse 1.167.0 or later (the package or `synapse_version`)
- PostgreSQL 14 or later, e.g. from
  [`marcstraube.server.postgresql`](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/postgresql/README.md)
  (see [Database](#database))
- Container method: Podman, e.g. from
  [`marcstraube.common.podman`](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/podman/README.md).
  The role installs `acl` (tasks run as the service user when Ansible
  connects as an unprivileged user) and, with SELinux, `semanage`
  (`policycoreutils-python-utils`): it labels the configuration and the
  data directory `container_file_t` in the file context policy, since
  rootless Podman cannot relabel the directory owned by root
- A TLS reverse proxy on the same host, e.g.
  [`marcstraube.server.nginx`](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/nginx/README.md)
  or
  [`marcstraube.server.apache`](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/apache/README.md)

### Required Collections

- `community.general`
- `community.postgresql` (PostgreSQL)
- `containers.podman` (container method)

## Supported Platforms

| Platform                  | Notes                                                          |
|---------------------------|----------------------------------------------------------------|
| Arch Linux                | Package `matrix-synapse` (x86_64); container otherwise         |
| Debian Trixie             | Package from packages.matrix.org (x86_64); container otherwise |
| EL 9 (Rocky, Alma, RHEL)  | Container; PostgreSQL 13 of AppStream is too old               |
| EL 10 (Rocky, Alma, RHEL) | Container                                                      |

Other distributions in the same os_family (EndeavourOS, Manjaro, Ubuntu, Mint,
Fedora) should work but are not actively tested. Use distro-specific vars
overrides if needed.

## Role Variables

### Role Control

| Variable                  | Default | Description                       |
|---------------------------|---------|-----------------------------------|
| `synapse_enabled`         | `false` | Enable the role                   |
| `synapse_service_enabled` | `true`  | Enable and start the Synapse unit |

### Installation

| Variable                     | Default                            | Description                                      |
|------------------------------|------------------------------------|--------------------------------------------------|
| `synapse_install_method`     | `'package'`                        | `package` or `container`                         |
| `synapse_version`            | `'1.167.1'`                        | Image tag (`v<version>`) of the container method |
| `synapse_packages_state`     | `'present'`                        | Debian: `present` or `latest`                    |
| `synapse_packages_minimum`   | `''`                               | Lowest package version (string or mapping)       |
| `synapse_repo_uris`          | packages.matrix.org                | Debian repository                                |
| `synapse_repo_signed_by`     | key of packages.matrix.org         | URL or content of the repository key             |
| `synapse_podman_image`       | `'docker.io/matrixdotorg/synapse'` | Image of the container method                    |
| `synapse_podman_pull_policy` | `'missing'`                        | `missing`, `always` or `never`                   |
| `synapse_podman_extra_args`  | `[]`                               | Further arguments of `podman run`                |
| `synapse_subid_start`        | `296608`                           | First subordinate UID/GID of `synapse`           |
| `synapse_subid_count`        | `65536`                            | Size of that range                               |
| `synapse_update_restore`     | `''`                               | Backup set to restore (pass with `-e`)           |

The package method installs the release of the distribution repository and
ignores `synapse_version`: the Debian repository only lists its newest
release, so a pinned version would fail on a new host after the next
upstream release. Both package methods fail before any change when the
package carries a release older than 1.167.0. The subordinate ID range must
not overlap the ranges of other rootless users of the host (the defaults of
the n8n, activepieces and sogo roles of this collection end below
`296608`). The role records the range the podman storage of the service
user was built for in `/var/lib/synapse/subid-range`. When the inventory
sets another range, it stops Synapse, runs `podman system reset --force`
for the service user, removes what is left of its image storage
(`~/.local/share/containers/storage`) as root, runs
`podman system migrate`, pulls the image again and starts Synapse: a migrate alone leaves the image layers owned by IDs
of the old range, and Synapse does not start from them. The podman storage
of the service user holds the image only; data and configuration are bind
mounts and stay. A named volume passed through `synapse_podman_extra_args`
lives in that storage and the reset deletes it. With
`synapse_podman_pull_policy: never` the role fails instead and names the
steps to take by hand.

### Server

| Variable                 | Default         | Description                                             |
|--------------------------|-----------------|---------------------------------------------------------|
| `synapse_server_name`    | `''`            | Server name, the domain part of the user IDs (required) |
| `synapse_public_baseurl` | `''`            | `https://` URL of the client API (required)             |
| `synapse_report_stats`   | `false`         | Send anonymous usage statistics to matrix.org           |
| `synapse_port`           | `8008`          | Port of the listener                                    |
| `synapse_bind_addresses` | `['127.0.0.1']` | Addresses of the listener                               |

> **Warning:** `synapse_server_name` cannot change once Synapse has run.
> It is part of every user ID, room alias and signed event; Synapse refuses
> to start with another name on an existing database, and other servers
> refuse events signed for the old name. Choose it before the first run,
> usually the bare domain (`example.com`), with the homeserver itself on a
> host such as `matrix.example.com` (see [Discovery](#discovery)).

`synapse_public_baseurl` is the URL the clients use, e.g.
`https://matrix.example.com/`; the role adds the trailing slash.

### Secrets

| Variable                             | Default | Description                                           |
|--------------------------------------|---------|-------------------------------------------------------|
| `synapse_registration_shared_secret` | `''`    | Secret of the shared-secret registration API          |
| `synapse_macaroon_secret_key`        | `''`    | Key that signs access and login tokens                |
| `synapse_form_secret`                | `''`    | Key that signs the forms of consent and fallback auth |

Set them from the vault (single words of at least 16 characters, e.g.
`openssl rand -hex 32`). The
role writes each set secret to a file of its own and points the `*_path`
option of Synapse at it; `homeserver.yaml` never contains them. It holds
the database password (`synapse_db_password`), which is why it is readable
for the group of the service (`0640`), and the task that writes it shows no
diff, also under `--check --diff`. Package
method: the files in `<config dir>/secrets/` are readable for root only and
reach Synapse as systemd credentials (`LoadCredential`). Container method:
the files are readable for the group `synapse` and mounted read-only.

A secret left empty is generated by Synapse: the registration secret on the
first start in `<data dir>/registration_shared_secret`, the macaroon key is
then derived from it, and the form secret from the signing key. Synapse also
creates the signing key of the server (`<data dir>/signing.key`) and keeps
it: the key identifies the server to other servers and belongs in the
backup (see [Backup](#backup)).

### Database

| Variable                 | Default        | Description                                          |
|--------------------------|----------------|------------------------------------------------------|
| `synapse_db_type`        | `'postgresql'` | `postgresql` or `sqlite`                             |
| `synapse_db_host`        | `'127.0.0.1'`  | Database host                                        |
| `synapse_db_port`        | `5432`         | Database port                                        |
| `synapse_db_name`        | `'synapse'`    | Database name                                        |
| `synapse_db_user`        | `'synapse'`    | Database user                                        |
| `synapse_db_password`    | `''`           | Database password (PostgreSQL, from the vault)       |
| `synapse_db_tls`         | `false`        | Connect with TLS (`verify-full`)                     |
| `synapse_db_tls_ca_file` | `''`           | CA certificate of the server (with `synapse_db_tls`) |
| `synapse_db_create`      | `true`         | Create user and database (local server only)         |
| `synapse_db_service`     | `''`           | Unit of the local server (empty: detected)           |
| `synapse_db_cp_min`      | `5`            | Minimum connections of the pool                      |
| `synapse_db_cp_max`      | `10`           | Maximum connections of the pool                      |

With a server on this host (`synapse_db_host` `127.0.0.1`, `::1` or
`localhost`) the role creates the user and the database as Synapse requires
them: owned by the user, encoding `UTF8`, collation and character type `C`,
from `template0`. Before any change it asks the local server for its
version and fails below PostgreSQL 14, which Synapse refuses. A server on
another host is created by its administrator the same way:

```sql
CREATE ROLE synapse LOGIN PASSWORD '...';
CREATE DATABASE synapse OWNER synapse ENCODING 'UTF8'
  LC_COLLATE 'C' LC_CTYPE 'C' TEMPLATE template0;
```

Synapse checks the version and the locale of a remote server at its start.
Without `synapse_db_tls` the role warns about a remote server: the password
and the queries cross the network in cleartext.

Rocky Linux 9 ships PostgreSQL 13 in AppStream, which is too old: enable a
newer module stream before installing the server (`dnf module enable
postgresql:16`) or use `postgresql_repo: 'pgdg'` of
`marcstraube.server.postgresql`.

`sqlite` keeps the database in `<data dir>/homeserver.db`. Upstream: "SQLite
is only acceptable for testing purposes. SQLite should not be used in a
production server." Synapse has a script to move to PostgreSQL later
(`synapse_port_db`).

### Federation

| Variable                              | Default | Description                                        |
|---------------------------------------|---------|----------------------------------------------------|
| `synapse_federation_enabled`          | `true`  | Federate with other servers                        |
| `synapse_federation_domain_whitelist` | `[]`    | Federate with these server names only (empty: all) |

`synapse_federation_enabled: false` writes an empty
`federation_domain_whitelist`: Synapse then accepts no event from another
server and sends none, and its users only meet users of this server.
A whitelist limits federation to the listed server names, e.g. the servers
of partner organizations. Synapse still answers on its federation API in
both cases, so with federation off keep port `8448` closed and publish only the client API
(see [Firewall](#firewall)).

### Discovery

| Variable                                  | Default | Description                                     |
|-------------------------------------------|---------|-------------------------------------------------|
| `synapse_extra_well_known_client_content` | `{}`    | Further keys of `/.well-known/matrix/client`    |
| `synapse_serve_server_wellknown`          | `false` | Serve `/.well-known/matrix/server` from Synapse |

Synapse serves `/.well-known/matrix/client` with `m.homeserver` (from
`synapse_public_baseurl`), the MatrixRTC foci (see [MatrixRTC](#matrixrtc))
and the keys of `synapse_extra_well_known_client_content`. Clients and
other servers ask for the well-known files on the server name
(`https://example.com/.well-known/matrix/...`), so the web server of the
server name proxies the client file to Synapse and serves the server file
itself (see [Delegation](#delegation)).

### MatrixRTC

| Variable                                      | Default              | Description                           |
|-----------------------------------------------|----------------------|---------------------------------------|
| `synapse_matrix_rtc_transports`               | `[]`                 | Transports (LiveKit) for Element Call |
| `synapse_matrix_rtc_advertise_msc4195_stable` | `false`              | Advertise stable LiveKit endpoints    |
| `synapse_max_event_delay_duration`            | `'24h'` (transports) | Longest event delay (empty: off)      |
| `synapse_rc_delayed_event_mgmt`               | 1/s, burst 20        | Rate limit of delayed events          |
| `synapse_experimental_features`               | `{}`                 | Further `msc<n>_enabled` features     |

Each transport is a mapping with `type` and the URLs of the LiveKit
deployment:

- `type: 'm.livekit'` with `url`, the WebSocket URL of the LiveKit SFU
  (`wss://...`); current clients
- `type: 'livekit'` with `url` (the LiveKit SFU) and/or
  `livekit_service_url` (the URL of lk-jwt-service); the deprecated type of
  older clients

Synapse returns the transports on `GET /_matrix/client/v1/rtc/transports`.
Every transport with `livekit_service_url` also goes to the well-known file
as `org.matrix.msc4143.rtc_foci` for older clients. With transports the
role enables the features Element Call needs: `msc3266_enabled` (room
summaries), `msc4143_enabled` (MatrixRTC transports), `msc4222_enabled`
(sync state after), delayed events up to 24 hours and their rate limit.
Element Call also recommends a higher message rate limit; set it through
`synapse_config_extra` when calls send many events:

```yaml
synapse_config_extra:
  rc_message:
    per_second: 0.5
    burst_count: 30
```

lk-jwt-service 0.11 runs as an application service of Synapse: its
registration goes to `synapse_app_services` (see below), and LiveKit comes
from
[`marcstraube.server.livekit`](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/livekit/README.md).
The role enables `msc4502_enabled` and `msc4512_enabled` when a
registration carries `io.element.msc4502.scopes` or
`io.element.msc4512.proxy_prefix`; set
`synapse_matrix_rtc_advertise_msc4195_stable: true` for lk-jwt-service 0.10
and later:

```yaml
synapse_matrix_rtc_transports:
  - type: 'm.livekit'
    url: 'wss://matrix-rtc.example.com/livekit/sfu'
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
    io.element.msc4512.proxy_url: 'http://127.0.0.1:8080'
```

The `m.livekit` URL must be the `LIVEKIT_URL` of lk-jwt-service. Since
0.11, `LIVEKIT_REMOTE_CAN_PUBLISH_HOMESERVERS` of lk-jwt-service is empty:
users of other servers join calls only when it lists their servers. The
experimental features follow the release of Synapse and may change with an
update (see [Updates](#updates)).

### Application Services

| Variable               | Default | Description                                           |
|------------------------|---------|-------------------------------------------------------|
| `synapse_app_services` | `[]`    | Registrations of application services (bridges, bots) |

Each entry is the content of a registration file: `id`, `url` (or `null`),
`as_token`, `hs_token`, `sender_localpart` and `namespaces` are required,
further keys (`rate_limited`, `protocols`, `receive_ephemeral`,
`io.element.*`, ...) pass through unchecked. The tokens come from the vault
and must be unique. The role writes `<config dir>/appservices/<id>.yaml`
(root:synapse, `0640`), lists the files in `app_service_config_files` and
removes the files of removed entries. The application service needs the
same registration (or its tokens): hand it to its host in the inventory, the
role does not copy files between hosts.

### Accounts

| Variable        | Default | Description                                            |
|-----------------|---------|--------------------------------------------------------|
| `synapse_users` | `[]`    | Accounts: `name`, `password` (from the vault), `admin` |

```yaml
synapse_users:
  - name: 'admin'
    password: '{{ vault_synapse_admin_password }}'
    admin: true
```

The role registers each account once through the shared-secret
registration API (`register_new_matrix_user --exists-ok`); the password
goes through standard input and never appears on a command line or in the
output. An existing account stays as it is: the password and the admin
flag only apply on its creation. Change them later in a client or through
the [Admin API](https://element-hq.github.io/synapse/latest/admin_api/user_admin_api.html)
(`PUT /_synapse/admin/v2/users/<user_id>` with `password` or `admin`), and
remove the entry, or keep it as documentation, afterwards. A check run
registers nothing and does not list the accounts it would create.

### Logging and Service

| Variable                | Default  | Description                                        |
|-------------------------|----------|----------------------------------------------------|
| `synapse_log_level`     | `'INFO'` | `DEBUG`, `INFO`, `WARNING`, `ERROR`, `CRITICAL`    |
| `synapse_ready_timeout` | `300`    | Seconds to wait for the health check after a start |

Synapse logs to the journal of its unit. The first start creates the
database schema, which takes a minute.

A run with the service tasks (`synapse:service`) that changes the
configuration of a running Synapse tests it with the running release
(`python -m synapse.config`) before the restart: a refused configuration
fails the run and the server keeps serving with the configuration it
loaded. The refused files stay in place, so fix the inventory and run the
role again before Synapse restarts (reboot, backup timer). The package
method skips the test when a secret changed (systemd hands the secrets over
at the restart); a failing start then fails the run. A run limited to
`synapse:configure` restarts without the test. The output of the test and
the journal can quote values of the configuration, secrets included: the
role names the command to run on the host instead of showing them.

### Extra Configuration

| Variable               | Default | Description                                        |
|------------------------|---------|----------------------------------------------------|
| `synapse_config_extra` | `{}`    | Further settings of `homeserver.yaml`, merged last |

`synapse_config_extra` merges into `homeserver.yaml` last, recursively:

```yaml
synapse_config_extra:
  max_upload_size: '100M'
  url_preview_enabled: false
  admin_contact: 'mailto:admin@example.com'
```

It must not set the settings the role writes: `server_name`,
`public_baseurl`, `pid_file`, `report_stats`, `listeners`, `database`,
`log_config`, `media_store_path`, `signing_key_path`, the secrets and their
`*_path` options, `federation_domain_whitelist`, `serve_server_wellknown`,
`extra_well_known_client_content`, `matrix_rtc`,
`max_event_delay_duration`, `rc_delayed_event_mgmt`,
`experimental_features` and `app_service_config_files`. The failure names
the role variable to use instead. Synapse ignores keys it does not know
(check the spelling against the
[configuration manual](https://element-hq.github.io/synapse/latest/usage/configuration/config_documentation.html));
an invalid value stops its start, and the role then fails and names the
`journalctl` command that shows the reason.

### Validation

Before any change the role checks the settings: the install method and the
version, the server name and the `https://` base URL, ports and addresses,
the database settings, single-word secrets, federation whitelist entries,
the transports (type and URLs), the registrations of the application
services (required keys, an id usable as a file name, unique tokens of at
least 16 characters), the accounts (user names, unique names, a password,
a boolean `admin`), lists that are lists, and the reserved keys of
`synapse_config_extra`. The failure messages never show a secret, a token
or a password: transports, application services and accounts are named by
their index.

## Tags

| Tag                 | Scope                                       |
|---------------------|---------------------------------------------|
| `synapse`           | All role tasks                              |
| `synapse:backup`    | Backup script, service and timer            |
| `synapse:install`   | Package or image, package update, user      |
| `synapse:database`  | PostgreSQL user and database (local server) |
| `synapse:configure` | `homeserver.yaml`, secrets, registrations   |
| `synapse:service`   | Image update, restore, unit, health check   |
| `synapse:accounts`  | Accounts of `synapse_users`                 |

The update checks (installed release, downgrade guard, set to restore)
run with every tag, like the validation; a refused downgrade fails every
run until it is resolved. With the container method the release moves
with `synapse:service` only: it tests the configuration with the new
image, stops Synapse, takes the pre-update set or restores a set and
starts the new unit. With backups on without the backup script
(`synapse:backup`), without the image of a set to restore, or after a
change of the subordinate ID range not yet written by `synapse:install`,
it fails before it stops Synapse, so run updates, restores and range
changes with the whole role (tag `synapse`). `synapse:install` alone
never moves the release of the container method; after an image pull it
restarts a running Synapse, except while a backup set runs, when the unit
does not exist yet, when the run changes the release or restores a set,
or when the ID range differs from the one the podman storage was built
for; the next full run applies these. With the package method the
package moves with `synapse:install`: it takes the pre-update set
(Debian), updates the package, restarts Synapse on a replaced release
after a configuration test and lets scheduled sets run again once
Synapse answers on the installed release; a restore still needs
`synapse:service`. Skipping the `always` tag skips the update checks; a
run with `synapse:service` then fails before it stops Synapse or moves
the release.

## Example Playbook

```yaml
- name: Synapse
  hosts: synapse_servers
  become: true
  vars:
    postgresql_enabled: true
    synapse_enabled: true
    synapse_server_name: 'example.com'
    synapse_public_baseurl: 'https://matrix.example.com/'
    synapse_db_password: '{{ vault_synapse_db_password }}'
    synapse_registration_shared_secret: '{{ vault_synapse_registration_shared_secret }}'
    synapse_macaroon_secret_key: '{{ vault_synapse_macaroon_secret_key }}'
    synapse_form_secret: '{{ vault_synapse_form_secret }}'
    synapse_users:
      - name: 'admin'
        password: '{{ vault_synapse_admin_password }}'
        admin: true
  roles:
    - marcstraube.server.postgresql
    - marcstraube.server.synapse
```

The collection playbook `marcstraube.server.synapse` runs PostgreSQL (when
enabled and local), Synapse and nginx for the host group `synapse_servers`.

## Testing

```bash
molecule test -p synapse-archlinux
molecule test -s selinux
```

The default scenario runs one instance per platform: the package with
PostgreSQL, two MatrixRTC transports, the lk-jwt-service registration and a
federation whitelist (Arch Linux); the package from packages.matrix.org with
PostgreSQL, every secret from the inventory and federation off (Debian); the
container with SQLite and the secrets Synapse generates (Rocky Linux 9); and
the container with PostgreSQL, a transport and a bridge registration, from
an older release (Rocky Linux 10). Prepare installs the previous release of
the package on Arch Linux and Debian; on Debian a `policy-rc.d` that exits
101 keeps the package scripts from starting services, so every start of
Synapse comes from the role. Side effect runs the role with invalid
settings, which fail before any change and without a secret in any
message; then a minimum the repository does not offer, which fails without
a change; then the package update with `latest` and the full repository
version as the minimum, which must end with exactly one start of Synapse on
the new release. It writes two scheduled backup sets, updates the container
instance (with a pre-update set), refuses its downgrade without a set,
creates an account after the backup and restores a set on every instance
(the pre-update set together with the older release on Rocky Linux 10).
Verify checks the unit, that the client API answers on `127.0.0.1` only, the
configuration (federation, experimental features, secret paths), the owners
and permissions of the secret and registration files, the sandbox of the
package unit, the image of the container, the login of every account and
the admin flags, the client well-known file with the MatrixRTC foci, the
transports endpoint, every application service through `whoami` with its
`as_token`, the backup script, directory and timer, the retention and the
contents of a set, and that the account created after the backup is gone
after the restore.

The `selinux` scenario is local only (it needs Vagrant with the libvirt
provider; CI runs the Podman scenarios only): Rocky Linux 9 and 10 VMs
(`cloud-image/rocky-9`, `cloud-image/rocky-10`) with SELinux enforcing run
the container method. Verify checks that the mode is still enforcing, the
unit runs, the client API answers, an application service logs in, the
mounted directories carry `container_file_t` and the audit log holds no AVC
denial of the container.

## Notes

### Reverse Proxy

Synapse serves the client API (`/_matrix`, `/_synapse/client`) and the
federation API (`/_matrix/federation`, `/_matrix/key`) on its listener
without TLS. The proxy passes them on with the original `Host` and the
client address in `X-Forwarded-For` (`x_forwarded` is on), without
rewriting the path (no trailing slash in `proxy_pass`), and with a body
limit at least as large as `max_upload_size` (default 50 MiB). Federation
uses port 443 with delegation (see below) or 8448 without it. The Admin
API (`/_synapse/admin`) stays off the proxy unless admins need it from
outside.

nginx:

```nginx
server {
    listen 443 ssl;
    listen [::]:443 ssl;
    http2 on;
    server_name matrix.example.com;

    location ~ ^(/_matrix|/_synapse/client) {
        proxy_pass http://127.0.0.1:8008;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Host $host:$server_port;
        client_max_body_size 50M;
        proxy_http_version 1.1;
    }
}
```

Apache:

```apache
<VirtualHost *:443>
    ServerName matrix.example.com
    SSLEngine on
    AllowEncodedSlashes NoDecode
    RequestHeader set "X-Forwarded-Proto" expr=%{REQUEST_SCHEME}
    ProxyPreserveHost on
    ProxyPass /_matrix http://127.0.0.1:8008/_matrix nocanon
    ProxyPassReverse /_matrix http://127.0.0.1:8008/_matrix
    ProxyPass /_synapse/client http://127.0.0.1:8008/_synapse/client nocanon
    ProxyPassReverse /_synapse/client http://127.0.0.1:8008/_synapse/client
    LimitRequestBody 52428800
</VirtualHost>
```

### Delegation

With the server name `example.com` and the homeserver on
`matrix.example.com`, the web server of `example.com` tells clients and
other servers where Synapse is. It proxies the client file to Synapse
(which adds the MatrixRTC foci and the extra content) with the CORS header
web clients need, and serves the server file itself:

```nginx
# server block of example.com
location = /.well-known/matrix/client {
    proxy_pass https://matrix.example.com;
    proxy_set_header Host matrix.example.com;
    proxy_ssl_server_name on;
    proxy_hide_header Access-Control-Allow-Origin;
    add_header Access-Control-Allow-Origin "*" always;
}

location = /.well-known/matrix/server {
    default_type application/json;
    add_header Access-Control-Allow-Origin "*" always;
    return 200 '{"m.server": "matrix.example.com:443"}';
}
```

Apache:

```apache
# virtual host of example.com
SSLProxyEngine on
<Location "/.well-known/matrix/client">
    ProxyPass https://matrix.example.com/.well-known/matrix/client
    Header always set Access-Control-Allow-Origin "*"
</Location>
Alias /.well-known/matrix/server /var/www/well-known/matrix-server.json
<Location "/.well-known/matrix/server">
    ForceType application/json
    Header always set Access-Control-Allow-Origin "*"
</Location>
```

with `/var/www/well-known/matrix-server.json` containing
`{"m.server": "matrix.example.com:443"}`. The proxy of
`matrix.example.com` must then also publish `/.well-known/matrix/client`
(add `/.well-known/matrix` to the locations above). With
`synapse_serve_server_wellknown: true` Synapse serves the server file
itself on its listener instead, with `m.server` set to the host and port of
`synapse_public_baseurl`; use it when the server name and the homeserver
share a host. Without a server file other servers connect to port 8448 of
the server name.

### Firewall

The role manages no firewall rules. Synapse listens on `127.0.0.1` by
default; the proxy publishes it. The listener speaks plain HTTP and takes
the client address from `X-Forwarded-For`: with an address beyond the
loopback interface in `synapse_bind_addresses` (proxy on another host) the
role warns, reach the port only from the proxy over a private network or
WireGuard and restrict it in the firewall. With
[`marcstraube.common.firewalld`](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/firewalld/README.md),
open `443/tcp` (clients and, with delegation to port 443, federation) and,
with federation over the default port, `8448/tcp`. With
`synapse_federation_enabled: false` keep `8448` closed and leave the
`/_matrix/federation` and `/_matrix/key` paths off the proxy.

### Backup

The role deploys `/usr/local/bin/synapse-backup`, which writes one backup
set: a subdirectory of `synapse_backup_dir` with `data.tar.gz` (the data
directory: media store, signing key, a registration secret Synapse
generated), `config.tar.gz` (the configuration directory: `homeserver.yaml`,
the secret files, the application service registrations), `VERSION` and
the database: `db.dump` (`pg_dump -Fc`) with PostgreSQL on this host, or
`homeserver.db` with SQLite, copied through the SQLite backup API (a
consistent copy, not a file copy). A database on another host is backed up
there. A set is written as `.partial-<name>` and gets its name once
complete (`VERSION` last); a failed run removes the partial directory, and
only complete sets count for the retention and the restore. Runs of the
script wait for each other (`flock` on `/run/synapse-backup.lock`). Two
kinds of sets have a count-based retention each:

| Kind       | Set name                                  | Written by | Kept                         |
|------------|-------------------------------------------|------------|------------------------------|
| scheduled  | `synapse-scheduled-<version>-<timestamp>` | the timer  | `synapse_backup_keep`        |
| pre-update | `synapse-<version>-<timestamp>`           | the update | `synapse_backup_update_keep` |

| Variable                       | Default                  | Description                                    |
|--------------------------------|--------------------------|------------------------------------------------|
| `synapse_backup_enabled`       | `true`                   | Write backup sets                              |
| `synapse_backup_dir`           | `'/var/backups/synapse'` | Sets (root, `0700`), not in the data directory |
| `synapse_backup_keep`          | `7`                      | Scheduled sets to keep                         |
| `synapse_backup_update_keep`   | `3`                      | Pre-update sets to keep                        |
| `synapse_backup_stop_service`  | `true`                   | Stop Synapse while a scheduled set is written  |
| `synapse_backup_timer_enabled` | `true`                   | Enable the `synapse-backup.timer`              |
| `synapse_backup_on_calendar`   | `'daily'`                | Schedule (systemd `OnCalendar`)                |

A scheduled set is taken with Synapse stopped, for a database and a media
store of the same moment; the service starts again when the script exits,
also after a failure. `systemctl start synapse-backup.service` takes a
scheduled set at any time. The sets hold the secrets and the signing key:
keep `synapse_backup_dir` off shared storage, or copy it encrypted.

Every set is a full copy of the data directory, media store included, and
of the database: the sets take about (`synapse_backup_keep` +
`synapse_backup_update_keep`) times that size, and a scheduled set keeps
Synapse stopped while it is written. With a large media store lower the
counts, put `synapse_backup_dir` on another disk, or set
`synapse_backup_stop_service: false`.

`synapse_backup_enabled: false` stops the timer and skips the pre-update
set; the script, the units and the existing sets stay, and
`synapse_update_restore` is refused.

### Updates

Package method. `synapse_packages_state: 'present'` installs a missing
package and never updates. On Debian `latest` updates the Synapse packages
of packages.matrix.org; pass it for a targeted update, together with the
release that carries a fix:

```bash
ansible-playbook site.yml --tags synapse \
  -e synapse_packages_state=latest -e synapse_packages_minimum=1.167.1
```

The minimum is an upstream version (every distribution release of it
counts) or the full distribution version (`1.167.1+trixie1`), or a mapping
per platform for mixed hosts (keys `<os_family>-<major>` or `<os_family>`;
a host without a matching key fails):

```yaml
synapse_packages_minimum:
  Debian-13: '1.167.1+trixie1'
  Archlinux: '1.167.1'
```

The role checks the minimum against the repository before any change (a
release the repository does not offer yet fails without a change) and
against the installed package afterwards, and reports the old and the new
version. On Debian it writes a pre-update backup set before the update. Synapse is
Python, so the running server keeps the old release in memory after the
package changed: while its `/_synapse/admin/v1/server_version` names
another release than the installed package, the role tests the
configuration with the new release (`python -m synapse.config`) and
restarts Synapse right away; a configuration the new release refuses fails
the run, and the old server keeps running.

Arch Linux updates Synapse with the system upgrade; updating single
packages is a partial upgrade there, so `latest` does not change the
package. Run the role with `latest` after the upgrade to restart Synapse
on the new release and to check the minimum. The role sets no `IgnorePkg` lock:
matrix-synapse is built against the Python of the repository, and a held
package breaks with the next Python minor release; Synapse migrates the
database forward at its start and upgrades in place. The upgrade replaces
the package before the role runs, so there is no pre-update set on Arch
Linux: the newest scheduled set is the way back.

Container method:

| Variable                 | Default | Description                            |
|--------------------------|---------|----------------------------------------|
| `synapse_update_restore` | `''`    | Backup set to restore (pass with `-e`) |

A change of `synapse_version` on a host with a deployed container is an
update; run the whole role for it (tag `synapse`), since the update spans
the install, configure and service tasks. The role pulls the new image,
writes the configuration of the run and tests it with the new image first
(a refused configuration fails before anything stops), then stops
Synapse, writes a pre-update backup set and starts the new release, which
migrates the database before `/health` answers. A failing pre-update set
starts Synapse again on the old release. The update waits for a running
scheduled backup, and scheduled sets refuse to start (marker
`/run/synapse-update-in-progress`) until the role run sees Synapse healthy
again, or the host reboots. The `update-synapse-version` workflow of the
collection bumps the default when upstream publishes a release; pin
`synapse_version` in the inventory to update only on purpose. Read the
[upgrade notes](https://element-hq.github.io/synapse/latest/upgrade.html)
before an update. Experimental features may change between releases;
lk-jwt-service names the Synapse release it needs.

With `synapse_backup_enabled: false` a version change runs without a
pre-update set and without a way back; the role warns about it.

The database migrations are forward-only, so a lower version is refused
unless a backup set of that version is restored with it:

```bash
ansible-playbook site.yml --tags synapse \
  -e synapse_version=1.167.0 \
  -e synapse_update_restore=synapse-1.167.0-20261214T120000
```

A restore repeated after a failed one takes no further pre-update set,
so the set taken before the failed run stays; any other run after a failed
one takes its pre-update set as usual. The role tells a repeated restore by
the update marker of the failed run, which lives in `/run`: after a reboot
the repeated restore takes a further pre-update set, which counts against
`synapse_backup_update_keep`.

`synapse_update_restore` works with both methods (with the package method
the set has to carry the installed release). A restore needs an installed
instance, as a run of the role leaves it, and the database on this host
(PostgreSQL) or SQLite; a database on another host is restored there by
hand and the role refuses the restore. The role checks the files of the
set before it stops anything, takes a fresh pre-update set, replaces the
data directory, recreates the database from its dump (or copies
`homeserver.db` back), starts Synapse and waits for `/health`. The
configuration in the set is not restored: the role writes it from the
inventory. Unset `synapse_update_restore` after the run.

Debian: the package keeps `server_name` and `report_stats` in
`/etc/matrix-synapse/conf.d/`, which the unit reads after
`homeserver.yaml`; the role writes them with its values, unquoted, so the
package scripts of an update leave them alone. On a new host the role masks
the unit before the package is installed, so the package does not start
Synapse with its sample configuration (which would create an SQLite
database and a signing key of its own).

### Files

| Path                                        | Content                                   |
|---------------------------------------------|-------------------------------------------|
| `<config dir>/`                             | Configuration directory                   |
| `<config dir>/homeserver.yaml`              | Configuration (root:group, `0640`)        |
| `<config dir>/log_config.yaml`              | Log configuration                         |
| `<config dir>/secrets/`                     | Secrets (see [Secrets](#secrets))         |
| `<config dir>/appservices/<id>.yaml`        | Registrations (root:group, `0640`)        |
| `<data dir>/`                               | Signing key, media store, SQLite database |
| `/etc/systemd/system/<unit>.d/ansible.conf` | Drop-in of the package unit               |
| `/etc/systemd/system/synapse.service`       | Unit of the container method              |
| `/usr/local/bin/synapse-backup`             | Backup script (root, `0750`)              |
| `/etc/systemd/system/synapse-backup.*`      | Service and timer of the backup           |
| `<backup dir>/`                             | Backup sets (root, `0700`)                |

`<config dir>` is `/etc/synapse` (Arch Linux package, container) or
`/etc/matrix-synapse` (Debian package); `<data dir>` is `/var/lib/synapse`
(Arch Linux package), `/var/lib/matrix-synapse` (Debian package) or
`/var/lib/synapse/data` (container; the home `/var/lib/synapse/home` of the
service user next to it holds the Podman storage, and `/var/lib/synapse`
belongs to root, so the service user cannot replace either directory).

## References

Related roles:

- [marcstraube.server.postgresql](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/postgresql/README.md)
  — database server
- [marcstraube.server.nginx](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/nginx/README.md)
  — TLS reverse proxy and well-known delegation
- [marcstraube.server.apache](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/apache/README.md)
  — TLS reverse proxy and well-known delegation
- [marcstraube.server.livekit](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/livekit/README.md)
  — media server for MatrixRTC calls
- [marcstraube.common.podman](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/podman/README.md)
  — Podman for the container method
- [marcstraube.common.firewalld](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/firewalld/README.md)
  — firewall rules

External:

- [Synapse documentation](https://element-hq.github.io/synapse/latest/)
- [Configuration manual](https://element-hq.github.io/synapse/latest/usage/configuration/config_documentation.html)
- [Reverse proxy](https://element-hq.github.io/synapse/latest/reverse_proxy.html)
- [Delegation](https://element-hq.github.io/synapse/latest/delegate.html)
- [Using PostgreSQL](https://element-hq.github.io/synapse/latest/postgres.html)
- [Upgrade notes](https://element-hq.github.io/synapse/latest/upgrade.html)
- [Synapse releases](https://github.com/element-hq/synapse/releases)
- [lk-jwt-service](https://github.com/element-hq/lk-jwt-service)

## License

MIT

## Author

Marc Straube
