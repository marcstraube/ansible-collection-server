// Managed by Ansible (marcstraube.server.foundryvtt).
//
// Writes Config/options.json and Config/admin.txt of one Foundry Virtual
// Tabletop instance. The role runs it as the instance user (runuser), so a
// link the instance user placed in its data directory gives no access
// beyond that user's own.
//
// Input on stdin, JSON: dataDir, options (keys the role sets), check
// (report only, write nothing) and, to manage admin.txt, adminHash (its
// content, computed by the role as root: the password never reaches this
// process) with expectedSalt (the salt of the hash, null for the built-in
// one). admin.txt is written only while options.json holds expectedSalt.
// Output on stdout, JSON: salt (passwordSalt after the merge, null when
// unset), config_created, options_changed, admin_changed, mode_changed,
// changed_keys and, on failure, error with exit code 1. The output never
// contains the hash.
//
// With links in the input (entries with name and path) it links the shared
// directories into Data instead: Data/<name> -> path, name a relative path
// whose missing folders are created. Output: data_created, links_changed,
// changed_links, created_dirs and conflicts (paths in the way, shared
// directories the instance user cannot read), which the role reports after
// the services; error only for an unexpected failure.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Files and directories of the instance only; a umask of the login
// environment (pam_umask) changes nothing
process.umask(0o077);

// Key order does not matter for a comparison of JSON values
function canonical(value) {
  if (Array.isArray(value)) {
    return value.map(canonical);
  }
  if (value !== null && typeof value === 'object') {
    return Object.keys(value).sort().reduce((result, key) => {
      result[key] = canonical(value[key]);
      return result;
    }, {});
  }
  return value;
}

