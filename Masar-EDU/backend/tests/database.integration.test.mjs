// Explicit disposable local PostgreSQL only.
// All student identities used below are synthetic test fixtures.

import test from 'node:test';
import { createProfileRepository } from '../build/database/profile-repository.js';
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

  assert.equal(files.length, 2);

  const applied = await applyMigrations(
    admin,
    files
  );

  assert.ok([0, 1, 2].includes(applied));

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
        name: '0003_rollback_test.sql',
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
  assert.equal(Number(rollback.history), 2);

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
  assert.equal(await catalog.schemaVersion(), 2);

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

  assert.equal(Number(rls.enabled), 5);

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
});
