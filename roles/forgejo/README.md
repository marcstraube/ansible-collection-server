# marcstraube.server.forgejo

Install, configure, back up and update the Forgejo Git forge.

## Description

[Forgejo](https://forgejo.org) is a self-hosted Git forge with issues, pull
requests, packages and Actions. The role installs the release binary of
the LTS series (or the Arch Linux package), runs it as a dedicated user
under a hardened systemd unit behind a reverse proxy, writes `app.ini` from
role variables with every secret in a separate file, creates the database
and the first accounts, registers Actions runners, and backs up and updates
the instance.

## Requirements

- ansible-core >= 2.19
- A database server: PostgreSQL (`marcstraube.server.postgresql`, default),
  MariaDB (`marcstraube.server.mariadb`) or none with SQLite
- A reverse proxy with TLS (e.g. `marcstraube.server.nginx`, see
  [Reverse Proxy](#reverse-proxy))
- For Git over SSH with `forgejo_ssh_mode: 'openssh'`: the SSH daemon of the
  system (e.g. `marcstraube.common.openssh`, see [SSH](#ssh))

### Required Collections

```yaml
collections:
  - ansible.mariadb        # If using MariaDB
  - community.general
  - community.postgresql   # If using PostgreSQL
```

## Supported Platforms

| Platform                  | Notes                                 |
| ------------------------- | ------------------------------------- |
| Arch Linux                | Binary or the `extra/forgejo` package |
| Debian Trixie             | Binary                                |
| EL 9 (Rocky, Alma, RHEL)  | Binary                                |
| EL 10 (Rocky, Alma, RHEL) | Binary                                |

Other distributions in the same os_family (EndeavourOS, Manjaro, Ubuntu, Mint,
Fedora) should work but are not actively tested. Use distro-specific vars
overrides if needed. The binary method supports x86_64 (amd64) and aarch64
(arm64).

## Role Variables

All variables with their defaults are in `defaults/main.yml`.

### Key Variables

| Variable                  | Default        | Description                            |
| ------------------------- | -------------- | -------------------------------------- |
| `forgejo_enabled`         | `false`        | Enable the role                        |
| `forgejo_service_enabled` | `true`         | Enable and start the service           |
| `forgejo_domain`          | `''`           | Public host name (required)            |
| `forgejo_root_url`        | `''`           | Public URL; empty: `https://<domain>/` |
| `forgejo_db_type`         | `'postgresql'` | `postgresql`, `mariadb` or `sqlite`    |
| `forgejo_ssh_mode`        | `'openssh'`    | `openssh` or `builtin`                 |

### Installation

| Variable                 | Default            | Description                                         |
| ------------------------ | ------------------ | --------------------------------------------------- |
| `forgejo_install_method` | `'binary'`         | `binary` (all platforms) or `package` (Arch Linux)  |
| `forgejo_download_url`   | (code.forgejo.org) | Base URL of the release downloads                   |
| `forgejo_version`        | `'15.0.12'`        | Release of the binary method (LTS series)           |
| `forgejo_checksum`       | (per arch)         | `sha256:` checksums of the binary, `amd64`, `arm64` |

The binary method downloads `forgejo-<version>-linux-<arch>` from
`forgejo_download_url`
(`https://code.forgejo.org/forgejo/forgejo/releases/download`, or a mirror
with the same layout: `<url>/v<version>/<file>`) into
`/usr/local/lib/forgejo`, checks it against
`forgejo_checksum` and installs it as `/usr/local/bin/forgejo`, the path
upstream recommends. The default follows the LTS series; no distribution
packages it (Debian has none, EPEL an outdated series, Arch Linux the stable
series). The `update-forgejo-version` workflow of this collection watches the
series, verifies the OpenPGP signature of both binaries against the Forgejo
release key and bumps `forgejo_version` and `forgejo_checksum` by pull
request. A new LTS series (a new major version) is a manual change after
reading its release notes.

The default moves with the collection: updating the collection updates
Forgejo on the next run. For change control pin both variables in the
inventory and raise them on purpose.

To take a security release before the bump, verify the release yourself
and set both variables in the inventory. Check the signature against the
pinned fingerprint of the Forgejo release key
(`EB114F5E6C0DC2BCDD183550A4B61A2DC5923710`) before you take the
checksum, as the workflow does:

```bash
V=15.0.13
B=https://code.forgejo.org/forgejo/forgejo/releases/download/v$V
export GNUPGHOME=$(mktemp -d)
curl -fsSL https://openpgpkey.forgejo.org/.well-known/openpgpkey/forgejo.org/hu/dj3498u4hyyarh35rkjfnghbjxug6b19 \
  | gpg --import
gpg --fingerprint EB114F5E6C0DC2BCDD183550A4B61A2DC5923710   # must list the key
for A in amd64 arm64; do
  curl -fsSLO "$B/forgejo-$V-linux-$A" -O "$B/forgejo-$V-linux-$A.asc"
  gpg --verify "forgejo-$V-linux-$A.asc" "forgejo-$V-linux-$A"   # Good signature, primary key fingerprint above
  sha256sum "forgejo-$V-linux-$A"
done
```

```yaml
forgejo_version: '15.0.13'
forgejo_checksum:
  amd64: 'sha256:<sha256sum of forgejo-15.0.13-linux-amd64>'
  arm64: 'sha256:<sha256sum of forgejo-15.0.13-linux-arm64>'
```

The same check runs in the `update-forgejo-version` workflow, which can
also be started by hand (`workflow_dispatch`) for a release the schedule has
not picked up yet.

`package` installs `extra/forgejo` on Arch Linux. It follows the stable series
(not LTS), updates with the system upgrade and ignores `forgejo_version` and
`forgejo_checksum`; the role neither holds it back nor writes a backup set
before the system upgrade, so start `forgejo-backup.service` before a system
upgrade that brings a new Forgejo version. The package brings its own unit,
user and tmpfiles.d entry; the role adds a drop-in
(`/etc/systemd/system/forgejo.service.d/ansible.conf`) and replaces the
tmpfiles.d entry with `/etc/tmpfiles.d/forgejo.conf`, both to keep `app.ini`
read-only for Forgejo.

### Service User

| Variable        | Default | Description                                              |
| --------------- | ------- | -------------------------------------------------------- |
| `forgejo_user`  | `''`    | Service user; empty: `forgejo` on Arch Linux, `git` else |
| `forgejo_group` | `''`    | Service group; empty: the user name                      |

Home and work directory of the user is `/var/lib/forgejo` (repositories,
`data/`, `custom/`, `.ssh/`). The binary method creates the user as a system
user with `/bin/bash` and a password field of `*` (no password, not locked,
so key logins over SSH work also with `UsePAM no`). An existing user of that
name with another home directory fails the run before anything changes; the
role never takes over an account it did not create.

The service user is the user of the SSH clone URLs. On Arch Linux the default
is `forgejo` for both install methods (`forgejo@host:owner/repo.git`): the
`git` package creates a `git` system user of its own (home `/`,
`git-shell`). Debian and EL default to `git` (`git@host:owner/repo.git`).
With the package method the user is the package's `forgejo`; another name
fails validation.

### Server

| Variable                         | Default       | Description                           |
| -------------------------------- | ------------- | ------------------------------------- |
| `forgejo_app_name`               | `'Forgejo'`   | `APP_NAME`                            |
| `forgejo_http_addr`              | `'127.0.0.1'` | `HTTP_ADDR` for the reverse proxy     |
| `forgejo_http_port`              | `3000`        | `HTTP_PORT`                           |
| `forgejo_http_socket_enabled`    | `false`       | Listen on `/run/forgejo/forgejo.sock` |
| `forgejo_http_socket_permission` | `'666'`       | `UNIX_SOCKET_PERMISSION`              |
| `forgejo_lfs_enabled`            | `false`       | Serve Git LFS (`LFS_START_SERVER`)    |
| `forgejo_require_signin_view`    | `false`       | `REQUIRE_SIGNIN_VIEW`: sign in to see |
| `forgejo_registration_enabled`   | `false`       | Open registration                     |
| `forgejo_update_checker_enabled` | `false`       | `[cron.update_checker] ENABLED`       |
| `forgejo_config_extra`           | `{}`          | Further settings, merged last         |

Open registration, Actions and the update checker are off by default,
differing from upstream: accounts come from `forgejo_admin_users`, the site
administration or an authentication source, and the version is pinned.

With `forgejo_require_signin_view: false` (upstream default) visitors
without an account see everything public: public repositories with their
code, issues, pull requests and releases, the profiles of public users and
organizations, and the explore pages, the list of users included. Private
repositories and users or organizations with the visibility `limited` or
`private` stay hidden. Set it to `true` for an internal forge, or narrow
single parts through `forgejo_config_extra` (`[service]
DEFAULT_USER_VISIBILITY`, `[service.explore] REQUIRE_SIGNIN_VIEW`,
`[repository] DEFAULT_PRIVATE`).

`app.ini` lives in `/etc/forgejo` (owner root, group of the service, `0640`).
It holds no secret and stays read-only for Forgejo: the unit makes `/etc`
read-only, and Forgejo would only write to it to replace a missing or
malformed secret, which the role rules out by checking all of them.
`forgejo_config_extra` adds or overrides any setting; `DEFAULT` holds the
keys before the first section:

```yaml
forgejo_config_extra:
  DEFAULT:
    APP_SLOGAN: 'Code of the team'
  repository:
    DEFAULT_BRANCH: 'main'
  service:
    DEFAULT_KEEP_EMAIL_PRIVATE: true
```

The secrets and their `*_URI` keys, `RUN_USER`, `WORK_PATH`, `INSTALL_LOCK`
and the data paths the backup and the doctor checks rely on (`[server]
APP_DATA_PATH` and `LFS_CONTENT_PATH`, `[repository] ROOT`, `[lfs] PATH`) are
rejected there; the role keeps all data below `/var/lib/forgejo/data`.

### Application Secrets

| Variable                 | Format                                    | `app.ini` option                |
| ------------------------ | ----------------------------------------- | ------------------------------- |
| `forgejo_secret_key`     | at least 32 characters                    | `[security] SECRET_KEY_URI`     |
| `forgejo_internal_token` | at least 32 characters without whitespace | `[security] INTERNAL_TOKEN_URI` |
| `forgejo_jwt_secret`     | 32 bytes base64url without padding (43)   | `[oauth2] JWT_SECRET_URI`       |
| `forgejo_lfs_jwt_secret` | 32 bytes base64url without padding (43)   | `[server] LFS_JWT_SECRET_URI`   |

All four are required, from the vault. The role writes each one to a file in
`/etc/forgejo/secrets` (root, group of the service, `0640`) and references it
with a `file://` URI. Generate them once with the binary of the release:

```bash
forgejo generate secret SECRET_KEY
forgejo generate secret INTERNAL_TOKEN
forgejo generate secret JWT_SECRET   # once for forgejo_jwt_secret, once for forgejo_lfs_jwt_secret
```

Without the binary, OpenSSL gives values in the same formats:

```bash
openssl rand -hex 32                                       # forgejo_secret_key, forgejo_internal_token
openssl rand -base64 32 | tr '+/' '-_' | tr -d '=\n'       # forgejo_jwt_secret, forgejo_lfs_jwt_secret
```

`SECRET_KEY` encrypts stored secrets (two-factor keys, mirror credentials);
never change it on an installed instance. The database and mailer passwords
go to secret files the same way (`PASSWD_URI`); Forgejo trims whitespace
around the content of a secret file, so the role rejects passwords with
leading or trailing whitespace.

### Database

| Variable              | Default        | Description                                              |
| --------------------- | -------------- | -------------------------------------------------------- |
| `forgejo_db_type`     | `'postgresql'` | `postgresql`, `mariadb` or `sqlite`                      |
| `forgejo_db_host`     | `'localhost'`  | Host, IP address or socket path                          |
| `forgejo_db_port`     | `''`           | Empty: 5432 (PostgreSQL), 3306 (MariaDB)                 |
| `forgejo_db_name`     | `'forgejo'`    | Database                                                 |
| `forgejo_db_user`     | `'forgejo'`    | Database user                                            |
| `forgejo_db_password` | `''`           | Password (vault), required for PostgreSQL and MariaDB    |
| `forgejo_db_tls`      | `false`        | TLS with certificate check (`verify-full` / `tls=true`)  |
| `forgejo_db_create`   | `true`         | Create database and user on a server of this host        |
| `forgejo_db_service`  | `''`           | Database unit the Forgejo unit requires; empty: detected |

PostgreSQL is the default; upstream recommends SQLite only for its
simplicity, it serializes writes and is hard to migrate away from later.
`'localhost'` connects to PostgreSQL over TCP and to MariaDB through the socket
of the platform. With a server on this host (a loopback address or a socket)
and `forgejo_db_create: true`, the role creates the user and the database:
PostgreSQL with `UTF8` from `template0`, MariaDB with `utf8mb4` and the
case-sensitive `utf8mb4_bin` collation (`CHARSET_COLLATION`). On a server of
another host `forgejo_db_create` is ignored; create both there with the same
settings. Forgejo creates and migrates its tables on start. With a local
server the unit requires its unit (`postgresql.service`,
`postgresql-<version>.service` of PGDG, `mariadb.service`); set
`forgejo_db_service` when several are installed. A server on another host
without `forgejo_db_tls` gets a warning on every run: the password and the
queries cross the network in cleartext.

### Mailer

| Variable                   | Default           | Description                                               |
| -------------------------- | ----------------- | --------------------------------------------------------- |
| `forgejo_mailer_enabled`   | `false`           | Send mail (also `ENABLE_NOTIFY_MAIL`)                     |
| `forgejo_mailer_protocol`  | `'smtp+starttls'` | `smtp`, `smtps`, `smtp+starttls`, `smtp+unix`, `sendmail` |
| `forgejo_mailer_smtp_addr` | `''`              | SMTP server                                               |
| `forgejo_mailer_smtp_port` | `587`             | SMTP port                                                 |
| `forgejo_mailer_from`      | `''`              | Sender address                                            |
| `forgejo_mailer_user`      | `''`              | SMTP login                                                |
| `forgejo_mailer_password`  | `''`              | SMTP password (vault, written to a secret file)           |

### SSH

| Variable                     | Default       | Description                                                   |
| ---------------------------- | ------------- | ------------------------------------------------------------- |
| `forgejo_ssh_mode`           | `'openssh'`   | `openssh` (system SSH daemon) or `builtin` (Forgejo's server) |
| `forgejo_ssh_keys_method`    | `'file'`      | `file` (authorized_keys) or `command` (AuthorizedKeysCommand) |
| `forgejo_ssh_domain`         | `''`          | Host name in clone URLs; empty: `forgejo_domain`              |
| `forgejo_ssh_port`           | `22` / `2222` | Port in clone URLs; with `builtin` also the listening port    |
| `forgejo_ssh_listen_addr`    | `''`          | `builtin`: listening address (`SSH_LISTEN_HOST`); empty: all  |
| `forgejo_ssh_unlock_account` | `false`       | Package method, `openssh`: replace the lock with `*`          |

The role never writes the SSH daemon configuration.

`openssh` (default) uses the SSH daemon of the system; Git logs in as the
service user (`git@host:owner/repo.git`, on Arch Linux
`forgejo@host:owner/repo.git`). With `file` (upstream default)
Forgejo maintains `/var/lib/forgejo/.ssh/authorized_keys`; on EL with SELinux
the role labels that `.ssh` directory `ssh_home_t`, the type sshd reads keys
from. With `command` Forgejo keeps no file and the SSH daemon asks
`forgejo keys` for every login. Allow the service user when the daemon limits
logins (`AllowUsers`, `AllowGroups`) and let it accept `GIT_PROTOCOL`. With
the service user `git` (on Arch Linux use `forgejo` in its place) and
[`marcstraube.common.openssh`](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/openssh/README.md):

```yaml
openssh_server_allow_users: ['admin', 'git']   # only when the list is in use
openssh_server_match_blocks:
  - match: 'User git'
    options:
      AcceptEnv: 'GIT_PROTOCOL'
      # Only with forgejo_ssh_keys_method: 'command'
      AuthorizedKeysFile: 'none'
      AuthorizedKeysCommandUser: 'git'
      AuthorizedKeysCommand: '/usr/local/bin/forgejo keys -c /etc/forgejo/app.ini -e git -u %u -t %t -k %k'
```

The package method installs the binary as `/usr/bin/forgejo` and uses the
user `forgejo`, which the package creates locked and expired. With `openssh`
the role always removes the expiry (`chage -E -1`, as the ArchWiki
describes), otherwise sshd refuses the login with "Your account has
expired". For the lock there are two ways:

- Default (`forgejo_ssh_unlock_account: false`): the password stays locked
  as the package created it. sshd accepts key logins of a locked account
  only with `UsePAM yes` (the Arch Linux default and the default of
  `openssh_server_use_pam` in `marcstraube.common.openssh`); the role reads
  `sshd -T` before any change and fails with `UsePAM no` or without a
  working sshd.
- `forgejo_ssh_unlock_account: true`, for hosts that run `UsePAM no`: the
  role replaces the locked password field with `*` (no valid password, but
  not locked) and skips the sshd check. Audit tools then report the account
  as not locked. With `command` on EL with SELinux in enforcing mode, check
the logins of the key command once on a test host (`ausearch -m avc`): the
command runs in the domain of sshd.

`builtin` starts the SSH server of Forgejo on `forgejo_ssh_port` (default
2222), for hosts whose system SSH daemon is only reachable internally. It
listens on all interfaces unless `forgejo_ssh_listen_addr` names one address
(upstream default: all). The port must differ from the one of the system
daemon; a port below 1024 gives the unit `CAP_NET_BIND_SERVICE`. Its host keys live in `data/ssh` and are part
of every backup set.

### Accounts

`forgejo_admin_users` creates users once with `forgejo admin user create`.
An existing user (compared without case, as Forgejo does) is left alone; the
password only applies on creation (the
command takes it on its command line, so it is visible in the process list of
the host for the moment it runs).

```yaml
forgejo_admin_users:
  - name: 'forgejo-admin'
    email: 'admin@example.com'
    password: '{{ vault_forgejo_admin_password }}'
    admin: true                  # optional, default true
    must_change_password: false  # optional, Forgejo default otherwise
```

### Actions

| Variable                      | Default                      | Description                                  |
| ----------------------------- | ---------------------------- | -------------------------------------------- |
| `forgejo_actions_enabled`     | `false`                      | `[actions] ENABLED`                          |
| `forgejo_actions_default_url` | `'https://data.forgejo.org'` | `DEFAULT_ACTIONS_URL`: URL, `github`, `self` |
| `forgejo_actions_runners`     | `[]`                         | Runners to register                          |

Each runner is registered with `forgejo forgejo-cli actions register`, the
secret passed on standard input. The secret has 40 hexadecimal characters
(`openssl rand -hex 20`); its first 16 characters identify the runner (its
UUID, letter case counts), so they must be unique, and a runner set up with
the same secret connects without a registration token. A changed name,
secret, scope or label list registers the runner again.

The role keeps a state file per runner in `/var/lib/forgejo-ansible/runners/`
(named after the UUID, holding a digest of the settings and the name) and
registers a runner only when its settings changed. It cannot list or delete
runners in Forgejo: Forgejo has no command for either, and its API needs an
administrator's credentials, which the role does not have. To find the
state file of a runner (as root; remove state files, never edit them):

```sh
grep -rl '"name": "runner-1"' /var/lib/forgejo-ansible/runners/
```

- **Changing a secret:** keep its first 16 characters and change the rest.
  Forgejo then replaces the secret, and the old one no longer connects. A
  secret with other first 16 characters would register a second runner and
  leave the old one able to connect with the old secret, so the role fails
  instead. To replace a runner that way, delete the old runner in the site
  administration and remove its state file.
- **Removing a runner:** removing the entry does not unregister the runner.
  Delete it in the site administration and remove its state file; until
  then the role warns about it on every run. The same warning shows up for
  an entry renamed together with a secret of other first 16 characters.
- **A runner deleted in the site administration** stays deleted while its
  state file is unchanged. To register it again, remove its state file and
  run the role.
- **Restoring a backup set** removes all state files, and the restored
  database holds the runners and secrets of the time of the set. Compare
  the runners in the site administration with `forgejo_actions_runners`
  afterwards and delete those that are no longer wanted, for example a
  runner whose secret was replaced since.

```yaml
forgejo_actions_enabled: true
forgejo_actions_runners:
  - name: 'runner-1'
    secret: '{{ vault_forgejo_runner_1_secret }}'
    scope: ''            # optional: '' (instance), 'org' or 'org/repo'
    labels: ['docker']   # optional: empty keeps the labels the runner reports
```

### Updates

| Variable                       | Default | Description                               |
| ------------------------------ | ------- | ----------------------------------------- |
| `forgejo_update_restore`       | `''`    | Backup set to restore (pass with `-e`)    |
| `forgejo_update_flush_timeout` | `'5m'`  | Timeout of `forgejo manager flush-queues` |
| `forgejo_ready_timeout`        | `300`   | Seconds to wait for `/api/healthz`        |

A change of `forgejo_version` on a host with an installed binary is an
update. The role downloads and checks the new release first, then flushes
the queues of the running instance, stops it, writes a pre-update backup set,
replaces the binary, starts the service, waits for `/api/healthz` (database
migrations run before it answers) and runs `forgejo doctor check --all`. The
command exits 0 also when single checks report an error, so the role reads
its output: a check reported as `ERROR` or `FAIL`, or a run that ends before
its closing `All done` line (a database it cannot open), fails the run and
names the pre-update set. `Garbage collect LFS` reports `ERROR` whenever LFS
is off, so it only counts with `forgejo_lfs_enabled: true`. A wrong checksum fails before anything changes; a
failing flush or pre-update backup starts Forgejo again and leaves the
installed version in place. The update waits for a running scheduled backup
to finish, and scheduled sets refuse to start (marker
`/run/forgejo-update-in-progress`) until the role run reaches its service
tasks after the health check, or the host reboots. After an aborted run
remove the marker by hand once Forgejo is fine again.

With `forgejo_backup_enabled: false` a version change runs without a
pre-update set and without a way back; the role warns about it.

Forgejo refuses to start on a database migrated by a newer release, so a
lower version is refused unless a backup set of that version is restored
with it:

```bash
ansible-playbook site.yml --tags forgejo \
  -e forgejo_version=15.0.11 \
  -e '{"forgejo_checksum": {"amd64": "sha256:…", "arm64": "sha256:…"}}' \
  -e forgejo_update_restore=forgejo-15.0.11-20261014T120000
```

A restore needs an installed instance: the role, the database server and
the database owner (`forgejo_db_user`) in place, as a run of the role
leaves them, and the release of the set (the version in its name, same
series) as `forgejo_version`. On a new host run the role once, then
restore. The set has to be complete: the role checks `VERSION`,
`data.tar.gz` and the database dump of `forgejo_db_type` (`db.dump`,
`db.sql`, or `data/forgejo.db` in the archive) before it stops or removes
anything.

The restore takes a fresh pre-update set first, replaces `data/` and
`custom/` from the set, recreates the database from its dump (PostgreSQL and
MariaDB on this host; a database on another host is restored there by hand
and the role refuses the restore), removes `authorized_keys` (`file`
method; Forgejo writes it from the restored keys on start), starts Forgejo,
runs the doctor checks and registers the runners again. The
version in the set name has to match the version the run installs.

### Backup

The role deploys `/usr/local/bin/forgejo-backup`, which writes one backup set:
a subdirectory of `forgejo_backup_dir` with `data.tar.gz` (`data/` and
`custom/` of the work directory: repositories, attachments, LFS objects, the
SQLite database, the host keys of the built-in SSH server), `app.ini`,
`VERSION` and, with a database server on this host, `db.dump` (PostgreSQL,
`pg_dump -Fc`) or `db.sql` (MariaDB, `mariadb-dump --single-transaction`). A
database on another host is backed up there. The secret files are not part of
a set; they come from the vault. A set is written as `.partial-<name>` and
gets its name once complete (`VERSION` last); a failed run removes the
partial directory, and only complete sets count for the retention and the
restore. Runs of the script wait for each other (`flock` on
`/run/forgejo-backup.lock`). Two kinds of sets have a count-based retention
each:

| Kind       | Set name                                  | Written by | Kept                         |
| ---------- | ----------------------------------------- | ---------- | ---------------------------- |
| scheduled  | `forgejo-scheduled-<version>-<timestamp>` | the timer  | `forgejo_backup_keep`        |
| pre-update | `forgejo-<version>-<timestamp>`           | the update | `forgejo_backup_update_keep` |

| Variable                       | Default                  | Description                                    |
| ------------------------------ | ------------------------ | ---------------------------------------------- |
| `forgejo_backup_enabled`       | `true`                   | Write backup sets                              |
| `forgejo_backup_dir`           | `'/var/backups/forgejo'` | Sets (root, `0700`), not in `/var/lib/forgejo` |
| `forgejo_backup_keep`          | `7`                      | Scheduled sets to keep                         |
| `forgejo_backup_update_keep`   | `3`                      | Pre-update sets to keep                        |
| `forgejo_backup_stop_service`  | `true`                   | Stop Forgejo while a scheduled set is written  |
| `forgejo_backup_timer_enabled` | `true`                   | Enable the `forgejo-backup.timer`              |
| `forgejo_backup_on_calendar`   | `'daily'`                | Schedule (systemd `OnCalendar`)                |

A scheduled set is taken with Forgejo stopped, for a consistent copy of the
repositories and the database; the service starts again when the script
exits, also after a failure. `systemctl start forgejo-backup.service` takes a
scheduled set at any time. The role does not use `forgejo dump`, whose
database copy upstream does not recommend for a restore.

`forgejo_backup_enabled: false` stops the timer and skips the pre-update
set (as in the other roles of this collection); the script, the units and
the existing sets stay, and `forgejo_update_restore` is refused.

### Reverse Proxy

Forgejo serves plain HTTP on `127.0.0.1:3000` (or the socket); the reverse
proxy terminates TLS for `forgejo_domain`. Allow large pushes and uploads.
nginx (e.g. through `nginx_sites` of `marcstraube.server.nginx`):

```nginx
server {
    listen 443 ssl;
    server_name git.example.com;

    client_max_body_size 512M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Connection $http_connection;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

With the socket: `proxy_pass http://unix:/run/forgejo/forgejo.sock;`.
Apache (`mod_proxy`, `mod_proxy_http`, `mod_headers`):

```apache
<VirtualHost *:443>
    ServerName git.example.com
    ProxyPreserveHost On
    ProxyRequests Off
    AllowEncodedSlashes NoDecode
    RequestHeader set X-Forwarded-Proto "https"
    ProxyPass / http://127.0.0.1:3000/ nocanon
    ProxyPassReverse / http://127.0.0.1:3000/
</VirtualHost>
```

Forgejo takes the client address from `X-Forwarded-For` only from the
proxies in `REVERSE_PROXY_TRUSTED_PROXIES` of the `[security]` section,
by default `127.0.0.0/8,::1/128`. A reverse proxy on another host needs its
address in that list, otherwise Forgejo logs, rate-limits and locks out the
address of the proxy instead of the address of the client:

```yaml
forgejo_config_extra:
  security:
    REVERSE_PROXY_TRUSTED_PROXIES: '127.0.0.0/8,::1/128,192.0.2.10/32'
```

Since Forgejo 15.0.13 the list also limits reverse-proxy authentication
(`ENABLE_REVERSE_PROXY_AUTHENTICATION`, not enabled by the role): only
proxies in the list may log users in through the header of the proxy.

## Tags

| Tag                 | Description                                                                      |
| ------------------- | -------------------------------------------------------------------------------- |
| `forgejo`           | All tasks                                                                        |
| `forgejo:backup`    | Backup script, service and timer                                                 |
| `forgejo:install`   | Download, update path, user, directories, binary; start, health and doctor check |
| `forgejo:database`  | Database and user on a server of this host                                       |
| `forgejo:configure` | Secret files and `app.ini`                                                       |
| `forgejo:service`   | Unit, start, health check, doctor checks                                         |
| `forgejo:accounts`  | Admin users                                                                      |
| `forgejo:actions`   | Runner registration                                                              |

`forgejo:install` alone finishes an update it starts: it brings Forgejo up
again, waits for it and runs the doctor checks. On a host the role has not
configured yet (no unit or drop-in of the role, no `app.ini`) it installs
only and leaves the start to a full run.

## Example Playbook

```yaml
- name: Forgejo
  hosts: forge_servers
  become: true
  roles:
    - role: marcstraube.server.postgresql
      vars:
        postgresql_enabled: true
    - role: marcstraube.server.forgejo
      vars:
        forgejo_enabled: true
        forgejo_domain: 'git.example.com'
        forgejo_db_password: '{{ vault_forgejo_db_password }}'
        forgejo_secret_key: '{{ vault_forgejo_secret_key }}'
        forgejo_internal_token: '{{ vault_forgejo_internal_token }}'
        forgejo_jwt_secret: '{{ vault_forgejo_jwt_secret }}'
        forgejo_lfs_jwt_secret: '{{ vault_forgejo_lfs_jwt_secret }}'
        forgejo_admin_users:
          - name: 'forgejo-admin'
            email: 'admin@example.com'
            password: '{{ vault_forgejo_admin_password }}'
```

## Testing

```bash
cd roles/forgejo
molecule test -s default -p forgejo-rocky-9
```

The `default` scenario has one instance per combination:

| Instance                    | Install | Database   | SSH                          |
| --------------------------- | ------- | ---------- | ---------------------------- |
| `forgejo-archlinux`         | binary  | PostgreSQL | openssh, `file`              |
| `forgejo-archlinux-package` | package | SQLite     | openssh, `file`              |
| `forgejo-debian-trixie`     | binary  | MariaDB    | openssh, `command`           |
| `forgejo-rocky-9`           | binary  | PostgreSQL | openssh, `file`              |
| `forgejo-rocky-10`          | binary  | SQLite     | built-in; HTTP on the socket |

`forgejo-rocky-9` runs with LFS off, the others with LFS on. It converges the
previous release, then checks idempotence, a check run of the update (no
change), scheduled sets with rotation, the update to the role default
(pre-update set, doctor checks), a downgrade with the restore of the
pre-update set (package: the restore of a scheduled set) including an SSH key
added after the set, the admin account, the runner with the UUID derived from
its secret, Git push and clone over HTTP and SSH (package: the locked package
account without expiry over the system sshd), `app.ini` without secrets and
unchanged after a restart, and that a malformed secret, a binary with a wrong
checksum, a failing backup, the restore of an incomplete set and (package) an
sshd with `UsePAM no` fail without a change. The package instance also runs
`forgejo_ssh_unlock_account: true` once. SELinux runs disabled in the
containers, so the `ssh_home_t` label and the key command under an enforcing
policy are not covered.

## Notes

### Firewall

The role does not manage the firewall. Open HTTPS for the reverse proxy and,
with `builtin`, the SSH port of Forgejo through
[`marcstraube.common.firewalld`](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/firewalld/README.md):

```yaml
firewalld_services:
  - ssh
  - https
firewalld_zone_ports:
  - zone: public
    ports:
      - 2222/tcp   # forgejo_ssh_mode: 'builtin'
```

With `openssh` Git uses the port of the system SSH daemon.

### Host Backup

A host backup copies `forgejo_backup_dir` after the backup service has run
(`systemctl start forgejo-backup.service`), not the live work directory.

### Removing Data

The role never deletes the work directory, the database or the backup sets
(apart from the rotation). Remove them by hand after disabling the role.

## References

Related roles:

- [marcstraube.server.postgresql](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/postgresql/README.md)
  — PostgreSQL server, default database
- [marcstraube.server.mariadb](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/mariadb/README.md)
  — MariaDB server
- [marcstraube.server.nginx](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/nginx/README.md)
  — reverse proxy with TLS
- [marcstraube.common.openssh](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/openssh/README.md)
  — SSH daemon for Git over SSH
- [marcstraube.common.firewalld](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/firewalld/README.md)
  — firewall rules

External:

- [Forgejo documentation](https://forgejo.org/docs/latest/)
- [Configuration cheat sheet](https://forgejo.org/docs/latest/admin/config-cheat-sheet/)
- [Binary installation](https://forgejo.org/docs/latest/admin/installation/binary/)
- [Upgrade guide](https://forgejo.org/docs/latest/admin/upgrade/)
- [Actions runner registration](https://forgejo.org/docs/latest/admin/actions/registration/)
- [Release schedule and LTS](https://forgejo.org/docs/latest/admin/release-schedule/)

## License

MIT

## Author

Marc Straube
