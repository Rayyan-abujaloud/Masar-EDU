import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyLearningPatch, emptyLearningState, normalizeLearningIdentity, parseLearningPatch,
  projectLearningSnapshot, MAX_LEARNING_REVISION, LearningProgressConflictError,
  LearningProgressValidationError, LearningProgressUnavailableError,
} from '../build/database/learning-progress-contract.js';

const id = '11111111-1111-4111-8111-111111111111';
const chapter = (number, completed = true) => ({ kind: 'chapter', number, completed });
const lab = number => ({ kind: 'lab', number, completed: true });
const patch = (baseRevision, ...changes) => ({ baseRevision, changes });

test('learning contract accepts exactly canonical bounded intents and copies input', () => {
  const input = patch(4, chapter(3, false), lab(4));
  const result = parseLearningPatch(input);
  assert.deepEqual(result, input);
  assert.notEqual(result, input);
  assert.notEqual(result.changes[0], input.changes[0]);
  input.changes[0].number = 2;
  assert.equal(result.changes[0].number, 3);
  assert.equal(normalizeLearningIdentity('AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  assert.throws(() => normalizeLearningIdentity('bad'), LearningProgressValidationError);
});

test('learning contract rejects malformed, duplicate, over-limit and identity overrides', () => {
  const invalid = [
    null, [], {}, { ...patch(0, chapter(1)), userId: id },
    patch(-1, chapter(1)), patch(MAX_LEARNING_REVISION + 1, chapter(1)),
    patch('0', chapter(1)), patch(0.5, chapter(1)), patch(null, chapter(1)),
    patch(0), patch(0, chapter(0)), patch(0, chapter(8)), patch(0, lab(9)),
    patch(0, chapter('1')), patch(0, chapter(1, 'true')), patch(0, chapter(1, null)),
    patch(0, { ...lab(1), completed: false }), patch(0, { kind: 'exam', number: 1, completed: true }),
    patch(0, { ...chapter(1), userId: id }), patch(0, chapter(1), chapter(1, false)),
    patch(0, lab(1), lab(1)), { baseRevision: 0, changes: Array(1) },
    patch(0, ...Array.from({ length: 16 }, (_, i) => lab(i + 1))),
  ];
  for (const input of invalid) assert.throws(() => parseLearningPatch(input), LearningProgressValidationError);
});

test('learning snapshot projects fixed keys and sorts all 15 flags without raw masks', () => {
  const changes = [
    ...Array.from({ length: 8 }, (_, i) => lab(8 - i)),
    ...Array.from({ length: 7 }, (_, i) => chapter(7 - i)),
  ];
  const initial = emptyLearningState();
  assert.deepEqual(projectLearningSnapshot(id, initial), {
    version: 1, userId: id, revision: 0, completedChapters: [], passedLabs: [],
  });
  const state = applyLearningPatch(initial, patch(0, ...changes));
  assert.deepEqual(state, { revision: 1, completedChaptersMask: 127, passedLabsMask: 255 });
  assert.deepEqual(initial, emptyLearningState());
  assert.deepEqual(projectLearningSnapshot(id, state), {
    version: 1, userId: id, revision: 1,
    completedChapters: [1, 2, 3, 4, 5, 6, 7], passedLabs: [1, 2, 3, 4, 5, 6, 7, 8],
  });
});

test('learning CAS checks conflicts before no-op and preserves unrelated flags through rebases', () => {
  const initial = emptyLearningState();
  assert.deepEqual(applyLearningPatch(initial, patch(0, chapter(1, false))), initial);
  const first = applyLearningPatch(initial, patch(0, chapter(1)));
  assert.throws(() => applyLearningPatch(first, patch(0, lab(2))), LearningProgressConflictError);
  assert.throws(() => applyLearningPatch(first, patch(0, chapter(1))), LearningProgressConflictError);
  const second = applyLearningPatch(first, patch(1, lab(2)));
  const third = applyLearningPatch(second, patch(2, chapter(1, false)));
  assert.deepEqual(projectLearningSnapshot(id, third), {
    version: 1, userId: id, revision: 3, completedChapters: [], passedLabs: [2],
  });
  assert.deepEqual(applyLearningPatch(third, patch(3, lab(2))), third);
  assert.deepEqual(projectLearningSnapshot(id, applyLearningPatch(third, patch(3, lab(3)))), {
    version: 1, userId: id, revision: 4, completedChapters: [], passedLabs: [2, 3],
  });
});

test('learning revision cannot wrap and invalid internal states fail closed', () => {
  const max = { ...emptyLearningState(), revision: MAX_LEARNING_REVISION };
  assert.deepEqual(applyLearningPatch(max, patch(MAX_LEARNING_REVISION, chapter(1, false))), max);
  assert.throws(() => applyLearningPatch(max, patch(MAX_LEARNING_REVISION, chapter(1))), LearningProgressUnavailableError);
  for (const invalid of [
    { ...max, revision: -1 }, { ...max, revision: MAX_LEARNING_REVISION + 1 },
    { ...max, completedChaptersMask: 128 }, { ...max, passedLabsMask: -1 },
    { ...max, passedLabsMask: '1' },
  ]) assert.throws(() => projectLearningSnapshot(id, invalid), LearningProgressUnavailableError);
});
