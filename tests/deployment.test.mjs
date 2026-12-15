import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

function check(context, branch) {
  return spawnSync(process.execPath, ['scripts/check-deployment.mjs'], {
    encoding: 'utf8', env: { ...process.env, CONTEXT: context, BRANCH: branch }
  });
}
test('development branch deploy is permitted', () => assert.equal(check('branch-deploy', 'classroom-dev').status, 0));
test('preview is permitted', () => assert.equal(check('deploy-preview', 'classroom-dev').status, 0));
test('production is blocked until separately configured', () => assert.notEqual(check('production', 'classroom-dev').status, 0));
test('other branch deployment is blocked', () => assert.notEqual(check('branch-deploy', 'main').status, 0));
