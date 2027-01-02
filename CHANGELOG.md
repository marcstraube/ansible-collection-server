# Changelog

All notable changes to this collection will be documented in this file.

## 1.2.1 (2027-01-02)

<!-- Release notes generated using configuration in .github/release.yml at main -->

## What's Changed
### Bug Fixes
* fix(nginx): pass check runs with sites that are not deployed yet by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/348
* fix(postgresql): pass check runs on a host without PostgreSQL by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/356
* fix(wazuh_server): apply the Wazuh API role mapping to dashboard users by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/358


**Full Changelog**: https://github.com/marcstraube/ansible-collection-server/compare/v1.2.0...v1.2.1

## 1.2.0 (2026-12-04)

<!-- Release notes generated using configuration in .github/release.yml at main -->

## What's Changed
### Features
* feat(postfixadmin): add a PostfixAdmin role by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/159
* feat(valkey): add a Valkey role by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/160
* feat(mail_autoconfig): add a mail client autoconfiguration role by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/161
* feat(nginx): manage the SELinux booleans of httpd_t like the apache role by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/162
* feat(apache,nginx): label directories the web applications write to by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/163
* feat(postfixadmin): support a dedicated PHP-FPM pool by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/168
* feat(dovecot): add a Dovecot 2.4 role by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/170
* feat(postfix): add a Postfix role by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/172
* feat(apache,nginx): switch HTTP/2 globally and per site by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/173
* feat(rspamd): add an rspamd role by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/174
* feat(roundcube): add a Roundcube role by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/176
* feat(sogo): add a SOGo role by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/186
* feat: add a mail server playbook by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/195
* feat(postfixadmin): take the setup password in plain text by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/201
* feat(nginx): obtain the first certificate with the webroot authenticator by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/208
* feat(rspamd): enforce the DMARC policy of the sender domain by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/238
* fix(dovecot): keep inherited mail root files out of the audit log by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/239
* feat(mail): support DANE with a kept certificate key by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/241
* feat(mail_discovery): publish an MTA-STS policy and the TLS-RPT record by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/243
* feat(nginx): test the complete configuration before a reload by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/249
* feat(apache): test the configuration after the vhost pass that follows certbot by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/251
* feat: follow the web root of the platform and quiet the nginx types hash by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/255
* fix(mail): AppArmor rules, DKIM key location and DNS address check by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/261
* feat(postfix): hide the client address webmail software adds to submitted mail by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/263
* feat(dovecot): add master users for the Sieve administrator of SOGo by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/270
* feat(mail_discovery): add CalDAV and CardDAV discovery by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/275
* feat(dovecot): subscribe mailboxes created during delivery by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/276
* feat(activepieces): let running flows finish when the service stops by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/283
* feat(postfix): print and check the SPF record of the host name by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/289
* feat(postfix): set the DNSBL thresholds of postscreen by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/293
* feat(postfix): write the original recipient of an alias to X-Original-To by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/294
### Bug Fixes
* fix(rspamd): do not fail on a host with the role disabled when imported by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/185
* fix(postfix): create the data directory before the password file by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/191
* test(roundcube): expect the release of the role default in verify by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/203
* fix(postfix,dovecot): run the file checks only with the role tags by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/207
* fix(certbot): skip units that do not exist yet at the issuance by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/210
* fix(certbot): create the log directory with mode 0700 by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/214
* fix(postfixadmin,roundcube): add the application rules to the php-fpm AppArmor profile by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/215
* fix(dovecot): add the rules Dovecot 2.4 needs to the AppArmor profiles by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/219
* fix(dovecot): let the sendmail child profile run Postfix' sendmail by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/222
* feat(mail): offer only AEAD cipher suites on the client ports by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/235
* fix(certbot): keep the key options of a certificate at renewal by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/242
* fix(sogo): build and start SOGo with gnustep-make 2.9.4 and gnustep-base 1.32.0 on Arch Linux by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/272
* fix(mail): remove the Sieve administrator of SOGo and the dovecot master users by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/274
* fix(sogo): write the folder names of filters as UTF-8 by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/281
* fix(n8n): drop the environment variables that n8n no longer reads by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/284
* fix(dovecot): let the spam training run under AppArmor by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/287
* test(mail_server): reset the database condition of the clamd socket unit by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/296
### Code Refactoring
* refactor(mail_discovery): rename the mail_autoconfig role by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/234
### Documentation
* docs(dovecot): describe the post hook of certbot instead of the deploy hook by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/182
* docs(mail_discovery): answer / and favicon.ico in the nginx example by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/290
* docs(sogo): answer paths outside SOGo with 404 in the nginx example by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/291


**Full Changelog**: https://github.com/marcstraube/ansible-collection-server/compare/v1.1.5...v1.2.0

## 1.1.5 (2026-11-28)

<!-- Release notes generated using configuration in .github/release.yml at main -->

## What's Changed
### Bug Fixes
* fix(nginx): check nginx.conf next to the real file by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/230
* fix(certbot): pass a non-default certbot_config_dir to certbot by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/236
* fix(nginx): keep the stream configuration out of the http block by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/247


**Full Changelog**: https://github.com/marcstraube/ansible-collection-server/compare/v1.1.4...v1.1.5

## 1.1.4 (2026-11-19)

<!-- Release notes generated using configuration in .github/release.yml at main -->

## What's Changed
### Bug Fixes
* fix(certbot): reload the services once per renewal run by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/177


**Full Changelog**: https://github.com/marcstraube/ansible-collection-server/compare/v1.1.3...v1.1.4

## 1.1.3 (2026-11-12)

<!-- Release notes generated using configuration in .github/release.yml at main -->

