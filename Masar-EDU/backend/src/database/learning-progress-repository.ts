import type { openDatabase } from './connection.js';
import { EXPECTED_SCHEMA_VERSION } from './repository.js';
import {
  applyLearningPatch, emptyLearningState, normalizeLearningIdentity, parseLearningPatch,
  projectLearningSnapshot, LearningProgressConflictError, LearningProgressUnavailableError,
  type LearningProgressSnapshot, type LearningProgressState,
} from './learning-progress-contract.js';

type Row = {
  user_id: string;
  revision: number;
  completed_chapters_mask: number;
  passed_labs_mask: number;
};

function fromRow(row: Row | undefined, userId: string): LearningProgressState {
  if (!row) return emptyLearningState();
  if (row.user_id !== userId) throw new LearningProgressUnavailableError();
  return {
    revision: row.revision,
    completedChaptersMask: row.completed_chapters_mask,
    passedLabsMask: row.passed_labs_mask,
  };
}

// No raw SQL or identity may be accepted from the browser. The caller supplies
// the server-verified identity. Every query is parameterized and scoped in a
// transaction; missing rows are read-only canonical empty snapshots.
export function createLearningProgressRepository(client: ReturnType<typeof openDatabase>) {
  async function run(identity: string, input?: unknown, mutate = false): Promise<LearningProgressSnapshot> {
    const userId = normalizeLearningIdentity(identity);
    // Validate before acquiring a DB connection, even for a bad patch.
    const patch = mutate ? parseLearningPatch(input) : undefined;

    return client.begin(async tx => {
      await tx`select set_config('masar.user_id', ${userId}, true)`;
      const [schema] = await tx<{ version: number }[]>`select version from masar.schema_state where id = 1`;
      if (schema?.version !== EXPECTED_SCHEMA_VERSION) throw new LearningProgressUnavailableError();

      const [row] = await tx<Row[]>`
        select user_id, revision, completed_chapters_mask, passed_labs_mask
        from masar.student_learning_progress where user_id = ${userId}::uuid
      `;
      const state = fromRow(row, userId);
      if (!patch) return projectLearningSnapshot(userId, state);

      // A matching no-op is an actual read: no new row, timestamp, or revision.
      // Its linearization point is the SELECT above.
      const proposed = applyLearningPatch(state, patch);
      if (proposed.revision === state.revision) return projectLearningSnapshot(userId, state);

      if (!row) {
        // Both statements are within the same transaction. For concurrent first
        // writes, ON CONFLICT waits for the winning insertion. A losing CAS
        // rolls this entire transaction back, including any newly created parent.
        await tx`insert into masar.student_profiles(user_id) values (${userId}::uuid)
          on conflict (user_id) do nothing`;
        await tx`insert into masar.student_learning_progress(user_id) values (${userId}::uuid)
          on conflict (user_id) do nothing`;
      }

      // Atomic CAS: a concurrent writer cannot replace this revision invisibly.
      // PostgreSQL rechecks the WHERE predicate after waiting for a row lock.
      // Check both masks as a defense against unexpected out-of-band changes.
      const [updated] = await tx<Row[]>`
        update masar.student_learning_progress
        set revision = ${proposed.revision},
            completed_chapters_mask = ${proposed.completedChaptersMask},
            passed_labs_mask = ${proposed.passedLabsMask}
        where user_id = ${userId}::uuid
          and revision = ${state.revision}
          and completed_chapters_mask = ${state.completedChaptersMask}
          and passed_labs_mask = ${state.passedLabsMask}
        returning user_id, revision, completed_chapters_mask, passed_labs_mask
      `;
      if (!updated) throw new LearningProgressConflictError();
      return projectLearningSnapshot(userId, fromRow(updated, userId));
    });
  }

  return Object.freeze({
    read: (userId: string) => run(userId),
    update: (userId: string, input: unknown) => run(userId, input, true),
  });
}
