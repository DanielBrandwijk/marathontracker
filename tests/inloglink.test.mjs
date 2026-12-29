import test from 'node:test';
import assert from 'node:assert/strict';
import { leesInloglink as lees } from '../js/inloglink.js';
const B = 'https://proef.supabase.co', L = B + '/auth/v1/verify?token=abc123&type=magiclink&redirect_to=https://voorbeeld.nl/app/';
test('inloglink: gewone en door mailprogramma verpakte link', () => {
  const goed = { type: 'magiclink', token_hash: 'abc123' };
  assert.deepEqual(lees(` ${L}\n`, B), goed);
  assert.deepEqual(lees('https://eur01.safelinks.protection.outlook.com/?url=' + encodeURIComponent(L) + '&data=x', B), goed);
  assert.deepEqual(lees('https://www.google.com/url?q=' + encodeURIComponent(L), B), goed);
});
test('inloglink: iets anders wordt geweigerd', () => {
  for (const t of ['', 'hallo', 'https://voorbeeld.nl/', L.replace('proef', 'ander'), L.replace('abc123', ''), L.replace('magiclink', 'raar'), L.replace('verify', 'token')]) assert.equal(lees(t, B), null);
});
