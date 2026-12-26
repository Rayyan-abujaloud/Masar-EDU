// Explicit disposable local PostgreSQL only.
// All student identities used below are synthetic test fixtures.

import test from 'node:test';
import { createProfileRepository } from '../build/database/profile-repository.js';
import { createApp } from '../build/app.js';
import { parseConfig } from '../build/config/env.js';
import { createAuthService } from '../build/modules/auth/service.js';
import { createLearningProgressRepository } from '../build/database/learning-progress-repository.js';
import { LearningProgressConflictError, LearningProgressValidationError, LearningProgressUnavailableError, MAX_LEARNING_REVISION } from '../build/database/learning-progress-contract.js';
import { createProfileDetailsRepository } from '../build/database/profile-details-repository.js';
import assert from 'node:assert/strict';

import {
  randomBytes,
  randomUUID,
  createHash,
} from 'node:crypto';

import {
  parseDatabaseConnection,
} from '../build/database/config.js';

import {
  openDatabase,
} from '../build/database/connection.js';

import {
  createCatalogRepository,
} from '../build/database/repository.js';

import {
  applyMigrations,
} from '../scripts/database.mjs';

import {
  readMigrations,
} from '../scripts/migration-plan.mjs';

const env = {
  NODE_ENV: 'test',
  DATABASE_MODE: 'local-test',
  DATABASE_MIGRATION_URL:
    'postgresql://postgres:masar_local_test_only@127.0.0.1:55432/masar_test',
};

