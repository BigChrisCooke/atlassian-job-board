import assert from 'node:assert/strict';
import test from 'node:test';
import * as report from './report.js';

test('only explicitly named sources can bypass the failure cooldown', () => {
  assert.equal(typeof report.isSourceCoolingDown, 'function');
  assert.equal(report.isSourceCoolingDown('Softgile', 3), true);
  assert.equal(report.isSourceCoolingDown('Softgile', 2), false);
  assert.equal(report.isSourceCoolingDown('Softgile', 3, ['softgile']), false);
  assert.equal(report.isSourceCoolingDown('Other source', 3, ['softgile']), true);
  assert.equal(report.isSourceCoolingDown('Softgile', 3, ['soft']), true);
});
