# marcstraube.server.forgejo_runner

Runs [Forgejo Runner](https://code.forgejo.org/forgejo/runner), the runner
of Forgejo Actions, as an unprivileged container.

## Description

The role runs the official runner image of `forgejo_runner_version` as a
container with a read-only root file system, without capabilities and as
an unprivileged user, from the systemd unit `forgejo-runner.service`. The
runner starts every job, its service containers and the containers of
`docker://` and Dockerfile actions through a Docker-compatible container
engine:

- `podman` (default): rootless Podman of the dedicated user
  `forgejo-runner`. The role starts the Podman socket of that user as a
  user unit and enables lingering, so the user manager runs without a
  login. Every job, step and service container gets a user namespace of its
  own from the subordinate ID range of the user.
- `docker`: the Docker daemon of
  [`marcstraube.common.docker`](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/docker/README.md).
  Access to the Docker socket is root-equivalent: the runner, and a job that
  breaks out of its container into the runner, can take over the host.

The runner connects to one or more Forgejo instances
(`forgejo_runner_connections`), each either with the secret it shares with
[`marcstraube.server.forgejo`](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/forgejo/README.md),
which registers the runner on its own host, or with the UUID and token of a
runner registered in the Forgejo UI or through the API. The configuration
names each connection with its URL and UUID; secret and token stay in
secret files the runner reads through `token_url`.

Whatever the backend, a job runs code from the repository it belongs to.
Run the runner on a dedicated virtual machine, apart from other services
and from data the jobs must not reach, and keep the jobs away from the local
network with the firewall (see [Network Isolation](#network-isolation)).

## Requirements

- ansible-core >= 2.19
- `sudo` and `acl` on the host: tasks run as the runner user through
  `become_user`, and Ansible hands their files over through ACLs when it
  connects as an unprivileged user. The role installs `acl`; `sudo` has to
  be there already (`become_method: sudo`)
- `podman`: Podman 5.4.0 or later (`--userns=keep-id:size=`), installed with
  [`marcstraube.common.podman`](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/podman/README.md)
  before this role; every supported platform ships it
- `docker`: Docker installed with `marcstraube.common.docker` before this
  role
- One or more Forgejo instances with Actions enabled, reachable under the
  connection URL from the runner and from the job containers (see
  [Connections](#connections))

### Required Collections

- `containers.podman`
- `community.general`

## Supported Platforms

| Platform                  | Notes |
|---------------------------|-------|
| Arch Linux                |       |
| Debian Trixie             |       |
| EL 9 (Rocky, Alma, RHEL)  |       |
| EL 10 (Rocky, Alma, RHEL) |       |

Other distributions in the same os_family (EndeavourOS, Manjaro, Ubuntu, Mint,
Fedora) should work but are not actively tested. Use distro-specific vars
overrides if needed.

## Role Variables

### Role Control

| Variable                         | Default | Description                               |
|----------------------------------|---------|-------------------------------------------|
| `forgejo_runner_enabled`         | `false` | Enable the role                           |
| `forgejo_runner_service_enabled` | `true`  | Enable and start `forgejo-runner.service` |

### Installation

| Variable                               | Default                             | Description                         |
|----------------------------------------|-------------------------------------|-------------------------------------|
| `forgejo_runner_backend`               | `'podman'`                          | `podman` or `docker`                |
| `forgejo_runner_version`               | `'13.3.0'`                          | Runner release, the image tag       |
| `forgejo_runner_image`                 | `'data.forgejo.org/forgejo/runner'` | Runner image without tag            |
| `forgejo_runner_pull_policy`           | `'missing'`                         | `missing`, `always` or `never`      |
| `forgejo_runner_extra_args`            | `[]`                                | Arguments for `podman`/`docker run` |
| `forgejo_runner_service_start_timeout` | `300`                               | `TimeoutStartSec` of the unit       |
| `forgejo_runner_shutdown_timeout`      | `0`                                 | Seconds to wait for running jobs    |

`forgejo_runner_extra_args` go into `ExecStart` of the unit, where systemd
splits words at blanks and expands `%` and `$`: give every argument as one
word without blanks, quotes, backslashes, `%` and `$`
(`['--memory=1g', '--pids-limit=512']`); the role rejects others.

The `update-forgejo-runner-version` workflow of the collection opens a pull
request for every new release. A changed `forgejo_runner_version` pulls the
new image and restarts the runner; the configuration stays. A restart
cancels running jobs unless `forgejo_runner_shutdown_timeout` gives them
time to finish (the unit then waits as long before it stops the runner).

### User

| Variable                     | Default                     | Description                                            |
|------------------------------|-----------------------------|--------------------------------------------------------|
| `forgejo_runner_user`        | `'forgejo-runner'`          | Dedicated user of the runner                           |
| `forgejo_runner_group`       | `'forgejo-runner'`          | Its group                                              |
| `forgejo_runner_user_home`   | `'/var/lib/forgejo-runner'` | Home directory: runner data, Podman storage            |
| `forgejo_runner_user_shell`  | `'/usr/sbin/nologin'`       | Login shell                                            |
| `forgejo_runner_subid_start` | `1000000`                   | First subordinate ID of the user (`podman`)            |
| `forgejo_runner_subid_count` | `1048576`                   | Subordinate IDs of the user (`podman`)                 |
| `forgejo_runner_userns_size` | `65536`                     | User namespace size of the runner container (`podman`) |

The runner keeps its data in `<home>/data` (mounted as `/data`): the
cloned actions and the data of the internal cache server.

### Connections

| Variable                     | Default | Description                     |
|------------------------------|---------|---------------------------------|
| `forgejo_runner_connections` | `[]`    | Forgejo instances, at least one |

| Key              | Required                | Description                                                      |
|------------------|-------------------------|------------------------------------------------------------------|
| `name`           | yes                     | Name of the connection: letters, digits, `.`, `_`, `-`; unique   |
| `url`            | yes                     | URL of the Forgejo instance (`http` or `https`, see below)       |
| `secret`         | one of `secret`, `uuid` | 40 hexadecimal characters, shared with `forgejo_actions_runners` |
| `uuid`, `token`  | one of `secret`, `uuid` | UUID and token of a runner registered in Forgejo                 |
| `labels`         | no                      | Labels of this connection (default: `forgejo_runner_labels`)     |
| `fetch_interval` | no                      | How often to ask for jobs, e.g. `'30s'` (upstream default `2s`)  |

```yaml
forgejo_runner_connections:
  # Registered by marcstraube.server.forgejo with the same secret
  - name: 'forge'
    url: 'https://forge.example.com/'
    secret: '{{ vault_forgejo_runner_forge_secret }}'
  # Registered in the Forgejo UI or through the API
  - name: 'other'
    url: 'https://git.example.org/'
    uuid: '{{ vault_forgejo_runner_other_uuid }}'
    token: '{{ vault_forgejo_runner_other_token }}'
    labels:
      - 'debian:docker://node:24-trixie'
```

With an `http://` URL the runner sends its secret or token in clear text
to the instance, and so does every job its job token; use `https://`
outside a trusted network.

The jobs clone the repository from the connection URL, so the URL has to
reach the instance from the job containers too, not only from the runner.
Loopback addresses do not. With `podman` the job containers share the
address of the host through pasta, so an instance on the same host is not
reachable under that address either; run Forgejo on another host, as
recommended above.

### Runner

| Variable                  | Default                              | Description                                       |
|---------------------------|--------------------------------------|---------------------------------------------------|
| `forgejo_runner_capacity` | `1`                                  | Jobs at the same time over all connections        |
| `forgejo_runner_labels`   | `['docker:docker://node:24-trixie']` | Labels of connections without labels of their own |

A label `<name>:docker://<image>` runs the jobs that ask for `<name>`
(`runs-on: <name>`) in a container of `<image>`. The role checks every label
the way the runner parses it: the scheme is `docker` (default), `host`
without argument, `lxc`, or a plugin of `forgejo_runner_config_extra`, and
`platform` is the only option, for `docker` labels
(`'arm:docker://node:24-trixie?platform=linux/arm64'`). The `host` scheme
runs jobs inside the read-only runner container and `lxc` needs LXC there,
so both are of little use with this role.

### Job Containers

| Variable                           | Default | Description                                         |
|------------------------------------|---------|-----------------------------------------------------|
| `forgejo_runner_container_network` | `''`    | Network of the job containers (`container.network`) |
| `forgejo_runner_container_options` | `''`    | Further options of every job container              |

With an empty network the runner creates a network per job, in which the
service containers are reachable by their name. The job containers get no
access to the engine socket and run unprivileged. These settings change
that, at the price of the isolation the role sets up:

- `forgejo_runner_container_network: 'host'`: the jobs share the network
  of the host, its loopback services included
- `forgejo_runner_container_options` with options such as `--privileged`,
  `--cap-add` or a `--volume` of the host
- `container.privileged`, `container.docker_host` and
  `container.valid_volumes` in `forgejo_runner_config_extra`

### Cache

| Variable                               | Default | Description                              |
|----------------------------------------|---------|------------------------------------------|
| `forgejo_runner_cache_enabled`         | `true`  | Offer the cache to `actions/cache`       |
| `forgejo_runner_cache_host`            | `''`    | Address of the cache proxy for the jobs  |
| `forgejo_runner_cache_proxy_port`      | `0`     | Port of the cache proxy (0: a free port) |
| `forgejo_runner_cache_external_server` | `''`    | URL of an external cache server          |
| `forgejo_runner_cache_secret`          | `''`    | Secret of the external cache server      |

The runner container joins the host network, so the jobs reach its cache
proxy at the address of the host. With `podman` the job containers share
the host address through pasta and reach the host as
`host.containers.internal`, which is the default of
`forgejo_runner_cache_host` there; with `docker` the runner detects the
address. The cache secret goes into a secret file like the tokens; with an
`http://` URL of an external cache server the runner sends it in clear
text.

On the host network the cache proxy and the internal cache server listen
on all interfaces of the host, on a free port at every start unless
`forgejo_runner_cache_proxy_port` and `cache.port` in
`forgejo_runner_config_extra` fix them. Give both a fixed port and keep it
closed to the outside with the firewall (see
[Network Isolation](#network-isolation)).

### Extra Configuration

| Variable                      | Default | Description                                   |
|-------------------------------|---------|-----------------------------------------------|
| `forgejo_runner_config_extra` | `{}`    | Further settings, merged last and recursively |

```yaml
forgejo_runner_config_extra:
  log:
    level: 'debug'
  runner:
    timeout: '1h'
    envs:
      TZ: 'Europe/Berlin'
```

`server`, `cache.secret`, `cache.secret_url`, `runner.labels` (see
`forgejo_runner_labels`) and `runner.shutdown_timeout` are rejected: the
role sets them from its own variables.
`forgejo-runner generate-config` prints every setting with its
description.

## Tags

| Tag                        | Scope                                                  |
|----------------------------|--------------------------------------------------------|
| `forgejo-runner`           | All role tasks                                         |
| `forgejo-runner:install`   | User, directories, Podman of the user or Docker, image |
| `forgejo-runner:configure` | Configuration and secret files                         |
| `forgejo-runner:service`   | Unit and service                                       |

## Example Playbook

```yaml
- name: Forgejo Runner
  hosts: forgejo_runner_servers
  become: true
  vars:
    forgejo_runner_enabled: true
    forgejo_runner_connections:
      - name: 'forge'
        url: 'https://forge.example.com/'
        secret: '{{ vault_forgejo_runner_secret }}'
  roles:
    - marcstraube.common.podman
    - marcstraube.server.forgejo_runner
```

The collection playbook `marcstraube.server.forgejo_runner` runs the
engine role of `forgejo_runner_backend` and the runner for the host group
`forgejo_runner_servers`.

## Testing

```bash
# Rootless Podman (one platform at a time)
molecule test -p forgejo-runner-archlinux

# Docker on Debian
molecule test -s docker
```

Both scenarios start a Forgejo instance on the test container (the release
binary with SQLite), register one runner with a shared secret through
`forgejo-cli actions register` and one through the API for the UUID and
token mode, and run the role with a connection of each mode. The side
effect pushes a workflow whose first job uses a service container, a
`docker://` action, a Dockerfile action of the repository and the cache
proxy, and whose second job runs on the token connection; verify waits for
both jobs to succeed, checks the configuration (no secret or token, the
UUID derived from the secret), the files, the runner container and, with
`podman`, the user namespaces, and runs the role with invalid connections,
labels and extra configuration, which fail before any change.

The molecule instance is a rootless container itself and maps 65536 IDs,
so the scenarios set `forgejo_runner_subid_start`,
`forgejo_runner_subid_count` and `forgejo_runner_userns_size` to a range
inside them. The test instance listens on an address of its own on `lo`
(`192.0.2.10`), which the runner on the host network and the jobs behind
pasta or the Docker bridges reach the way they reach an instance on
another host. Prepare also mounts tmpfs file systems on the container
storage and on `/var/tmp`, where Podman builds the Dockerfile actions: the
overlay root file system of the test container takes neither image layers
nor the overlay over the build context.

## Notes

### Registration

`marcstraube.server.forgejo` registers each runner of
`forgejo_actions_runners` on the Forgejo host with
`forgejo forgejo-cli actions register --secret`. The runner role takes the
same secret: Forgejo identifies the runner by the UUID made of the bytes of
the first 16 characters of the secret and checks the whole secret as its
token, so the role derives the UUID the same way and the runner connects
without a registration token. Register the runner on the Forgejo host
first; a runner that cannot declare itself at the start exits, and systemd
restarts it every 10 seconds until it can. After a start the role waits
for the runner to declare itself on every connection (up to
`forgejo_runner_service_start_timeout`) and, in every run, for the unit to
stay up without a restart for 15 seconds; otherwise the run fails with the
end of the runner journal. The runner logs the declaration at level
`info`, so the role waits for it only with `log.level` `info` (default),
`debug` or `trace` in `forgejo_runner_config_extra`; with a higher level
only the 15-second check remains. A Forgejo instance too old for Declare
makes the runner log a warning instead, which the role counts as well.

For an instance the collection does not manage, register a runner in the
Forgejo UI (site administration, organization or repository settings,
Actions, Runners) or through the API
(`POST /api/v1/admin/actions/runners`, `/orgs/{org}/actions/runners`,
`/repos/{owner}/{repo}/actions/runners`), which returns UUID and token.
The deprecated `forgejo-runner register` and `create-runner-file` commands
and their `.runner` file are not used.

### User Namespaces (Podman)

Every job, step and service container gets its own user namespace from the
subordinate ID range of `forgejo-runner` (`userns = "auto"` in
`~forgejo-runner/.config/containers/containers.conf`), so a process that
escapes one container holds no IDs of another. Podman sizes such a
namespace from the image: the highest user or group ID it uses, at least
1024 and at most 65536. The runner container takes
`forgejo_runner_userns_size` IDs; without a size a keep-id namespace would
take the whole range and every job would fail with "not enough unused IDs
in user namespace". The default range of 1048576 IDs holds the runner and
15 namespaces of the largest size at a time. Raise
`forgejo_runner_subid_count` for a higher capacity or jobs with many
service containers. The range must not overlap the ranges of other users
in `/etc/subuid` and `/etc/subgid`; a changed range makes Podman migrate the
containers of the user and restarts the runner.

The same file sets the `nftables` firewall driver of netavark for the
user: Podman sets up the job networks inside the rootless network
namespace of the user, where the `firewalld` driver, which
`marcstraube.common.podman` configures system-wide for the containers of
root, cannot reach the system D-Bus. The role installs `nftables` for it.

### Network Isolation

The role does not manage the firewall. Rules of
[`marcstraube.common.firewalld`](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/firewalld/README.md)
(`firewalld_nftables_tables`) keep the jobs away from private networks and
leave them the Forgejo instance, the DNS resolvers and the internet. List
the resolvers of the host (`/etc/resolv.conf`, `127.0.0.53` with
systemd-resolved) explicitly: the jobs resolve names through them, and a
drop of private ranges would cut them off. Give the cache proxy a fixed
port (`forgejo_runner_cache_proxy_port`) and allow it, and the internal
cache server one (`cache.port` in `forgejo_runner_config_extra`) when the
runner reaches it through a private address.

With `podman` the containers of the runner user reach the network through
pasta, a process of that user, so an output chain matching the user covers
the runner and all jobs:

```yaml
firewalld_nftables_tables:
  - name: 'forgejo_runner'
    family: 'inet'
    chains:
      - name: 'output'
        hook: 'output'
        priority: 0
        rules:
          - 'meta skuid != "forgejo-runner" accept'
          # Forgejo instance and DNS resolvers of the host
          - 'ip daddr { 192.0.2.10, 192.0.2.53, 127.0.0.53 } accept'
          # Cache proxy and cache server of the runner
          - 'fib daddr type local tcp dport { 40001, 40002 } accept'
          - 'ip daddr { 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16 } drop'
          - 'ip6 daddr { ::1, fc00::/7, fe80::/10 } drop'
```

With `docker` the job containers sit behind the Docker bridges: an input
chain keeps them away from the host, a forward chain from the network.
Docker's embedded DNS server answers inside the container and is not
affected:

```yaml
firewalld_nftables_tables:
  - name: 'forgejo_runner'
    family: 'inet'
    chains:
      - name: 'input'
        hook: 'input'
        priority: 0
        rules:
          - 'iifname != "docker0" iifname != "br-*" accept'
          # Cache proxy of the runner; a Forgejo instance on this host
          - 'tcp dport { 40001 } accept'
          - 'fib daddr type local drop'
      - name: 'forward'
        hook: 'forward'
        priority: 0
        rules:
          - 'iifname != "docker0" iifname != "br-*" accept'
          # Forgejo instance and DNS resolvers
          - 'ip daddr { 192.0.2.10, 192.0.2.53 } accept'
          - 'ip daddr { 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16 } drop'
          - 'ip6 daddr { fc00::/7, fe80::/10 } drop'
```

The runner itself needs no port open to the outside; keep the ports of
the cache proxy and the cache server closed there.

### Images of the Jobs

Job, service and action images stay in the storage of the engine after a
job: with `podman` below `~forgejo-runner/.local/share/containers`, with
`docker` in the Docker data directory. With `podman` the prune timer of
`marcstraube.common.podman` covers only the containers of root; prune the
storage of the runner user by hand or with a timer of your own
(`podman system prune --all` as `forgejo-runner`, with
`XDG_RUNTIME_DIR=/run/user/<uid>`). With `docker` the prune timer of
`marcstraube.common.docker` (`docker_prune_enabled`) covers it.

## References

Related roles:

- [marcstraube.server.forgejo](https://github.com/marcstraube/ansible-collection-server/blob/main/roles/forgejo/README.md)
  — Forgejo, registers the runners of `forgejo_actions_runners`
- [marcstraube.common.podman](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/podman/README.md)
  — Podman, prerequisite of the `podman` backend
- [marcstraube.common.docker](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/docker/README.md)
  — Docker, prerequisite of the `docker` backend
- [marcstraube.common.firewalld](https://github.com/marcstraube/ansible-collection-common/blob/main/roles/firewalld/README.md)
  — firewall rules for the network isolation

External:

- [Forgejo Runner installation guide](https://forgejo.org/docs/latest/admin/actions/runner-installation/)
- [Forgejo Actions security](https://forgejo.org/docs/latest/admin/actions/security/)
- [Forgejo Runner source and releases](https://code.forgejo.org/forgejo/runner)
- [containers.conf(5): userns](https://github.com/containers/container-libs/blob/main/common/docs/containers.conf.5.md)

## License

MIT

## Author

Marc Straube
