// Phase 05.5 fixed pilot contract. No user identity in mutation bodies.
export const LEARNING_PROGRESS_VERSION = 1 as const;
export const MAX_LEARNING_REVISION = 2147483647;
export const MAX_LEARNING_PATCH_BYTES = 4096;
export const CHAPTER_COUNT = 7;
export const LAB_COUNT = 8;

export type LearningChange =
  | { kind: 'chapter'; number: number; completed: boolean }
  | { kind: 'lab'; number: number; completed: true };

export interface LearningProgressPatch {
  baseRevision: number;
  changes: LearningChange[];
}

export interface LearningProgressSnapshot {
  version: typeof LEARNING_PROGRESS_VERSION;
  userId: string;
  revision: number;
  completedChapters: number[];
  passedLabs: number[];
}

// These masks are DB/repository internals, never an HTTP response.
export interface LearningProgressState {
  revision: number;
  completedChaptersMask: number;
  passedLabsMask: number;
}

export class LearningProgressValidationError extends Error {
  constructor() { super('Invalid learning progress request'); }
}
export class LearningProgressConflictError extends Error {
  constructor() { super('Learning progress revision conflict'); }
}
export class LearningProgressUnavailableError extends Error {
  constructor() { super('Learning progress unavailable'); }
}

function object(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const own = Reflect.ownKeys(value);
  return own.length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

export function isLearningRevision(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value)
    && value >= 0 && value <= MAX_LEARNING_REVISION;
}

export function normalizeLearningIdentity(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)) {
    throw new LearningProgressValidationError();
  }
  return value.toLowerCase();
}

export function parseLearningPatch(input: unknown): LearningProgressPatch {
  if (!object(input) || !exactKeys(input, ['baseRevision', 'changes'])
    || !isLearningRevision(input.baseRevision) || !Array.isArray(input.changes)
    || input.changes.length < 1 || input.changes.length > CHAPTER_COUNT + LAB_COUNT) {
    throw new LearningProgressValidationError();
  }
  const changes: LearningChange[] = [];
  const seen = new Set<string>();
  for (const item of input.changes) {
    if (!object(item) || !exactKeys(item, ['kind', 'number', 'completed'])
      || (item.kind !== 'chapter' && item.kind !== 'lab')
      || typeof item.number !== 'number' || !Number.isInteger(item.number)
      || item.number < 1 || item.number > (item.kind === 'chapter' ? CHAPTER_COUNT : LAB_COUNT)
      || typeof item.completed !== 'boolean' || (item.kind === 'lab' && item.completed !== true)) {
      throw new LearningProgressValidationError();
    }
    const key = item.kind + ':' + item.number;
    if (seen.has(key)) throw new LearningProgressValidationError();
    seen.add(key);
    // Copy approved fields; the caller's mutable object is never retained.
    changes.push(item.kind === 'chapter'
      ? { kind: 'chapter', number: item.number, completed: item.completed }
      : { kind: 'lab', number: item.number, completed: true });
  }
  return { baseRevision: input.baseRevision, changes };
}

export function emptyLearningState(): LearningProgressState {
  return { revision: 0, completedChaptersMask: 0, passedLabsMask: 0 };
}

function validateState(state: LearningProgressState): void {
  if (!isLearningRevision(state.revision)
    || !Number.isInteger(state.completedChaptersMask)
    || state.completedChaptersMask < 0 || state.completedChaptersMask > 127
    || !Number.isInteger(state.passedLabsMask)
    || state.passedLabsMask < 0 || state.passedLabsMask > 255) {
    throw new LearningProgressUnavailableError();
  }
}

// Pure transition shared by repository and test vectors. Revalidate inputs
// even when called by non-HTTP consumers; conflict is checked before no-op.
export function applyLearningPatch(state: LearningProgressState, input: unknown): LearningProgressState {
  validateState(state);
  const patch = parseLearningPatch(input);
  if (patch.baseRevision !== state.revision) throw new LearningProgressConflictError();

  let chapters = state.completedChaptersMask;
  let labs = state.passedLabsMask;
  for (const change of patch.changes) {
    const bit = 1 << (change.number - 1);
    if (change.kind === 'chapter') {
      chapters = change.completed ? chapters | bit : chapters & ~bit;
    } else {
      labs |= bit;
    }
  }
  if (chapters === state.completedChaptersMask && labs === state.passedLabsMask) {
    return { ...state };
  }
  if (state.revision === MAX_LEARNING_REVISION) throw new LearningProgressUnavailableError();
  return { revision: state.revision + 1, completedChaptersMask: chapters, passedLabsMask: labs };
}

function ids(mask: number, size: number): number[] {
  return Array.from({ length: size }, (_, i) => i + 1)
    .filter(number => (mask & (1 << (number - 1))) !== 0);
}

export function projectLearningSnapshot(identity: string, state: LearningProgressState): LearningProgressSnapshot {
  validateState(state);
  return {
    version: LEARNING_PROGRESS_VERSION,
    userId: normalizeLearningIdentity(identity),
    revision: state.revision,
    completedChapters: ids(state.completedChaptersMask, CHAPTER_COUNT),
    passedLabs: ids(state.passedLabsMask, LAB_COUNT),
  };
}
