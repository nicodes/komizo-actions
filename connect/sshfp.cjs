'use strict';
const {spawnSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const {isIP} = require('node:net');

const MAX_BYTES = 65536;
const TIMEOUT_MS = 10000;
const ALGORITHMS = new Map([
  ['ssh-rsa', '1'],
  ['ecdsa-sha2-nistp256', '3'],
  ['ecdsa-sha2-nistp384', '3'],
  ['ecdsa-sha2-nistp521', '3'],
  ['ssh-ed25519', '4'],
]);

class HostVerificationError extends Error {}

async function dnsFingerprints(name, request) {
  // Authenticate the connection to the validating resolver. The runner's
  // default DNS resolver is used for address resolution, not for trusting AD.
  const url = new URL('https://dns.google/resolve');
  url.search = new URLSearchParams({name: name + '.', type: '44', cd: '0'}).toString();
  let result;
  try {
    const response = await request(url, {redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS)});
    if (!response.ok || !response.body) throw new Error('DNS lookup failed');
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.byteLength;
      if (size > MAX_BYTES) throw new Error('DNS answer exceeded its bound');
      chunks.push(chunk);
    }
    result = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HostVerificationError('Could not read SSHFP from the validating DNS resolver.');
  }
  if (result?.Status !== 0 || result.AD !== true || result.CD === true) {
    throw new HostVerificationError('A DNSSEC-validated SSHFP answer is required.');
  }
  const records = result.Answer ?? [];
  if (!Array.isArray(records)) throw new HostVerificationError('The validating resolver returned an invalid SSHFP answer.');
  const fingerprints = new Set();
  for (const record of records) {
    if (record?.type !== 44 || typeof record.name !== 'string' ||
        record.name.toLowerCase() !== name + '.' || typeof record.data !== 'string') continue;
    const match = /^([134])\s+2\s+([a-f0-9]{64})$/i.exec(record.data);
    if (match) fingerprints.add(`${match[1]}:${match[2].toLowerCase()}`);
  }
  if (!fingerprints.size) throw new HostVerificationError('The hostname has no supported SHA-256 SSHFP record.');
  return fingerprints;
}

async function verifiedPins(host, port, lookup, {request = fetch, scan = spawnSync} = {}) {
  const name = host.toLowerCase().replace(/\.$/, '');
  const labels = name.split('.');
  if (isIP(name) || labels.length < 2 || labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) {
    throw new HostVerificationError('DNSSEC SSH verification requires a fully qualified hostname. Supply verified pins for an IP address.');
  }
  const fingerprints = await dnsFingerprints(name, request);
  // Keyscan supplies candidates. Only exact matches to the authenticated
  // fingerprints are written as pins for the real SSH connection.
  const keys = scan('ssh-keyscan', ['-T', '5', '-p', port, '-t', 'ed25519,ecdsa,rsa', name + '.'],
                    {encoding: 'utf8', timeout: TIMEOUT_MS, maxBuffer: MAX_BYTES});
  if (keys.status !== 0) throw new HostVerificationError('Could not read SSH host keys for DNS verification.');
  const pins = new Set();
  for (const line of keys.stdout.split(/\r?\n/)) {
    const [, type, encoded] = line.split(/\s+/);
    const algorithm = ALGORITHMS.get(type);
    if (!algorithm || !encoded) continue;
    const key = Buffer.from(encoded, 'base64');
    if (key.toString('base64') !== encoded) continue;
    const digest = createHash('sha256').update(key).digest('hex');
    if (fingerprints.has(`${algorithm}:${digest}`)) pins.add(`${lookup} ${type} ${encoded}`);
  }
  if (!pins.size) throw new HostVerificationError('No SSH host key matched the DNSSEC-validated fingerprints.');
  return [...pins].join('\n');
}

module.exports = {HostVerificationError, verifiedPins};
