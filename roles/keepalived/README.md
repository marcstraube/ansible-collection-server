# marcstraube.server.keepalived

Move floating IP addresses between two or more nodes with keepalived (VRRP).

## Description

Two hosts that serve the same service, for example a reverse proxy pair,
share a floating address that moves to the healthy node when the other one
fails. The role installs keepalived from the distribution packages and
writes `keepalived.conf` from a list of VRRP instances and health checks, so
the configuration stays consistent across the nodes:

- One entry per VRRP instance; several instances with swapped priorities run
  one address per node (active/active)
- Every instance starts in state `BACKUP` with `nopreempt`: the first
  election goes to the node with the higher priority, and a recovered node
  never takes the address back, which would cause a second failover
- Unicast to the other nodes (recommended) or multicast, per instance
- Health checks: tracked processes and check scripts, referenced by name
  from the instances; the scripts run as the unprivileged user
  `keepalived_script` with `enable_script_security`
- Optional signed adverts with `auth_hmac` (HMAC-SHA256 with anti-replay,
  keepalived 2.4.2 or newer); the keys stay in root-only files
- Validation of the settings before any change, `keepalived --config-test`
  before the configuration is written, a reload for every change

The role does not manage the firewall, kernel parameters or the services
behind the address; see [Notes](#notes).

## Requirements

- ansible-core >= 2.19
- Clocks in sync on all nodes (NTP) when `auth_hmac` uses its default
  anti-replay mode `time`

## Supported Platforms

| Platform                  | Notes                                              |
| ------------------------- | -------------------------------------------------- |
| Arch Linux                | `keepalived` (extra), 2.4.3: `auth_hmac` available |
| Debian Trixie             | `keepalived` 2.3.3: no `auth_hmac`                 |
| EL 9 (Rocky, Alma, RHEL)  | `keepalived` (AppStream) 2.2.8: no `auth_hmac`     |
| EL 10 (Rocky, Alma, RHEL) | `keepalived` (AppStream) 2.2.8: no `auth_hmac`     |

Other distributions in the same os_family (EndeavourOS, Manjaro, Ubuntu, Mint,
Fedora) should work but are not actively tested. Use distro-specific vars
overrides if needed.

The versions are those of the repositories in December 2026; Debian Trixie
has no newer keepalived in its backports, EPEL none for EL. `auth_hmac`
needs keepalived 2.4.2 or newer (see [Signed Adverts](#signed-adverts));
the role fails before any change when an instance uses it on an older
package.

## Role Variables

See [defaults/main.yml](defaults/main.yml) for all available variables.

### Role Control

| Variable                     | Default | Description                             |
| ---------------------------- | ------- | --------------------------------------- |
| `keepalived_enabled`         | `false` | Enable the keepalived role              |
| `keepalived_service_enabled` | `true`  | Enable and start the keepalived service |

### Package Updates

| Variable                      | Default     | Description                                                          |
| ----------------------------- | ----------- | -------------------------------------------------------------------- |
| `keepalived_packages_state`   | `'present'` | `present` installs a missing package only, `latest` updates it       |
| `keepalived_packages_minimum` | `''`        | Lowest acceptable keepalived version, string or mapping per platform |

A regular run never updates keepalived. A targeted update, for example for a
security release, is requested on the command line, one run per node
(`--forks 1` is not enough: it still runs every task on all nodes before the
next task, so both nodes restart seconds apart):

```bash
ansible-playbook site.yml --tags keepalived --limit proxy1 \
  -e keepalived_packages_state=latest \
  -e keepalived_packages_minimum=2.3.3
# check the node (journalctl -u keepalived, ip -br addr), then
ansible-playbook site.yml --tags keepalived --limit proxy2 \
  -e keepalived_packages_state=latest \
  -e keepalived_packages_minimum=2.3.3
```

A play of your own with `serial: 1` does the same in one run.

With `latest` the role refreshes the package metadata, updates keepalived
and reports the version change.

`keepalived_packages_minimum` is checked twice. Before the update the role
asks the package manager which version the update would install and fails
without a change when it is older than the minimum, which shows that the
repository does not carry the fix yet. After the update it checks the
installed version again; this check is skipped under `--check`.

The minimum is an upstream version (`2.3.3`, any distribution release of it)
or the full distribution version (`1:2.3.3-1`, `2.2.8-6.el9`). Debian and EL
ship many fixes as backports that only raise the release, so only the full
version proves such a fix. Versions are compared with the rules of the
distribution (`dpkg --compare-versions`, rpm, `vercmp`); a minimum without an
epoch takes the epoch of the package (Debian ships keepalived with epoch 1).
For mixed hosts in one run, pass a mapping per platform; the keys are
`<os_family>-<major>` or `<os_family>`, and a host without a matching key
fails before any change:

```yaml
# keepalived-minimum.yml, passed with -e @keepalived-minimum.yml
keepalived_packages_minimum:
  Debian: '1:2.3.3-1'
  RedHat-9: '2.2.8-6.el9'
  RedHat-10: '2.2.8-9.el10'
  Archlinux: '2.4.3'
```

The package usually restarts keepalived itself. When it did not, for example
because of a `policy-rc.d`, the running keepalived still executes the
replaced binary and the role restarts it, after `keepalived --config-test`
with the new binary has accepted the configuration; when the test fails,
keepalived keeps running and the run fails with the test output. A restart
on the node that holds an address moves it to the other node, where it stays
(`nopreempt`), so update the nodes in one run each, as shown above.

On Arch Linux `keepalived_packages_state` is ignored: updating single
packages is a partial upgrade there, keepalived updates with the full system
upgrade. Run the role with `latest` together with the system upgrade
(`--tags system-update,keepalived`) to restart keepalived after it.

### Global Settings

| Variable                | Default | Description                                                      |
| ----------------------- | ------- | ---------------------------------------------------------------- |
| `keepalived_router_id`  | `''`    | Name of the node in the logs (`router_id`); empty: host name     |
| `keepalived_advert_int` | `1`     | Advertisement interval in seconds of instances without their own |

### VRRP Instances

`keepalived_instances` (default `[]`) holds one entry per VRRP instance:

| Key                   | Required   | Description                                                               |
| --------------------- | ---------- | ------------------------------------------------------------------------- |
| `name`                | yes        | Instance name: letters, digits, `_`, `.`, `-`; unique                     |
| `interface`           | yes        | Interface the adverts are sent and received on                            |
| `virtual_router_id`   | yes        | 1-255, the same on all nodes of the instance, unique per interface        |
| `priority`            | yes        | 1-254, different on every node                                            |
| `virtual_ipaddresses` | yes        | Floating addresses with optional prefix length, all of one address family |
| `advert_int`          | no         | Advertisement interval in seconds, overrides `keepalived_advert_int`      |
| `unicast_peers`       | no         | Addresses of the other nodes; empty or unset: multicast                   |
| `unicast_src_ip`      | with peers | Own address the adverts are sent from, not one of the peers               |
| `track_interfaces`    | no         | Further interfaces whose failure means FAULT (not `interface`)            |
| `track_processes`     | no         | Names from `keepalived_track_processes`                                   |
| `track_scripts`       | no         | Names from `keepalived_scripts`                                           |
| `auth_hmac`           | no         | Signed adverts, see [Signed Adverts](#signed-adverts)                     |

The role writes `state BACKUP` and `nopreempt` into every instance. When the
nodes start at the same time, the node with the higher priority becomes
master; a node that starts while another one already holds the address stays
backup, whatever its priority. A node that recovers after a failure never
takes the address back. Priority 255 (address owner) is rejected because
keepalived drops `nopreempt` with it.

**Unicast or multicast.** With `unicast_peers` the node sends its adverts to
these addresses from `unicast_src_ip`, and `vrrp_check_unicast_src` (set in
`global_defs`) makes it accept adverts from the listed peers only. Without
peers the instance uses the VRRP multicast group `224.0.0.18` (IPv4) or
`ff02::12` (IPv6). Unicast is recommended: it works in networks without
multicast (most cloud and many virtualized networks), and adverts from
addresses outside the listed peers are ignored. `vrrp_strict` stays off,
because it forbids unicast peers.

The source check compares the source address only. Without `auth_hmac`
(today the only choice on Debian and EL, see Signed Adverts) a host that can
send VRRP (IP protocol 112) to a node with a forged peer address can take
part in the election and force a failover or take the address. Limit VRRP to
the peers with the firewall (see Firewall) and keep the nodes on a network
segment that untrusted hosts cannot send to.

A floating address must never be an address a node already uses: the role
rejects `virtual_ipaddresses` that contain `unicast_src_ip` or a peer, and
the address of an interface must not be one either, or the node loses it
when it hands the floating address over. The role compares IPv6 addresses
in any spelling: `2001:db8::1` and `2001:DB8:0::1` count as one address, here
and in the checks for duplicate peers and duplicate virtual addresses (the
prefix length does not count there either). Two instances on the same
interface must not share a virtual address; on different interfaces they may,
for example the link-local `fe80::1` that starts an IPv6 instance on each
link. IPv6 addresses are written in hexadecimal groups: forms with an
embedded IPv4 address, such as `::ffff:192.0.2.1` (IPv4-mapped) or
`64:ff9b::192.0.2.1` (NAT64), are rejected.

IPv6 instances need IPv6 virtual addresses and peers; keepalived switches
them to VRRP version 3. An instance carries addresses of one family; use a
second instance for the other.

### Health Checks

| Variable                     | Default | Description                                                |
| ---------------------------- | ------- | ---------------------------------------------------------- |
| `keepalived_track_processes` | `[]`    | Processes that must run (`vrrp_track_process`)             |
| `keepalived_scripts`         | `[]`    | Check commands (`vrrp_script`), run as `keepalived_script` |
| `keepalived_script_files`    | `[]`    | Check scripts for `/usr/libexec/keepalived`                |

`keepalived_track_processes` entries: `name`, `process` (process name as
in `Name:` of `/proc/<pid>/status`, default: `name`), `weight` (default 0),
`quorum` (minimum number of processes, default 1), `delay` (seconds before a
change counts).

`keepalived_scripts` entries: `name`, `script` (command line starting with
an absolute path, without double quotes), `interval`, `timeout`, `fall`,
`rise` (keepalived defaults when unset), `weight` (default 0).

`keepalived_script_files` entries: `name` (file name) and either `content`
or `src` (a file on the controller). The role deploys them as
`/usr/libexec/keepalived/<name>` (root, `0755`). Files removed from the list
stay on the host.

**Weight.** A failing check with weight 0 puts the instance into FAULT; the
node releases the address and the other node takes it over. A weight other
than 0 only lowers or raises the priority, and with `nopreempt` the backup
node accepts the adverts of a running master whatever its priority, so such
a check never moves the address; it only influences the first election. The
role therefore writes weight 0 unless an entry sets another one (keepalived
itself defaults to weight 1 for tracked processes).

**Check scripts.** The role creates the system user `keepalived_script` and
sets `enable_script_security` with `script_user keepalived_script`: the
checks run unprivileged and never fall back to root. Put the scripts into
`/usr/libexec/keepalived` (with `keepalived_script_files` or otherwise): on
EL the SELinux policy labels this directory
`keepalived_unconfined_script_exec_t`, so a check started from there runs in
the unconfined script domain and may, for example, make an HTTP request
without the boolean `keepalived_connect_any`. The role ships no check
script.

**Tracked processes in containers.** `vrrp_track_process` relies on the
process events of the kernel (proc connector), which only reach the initial
network namespace. Inside a container with a network namespace of its own
(LXC, Podman, Docker) keepalived cannot subscribe to them, and an instance
that tracks a process stays in FAULT. Use a check script there.

### Signed Adverts

`auth_hmac` of an instance signs every advert with HMAC-SHA256 and rejects
adverts without a valid signature or replayed ones. It protects unicast
instances in particular, where the TTL check of VRRP does not apply. The
legacy `authentication` block of VRRPv2 (a plain-text password) is not
offered.

| Key           | Required | Description                                                                       |
| ------------- | -------- | --------------------------------------------------------------------------------- |
| `keys`        | yes      | List of `id` (1-255) and `secret` (32-64 bytes), the same on all nodes            |
| `active_key`  | yes      | Id of the key this node signs with                                                |
| `anti_replay` | no       | `time` (keepalived default, needs synced clocks) or `monotonic`                   |
| `time_window` | no       | 1-300 seconds of the `time` check; keepalived default: 3 × advert_int, at least 5 |
| `mode`        | no       | `enforce` (keepalived default), `permissive` or `receive-only`                    |

A secret is 32 to 64 printable ASCII characters without blanks, or `hex:`
followed by 64 to 128 hexadecimal digits (32 to 64 bytes). Generate one per
key and keep it in the vault:

```bash
printf 'hex:%s\n' "$(openssl rand -hex 32)"
```

The role writes every key to
`/etc/keepalived/auth_hmac/<instance>_<id>.key` (root, `0600`, directory
`0700`) and references it with `file:` from `keepalived.conf`, so the
secrets do not appear in the configuration or its diff. A key that is no
longer configured is removed from the directory.

**Version.** `auth_hmac` first appeared in keepalived 2.4.0, but 2.4.2
changed the signed input (adverts signed by 2.4.0 or 2.4.1 no longer verify)
and added the mode `receive-only`. The role requires 2.4.2 or newer on every
node of a signed instance; of the supported platforms only Arch Linux ships
it today.

**Rollout without downtime.** Adding `auth_hmac` to a running pair goes in
three runs, each over all nodes (a reload keeps the addresses where they
are): first `mode: 'receive-only'` (verifies signed adverts, accepts
unsigned ones, signs nothing), then `mode: 'permissive'` (signs, still
accepts unsigned ones), then `mode: 'enforce'` (or remove `mode`).
`receive-only` and `permissive` are rollout steps only: they accept unsigned
adverts and protect against nothing until `enforce` is set.

**Key rotation.** Add the new key to `keys` on all nodes, then switch
`active_key` to it on all nodes, then remove the old key.

## Tags

| Tag                    | Scope                                                           |
| ---------------------- | --------------------------------------------------------------- |
| `keepalived`           | All role tasks                                                  |
| `keepalived:install`   | Package installation, updates, version checks                   |
| `keepalived:configure` | Script user, check scripts, `auth_hmac` keys, `keepalived.conf` |
| `keepalived:service`   | Service management                                              |

## Example Playbook

```yaml
- name: Include keepalived role
  ansible.builtin.include_role:
    name: marcstraube.server.keepalived
  tags:
    - keepalived
  when: keepalived_enabled | default(false) | bool
```

### Reverse Proxy Pair

Two nginx nodes (`192.0.2.11`, `192.0.2.12`) share `192.0.2.10`. The
address moves when nginx stops or stops answering.

```yaml
# group_vars/proxy_pair/keepalived.yml
keepalived_enabled: true
keepalived_track_processes:
  - name: 'nginx'
keepalived_script_files:
  - name: 'check-http'
    content: |
      #!/bin/sh
      exec curl --fail --silent --output /dev/null --max-time 2 http://127.0.0.1/
keepalived_scripts:
  - name: 'chk_http'
    script: '/usr/libexec/keepalived/check-http'
    interval: 2
    timeout: 2
    fall: 2
    rise: 2
keepalived_instances:
  - name: 'VI_PROXY'
    interface: 'eth0'
    virtual_router_id: 51
    priority: '{{ keepalived_proxy_priority }}'
    virtual_ipaddresses:
      - '192.0.2.10/24'
    unicast_src_ip: '{{ keepalived_proxy_address }}'
    unicast_peers: '{{ keepalived_proxy_peers }}'
    track_processes:
      - 'nginx'
    track_scripts:
      - 'chk_http'

# host_vars/proxy1.yml
keepalived_proxy_priority: 150
keepalived_proxy_address: '192.0.2.11'
keepalived_proxy_peers:
  - '192.0.2.12'

# host_vars/proxy2.yml
keepalived_proxy_priority: 100
keepalived_proxy_address: '192.0.2.12'
keepalived_proxy_peers:
  - '192.0.2.11'
```

nginx must be able to start on the backup node, which does not hold
`192.0.2.10`: let it listen on all addresses or allow binding to an address
the host does not have (see [Kernel Parameters](#kernel-parameters)).

### Active/Active

Each node holds one address and takes the other one over when its peer
fails; DNS publishes both addresses.

```yaml
# host_vars/proxy1.yml (proxy2 swaps the priorities and the addresses)
keepalived_instances:
  - name: 'VI_PROXY_A'
    interface: 'eth0'
    virtual_router_id: 51
    priority: 150
    virtual_ipaddresses:
      - '192.0.2.10/24'
    unicast_src_ip: '192.0.2.11'
    unicast_peers:
      - '192.0.2.12'
  - name: 'VI_PROXY_B'
    interface: 'eth0'
    virtual_router_id: 52
    priority: 100
    virtual_ipaddresses:
      - '192.0.2.20/24'
    unicast_src_ip: '192.0.2.11'
    unicast_peers:
      - '192.0.2.12'
```

### Signed Adverts

```yaml
keepalived_instances:
  - name: 'VI_PROXY'
    # ... as above
    auth_hmac:
      keys:
        - id: 1
          secret: '{{ vault_keepalived_vi_proxy_key_1 }}'
      active_key: 1
```

## Testing

```bash
cd roles/keepalived

# Two nodes per platform on one podman network
molecule test                 # Arch Linux
molecule test -s debian       # Debian Trixie
molecule test -s rocky-9      # Rocky Linux 9
molecule test -s rocky-10     # Rocky Linux 10

# auth_hmac: two nodes with the same key and one with a wrong key
molecule test -s auth-hmac    # Arch Linux
```

Driver: `podman` | Scenarios: `default`, `debian`, `rocky-9`, `rocky-10`
(two nodes with unicast: a check run before the install, the configuration,
script user and modes, one message per invalid setting, a configuration
change applied by a reload without a restart or a moved address, the
targeted package update, the address on exactly one node, its move when
keepalived or the checked service stops there and its stay on the new node
after the recovery), `auth-hmac` (Arch Linux: two nodes with the same key
elect one master, a third node with a wrong key is rejected by both).

The scenarios check the failover on a stopped service with a check script:
tracked processes cannot work in a container (see
[Health Checks](#health-checks)).

## Notes

### Firewall

VRRP is IP protocol 112. Every node has to accept it from its peers (unicast)
or for the multicast group. With
[`marcstraube.common.firewalld`](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/firewalld/README.md):

```yaml
# proxy1: accept the adverts of proxy2 (unicast)
firewalld_rich_rules:
  - zone: 'public'
    rule: 'rule family="ipv4" source address="192.0.2.12" protocol value="vrrp" accept'

# multicast instances instead
firewalld_rich_rules:
  - zone: 'public'
    rule: 'rule family="ipv4" destination address="224.0.0.18" protocol value="vrrp" accept'
```

The services behind the floating address need their own rules, on both
nodes.

### Kernel Parameters

A service that binds the floating address itself (instead of all
addresses) cannot start on the node that does not hold it. Allow binding to
an address the host does not have with
[`marcstraube.common.sysctl`](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/sysctl/README.md):

```yaml
sysctl_parameters:
  net.ipv4.ip_nonlocal_bind: 1
  # IPv6 floating addresses
  net.ipv6.ip_nonlocal_bind: 1
```

### SELinux

EL labels `/usr/libexec/keepalived` for check scripts in the unconfined
script domain (see [Health Checks](#health-checks)); scripts elsewhere run
confined in `keepalived_t` and may need booleans or a policy module. The
role changes no SELinux settings.

### Configuration File

The role writes `/etc/keepalived/keepalived.conf` in full. keepalived
tests the new file (`keepalived --config-test`: syntax, interfaces, script
security, key files) before it replaces the old one, and the role reloads
keepalived after every change (`SIGHUP`); the addresses stay where they are.
The options files of the packages (`/etc/sysconfig/keepalived`,
`/etc/default/keepalived`) are left alone.

### Removing State

- An instance, check or key removed from the variables disappears from
  `keepalived.conf` with the next run; removed keys are deleted from
  `/etc/keepalived/auth_hmac`.
- Check scripts removed from `keepalived_script_files` stay in
  `/usr/libexec/keepalived`; delete them by hand.
- `keepalived_enabled: false` skips the role; it does not uninstall
  keepalived or remove the user `keepalived_script`.

## References

Related roles:

- [marcstraube.common.firewalld](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/firewalld/README.md)
  — VRRP rules for the nodes
- [marcstraube.common.sysctl](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/sysctl/README.md)
  — `ip_nonlocal_bind` for services that bind the floating address

External:

- [keepalived](https://www.keepalived.org/)
- [keepalived.conf(5) source](https://github.com/acassen/keepalived/blob/master/doc/man/man5/keepalived.conf.5.in)
- [keepalived on GitHub](https://github.com/acassen/keepalived)
- [RFC 5798: VRRP version 3](https://www.rfc-editor.org/rfc/rfc5798)

## License

MIT

## Author

Marc Straube
