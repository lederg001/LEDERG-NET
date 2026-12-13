import test from 'node:test';
import assert from 'node:assert/strict';
import { parseByteRange, chooseReplicaCount, safeMediaName } from '../workers/lederg-media-store.mjs';

test('parses a bounded byte range for video seeking', () => {
  assert.deepEqual(parseByteRange('bytes=10-19', 100), { start: 10, end: 19, length: 10, partial: true });
});

test('parses open-ended and suffix byte ranges', () => {
  assert.deepEqual(parseByteRange('bytes=90-', 100), { start: 90, end: 99, length: 10, partial: true });
  assert.deepEqual(parseByteRange('bytes=-10', 100), { start: 90, end: 99, length: 10, partial: true });
});

test('rejects invalid and unsatisfiable ranges', () => {
  assert.equal(parseByteRange('items=0-4', 100), null);
  assert.equal(parseByteRange('bytes=100-101', 100), null);
  assert.equal(parseByteRange('bytes=8-2', 100), null);
});

test('replication factor never exceeds available healthy nodes', () => {
  assert.equal(chooseReplicaCount(2, 0), 0);
  assert.equal(chooseReplicaCount(2, 1), 1);
  assert.equal(chooseReplicaCount(2, 4), 2);
  assert.equal(chooseReplicaCount(3, 5), 3);
});

test('media filenames are safe and bounded', () => {
  assert.equal(safeMediaName('../../my video.mp4'), 'my_video.mp4');
  assert.equal(safeMediaName(''), 'media.bin');
  assert.ok(safeMediaName('x'.repeat(500)+'.mp4').length <= 120);
});
