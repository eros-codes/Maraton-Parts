#!/usr/bin/env node
// Reads and changes one line of a KEY=value file, for deploy/maraton.
//
//   envfile.js get   <file> KEY   prints the value (nothing if it is missing)
//   envfile.js set   <file> KEY   sets it to what arrives on stdin - never an
//                                 argument, which every user can see in `ps`
//   envfile.js unset <file> KEY   removes the line
//   envfile.js lint  <file>       lines systemd and bash would read differently
//
// The file is read by systemd (EnvironmentFile) and by bash (`. file`), so a
// value with a space, a quote or a $ is written in single quotes, the one
// form both take literally. It is replaced in one step, keeping its owner
// and mode.
const fs = require('node:fs');

const [command, file, key] = process.argv.slice(2);
const stop = (message) => {
  console.error(message);
  process.exit(2);
};
if (!command || !file) stop('usage: envfile.js get|set|unset|lint <file> [KEY]');

const text = fs.readFileSync(file, 'utf8');
const PLAIN = /^[A-Za-z0-9_@%+=:,./?&~-]*$/;
// & and ? and ~ are special to bash when unquoted.
const needsQuotes = (value) => !PLAIN.test(value) || /[&?~]/.test(value);

function write(next) {
  const { mode, uid, gid } = fs.statSync(file);
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, next, { mode: 0o600 });
  fs.chownSync(temporary, uid, gid);
  fs.chmodSync(temporary, mode & 0o777);
  fs.renameSync(temporary, file);
}

if (command === 'lint') {
  const bad = [];
  text.split('\n').forEach((line, index) => {
    if (/\r$/.test(line)) bad.push(`line ${index + 1}: Windows line ending`);
    const [, name, value] = /^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*?)\s*$/.exec(line) || [];
    if (name) {
      const quoted = /^'[^']*'$/.test(value) || /^"[^"$`\\]*"$/.test(value);
      if (!quoted && needsQuotes(value)) bad.push(`line ${index + 1}: put the value of ${name} in single quotes: ${name}='...'`);
    } else if (line.trim() && !line.trim().startsWith('#')) {
      bad.push(`line ${index + 1}: not a KEY=value line`);
    }
  });
  if (bad.length) stop(bad.join('\n'));
  process.exit(0);
}

if (!/^[A-Z][A-Z0-9_]*$/.test(key || '')) stop(`not a setting's name: ${key}`);
const line = new RegExp(`^${key}=.*$`, 'm');

if (command === 'get') {
  // The last one wins, as it does for systemd and bash.
  const all = [...text.matchAll(new RegExp(`^${key}=(.*)$`, 'gm'))];
  const value = all.length ? all[all.length - 1][1].trim() : '';
  process.stdout.write(value.replace(/^(['"])(.*)\1$/, '$2'));
} else if (command === 'unset') {
  write(text.replace(new RegExp(`^${key}=.*\\n?`, 'gm'), ''));
} else if (command === 'set') {
  const value = fs.readFileSync(0, 'utf8').replace(/\r?\n$/, '');
  if (/[\r\n']/.test(value)) stop(`${key}: a value cannot hold a line break or a single quote`);
  const written = `${key}=${needsQuotes(value) ? `'${value}'` : value}`;
  if (line.test(text)) {
    // One line stays, the first; repeated ones would otherwise win over it.
    let first = true;
    write(
      text.replace(new RegExp(`^${key}=.*(\\n|$)`, 'gm'), (_, end) => {
        if (!first) return '';
        first = false;
        return `${written}${end}`;
      }),
    );
  } else {
    write(`${text}${text && !text.endsWith('\n') ? '\n' : ''}${written}\n`);
  }
} else {
  stop(`unknown command: ${command}`);
}
