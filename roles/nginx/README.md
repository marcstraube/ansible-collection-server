# marcstraube.server.nginx

Install and configure Nginx web server and reverse proxy.

## Description

Installs and configures Nginx from the distribution packages as a web server,
reverse proxy, or load balancer. Features include SSL/TLS with modern ciphers,
HTTP/2, gzip compression, rate limiting, WebSocket proxying, stream (TCP/UDP)
proxying, and security headers.

## Requirements

- ansible-core >= 2.19
- `community.general` collection

## Supported Platforms

| Platform                  | Notes |
| ------------------------- | ----- |
| Arch Linux                |       |
| Debian Trixie             |       |
| EL 9 (Rocky, Alma, RHEL)  |       |
| EL 10 (Rocky, Alma, RHEL) |       |

Other distributions in the same os_family (EndeavourOS, Manjaro, Ubuntu, Mint,
Fedora) should work but are not actively tested. Use distro-specific vars
overrides if needed.

## Role Variables

See [defaults/main.yml](defaults/main.yml) for all available variables.

### Role Control

| Variable                | Default | Description                        |
| ----------------------- | ------- | ---------------------------------- |
| `nginx_enabled`         | `false` | Enable the nginx role              |
| `nginx_service_enabled` | `true`  | Enable and start the Nginx service |

### Installation

| Variable         | Default | Description                           |
| ---------------- | ------- | ------------------------------------- |
| `nginx_mainline` | `false` | Use mainline instead of stable (Arch) |
| `nginx_modules`  | `[]`    | Dynamic modules to install and load   |

`nginx_modules` takes the module names `http_geoip`, `http_image_filter`,
`stream` and `mail` on all platforms, and `http_perl` and
`http_xslt_filter` on Debian and EL. On Arch Linux with `nginx_mainline` the
role installs the mainline builds (`nginx-mainline-mod-*`); the stable
module packages depend on `nginx` and conflict with `nginx-mainline`.

