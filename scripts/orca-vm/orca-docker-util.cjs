#!/usr/bin/env node
'use strict';

// Small JSON / known_hosts helper for the local-docker-ssh Orca environment recipe.
const fs = require('fs');
const path = require('path');

function die(message) {
  console.error('[orca-docker] ' + message);
  process.exit(1);
}

function readJsonFile(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return {};
    die(`cannot read ${file}: ${err.message}`);
  }
}

function writeJsonFile(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, file);
}

const [cmd, ...args] = process.argv.slice(2);

switch (cmd) {
  case 'payload-get': {
    const key = args[0] || '';
    let raw = '';
    try {
      raw = fs.readFileSync(0, 'utf8').trim();
    } catch {
      raw = '';
    }
    if (!raw) process.exit(0);
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      die('invalid JSON payload on stdin');
    }
    const value = key
      .split('.')
      .reduce((obj, part) => (obj && typeof obj === 'object' ? obj[part] : undefined), data);
    if (value !== undefined && value !== null && value !== '') {
      process.stdout.write(typeof value === 'string' ? value : JSON.stringify(value));
    }
    break;
  }

  case 'state-get': {
    const [file, key] = args;
    const data = readJsonFile(file);
    const value = (key || '')
      .split('.')
      .reduce((obj, part) => (obj && typeof obj === 'object' ? obj[part] : undefined), data);
    if (value !== undefined && value !== null && value !== '') {
      process.stdout.write(typeof value === 'string' ? value : JSON.stringify(value));
    }
    break;
  }

  case 'state-set': {
    const [file, ...pairs] = args;
    const data = readJsonFile(file);
    for (const pair of pairs) {
      const index = pair.indexOf('=');
      if (index <= 0) die(`invalid key=value pair: ${pair}`);
      data[pair.slice(0, index)] = pair.slice(index + 1);
    }
    writeJsonFile(file, data);
    break;
  }

  case 'state-dump': {
    const [file] = args;
    process.stdout.write(JSON.stringify(readJsonFile(file)) + '\n');
    break;
  }

  case 'knownhosts-upsert': {
    const [file, endpoint, keyLine] = args;
    if (!file || !endpoint || !keyLine) {
      die('knownhosts-upsert requires <file> <endpoint> <keyline>');
    }
    let lines = [];
    try {
      lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
    lines = lines.filter((line) => {
      const trimmed = line.trim();
      return trimmed !== '' && trimmed.split(/\s+/)[0] !== endpoint;
    });
    lines.push(`${endpoint} ${keyLine.trim()}`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, lines.join('\n') + '\n', 'utf8');
    fs.renameSync(tmp, file);
    break;
  }

  case 'knownhosts-remove': {
    const [file, endpoint, blob] = args;
    if (!file || !endpoint || !blob) {
      die('knownhosts-remove requires <file> <endpoint> <blob>');
    }
    let raw;
    try {
      raw = fs.readFileSync(file, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') process.exit(0);
      throw err;
    }
    const kept = raw.split(/\r?\n/).filter((line) => {
      const trimmed = line.trim();
      if (trimmed === '') return false;
      const parts = trimmed.split(/\s+/);
      return !(parts[0] === endpoint && parts.includes(blob));
    });
    const tmp = `${file}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, kept.length ? kept.join('\n') + '\n' : '', 'utf8');
    fs.renameSync(tmp, file);
    break;
  }

  case 'emit-result': {
    const [host, port, username, identityFile, projectRoot, label, resourceId, hostKey] = args;
    const result = {
      schemaVersion: 1,
      connection: {
        type: 'ssh',
        projectRoot,
        target: {
          label,
          host,
          port: Number(port),
          username,
          identityFile,
          identitiesOnly: true,
        },
      },
      userData: {
        provider: 'docker',
        resourceId,
        endpoint: `[${host}]:${port}`,
        hostKey,
      },
    };
    process.stdout.write(JSON.stringify(result) + '\n');
    break;
  }

  default:
    die(`unknown command: ${cmd || '(none)'}`);
}
