# Migration Guide

Upgrade guide for users of `marcstraube.server`. Each release with
breaking changes adds a section here with before/after inventory
snippets. For the full list of changes per release, see
[CHANGELOG.md](CHANGELOG.md).

Following the [Keep a Changelog](https://keepachangelog.com/) convention,
the file always carries a persistent `## Unreleased` section at the top.
Breaking-change PRs append their entries under that section; the release
workflow dates it to `## v<X.Y.Z> - YYYY-MM-DD` at release time and
inserts a fresh empty `## Unreleased` above it. A release without
entries under `## Unreleased` gets no section of its own. Do not delete the
heading or rename it to a concrete version — the workflow handles that.

## Unreleased

### `nginx` — switches take booleans

The switches of the entries of `nginx_sites` (`enabled`, `http_redirect`,
`websocket`, `ssl.enabled`, `rate_limit.nodelay`, `basic_auth.enabled`,
`authentik.enabled`), of the servers of `nginx_upstreams` (`backup`, `down`)
and, with `nginx_stream_enabled`, of `nginx_stream_upstreams` (`backup`) and
`nginx_stream_servers` (`udp`) accept `true` and `false` only;
`www_redirect` accepts `true`, `false`, `'www'` and `'non-www'`. The role
read them by their truth value, so a quoted `'false'` or `'no'` switched the
feature on. Such a value now fails the run before any change.

The global switches `nginx_sendfile`, `nginx_tcp_nopush`,
`nginx_tcp_nodelay`, `nginx_server_tokens`, `nginx_gzip_vary`,
`nginx_ssl_prefer_server_ciphers`, `nginx_ssl_session_tickets`,
`nginx_ssl_stapling_verify`, `nginx_hsts_include_subdomains` and
`nginx_hsts_preload` now go through the `bool` filter: a string such as
`'false'`, `'no'` or `'off'`, which rendered the directive on before, now
renders it off. Other strings fail the run, except `'build'` for
`nginx_server_tokens`, which now renders `server_tokens build;` instead of
`on`.

#### Required action

Write the switches of the entries without quotes:

```yaml
# Before
nginx_sites:
  - name: 'app.example.com'
    http_redirect: 'false'
    ssl:
      enabled: 'yes'

# After
nginx_sites:
  - name: 'app.example.com'
    http_redirect: false
    ssl:
      enabled: true
```

Check global switches set to a string: `nginx_server_tokens: 'off'` now
hides the version, as intended.

`nginx_access_log` set to `'false'`, `'no'` or `'off'` (as `-e` passes it)
rendered `access_log false main;`, a log file named `false`; it now
switches the access log off. A value other than an absolute path, a
`syslog:` destination or `false`, such as `true` or a relative path, fails
the run; write the absolute path instead.

### `nginx` — `nginx_proxy_headers` is validated

`nginx_proxy_headers` is now checked before any change, like the site key
`proxy_headers`: a header name is a single token of letters, digits, `-`,
`_` and `.`; a value is a string or number on one line; a name may appear
only once (names compare without case); `Host` may not be empty. Some
values the check rejects already failed `nginx -t` (`null`, `Host: ''`, a
value on several lines). These forms rendered before and now fail the run:

- `Host: '""'` or `Host: "''"`, which sent the request without a `Host`
  header
- a boolean value, which nginx received as `True` or `False`
- a name given twice in different case, which sent the header twice
- a name with other characters, such as `X+Id`

#### Required action

Quote boolean values, give each header once, and send the host of
`proxy_pass` with `$proxy_host` instead of an empty `Host`:

```yaml
# Before
nginx_proxy_headers:
  Host: '""'
  X-Flag: true
  X-Real-IP: '$remote_addr'
  x-real-ip: '$remote_addr'

# After
nginx_proxy_headers:
  Host: '$proxy_host'
  X-Flag: 'true'
  X-Real-IP: '$remote_addr'
```

### `nginx` — authentik protects every location of a site

On a site with `authentik.enabled`, the forward auth covered `location /`
of a proxy site only: the entries of `locations` were reachable without
login, and `X-authentik-*` headers the client sent reached their backend
unchanged. A site of type `static`, `php` or `custom` got the outpost
location but no forward auth at all. Now every location the role builds
(`location /`, the PHP location and the static asset location) and every
entry of `locations` requires the login, on every site type; a `custom`
site runs the forward auth on the server level, so its `extra_config`
locations and requests no location matches need the login too; the
server-level `proxy_set_header` lines there end the inheritance of those of
the `http` level. The
`X-authentik-*` headers of authentik go to the backend with
`proxy_set_header` (`location /` of a proxy site and the entries of
`locations`) and as `HTTP_X_AUTHENTIK_*` with `fastcgi_param` (the PHP
location). A new location key `authentik: false` leaves a location reachable
without login; the role then drops the `X-authentik-*` headers the client
sent. The key accepts `true` and `false` only, on sites with
`authentik.enabled`; anything else fails the run before any change.

The role now writes `proxy_set_header` and `error_page 401` lines into the
protected locations of these sites, so they no longer inherit the
`proxy_set_header` lines of the server level (from `extra_config`) or of
the `http` level (a `conf.d` file or an include), nor the `error_page`
lines of the server level. On a proxy site set `proxy_headers: true` on the
location for the headers of the site; on other sites set the headers and
error pages in the `config` of the location. `X-authentik-entitlements` is
now passed from authentik as well, also on `location /`, and no longer
taken from the client. Static assets of a site with authentik are sent with
`Cache-Control: private` instead of `public`.

The `type` of a site now accepts `static`, `proxy`, `php` and `custom`
only. A site of another type got no `location /`; it now fails the run
before any change.

#### Required action

Remove the authentik forward auth lines of your own: an `auth_request` to
the outpost and its `auth_request_set`, `error_page 401` and
`proxy_set_header X-authentik-*` lines in the `config` of the entries of
`locations`, and a `location @goauthentik_proxy_signin` in `extra_config`.
nginx refuses a second `auth_request` in a location, so the configuration
test fails the run until it is gone; a second named location of the same
name is ignored, and a second `proxy_set_header` line sends the header
twice.

Such lines on the server level of `extra_config` go as well. On a `custom`
site the role writes them there itself (nginx refuses a second server-level
`auth_request`). On the other site types the role sets no forward auth on
the server level, and the locations it leaves open (`authentik: false`,
the ACME challenge, `nginx_global_locations`) get no `auth_request off;`,
so a server-level `auth_request` would put them behind the login. Before
you remove the server-level lines there, move every other location of
`extra_config` (also one from an included file) into `locations`, without
the forward auth lines of its own listed above: one that needs the login
as it is, one that stays open with `authentik: false`. The role then
writes the forward auth into the first, and with `proxy_pass` it replaces
the `X-authentik-*` headers of the client in both; a moved location with
`fastcgi_pass`, `uwsgi_pass`, `scgi_pass` or `grpc_pass` sets these
headers for its backend itself, as the README of the role describes.
Otherwise such a location is reachable without login or passes forged
headers to its backend. The role writes
`proxy_set_header` and, for the login, `error_page 401` lines into a moved
location, so it repeats the other server-level `proxy_set_header` and
`error_page` lines of `extra_config` in its `config`.

On a `custom` site with authentik, check each location of `extra_config`
against the list in the README of the role: a location with
`proxy_set_header` lines or a `fastcgi_pass` of its own repeats the
`X-authentik-*` lines, one with an `error_page` of its own adds
`error_page 401 = @goauthentik_proxy_signin;`, and one that must stay
open, such as an own ACME challenge location, sets `auth_request off;`.

Give each location that must stay reachable without login, such as a
health check or an API with a token of its own, `authentik: false`. On a
`static` site whose content must stay public, switch `authentik.enabled`
off or open the public paths with `^~` locations and `authentik: false`; on
a `php` site such a location needs a nested `location ~ \.php$` with its
own `fastcgi_pass` (see the README of the role):

```yaml
# Before
nginx_sites:
  - name: 'app.example.com'
    type: 'proxy'
    proxy_pass: 'http://127.0.0.1:3000'
    authentik:
      enabled: true
    locations:
      - path: '= /health'
        config: |
          proxy_pass http://127.0.0.1:3000;

# After
nginx_sites:
  - name: 'app.example.com'
    type: 'proxy'
    proxy_pass: 'http://127.0.0.1:3000'
    authentik:
      enabled: true
    locations:
      - path: '= /health'
        authentik: false
        config: |
          proxy_pass http://127.0.0.1:3000;
```

### `apache` — `autoindex` loads the module only on EL and Arch Linux

On EL and Arch Linux `autoindex` in `apache_modules_enabled` loads the module
only; its settings go into `apache_extra_config`. Debian keeps the
`mods-enabled/autoindex.conf` of its package (`IndexOptions`,
`Alias /icons/`, `IndexIgnore`) and is not affected.

On EL the role now replaces the `conf.d/autoindex.conf` of `httpd` with a
neutral file whether `autoindex` is loaded or not, and exclusive vhost
pruning always keeps it. Hosts that load `autoindex` through
`apache_modules_enabled` or `apache_optional_modules` from the first run
lose the settings of the package file: `IndexOptions FancyIndexing HTMLTable
VersionSort`, `ReadmeName README.html`, `HeaderName HEADER.html`, the icons
and an `Alias /icons/` for every vhost. The `IndexIgnore` of the package file,
which hides dotfiles and backup files from listings, now comes from the
role's `httpd.conf` on EL and Arch Linux, so `.git` or `.env` stay out of
listings. Everything else runs on the built-in defaults of `mod_autoindex`.

On Arch Linux the role's `httpd.conf` never included
`extra/httpd-autoindex.conf`, so listings showed every file. The role now
sets the `IndexIgnore` server-wide there as well: dotfiles, `README*` and
`HEADER*` disappear from Arch Linux listings.

#### Required action

On EL hosts with `autoindex` in `apache_modules_enabled` or
`apache_optional_modules` whose listings need these settings, add them to
`apache_extra_config`:

```yaml
apache_modules_enabled:
  - 'autoindex'
  - 'alias'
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

On EL and Arch Linux, a directory whose listing must show these files resets
the list in its `<Directory>` block, for example in `apache_extra_config` or
the `custom_config` of a vhost:

```apache
<Directory "/srv/http/downloads">
    IndexIgnoreReset ON
    IndexIgnore .??* *~
</Directory>
```

### `apache` — on/off keys of the vhost lists accept booleans only; `apache_ssl_honor_cipher_order` is validated

The role now validates the keys that switch a part of a vhost on or off,
before any change. Until now the templates read them by their truth value,
so any non-empty string switched the feature on, a quoted `'false'`
included; `default_vhost` went through the `bool` filter for the file name,
but the check for a single default vhost counted a quoted `'false'` as set.
These keys now accept `true` and `false` only, and anything else (a string,
`~`, a number) fails the run:

| List                     | Keys                                                                             |
| ------------------------ | -------------------------------------------------------------------------------- |
| `apache_vhosts`          | `default_vhost`, `redirect_to_https`                                             |
| `apache_vhosts_ssl`      | `default_vhost`, `ssl_honor_cipher_order` (`http2` was checked already)          |
| `apache_reverse_proxies` | `default_vhost`, `proxy_preserve_host`, `redirect_to_https`, `websocket_enabled` |

`apache_ssl_honor_cipher_order` keeps accepting strings, like
`apache_http2_enabled`:
`true`, `false`, `0`, `1` and the strings `true`, `false`, `yes`, `no`,
`on`, `off`, `1`, `0` in any case. A quoted `'false'` used to render
`SSLHonorCipherOrder on`; it now renders `off`. Any other value fails the
run.

#### Required action

Write these keys as unquoted booleans:

```yaml
# Before
apache_reverse_proxies:
  - server_name: 'app.example.com'
    proxy_pass: 'http://127.0.0.1:3000'
    proxy_preserve_host: 'false'   # rendered ProxyPreserveHost On

# After
apache_reverse_proxies:
  - server_name: 'app.example.com'
    proxy_pass: 'http://127.0.0.1:3000'
    proxy_preserve_host: false
```

Check an `apache_ssl_honor_cipher_order` given as a string: `'false'`, `'no'`
or `'off'` now switch the server cipher order off, as intended.

### `nginx` — the role loads the modules of `nginx_modules`

`nginx.conf` now loads every module of `nginx_modules` with a `load_module`
line of its own. A module that a `load_module` line in `nginx_extra_config`
already loads, as the README described before, is left to that line: nginx
refuses a module loaded twice. The same holds for the module of a single
snippet of the packages that `nginx_extra_config` includes, and for the
snippets a narrower wildcard such as `mod-http-*.conf` matches. An `include`
of every snippet (`*.conf`) loads every installed module, so with such an
include the role loads no module itself. The role warns about such a line on
every run.

#### Required action

Remove the `load_module` lines of the modules in `nginx_modules` from
`nginx_extra_config`, and an `include` of the module snippets
(`include /usr/share/nginx/modules/*.conf;` on EL,
`include /etc/nginx/modules-enabled/*.conf;` on Debian,
`include modules.d/*.conf;` on Arch Linux, a single snippet or a narrower
wildcard). Remove as
well any other source that loads a module of `nginx_modules` and that the
role does not detect, such as a snippet directory of your own that
`nginx_extra_config` includes, or a `load_module` after a quoted `#` on the
same line; otherwise `nginx -t` fails with "module already loaded":

```yaml
# Before
nginx_modules:
  - 'stream'
nginx_extra_config: 'load_module /usr/lib/nginx/modules/ngx_stream_module.so;'

# After
nginx_modules:
  - 'stream'
```

### `postfixadmin` — PostgreSQL readers lose `SELECT` on tables outside `tables`

On PostgreSQL the role now revokes the table-level `SELECT` of an entry of
`postfixadmin_db_readers` on every PostfixAdmin table and the SOGo view
that is not in its `tables` (MariaDB always did). Up to v1.2.0 such a grant
stayed, whether an earlier `tables` list or an administrator had given it.
The role revokes what the owner of the table granted, which includes grants
of `postgres` or another superuser; grants of other roles and privileges
`WITH GRANT OPTION` stay and are listed in a warning. Other tables of the
schema are left alone and not reported.

#### Required action

Before the upgrade, add every PostfixAdmin table a reader still needs to its
`tables`:

```yaml
# Before: SELECT on vacation was granted by hand
postfixadmin_db_readers:
  - name: 'dovecot'
    password: '{{ vault_postfixadmin_db_dovecot_password }}'
    tables: ['domain', 'mailbox']

# After
postfixadmin_db_readers:
  - name: 'dovecot'
    password: '{{ vault_postfixadmin_db_dovecot_password }}'
    tables: ['domain', 'mailbox', 'vacation']
```

### `wazuh_server` — the dashboard applies the API role mapping

The dashboard plugin configuration sets `run_as: true`
(`wazuh_server_dashboard_run_as`), so the manager API maps the logged-in
dashboard user to its roles instead of granting the full permissions of the
API user `wazuh-wui` to everyone. The indexer user `admin` keeps the
`administrator` role through the default rules of the API. Other dashboard
users get no API permissions until they have a role mapping
(Server management > Security > Roles mapping).

To keep the previous behavior:

```yaml
wazuh_server_dashboard_run_as: false
```

## v1.2.0 - 2026-12-04

### `nginx` — the role serves the ACME challenge on hosts with certbot

With `certbot_enabled: true` the role now serves
`/.well-known/acme-challenge/` from `certbot_webroot_path`
(`/var/www/letsencrypt` when it is not set) in the default site, the HTTP
redirect servers and the sites. A site or `nginx_global_locations` that defines
this location keeps its own. The path is exempt from basic authentication and
IP lists. A renewal may fail where something else answered the challenge:

- a certificate with a `webroot` of its own in `certbot_certificates`, or
  `certbot_mail_webroot`, for example the document root of the site
- a proxy site whose backend answers the challenge
- a wider location that serves the challenge, such as `/.well-known/` or
  `~ /\.well-known`
- a location in a file that `extra_config` includes: nginx refuses the
  duplicate of the same prefix

On every host the role also checks the certificate and key files configured in
the inventory, not those the deployed configuration names. A site that does not
serve HTTPS yet waits for them: a deployed HTTP site is kept on HTTP, of any
other site only the HTTP redirect is deployed. A site whose deployed
configuration has an HTTPS server fails the run before any site is changed. The
default site falls back to its self-signed certificate while the files of
`nginx_default_site_ssl_certificate` are missing.

#### Required action

On every host, make sure the certificate and key files of the sites in
`nginx_sites` exist. Where nginx does not start because an enabled site names a
certificate that was never issued, remove the link of the site in
`/etc/nginx/sites-enabled` and run the role again.

On hosts with `certbot_enabled`, unless every certificate uses
`certbot_webroot_path` or a DNS authenticator, find the locations and the
webroots in use before the upgrade:

```bash
grep -rnE 'acme-challenge|well-known' /etc/nginx
grep -rnE 'webroot|authenticator' /etc/letsencrypt/renewal
```

Point the certificates to one webroot (`nginx_acme_webroot` overrides the
default), define the location in the site, or keep the previous behavior:

```yaml
nginx_acme_challenge_enabled: false
```

Check the result with `certbot renew --dry-run`.

### `nginx` — HTTP/2 moves from the `listen` parameter to `http2 on;`

On nginx 1.25.1 and later the role no longer renders the deprecated `http2`
parameter of `listen`. Every HTTPS server block of a site with HTTP/2 on, and
the 443 block of the default site, gets its own `http2 on;` instead; plain
HTTP ports never get HTTP/2. HTTP/2 stays on by default
(`nginx_http2_enabled: true`) and a site can switch it off with
`http2: false`. Older nginx (EL 9's default 1.20) keeps the `listen`
parameter.

The `listen` parameter used to switch HTTP/2 on for every server block on
the same address and port. That no longer happens, which affects server
blocks the role does not manage on a port it shares with role sites:

- A block without any HTTP/2 setting of its own no longer gets HTTP/2 from
  the role's sites.
- A block that still uses `listen … http2` switches HTTP/2 on for the whole
  address and port, so role sites there with `http2: false` lose their
  setting, and `nginx -t` may warn about redefined protocol options.

#### Required action

None for hosts where the role writes every server block. Otherwise find the
server blocks the role does not manage that listen with `ssl`:

```bash
grep -rnE 'listen[^;]*\bssl\b' /etc/nginx/conf.d /etc/nginx/sites-enabled
```

In each block that should keep HTTP/2, drop `http2` from the `listen` lines
and add the directive:

```nginx
server {
    listen 443 ssl;
    listen [::]:443 ssl;
    http2 on;
    # ...
}
```

### `apache` — Debian unloads `mod_http2` when nothing enables HTTP/2

On Debian the role now disables `mod_http2` with `a2dismod` while neither
`apache_http2_enabled` nor an entry of `apache_vhosts_ssl` with `http2: true`
enables HTTP/2, also when it was enabled by hand with `a2enmod`. It also
replaces the package's `mods-available/http2.conf` with a neutral file: its
`Protocols h2 h2c http/1.1` added up with the role's own `Protocols` line,
which turned HTTP/2 over TLS on for vhosts meant to stay on HTTP/1.1 and
offered HTTP/2 over plain HTTP (`h2c`). `h2c` is no longer offered.

The replaced file is a dpkg conffile. When Debian changes it, an interactive
`apt upgrade` asks which version to keep; keep the local one. Ansible's
`apt` module keeps it without asking.

#### Required action

None for hosts that configure HTTP/2 through the role. To keep `mod_http2`
loaded without HTTP/2 from the role, for example for a configuration of your
own, list it in `apache_modules_enabled`; the role then neither disables nor
unloads it:

```yaml
apache_modules_enabled:
  - 'http2'
```

The server-wide `Protocols` line the role then writes follows
`apache_http2_enabled`, so set `Protocols` in your own vhosts.

### `certbot` — certificates keep the key options they were issued with

All hosts with the role are affected. Up to v1.1.4 the role wrote `key-type`
and `rsa-key-size` or `elliptic-curve` to `cli.ini`. certbot reads that file
at every renewal and gave those values precedence over the key options saved
for each certificate: every renewal created a key with the role-wide
options, also for an entry of `certbot_certificates` with its own `key_type`,
`rsa_key_size` or `elliptic_curve`. The role now passes
the key options on the certonly command line only; certbot saves them for the
certificate, and every renewal keeps them.

#### Required action

Nothing while the key options stay the same. After the upgrade:

- A change of `certbot_key_type`, `certbot_rsa_key_size` or
  `certbot_elliptic_curve` applies to certificates the role requests from
  then on, no longer to existing ones at their next renewal. Move an existing
  certificate to the new options by hand, as the README of the role shows
  under Certificate Defaults (`certbot renew --cert-name <name>
  --force-renewal` with the key options, `--config` for another
  `certbot_config_dir`, then the service reload; `--new-key` and, with DANE,
  the rollover of the postfix role for a certificate with `reuse_key`).
- An entry whose own key options an earlier renewal replaced with the
  role-wide ones keeps those; renew it by hand the same way to give it its
  own options again (`certbot certificates` shows the key type).
- certbot run by hand no longer takes the key options of the role from
  `cli.ini`: pass them on the command line when requesting a certificate.
- Remove key options from `certbot_custom_config`: the role now fails on
  them, as they would again replace the saved ones at every renewal.
- With a `certbot_config_dir` other than `/etc/letsencrypt`, remove a
  `/etc/letsencrypt/cli.ini` left from earlier role versions: certbot still
  reads it, and its key options would replace the saved ones.

### Collection — requires `community.general` 13.4.0 or later

The collection now depends on `community.general` 13.4.0 or later (before:
8.0.0). On Debian the `apache` role enables and disables modules with
`apache2_module` and `ignore_configcheck`, so that a run can repair a vhost
the configuration test rejected; versions before 13.4.0 fail on a broken
configuration even with that option.

#### Required action

Nothing when `ansible-galaxy` installs the dependencies. Where an older
`community.general` is installed, for example from the Ansible package of the
distribution, upgrade it:

```bash
ansible-galaxy collection install 'community.general>=13.4.0' --upgrade
```

### `activepieces` — a stop waits for running flows

A stop of `activepieces.service` now lets the flows that are still running
finish, up to the flow timeout (`AP_FLOW_TIMEOUT_SECONDS`, default 600 seconds)
plus 105 seconds; the unit allows 30 seconds more, 735 seconds with the
default. A restart, an update, a backup with `activepieces_backup_stop_service`
and a reboot can take that long while a flow runs; an idle instance stops at
once.

#### Required action

Where a shutdown of the host is limited from outside, for example by the
hypervisor, allow it the stop time, or lower `AP_FLOW_TIMEOUT_SECONDS` in
`activepieces_extra_env`. The first update of `activepieces_version` together
with the upgrade of the collection still stops with the previous unit; roll
out the collection once before you change the version to let running flows
finish already on that update.

### `n8n` — sign-ins last `n8n_jwt_session_duration_hours`

The role wrote `n8n_jwt_session_duration_hours` (default `2`) as
`N8N_JWT_SESSION_DURATION_HOURS`, which n8n does not read, so a sign-in stayed
valid for the n8n default of 168 hours. The role now writes
`N8N_USER_MANAGEMENT_JWT_DURATION_HOURS`: a sign-in after the upgrade ends at
the latest two hours after its last use, and users sign in again more often.

#### Required action

Nothing to keep the two hours. For a longer session, set the hours, for
example the n8n default of seven days:

```yaml
n8n_jwt_session_duration_hours: 168
```

### `n8n` — no basic authentication in front of n8n

n8n has no basic authentication since 1.0, so `n8n_basic_auth_enabled`,
`n8n_basic_auth_user` and `n8n_basic_auth_password` never protected the editor;
the defaults enabled them with the password from `vault_n8n_admin_password`.
The role no longer writes them to the environment file and warns while one of
them is set; they will be removed in the next major version.

#### Required action

Remove the variables from the inventory. Users sign in through the user
management of n8n; where an additional protection in front of n8n is required,
configure it at the reverse proxy, for example the basic authentication of the
`nginx` role.

## v1.1.5 - 2026-11-28

### `certbot` — a non-default `certbot_config_dir` now reaches certbot

Only hosts with a `certbot_config_dir` other than `/etc/letsencrypt` are
affected. Up to v1.1.4 the role wrote `cli.ini` and the renewal hooks to that
directory, but certbot never read it: it kept its account, certificates and
renewal configurations in `/etc/letsencrypt`, and the services use
`/etc/letsencrypt/live/<name>/`. The role now passes
`--config=<certbot_config_dir>/cli.ini` to every certbot command and to the
renew command of the renewal unit (drop-in on Debian and Arch Linux,
`CERTBOT_ARGS` in `/etc/sysconfig/certbot` on EL) and of the cron job.

With it certbot switches to `certbot_config_dir`. Without preparation:

- The role would find no certificate there and request every certificate of
  `certbot_certificates` and the mail certificate again, with a new ACME
  account, into `<certbot_config_dir>/live/<name>/`.
- The certificates in `/etc/letsencrypt` would no longer be renewed and
  expire; services that still read `/etc/letsencrypt/live/<name>/` serve them
  until then.

To prevent this, the role fails before any change while
`/etc/letsencrypt/renewal` holds renewal configurations and
`certbot_config_dir` is another directory. The check runs with every tag.

#### Required action

Before the upgrade, choose one:

- Move the existing state into `certbot_config_dir`: move `accounts/`,
  `archive/`, `live/` and `renewal/` from `/etc/letsencrypt` there, and replace
  `/etc/letsencrypt/` with `<certbot_config_dir>/` in the paths of every
  `renewal/<name>.conf` (`archive_dir`, `cert`, `privkey`, `chain`,
  `fullchain`, and any other option that names the directory). The links in
  `live/` are relative and keep working. Check the result with
  `certbot --config=<certbot_config_dir>/cli.ini certificates`, then point the
  services at `<certbot_config_dir>/live/<name>/`.
- Or let the role request the certificates again in `certbot_config_dir`,
  point the services at the new `live/` paths, and remove the certificates in
  `/etc/letsencrypt` with `certbot delete --cert-name <name>` once nothing reads
  them.
- Or set `certbot_config_dir: '/etc/letsencrypt'`, the directory certbot used
  so far.
- Or, when another tool manages the certificates in `/etc/letsencrypt`, set
  `certbot_default_dir_leftovers_ok: true`.

Remove a `/etc/letsencrypt/cli.ini` after the move: certbot still reads it,
and its settings apply wherever the `cli.ini` of the role does not set them.
`certbot_config_dir` must now be an absolute path of letters, digits and
`. _ / @ + -`, and on EL the role fails while a `CERTBOT_ARGS` line it did not
write holds a value; move such options to `certbot_custom_config`.

## v1.1.4 - 2026-11-19

### `certbot` — services reload once per renewal run, without a restart

The services of `certbot_postfix_enabled`, `certbot_dovecot_enabled`,
`certbot_nginx_enabled`, `certbot_apache_enabled` and `certbot_reload_services`
are no longer reloaded from the deploy hook
`/etc/letsencrypt/renewal-hooks/deploy/reload-services.sh`, which ran once per
renewed certificate and ended in `systemctl reload || systemctl restart || true`.
The role removes that file and writes `/usr/local/sbin/certbot-reload-services`,
which the renewal unit passes to `certbot renew` as `--post-hook`: it runs once
per renewal run, checks the configuration of each service the role knows, and
only reloads. A failed check or reload leaves the service running on its old
configuration, makes the script exit non-zero and leaves a retry marker;
nothing restarts.

The post hook sits on the renew command: the `POST_HOOK` line of
`/etc/sysconfig/certbot` on EL, a drop-in `post-hook.conf` for
`certbot.service` (Debian) or `certbot-renew.service` (Arch Linux), or the cron
job with `certbot_use_systemd_timer: false`.

A failed reload is retried: the new `certbot-reload-retry.timer` (or an hourly
cron job of root with `certbot_use_systemd_timer: false`) runs the script with
`--retry` while `/var/lib/certbot-reload-services/pending` exists, and a run
without failures removes the marker.
Switching from cron to the systemd timer now removes the `certbot renewal`
cron job and the retry cron job wherever cron is installed.

Behaviour that changes with it:

- The `Reload cert services` handler of the role now fails the play when a
  configuration check or a reload fails; the old script ended in `|| true`.
- The reload no longer starts a stopped service (the old `reload || restart`
  did). A stopped service is skipped with a warning; a configured unit that
  does not exist is an error.
- On EL the role owns `POST_HOOK` in `/etc/sysconfig/certbot` while services
  are reloaded and fails before any change when the line holds another value.

#### Required action

- `/etc/sysconfig/certbot` (EL): if `POST_HOOK` holds a command of your own,
  move it to `certbot_post_hook` and set `POST_HOOK=""`, or the role fails.
- Setups that rely on the reload starting a service, for example a `pre_hook`
  that stops the web server for the standalone authenticator, start it from
  `certbot_post_hook` instead.
- Move a `post_hook` of an entry in `certbot_certificates` to
  `certbot_post_hook`; the role fails while both are set, because the post
  hook of the renewal run replaces the hook saved for the certificate.
  Certificates issued outside the role with `--post-hook` lose that hook on
  their next renewal the same way; the role warns about them.
- Watch `journalctl -t certbot-reload-services -p warning` for skipped and
  failed reloads; certbot only logs a failing post hook as a warning and the
  renewal unit succeeds. Retry by hand with
  `systemctl start certbot-reload-retry.service`, or in cron mode
  (`certbot_use_systemd_timer: false`) with
  `/usr/local/sbin/certbot-reload-services --retry`. The hourly retry can be
  switched off with `certbot_reload_retry_timer_enabled: false`.
- Renew by hand with `systemctl start certbot-renew.service` (Debian:
  `certbot.service`) instead of `certbot renew`, which reloads nothing.
- Reload the services yourself after issuing a certificate with
  `certbot certonly` outside the role.
- A service that was only restarted by the old fallback (no reload support in
  its unit) now fails the script; add reload support or reload it from a hook
  of your own.
