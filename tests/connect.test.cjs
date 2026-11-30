'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {test} = require('node:test');
const {prepare} = require('../connect/connect.cjs');
const {cleanup} = require('../connect/cleanup.cjs');
const {verifiedPins} = require('../connect/sshfp.cjs');

function fixture(t, suffix = 'host') {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'komizo-transport-test-'));
  t.after(() => fs.rmSync(directory, {recursive: true, force: true}));
  const key = path.join(directory, suffix);
  assert.equal(spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', key]).status, 0);
  const privateKey = fs.readFileSync(key, 'utf8');
  const publicKey = fs.readFileSync(key + '.pub', 'utf8').split(' ').slice(0, 2).join(' ');
  const report = spawnSync('ssh-keygen', ['-r', 'host.example', '-f', key + '.pub'], {encoding: 'utf8'});
  assert.equal(report.status, 0);
  const fingerprint = report.stdout.match(/SSHFP (4 2 [a-f0-9]{64})/i)[1];
  return {directory, publicKey, fingerprint,
          environment: {RUNNER_TEMP: directory, INPUT_HOST: 'host.example', INPUT_KEY: privateKey}};
}

function dnsAnswer(data, name = 'host.example.') {
  return {Status: 0, AD: true, CD: false, Answer: [{name, type: 44, data}]};
}

test('explicit pins use strict SSH and owned temporary files', async t => {
  const {directory, environment, publicKey} = fixture(t);
  const pinned = {...environment, 'INPUT_KNOWN-HOSTS': `host.example ${publicKey}`};
  const noDns = () => assert.fail('explicit pins must not use DNS');
  const result = await prepare(pinned, noDns);
  const config = fs.readFileSync(result.configuration, 'utf8');
  for (const directive of ['User komizo-submit', 'StrictHostKeyChecking yes', 'IdentityAgent none',
                            'ControlMaster no', 'ControlPath none', 'ForwardAgent no', 'ProxyCommand none',
                            'VerifyHostKeyDNS no', 'UpdateHostKeys no']) assert.ok(config.includes(directive));
  for (const filename of ['config', 'identity', 'known_hosts']) assert.equal(fs.statSync(path.join(result.directory, filename)).mode & 0o777, 0o600);
  assert.equal(fs.statSync(result.directory).mode & 0o777, 0o700);
  assert.throws(() => cleanup(directory, path.dirname(directory)));
  for (const changes of [{INPUT_HOST: 'host\nProxyCommand bad'}, {INPUT_PORT: '65536'},
                         {'INPUT_KNOWN-HOSTS': `another.example ${publicKey}`},
                         {INPUT_KEY: '\0key'}]) {
    await assert.rejects(prepare({...pinned, ...changes}, noDns), /required|no exact host/);
  }
  cleanup(result.directory, directory);
  assert.ok(!fs.existsSync(result.directory));
});

test('DNS verification pins only the matching key for the exact port', async t => {
  const {directory, environment, publicKey, fingerprint} = fixture(t);
  const other = fixture(t, 'other');
  const request = async (url, options) => {
    assert.equal(url.origin + url.pathname, 'https://dns.google/resolve');
    assert.equal(url.searchParams.get('name'), 'host.example.');
    assert.equal(url.searchParams.get('type'), '44');
    assert.equal(url.searchParams.get('cd'), '0');
    assert.equal(options.redirect, 'error');
    return new Response(JSON.stringify(dnsAnswer(fingerprint)));
  };
  const scan = (command, args) => {
    assert.equal(command, 'ssh-keyscan');
    assert.deepEqual(args, ['-T', '5', '-p', '2222', '-t', 'ed25519,ecdsa,rsa', 'host.example.']);
    return {status: 0, stdout: `[host.example.]:2222 ${other.publicKey}\n[host.example.]:2222 ${publicKey}\n`};
  };
  const result = await prepare({...environment, INPUT_PORT: '2222'},
                               (...args) => verifiedPins(...args, {request, scan}));
  const pins = fs.readFileSync(path.join(result.directory, 'known_hosts'), 'utf8');
  assert.equal(pins, `[host.example]:2222 ${publicKey}\n`);
  cleanup(result.directory, directory);
});

test('missing, unsigned, wrong-name, or unsupported DNS answers cannot start keyscan', async t => {
  const {fingerprint} = fixture(t);
  const scan = () => assert.fail('unvalidated DNS must not start keyscan');
  const answers = [
    {Status: 0, AD: true, Answer: []},
    {...dnsAnswer(fingerprint), AD: false},
    {...dnsAnswer(fingerprint), CD: true},
    {...dnsAnswer(fingerprint), Status: 2},
    dnsAnswer(fingerprint, 'elsewhere.example.'),
    dnsAnswer('4 1 ' + '0'.repeat(40)),
  ];
  for (const answer of answers) {
    const request = async () => new Response(JSON.stringify(answer));
    await assert.rejects(verifiedPins('host.example', '22', 'host.example', {request, scan}), /SSHFP/);
  }
  const request = async () => assert.fail('IP literals must not look up SSHFP');
  await assert.rejects(verifiedPins('192.0.2.1', '22', '192.0.2.1', {request, scan}), /fully qualified/);
});

test('unmatched server keys leave no submission credentials on disk', async t => {
  const {directory, environment, publicKey} = fixture(t);
  const other = fixture(t, 'other');
  const request = async () => new Response(JSON.stringify(dnsAnswer(other.fingerprint)));
  const scan = () => ({status: 0, stdout: `host.example. ${publicKey}\n`});
  await assert.rejects(prepare(environment, (...args) => verifiedPins(...args, {request, scan})), /No SSH host key matched/);
  assert.deepEqual(fs.readdirSync(directory).sort(), ['host', 'host.pub']);
});