## What's Changed
### Bug Fixes
* fix(n8n,activepieces): delegate the cgroup to rootless podman by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/155


**Full Changelog**: https://github.com/marcstraube/ansible-collection-server/compare/v1.1.2...v1.1.3

## 1.1.2 (2026-11-12)

<!-- Release notes generated using configuration in .github/release.yml at main -->

## What's Changed
### Bug Fixes
* fix(certbot): fail on EL 10 while the EPEL packages are not installable by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/148


**Full Changelog**: https://github.com/marcstraube/ansible-collection-server/compare/v1.1.1...v1.1.2

## 1.1.1 (2026-11-11)

<!-- Release notes generated using configuration in .github/release.yml at main -->

## What's Changed
### Bug Fixes
* fix(wazuh_server): remove plugin index replicas on a single node by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/138
* fix(wazuh_server): keep indexer config mode across an update by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/141


**Full Changelog**: https://github.com/marcstraube/ansible-collection-server/compare/v1.1.0...v1.1.1

## 1.1.0 (2026-11-09)

<!-- Release notes generated using configuration in .github/release.yml at main -->

## What's Changed
### Features
* feat(apache): allow raising the open file limit of the service by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/4
* feat(apache): allow setting ServerLimit for the event and worker MPM by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/7
* feat(apache): bind virtual hosts to a specific address by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/35
* feat(apache): support mod_remoteip behind a reverse proxy by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/36
* feat(apache): give HTTP vhosts their own PHP-FPM handler by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/37
* feat(wazuh_server): add Wazuh all-in-one server role by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/43
* feat(apache): add document_root_policy for vhost document roots by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/58
* feat(wazuh_server): manage the dashboard's agent enrollment address by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/64
* feat(wazuh_server): require authentication for agent enrollment by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/69
* feat(postgresql): add a targeted package update by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/71
* feat(nginx): add a targeted package update by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/72
* feat(apache): add a targeted package update by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/73
* feat(wazuh_server): support an outbound HTTP proxy for the manager by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/83
* feat(wazuh_server): configure indexer snapshots by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/85
* feat(n8n): remove superseded container images after an update by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/86
* feat(mariadb): add a MariaDB role by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/87
* feat(n8n): document and test the editor under a URL path prefix by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/88
* feat(n8n): add a scheduled backup by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/92
* feat(activepieces): add an Activepieces role by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/96
* feat(mariadb): run the backup from a systemd timer and add a restore by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/106
* feat(postgresql): run the backup from a systemd timer, rotate by count and add a restore by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/107
* feat(wazuh_server): update Wazuh in the upstream order by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/131
### Bug Fixes
* fix(wazuh_server): make check mode runs pass by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/66
* fix(nginx): ignore a missing rpm epoch in the version report by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/80
* fix(wazuh_server): connect the manager to the configured indexer address by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/101
* fix(nginx): keep the site port in redirects and label site ports for SELinux by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/103
* fix(n8n): detect the PostgreSQL unit, deprecate the firewall tasks and remove MySQL by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/105
* fix(wazuh_server): lock the Wazuh packages against system upgrades by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/114
* fix(nginx): extend the SELinux setup to Authentik and stream, add http2 to the default site by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/117
* fix(postgresql): connect on the configured port and socket, rename the globals dump by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/118
* fix(wazuh_server): connect the manager to the indexer, make the dashboard session configurable by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/122
* fix(apache): start Apache after network-online.target by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/127

## New Contributors
* @dependabot[bot] made their first contribution in https://github.com/marcstraube/ansible-collection-server/pull/81

**Full Changelog**: https://github.com/marcstraube/ansible-collection-server/compare/v1.0.3...v1.1.0

## 1.0.3 (2026-11-05)

<!-- Release notes generated using configuration in .github/release.yml at main -->

## What's Changed
### Bug Fixes
* fix(apache): neutralize the package ssl.conf instead of deleting it by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/109


**Full Changelog**: https://github.com/marcstraube/ansible-collection-server/compare/v1.0.2...v1.0.3

## 1.0.2 (2026-10-23)

<!-- Release notes generated using configuration in .github/release.yml at main -->

## What's Changed
### Bug Fixes
* fix(apache): test the configuration after vhosts are pruned by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/30
* fix(apache): label additional listen ports for SELinux by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/33


**Full Changelog**: https://github.com/marcstraube/ansible-collection-server/compare/v1.0.1...v1.0.2

## 1.0.1 (2026-10-22)

<!-- Release notes generated using configuration in .github/release.yml at main -->

## What's Changed
### Bug Fixes
* fix(apache): skip the reload right after a restart in the same handler run by @marcstraube in https://github.com/marcstraube/ansible-collection-server/pull/9


**Full Changelog**: https://github.com/marcstraube/ansible-collection-server/compare/v1.0.0...v1.0.1

## [1.0.0] - 2026-10-20

### Summary

Initial public release of the `marcstraube.server` collection.

Ansible roles for self-hosted server infrastructure supporting Arch Linux,
Debian Trixie, and Rocky Linux 9/10, built on `marcstraube.common`.

### Roles

- **apache** - Apache HTTP Server with MPM selection, HTTP/2, and PHP-FPM
- **certbot** - Let's Encrypt certificates with webroot, standalone, and DNS-01
- **n8n** - n8n workflow automation as a rootless Podman container
- **nginx** - Nginx web server, reverse proxy, and stream proxy
- **postgresql** - PostgreSQL server with TLS and the PGDG repository option

### Playbooks

- **web_server** - nginx or apache with certbot
- **database_server** - pki and postgresql
- **n8n** - podman, postgresql, pki, n8n, and nginx
