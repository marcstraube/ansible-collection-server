// Stub of the Foundry Virtual Tabletop release for the molecule tests. Like
// the real server it reads Config/options.json below --dataPath, creates
// Data and Logs there and listens on the port of options.json. It answers
// every request with its version, data path, port and arguments as JSON.
'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
const version = `${pkg.release.generation}.${pkg.release.build}`;
const arg = process.argv.find((a) => a.startsWith('--dataPath='));
if (!arg) {
  console.error('--dataPath is missing');
  process.exit(1);
}
const dataPath = arg.slice('--dataPath='.length);
const options = JSON.parse(fs.readFileSync(path.join(dataPath, 'Config', 'options.json'), 'utf8'));

// Writes into the data directory, as the real server does: it creates
// these folders of Data and writes a README.txt into each on every start
for (const dir of ['Data', 'Logs']) {
  fs.mkdirSync(path.join(dataPath, dir), { recursive: true });
}
for (const dir of ['systems', 'modules', 'worlds', 'assets']) {
  fs.mkdirSync(path.join(dataPath, 'Data', dir), { recursive: true });
  fs.writeFileSync(path.join(dataPath, 'Data', dir, 'README.txt'), dir);
}
fs.writeFileSync(path.join(dataPath, 'Data', 'stub-started'), version);

http.createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ version, dataPath, port: options.port, args: process.argv.slice(2) }));
}).listen(options.port, () => {
  console.log(`Foundry VTT stub ${version} listening on ${options.port}`);
});
