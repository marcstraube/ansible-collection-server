# marcstraube.server.element_web

Installs [Element Web](https://github.com/element-hq/element-web), the
Matrix web client, from a verified release or a distribution package and
writes its `config.json`.

## Description

Element Web is a set of static files that a web server delivers to the
browser, plus `config.json`, which tells the client which homeserver to use
and which services to offer. The role installs it with one of two methods:

- `tarball` (default, every platform): the release archive of
  `element_web_version` from GitHub. The role checks the archive against
  the SHA-256 checksum in `element_web_checksum` and the OpenPGP signature
  of Element's release key before it unpacks anything (see
  [Release Verification](#release-verification)), unpacks it into a
  directory per version below `element_web_install_root` and switches the
  link `current` to it, the document root of the web server.
- `package` (optional): the package `element-web`, from Element's
  repository (`packages.element.io`) on Debian and from the official
  repository (`extra`) on Arch Linux. Rocky Linux has no package; there the
  role uses the tarball method, so one setting fits a mixed host group.

The tarball method is the default on every platform: the role pins a
release it tested, checks its signature and updates when the pin moves.
The Arch Linux package lags far behind the upstream releases (1.12.25 while
upstream is at 1.12.38, which fixes critical security advisories); see
[Updates](#updates).

`config.json` comes from the role variables: the default homeserver, the
server picker, the app name, the room directory, federation of new rooms,
Element Call and Jitsi, and the integration manager. Two defaults differ
from upstream for privacy: the role configures no identity server, and the
integration manager is off (`element_web_integrations_enabled: false` sets
the `integrations_*` options to `null`; Element's built-in defaults point to
the hosted Scalar of Element). Jitsi conference calls keep the upstream
default `meet.element.io`, a server hosted by Element; set
`element_web_jitsi_preferred_domain` to a server of your own or use
Element Call. `element_web_config_extra` adds every other
option of the
[configuration docs](https://github.com/element-hq/element-web/blob/develop/docs/config.md).

The role manages neither the web server nor its TLS certificate. Serve
Element Web on a domain of its own, with the headers and caching rules of
[Web Server](#web-server).

## Requirements

- ansible-core >= 2.19
- A web server that serves the document root over HTTPS, e.g.
  [`marcstraube.server.nginx`](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/nginx/README.md)
  or
  [`marcstraube.server.apache`](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/apache/README.md)
- A Matrix homeserver with an HTTPS client API

### Required Collections

- `community.general`

## Supported Platforms

| Platform                  | Notes                                                        |
|---------------------------|--------------------------------------------------------------|
| Arch Linux                | Release archive; package `extra/element-web` optional        |
| Debian Trixie             | Release archive; package from `packages.element.io` optional |
| EL 9 (Rocky, Alma, RHEL)  | Release archive                                              |
| EL 10 (Rocky, Alma, RHEL) | Release archive                                              |

Other distributions in the same os_family (EndeavourOS, Manjaro, Ubuntu, Mint,
Fedora) should work but are not actively tested. Use distro-specific vars
overrides if needed.

## Role Variables

### Role Control

| Variable              | Default | Description     |
|-----------------------|---------|-----------------|
| `element_web_enabled` | `false` | Enable the role |

### Installation

| Variable                     | Default                           | Description                                      |
|------------------------------|-----------------------------------|--------------------------------------------------|
| `element_web_install_method` | `'tarball'`                       | `tarball` or `package` (Arch Linux, Debian)      |
| `element_web_download_url`   | GitHub releases (see below)       | Base URL of the release archives                 |
| `element_web_version`        | `'1.12.38'`                       | Release of the tarball method                    |
| `element_web_checksum`       | SHA-256 of the archive            | `'sha256:<hash>'` of `element-v<version>.tar.gz` |
| `element_web_install_root`   | `'/opt/element-web'`              | Release directories and the link `current`       |
| `element_web_releases_keep`  | `1`                               | Releases kept besides the active one             |
| `element_web_repo_uris`      | Element's repository (see below)  | Debian repository of the package method          |
| `element_web_repo_signed_by` | Key of the repository (see below) | Its signing key (https URL or key file)          |

`element_web_download_url` defaults to
`https://github.com/element-hq/element-web/releases/download`. The tarball
method fetches `<element_web_download_url>/v<version>/element-v<version>.tar.gz`
and its signature `.asc`; a mirror that keeps the upstream layout works as
well, also a directory on the host (`file:///srv/mirror/element-web`) for
hosts without internet access. The package method ignores
`element_web_version` and `element_web_checksum`.

`element_web_repo_uris` defaults to `https://packages.element.io/debian/`,
`element_web_repo_signed_by` to
`https://packages.element.io/debian/element-io-archive-keyring.gpg`. Point
both repository variables at an internal mirror (aptly, Nexus, Pulp) on
hosts without internet access. The key has to come from an https URL or an
absolute path on the host: it is the trust anchor of every package from the
repository.

### Homeserver

| Variable                          | Default | Description                                                    |
|-----------------------------------|---------|----------------------------------------------------------------|
| `element_web_homeserver_name`     | `''`    | Server name, the part after `:` in user IDs (required)         |
| `element_web_homeserver_base_url` | `''`    | HTTPS URL of the client API of the homeserver (required)       |
| `element_web_disable_custom_urls` | `false` | Hide the server picker: sign-in to the default homeserver only |

The two homeserver variables become `default_server_config.m.homeserver`.
The client contacts the homeserver directly at the base URL, so a
`.well-known` delegation is not needed for this client.

### Client

| Variable                             | Default     | Description                                          |
|--------------------------------------|-------------|------------------------------------------------------|
| `element_web_brand`                  | `'Element'` | Name of the app (`brand`)                            |
| `element_web_room_directory_servers` | `[]`        | Servers in the room directory; empty: the own server |
| `element_web_default_federate`       | `true`      | Mark new rooms as federated (`default_federate`)     |

Upstream lists `matrix.org` in the room directory; the role lists the own
server unless the inventory names others. A room's federation cannot be
changed once the room exists, so `element_web_default_federate: false`
only affects rooms created afterwards (users can still choose in the
dialog).

### Calls

| Variable                                   | Default             | Description                                |
|--------------------------------------------|---------------------|--------------------------------------------|
| `element_web_element_call_use_exclusively` | `false`             | Element Call as the only call stack        |
| `element_web_jitsi_preferred_domain`       | `'meet.element.io'` | Jitsi server for conference calls in rooms |

Both keep the upstream defaults. `element_web_element_call_use_exclusively:
true` removes legacy 1:1 calls and Jitsi; Element Call needs a MatrixRTC
backend on the homeserver (e.g. LiveKit with lk-jwt-service, see
[`marcstraube.server.livekit`](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/livekit/README.md)).
A Jitsi server named in the `.well-known` of the homeserver takes
precedence over `element_web_jitsi_preferred_domain`.

### Integrations

| Variable                           | Default | Description                  |
|------------------------------------|---------|------------------------------|
| `element_web_integrations_enabled` | `false` | Offer an integration manager |

`false` writes `integrations_ui_url`, `integrations_rest_url` and
`integrations_widgets_urls` as `null`, which turns the integration manager
off, as documented upstream. Without these options Element Web uses its
built-in defaults, Element's hosted Scalar at `scalar.vector.im`. `true`
leaves them out, so the built-in defaults apply, or sets them through
`element_web_config_extra` for an integration manager of your own:

```yaml
element_web_integrations_enabled: true
element_web_config_extra:
  integrations_ui_url: 'https://dimension.example.com/riot'
  integrations_rest_url: 'https://dimension.example.com/api/v1/scalar'
  integrations_widgets_urls:
    - 'https://dimension.example.com/widgets'
```

### Extra Configuration

| Variable                   | Default | Description                                       |
|----------------------------|---------|---------------------------------------------------|
| `element_web_config_extra` | `{}`    | Options merged recursively over those of the role |

```yaml
element_web_config_extra:
  default_theme: 'dark'
  show_labs_settings: true
  # An identity server for invites by e-mail address
  default_server_config:
    m.identity_server:
      base_url: 'https://vector.im'
  element_call:
    brand: 'Example Call'
```

The role configures no identity server (upstream's sample names
`https://vector.im`). Users then find each other by Matrix ID only, and
invites by e-mail address or phone number are not offered until a user sets
an identity server in the settings, or the homeserver names one in its
`.well-known`. Add `default_server_config.m.identity_server` as above to
offer one.

`element_web_config_extra` must not set the options the role writes:
`default_server_config.m.homeserver`, `disable_custom_urls`, `brand`,
`room_directory.servers`, `default_federate`, `jitsi.preferred_domain`,
`element_call.use_exclusively`, and with the integrations off the three
`integrations_*` options. The failure names the role variable to use
instead. Other keys of the same objects, such as
`default_server_config.m.identity_server` or `element_call.brand`, stay
open; `default_server_config`, `room_directory`, `jitsi` and `element_call`
have to be objects.

### Validation

Before any change the role checks the settings: the install method, the
server names of the homeserver and the room directory (host name, IPv4
address or IPv6 literal with an optional port), an `https://` base URL of
the homeserver, a host name for Jitsi, a single-line app name, the release
version, checksum, download URL and install root of the tarball method, the
number of kept releases, the repository of the Debian package method and
the options of `element_web_config_extra`.

## Tags

| Tag                     | Scope                                               |
|-------------------------|-----------------------------------------------------|
| `element-web`           | All role tasks                                      |
| `element-web:install`   | Package or release (download, verification, switch) |
| `element-web:configure` | `config.json`                                       |

## Example Playbook

```yaml
- name: Element Web
  hosts: element_web_servers
  become: true
  vars:
    element_web_enabled: true
    element_web_homeserver_name: 'example.com'
    element_web_homeserver_base_url: 'https://matrix.example.com'
    element_web_disable_custom_urls: true
  roles:
    - marcstraube.server.element_web
```

The collection playbook `marcstraube.server.element_web` runs the role and
then [`marcstraube.server.nginx`](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/nginx/README.md)
for the host group `element_web_servers`.

## Testing

```bash
molecule test -p element-web-archlinux
```

The default scenario runs one instance per platform: the package method on
Arch Linux and Debian, which side effect moves to the tarball method; on
Rocky Linux 9 and 10 the release before the role default, updated by side
effect, with one old release kept (Rocky Linux 9) or none (Rocky Linux 10,
which also asks for the package method and falls back to the tarball
method). The instances cover the defaults, a custom app name, room
directory, Jitsi server and Element Call, the server picker off, an
integration manager of their own and extra options. Side effect runs the
role with invalid settings, which fail before any change, rolls Rocky
Linux 9 back to the kept release without a download and forward again,
and feeds releases from a local mirror: a wrong checksum, an archive with a
few bytes appended (signature check), a genuine archive under the name of
another version and a release directory the role did not create; each
fails and leaves the install root and the configuration as they were.
Verify checks the link and version of the active release, the kept
releases and their markers, the ownership and permissions of the release,
`config.json` against the expected content (also at the path of the
package), the configuration link of the package's document root, and that
no GnuPG home directory or daemon is left behind.

## Notes

### Release Verification

The tarball method downloads the archive and its signature into a work
directory below `element_web_install_root` (readable for root only) and
checks, before anything is unpacked:

1. the SHA-256 checksum of `element_web_checksum`;
2. the OpenPGP signature with `gpgv` against Element's release key, which
   the role ships (`files/element-release-key.gpg`). The signature has to be
   good and made by the key with the fingerprint
   `712B FBEE 92DC A452 52DB 17D7 C7BE 97EF A179 B100`
   ("Element Releases", signing subkey
   `E95B 7699 E80B 68A9 EAD9 A19A 2BAA 9B85 52BD 9047`), the key Element
   publishes at <https://packages.element.io/element-release-key.asc> for
   the release archives. `gpgv` reads only that key file and uses the work
   directory as its home: no keyring of the host is read or changed, and no
   GnuPG daemon is started.

The role then unpacks the archive, checks that its `version` file names the
requested release, links `config.json` and moves the finished directory into
place. A failing check stops the run with nothing unpacked or switched; the
work directory is removed whether the run fails or not. A directory
`element-v<version>` that the role did not create (without the marker file
`.ansible-element-web-release`) stops the run as well; the role neither
unpacks into it nor removes it.

### Web Server

Element recommends a domain of its own for the client, not the domain of
the homeserver: if Element ever rendered malicious content from a Matrix
API, a shared origin would give it access to the homeserver. Serve the
document root with these headers:

- `X-Frame-Options: SAMEORIGIN` and `Content-Security-Policy:
  frame-ancestors 'self'` (no framing by other sites, clickjacking)
- `X-Content-Type-Options: nosniff` (no MIME sniffing)

and these caching rules, so a browser loads a new release right after the
switch:

- no caching (`Cache-Control: no-cache`) for `/`, `/index.html`,
  `/version`, `/config*.json` and `/i18n/`
- a long cache lifetime for `/bundles/`, whose directory names carry a hash
  of their content

Document roots per method:

| Method                 | Document root                | `config.json` written to           |
|------------------------|------------------------------|------------------------------------|
| `tarball`              | `<install root>/current`     | `/etc/element-web/config.json`     |
| `package` (Debian)     | `/usr/share/element-web`     | `/etc/element-web/config.json`     |
| `package` (Arch Linux) | `/usr/share/webapps/element` | `/etc/webapps/element/config.json` |

`config.json` in the document root is a symbolic link to the file the role
writes, in every method; the web server has to follow it (nginx does by
default, Apache with `Options FollowSymLinks`). On EL with SELinux the
default paths need no relabeling: `/opt`, `/usr/share` and `/etc` are
readable for the web server. An install root elsewhere (e.g. below `/srv`)
needs the type `httpd_sys_content_t`.

With `marcstraube.server.nginx`, a `custom` site sets the locations itself;
a `static` site would add its own asset location, which caches unhashed
scripts such as `sw.js` for 30 days. The security headers of
`nginx_security_headers` already set `X-Frame-Options` and
`X-Content-Type-Options`; `expires` sets the cache headers without
`add_header`, so the locations keep them:

```yaml
nginx_sites:
  - name: 'element.example.com'
    server_names:
      - 'element.example.com'
    type: 'custom'
    root: '/opt/element-web/current'
    index: 'index.html'
    ssl:
      enabled: true
      certificate: '/etc/letsencrypt/live/element.example.com/fullchain.pem'
      certificate_key: '/etc/letsencrypt/live/element.example.com/privkey.pem'
    http_redirect: true
    custom_headers:
      Content-Security-Policy: "frame-ancestors 'self'"
    locations:
      - path: '/'
        config: 'try_files $uri $uri/ =404;'
      - path: '= /index.html'
        config: 'expires -1;'
      - path: '= /version'
        config: 'expires -1;'
      - path: '/config'
        config: 'expires -1;'
      - path: '/i18n/'
        config: 'expires -1;'
      - path: '^~ /bundles/'
        config: 'expires 1y;'
```

`expires -1` sends `Cache-Control: no-cache`. The request for `/` is
answered by `/index.html` (internal redirect through `index`) and gets the
same headers.

With `marcstraube.server.apache` (`mod_headers`, which the security headers
of `apache_security_headers` need as well):

```yaml
apache_vhosts_ssl:
  - server_name: 'element.example.com'
    document_root: '/opt/element-web/current'
    certificate_file: '/etc/letsencrypt/live/element.example.com/fullchain.pem'
    certificate_key_file: '/etc/letsencrypt/live/element.example.com/privkey.pem'
    custom_config: |
      <Directory "/opt/element-web">
        Options -Indexes +FollowSymLinks
        AllowOverride None
        Require all granted
      </Directory>
      Header always set Content-Security-Policy "frame-ancestors 'self'"
      <LocationMatch "^/(index\.html|version|config[^/]*\.json|i18n/.*)?$">
        Header set Cache-Control "no-cache"
      </LocationMatch>
      <Location "/bundles/">
        Header set Cache-Control "public, max-age=31536000, immutable"
      </Location>
```

Add `X-Frame-Options "SAMEORIGIN"` and `X-Content-Type-Options "nosniff"`
to the vhost if `apache_security_headers` does not set them.

### Updates

Tarball method: a new `element_web_version` (with its
`element_web_checksum`) is an update. The role downloads and verifies the
release, unpacks it next to the active one, switches `current` and removes
the releases beyond `element_web_releases_keep` (the newest versions stay).
Open browser tabs notice the new release through `/version` and offer to
reload. The `update-element-web-version` workflow of the collection bumps the
default after it checked the signature of the new release; the default
moves with the collection, so pin both variables in the inventory to update
only on purpose. For a security release before the bump, set both in the
inventory: the checksum is the SHA-256 of `element-v<version>.tar.gz` (also
shown as the digest of the asset on the GitHub release page), the role
checks the signature in any case.

A rollback is the same step backwards: set `element_web_version` and
`element_web_checksum` of an older release. A release that is still kept
on the host is switched to without a download. Element Web keeps no data on
the server; the browser keeps its session and its encryption keys in the
local storage of the domain.

Package method: the package updates with the system upgrade (`apt upgrade`,
`pacman -Syu`); the role installs it only when it is missing. On Debian,
`/etc/element-web/config.json` is a configuration file of the package that
the role replaces. An upgrade through Ansible's apt module keeps the role's
version (`--force-confold`), an interactive `apt upgrade` asks; either way
the next role run writes it again. The Arch Linux package lags behind the upstream releases, at the
time of writing 1.12.25 against 1.12.38, which fixes critical security
advisories (e.g. GHSA-4crj-gcvp-hvww); use the tarball method there unless
the package has caught up.

### Files

| Path                                         | Content                                                |
|----------------------------------------------|--------------------------------------------------------|
| `/etc/element-web/config.json`               | Configuration (root, `0644`; tarball, Debian package)  |
| `/etc/webapps/element/config.json`           | Configuration (root, `0644`; Arch Linux package)       |
| `<install root>/element-v<version>/`         | Release of the tarball method (root, readable for all) |
| `<install root>/current`                     | Link to the active release, the document root          |
| `/etc/apt/sources.list.d/element-io.sources` | Element's repository (Debian package method)           |

Without the role, remove the install root and `/etc/element-web` by hand.

### Firewall

The role opens no ports and starts no service. The web server needs `http`
and `https` in the
[`marcstraube.common.firewalld`](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/firewalld/README.md)
inventory:

```yaml
firewalld_services:
  - http
  - https
```

## References

Related roles:

- [marcstraube.server.nginx](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/nginx/README.md)
  — web server for the document root
- [marcstraube.server.apache](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/apache/README.md)
  — web server for the document root
- [marcstraube.server.livekit](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/livekit/README.md)
  — media server for Element Call

External:

- [Element Web installation](https://github.com/element-hq/element-web/blob/develop/docs/install.md)
- [Element Web configuration](https://github.com/element-hq/element-web/blob/develop/docs/config.md)
- [Element Web security notes and caching requirements](https://github.com/element-hq/element-web/blob/develop/apps/web/README.md)
- [Element Web releases](https://github.com/element-hq/element-web/releases)
- [Element release key](https://packages.element.io/element-release-key.asc)

## License

MIT

## Author

Marc Straube
