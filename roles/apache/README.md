# marcstraube.server.apache

Install and configure Apache HTTP Server.

## Description

Installs and configures Apache 2.4+ as a web server or reverse proxy.
Supports MPM selection, HTTP/2, SSL/TLS with modern ciphers, virtual hosts,
reverse proxy, PHP-FPM integration, and security hardening.

## Requirements

- ansible-core >= 2.19
- `ansible.posix` collection (for firewalld integration)
- `community.general` collection 13.4.0 or later (on Debian, `apache2_module`
  must handle a configuration the [configuration test](#configuration-test)
  rejected)

## Supported Platforms

| Platform                  | Notes              |
| ------------------------- | ------------------ |
| Arch Linux                | Package: `apache`  |
| Debian Trixie             | Package: `apache2` |
| EL 9 (Rocky, Alma, RHEL)  | Package: `httpd`   |
| EL 10 (Rocky, Alma, RHEL) | Package: `httpd`   |

Other distributions in the same os_family (EndeavourOS, Manjaro, Ubuntu, Mint,
Fedora) should work but are not actively tested. Use distro-specific vars
overrides if needed.

## Role Variables

See [defaults/main.yml](defaults/main.yml) for all available variables.

### Role Control

| Variable                 | Default | Description                         |
| ------------------------ | ------- | ----------------------------------- |
| `apache_enabled`         | `false` | Enable the apache role              |
| `apache_service_enabled` | `true`  | Enable and start the Apache service |

### Package Updates

| Variable                  | Default     | Description                                                      |
| ------------------------- | ----------- | ---------------------------------------------------------------- |
| `apache_packages_state`   | `'present'` | `present` installs missing packages only, `latest` updates them  |
| `apache_packages_minimum` | `''`        | Lowest acceptable Apache version, string or mapping per platform |

A regular run never updates Apache. A targeted update, for example for a
security release, is requested on the command line:

```bash
ansible-playbook site.yml --tags apache \
  -e apache_packages_state=latest \
  -e apache_packages_minimum=2.4.66
```

With `latest` the role refreshes the package metadata and updates every
installed Apache package in one transaction, including the parts pulled in
as dependencies (on Debian `apache2*`, on EL `httpd*` and `mod_ssl`). Module
packages of other roles, such as the PHP module, stay with those roles. The
role reports the version change.

`apache_packages_minimum` is checked twice. Before the update the role asks
the package manager which version the update would install and fails
without a change when it is older than the minimum, which shows that the
repository does not carry the fix yet. After the update it checks the
installed version again; this check is skipped under `--check`.

The minimum is an upstream version (`2.4.66`, any distribution release of
it) or the full distribution version (`2.4.69-1~deb13u1`,
`2.4.62-13.el9_8.9`). Debian and EL ship many fixes as backports that only
raise the release, so only the full version proves such a fix. Versions are
compared with the rules of the distribution (`dpkg --compare-versions`, rpm,
`vercmp`); a minimum without an epoch takes the epoch of the package. For
mixed hosts in one run, pass a mapping per platform; the keys are
`<os_family>-<major>` or `<os_family>`, and a host without a matching key
fails before any change:

```yaml
# apache-minimum.yml, passed with -e @apache-minimum.yml
apache_packages_minimum:
  Debian: '2.4.69-1~deb13u1'
  RedHat-9: '2.4.62-13.el9_8.9'
  RedHat-10: '2.4.63-13.el10_2.8'
  Archlinux: '2.4.66'
```

The packages usually restart Apache themselves. When they did not, for
example because of a `policy-rc.d`, the running main process still executes
the replaced binary; the role then tests the configuration with `apachectl
configtest` and restarts Apache. When the test fails, the run fails without
a restart and the running main process keeps serving; the next run with
`latest` restarts it.

On Arch Linux `apache_packages_state` is ignored: updating single packages
is a partial upgrade there, Apache updates with the full system upgrade.
Run the role with `latest` together with the system upgrade (`--tags
system-update,apache`) to restart Apache after it.

### User

| Variable             | Default | Description                                     |
| -------------------- | ------- | ----------------------------------------------- |
| `apache_user_groups` | `[]`    | Supplementary groups of the user Apache runs as |

Use it when static files belong to a shared group, for example the group the
PHP-FPM workers run as. The groups are added to the existing ones and must
exist; the run fails on a missing group. Removing an entry does not remove the
membership; remove it by hand (`gpasswd -d <user> <group>`). The role reloads
Apache gracefully when the membership changes: the main process replaces its
children, which take the groups of the user at their start. On Debian
(`www-data`) and Arch Linux (`http`) the user is shared with other web
services, on EL (`apache`) with the default PHP-FPM pool; they get the groups
as well and need a restart of their own.

Every group is granted to all code that runs as the web server user,
including PHP code run by mod_php and CGI scripts, and also PHP-FPM pools and
other services that share the user. Avoid privileged
groups such as `root`, `wheel`, `sudo`, `adm`, `shadow`, `ssl-cert`,
`systemd-journal`, `docker`, `libvirt` or `disk`.

### Essential Variables

| Variable                  | Default                   | Description                       |
| ------------------------- | ------------------------- | --------------------------------- |
| `apache_mpm_module`       | `'event'`                 | MPM module (prefork/worker/event) |
| `apache_server_name`      | `'{{ ansible_fqdn }}'`    | Server hostname                   |
| `apache_server_admin`     | `'webmaster@example.com'` | Server admin email                |
| `apache_listen_ports`     | `[80]`                    | HTTP listen ports                 |
| `apache_listen_ssl_ports` | `[443]`                   | HTTPS listen ports                |
| `apache_ssl_enabled`      | `false`                   | Enable SSL/TLS                    |
| `apache_http2_enabled`    | `false`                   | Server default for HTTP/2         |

### MPM Tuning

| Variable                               | Default | Description                    |
| -------------------------------------- | ------- | ------------------------------ |
| `apache_mpm_start_servers`             | `3`     | StartServers (event/worker)    |
| `apache_mpm_min_spare_threads`         | `25`    | MinSpareThreads                |
| `apache_mpm_max_spare_threads`         | `75`    | MaxSpareThreads                |
| `apache_mpm_threads_per_child`         | `25`    | ThreadsPerChild                |
| `apache_mpm_max_request_workers`       | `400`   | MaxRequestWorkers              |
| `apache_mpm_max_connections_per_child` | `1000`  | MaxConnectionsPerChild         |
| `apache_mpm_server_limit`              | `''`    | ServerLimit; empty: no setting |

Without `ServerLimit`, Apache sizes its scoreboard to
`MaxRequestWorkers / ThreadsPerChild` server processes, with no free slot.
A process that is shutting down keeps its slot until its last connection ends:
after a graceful reload, when idle threads exceed `MaxSpareThreads`, and when it
reaches `MaxConnectionsPerChild`. Apache then cannot start new processes and
logs `AH03490: scoreboard is full, not at MaxRequestWorkers`. Set
`apache_mpm_server_limit` above that ratio, for example to twice its value, to
leave room for these processes.

The role checks that `apache_mpm_server_limit` × `apache_mpm_threads_per_child`
reaches `apache_mpm_max_request_workers`. Apache reads `ServerLimit` only at
startup, so the role restarts Apache instead of reloading it when the value
changes. A restart interrupts the service. On EL and Debian the unit stops
Apache gracefully: it closes its listening sockets at once and starts again only
after the open connections have finished. On Arch Linux the unit stops Apache
immediately, aborting requests in progress.

### Security

| Variable                          | Default  | Description                      |
| --------------------------------- | -------- | -------------------------------- |
| `apache_server_tokens`            | `'Prod'` | ServerTokens directive           |
| `apache_server_signature`         | `'Off'`  | ServerSignature directive        |
| `apache_trace_enable`             | `'Off'`  | TraceEnable directive            |
| `apache_security_headers_enabled` | `true`   | Enable security response headers |
| `apache_hsts_enabled`             | `true`   | Enable HSTS header               |
| `apache_selinux_connect_db`       | `null`   | Let PHP-FPM reach a database     |
| `apache_selinux_network_connect`  | `null`   | Let httpd call out to a service  |
| `apache_selinux_sendmail`         | `null`   | Let httpd submit mail via an MTA |

On SELinux systems, httpd and its PHP-FPM workers cannot open outbound network
connections or submit mail unless the matching boolean is set. In every case the
failure surfaces as a bare permission error, with nothing in the Apache or PHP
logs pointing at SELinux.

Set `apache_selinux_connect_db` when an application served by this role connects
to a database on another host, `apache_selinux_network_connect` when it calls out
to a remote service such as an API endpoint, and `apache_selinux_sendmail` when
it sends mail through PHP's `mail()` or a sendmail binary. Reverse proxy vhosts
are handled automatically: `httpd_can_network_connect` is also enabled whenever
`apache_reverse_proxies` is set; setting `apache_selinux_network_connect` to
`false` alongside reverse proxies fails the run.

Each variable takes three values: `true` switches the boolean on, `false`
switches it off, and `null` (the default) leaves it as it is on the host. The
booleans apply to the whole `httpd_t` domain, which nginx and PHP-FPM share, so
the role switches one off only when the variable is explicitly `false`.
Returning a variable to `null` therefore does not revert a boolean the role set
earlier; set it to `false` for that.

SELinux also restricts the ports httpd may bind to those labeled `http_port_t`
(80, 81, 443, 488, 8008, 8009, 8443 and 9000). Every other port in
`apache_listen_ports`, and in `apache_listen_ssl_ports` while SSL is enabled,
gets that label from the role; without it Apache cannot bind the port and shuts
down on the next reload. Labels the role added stay in place when a port is
removed from the lists.

### Sensitive Paths

| Variable                      | Default   | Description                          |
| ----------------------------- | --------- | ------------------------------------ |
| `apache_deny_htaccess`        | `true`    | Deny `.ht*` files                    |
| `apache_deny_sensitive_files` | `true`    | Deny `apache_deny_patterns`          |
| `apache_deny_patterns`        | see below | Paths denied in every document root  |

```yaml
apache_deny_patterns:
  - '\.git'
  - '\.svn'
  - '\.hg'
  - '\.env'
  - '\.env\.[^/]+'
  - '\.DS_Store'
  - 'Thumbs\.db'
  - '[^/]+~'
  - '[^/]+\.(bak|orig|swp|swo)'
  - '[^/]+\.sql(\.(gz|bz2|xz|zst))?'
```

The patterns are rendered server-wide as one `<DirectoryMatch>`, anchored as
`/(...)(/|$)`. Each pattern must therefore match a whole path component:
`\.git` blocks `.git` and everything below it, but not `.github`. Apache
applies the section to file paths as well, so files such as `.env` are covered
too.

### HTTP/2

| Variable                           | Default | Description                       |
| ---------------------------------- | ------- | --------------------------------- |
| `apache_http2_enabled`             | `false` | Server default for HTTP/2 (`h2`)  |
| `apache_http2_max_session_streams` | `100`   | `H2MaxSessionStreams`             |
| `apache_http2_initial_window_size` | `65535` | `H2WindowSize`                    |

`apache_http2_enabled` sets the server default, rendered as `Protocols` in
the main configuration. An entry of `apache_vhosts_ssl` overrides it with
`http2: true` or `http2: false`:

```yaml
apache_http2_enabled: true
apache_vhosts_ssl:
  - server_name: 'www.example.com'
    certificate_file: '/etc/letsencrypt/live/www.example.com/fullchain.pem'
    certificate_key_file: '/etc/letsencrypt/live/www.example.com/privkey.pem'
  - server_name: 'intranet.example.com'
    certificate_file: '/etc/letsencrypt/live/intranet.example.com/fullchain.pem'
    certificate_key_file: '/etc/letsencrypt/live/intranet.example.com/privkey.pem'
    http2: false
```

A vhost without the key inherits the server default, and its configuration
carries no HTTP/2 line; changing `apache_http2_enabled` changes every such
vhost. A vhost with the key gets its own `Protocols` line (`h2 http/1.1` or
`http/1.1`), even when the value equals the server default, so its setting
holds whatever the server default is, also in a run limited to
`--tags apache:vhosts`. The key accepts `true` and `false` only.
`apache_http2_enabled` also accepts the strings `true`, `false`, `yes`, `no`,
`on`, `off`, `1` and `0` in any case, which is what `-e` passes. Anything
else fails the run before any change.

`mod_http2` is loaded while the server default or at least one SSL vhost
enables HTTP/2, and dropped once none does; on Debian the role disables it
with `a2dismod`. Debian's `mods-available/http2.conf` sets
`Protocols h2 h2c http/1.1` server-wide, and `Protocols` lines in one context
add up, so the role replaces that file with a neutral one. The file is a
dpkg conffile: Ansible's `apt` module keeps the local version on updates
(`--force-confold`), but when Debian changes the file, an interactive
`apt upgrade` asks which version to keep and unattended-upgrades holds
`apache2` back until it is updated by hand. Keeping the local version is the
right answer; with the maintainer's version, the next run of the role writes
the neutral file again. On EL the role installs
`mod_http2`, which `httpd` only pulls in as a weak dependency. The `H2*`
settings apply whenever the module is loaded.

HTTP/2 is negotiated over TLS (ALPN) only; the role never enables `h2c`, so
the key has no effect on `apache_vhosts` and `apache_reverse_proxies`. Apache
selects the vhost for the negotiation by SNI: a client that sends no SNI gets
the protocols of the first SSL vhost on that address and port (see
[Default Vhost](#default-vhost)).

Reasons to switch HTTP/2 off for a single vhost while the server keeps it:

- Client certificates checked per directory (`SSLVerifyClient` inside a
  `<Location>` or `<Directory>`) need a TLS renegotiation, which HTTP/2 does
  not allow; those requests fail under HTTP/2.
- Connection-based authentication (NTLM, Negotiate) binds the login to the
  TCP connection, which HTTP/2 shares between requests.
- Backends or clients that do not cope with HTTP/2.
- A vulnerability in the HTTP/2 implementation: set
  `apache_http2_enabled: false` with no vhost enabling it until an update is
  available, which unloads `mod_http2` altogether. For an immediate run,
  `--tags apache -e apache_http2_enabled=false` does the same.

`http2: false` on a vhost that shares its address and port with a vhost
with HTTP/2 on is no hard guarantee against the HTTP/2 attack surface: a
client can send the SNI of the other vhost, or none at all when the first
vhost has HTTP/2 on, and still speak HTTP/2 to `mod_http2`. Only HTTP/2 off
for the server, with no vhost enabling it, removes it.

### Modules

| Variable                  | Default | Description                                    |
| ------------------------- | ------- | ---------------------------------------------- |
| `apache_modules_enabled`  | `[]`    | Additional modules to load                     |
| `apache_modules_disabled` | `[]`    | Modules to keep out, even if a feature uses it |
| `apache_optional_modules` | `[]`    | Same as `apache_modules_enabled`               |
| `apache_status_enabled`   | `false` | Serve `/server-status` to localhost            |

The role loads only the modules its configuration needs. A fixed base set
(`authz_core`, `authz_host`, `dir`, `log_config`, `mime`, `reqtimeout`,
`unixd`) is always loaded. Every enabled feature adds its own modules:

| Feature                                                   | Modules                          |
| --------------------------------------------------------- | -------------------------------- |
| `apache_ssl_enabled`                                      | `ssl`, `socache_shmcb`           |
| `apache_security_headers_enabled`                         | `headers`                        |
| a reverse proxy with `proxy_headers`                      | `headers`                        |
| `apache_compression_enabled`                              | `deflate`, `filter`, `setenvif`  |
| `apache_caching_enabled`                                  | `expires`                        |
| `apache_acme_challenge_enabled`                           | `alias`                          |
| `apache_http2_enabled` or an SSL vhost with `http2: true` | `http2`                          |
| `apache_status_enabled`                                   | `status`                         |
| `apache_remoteip_header`                                  | `remoteip`                       |
| `apache_php_fpm_enabled`                                  | `proxy`, `proxy_fcgi`            |
| `apache_reverse_proxies`                                  | `proxy`, `proxy_http`, `rewrite` |
| a vhost with `redirect_to_https`                          | `rewrite`                        |

Modules an application needs beyond that go into `apache_modules_enabled`,
for example `rewrite` for `.htaccess` rules, `auth_basic`, `authn_file` and
`authz_user` for Basic Auth, `access_compat` for Apache 2.2 syntax
(`Order`/`Allow`/`Deny`) or `autoindex` for directory listings. Names are
written without the `mod_` prefix. Modules a listed one depends on are added
automatically.

On EL and Arch Linux the role writes one `LoadModule` line per module into
`httpd.conf`; the package's `conf.modules.d` is not included. A listed
module is loaded only; its configuration comes from the role variables or
`apache_extra_config`. On EL the role replaces two files of the packages
with empty ones: `conf.d/autoindex.conf` of `httpd`, whether `autoindex` is
loaded or not, since it applies `IndexOptions`, icons and an `Alias /icons/`
to every vhost and stops Apache from starting without `mod_autoindex`; and
`conf.d/ssl.conf` of `mod_ssl`, whether SSL is enabled or not, since the SSL
configuration lives in `httpd.conf` and the SSL vhosts. Both replaced files
survive package updates, and exclusive vhost pruning keeps them. On Arch
Linux the role's `httpd.conf` does not include `extra/httpd-autoindex.conf`.

On Debian the role enables the modules with `a2enmod`, which also enables the
configuration the package ships next to a module
(`mods-available/autoindex.conf` with `IndexOptions` and icons). Modules the
`apache2` package enables by default but nothing needs are disabled with
`a2dismod`. Modules enabled by other packages, such as `php` or `security2`,
are left alone unless they appear in `apache_modules_disabled`.

On EL and Arch Linux the role's `httpd.conf` hides dotfiles, backup files
and version control files from directory listings with the `IndexIgnore` of
the packages (`.??* *~ *# HEADER* README* RCS CVS *,v *,t`), so `.git`,
`.env` or `config.php~` never show up in a listing; on Debian the package's
`autoindex.conf` sets it. Otherwise listings run on the built-in defaults of
`mod_autoindex` on EL and Arch Linux. Further settings, such as
`IndexOptions`, `ReadmeName` or `HeaderName`, go into
`apache_extra_config`. The icons also need `alias`
and an `Alias /icons/` to the icon directory of the package; on Debian the
`mods-available/alias.conf` that `a2enmod alias` enables provides it, on EL
and Arch Linux it goes into `apache_extra_config` as well:

```yaml
apache_modules_enabled:
  - 'autoindex'
  - 'alias'
# EL and Arch Linux; on Debian the package configuration of both modules covers it
apache_extra_config: |
  IndexOptions FancyIndexing HTMLTable VersionSort
  ReadmeName README.html
  HeaderName HEADER.html
  Alias /icons/ "/usr/share/httpd/icons/"
  <Directory "/usr/share/httpd/icons">
      Options None
      AllowOverride None
      Require all granted
  </Directory>
```

### PHP-FPM

| Variable                 | Default   | Description                          |
| ------------------------ | --------- | ------------------------------------ |
| `apache_php_fpm_enabled` | `false`   | Enable PHP-FPM integration           |
| `apache_php_fpm_socket`  | see below | FPM socket the handler proxies to    |
| `apache_php_fpm_timeout` | `60`      | ProxyTimeout for the FPM backend     |
| `apache_php_fpm_scope`   | `'global'`| Where the handler is configured      |

The default socket is `unix:/run/php-fpm/php-fpm.sock|fcgi://localhost`. A Unix
socket needs that placeholder URL after the pipe, because the path alone is not a
complete proxy URL; the role appends it when it is missing. A TCP backend is
written as `fcgi://host:port` and is passed through untouched — appending the
suffix there would make Apache read the whole string as a hostname.

`apache_php_fpm_scope` selects where the handler lands:

- `global` writes a single block into the server configuration. Every vhost
  inherits it, including vhosts written by something other than this role.
- `vhost` writes one `<FilesMatch>` block into every vhost of
  `apache_vhosts_ssl` and `apache_vhosts`. HTTP vhosts with
  `redirect_to_https` are skipped, since they answer every request with a
  redirect.

Both HTTP and SSL vhosts accept `php_fpm_socket` and `php_fpm_timeout`.
In `global` mode a vhost overrides the handler with its own `php_fpm_socket`,
because a vhost-local `<FilesMatch>` takes precedence over the server-context one
— so hosts running several PHP versions stay expressible. The same applies to
`php_fpm_timeout`, and the two override independently: a vhost may set a shorter
timeout and keep using the global handler.

`ProxyTimeout` belongs at server level in `global` mode, since Apache rejects it
in `<Directory>` context.

### Firewall

| Variable                   | Default    | Description           |
| -------------------------- | ---------- | --------------------- |
| `apache_firewalld_enabled` | `true`     | Enable firewalld rule |
| `apache_firewalld_zone`    | `'public'` | Firewalld zone        |

### ACME / Let's Encrypt

| Variable                        | Default                       | Description                                 |
| ------------------------------- | ----------------------------- | ------------------------------------------- |
| `apache_acme_challenge_enabled` | tracks `certbot_enabled`      | Serve ACME challenge, exclude from redirect |
| `apache_acme_webroot`           | tracks `certbot_webroot_path` | Webroot for `/.well-known/acme-challenge/`  |

When enabled, every HTTP and reverse-proxy vhost gets an
`Alias /.well-known/acme-challenge/` into `apache_acme_webroot`
(`/var/www/letsencrypt` when `certbot_webroot_path` is not set in the
inventory), a `RewriteCond` that excludes that path from any
`redirect_to_https`, and — for proxy vhosts — a
`ProxyPass /.well-known/acme-challenge/ !` so the challenge is served locally
rather than forwarded. The webroot directory is created automatically. The
default tracks `certbot_enabled`, so certbot's webroot authenticator works
turnkey on hosts where this role and `marcstraube.server.certbot` run together.

The reload handler of this role subscribes to the `Reload cert services` handler
topic of `marcstraube.server.certbot` and `marcstraube.common.pki`, so a
certificate issued or renewed inside the same play takes effect without a
second include of this role. Renewal through the certbot timer runs outside of
Ansible — set `certbot_apache_enabled` for that path.

### Default Vhost

Apache answers requests whose Host header matches no vhost (direct IP access,
unknown domains) from the first loaded vhost — with this role that means the
alphabetically first config file. Set `default_vhost: true` on at most one
entry per list (`apache_vhosts`, `apache_vhosts_ssl`, `apache_reverse_proxies`)
to deploy that config as `00-<name>.conf`, making it the explicit catch-all.
On the SSL side the default vhost also serves clients with unknown SNI. When
`apache_vhosts_exclusive` is enabled, the previously unprefixed config of a
newly flagged vhost is pruned automatically.

The switches of the vhost lists accept `true` and `false` only:
`default_vhost` in every list, `redirect_to_https` in `apache_vhosts` and
`apache_reverse_proxies`, `proxy_preserve_host` and `websocket_enabled` in
`apache_reverse_proxies`, and `http2` (see [HTTP/2](#http2)) as well as
`ssl_honor_cipher_order` (default `apache_ssl_honor_cipher_order`) in
`apache_vhosts_ssl`. Anything else, such as a quoted `'false'` (which a
template would read as on), `~` or `1`, fails the run before any change.
`apache_ssl_honor_cipher_order` (default `true`) takes the same values as
`apache_http2_enabled`, the strings `-e` passes included.

### Exclusive Vhost Pruning

| Variable                  | Default | Description                                       |
| ------------------------- | ------- | ------------------------------------------------- |
| `apache_vhosts_exclusive` | `false` | Remove orphaned role-managed vhost configs        |
| `apache_vhosts_keep`      | `[]`    | Config file names to keep even when unmanaged     |

With `apache_vhosts_exclusive: true` the role removes vhost configs it deployed
earlier that are no longer listed in `apache_vhosts`, `apache_vhosts_ssl` or
`apache_reverse_proxies` — for example after a vhost was renamed or dropped
from inventory. On Debian the site is disabled via `a2dissite` before the file
is removed. Only files whose content starts with the `ansible_managed` header
are removed; distro-provided or hand-written configs never match and are left
untouched. If the `ansible_managed` text changes between runs, configs deployed
with the old text are no longer recognized and survive (fail-safe — remove them
by hand or re-deploy first). List file names in `apache_vhosts_keep` to exempt
unmanaged files explicitly.

### Document Roots

| Variable                      | Default      | Description                                  |
| ----------------------------- | ------------ | -------------------------------------------- |
| `apache_document_root_policy` | `'disabled'` | How vhost document roots are created/managed |

The policy applies to the `document_root` of every entry in `apache_vhosts`
and `apache_vhosts_ssl`; an entry overrides it with its own
`document_root_policy` key.

| Policy     | Behavior                                                                     |
| ---------- | ---------------------------------------------------------------------------- |
| `managed`  | Create the directory and enforce `owner`, `group` and `mode` on every run    |
| `seed`     | Create the directory only if nothing is at the path; never touch it later    |
| `disabled` | Never create or change the directory                                         |

`seed` suits a document root that a deploy process takes over: a fresh host
gets an empty directory to work in, and once the deployment replaces it (for
example with a symlink to the current release) or changes its owner, the role
leaves it alone. Any existing entry counts as present — directory, file or
symlink, even a symlink whose target does not exist yet. `managed` follows a
symlink and enforces the settings on its target.

The vhost keys `owner`, `group` and `mode` default to the Apache user, the
Apache group and `'0755'`.

```yaml
apache_vhosts:
  - server_name: 'app.example.com'
    document_root: '/var/www/app.example.com/public'
    document_root_policy: 'seed'
    owner: 'deploy'
    group: 'apache'
    mode: '0775'
```

> **Deprecation:** the vhost key `create_document_root` is removed in v2.0.0.
> Until then `true` maps to `document_root_policy: 'managed'` and `false` to
> `'disabled'`, and every run prints a deprecation warning for each vhost that
> still sets it.

### Writable Paths

| Variable                | Default | Description                               |
| ----------------------- | ------- | ----------------------------------------- |
| `apache_writable_paths` | `[]`    | Directories the web applications write to |

Under SELinux, the web server and its PHP-FPM workers may only write to paths
labeled `httpd_sys_rw_content_t`, or `httpd_log_t` for log files. A cache or
storage directory below the document root inherits the read-only
`httpd_sys_content_t`, and a log directory below `/var/log` gets `var_log_t`;
the application then fails with a bare permission error. Each entry of
`apache_writable_paths` gets a persistent file context for `<path>(/.*)?` on
RedHat with SELinux enabled. The role restores the labels of the directory
and everything below it when the context is new or changed, and on every run
it compares the label of the directory itself with the context and restores
the labels when they differ. Other platforms and hosts with SELinux disabled
get no labels. On RedHat the role installs `policycoreutils-python-utils`,
which provides `semanage`.

| Key     | Default                  | Description                                   |
| ------- | ------------------------ | --------------------------------------------- |
| `path`  | (required)               | Absolute path, no trailing slash              |
| `type`  | `httpd_sys_rw_content_t` | SELinux type of the directory and its content |
| `owner` | Apache user              | Owner of the directory the role creates       |
| `group` | Apache group             | Group of the directory the role creates       |
| `mode`  | `'0755'`                 | Mode of the directory the role creates        |

`type` accepts `httpd_sys_rw_content_t`, `httpd_sys_ra_content_t` (append
only), `httpd_log_t` and `httpd_cache_t`. A `path` consists of letters,
digits and `.`, `_`, `@`, `-`, and `*` as a whole component; it becomes part
of the file context regex, with the dots escaped.

A `*` component matches exactly one component, for a writable directory whose
path changes with every release (`/srv/app/builds/*/cache`); it becomes
`[^/]+` in the file context. At least two components precede the first
`*` (`/var/www/*/cache`), so a context never covers every directory below a
top level directory (`/*`, `/var/*` and `/*/data` are rejected). The role
creates no directory for such an entry, so `owner`, `group` and `mode` are
rejected with it, as is a `*` inside a component (`release-*`). On every run the role checks the label of
every existing match and restores the labels below a match whose label
differs. A directory the deployment creates later inherits the type of its
parent, like any new directory; the deployment runs `restorecon -R` on it
right after creating it. The file context makes that the right label and
keeps it when the file system is relabeled:

```bash
mkdir -p /srv/app/builds/2026-12-08/cache
restorecon -R /srv/app/builds/2026-12-08/cache
```

With `owner`, `group` or `mode` set, the role creates the directory on every
platform and enforces all three on every run. Missing parent directories are
created with the same settings, so let the document root exist first or list
the parent as an entry of its own before. Without any of the three, the path
is only labeled. A path that does not exist yet is skipped; when the
application creates the directory later, it inherits the type of its parent
until the next run of the role restores its labels. Only the directory itself
is compared on every run, not its content: a file below it that got a wrong
label some other way (e.g. moved with `mv` from another directory) stays as
it is until the context changes or `restorecon -R <path>` runs.

The default owner and group are the Apache user and group, which on EL is
also the user of the PHP-FPM pools; a pool with its own user (`fpm_pools`)
needs `owner` and `group` set explicitly.

Removing an entry leaves the directory and its file context in place. Remove
the context by hand with `semanage fcontext -d '<path>(/.*)?'` (dots escaped
as `\.`, `*` written as `[^/]+`) and run `restorecon -R <path>`.

```yaml
apache_writable_paths:
  # Cache below the document root, written by the PHP-FPM pool user
  - path: '/var/www/app.example.com/var/cache'
    owner: 'apache'
    group: 'apache'
    mode: '0750'
  # Cache of every release, labeled only
  - path: '/srv/app/builds/*/cache'
  # Log directory below /var/log
  - path: '/var/log/app'
    type: 'httpd_log_t'
    owner: 'apache'
    group: 'apache'
    mode: '0750'
```

### Address Binding

By default every vhost answers on all addresses (`<VirtualHost *:PORT>`). Set
`listen_address` on an entry of `apache_vhosts`, `apache_vhosts_ssl` or
`apache_reverse_proxies` to bind it to one address, for example a backend
behind a reverse proxy that should only answer on its internal interface.
IPv6 addresses go in brackets (`'[2001:db8::10]'`).

`listen_address` only changes the `<VirtualHost>` line. Apache accepts
connections on that address only if a matching `Listen` entry exists:
`apache_listen_ports` and `apache_listen_ssl_ports` are rendered verbatim, so
list the entries as `'ADDRESS:PORT'`. Two `Listen` entries for the same
address and port make Apache refuse to start.

```yaml
apache_listen_ports:
  - '192.0.2.10:8081'
apache_vhosts:
  - server_name: 'app.example.com'
    document_root: '/var/www/app.example.com'
    listen_address: '192.0.2.10'
    listen_port: 8081
```

Binding to an address limits the interfaces Apache listens on; it does not
restrict which clients may connect. Restrict the source addresses with the
firewall, for example through the `marcstraube.common.firewalld` role.

### Proxy Request Headers

| Key (`apache_reverse_proxies`) | Default | Description                                       |
| ------------------------------ | ------- | ------------------------------------------------- |
| `proxy_headers`                | –       | Request headers to the backend, name to value     |

`proxy_headers` takes a mapping of header name to value. Each header becomes
a `RequestHeader set` in the reverse proxy vhost, which replaces a header of
that name the client sent; an empty value (`''`) becomes `RequestHeader
unset` and removes it. With any `proxy_headers` set, the role loads
`mod_headers` through the main configuration (`apache:configure`), like the
proxy modules. If `mod_headers` is not loaded yet (security headers off), a
run limited to `--tags apache:vhosts` that adds the first `proxy_headers`
therefore fails at the configuration test, before Apache reloads.

Values are quoted by the role (a `"` or `\` in the value reaches
`mod_headers` unchanged) and use the value syntax of `mod_headers`:

| In the value          | Sent to the backend                                          |
| --------------------- | ------------------------------------------------------------ |
| `%%`                  | A literal `%`; so is a `%` at the very end                   |
| `%{VARNAME}e`         | Environment variable of the request, `(null)` if unset       |
| `%{VARNAME}s`         | `mod_ssl` variable such as `SSL_PROTOCOL`, `(null)` if unset |
| `%t`, `%D`            | Request time, duration in microseconds (`t=…`, `D=…`)        |
| `%l`, `%i`, `%b`      | Load average, idle and busy workers (`l=…`, `i=…`, `b=…`)    |
| `\\`                  | A literal `\`                                                |
| `\t`                  | A tab                                                        |
| `\` before others     | The backslash itself, so `\%` does not escape `%`            |
| `${NAME}`             | A `Define` or environment variable of httpd, see below       |
| `expr=…` at the start | The whole value is an Apache expression (`ap_expr`)          |

Any other `%` (`50% off`, `%{VARNAME}` without a letter, an unknown letter)
fails the run before any change; write a literal percent sign as `%%`.
`\n` and `\r` would put a line break into the header and fail the run as
well; write `\\n` for a backslash followed by `n`. A value starting with
`expr=` is an Apache expression, where `\\` is a backslash, `\n`, `\r`,
`\b` and `\f` are control characters and an octal escape such as `\012`
stands for any byte: the role refuses those and leaves the rest of the
expression to Apache's configuration test.
Apache replaces `${NAME}` anywhere in its configuration when it reads it,
with a `Define` or an environment variable of the httpd process, and keeps
it as written if neither exists.

```yaml
proxy_headers:
  # The backend receives "X-Discount: 50% t=1765450000000000"
  X-Discount: '50%% %t'
```

`Host` only reaches the backend with `proxy_preserve_host: true` (the
default): without it `mod_proxy` replaces the header with the host of
`proxy_pass`, so the role refuses a `Host` entry there. `mod_proxy` also
drops or rebuilds other headers before the request goes to the backend,
among them `Connection` (and every header it names), `Proxy-Connection`,
`Keep-Alive`, `TE`, `Trailer`, `Upgrade`, `Content-Length` and
`Transfer-Encoding`; the role does not check for those.

`mod_proxy_http` adds `X-Forwarded-For`, `X-Forwarded-Host` and
`X-Forwarded-Server` after `mod_headers` has run (`ProxyAddHeaders On`, the
default) and appends to a header that is already there. An
`X-Forwarded-For` the client sent therefore reaches the backend as the
left-most entry, followed by the client address. A backend that takes the
left-most entry as the client address (Express with `trust proxy` enabled,
for instance) then sees an address the client chose, in its logs, rate
limits and fail2ban. Unset the header, so `mod_proxy_http` sends the client
address alone:

```yaml
apache_reverse_proxies:
  - server_name: 'app.example.com'
    proxy_pass: 'http://127.0.0.1:3000'
    proxy_headers:
      X-Forwarded-For: ''
      X-Forwarded-Proto: 'https'
```

For the same reason, a value for one of these three headers does not replace
what `mod_proxy_http` adds but comes before it, and an empty value does not
keep it from the backend. To send none of them, put `ProxyAddHeaders Off` into
`custom_config`. With [`apache_remoteip_header`](#client-address-behind-a-reverse-proxy)
set, the client address is the one `mod_remoteip` determined.

Header names may contain letters, digits, `-`, `_` and `.`; a value is a
string or number on one line. Anything else, a name given twice in different
case (Apache compares names without case, so the later line would replace the
earlier one), or a `proxy_headers` that is not a mapping fails the run before
any change.

### Client Address Behind a Reverse Proxy

| Variable                          | Default | Description                                  |
| --------------------------------- | ------- | -------------------------------------------- |
| `apache_remoteip_header`          | `''`    | Header with the client address; empty = off  |
| `apache_remoteip_trusted_proxies` | `[]`    | Proxies whose header is trusted              |

Behind a reverse proxy or load balancer, Apache sees the proxy as the client:
access logs, `REMOTE_ADDR` in applications and `Require ip` all get the proxy
address. With `apache_remoteip_header` set, the role loads `mod_remoteip` and
renders `RemoteIPHeader` and `RemoteIPTrustedProxy` into the main
configuration, so the client address from the header replaces the proxy
address for every vhost. Only requests from the addresses or CIDR ranges in
`apache_remoteip_trusted_proxies` are trusted; the role refuses an empty list,
since any client could otherwise set an arbitrary address through the header.

```yaml
apache_remoteip_header: 'X-Forwarded-For'
apache_remoteip_trusted_proxies:
  - '192.0.2.1'
```

### Service Limits

| Variable              | Default | Description                                                   |
| --------------------- | ------- | ------------------------------------------------------------- |
| `apache_limit_nofile` | `''`    | `LimitNOFILE` of the service; empty keeps the systemd default |

Apache needs one file descriptor per log directive in a virtual host and one
per distinct error log file ([File Descriptor Limits](https://httpd.apache.org/docs/2.4/vhosts/fd-limits.html)).
With the systemd default soft limit of 1024 a host with many virtual hosts that
log separately runs out: the configuration test passes, but the restart fails
with `AH00019: Unable to open logs` and the service stops. Setting
`apache_limit_nofile` (e.g. `65536`) deploys a systemd drop-in with
`LimitNOFILE` and restarts Apache, since a reload keeps the running main
process and its limit. Debian starts Apache through `apachectl`, which applies
its own `ulimit -n` from `APACHE_ULIMIT_MAX_FILES` (8192 when unset); the role
sets that line in `/etc/apache2/envvars` to the same value. Emptying the
variable removes the drop-in and restores the commented distro line.

### Service Startup

The distribution units start Apache after `network.target`, which does not
wait until addresses are configured. A `Listen` entry with an address (for
example `192.0.2.10:8081` in `apache_listen_ports`) then fails at boot with
`AH00072: make_sock: could not bind to address`, and the service stays
stopped. The role deploys a systemd drop-in that orders Apache after
`network-online.target`. That target only waits for configured addresses
when the wait-online service of the network manager is enabled, such as
`NetworkManager-wait-online.service` or
`systemd-networkd-wait-online.service`.

## Tags

| Tag                     | Scope                             |
| ----------------------- | --------------------------------- |
| `apache`                | All role tasks                    |
| `apache:install`        | Package installation              |
| `apache:configure`      | Configuration deployment          |
| `apache:vhosts`         | Virtual host management           |
| `apache:writable-paths` | Writable paths and SELinux labels |
| `apache:service`        | Service management                |
| `apache:firewall`       | Firewalld rule management         |

## Example Playbook

```yaml
- name: Include apache role
  ansible.builtin.include_role:
    name: marcstraube.server.apache
  tags:
    - apache
  when: apache_enabled | default(false) | bool
```

### HTTPS with Reverse Proxy

```yaml
- name: Include apache role
  ansible.builtin.include_role:
    name: marcstraube.server.apache
  vars:
    apache_ssl_enabled: true
    apache_hsts_enabled: true
    apache_http2_enabled: true
    apache_reverse_proxies:
      - server_name: 'app.example.com'
        proxy_pass: 'http://localhost:3000'
        proxy_preserve_host: true
  tags:
    - apache
  when: apache_enabled | default(false) | bool
```

### HTTP vhost with Let's Encrypt (webroot HTTP-01)

The HTTP vhost redirects to HTTPS but still serves the ACME challenge, so
certbot's webroot authenticator can issue the certificate. Enabling
`certbot_enabled` on the host turns `apache_acme_challenge_enabled` on
automatically.

```yaml
- name: Include apache role
  ansible.builtin.include_role:
    name: marcstraube.server.apache
  vars:
    apache_acme_challenge_enabled: true
    apache_vhosts:
      - server_name: 'www.example.com'
        listen_port: 80
        redirect_to_https: true
  tags:
    - apache
  when: apache_enabled | default(false) | bool
```

## Testing

```bash
cd roles/apache
molecule test
```

Driver: `podman` | Platforms: Arch Linux, Debian Trixie, Rocky 9, Rocky 10

## Notes

### Configuration Test

The main configuration and the vhosts are only valid together: switching
SSL off, for example, removes `mod_ssl` from the main configuration while an
SSL vhost that is no longer listed still uses it until exclusive mode prunes
it. Every run therefore tests the complete configuration on disk with
`apachectl configtest` once all files are written, the writable paths exist
and orphaned vhosts are pruned, before Apache is reloaded or restarted. The
web server playbook runs the test again after its second vhost pass
(`tasks_from: vhosts.yml`), which deploys the SSL vhosts once certbot has
issued their certificates. The test also catches files changed outside the
role.

When the test fails, the run fails without a reload or restart and shows the
output of `apachectl configtest`, usually with file and line. Apache keeps
serving the configuration it loaded last, but the broken file stays on disk
and Apache would not start again after a restart or reboot. Correct the
variable that renders the file, or the file if it was changed outside the
role, and run the role again. After a fix outside the role the rerun changes
no file of the role and the reload notifications of the failed run are lost,
so reload Apache by hand (`systemctl reload apache2` on Debian,
`systemctl reload httpd` on Arch Linux and EL). Check mode writes no files
and skips the test.

## References

- [Apache HTTP Server Documentation](https://httpd.apache.org/docs/2.4/)
- [Mozilla SSL Configuration Generator](https://ssl-config.mozilla.org/)
- [CIS Apache HTTP Server Benchmark](https://www.cisecurity.org/benchmark/apache_http_server)
- [Apache MPM Documentation](https://httpd.apache.org/docs/2.4/mpm.html)

## License

MIT

## Author

Marc Straube
