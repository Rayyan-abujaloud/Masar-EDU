// HTTP-only boundary for the fixed Java 1 progress contract.
import {
  CHAPTER_COUNT, LAB_COUNT, MAX_LEARNING_REVISION, isLearningRevision,
  LearningProgressValidationError, LearningProgressUnavailableError,
  type LearningProgressSnapshot, type LearningProgressPatch,
} from '../../database/learning-progress-contract.js';

export const LEARNING_PROGRESS_PATH = '/api/v1/auth/learning/progress';
export const EXPECTED_USER_HEADER = 'x-masar-expected-user';
const uuidPattern = '^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$';
const uuid = new RegExp(uuidPattern);
const expectedUserSchema = { type: 'string', minLength: 36, maxLength: 36, pattern: uuidPattern } as const;

export function headerCount(rawHeaders: readonly string[], name: string): number {
  let count = 0;
  for (let index = 0; index < rawHeaders.length; index += 2) {
    if (rawHeaders[index]?.toLowerCase() === name) count++;
  }
  return count;
}

export function parseExpectedUser(value: unknown, rawHeaders: readonly string[]): string {
  // Do not rely on the parsed header map alone: HTTP parsers may combine or
  // discard duplicates. This is an assertion, never an authorization source.
  if (typeof value !== 'string' || value.length !== 36 || !uuid.test(value)
    || headerCount(rawHeaders, EXPECTED_USER_HEADER) !== 1) {
    throw new LearningProgressValidationError();
  }
  return value;
}

export const learningHeaders = {
  type: 'object',
  required: [EXPECTED_USER_HEADER],
  properties: { [EXPECTED_USER_HEADER]: expectedUserSchema },
} as const;

export const learningMutationHeaders = {
  type: 'object',
  required: [EXPECTED_USER_HEADER, 'origin', 'x-masar-auth', 'content-type'],
  properties: {
    [EXPECTED_USER_HEADER]: expectedUserSchema,
    origin: { type: 'string' },
    'x-masar-auth': { type: 'string', const: '1' },
    'content-type': { type: 'string' },
  },
} as const;

const revisionSchema = { type: 'integer', minimum: 0, maximum: MAX_LEARNING_REVISION } as const;
const idsSchema = (maximum: number) => ({
  type: 'array', maxItems: maximum, uniqueItems: true,
  items: { type: 'integer', minimum: 1, maximum },
} as const);

export const learningPatchSchema = {
  type: 'object', additionalProperties: false, required: ['baseRevision', 'changes'],
  properties: {
    baseRevision: revisionSchema,
    changes: {
      type: 'array', minItems: 1, maxItems: CHAPTER_COUNT + LAB_COUNT,
      items: {
        oneOf: [
          {
            type: 'object', additionalProperties: false, required: ['kind', 'number', 'completed'],
            properties: {
              kind: { type: 'string', const: 'chapter' },
              number: { type: 'integer', minimum: 1, maximum: CHAPTER_COUNT },
              completed: { type: 'boolean' },
            },
          },
          {
            type: 'object', additionalProperties: false, required: ['kind', 'number', 'completed'],
            properties: {
              kind: { type: 'string', const: 'lab' },
              number: { type: 'integer', minimum: 1, maximum: LAB_COUNT },
              completed: { type: 'boolean', const: true },
            },
          },
        ],
      },
    },
  },
} as const;

export const learningResponseSchema = {
  type: 'object', additionalProperties: false,
  required: ['version', 'userId', 'revision', 'completedChapters', 'passedLabs'],
  properties: {
    version: { type: 'integer', const: 1 },
    userId: expectedUserSchema,
    revision: revisionSchema,
    completedChapters: idsSchema(CHAPTER_COUNT),
    passedLabs: idsSchema(LAB_COUNT),
  },
} as const;

function canonicalIds(value: unknown, maximum: number): number[] {
  if (!Array.isArray(value) || value.length > maximum) throw new LearningProgressUnavailableError();
  const result: number[] = [];
  let previous = 0;
  for (const item of value) {
    if (typeof item !== 'number' || !Number.isInteger(item) || item <= previous || item > maximum) {
      throw new LearningProgressUnavailableError();
    }
    previous = item;
    result.push(item);
  }
  return result;
}

// Explicit defense-in-depth projection. Never forward an entire DB object;
// reject wrong identity, malformed canonical state or unacknowledged intents.
export function projectLearningResponse(value: unknown, verifiedId: string, patch?: LearningProgressPatch): LearningProgressSnapshot {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new LearningProgressUnavailableError();
  const candidate = value as Record<string, unknown>;
  if (candidate.version !== 1 || candidate.userId !== verifiedId || !isLearningRevision(candidate.revision)) {
    throw new LearningProgressUnavailableError();
  }
  const completedChapters = canonicalIds(candidate.completedChapters, CHAPTER_COUNT);
  const passedLabs = canonicalIds(candidate.passedLabs, LAB_COUNT);
  if (patch) {
    if (candidate.revision !== patch.baseRevision && candidate.revision !== patch.baseRevision + 1) {
      throw new LearningProgressUnavailableError();
    }
    for (const change of patch.changes) {
      const items = change.kind === 'chapter' ? completedChapters : passedLabs;
      if (items.includes(change.number) !== change.completed) throw new LearningProgressUnavailableError();
    }
  }
  return { version: 1, userId: verifiedId, revision: candidate.revision, completedChapters, passedLabs };
}
