import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseExpectedUser, projectLearningResponse, headerCount, EXPECTED_USER_HEADER,
} from '../build/modules/auth/learning-progress-http.js';
import {
  LearningProgressValidationError, LearningProgressUnavailableError,
} from '../build/database/learning-progress-contract.js';

const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const other = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const snapshot = { version: 1, userId: id, revision: 4, completedChapters: [1, 3], passedLabs: [2] };

test('expected user header requires one literal canonical UUID, not a combined or duplicate value', () => {
  assert.equal(parseExpectedUser(id, ['X-Masar-Expected-User', id]), id);
  assert.equal(headerCount(['Host', 'test', 'X-Masar-Expected-User', id, EXPECTED_USER_HEADER, id], EXPECTED_USER_HEADER), 2);
  for (const [value, raw] of [
    [undefined, []], [id, []], [id, [EXPECTED_USER_HEADER, id, 'X-Masar-Expected-User', id]],
    [id.toUpperCase(), [EXPECTED_USER_HEADER, id.toUpperCase()]], [id + ', ' + id, [EXPECTED_USER_HEADER, id]],
    [[id], [EXPECTED_USER_HEADER, id]], ['bad', [EXPECTED_USER_HEADER, 'bad']],
    [id + '\n', [EXPECTED_USER_HEADER, id]],
  ]) assert.throws(() => parseExpectedUser(value, raw), LearningProgressValidationError);
});

test('learning HTTP projection drops private fields and rejects unsafe or noncanonical snapshots', () => {
  assert.deepEqual(projectLearningResponse({ ...snapshot, rawMask: 7, email: 'private@example.invalid' }, id), snapshot);
  for (const value of [
    null, [], {}, { ...snapshot, version: 2 }, { ...snapshot, userId: other },
    { ...snapshot, revision: -1 }, { ...snapshot, revision: '4' },
    { ...snapshot, completedChapters: [3, 1] }, { ...snapshot, completedChapters: [1, 1] },
    { ...snapshot, completedChapters: [8] }, { ...snapshot, passedLabs: [0] },
    { ...snapshot, passedLabs: ['2'] }, { ...snapshot, passedLabs: [null] },
  ]) assert.throws(() => projectLearningResponse(value, id), LearningProgressUnavailableError);
});

test('learning PATCH response must acknowledge the exact requested intent and a possible revision', () => {
  const patch = { baseRevision: 4, changes: [{ kind: 'chapter', number: 3, completed: false }] };
  const acknowledged = { ...snapshot, revision: 5, completedChapters: [1] };
  assert.deepEqual(projectLearningResponse(acknowledged, id, patch), acknowledged);
  assert.deepEqual(projectLearningResponse({ ...acknowledged, revision: 4 }, id, patch), { ...acknowledged, revision: 4 });
  assert.throws(() => projectLearningResponse(snapshot, id, patch), LearningProgressUnavailableError);
  assert.throws(() => projectLearningResponse({ ...acknowledged, revision: 6 }, id, patch), LearningProgressUnavailableError);
});