The role loads each module with a `load_module` line at the top of
`nginx.conf` (`/usr/lib/nginx/modules/ngx_<name>_module.so`, on EL
`/usr/lib64/nginx/modules`); the `nginx.conf` of the role does not include
the module snippets of the distribution packages. nginx refuses a module
loaded twice, so a module that a `load_module` line in `nginx_extra_config`
loads is left to that line, as is the module of a single snippet that
`nginx_extra_config` includes (`/usr/share/nginx/modules/mod-stream.conf` on
EL, `/etc/nginx/modules-enabled/50-mod-stream.conf` on Debian,
`modules.d/10-stream.conf` on Arch Linux), or of the snippets a narrower
wildcard matches (`/usr/share/nginx/modules/mod-http-*.conf`). An `include`
of every snippet (`/usr/share/nginx/modules/*.conf`,
`/etc/nginx/modules-enabled/*.conf`, `modules.d/*.conf`) loads every
installed module, so the role then loads none itself. In each case the role
warns on every run until the line is removed. Any other source that loads a
module of `nginx_modules`, such as a snippet directory of your own that
`nginx_extra_config` includes, or a `load_module` after a quoted `#` on the
same line, is not detected: remove it, or `nginx -t` fails with "module
already loaded" (see
[MIGRATION.md](https://github.com/marcstraube/ansible-collection-server/blob/main/MIGRATION.md)).

### Package Updates

| Variable                 | Default     | Description                                                     |
| ------------------------ | ----------- | --------------------------------------------------------------- |
| `nginx_packages_state`   | `'present'` | `present` installs missing packages only, `latest` updates them |
| `nginx_packages_minimum` | `''`        | Lowest acceptable nginx version, string or mapping per platform |

A regular run never updates nginx. A targeted update, for example for a
security release, is requested on the command line:

```bash
ansible-playbook site.yml --tags nginx \
  -e nginx_packages_state=latest \
  -e nginx_packages_minimum=1.28.1
```

With `latest` the role refreshes the package metadata and updates every
installed nginx package in one transaction, including the parts pulled in as
dependencies and the dynamic modules (on Debian `nginx*` and
`libnginx-mod-*`, on EL `nginx*`). The role reports the version change.

`nginx_packages_minimum` is checked twice. Before the update the role asks
the package manager which version the update would install and fails without
a change when it is older than the minimum, which shows that the repository
does not carry the fix yet. After the update it checks the installed version
again; this check is skipped under `--check`.

The minimum is an upstream version (`1.28.1`, any distribution release of it)
or the full distribution version (`1.26.3-3+deb13u10`,
`2:1.20.1-28.el9_8.6`). Debian and EL ship many fixes as backports that only
raise the release, so only the full version proves such a fix. Versions are
compared with the rules of the distribution (`dpkg --compare-versions`, rpm,
`vercmp`); a minimum without an epoch takes the epoch of the package. For
mixed hosts in one run, pass a mapping per platform; the keys are
`<os_family>-<major>` or `<os_family>`, and a host without a matching key
fails before any change:

```yaml
# nginx-minimum.yml, passed with -e @nginx-minimum.yml
nginx_packages_minimum:
  Debian: '1.26.3-3+deb13u10'
  RedHat-9: '2:1.20.1-28.el9_8.6'
  RedHat-10: '2:1.26.3-6.el10_2.7'
  Archlinux: '1.28.1'
```

The packages usually restart nginx themselves. When they did not, for example
because of a `policy-rc.d`, the running master still executes the replaced
binary; the role then tests the configuration with `nginx -t` and restarts
nginx. When the test fails, the run fails without a restart and the running
master keeps serving; the next run with `latest` restarts it.

On Arch Linux `nginx_packages_state` is ignored: updating single packages is
a partial upgrade there, nginx updates with the full system upgrade. Run the
role with `latest` together with the system upgrade (`--tags
system-update,nginx`) to restart nginx after it.

### User

| Variable            | Default | Description                                    |
| ------------------- | ------- | ---------------------------------------------- |
| `nginx_user_groups` | `[]`    | Supplementary groups of the user nginx runs as |

Use it when static files belong to a shared group, for example the group the
PHP-FPM workers run as. The groups are added to the existing ones and must
exist; the run fails on a missing group. Removing an entry does not remove the
membership; remove it by hand (`gpasswd -d <user> <group>`). The role reloads
nginx when the membership changes: the master starts new workers, which take
the groups of the user at their start. On Debian (`www-data`) and Arch Linux
(`http`) the user is shared with other web services, which get the groups as
well and need a restart of their own.

Every group is granted to all code that runs as the web server user, on
Debian and Arch Linux including PHP-FPM pools and other services that share
the user. Avoid privileged groups such as `root`, `wheel`, `sudo`, `adm`,
`shadow`, `ssl-cert`, `systemd-journal`, `docker`, `libvirt` or `disk`.

### HTTP Core

| Variable                     | Default  | Description                         |
| ---------------------------- | -------- | ----------------------------------- |
| `nginx_worker_processes`     | `'auto'` | Worker processes (auto = CPU cores) |
| `nginx_worker_connections`   | `1024`   | Max connections per worker          |
| `nginx_keepalive_timeout`    | `65`     | Keep-alive timeout (seconds)        |
| `nginx_types_hash_max_size`  | `4096`   | Maximum size of types hash table    |
| `nginx_server_tokens`        | `false`  | Hide Nginx version in headers       |
| `nginx_client_max_body_size` | `'64m'`  | Client body size limit              |

`nginx_access_log` (default `/var/log/nginx/access.log`) takes an absolute
path, a `syslog:` destination, or `false` (also `null`, `''`, `'false'`,
`'no'`, `'off'`, `'0'`) for `access_log off`. Anything else, such as `true` or
`'on'`, fails the run before any change, since nginx would write the log to
a file of that name. `nginx_error_log` (default `/var/log/nginx/error.log`)
is written as it is; nginx has no `off` for it.

`nginx_server_tokens: false` hides the nginx version in the `Server` header
and on error pages, `true` shows it, and `'build'` adds the build name as
well (`server_tokens build`).

The on/off switches of the main configuration (`nginx_sendfile`,
`nginx_tcp_nopush`, `nginx_tcp_nodelay`, `nginx_server_tokens`,
`nginx_gzip_vary`, `nginx_ssl_prefer_server_ciphers`,
`nginx_ssl_session_tickets`, `nginx_ssl_stapling_verify`) and of the HSTS
header (`nginx_hsts_include_subdomains`, `nginx_hsts_preload`) take `true`
and `false`, `1` and `0`, or a string the `bool` filter maps unambiguously
(`'true'`, `'false'`, `'yes'`, `'no'`, `'on'`, `'off'`, `'1'`, `'0'`), since
`-e` passes a string; `'off'` switches the directive off. Anything else fails
the run before any change.

### SSL/TLS

| Variable                          | Default                  | Description                |
| --------------------------------- | ------------------------ | -------------------------- |
| `nginx_ssl_protocols`             | `['TLSv1.2', 'TLSv1.3']` | Allowed protocols          |
| `nginx_ssl_prefer_server_ciphers` | `false`                  | Prefer server cipher order |
| `nginx_ssl_stapling`              | `true`                   | Enable OCSP stapling       |
| `nginx_ssl_dhparam`               | `''`                     | DH parameters file path    |

The reload handler of this role subscribes to the `Reload cert services` handler
topic of [`marcstraube.server.certbot`](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/certbot/README.md)
and [`marcstraube.common.pki`](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/pki/README.md),
so a certificate issued or renewed inside the same play takes effect in that run.
Renewal through the certbot timer runs outside of Ansible — set
`certbot_nginx_enabled` for that path.

### HTTP/2

| Variable              | Default | Description                        |
| --------------------- | ------- | ---------------------------------- |
| `nginx_http2_enabled` | `true`  | Default for HTTP/2 over TLS (`h2`) |

`nginx_http2_enabled` sets the default for HTTP/2 over TLS (`h2`) of every
HTTPS site and of the default site; plain HTTP ports never get HTTP/2. A site
overrides it with `http2: true` or `http2: false`:

```yaml
nginx_http2_enabled: true
nginx_sites:
  - name: 'www.example.com'
    server_names:
      - 'www.example.com'
    root: '/var/www/example.com'
    ssl:
      enabled: true
      certificate: '/etc/letsencrypt/live/www.example.com/fullchain.pem'
      certificate_key: '/etc/letsencrypt/live/www.example.com/privkey.pem'
  - name: 'intranet.example.com'
    server_names:
      - 'intranet.example.com'
    type: 'proxy'
    proxy_pass: 'http://127.0.0.1:8080'
    http2: false
    ssl:
      enabled: true
      certificate: '/etc/letsencrypt/live/intranet.example.com/fullchain.pem'
      certificate_key: '/etc/letsencrypt/live/intranet.example.com/privkey.pem'
```

A site without the key inherits the default; changing
`nginx_http2_enabled` changes every such site. The key accepts `true` and
`false` only. `nginx_http2_enabled` also accepts the strings `true`,
`false`, `yes`, `no`, `on`, `off`, `1` and `0` in any case, which is what
`-e` passes. Anything else fails the run before any change. How the setting
is rendered depends on the installed nginx, which the role reads with
`nginx -v` after the package install:

- **nginx 1.25.1 and later:** the `http2` directive. Every HTTPS server block
  of a site with HTTP/2 on (main block and www redirect) gets `http2 on;`,
  the default site's 443 block when `nginx_http2_enabled` is on; nothing goes
  into the `http` block. A directive there would also accept HTTP/2 with
  prior knowledge (`h2c`) on plain HTTP ports, where nginx decides before it
  knows the requested site. The deprecated `http2` parameter of `listen` is
  no longer rendered, so server blocks on the same port that the role does
  not write no longer get HTTP/2 from the role's sites; they need their own
  `http2 on;`. The reverse holds as well: a server block of your own that
  still uses `listen … http2` switches HTTP/2 on for the whole address and
  port, so role sites there with `http2: false` lose their setting, and
  `nginx -t` may warn about redefined protocol options. Drop the parameter
  from such blocks and give them `http2 on;` instead. nginx selects the
  server block by SNI before it negotiates the protocol, so sites on the
  same port can differ; a client without SNI gets the setting of the default
  server of that address and port: the default site on 443 while
  `nginx_default_site_enabled` is on, otherwise the server block marked
  `default_server` there, or the first one nginx loaded for it.
- **Before nginx 1.25.1:** the `http2` parameter of `listen`, rendered for
  every HTTPS listener of a site with HTTP/2 on. nginx merges the parameters
  of all `listen` directives on one port, so a single site with `http2`
  switches HTTP/2 on for every other site on that port, the default site
  (port 443, follows `nginx_http2_enabled`) included. The role therefore
  fails when enabled HTTPS sites on one port disagree, and names the port and
  the sites. The check needs the installed binary, so it runs after the
  package install and before any configuration change. Give the sites the
  same value, or move one to a `listen_ssl` port of its own.

The nginx version per platform at the time of writing:

| Platform      | nginx                                       | HTTP/2 syntax                   |
| ------------- | ------------------------------------------- | ------------------------------- |
| Arch Linux    | 1.30 (`nginx`), 1.31 (`nginx-mainline`)     | directive                       |
| Debian Trixie | 1.26                                        | directive                       |
| EL 9          | 1.20 (AppStream default)                    | `listen` parameter              |
| EL 9          | 1.22, 1.24, 1.26 (AppStream module streams) | parameter, parameter, directive |
| EL 10         | 1.26                                        | directive                       |

The role installs `nginx` as the package manager resolves it. On EL 9 a
module stream enabled beforehand (`dnf module enable nginx:1.26`) is
installed instead of the default 1.20, which brings the directive.

Reasons to switch HTTP/2 off for a single site while the others keep it:

- Connection-based authentication (NTLM, Negotiate) binds the login to the
  client connection, which HTTP/2 shares between requests.
- Backends or clients that do not cope with HTTP/2.
- A vulnerability in the HTTP/2 implementation: set `nginx_http2_enabled:
  false` with no site enabling HTTP/2 until an update is available. For an
  immediate run, `--tags nginx -e nginx_http2_enabled=false` does the same.

`http2: false` on a site that shares its port with a site with HTTP/2 on is
no hard guarantee: a client can send the SNI of the other site, or none at
all when the default server of that port has HTTP/2 on, and still speak
HTTP/2 to nginx. Browsers also reuse an HTTP/2 connection for other names
covered by the same certificate, so the site can be reached over HTTP/2 that
way; nginx refuses such a request (421) only when the sites use
`ssl_verify_client`. Only HTTP/2 off globally, with no site enabling it,
removes the HTTP/2 attack surface.

Client certificates checked per location, a reason to switch HTTP/2 off on
Apache, do not apply: nginx never renegotiates TLS and checks client
certificates per server block (`ssl_verify_client`) only.

### Security Headers

| Variable                         | Default    | Description                    |
| -------------------------------- | ---------- | ------------------------------ |
| `nginx_security_headers_enabled` | `true`     | Enable global security headers |
| `nginx_hsts_enabled`             | `true`     | Enable HSTS                    |
| `nginx_hsts_max_age`             | `31536000` | HSTS max-age (seconds)         |
| `nginx_hsts_include_subdomains`  | `true`     | Add `includeSubDomains`        |
| `nginx_hsts_preload`             | `false`    | Add `preload`                  |

### Sensitive Paths

| Variable              | Default      | Description                |
| --------------------- | ------------ | -------------------------- |
| `nginx_deny_patterns` | see below    | Paths denied on every site |

```yaml
nginx_deny_patterns:
  - '\.git'
  - '\.svn'
  - '\.hg'
  - '\.env'
  - '\.env\.[^/]+'
  - '\.ht[^/]*'
  - '\.DS_Store'
  - 'Thumbs\.db'
  - '[^/]+~'
  - '[^/]+\.(bak|orig|swp|swo)'
  - '[^/]+\.sql(\.(gz|bz2|xz|zst))?'
```

Each pattern must match a whole path component: the list is anchored as
`/(...)(/|$)`, so `\.git` blocks `.git` and everything below it, but not
`.github`.

The patterns are rendered as one regex `location` per site, above the site-type
branch, so `static`, `php`, `proxy` and `custom` sites are covered alike. A site
overrides the list with its own `deny_patterns` key; an empty list drops the
block for that site.

Keep the patterns explicit. A generic `/\.` would also match
`/.well-known/acme-challenge/`, and an nginx regex location takes precedence over
a plain prefix location, so certificate renewal would break.

### SELinux

| Variable                         | Default | Description                      |
| -------------------------------- | ------- | -------------------------------- |
| `nginx_selinux_connect_db`       | `null`  | Let PHP-FPM reach a database     |
| `nginx_selinux_network_connect`  | `null`  | Let nginx call out to a service  |
| `nginx_selinux_sendmail`         | `null`  | Let nginx submit mail via an MTA |

On SELinux systems, nginx and the PHP-FPM workers behind it run in the
`httpd_t` domain and cannot open outbound network connections or submit mail
unless the matching boolean is set. In every case the failure surfaces as a
bare permission error, or a 502 from nginx, with nothing in the nginx or PHP
logs pointing at SELinux.

Set `nginx_selinux_connect_db` when an application served by this role
connects to a database on another host, `nginx_selinux_network_connect` when
it calls out to a remote service such as an API endpoint, and
`nginx_selinux_sendmail` when it sends mail through PHP's `mail()` or a
sendmail binary. Proxies are handled automatically: `httpd_can_network_connect`
is also enabled whenever a site of type `proxy`, an enabled site with
`authentik.enabled` or, with `nginx_stream_enabled`, a stream server exists;
setting `nginx_selinux_network_connect` to `false` alongside any of them fails
the run. An entry in `nginx_upstreams` alone does not count, because only a
site or location that proxies to it opens the connection: a `locations` or
`extra_config` entry that proxies from a site of another type needs
`nginx_selinux_network_connect: true`.

Each variable takes three values: `true` switches the boolean on, `false`
switches it off, and `null` (the default) leaves it as it is on the host. The
booleans apply to the whole `httpd_t` domain, which Apache and PHP-FPM share,
so the role switches one off only when the variable is explicitly `false`.
Returning a variable to `null` therefore does not revert a boolean the role set
earlier; set it to `false` for that.

A PHP application that talks to a remote database, calls an external API and
sends mail through the local MTA:

```yaml
nginx_selinux_connect_db: true
nginx_selinux_network_connect: true
nginx_selinux_sendmail: true
nginx_sites:
  - name: 'php-app'
    server_names:
      - 'php.example.com'
    root: '/var/www/php-app'
    index: 'index.php index.html'
    type: 'php'
    php:
      socket: 'unix:/run/php-fpm/www.sock'
```

### Sites

| Variable      | Default | Description              |
| ------------- | ------- | ------------------------ |
| `nginx_sites` | `[]`    | Site (virtual host) list |

Site types: `static`, `proxy`, `php`, `custom` (default `static`); any other
`type` fails the run before any change. See defaults/main.yml for
full site definition schema with SSL, basic auth, rate limiting, and locations.

The switches of a site (`enabled`, `http_redirect`, `websocket`,
`ssl.enabled`, `rate_limit.nodelay`, `basic_auth.enabled`,
`authentik.enabled`), of the servers of `nginx_upstreams` (`backup`,
`down`) and, with `nginx_stream_enabled`, of the servers of
`nginx_stream_upstreams` (`backup`) and of `nginx_stream_servers` (`udp`)
take `true` or `false` only, without quotes: a quoted `'false'` would read
as on. `www_redirect` takes `'www'`, `'non-www'`, `true` (same as
`'www'`) or `false`. Anything else fails the run before any change.

A site without SSL listens on `listen` (default `80`), a site with SSL on
`listen_ssl` (default `443`) and, with `http_redirect`, also on `listen` for
the redirect. The HTTP redirect (`http_redirect`) and the www redirect
(`www_redirect`) keep the port of the site: with `listen_ssl: 8444` the
HTTP redirect points to `https://<host>:8444/`, with `443` the URL carries
no port.

On SELinux systems nginx may only bind TCP ports labeled `http_port_t` (80,
81, 443, 488, 8008, 8009, 8443 and 9000) and no UDP port. Every other
`listen` and `listen_ssl` port of an enabled site and, with
`nginx_stream_enabled`, every `listen` port of a stream server (TCP, or UDP
with `udp: true`) gets that label from the role;
without it nginx cannot bind the port. A port of another type, such as 3306
(`mysqld_port_t`), is relabeled `http_port_t`. Labels the role added stay in
place when a port is removed from the configuration. Outbound connections
are covered under [SELinux](#selinux).

Until the certificate and key file of a site that does not serve HTTPS yet
exist, the role leaves out every HTTPS server of the site, since nginx would
not load the configuration. What is deployed instead depends on the deployed
configuration of the site:

- A site that serves plain HTTP is kept on HTTP, without the redirect to HTTPS.
- Of any other site only the HTTP redirect is deployed; without `http_redirect`
  the site is not enabled. Requests for it may get the answer of another site
  or the default site.

The role reports these sites and the missing files, and the next run that finds
the files deploys the sites completely. When the deployed configuration of an
enabled site already has an HTTPS server, a missing file fails the run before
any site is changed; check mode only reports it. While the files of
`nginx_default_site_ssl_certificate` are missing, the default site uses its
self-signed certificate.

Give the certificate and key as absolute paths. A value with a variable
(`$ssl_server_name`) or a scheme (`data:`, `engine:`, `store:`) is not checked,
nor is `ssl.trusted_certificate`: it is only part of the HTTPS server, and a
missing file next to an existing certificate fails the configuration.

The default site listens on 80 and on `443 ssl` (before nginx 1.25.1
`443 ssl http2` while `nginx_http2_enabled` is on), the same options as the
SSL sites, so the sites can share port 443 with it. Its HTTP/2 follows
`nginx_http2_enabled` (see [HTTP/2](#http2)).

### Proxy Request Headers

| Variable / site key           | Default      | Description                                         |
| ----------------------------- | ------------ | --------------------------------------------------- |
| `nginx_proxy_headers`         | see defaults | Headers every proxy site sends to its backend       |
| `proxy_headers` (site)        | –            | Headers of one proxy site, merged over the above    |
| `proxy_headers` (`locations`) | `false`      | Send the headers of the site from this location too |

Every site of type `proxy` sends `nginx_proxy_headers` (`Host`, `X-Real-IP`,
`X-Forwarded-For`, `X-Forwarded-Proto`, `X-Forwarded-Host`,
`X-Forwarded-Port`) to its backend. A `proxy_set_header` in `extra_config`
does not change them: nginx inherits `proxy_set_header` from the server
level only into a location that sets none of its own, and the proxy location
sets them all. The site key `proxy_headers` takes a mapping of header name
to value and is merged over `nginx_proxy_headers` for that site: a header of
both replaces the global value (names compare without case), a new header is
added, and an empty value (`''`) drops the header, so it is not passed to
the backend. Sites of other types do not use the key, but it is validated
on every site.

The role writes the values of `proxy_headers` in double quotes and escapes
`\` and `"` in them, so a value may hold spaces, `;`, `{`, `}`, `#` and
quotes as plain text; nginx variables such as `$remote_addr` are still
expanded. The values of `nginx_proxy_headers` are written as they are, in
nginx syntax, so a global value with spaces or `;` still needs nginx quotes
there (`'"Bearer abc"'`). In both, a `$` starts a variable.

The merge covers `nginx_proxy_headers` only: the headers the role sets
itself for `websocket` (`Upgrade`, `Connection`) and authentik
(`X-authentik-*`) are not changed by it. A `proxy_headers` entry with one of
these names on a site with `websocket` or authentik on fails the run, as it
would send the header twice; an empty value is accepted there, since nginx
sends no header with an empty value (it drops the header of
`nginx_proxy_headers`, if there is one). A header of `nginx_proxy_headers`
with such a name is not checked and is sent besides the one of the role on
these sites; drop it there with an empty value in `proxy_headers`.

The headers apply to the proxy location `location /`. An entry of the site
key `locations` with its own `proxy_pass` gets them too with
`proxy_headers: true`: the role writes the same `proxy_set_header` lines at
the top of the location, before its `config`. A `proxy_set_header` in that
`config` adds a header, or sends one of the site twice. Since nginx inherits
`proxy_set_header` from the server level only into a location that sets
none of its own, such a location no longer gets the `proxy_set_header`
lines of the server level (from `extra_config`). The switch covers these
request headers only: `rate_limit` and the `websocket` headers (`Upgrade`,
`Connection`) stay on `location /`. The forward auth of a site with
authentik covers every entry of `locations` on its own, with or without the
switch (see [Authentik Forward Auth](#authentik-forward-auth)). The key is
`true` or `false`; `true` is accepted on sites of type `proxy` only.
Anything else fails the run before any change.

Without the switch (the default), a location in `locations` (or in
`extra_config`) with its own `proxy_pass` does not get the headers: it
sends what its `config` sets with `proxy_set_header`, or, if it sets none,
the `proxy_set_header` lines of the server level (from `extra_config`), or
else the nginx defaults (`Host $proxy_host`, `Connection close`).
On a site with authentik, the role writes `proxy_set_header` lines for the
`X-authentik-*` headers into every entry of `locations`, so these locations
do not get the lines of the server level or of the `http` level (a
`conf.d` file or an include) either; on a site of another type than `proxy`
such a location sets the headers it needs in its `config`.

```yaml
nginx_sites:
  - name: 'app.example.com'
    server_names:
      - 'app.example.com'
    type: 'proxy'
    proxy_pass: 'http://127.0.0.1:3000'
    locations:
      - path: '/api/'
        proxy_headers: true
        config: |
          proxy_pass http://127.0.0.1:4000;
```

`X-Forwarded-For` defaults to `$proxy_add_x_forwarded_for`, which keeps an
`X-Forwarded-For` the client sent and appends the client address. A backend
that takes the left-most entry as the client address (Express with
`trust proxy` enabled, for instance) then sees an address the client chose,
in its logs, rate limits and fail2ban. Give such a backend the client
address alone:

```yaml
nginx_sites:
  - name: 'app.example.com'
    server_names:
      - 'app.example.com'
    type: 'proxy'
    proxy_pass: 'http://127.0.0.1:3000'
    proxy_headers:
      X-Forwarded-For: '$remote_addr'
      X-Forwarded-Port: ''
      # RFC 7239 for IPv4 clients (IPv6 needs for="[addr]"); the value
      # is quoted, so ';' and variables work
      Forwarded: 'for=$remote_addr;proto=$scheme'
```

Header names may contain letters, digits, `-`, `_` and `.`; a value is a
string or number on one line, in `nginx_proxy_headers` as well as in
`proxy_headers`. Anything else (`null` and `true` included), a name given
twice in different case, or a `proxy_headers` or `nginx_proxy_headers` that is
not a mapping fails the run before any change. So does an empty `Host` in
either (in `nginx_proxy_headers` also `'""'` and `"''"`): nginx does not
pass a header with an empty value, so the request would reach the backend
without a `Host` header. To send the host of
`proxy_pass` instead of the one the client asked for, set `Host:
'$proxy_host'`.

### Authentik Forward Auth

| Variable / site key            | Default                     | Description                                  |
| ------------------------------ | --------------------------- | -------------------------------------------- |
| `nginx_authentik_default_url`  | `''`                        | URL of the authentik outpost                 |
| `nginx_authentik_outpost_path` | `'/outpost.goauthentik.io'` | Path of the outpost endpoints                |
| `authentik` (site)             | –                           | `enabled`, `url`, `outpost_path` of the site |
| `authentik` (`locations`)      | `true`                      | `false` leaves the location without login    |

A site with `authentik.enabled` asks the authentik outpost before every
request (nginx `auth_request`), following the
[nginx setup of authentik](https://docs.goauthentik.io/add-secure-apps/providers/proxy/server_nginx/).
A request without a valid session is sent to the sign-in of authentik, and
after login the backend receives the user in the `X-authentik-*` headers
(`username`, `groups`, `entitlements`, `email`, `name`, `uid`, `jwt` and
the `meta-*` headers of the outpost). The outpost location
(`outpost_path`, default `nginx_authentik_outpost_path`) proxies to `url`
(default `nginx_authentik_default_url`) and stays reachable without login,
as do the ACME challenge location and `nginx_global_locations`. The outpost
location is a `^~` prefix, so no regex location takes its requests.

The forward auth applies to every location the role builds for the site
type (`location /` of `static`, `php` and `proxy` sites, the PHP location of
`php` sites and the static asset location of `static` sites) and to every
entry of `locations`. A `custom` site builds no location of its own: there
the forward auth is set on the server level, so it also covers a request
no location matches and the locations of `extra_config` (see below). The
role passes the `X-authentik-*` headers with
`proxy_set_header` in `location /` of a proxy site and in every entry of
`locations`, and as `HTTP_X_AUTHENTIK_*` with `fastcgi_param` in the PHP
location. Both replace a header of the same name the client sent, so the
backend sees the values of authentik only. A location that needs no login,
such as a health check or an API with a token of its own, sets
`authentik: false`; the role then drops the `X-authentik-*` headers the
client sent with `proxy_set_header` instead, so a backend behind
`proxy_pass` cannot be given a forged user:

```yaml
nginx_sites:
  - name: 'app.example.com'
    server_names:
      - 'app.example.com'
    type: 'proxy'
    proxy_pass: 'http://127.0.0.1:3000'
    authentik:
      enabled: true
      url: 'http://127.0.0.1:9000'
    locations:
      # Requires login, like location /
      - path: '/admin/'
        proxy_headers: true
        config: |
          proxy_pass http://127.0.0.1:3001;
      # Reachable without login
      - path: '= /health'
        authentik: false
        config: |
          proxy_pass http://127.0.0.1:3000;
```

The key `authentik` of a location is `true` or `false` and is accepted on
sites with `authentik.enabled` only; anything else fails the run before any
change.

A request goes to the location nginx selects: a regex location wins over a
prefix location without `^~`. On a `static` or `php` site a request below
an opted-out prefix location for an asset (`.css`, `.png`, ...) or a `.php`
file therefore still needs the login. The other way round, an opted-out
regex location (`~* \.json$`) opens the matching requests below every
protected prefix location as well. Open a static path with `^~` or `=`, as
`^~ /open/` below; on a `php` site a `^~` location is not passed to the PHP
location, so it needs a nested `location ~ \.php$` with its own
`fastcgi_pass`, or else nginx sends the PHP files as they are:

```yaml
nginx_sites:
  - name: 'www.example.com'
    server_names:
      - 'www.example.com'
    root: '/var/www/example'
    authentik:
      enabled: true
      url: 'http://127.0.0.1:9000'
    locations:
      - path: '^~ /open/'
        authentik: false
        config: |
          try_files $uri =404;
```

nginx checks the login after the rewrite phase, so a `return` in the
`config` of a location answers before the login is checked. The role writes
`error_page 401` into each protected location, which ends the inheritance
of the `error_page` lines of the server level (from `extra_config`) there;
such a location sets its own error pages in its `config`. On a `php` site a
request that `location /` passes on to `/index.php` is checked again in the
PHP location, so the outpost gets two requests for it. Static assets of a
site with authentik are sent with `Cache-Control: private`, so a shared
cache does not hand them to clients without login. A nested
location in the `config` inherits the forward auth and the `X-authentik-*`
headers, but `proxy_set_header` lines of its own end the inheritance of
the headers: there the `X-authentik-*` headers the client sent reach the
backend. On a site of another type than `custom`, a location in
`extra_config` gets no forward auth. In an entry of
`locations` the role writes `proxy_set_header` only, so a `config` that
passes the request with `fastcgi_pass`, `uwsgi_pass`, `scgi_pass` or
`grpc_pass` sets the `X-authentik-*` headers for its backend itself
(`fastcgi_param HTTP_X_AUTHENTIK_USERNAME $authentik_username;` and so on,
or an empty value in an opted-out location); otherwise the headers the
client sent reach that backend. `basic_auth` and authentik do not combine
on one site: the 401 of the basic auth goes to the sign-in of authentik.

On a `custom` site the role writes the forward auth (`auth_request`,
`error_page 401`, `auth_request_set`) and `proxy_set_header` lines for the
`X-authentik-*` headers on the server level, and `auth_request off;` into
the outpost, the ACME challenge, the `deny_patterns` and the
`nginx_global_locations` locations and into the entries of `locations` with
`authentik: false`. The locations of `extra_config` inherit these lines
with the nginx rules of inheritance, so each of them needs a look:

- A location with `proxy_set_header` lines of its own does not inherit the
  `X-authentik-*` lines; it repeats them
  (`proxy_set_header X-authentik-username $authentik_username;` and so on
  for every header listed above), or else the headers the client sent
  reach its backend. The same holds for `fastcgi_pass`, `uwsgi_pass`,
  `scgi_pass` and `grpc_pass`, which need the matching parameter lines.
- A location with an `error_page` of its own does not inherit the
  redirect to the sign-in and answers a request without login with a bare
  401; it adds `error_page 401 = @goauthentik_proxy_signin;`.
- A location that must stay open, such as an own ACME challenge location
  (with which the role leaves its own out), sets `auth_request off;`.
- The server-level `proxy_set_header` lines end the inheritance of the
  `proxy_set_header` lines of the `http` level (a `conf.d` file or an
  include); a location that relies on them repeats them.

### ACME / Let's Encrypt

| Variable                       | Default                       | Description                                |
| ------------------------------ | ----------------------------- | ------------------------------------------ |
| `nginx_acme_challenge_enabled` | tracks `certbot_enabled`      | Serve the ACME HTTP-01 challenge           |
| `nginx_acme_webroot`           | tracks `certbot_webroot_path` | Webroot for `/.well-known/acme-challenge/` |

When enabled, `/.well-known/acme-challenge/` is served from
`nginx_acme_webroot` (`/var/www/letsencrypt` when `certbot_webroot_path` is not
set in the inventory):

- by the default site over HTTP, for every name without a site of its own on
  port 80
- by the HTTP redirect servers of sites with SSL
- by the sites themselves, with and without SSL, and the www redirects of sites
  without SSL

The location wins over regex locations (PHP, `nginx_deny_patterns`) and is
exempt from basic authentication and IP lists of the site. A `return` or
`rewrite` in `extra_config` still runs before it. Every other request is
answered as before.

A site that defines the location itself, in `locations` or `extra_config`,
keeps its own, and one in `nginx_global_locations` is kept on all sites; the
role then adds none there, the HTTP redirect server included. Only while a site
waits for its certificate, the role serves the challenge in the redirect server
of a site with its own location, which belongs to the HTTPS server.

The webroot has to be the one certbot writes to: `certbot_webroot_path`, the
`webroot` of an entry in `certbot_certificates` and `certbot_mail_webroot` have
to match `nginx_acme_webroot`. On a host with `certbot_enabled` the location of
the role changes who answers the challenge, and a renewal may fail, in these
cases:

- A certificate with a `webroot` of its own, such as the document root.
- A proxy site whose backend answers the challenge.
- A wider location, such as `/.well-known/` or `~ /\.well-known`, that serves
  the challenge; the more specific location of the role wins.
- A location in a file that `extra_config` includes, which the role does not
  see; nginx refuses the duplicate of the same prefix.

Set the webroot to `nginx_acme_webroot`, define the location in the site, or
set `nginx_acme_challenge_enabled: false`.

`marcstraube.server.certbot` creates `certbot_webroot_path`. Below `/var/www` it
inherits a label nginx may read; on SELinux systems a webroot elsewhere needs a
file context of your own (`httpd_sys_content_t`).

#### First Certificate

On a new host the certificate does not exist yet and its site is deployed
without its HTTPS servers (see [Sites](#sites)). The `web_server` playbook of
the collection handles the first certificate in one run: nginx serves the
challenge, certbot obtains the certificate with the webroot authenticator, and
the site tasks run again and enable the HTTPS servers. A run with
`--tags certbot` alone issues the certificate, but the HTTPS servers need the
next run of this role. The inventory only needs the sites and the certificates:

```yaml
nginx_enabled: true
nginx_sites:
  - name: 'www.example.com'
    server_names:
      - 'www.example.com'
    root: '/var/www/example.com'
    http_redirect: true
    ssl:
      enabled: true
      certificate: '/etc/letsencrypt/live/www.example.com/fullchain.pem'
      certificate_key: '/etc/letsencrypt/live/www.example.com/privkey.pem'
certbot_enabled: true
certbot_email: 'admin@example.com'
certbot_certificates:
  - name: 'www.example.com'
    domains:
      - 'www.example.com'
```

A play of your own flushes the handlers before certbot and includes the site
tasks again after it:

```yaml
- name: Include nginx role
  ansible.builtin.include_role:
    name: marcstraube.server.nginx

- name: Load the HTTP side before certbot
  ansible.builtin.meta: flush_handlers

- name: Include certbot role
  ansible.builtin.include_role:
    name: marcstraube.server.certbot

- name: Enable the HTTPS servers
  ansible.builtin.include_role:
    name: marcstraube.server.nginx
    tasks_from: sites.yml
```

### Writable Paths

| Variable               | Default | Description                               |
| ---------------------- | ------- | ----------------------------------------- |
| `nginx_writable_paths` | `[]`    | Directories the web applications write to |

Under SELinux, the web server and its PHP-FPM workers may only write to paths
labeled `httpd_sys_rw_content_t`, or `httpd_log_t` for log files. A cache or
storage directory below the document root inherits the read-only
`httpd_sys_content_t`, and a log directory below `/var/log` gets `var_log_t`;
the application then fails with a bare permission error. Each entry of
`nginx_writable_paths` gets a persistent file context for `<path>(/.*)?` on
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
| `owner` | nginx user               | Owner of the directory the role creates       |
| `group` | nginx group              | Group of the directory the role creates       |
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

The default owner and group are the nginx user and group. PHP-FPM does not
run as nginx: on EL its pools run as `apache`, or as the pool's own user with
`fpm_pools`. A directory PHP writes to therefore sets `owner` and `group`
explicitly:

```yaml
nginx_writable_paths:
  - path: '/var/log/myapp'
    type: 'httpd_log_t'
    owner: 'root'
    group: 'apache'
    mode: '2770'
```

Removing an entry leaves the directory and its file context in place. Remove
the context by hand with `semanage fcontext -d '<path>(/.*)?'` (dots escaped
as `\.`, `*` written as `[^/]+`) and run `restorecon -R <path>`.

```yaml
nginx_writable_paths:
  # Cache below the document root, written by the PHP-FPM pool user
  - path: '/var/www/app.example.com/var/cache'
    owner: 'nginx'
    group: 'nginx'
    mode: '0750'
  # Cache of every release, labeled only
  - path: '/srv/app/builds/*/cache'
  # Log directory below /var/log
  - path: '/var/log/app'
    type: 'httpd_log_t'
    owner: 'nginx'
    group: 'nginx'
    mode: '0750'
```

### Upstreams

| Variable          | Default | Description                  |
| ----------------- | ------- | ---------------------------- |
| `nginx_upstreams` | `[]`    | Upstream backend definitions |

Strategies: `round_robin` (default), `least_conn`, `ip_hash`, `hash`.

### Stream (TCP/UDP)

| Variable                 | Default | Description                         |
| ------------------------ | ------- | ----------------------------------- |
| `nginx_stream_enabled`   | `false` | Enable TCP/UDP proxying             |
| `nginx_stream_upstreams` | `[]`    | Stream upstream backend definitions |
| `nginx_stream_servers`   | `[]`    | Stream server definitions           |

Keys of a stream upstream: `name` and `servers`, a list of `address` with
optional `weight` (default `1`) and `backup` (default `false`). Stream
upstreams have no balancing strategy and no `max_fails` or `fail_timeout`.
Keys of a stream server: `listen` (port or `address:port`), `proxy_pass`
(upstream name or `address:port`), optional `udp` (default `false`),
`proxy_timeout` and `proxy_connect_timeout`.

The role owns `/etc/nginx/stream.conf`: it writes the stream upstreams and
servers there when `nginx_stream_enabled` is true and removes the file
whenever it is false (the default), so a file made by hand at that path is
deleted. Only the `stream` block of `nginx.conf` includes it; the `http`
block includes `conf.d/*.conf`, where stream servers are not valid.

Stream connections are not logged: the `stream` context of nginx has no
access log by default and the role has no variable for one. Errors still go
to the error log.

The stream module is a dynamic module on all supported platforms; the role
installs and loads it with `nginx_modules: ['stream']`. Bind a stream server
to the address it serves rather than to all interfaces; see
[Firewall](#firewall) for opening its port.

```yaml
nginx_modules:
  - 'stream'
nginx_stream_enabled: true
nginx_stream_upstreams:
  - name: 'mysql_backend'
    servers:
      - address: '192.168.1.10:3306'
      - address: '192.168.1.11:3306'
        backup: true
nginx_stream_servers:
  - listen: '10.0.0.5:3306'
    proxy_pass: 'mysql_backend'
```

## Tags

| Tag                    | Scope                             |
| ---------------------- | --------------------------------- |
| `nginx`                | All role tasks                    |
| `nginx:install`        | Package installation              |
| `nginx:configure`      | Configuration deployment          |
| `nginx:writable-paths` | Writable paths and SELinux labels |
| `nginx:service`        | Service management                |
| `nginx:firewall`       | Firewalld rule management         |

## Example Playbook

```yaml
- name: Include nginx role
  ansible.builtin.include_role:
    name: marcstraube.server.nginx
  tags:
    - nginx
  when: nginx_enabled | default(false) | bool
```

### Reverse Proxy with SSL

```yaml
- name: Include nginx role
  ansible.builtin.include_role:
    name: marcstraube.server.nginx
  vars:
    nginx_sites:
      - name: 'app.example.com'
        server_names:
          - 'app.example.com'
        type: 'proxy'
        proxy_pass: 'http://127.0.0.1:3000'
        websocket: true
        ssl:
          enabled: true
          certificate: '/etc/letsencrypt/live/app.example.com/fullchain.pem'
          certificate_key: '/etc/letsencrypt/live/app.example.com/privkey.pem'
        http_redirect: true
  tags:
    - nginx
  when: nginx_enabled | default(false) | bool
```

## Testing

```bash
cd roles/nginx
molecule test
```

Driver: `podman` | Platforms: Arch Linux, Debian Trixie, Rocky 9, Rocky 10

## Notes

### Firewall

With `nginx_firewalld_enabled` (default `true`) the role opens only the
`http` and `https` services. Open stream server ports through the
[`marcstraube.common.firewalld`](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/firewalld/README.md)
inventory, and only those meant to be reachable from the network:

```yaml
firewalld_zone_ports:
  - zone: internal
    ports:
      - '3306/tcp'
```

### Configuration Test

`nginx.conf` is checked before it replaces the old file. Sites, upstreams and
the stream configuration are only valid together with the rest of the
configuration, so every run tests the complete configuration on disk with
`nginx -t` once all files are written and the writable paths the role creates
(entries with `owner`, `group` or `mode`) exist, before nginx is reloaded.
The test also runs in the second pass of the site tasks
(`tasks_from: sites.yml`) and catches files changed outside the role.

When the test fails, the run fails without a reload and shows the `[emerg]`
lines of `nginx -t`, usually with file and line. nginx keeps serving the
configuration it loaded last, but the broken file stays on disk and nginx
would not start again after a restart or reboot. Correct the variable that
renders the file, or the file if it was changed outside the role, and run
the role again. After a fix outside the role the rerun changes no file of
the role and the reload notifications of the failed run are lost, so reload
nginx by hand (`systemctl reload nginx`). Check mode writes no files and
skips the test.

## References

Related roles:

- [marcstraube.common.firewalld](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/firewalld/README.md)
  — firewall rules for stream server ports
- [marcstraube.server.certbot](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/certbot/README.md)
  — Let's Encrypt certificates
- [marcstraube.common.pki](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/pki/README.md)
  — certificates of an internal CA

External:

- [Nginx Documentation](https://nginx.org/en/docs/)
- [Mozilla SSL Configuration Generator](https://ssl-config.mozilla.org/)
- [Nginx Admin Guide](https://docs.nginx.com/nginx/admin-guide/)
- [Nginx Security Controls](https://docs.nginx.com/nginx/admin-guide/security-controls/)

## License

MIT

## Author

Marc Straube
