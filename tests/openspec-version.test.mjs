import test from 'node:test';
import assert from 'node:assert/strict';
import { OPENSPEC_MINIMUM, openspecTooOld, readOpenspecVersion } from '../scripts/lib/openspec-version.mjs';

test('Scenario: Too old - a version below the minimum is returned', () => {
  assert.equal(OPENSPEC_MINIMUM, '1.13.2');
  assert.equal(openspecTooOld('1.6.0\n'), '1.6.0');
  assert.equal(openspecTooOld('1.13.1'), '1.13.1');
  assert.equal(openspecTooOld('0.99.99'), '0.99.99');
});

test('Scenario: The minimum and newer - nothing is too old', () => {
  for (const v of ['1.13.2', '1.14.3', '2.2.0']) assert.equal(openspecTooOld(v), null, v);
});

test('Scenario: A longer output or a pre-release - the version number is read from it', () => {
  assert.equal(readOpenspecVersion('openspec/1.14.3 darwin-arm64 node-v22.1.0'), '1.14.3');
  assert.equal(readOpenspecVersion('1.13.2-beta.1'), '1.13.2');
  assert.equal(openspecTooOld('1.13.2-beta.1'), null);
  assert.equal(openspecTooOld('OpenSpec CLI 1.6.0 (build 7)'), '1.6.0');
});

test('Scenario: An unreadable version - it does not fail for its age', () => {
  for (const output of ['', 'openspec (development build)', undefined]) {
    assert.equal(readOpenspecVersion(output), null);
    assert.equal(openspecTooOld(output), null);
  }
});