function sameValue(a, b) {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

// lstat that reports a missing path as null
function lstat(file) {
  try {
    return fs.lstatSync(file);
  } catch (error) {
    if (error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

function regularFile(file) {
  const stat = lstat(file);
  if (stat && !stat.isFile()) {
    throw new Error(`${file} is not a regular file (a link or another type); the role leaves it untouched.`);
  }
  return stat;
}

// A new file next to the old one, renamed over it: the rename replaces the
// entry itself and never follows a link
function replaceFile(file, content) {
  const temporary = `${file}.ansible-${process.pid}`;
  fs.writeFileSync(temporary, content, { mode: 0o600, flag: 'wx' });
  fs.renameSync(temporary, file);
}

function configure(request, result) {
  const configDir = path.join(request.dataDir, 'Config');
  const configStat = lstat(configDir);
  if (configStat && !configStat.isDirectory()) {
    throw new Error(`${configDir} is not a directory (a link or another type); the role leaves it untouched.`);
  }
  if (!configStat) {
    result.config_created = true;
    if (!request.check) {
      fs.mkdirSync(configDir, { mode: 0o750 });
      fs.chmodSync(configDir, 0o750);
    }
  } else if ((configStat.mode & 0o777) !== 0o750) {
    result.mode_changed = true;
    if (!request.check) {
      fs.chmodSync(configDir, 0o750);
    }
  }

  // options.json: the role's keys over the current content
  const optionsFile = path.join(configDir, 'options.json');
  const optionsStat = regularFile(optionsFile);
  let current = {};
  if (optionsStat) {
    try {
      current = JSON.parse(fs.readFileSync(optionsFile, 'utf8'));
    } catch (error) {
      if (error.code) {
        throw error;
      }
      throw new Error(`${optionsFile} is not valid JSON; the role leaves it untouched. Fix or remove the file.`);
    }
    if (current === null || typeof current !== 'object' || Array.isArray(current)) {
      throw new Error(`${optionsFile} does not hold a JSON object; the role leaves it untouched. Fix or remove the file.`);
    }
  }
  // passwordSalt stays when the role sets none; null or an empty string
  // means the built-in salt, as in dist/core/auth.mjs (getSalt)
  const merged = { ...current, ...request.options };
  result.salt = typeof merged.passwordSalt === 'string' && merged.passwordSalt.length > 0
    ? merged.passwordSalt
    : null;
  if (request.adminHash !== undefined && result.salt !== request.expectedSalt) {
    throw new Error(`passwordSalt in ${optionsFile} changed during the run; the role leaves admin.txt untouched. `
      + 'Run the role again.');
  }
  result.changed_keys = Object.keys(request.options).filter((key) => !sameValue(current[key], request.options[key]));
  if (!optionsStat || result.changed_keys.length > 0) {
    result.options_changed = true;
    if (!request.check) {
      // The format Foundry Virtual Tabletop writes itself
      replaceFile(optionsFile, JSON.stringify(merged, null, 2));
    }
  } else if ((optionsStat.mode & 0o777) !== 0o600) {
    result.mode_changed = true;
    if (!request.check) {
      fs.chmodSync(optionsFile, 0o600);
    }
  }

  if (request.adminHash === undefined) {
    return;
  }

  // admin.txt: the hash as given, without a trailing newline
  const hash = request.adminHash;
  const adminFile = path.join(configDir, 'admin.txt');
  const adminStat = regularFile(adminFile);
  if (!adminStat || fs.readFileSync(adminFile, 'utf8') !== hash) {
    result.admin_changed = true;
    if (!request.check) {
      replaceFile(adminFile, hash);
    }
  } else if ((adminStat.mode & 0o777) !== 0o600) {
    result.mode_changed = true;
    if (!request.check) {
      fs.chmodSync(adminFile, 0o600);
    }
  }
}

// Data/<name> -> path for every shared directory; name is a relative path
// of up to four components. A missing Data, and a missing folder on the way
// to a link, is created as Foundry Virtual Tabletop creates its folders; a
// link with another target is replaced by rename; a file or directory in
// the way, and a link or file in place of a folder on the way, stays as it
// is: nothing is moved or deleted.
function link(request, result) {
  const dataDir = path.join(request.dataDir, 'Data');
  const dataStat = lstat(dataDir);
  if (dataStat && !dataStat.isDirectory()) {
    result.conflicts.push(`${dataDir} is not a directory (a link or another type); the role links no shared `
      + 'directory into it.');
    return;
  }
  if (!dataStat) {
    result.data_created = true;
    if (!request.check) {
      fs.mkdirSync(dataDir, { mode: 0o750 });
      fs.chmodSync(dataDir, 0o750);
    }
  }
  for (const entry of request.links) {
    // As the instance user: every parent needs execute, the directory read
    // and execute for others. A missing directory in check mode is created
    // by the run.
    try {
      fs.accessSync(entry.path, fs.constants.R_OK | fs.constants.X_OK);
    } catch (error) {
      if (error.code !== 'ENOENT' || !request.check) {
        result.conflicts.push(`the instance user cannot read the shared directory ${entry.path} (${error.code}); `
          + 'it needs read and execute for others (o+rx), every parent execute for others (o+x).');
      }
    }
    // The folders on the way to the link: all existing ones are checked
    // before a missing one is created, so a conflict changes nothing. A
    // link there would place the link of the role outside Data.
    const components = entry.name.split('/');
    const missing = [];
    let parent = dataDir;
    let blocked = false;
    for (const component of components.slice(0, -1)) {
      parent = path.join(parent, component);
      const parentStat = missing.length > 0 ? null : lstat(parent);
      if (!parentStat) {
        missing.push(parent);
      } else if (!parentStat.isDirectory()) {
        result.conflicts.push(`${parent} is ${parentStat.isSymbolicLink() ? 'a link' : 'a file'}, not a folder; `
          + `the role links no shared directory below it (${entry.name} -> ${entry.path}) and moves and deletes `
          + 'nothing. Move or rename it, then run the role again.');
        blocked = true;
        break;
      }
    }
    if (blocked) {
      continue;
    }
    const file = path.join(dataDir, entry.name);
    const stat = missing.length > 0 ? null : lstat(file);
    if (stat && !stat.isSymbolicLink()) {
      result.conflicts.push(`${file} is a ${stat.isDirectory() ? 'directory' : 'file'}, not a link to the shared `
        + `directory ${entry.path}; the role moves and deletes nothing. Move its content to ${entry.path} or `
        + 'rename it, then run the role again.');
      continue;
    }
    if (stat && fs.readlinkSync(file) === entry.path) {
      continue;
    }
    result.links_changed = true;
    result.changed_links.push(entry.name);
    result.created_dirs.push(...missing);
    if (!request.check) {
      // The mode of the folders Foundry Virtual Tabletop creates in Data
      // (UMask=0027 of the service)
      for (const dir of missing) {
        fs.mkdirSync(dir, { mode: 0o750 });
        fs.chmodSync(dir, 0o750);
      }
      // A new link next to the old one in the same folder, renamed over
      // it; the name starts with a dot, which no component of a shared
      // directory name does
      const temporary = path.join(path.dirname(file), `.${path.basename(file)}.ansible-${process.pid}`);
      fs.symlinkSync(entry.path, temporary);
      try {
        fs.renameSync(temporary, file);
      } catch (error) {
        // No temporary link stays behind
        fs.rmSync(temporary, { force: true });
        throw error;
      }
    }
  }
}

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  input += chunk;
});
process.stdin.on('end', () => {
  let request;
  let result = {};
  try {
    request = JSON.parse(input);
  } catch {
    // The message of JSON.parse quotes the input, which holds the hash
    result.error = 'The input is not valid JSON.';
  }
  if (request && request.links !== undefined) {
    result = {
      data_created: false,
      links_changed: false,
      changed_links: [],
      created_dirs: [],
      conflicts: [],
    };
  } else if (request) {
    result = {
      salt: null,
      config_created: false,
      options_changed: false,
      admin_changed: false,
      mode_changed: false,
      changed_keys: [],
    };
  }
  if (request) {
    try {
      if (request.links !== undefined) {
        link(request, result);
      } else {
        configure(request, result);
      }
    } catch (error) {
      if (!error.code) {
        result.error = error.message;
      } else if (request.links !== undefined) {
        result.error = `${error.message} (linking the shared directories into Data failed; the instance user `
          + 'must own Data)';
      } else {
        result.error = `${error.message} (the instance user must own the data directory and everything in it)`;
      }
    }
  }
  process.stdout.write(JSON.stringify(result));
  if (result.error) {
    process.exitCode = 1;
  }
});
