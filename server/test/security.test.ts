import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isPrivateAddress,
  validateUrl,
  FetchBlockedError,
  parseRobotsGroups,
  robotsAllows,
} from '../src/services/fetch-url.ts';
import { hashPassword, verifyPassword } from '../src/lib/crypto.ts';
import { parseCookies, serializeCookie } from '../src/lib/http.ts';

test('private and reserved IPv4 ranges are rejected', () => {
  const blocked = [
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '169.254.169.254', // cloud metadata
    '0.0.0.0',
    '100.64.0.1',
    '224.0.0.1',
    '255.255.255.255',
  ];
  for (const ip of blocked) {
    assert.equal(isPrivateAddress(ip), true, `${ip} should be blocked`);
  }
});

test('public IPv4 addresses are allowed', () => {
  for (const ip of ['8.8.8.8', '1.1.1.1', '142.250.185.78', '203.0.113.10']) {
    assert.equal(isPrivateAddress(ip), false, `${ip} should be allowed`);
  }
});

test('IPv6 loopback, unique-local and mapped private addresses are rejected', () => {
  for (const ip of ['::1', '::', 'fc00::1', 'fd12:3456::1', 'fe80::1', '::ffff:127.0.0.1']) {
    assert.equal(isPrivateAddress(ip), true, `${ip} should be blocked`);
  }
});

test('URL validation blocks non-http schemes, credentials and internal hosts', () => {
  const blocked = [
    'file:///etc/passwd',
    'ftp://example.org/file',
    'javascript:alert(1)',
    'http://user:pass@example.org/',
    'http://localhost/admin',
    'http://127.0.0.1/',
    'http://169.254.169.254/latest/meta-data/',
    'http://10.0.0.5/internal',
    'http://metadata.google.internal/computeMetadata/v1/',
    'http://example.org:22/',
  ];
  for (const url of blocked) {
    assert.throws(() => validateUrl(url), FetchBlockedError, `${url} should be blocked`);
  }
});

test('URL validation accepts normal public https URLs', () => {
  const url = validateUrl('https://example.org/opportunities/summer-school');
  assert.equal(url.hostname, 'example.org');
});

test('password hashes use scrypt, verify correctly and never match wrong input', async () => {
  const hash = await hashPassword('correct horse battery staple');
  assert.match(hash, /^scrypt\$/);
  assert.equal(await verifyPassword('correct horse battery staple', hash), true);
  assert.equal(await verifyPassword('wrong password', hash), false);
  assert.equal(await verifyPassword('anything', 'not-a-hash'), false);
});

test('two hashes of the same password differ (unique salts)', async () => {
  const a = await hashPassword('same-password');
  const b = await hashPassword('same-password');
  assert.notEqual(a, b);
});

test('cookies are parsed and serialised with safe attributes', () => {
  const parsed = parseCookies('oc_session=abc123; theme=dark');
  assert.equal(parsed.oc_session, 'abc123');
  assert.equal(parsed.theme, 'dark');
  const serialized = serializeCookie('oc_session', 'abc123', { httpOnly: true, sameSite: 'Lax' });
  assert.match(serialized, /HttpOnly/);
  assert.match(serialized, /SameSite=Lax/);
  assert.match(serialized, /Path=\//);
});

test('values are URL-encoded in cookies', () => {
  const serialized = serializeCookie('x', 'a b;c');
  assert.match(serialized, /x=a%20b%3Bc/);
});

test('robots.txt groups are parsed with shared agent lines', () => {
  const groups = parseRobotsGroups(`# comment\nUser-agent: a\nUser-agent: b\nDisallow: /x\n\nUser-agent: *\nAllow: /\n`);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0]?.agents, ['a', 'b']);
  assert.deepEqual(groups[0]?.disallow, ['/x']);
  assert.deepEqual(groups[1]?.allow, ['/']);
});

test('robots.txt disallow rules block the crawler', () => {
  const robots = 'User-agent: *\nDisallow: /private\nAllow: /private/public\n';
  assert.equal(robotsAllows(robots, '/private/report'), false);
  assert.equal(robotsAllows(robots, '/private/public/page'), true);
  assert.equal(robotsAllows(robots, '/opportunities'), true);
});

test('the most specific robots.txt rule wins, and Allow wins ties', () => {
  assert.equal(robotsAllows('User-agent: *\nDisallow: /a\nAllow: /a/b\n', '/a/b/c'), true);
  assert.equal(robotsAllows('User-agent: *\nAllow: /a\nDisallow: /a/b\n', '/a/b/c'), false);
  assert.equal(robotsAllows('User-agent: *\nDisallow: /a\nAllow: /a\n', '/a/b'), true);
});

test('robots.txt wildcard and end-anchored patterns are honoured', () => {
  const robots = 'User-agent: *\nDisallow: /*.pdf$\n';
  assert.equal(robotsAllows(robots, '/files/report.pdf'), false);
  assert.equal(robotsAllows(robots, '/files/report.pdf?x=1'), true);
  assert.equal(robotsAllows(robots, '/files/report.html'), true);
});

test('a crawler-specific robots.txt group overrides the wildcard group', () => {
  const robots = 'User-agent: *\nDisallow: /\n\nUser-agent: OPENCALLBot\nAllow: /\n';
  assert.equal(robotsAllows(robots, '/opportunities', 'opencallbot'), true);
  assert.equal(robotsAllows(robots, '/opportunities', 'otherbot'), false);
});

test('an empty or silent robots.txt allows retrieval', () => {
  assert.equal(robotsAllows('', '/anything'), true);
  assert.equal(robotsAllows('User-agent: *\nDisallow:\n', '/anything'), true);
});