test('real local PostgreSQL: catalog, migrations, restricted role and student profile isolation', async t => {
  const adminConfig = parseDatabaseConnection(
    env,
    'migration'
  );

  const admin = openDatabase(adminConfig, true);

  t.after(() => admin.end({ timeout: 5 }));

  const files = await readMigrations();

  assert.equal(files.length, 4);

  const [historyTable] = await admin`select to_regclass('masar_migrations.history')::text as name`;
  const history = historyTable.name
    ? await admin`select name from masar_migrations.history order by name`
    : [];
  // Upgrade from the actual prior schema, even on a fresh test database.
  // Existing history is verified rather than rewritten.
  await applyMigrations(admin, files.slice(0, Math.max(2, history.length)));
  const existingStudent = randomUUID();
  await admin`insert into masar.student_profiles(user_id, display_name, locale)
    values (${existingStudent}, 'Existing profile', 'en')`;
  try {
    const [before] = await admin`select * from masar.student_profiles where user_id = ${existingStudent}`;
    if (history.length < 3) assert.equal(await applyMigrations(admin, files.slice(0, 3)), 1);
    const [after] = await admin`select * from masar.student_profiles where user_id = ${existingStudent}`;
    assert.deepEqual(after, before);
    assert.equal((await admin`select * from masar.student_profile_details where user_id = ${existingStudent}`).length, 0);
    console.log('PASS: Existing profile unchanged; academic details created only when requested');

    await admin`insert into masar.student_profile_details(user_id, major)
      values (${existingStudent}, 'Existing academic details')`;
    const [detailsBefore] = await admin`select * from masar.student_profile_details where user_id = ${existingStudent}`;
    const applied = await applyMigrations(admin, files);
    assert.equal(applied, history.length < 4 ? 1 : 0);
    assert.deepEqual((await admin`select * from masar.student_profiles where user_id = ${existingStudent}`)[0], before);
    assert.deepEqual((await admin`select * from masar.student_profile_details where user_id = ${existingStudent}`)[0], detailsBefore);
    assert.equal((await admin`select * from masar.student_learning_progress where user_id = ${existingStudent}`).length, 0);
    console.log('PASS: Schema 4 preserves existing profiles and does not populate progress');
  } finally {
    await admin`delete from masar.student_profiles where user_id = ${existingStudent}`;
  }

  assert.equal(
    await applyMigrations(admin, files),
    0
  );

  await assert.rejects(
    applyMigrations(admin, [
      { ...files[0], checksum: 'modified' },
      ...files.slice(1),
    ]),
    /history mismatch/
  );

  // Migration rollback protection.

  const content =
    'CREATE TABLE masar.rollback_probe(id integer); SELECT 1/0;';

  await assert.rejects(
    applyMigrations(admin, [
      ...files,
      {
        name: '0005_rollback_test.sql',
        content,
        checksum: createHash('sha256')
          .update(content)
          .digest('hex'),
      },
    ])
  );

  const [rollback] = await admin`
    select
      to_regclass('masar.rollback_probe') as probe,
      (
        select count(*)
        from masar_migrations.history
      ) as history
  `;

  assert.equal(rollback.probe, null);
  assert.equal(Number(rollback.history), 4);

  // Existing catalog constraints.

  await assert.rejects(
    admin`
      insert into masar.chapters(
        course_slug, number, title_ar, title_en
      )
      values ('missing', 1, 'x', 'x')
    `,
    e => e.code === '23503'
  );

  await assert.rejects(
    admin`
      insert into masar.chapters(
        course_slug, number, title_ar, title_en
      )
      values ('java', 0, 'x', 'x')
    `,
    e => e.code === '23514'
  );

  // Local test role only.

  const password = randomBytes(32).toString('hex');

  await admin.unsafe(
    `alter role masar_runtime login password '${password}'`
  );

  const runtime = openDatabase(
    parseDatabaseConnection({
      ...env,
      DATABASE_URL:
        `postgresql://masar_runtime:${password}@127.0.0.1:55432/masar_test`,
    }, 'runtime')
  );

  t.after(() => runtime.end({ timeout: 5 }));

  const catalog = createCatalogRepository(runtime);

  assert.equal(await catalog.probe(), true);
  assert.equal(await catalog.schemaVersion(), 4);

  assert.equal((await catalog.listCourses()).length, 1);

  assert.equal(
    (await catalog.listChapters('java')).length,
    7
  );

  assert.equal(
    (await catalog.listConcepts('java')).length,
    26
  );

  assert.equal(
    (await catalog.listChapters("java' OR 1=1 --")).length,
    0
  );

  // Catalog remains read-only.

  await assert.rejects(
    runtime`
      insert into masar.courses(slug, title_ar, title_en)
      values ('blocked', 'x', 'x')
    `,
    e => e.code === '42501'
  );

  await assert.rejects(
    runtime`select * from masar_migrations.history`,
    e => e.code === '42501'
  );

  await assert.rejects(
    runtime`create table masar.blocked(id integer)`,
    e => e.code === '42501'
  );

  const [flags] = await runtime`
    select
      rolsuper,
      rolcreaterole,
      rolcreatedb,
      rolbypassrls,
      rolreplication
    from pg_roles
    where rolname = current_user
  `;

  assert.ok(
    Object.values(flags).every(v => v === false)
  );

  const [rls] = await admin`
    select count(*) as enabled
    from pg_class c
    join pg_namespace n
      on n.oid = c.relnamespace
    where n.nspname = 'masar'
      and c.relrowsecurity
  `;

  assert.equal(Number(rls.enabled), 7);

  // Student profile security tests.

  const studentA = randomUUID();
  const studentB = randomUUID();
  const studentC = randomUUID();

  function withIdentity(userId, operation) {
    return runtime.begin(async tx => {
      await tx`
        select set_config(
          'masar.user_id',
          ${userId},
          true
        )
      `;

      return operation(tx);
    });
  }

  try {
    // No identity means no visible profiles.

    assert.equal(
      (await runtime`
        select * from masar.student_profiles
      `).length,
      0
    );

    await assert.rejects(
      runtime`
        insert into masar.student_profiles(user_id)
        values (${studentA})
      `,
      e => e.code === '42501'
    );

    // Each student creates their own profile.

    for (const id of [studentA, studentB]) {
      await withIdentity(id, async tx => {
        const [profile] = await tx`
          insert into masar.student_profiles(user_id)
          values (${id})
          returning *
        `;

        assert.equal(profile.user_id, id);
        assert.equal(profile.role, 'student');
        assert.equal(profile.locale, 'ar');
        assert.equal(profile.display_name, '');
      });
    }

    // Optional details are lazy, and identities remain transaction scoped.
    assert.equal((await runtime`select * from masar.student_profile_details`).length, 0);
    await assert.rejects(runtime`insert into masar.student_profile_details(user_id) values (${studentA})`, e => e.code === '42501');
    for (const id of [studentA, studentB]) {
      await withIdentity(id, async tx => {
        const [details] = await tx`insert into masar.student_profile_details(user_id)
          values (${id}) returning *`;
        assert.equal(details.user_id, id);
        assert.equal(details.university, null);
        assert.equal(details.weekly_goal_minutes, null);
        assert.deepEqual(details.preferred_languages, []);
      });
    }
    await withIdentity(studentA, async tx => {
      const [details] = await tx`update masar.student_profile_details
        set university = 'جامعة تجريبية', major = 'Computer Science',
          academic_year = 2, programming_level = 'beginner',
          weekly_goal_minutes = 300, learning_format = 'practice',
          preferred_languages = ARRAY['java', 'python']::text[],
          bio = 'Student', learning_goal = 'Learn Java'
        where user_id = ${studentA} returning *`;
      assert.equal(details.university, 'جامعة تجريبية');
      assert.equal(details.weekly_goal_minutes, 300);
      assert.deepEqual(details.preferred_languages, ['java', 'python']);
      assert.ok(details.updated_at >= details.created_at);
      assert.equal((await tx`select * from masar.student_profile_details`).length, 1);
      assert.equal((await tx`update masar.student_profile_details set major = 'Blocked'
        where user_id = ${studentB} returning user_id`).length, 0);
    });
    await withIdentity(studentB, async tx => {
      const [details] = await tx`select * from masar.student_profile_details`;
      assert.equal(details.user_id, studentB);
      assert.equal(details.major, null);
    });
    await assert.rejects(withIdentity(studentA, tx => tx`insert into masar.student_profile_details(user_id)
      values (${studentB})`), e => e.code === '42501');
    await assert.rejects(withIdentity(studentC, tx => tx`insert into masar.student_profile_details(user_id)
      values (${studentC})`), e => e.code === '23503');
    for (const operation of [
      tx => tx`update masar.student_profile_details set user_id = ${studentB}`,
      tx => tx`update masar.student_profile_details set updated_at = now()`,
      tx => tx`delete from masar.student_profile_details`,
      tx => tx`insert into masar.student_profile_details(user_id, major) values (${studentA}, 'Blocked')`,
    ]) await assert.rejects(withIdentity(studentA, operation), e => e.code === '42501');
    for (const operation of [
      tx => tx`update masar.student_profile_details set university = ${'x'.repeat(121)}`,
      tx => tx`update masar.student_profile_details set bio = ${'bad\ntext'}`,
      tx => tx`update masar.student_profile_details set academic_year = 0`,
      tx => tx`update masar.student_profile_details set weekly_goal_minutes = -1`,
      tx => tx`update masar.student_profile_details set programming_level = 'invalid'`,
      tx => tx`update masar.student_profile_details set learning_format = 'invalid'`,
      tx => tx`update masar.student_profile_details set preferred_languages = ARRAY['unknown']::text[]`,
      tx => tx`update masar.student_profile_details set preferred_languages = ARRAY[NULL]::text[]`,
    ]) await assert.rejects(withIdentity(studentA, operation), e => e.code === '23514');
    assert.equal((await runtime`select * from masar.student_profile_details`).length, 0);
    console.log('PASS: Academic details, field constraints and RLS isolation');

    // Student A cannot read student B.

    await withIdentity(studentA, async tx => {
      const rows = await tx`
        select * from masar.student_profiles
      `;

      assert.equal(rows.length, 1);
      assert.equal(rows[0].user_id, studentA);

      const blocked = await tx`
        update masar.student_profiles
        set display_name = 'Blocked'
        where user_id = ${studentB}
        returning user_id
      `;

      assert.equal(blocked.length, 0);
    });

    // Student A updates only approved fields.

    await withIdentity(studentA, async tx => {
      const [profile] = await tx`
        update masar.student_profiles
        set display_name = 'Student A',
            locale = 'en'
        where user_id = ${studentA}
        returning *
      `;

      assert.equal(profile.display_name, 'Student A');
      assert.equal(profile.locale, 'en');
      assert.equal(profile.role, 'student');

      assert.ok(
        profile.updated_at >= profile.created_at
      );
    });

    // Student B remains unchanged.

    await withIdentity(studentB, async tx => {
      const [profile] = await tx`
        select * from masar.student_profiles
      `;

      assert.equal(profile.user_id, studentB);
      assert.equal(profile.display_name, '');
      assert.equal(profile.locale, 'ar');
    });

    // Cross-account insertion is denied.

    await assert.rejects(
      withIdentity(studentA, tx => tx`
        insert into masar.student_profiles(user_id)
        values (${randomUUID()})
      `),
      e => e.code === '42501'
    );

    // Privilege escalation and identity changes are denied.

    await assert.rejects(
      withIdentity(studentA, tx => tx`
        update masar.student_profiles
        set role = 'admin'
      `),
      e => e.code === '42501'
    );

    await assert.rejects(
      withIdentity(studentA, tx => tx`
        update masar.student_profiles
        set user_id = ${randomUUID()}
      `),
      e => e.code === '42501'
    );

    await assert.rejects(
      withIdentity(studentA, tx => tx`
        update masar.student_profiles
        set updated_at = now()
      `),
      e => e.code === '42501'
    );

    await assert.rejects(
      withIdentity(studentA, tx => tx`
        delete from masar.student_profiles
      `),
      e => e.code === '42501'
    );

    // Database constraints reject invalid profile data.

    await assert.rejects(
      withIdentity(studentA, tx => tx`
        update masar.student_profiles
        set locale = 'invalid'
      `),
      e => e.code === '23514'
    );

    await assert.rejects(
      withIdentity(studentA, tx => tx`
        update masar.student_profiles
        set display_name = ${'x'.repeat(81)}
      `),
      e => e.code === '23514'
    );

    // Transaction-local identity must not leak to later requests.

    assert.equal(
      (await runtime`
        select * from masar.student_profiles
      `).length,
      0
    );

    const profiles = createProfileRepository(runtime);

    const [first, second] = await Promise.all([
      profiles.readOrCreate(studentC),
      profiles.readOrCreate(studentC),
    ]);

    assert.deepEqual(first, second);
    assert.equal(first.userId, studentC);
    assert.equal(first.role, 'student');
    assert.equal(first.locale, 'ar');
    assert.equal(first.displayName, '');

    const changed = await profiles.update(studentC, {
      displayName: ' Student C ',
      locale: 'en',
    });

    assert.equal(changed.displayName, 'Student C');
    assert.equal(changed.locale, 'en');

    assert.deepEqual(
      await profiles.readOrCreate(studentC),
      changed
    );

    await assert.rejects(
      profiles.update(studentC, { role: 'admin' }),
      /Invalid profile update/
    );

    await assert.rejects(
      profiles.update(studentC, { locale: 'invalid' }),
      /Invalid profile update/
    );

    await assert.rejects(
      profiles.readOrCreate('invalid-uuid'),
      /Invalid profile identity/
    );

    const unchanged = await profiles.readOrCreate(studentA);
    assert.equal(unchanged.displayName, 'Student A');

    const detailsRepository = createProfileDetailsRepository(runtime);
    const [detailsFirst, detailsSecond] = await Promise.all([
      detailsRepository.readOrCreate(studentC), detailsRepository.readOrCreate(studentC),
    ]);
    assert.deepEqual(detailsFirst, detailsSecond);
    assert.equal(detailsFirst.userId, studentC);
    assert.equal(detailsFirst.major, null);
    const academicUpdated = await detailsRepository.update(studentC, {
      university: ' Test University ', preferredLanguages: ['java', 'java'],
      weeklyGoalMinutes: 240,
    });
    assert.equal(academicUpdated.university, 'Test University');
    assert.deepEqual(academicUpdated.preferredLanguages, ['java']);
    assert.deepEqual(await detailsRepository.readOrCreate(studentC), academicUpdated);
    const cleared = await detailsRepository.update(studentC, { university: null });
    assert.equal(cleared.university, null);
    assert.equal(cleared.weeklyGoalMinutes, 240);
    assert.equal((await detailsRepository.readOrCreate(studentA)).major, 'Computer Science');
    assert.equal((await profiles.readOrCreate(studentC)).displayName, 'Student C');
    await assert.rejects(detailsRepository.update(studentC, { userId: studentA }), /Invalid academic profile/);
    await assert.rejects(detailsRepository.update(studentC, { weeklyGoalMinutes: -1 }), /Invalid academic profile/);
    await assert.rejects(detailsRepository.readOrCreate('invalid'), /Invalid profile identity/);
    console.log('PASS: Academic repository concurrent creation, normalized updates and identity isolation');

    console.log('PASS: Profile repository creation, update and concurrent access');

    console.log(
      'PASS: Student profile access, RLS and privilege isolation'
    );
  } finally {
    // Remove only the synthetic test profiles.

    await admin`
      delete from masar.student_profiles
      where user_id in (${studentA}, ${studentB}, ${studentC})
    `;
  }

  // Learning progress tests use separate synthetic accounts, never real data.
  const learnerA = randomUUID();
  const learnerB = randomUUID();
  const rollbackLearner = randomUUID();
  const learners = createLearningProgressRepository(runtime);
  const chapter = (number, completed = true) => ({ kind: 'chapter', number, completed });
  const lab = number => ({ kind: 'lab', number, completed: true });
  const patch = (baseRevision, ...changes) => ({ baseRevision, changes });

  try {
    // Verify effective privileges, not only the existence of policy names.
    const [permissions] = await admin`
      select
        has_table_privilege('masar_runtime', 'masar.student_learning_progress', 'SELECT')
        and not has_table_privilege('masar_runtime', 'masar.student_learning_progress', 'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        and (select bool_and(
          has_column_privilege('masar_runtime', 'masar.student_learning_progress', attname, 'INSERT') = (attname = 'user_id')
          and has_column_privilege('masar_runtime', 'masar.student_learning_progress', attname, 'UPDATE') =
            (attname in ('revision', 'completed_chapters_mask', 'passed_labs_mask'))
          and not has_column_privilege('masar_runtime', 'masar.student_learning_progress', attname, 'REFERENCES')
        ) from pg_attribute where attrelid = 'masar.student_learning_progress'::regclass and attnum > 0 and not attisdropped)
        and (select relrowsecurity from pg_class where oid = 'masar.student_learning_progress'::regclass)
        and (select count(*) = 3 from pg_policies where schemaname = 'masar' and tablename = 'student_learning_progress')
        and not exists (
          select 1 from pg_roles where rolname in ('anon', 'authenticated', 'service_role')
          and (has_table_privilege(rolname, 'masar.student_learning_progress', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
            or has_any_column_privilege(rolname, 'masar.student_learning_progress', 'SELECT,INSERT,UPDATE,REFERENCES'))
        )
        and not exists (select 1 from pg_auth_members m join pg_roles r on r.oid = m.member where r.rolname = 'masar_runtime')
        as restricted
    `;
    assert.equal(permissions.restricted, true);
    assert.equal((await runtime`select * from masar.student_learning_progress`).length, 0);
    await assert.rejects(runtime`insert into masar.student_learning_progress(user_id) values (${learnerA})`, e => e.code === '42501');

    const empty = { version: 1, userId: learnerA, revision: 0, completedChapters: [], passedLabs: [] };
    assert.deepEqual(await learners.read(learnerA), empty);
    assert.deepEqual(await learners.update(learnerA, patch(0, chapter(1, false))), empty);
    await assert.rejects(learners.update(learnerA, patch(1, chapter(1, false))), LearningProgressConflictError);
    await assert.rejects(learners.update(learnerA, patch(0, { ...lab(1), completed: false })), LearningProgressValidationError);
    await assert.rejects(learners.update(learnerA, { ...patch(0, chapter(1)), userId: learnerB }), LearningProgressValidationError);
    await assert.rejects(learners.read('invalid'), LearningProgressValidationError);
    assert.equal((await admin`select * from masar.student_profiles where user_id = ${learnerA}`).length, 0);
    assert.equal((await admin`select * from masar.student_learning_progress where user_id = ${learnerA}`).length, 0);
    console.log('PASS: Learning GET, invalid and no-op PATCH do not create account rows');

    // Concurrent initial changes: one winner at revision 1, one conflict.
    const race = await Promise.allSettled([
      learners.update(learnerA, patch(0, chapter(1))),
      learners.update(learnerA, patch(0, lab(2))),
    ]);
    const ok = race.filter(item => item.status === 'fulfilled');
    const failed = race.filter(item => item.status === 'rejected');
    assert.equal(ok.length, 1);
    assert.equal(failed.length, 1);
    assert.ok(failed[0].reason instanceof LearningProgressConflictError);
    assert.equal(ok[0].value.revision, 1);
    const first = await learners.read(learnerA);
    assert.deepEqual(first, ok[0].value);
    assert.equal(first.completedChapters.length + first.passedLabs.length, 1);
    const second = await learners.update(learnerA, patch(1, chapter(1), lab(2)));
    assert.deepEqual(second, { ...empty, revision: 2, completedChapters: [1], passedLabs: [2] });
    const [persisted] = await admin`select * from masar.student_learning_progress where user_id = ${learnerA}`;
    assert.equal(persisted.completed_chapters_mask, 1);
    assert.equal(persisted.passed_labs_mask, 2);

    // No-op retains the exact persisted row, including timestamps.
    assert.deepEqual(await learners.update(learnerA, patch(2, chapter(1), lab(2))), second);
    assert.deepEqual((await admin`select * from masar.student_learning_progress where user_id = ${learnerA}`)[0], persisted);
    await assert.rejects(learners.update(learnerA, patch(1, chapter(1))), LearningProgressConflictError);
    assert.deepEqual((await admin`select * from masar.student_learning_progress where user_id = ${learnerA}`)[0], persisted);
    const third = await learners.update(learnerA, patch(2, chapter(1, false)));
    assert.deepEqual(third, { ...empty, revision: 3, passedLabs: [2] });
    const nextRace = await Promise.allSettled([
      learners.update(learnerA, patch(3, chapter(7))),
      learners.update(learnerA, patch(3, lab(8))),
    ]);
    assert.equal(nextRace.filter(item => item.status === 'fulfilled').length, 1);
    const nextRejected = nextRace.find(item => item.status === 'rejected');
    assert.ok(nextRejected.reason instanceof LearningProgressConflictError);
    const merged = await learners.update(learnerA, patch(4, chapter(7), lab(8)));
    assert.deepEqual(merged, { ...empty, revision: 5, completedChapters: [7], passedLabs: [2, 8] });
    console.log('PASS: Learning first-write race, CAS conflicts, no-op timestamps and explicit unmark');

    assert.deepEqual(await learners.read(learnerB), { ...empty, userId: learnerB });
    const b = await learners.update(learnerB, patch(0, chapter(2)));
    assert.deepEqual(b, { ...empty, userId: learnerB, revision: 1, completedChapters: [2] });
    assert.deepEqual(await learners.read(learnerA), merged);
    await withIdentity(learnerA, async tx => {
      const rows = await tx`select user_id from masar.student_learning_progress`;
      assert.deepEqual(rows.map(row => row.user_id), [learnerA]);
      assert.equal((await tx`select * from masar.student_learning_progress where user_id = ${learnerB}`).length, 0);
      assert.equal((await tx`update masar.student_learning_progress set revision = 99 where user_id = ${learnerB} returning user_id`).length, 0);
    });
    for (const operation of [
      tx => tx`insert into masar.student_learning_progress(user_id) values (${learnerB})`,
      tx => tx`insert into masar.student_learning_progress(user_id, revision) values (${learnerA}, 3)`,
      tx => tx`update masar.student_learning_progress set user_id = ${learnerB}`,
      tx => tx`update masar.student_learning_progress set updated_at = now()`,
      tx => tx`update masar.student_learning_progress set created_at = now()`,
      tx => tx`delete from masar.student_learning_progress`,
      tx => tx`truncate masar.student_learning_progress`,
    ]) await assert.rejects(withIdentity(learnerA, operation), e => e.code === '42501');
    await assert.rejects(withIdentity(rollbackLearner, tx => tx`insert into masar.student_learning_progress(user_id) values (${rollbackLearner})`), e => e.code === '23503');
    for (const operation of [
      tx => tx`update masar.student_learning_progress set revision = -1`,
      tx => tx`update masar.student_learning_progress set completed_chapters_mask = 128`,
      tx => tx`update masar.student_learning_progress set passed_labs_mask = 256`,
      tx => tx`update masar.student_learning_progress set passed_labs_mask = -1`,
    ]) await assert.rejects(withIdentity(learnerA, operation), e => e.code === '23514');
    assert.deepEqual(await learners.read(learnerA), merged);
    assert.deepEqual(await learners.read(learnerB), b);
    assert.equal((await runtime`select * from masar.student_learning_progress`).length, 0);
    console.log('PASS: Learning account isolation, effective ACL, constraints and transaction-local identity');

    // Real PostgreSQL through the real HTTP handlers, with only the OAuth
    // provider mocked. No external services and no production credentials.
    const auth = createAuthService({
      async begin() {
        return {
          authorizationUrl: 'https://example.invalid/authorize',
          async complete(code) {
            const identity = { id: code === 'b' ? learnerB : learnerA, email: code + '@example.invalid' };
            return { identity, async readIdentity() { return identity; }, async signOut() {} };
          },
        };
      },
    });
    const session = async code => {
      const attempt = await auth.begin();
      return 'masar_auth_session=' + (await auth.complete(attempt.attemptId, code)).sessionId;
    };
    const cookieA = await session('a');
    const cookieB = await session('b');
    const api = await createApp(parseConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent' }), {
      auth, learningProgress: learners,
    });
    try {
      const url = '/api/v1/auth/learning/progress';
      const head = (cookie, id) => ({ host: '127.0.0.1:3001', cookie, 'x-masar-expected-user': id });
      const mutation = (cookie, id, payload) => api.inject({
        method: 'PATCH', url, payload,
        headers: { ...head(cookie, id), origin: 'http://127.0.0.1:5500', 'x-masar-auth': '1', 'content-type': 'application/json' },
      });
      const loaded = await api.inject({ method: 'GET', url, headers: head(cookieA, learnerA) });
      assert.equal(loaded.statusCode, 200, loaded.body);
      assert.deepEqual(loaded.json(), merged);
      const forbidden = await mutation(cookieB, learnerA, patch(5, chapter(1)));
      assert.equal(forbidden.statusCode, 403);
      assert.deepEqual(await learners.read(learnerA), merged);
      assert.deepEqual(await learners.read(learnerB), b);
      const changed = await mutation(cookieB, learnerB, patch(1, lab(1)));
      assert.equal(changed.statusCode, 200, changed.body);
      assert.deepEqual(changed.json(), { ...b, revision: 2, passedLabs: [1] });
      const stale = await mutation(cookieB, learnerB, patch(1, chapter(2, false)));
      assert.equal(stale.statusCode, 409);
      assert.equal(stale.json().error.code, 'CONFLICT');
      assert.deepEqual(await learners.read(learnerA), merged);
      assert.deepEqual(await learners.read(learnerB), changed.json());
      console.log('PASS: Real PostgreSQL through learning API, cookie swap isolation and HTTP 409');
    } finally {
      await api.close();
    }


    // Verify transaction rollback and revision exhaustion without altering the schema.
    await assert.rejects(withIdentity(rollbackLearner, async tx => {
      await tx`insert into masar.student_profiles(user_id) values (${rollbackLearner})`;
      await tx`insert into masar.student_learning_progress(user_id) values (${rollbackLearner})`;
      await tx`update masar.student_learning_progress set passed_labs_mask = 256`;
    }), e => e.code === '23514');
    assert.equal((await admin`select * from masar.student_profiles where user_id = ${rollbackLearner}`).length, 0);
    assert.equal((await admin`select * from masar.student_learning_progress where user_id = ${rollbackLearner}`).length, 0);
    await admin`update masar.student_learning_progress set revision = ${MAX_LEARNING_REVISION} where user_id = ${learnerA}`;
    const max = await learners.read(learnerA);
    assert.equal(max.revision, MAX_LEARNING_REVISION);
    assert.deepEqual(await learners.update(learnerA, patch(MAX_LEARNING_REVISION, chapter(7))), max);
    await assert.rejects(learners.update(learnerA, patch(MAX_LEARNING_REVISION, chapter(7, false))), LearningProgressUnavailableError);
    assert.deepEqual(await learners.read(learnerA), max);
    console.log('PASS: Learning atomic rollback and revision overflow protection');
  } finally {
    await admin`delete from masar.student_profiles where user_id in (${learnerA}, ${learnerB}, ${rollbackLearner})`;
    assert.equal((await admin`select * from masar.student_learning_progress where user_id in (${learnerA}, ${learnerB}, ${rollbackLearner})`).length, 0);
  }
});
