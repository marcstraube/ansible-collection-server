# marcstraube.server.foundryvtt

Run several Foundry Virtual Tabletop instances on one host, each on its own
release.

## Description

[Foundry Virtual Tabletop](https://foundryvtt.com/) runs as a self-hosted
Node.js server. Its release is licensed and can only be downloaded from the
operator's account, so the role installs the releases the operator places on
the Ansible controller instead of downloading them. Every instance runs as
its own systemd service (`foundryvtt@<name>`) with its own system user, data
directory and release version: a group whose world and modules run stable
on one version stays on it until its game master is ready, whatever the
other instances run.

The role unpacks every version once into its own directory below
`foundryvtt_install_root`, shared by all instances on that version, writes
the keys it manages into the `options.json` of every instance and keeps all
others, and writes the administrator password as the hash Foundry Virtual
Tabletop expects. Changing the `version` of one instance restarts only that
instance. The role manages neither the web server nor the firewall; see
[Reverse Proxy](#reverse-proxy) and [Firewall](#firewall).

## Requirements

- ansible-core >= 2.19
- Node.js in a version the releases accept, by default 24.22.3 or newer on
  the 24 line, or 26.13.1 or newer on the 26 line (see [Node.js](#nodejs)),
  e.g. from
  [`marcstraube.common.nodejs`](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/nodejs/README.md)
- The Node.js build of every version an instance uses, downloaded from the
  Foundry Virtual Tabletop account (see [Release Files](#release-files))
- A license key per instance (see [License](#license))
- A reverse proxy with TLS for access from other hosts, e.g.
  [`marcstraube.server.nginx`](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/nginx/README.md)
  or
  [`marcstraube.server.apache`](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/apache/README.md)

### Required Collections

```yaml
collections:
  - community.general
```

## Supported Platforms

| Platform                  | Notes                                                      |
| ------------------------- | ---------------------------------------------------------- |
| Arch Linux                | Node.js 24 as `nodejs-lts-krypton`, 26 as `nodejs` (extra) |
| Debian Trixie             | Node.js from NodeSource (the Debian package is too old)    |
| EL 9 (Rocky, Alma, RHEL)  | Node.js from NodeSource                                    |
| EL 10 (Rocky, Alma, RHEL) | Node.js from NodeSource                                    |

Other distributions in the same os_family (EndeavourOS, Manjaro, Ubuntu, Mint,
Fedora) should work but are not actively tested. Use distro-specific vars
overrides if needed.

The role installs `unzip` for the release archives, `ss` (`iproute2`, on EL
`iproute`) for the check of the listening process and, with the backup on,
`rsync`, and nothing else;
the releases go to `/opt/foundryvtt/<version>`, the data to
`/var/lib/foundryvtt/<name>` on every platform.

## Role Variables

See [defaults/main.yml](defaults/main.yml) for all available variables.

### Role Control

| Variable                     | Default | Description                                            |
| ---------------------------- | ------- | ------------------------------------------------------ |
| `foundryvtt_enabled`         | `false` | Enable the foundryvtt role                             |
| `foundryvtt_service_enabled` | `true`  | Enable and start the services of the present instances |
| `foundryvtt_start_timeout`   | `60`    | Seconds a started instance has to listen on its port   |

### Releases

`foundryvtt_source_dir` defaults to `vendor_packages_dir` of
`marcstraube.common.vendor_packages` when set, else to
`<inventory>/files/vendor`.

| Variable                         | Default                           | Description                        |
| -------------------------------- | --------------------------------- | ---------------------------------- |
| `foundryvtt_source_dir`          | `vendor_packages_dir` (see above) | Release files on the controller    |
| `foundryvtt_source_file_pattern` | `'FoundryVTT-Node-{version}.zip'` | File name, `{version}` replaced    |
| `foundryvtt_install_root`        | `'/opt/foundryvtt'`               | One directory per version below it |

### Node.js

| Variable                   | Default                            | Description                     |
| -------------------------- | ---------------------------------- | ------------------------------- |
| `foundryvtt_node_binary`   | `'/usr/bin/node'`                  | Node.js binary of the services  |
| `foundryvtt_node_versions` | 24.22.3 up to 25, 26.13.1 up to 27 | Accepted Node.js version ranges |

### Instances

| Variable               | Default                 | Description                                         |
| ---------------------- | ----------------------- | --------------------------------------------------- |
| `foundryvtt_data_root` | `'/var/lib/foundryvtt'` | Parent of the data directories without a `data_dir` |
| `foundryvtt_instances` | `[]`                    | Instances (keys below)                              |

| Key              | Required       | Description                                                                      |
| ---------------- | -------------- | -------------------------------------------------------------------------------- |
| `name`           | yes            | `[a-z0-9][a-z0-9_-]*`, at most 21 characters (unit and user name)                |
| `version`        | yes            | Release version, quoted: `'14.371'` (YAML reads an unquoted `14.360` as `14.36`) |
| `port`           | yes            | Port of the instance, 1024-65535, unique among the present instances             |
| `state`          | no             | `present` (default) or `absent`                                                  |
| `data_dir`       | no             | Data directory (`--dataPath`), default `<foundryvtt_data_root>/<name>`           |
| `admin_password` | with `present` | Administrator password of the setup screen: long and random, from the vault      |
| `password_salt`  | no             | Salt of the administrator password (`passwordSalt`), unique per instance         |
| `hostname`       | no             | `options.json` `hostname`                                                        |
| `route_prefix`   | no             | `options.json` `routePrefix`                                                     |
| `proxy_ssl`      | no             | `options.json` `proxySSL`                                                        |
| `proxy_port`     | no             | `options.json` `proxyPort`                                                       |
| `options`        | no             | Further `options.json` keys, set as given (e.g. `language`, `compressStatic`)    |
| `shared_dirs`    | no             | Shared directories in place of `foundryvtt_shared_dirs`, `[]`: none              |

Every run checks before any change that the names are unique (absent
instances included), that the ports and data directories of the present
instances do not collide or nest, that every present instance has an
administrator password and that Node.js is in one of the accepted ranges.
Unknown keys fail the run, so a typo such as `admin_pasword` does not pass
unnoticed.

`data_dir`, `foundryvtt_data_root` and `foundryvtt_install_root` are absolute
paths of at least two components (`/srv/foundryvtt`, not `/srv`), of letters,
digits and `. _ @ + -`, without `.` or `..` components, `//` or a trailing
`/`, and none of the system directories such as `/usr/local`, `/var/lib` or
`/var/log`. `foundryvtt_install_root` and `foundryvtt_data_root` must not lie
in or below `/etc`, `/usr`, `/bin`, `/sbin`, `/lib`, `/lib64`, `/var/lib`,
`/var/cache`, `/var/log`, `/var/mail`, `/var/opt`, `/var/spool` or `/var/www`,
with one exception: the default `foundryvtt_data_root`, `/var/lib/foundryvtt`
(the role sets owner and mode of the release root and takes over empty
directories in the data root, which must not hit a directory of the system
such as `/etc/ssl/private` or `/usr/lib/systemd/system-shutdown`). A data
directory must not lie below `/home`, `/root`, `/run`, `/var/run`,
`/var/lock`, `/tmp` or `/var/tmp` (the service runs with `ProtectHome=true`
and `PrivateTmp=true`; `/run` and its aliases are a tmpfs), `/proc`, `/sys`,
`/dev` or `/boot`, not below `/etc`, `/usr`, `/bin`, `/sbin`, `/lib`,
`/lib64`, `/var/lib`, `/var/cache`, `/var/log`, `/var/mail`, `/var/opt`,
`/var/spool` or `/var/www` other than below `foundryvtt_data_root` (the
instance user owns its data directory, so an empty directory of the system
such as `/usr/local/sbin` must not pass to it), not inside
`foundryvtt_install_root` (Foundry Virtual Tabletop refuses that), and must
not be or contain `foundryvtt_install_root` or `foundryvtt_data_root`. The
parent of a `data_dir` must belong to root and must not be writable by group
or others unless its sticky bit is set; missing parents are created as
`root:root` `0755`. An existing data directory must belong to the user of the
instance, or be an empty directory of root, which the role takes over; any
other directory (such as a directory of the system) fails the run before the
user is created.

#### options.json

Foundry Virtual Tabletop writes `Config/options.json` itself when settings
are saved in the setup screen. The role sets only its own keys and keeps all
others:

| Key            | Source                                   |
| -------------- | ---------------------------------------- |
| `port`         | `port`                                   |
| `upnp`         | always `false`                           |
| `hostname`     | `hostname`, when set                     |
| `routePrefix`  | `route_prefix`, when set                 |
| `proxySSL`     | `proxy_ssl`, when set                    |
| `proxyPort`    | `proxy_port`, when set                   |
| `passwordSalt` | `password_salt`, when set; never removed |
| any other      | `options`                                |

The role writes the file only when a value differs; the file is then
rewritten with two spaces of indentation, as Foundry Virtual Tabletop writes
it. Without `password_salt` the role leaves `passwordSalt` as it is: a
salt set in the setup screen stays, and so does `null`, which Foundry
Virtual Tabletop writes without one. Any key the role no longer sets keeps
its value (for example after removing `hostname` from the
instance): remove it in the setup screen or in the file. `dataPath` and
`adminPassword` are never written; the service passes `--dataPath`, and the
password hash lives in `Config/admin.txt`. A file that is not a valid JSON
object fails the run and stays untouched.

#### Administrator Password

`admin_password` becomes the access key of the setup screen. The role
writes it to `Config/admin.txt` as Foundry Virtual Tabletop does itself: the
hex PBKDF2-SHA512 hash (1000 iterations, 64 bytes) with `passwordSalt` of
`options.json` as salt (`password_salt` when set, else the value in the
file), or the built-in salt when it is `null`, empty or missing, and
without a trailing newline. A helper running as the user of the instance
reports the salt; Node.js computes the hash as root: the password reaches
it on stdin and never appears on a command line (`--adminPassword` is not
used), in the output or in a process of the instance user, which only gets
the hash to write. The helper writes `admin.txt` only while `options.json`
still holds the salt of the hash. The role rewrites the file only when the
hash changes and then restarts only that instance.

In Foundry Virtual Tabletop 14, `passwordSalt` of `options.json` salts only
the administrator password (`dist/core/auth.mjs`, `getSalt`; used by the
setup screen and the administrator login in `dist/sessions.mjs`). The
passwords of the users of a world are salted per user: each user document
holds its own random salt (`passwordSalt` of the user, set by
`createPassword` in `dist/database/documents/user.mjs`), which the player
login checks (`testPassword` in `dist/sessions.mjs`). Adding or changing
`password_salt` therefore changes only `admin.txt`, which the role writes
in the same run; the player passwords of the worlds stay valid. A password changed in
the setup screen is replaced by `admin_password` on the next run.

The format is weak: 1000 iterations are fast to guess, and the built-in salt
is the same in every installation and public. Use a long random
`admin_password` from the vault (e.g. `openssl rand -base64 32`) and a
unique `password_salt` per instance, also random and from the vault, as in
the [example](#two-groups-on-two-versions). Treat `admin.txt`, also in
backups of the data directory, as credential material.

### Shared Directories

| Variable                 | Default | Description                                                             |
| ------------------------ | ------- | ----------------------------------------------------------------------- |
| `foundryvtt_shared_dirs` | `[]`    | Read-only directories linked into `Data` of every instance (keys below) |

| Key     | Required | Description                                                                             |
| ------- | -------- | --------------------------------------------------------------------------------------- |
| `name`  | yes      | Path of the link below `Data`, e.g. `assets/shared` (see below)                         |
| `path`  | yes      | Absolute path of the shared directory (see [Shared Directories](#shared-directories-1)) |
| `owner` | no       | Owner of a new directory, default `root`                                                |
| `group` | no       | Group of a new directory, default `root`                                                |
| `mode`  | no       | Quoted mode of a new directory, last digit `5` (`o+rx`, not `o+w`), default `'0755'`    |

`name` is the path of the link below `Data`: one to four folder names
joined by `/` (no empty component, no leading or trailing `/`, no `.` or
`..`), each of letters, digits and `. _ @ + -`, at most 100 characters, not
starting with `.` or `-`. It must not be `assets`, `modules`, `systems` or
`worlds`: Foundry Virtual Tabletop creates these folders of `Data` and
writes a `README.txt` into each on every start, so a read-only link in their
place stops the server with `EROFS`. It must not lie below `modules`,
`systems` or `worlds` either: their subfolders are packages, which Foundry
Virtual Tabletop writes into when it installs or updates one. Below `assets`,
the folder Foundry Virtual Tabletop recommends for uploads, is the usual
place (`assets/shared`); a link below any other folder of `Data` works as
well. Within one list no name may equal another or lie below another
(`assets/shared` and `assets/shared/maps`).
`shared_dirs` of an instance replaces `foundryvtt_shared_dirs` for that
instance, so the names only need to be unique within one list.

### Backup

| Variable                          | Default                     | Description                                    |
| --------------------------------- | --------------------------- | ---------------------------------------------- |
| `foundryvtt_backup_enabled`       | `false`                     | Run the backup from the timer, install `rsync` |
| `foundryvtt_backup_dir`           | `'/var/backups/foundryvtt'` | Backup directory (root, mode `0700`)           |
| `foundryvtt_backup_timer_enabled` | `true`                      | Enable and start `foundryvtt-backup.timer`     |
| `foundryvtt_backup_on_calendar`   | `'*-*-* 05:00:00'`          | Schedule of the timer (systemd `OnCalendar`)   |

Foundry Virtual Tabletop keeps worlds and compendia in LevelDB databases. Its
[backup guide](https://foundryvtt.com/article/user-data-backup/) asks to
close the server before a backup, and its
[automatic backups](https://foundryvtt.com/article/automatic-backups/) article
never to sync while it runs and to back up only the `Data` folder. A backup
tool that reads the data directory of a running instance (an `rsync` pull
from a NAS, a snapshot of the file system) can get a world in the middle of
a write. The role therefore deploys `/usr/local/bin/foundryvtt-backup`,
which takes a consistent copy on the host that such a tool reads instead.

For every present instance, one after another, the script:

- stops `foundryvtt@<name>` when it runs, mirrors `<data_dir>/Data` to
  `<foundryvtt_backup_dir>/<name>/Data` (`rsync -a --delete`) and starts the
  instance again. The start also runs when the copy fails or the backup is
  interrupted (`systemctl stop foundryvtt-backup.service`, a signal);
- copies an instance that does not run (`foundryvtt_service_enabled: false`,
  stopped by hand) without starting it, so it stays stopped;
- skips an instance without a `Data` folder (never started) with a notice,
  and fails for `Data` that is a link or a file (the instance user owns the
  data directory, and a link would lead the copy elsewhere).

It goes on with the next instance after a failure and exits non-zero at the
end, so `foundryvtt-backup.service` reports the failure (`systemctl status`,
`journalctl -u foundryvtt-backup`). A second run while one is busy exits at
once (`flock` on the backup directory). `foundryvtt-backup.timer` starts it
on `foundryvtt_backup_on_calendar` (`Persistent=true`: a run missed while the
host was down follows at the next boot); `systemctl start
foundryvtt-backup.service` takes a copy at any time and returns once every
instance is done.

- **Mirror, no history:** every run replaces the previous copy; files gone
  from `Data` are removed from the copy. The backup tool that reads
  `foundryvtt_backup_dir` keeps the versions (restic, Borg, snapshots on
  the NAS). The role never removes a copy: an instance set to
  `state: absent` or dropped from the list is no longer copied, and its last
  copy stays until you delete it.
- **Scope:** only `Data` (worlds, systems, modules, assets), as Foundry
  Virtual Tabletop recommends. `Config` (`options.json` and `admin.txt`,
  which the role writes, and the license) and `Logs` are not copied; after a
  loss the role writes `Config` again, and the license key is entered once
  more.
- **Shared directories:** `rsync -a` copies links as links, so the links of
  `foundryvtt_shared_dirs` land in the copy as links and the content of a
  shared pool is not copied. Back up the shared directories with a path of
  their own in the backup tool.
- **Ownership:** the script runs as root and keeps owner, group and modes of
  the files (the instance user), so a restore needs no `chown`. The backup
  directory and the directory of every instance in it belong to root with
  mode `0700`: the copies hold the user accounts of the worlds and the
  licensed packages, and no instance user can read the copies of another.
  Give the backup its own directory: the role sets an existing directory to
  root `0700` as well, so a shared one (a web root, a mount point) becomes
  unreadable for everyone else.
- **Disk space:** `Data` is stored twice on the host, plus the versions of
  the backup tool. Plan the space of `foundryvtt_backup_dir` for the size of
  all `Data` folders.
- **Schedule:** every running instance is down for the time of its copy, the
  first copy takes longest, later ones only transfer the changes. Choose a
  time when nobody plays (the default 05:00 is after late sessions) and run
  the backup tool after the copy, e.g. a NAS pull an hour later, or start
  `foundryvtt-backup.service` from the backup tool as its pre-backup step.
- **Default World:** after the restart an instance opens the world set as
  **Default World** in the setup screen (stored as `world` in
  `Config/options.json`, a key the role keeps). Without it, the
  instance returns to the setup screen after the backup, as after every
  restart, and the players wait until the game master launches the world.
  The role has no variable for it.

The script and the units are deployed on every run, also with
`foundryvtt_backup_enabled: false`, which stops and disables the timer;
`rsync` is installed only with the backup on. The backup directory follows
the path rules of `foundryvtt_install_root` (see [Instances](#instances)) and
must not be, contain or lie inside a data directory, `foundryvtt_data_root`,
`foundryvtt_install_root` or a shared directory.

A host backup with `marcstraube.common.restic` reads the copies and the
shared pool:

```yaml
foundryvtt_backup_enabled: true
foundryvtt_backup_on_calendar: '*-*-* 05:00:00'

restic_jobs:
  - name: 'foundryvtt'
    repository: '/backup/restic'
    password: '{{ vault_restic_password }}'
    paths:
      - '/var/backups/foundryvtt'
      - '/srv/foundryvtt-assets'
    pre_backup: |
      systemctl start foundryvtt-backup.service
```

#### Restore

There is no restore variable; restore an instance by hand from the copy (or
from the version of the backup tool you restored to the copy first):

```bash
systemctl stop foundryvtt@monday.service
rm -rf -- /var/lib/foundryvtt/monday/Data
rsync -a /var/backups/foundryvtt/monday/Data/ /var/lib/foundryvtt/monday/Data/
systemctl start foundryvtt@monday.service
```

Remove `Data` before the copy instead of syncing into it: the instance user
owns the data directory and could have put a link in place of `Data`, which
rsync running as root would follow as its destination. Whatever was added to
`Data` since the copy is gone afterwards. The copy keeps owner and modes, so
nothing else needs fixing; the links of the shared directories come back as
links. Restore a world
that a newer version has migrated only together with that version (see
[Updates](#updates)).

## Tags

| Tag                    | Scope                                                                                      |
| ---------------------- | ------------------------------------------------------------------------------------------ |
| `foundryvtt`           | All role tasks                                                                             |
| `foundryvtt:install`   | `unzip`, unpacking the releases                                                            |
| `foundryvtt:configure` | Template unit, users, data directories, `options.json`, `admin.txt`, drop-ins, shared dirs |
| `foundryvtt:service`   | Restarts, service management, absent instances, removal of unused releases                 |
| `foundryvtt:backup`    | `rsync`, backup directory, backup script, units, timer                                     |

A run whose tag selection skips `foundryvtt:service` changes the
configuration without restarting; the next run with the service tasks
restarts the changed instances (see [Restarts](#restarts)).

## Example Playbook

On a host without a firewall, every instance port is open to the network
over plain HTTP, including the setup and license screens. Apply
`marcstraube.common.firewalld` before this role (see [Firewall](#firewall)).

```yaml
- name: Include firewalld role
  ansible.builtin.include_role:
    name: marcstraube.common.firewalld
  tags:
    - firewalld
  when: firewalld_enabled | default(true) | bool

- name: Include nodejs role
  ansible.builtin.include_role:
    name: marcstraube.common.nodejs
  tags:
    - nodejs
  when: nodejs_enabled | default(true) | bool

- name: Include foundryvtt role
  ansible.builtin.include_role:
    name: marcstraube.server.foundryvtt
  tags:
    - foundryvtt
  when: foundryvtt_enabled | default(false) | bool
```

### Two Groups on Two Versions

```yaml
nodejs_version: '24'

foundryvtt_enabled: true
foundryvtt_instances:
  - name: 'monday'
    version: '14.371'
    port: 30000
    admin_password: '{{ vault_foundryvtt_monday_admin_password }}'
    password_salt: '{{ vault_foundryvtt_monday_password_salt }}'
    hostname: 'monday.vtt.example.com'
    proxy_ssl: true
    proxy_port: 443
  - name: 'friday'
    version: '14.360'
    port: 30001
    admin_password: '{{ vault_foundryvtt_friday_admin_password }}'
    password_salt: '{{ vault_foundryvtt_friday_password_salt }}'
    hostname: 'friday.vtt.example.com'
    proxy_ssl: true
    proxy_port: 443
    options:
      language: 'de.core'
```

`FoundryVTT-Node-14.371.zip` and `FoundryVTT-Node-14.360.zip` lie in
`foundryvtt_source_dir`. When the Friday group is ready for 14.371, set its
`version` to `'14.371'`: only `foundryvtt@friday` restarts, and 14.360 is
removed because no instance uses it any more.

## Testing

```bash
cd roles/foundryvtt

# Run full test (one platform at a time)
MOLECULE_PLATFORM_NAME=foundryvtt-debian-trixie molecule test
```

Driver: `podman` | Scenario: `default` (Arch Linux, Debian Trixie, Rocky 9,
Rocky 10). Stub archives replace the licensed release: a `main.js` that reads
`options.json`, writes into the data directory and listens on the port, and a
`package.json` with the version. Node.js 24 comes from
`marcstraube.common.nodejs`. The scenario covers a check run before the
install, two instances on two versions with one directory per version, a
missing release file (notice, nothing set up), the `options.json` merge with
keys of the operator, the `admin.txt` hash against an independent computation
and a password ending in a line break, owner and mode of the data directories,
no rewrite on the second run, a pending restart left by an earlier run, a port
held by another process (the run fails and keeps the pending restart), a data
directory of root with content, one message per invalid setting (no password
in any of them), links planted in a data directory, shared directories (a new
one with owner and mode, an existing one of the administrator, a link with
another target replaced, a link below `assets` while the stub writes
`Data/assets/README.txt` as the real server does, a per-instance list and an
empty one, a directory in the way of a link, a file in the way, a link in
place of a folder on the way to a link, a shared directory the instance
cannot read, a link as shared directory, a parent of another user or a link),
a release file of another version, a version change that restarts only its instance and removes the
unused version, `state: absent` that keeps the data, and the backup: the
timer, one invalid backup setting per message, a world copied with owner
and links kept and a stale file removed, a running instance restarted and a
stopped one left stopped, and a failing copy that still restarts its
instance, goes on with the next one and fails the backup service.

## Notes

### Release Files

Download the release on the
[licenses page](https://foundryvtt.com/me/licenses) of the Foundry Virtual
Tabletop account: choose the version and the operating system **Node.js**,
which gives the cross-platform Node.js build, `FoundryVTT-Node-<version>.zip`
(e.g. `FoundryVTT-Node-14.371.zip`). Place it in `foundryvtt_source_dir`, by
default the vendor directory of
[`marcstraube.common.vendor_packages`](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/vendor_packages/README.md)
(`<inventory>/files/vendor`); keep it out of version control. Timed download
links and downloads with the account login are not supported: the role
never downloads.

The role checks the file on the controller only for a version that is not
unpacked yet, so the file can be deleted afterwards. A missing file prints
a notice with the file name and the download page and skips the instances
on that version; the run goes on. An instance that runs another version
keeps it until the file is there. The role unpacks a release into a
directory of its own below `foundryvtt_install_root`
(`.ansible-unpack-<version>`), compares the version in `package.json` with
the file name, removes it again for a file that holds another version, and
only then renames it to `<version>` with the marker
`.ansible-foundryvtt-release` inside. A `<version>` directory without the
marker is not the role's: the run fails with a message and leaves it
untouched; move it away.

### Updates

The role never updates on its own and passes `--noupdate`, so the update
button of the setup screen stays disabled. An update is a new `version` per
instance with its release file. Back up the data directory of the instance
before (`systemctl start foundryvtt-backup.service` copies `Data`, see
[Backup](#backup)): Foundry Virtual Tabletop migrates worlds and packages on their first
launch with a new generation, and the way back is the backup.

The role removes a version directory once no instance uses it, so a rollback
needs the release file of the previous version on the controller again.
Keep the previous file in `foundryvtt_source_dir` until the new version has
proven itself. To go back, restore the backup of the data directory first,
then set the previous `version` again.

A version stays on the host while any of these uses it: a present instance
in `foundryvtt_instances`, the drop-in of an instance that was taken out of
the list without `state: absent` (it keeps running unmanaged), the drop-in
of an instance whose new release file is missing, and the running process
of an instance until its restart. Use `state: absent` to stop an instance.
Check mode reports the removal the run would make.

### Restarts

An instance restarts when its drop-in, `options.json` or `admin.txt` or the
template unit changed. The role records each such change in a file below
`<foundryvtt_install_root>/.ansible-restart` and removes it only after the
restart, once the instance listens on its port again; a run that ends earlier
(a failure, a tag selection without `foundryvtt:service`) leaves it, and the
next run restarts the instance. The file of a configured instance goes only
after this check, after the one restart of an instance waiting for its release
(it restarts on its old configuration once, unchecked, in a run with the
configuration tasks), or when the instance is not to run
(`foundryvtt_service_enabled: false`, `state: absent`, or no longer in
`foundryvtt_instances`). A run of the service tasks alone restarts but does not
check, so it keeps every file, and the next run with the configuration tasks
restarts and checks the instance. The file is written before the change is
applied, so a failure in between keeps it too. A changed template unit records
a restart for every instance with a drop-in.

Every instance the run configured and started or restarted must listen on
its port on `127.0.0.1` within `foundryvtt_start_timeout` seconds, and the
listener must be the main process of its unit (`ss`); a port held by
another process fails the run as well. A failure points to
`journalctl -u foundryvtt@<name>` and keeps the pending restart. An
instance restarted on its old configuration, because its new release file
is missing, is not checked: the port in the inventory may not be the one it
uses yet.

A run with the service tasks but without the configuration tasks starts
only instances that have a drop-in; a new instance waits for a run that
configures it.

### Node.js

The releases name the Node.js versions they accept in the `engines` field of
their `package.json`; Foundry Virtual Tabletop 14 accepts
`>=24.22.3 <25.0.0 || >=26.13.1 <27.0.0`, which is the default of
`foundryvtt_node_versions`. The role checks the version before any change;
Foundry Virtual Tabletop itself checks only the major version at the start.
Adjust the ranges when a release of another generation asks for others.

Node.js per platform with `marcstraube.common.nodejs`:

- Arch Linux: `nodejs_version: '24'` installs `nodejs-lts-krypton`;
  any version without an LTS package installs `nodejs`, the current release
  of the repository, which can move past 26 with a system upgrade. 24 is
  the stable choice on Arch Linux.
- Debian and EL: NodeSource with `nodejs_version: '24'` or `'26'` installs
  the newest release of that line.

The `nvm` method of the nodejs role installs per user and does not suit the
services; `foundryvtt_node_binary` names any other Node.js the services
should run.

### License

The role sets no license key. Open each instance in the browser once after
the first start, enter the license key and accept the license agreement;
Foundry Virtual Tabletop stores the license in the data directory. A move
to another host name or another server probably needs a new activation of
the key in the account (the license is tied to the installation); plan it
together with the change of `hostname`.

### Reverse Proxy

Every instance listens on its own port on all addresses: Foundry Virtual
Tabletop has no setting for the listen address (the `protocol` key of
`options.json` only chooses between `0.0.0.0` and `::`). Put a web server
with TLS in front of them and set `proxy_ssl: true` and `proxy_port: 443`
on each instance, so Foundry Virtual Tabletop builds its links for the
proxy. The proxy must pass the WebSocket upgrade (the game runs over
Socket.IO) and accept uploads of the size players need (Foundry Virtual
Tabletop suggests 300 MB). One host name per instance is the simplest
setup; instances behind one host name each set `route_prefix` and get a
location of their own.

With `marcstraube.server.nginx`, one site per instance:

```yaml
nginx_sites:
  - name: 'monday.vtt.example.com'
    server_names:
      - 'monday.vtt.example.com'
    type: 'proxy'
    proxy_pass: 'http://127.0.0.1:30000'
    websocket: true
    client_max_body_size: '300m'
    ssl:
      enabled: true
      certificate: '/etc/letsencrypt/live/vtt.example.com/fullchain.pem'
      certificate_key: '/etc/letsencrypt/live/vtt.example.com/privkey.pem'
    http_redirect: true
  - name: 'friday.vtt.example.com'
    server_names:
      - 'friday.vtt.example.com'
    type: 'proxy'
    proxy_pass: 'http://127.0.0.1:30001'
    websocket: true
    client_max_body_size: '300m'
    ssl:
      enabled: true
      certificate: '/etc/letsencrypt/live/vtt.example.com/fullchain.pem'
      certificate_key: '/etc/letsencrypt/live/vtt.example.com/privkey.pem'
    http_redirect: true
```

With `marcstraube.server.apache` (2.4.47 or newer passes the WebSocket
upgrade through `mod_proxy_http`), here both instances behind one host name
with `route_prefix: 'monday'` and `route_prefix: 'friday'`:

```yaml
apache_modules_enabled:
  - 'proxy'
  - 'proxy_http'
apache_vhosts_ssl:
  - server_name: 'vtt.example.com'
    certificate_file: '/etc/letsencrypt/live/vtt.example.com/fullchain.pem'
    certificate_key_file: '/etc/letsencrypt/live/vtt.example.com/privkey.pem'
    custom_config: |
      ProxyPreserveHost On
      LimitRequestBody 314572800
      ProxyPass "/monday/" "http://127.0.0.1:30000/monday/" upgrade=websocket
      ProxyPassReverse "/monday/" "http://127.0.0.1:30000/monday/"
      ProxyPass "/friday/" "http://127.0.0.1:30001/friday/" upgrade=websocket
      ProxyPassReverse "/friday/" "http://127.0.0.1:30001/friday/"
```

With a route prefix, Foundry Virtual Tabletop serves below `/<route_prefix>/`,
so the proxy passes the path on unchanged. On EL, nginx and Apache need the
SELinux boolean `httpd_can_network_connect` for the proxy
(`nginx_selinux_network_connect: true`,
`apache_selinux_network_connect: true`).

### Firewall

The role does not manage firewall rules. Since every instance listens on all
addresses, a host without a firewall exposes every instance port over plain
HTTP to the network, including the setup screen and the license screen of a
new instance. Apply `marcstraube.common.firewalld` before this role, as in
the [example playbook](#example-playbook). Behind a proxy on the same host,
the instance ports stay closed and only the web server is open, through the
[`marcstraube.common.firewalld`](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/firewalld/README.md)
inventory:

```yaml
firewalld_zone_services:
  - zone: public
    services:
      - 'http'
      - 'https'
```

Without a proxy (a LAN or a WireGuard network only), open the instance ports
instead:

```yaml
firewalld_zone_ports:
  - zone: internal
    ports:
      - '30000/tcp'
      - '30001/tcp'
```

### Shared Directories

`foundryvtt_shared_dirs` links directories into the `Data` folder of every
present instance, e.g. one large asset pool that the administrator uploads
over SSH and every group uses:

```yaml
foundryvtt_shared_dirs:
  - name: 'assets/shared'
    path: '/srv/foundryvtt-assets'
    owner: 'admin'
    group: 'admin'
    mode: '0755'
```

The role creates `/srv/foundryvtt-assets` as `admin:admin` `0755` when it is
missing (missing parents as `root:root` `0755`), and every
instance gets the link `Data/assets/shared` → `/srv/foundryvtt-assets`. An
existing directory keeps its owner and mode, and the role never touches the
content of a shared directory. Upload with `scp` or `rsync` as `admin`; the
files appear in the file browser of every instance under `assets/shared`.

The link lies below `assets`, not in its place: Foundry Virtual Tabletop
writes `Data/assets/README.txt` on every start and would stop with `EROFS`
on a read-only `assets`. `assets` itself stays a folder of the instance, so
uploads through the file browser still work there, next to the shared pool.

- **Read-only:** the services run with `ProtectSystem=strict`; the shared
  directories are readable to them and read-only, only the data directory is
  writable. An upload through the file browser of Foundry Virtual Tabletop
  into a linked folder writes nothing, and the client may hang until its
  timeout (Foundry Virtual Tabletop 14.371 rethrows the `EROFS` inside the
  upload callback instead of answering). Upload into a folder of `Data`
  itself, or as the administrator over SSH.
- **Permissions:** every instance runs as its own user without
  supplementary groups and reads the directory as others: the directory
  needs read and execute for others (`o+rx`), every parent execute for
  others (`o+x`), and so do the files in it (`o+r`, e.g. `umask 022` of the
  administrator). `mode` must therefore give others read and execute, but
  not write (last digit `5`), so no other user can change the pool. The
  role checks as the user of each instance that it can read and enter the
  directory; a directory it cannot read fails the run.
- **Paths:** `path` follows the rules of `data_dir` (absolute, at least two
  components, letters, digits and `. _ @ + -`), must not lie below `/home`,
  `/root`, `/run`, `/var/run`, `/var/lock`, `/tmp`, `/var/tmp` (hidden by
  `ProtectHome=true` and `PrivateTmp=true`, or a tmpfs), `/proc`, `/sys`,
  `/dev` or `/boot`, must not lie in or below `/etc`, `/usr`, `/bin`,
  `/sbin`, `/lib`, `/lib64`, `/var/lib`, `/var/cache`, `/var/log`,
  `/var/mail`, `/var/opt`, `/var/spool` or `/var/www` (the instances would
  serve files of the system), and must not be, contain or lie inside the
  data directory of any instance, `foundryvtt_data_root` or
  `foundryvtt_install_root`, and must not lie inside another shared
  directory of any list (the same path in several entries is fine; the
  first entry decides). `/srv` and `/opt` (outside the release root)
  are the usual places. The shared directory itself must not be a link; the
  role checks the path, not the target of a link. Every existing parent of
  `path` must be a directory (not a link) that belongs to root and is not
  writable by group or others without the sticky bit, so no other user can
  swap a path component for a link while root creates the directory;
  missing parents are created as `root:root` `0755`.
- **Links:** the helper creates the links as the user of the instance, so
  root never follows or places a link in a directory the instance controls.
  It creates `Data` when Foundry Virtual Tabletop has not started yet and
  the missing folders on the way to a link (such as `Data/assets`, mode
  `0750` like the folders Foundry Virtual Tabletop creates), and replaces a
  link with another target. A file or directory in the way of a link, and a
  link or file in place of a folder on the way, stays untouched and fails
  the run (after the other links, instances and restarts): move its content
  into the shared directory or rename it, then run the role again. A changed
  link needs no restart.
- **Removing:** the role cannot tell the links it created from links of the
  game master, so a link of an entry removed from the list, or of an
  instance switched to `shared_dirs: []`, stays: remove
  `<data_dir>/Data/<name>` by hand. Folders the role created on the way to
  it stay as well. The shared directory itself always
  stays. Instances with `state: absent` get no links, nor do instances whose
  release file is missing (they are not configured at all).
- When several entries name the same `path`, the first one decides owner,
  group and mode of a new directory.

### Service Sandbox

`foundryvtt@.service` runs `node <release>/main.js --dataPath=<data_dir>
--noupdate --noupnp` as the user of the instance, without capabilities,
with `NoNewPrivileges`, `ProtectSystem=strict` (the data directory is the
only writable path), `ProtectHome`, private `/tmp` and devices, a system
call filter (`@system-service`) and the address families `AF_UNIX`,
`AF_INET`, `AF_INET6` and `AF_NETLINK` (Node.js reads the network
interfaces). Version and data directory come from the drop-in
`/etc/systemd/system/foundryvtt@<name>.service.d/instance.conf`. A setting
that needs more, such as `sslCert`/`sslKey` outside the data directory, needs
the files readable by the user of the instance; keep them in the data
directory or use the proxy for TLS. The
[shared directories](#shared-directories-1) are readable to the services as
well, but read-only. Logs go to the journal
(`journalctl -u foundryvtt@<name>`) and to `Logs` in the data directory.

### Removing State

`state: absent` stops and disables the service and removes its drop-in
`instance.conf` (other files in the drop-in directory are not the role's and
stay); the data directory and the user stay, the user still owns the data. A release
directory is removed once no drop-in names its version. To remove an
instance completely, set it absent, run the role, then delete the data
directory, the user `foundryvtt-<name>` and its group by hand and drop the
entry. The role never uninstalls `unzip` or Node.js; to remove Foundry
Virtual Tabletop from a host, also delete `foundryvtt_install_root` and
`/etc/systemd/system/foundryvtt@.service`, stop and disable
`foundryvtt-backup.timer` and delete `foundryvtt_backup_dir`,
`/usr/local/bin/foundryvtt-backup` and the backup units. The copies in
`foundryvtt_backup_dir` are never removed by the role.

A data directory that already exists keeps its content. Root sets owner and
mode of the data directory itself (see [Instances](#instances) for the
directories it accepts) and touches nothing inside: `Config`,
`options.json` and `admin.txt` are written by a helper that runs as the user
of the instance, refuses links and replaces files by rename, so a link the
instance placed in its data directory gives no access beyond its own. Data
moved in from another installation must belong to the user of the instance
(`chown -R foundryvtt-<name>:foundryvtt-<name> <data_dir>`). The user has
the home `/nonexistent`; the service works in the data directory.

## References

Related roles:

- [marcstraube.common.nodejs](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/nodejs/README.md)
  — Node.js, prerequisite
- [marcstraube.common.vendor_packages](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/vendor_packages/README.md)
  — vendor directory the release files go to by default
- [marcstraube.server.nginx](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/nginx/README.md)
  — reverse proxy
- [marcstraube.server.apache](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/apache/README.md)
  — reverse proxy
- [marcstraube.common.firewalld](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/firewalld/README.md)
  — firewall rules

External:

- [Installation Guide](https://foundryvtt.com/article/installation/)
- [Hosting and Connectivity](https://foundryvtt.com/article/hosting/)
- [Application Configuration (options.json)](https://foundryvtt.com/article/configuration/)
- [Nginx Reverse Proxy](https://foundryvtt.com/article/nginx/)
- [Apache Reverse Proxy](https://foundryvtt.com/article/apache/)
- [Purchased Software Licenses](https://foundryvtt.com/me/licenses)
- [User Data Backup](https://foundryvtt.com/article/user-data-backup/)
- [Automatic Backups](https://foundryvtt.com/article/automatic-backups/)

## License

MIT

## Author

Marc Straube
