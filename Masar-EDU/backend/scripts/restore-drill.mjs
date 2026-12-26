// Restore into a disposable local database only.
// Supports schema versions 1, 2, 3 and 4.

import { spawn } from 'node:child_process';
import { open } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(
  new URL('../../', import.meta.url)
);

const target =
  'masar_restore_' + randomBytes(6).toString('hex');

const base = [
  'compose',
  '-f',
  'docker-compose.db-test.yml',
  'exec',
  '-T',
  'db-test',
];

let created = false;
let input;
let stage = 'initialization';

function exec(args, stdin = 'ignore', capture = false) {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', [...base, ...args], {
      cwd: root,
      stdio: [
        stdin,
        capture ? 'pipe' : 'ignore',
        'ignore',
      ],
      windowsHide: true,
    });

    let output = '';

    if (capture) {
      child.stdout.on('data', chunk => {
        output += chunk.toString();
      });
    }

    child.once('error', reject);

    child.once('close', code => {
      if (code === 0) {
        resolve(output.trim());
      } else {
        reject(new Error('Local Docker command failed'));
      }
    });
  });
}

function query(sql) {
  return exec([
    'psql',
    '-U',
    'postgres',
    '-d',
    target,
    '-qAt',
    '-v',
    'ON_ERROR_STOP=1',
    '-c',
    sql,
  ], 'ignore', true);
}

try {
  if (process.argv[2]) {
    input = await open(process.argv[2], 'r');
  }

  stage = 'create disposable database';

  await exec([
    'createdb',
    '-U',
    'postgres',
    target,
  ]);

  created = true;

  stage = 'restore scoped database';

  const restoreArgs = [
    'pg_restore',
    '-U',
    'postgres',
    '-d',
    target,
    '--no-owner',
    '--no-acl',
    '--exit-on-error',
  ];

  if (input) {
    await exec(restoreArgs, input.fd);
  } else {
    const dump = `/tmp/${target}.dump`;

    try {
      await exec([
        'pg_dump',
        '-U',
        'postgres',
        '-d',
        'masar_test',
        '--format=custom',
        '--schema=masar',
        '--schema=masar_migrations',
        '--file=' + dump,
      ]);

      await exec([...restoreArgs, dump]);
    } finally {
      await exec(['rm', '-f', dump])
        .catch(() => {});
    }
  }

  stage = 'validate restored schema';

  const result = await query(`
    SELECT
      version || '|' ||
      (SELECT count(*) FROM masar.courses) || '|' ||
      (SELECT count(*) FROM masar.chapters) || '|' ||
      (SELECT count(*) FROM masar.concepts) || '|' ||
      (SELECT count(*) FROM masar_migrations.history)
    FROM masar.schema_state
    WHERE id = 1
  `);

  if (
    result !== '1|1|7|26|1' &&
    result !== '2|1|7|26|2' &&
    result !== '3|1|7|26|3' &&
    result !== '4|1|7|26|4'
  ) {
    throw new Error('Restored catalog validation failed');
  }

  const version = Number(result.split('|')[0]);

  stage = 'restore restricted catalog privileges';

  await query(`
    REVOKE ALL ON SCHEMA masar, masar_migrations
    FROM PUBLIC, masar_runtime;

    REVOKE ALL ON ALL TABLES
    IN SCHEMA masar, masar_migrations
    FROM PUBLIC, masar_runtime;

    GRANT USAGE ON SCHEMA masar
    TO masar_runtime;

    GRANT SELECT ON
      masar.schema_state,
      masar.courses,
      masar.chapters,
      masar.concepts
    TO masar_runtime;
  `);

  const catalogPermissions = await query(`
    SELECT
      has_table_privilege(
        'masar_runtime', 'masar.courses', 'SELECT'
      )
      AND NOT has_table_privilege(
        'masar_runtime', 'masar.courses', 'INSERT'
      )
      AND NOT has_table_privilege(
        'masar_runtime', 'masar.courses', 'UPDATE'
      )
      AND NOT has_schema_privilege(
        'masar_runtime', 'masar_migrations', 'USAGE'
      )
  `);

  if (catalogPermissions !== 't') {
    throw new Error('Catalog permissions validation failed');
  }

  if (version >= 2) {
    stage = 'restore student profile privileges';

    await query(`
      REVOKE ALL ON TABLE masar.student_profiles
      FROM PUBLIC, masar_runtime;

      REVOKE ALL ON FUNCTION
        masar.update_student_profile_timestamp()
      FROM PUBLIC, masar_runtime;

      GRANT SELECT
      ON masar.student_profiles
      TO masar_runtime;

      GRANT INSERT (user_id)
      ON masar.student_profiles
      TO masar_runtime;

      GRANT UPDATE (display_name, locale)
      ON masar.student_profiles
      TO masar_runtime;

      DO $$
      DECLARE api_role text;
      BEGIN
        FOR api_role IN
          SELECT rolname
          FROM pg_roles
          WHERE rolname IN (
            'anon',
            'authenticated',
            'service_role'
          )
        LOOP
          EXECUTE format(
            'REVOKE ALL ON SCHEMA masar, masar_migrations FROM %I',
            api_role
          );

          EXECUTE format(
            'REVOKE ALL ON ALL TABLES IN SCHEMA masar, masar_migrations FROM %I',
            api_role
          );

          EXECUTE format(
            'REVOKE ALL ON FUNCTION masar.update_student_profile_timestamp() FROM %I',
            api_role
          );
        END LOOP;
      END;
      $$;
    `);

    stage = 'validate profile permissions';

    const profilePermissions = await query(`
      SELECT
        has_table_privilege(
          'masar_runtime',
          'masar.student_profiles',
          'SELECT'
        )
        AND has_column_privilege(
          'masar_runtime',
          'masar.student_profiles',
          'user_id',
          'INSERT'
        )
        AND has_column_privilege(
          'masar_runtime',
          'masar.student_profiles',
          'display_name',
          'UPDATE'
        )
        AND has_column_privilege(
          'masar_runtime',
          'masar.student_profiles',
          'locale',
          'UPDATE'
        )
        AND NOT has_column_privilege(
          'masar_runtime',
          'masar.student_profiles',
          'role',
          'UPDATE'
        )
        AND NOT has_column_privilege(
          'masar_runtime',
          'masar.student_profiles',
          'user_id',
          'UPDATE'
        )
        AND NOT has_column_privilege(
          'masar_runtime',
          'masar.student_profiles',
          'role',
          'INSERT'
        )
        AND NOT has_table_privilege(
          'masar_runtime',
          'masar.student_profiles',
          'DELETE'
        )
        AND NOT has_table_privilege(
          'masar_runtime',
          'masar.student_profiles',
          'TRUNCATE'
        )
        AND (
          SELECT relrowsecurity
          FROM pg_class
          WHERE oid = 'masar.student_profiles'::regclass
        )
        AND (
          SELECT count(*) = 3
          FROM pg_policies
          WHERE schemaname = 'masar'
            AND tablename = 'student_profiles'
        )
    `);

    if (profilePermissions !== 't') {
      throw new Error('Profile privileges validation failed');
    }

    stage = 'validate restored RLS behavior';

    await query(`
      BEGIN;

      SET LOCAL ROLE masar_runtime;

      DO $$
      DECLARE
        student_a uuid := gen_random_uuid();
        student_b uuid := gen_random_uuid();
        visible_count integer;
      BEGIN
        PERFORM set_config('masar.user_id', '', true);

        SELECT count(*) INTO visible_count
        FROM masar.student_profiles;

        IF visible_count <> 0 THEN
          RAISE EXCEPTION 'Unprotected profiles';
        END IF;

        PERFORM set_config(
          'masar.user_id',
          student_a::text,
          true
        );

        INSERT INTO masar.student_profiles(user_id)
        VALUES (student_a);

        UPDATE masar.student_profiles
        SET display_name = 'Restore Test A'
        WHERE user_id = student_a;

        PERFORM set_config(
          'masar.user_id',
          student_b::text,
          true
        );

        INSERT INTO masar.student_profiles(user_id)
        VALUES (student_b);

        PERFORM set_config(
          'masar.user_id',
          student_a::text,
          true
        );

        SELECT count(*) INTO visible_count
        FROM masar.student_profiles;

        IF visible_count <> 1 THEN
          RAISE EXCEPTION 'Profile isolation failed';
        END IF;

        IF EXISTS (
          SELECT 1
          FROM masar.student_profiles
          WHERE user_id = student_b
        ) THEN
          RAISE EXCEPTION 'Cross-account visibility';
        END IF;
      END;
      $$;

      ROLLBACK;
    `);

    console.log(
      'PASS: Restored student profile permissions and RLS'
    );
  }

  if (version >= 3) {
    stage = 'restore academic profile privileges';
    await query(`
      REVOKE ALL ON TABLE masar.student_profile_details FROM PUBLIC, masar_runtime;
      GRANT SELECT ON masar.student_profile_details TO masar_runtime;
      GRANT INSERT (user_id) ON masar.student_profile_details TO masar_runtime;
      GRANT UPDATE (university, major, bio, learning_goal, academic_year,
        programming_level, weekly_goal_minutes, learning_format, preferred_languages)
      ON masar.student_profile_details TO masar_runtime;
    `);
    stage = 'validate restored academic profile permissions';
    const detailsPermissions = await query(`
      SELECT
        has_table_privilege('masar_runtime', 'masar.student_profile_details', 'SELECT')
        AND NOT has_table_privilege('masar_runtime', 'masar.student_profile_details', 'DELETE')
        AND NOT has_table_privilege('masar_runtime', 'masar.student_profile_details', 'TRUNCATE')
        AND (
          SELECT bool_and(
            has_column_privilege('masar_runtime', 'masar.student_profile_details', attname, 'INSERT') = (attname = 'user_id')
            AND has_column_privilege('masar_runtime', 'masar.student_profile_details', attname, 'UPDATE') =
              (attname IN ('university', 'major', 'bio', 'learning_goal', 'academic_year',
                'programming_level', 'weekly_goal_minutes', 'learning_format', 'preferred_languages'))
          )
          FROM pg_attribute
          WHERE attrelid = 'masar.student_profile_details'::regclass AND attnum > 0 AND NOT attisdropped
        )
        AND (SELECT relrowsecurity FROM pg_class WHERE oid = 'masar.student_profile_details'::regclass)
        AND (SELECT count(*) = 3 FROM pg_policies
          WHERE schemaname = 'masar' AND tablename = 'student_profile_details')
    `);
    if (detailsPermissions !== 't') throw new Error('Academic profile privileges validation failed');
    stage = 'validate restored academic profile isolation';
    await query(`
      BEGIN;
      SET LOCAL ROLE masar_runtime;
      DO $$
      DECLARE
        a uuid := gen_random_uuid();
        b uuid := gen_random_uuid();
        changed_count integer;
      BEGIN
        PERFORM set_config('masar.user_id', '', true);
        IF EXISTS (SELECT 1 FROM masar.student_profile_details) THEN
          RAISE EXCEPTION 'Academic details visible without identity';
        END IF;
        PERFORM set_config('masar.user_id', a::text, true);
        INSERT INTO masar.student_profiles(user_id) VALUES (a);
        INSERT INTO masar.student_profile_details(user_id) VALUES (a);
        UPDATE masar.student_profile_details SET major = 'Restore sample' WHERE user_id = a;
        PERFORM set_config('masar.user_id', b::text, true);
        INSERT INTO masar.student_profiles(user_id) VALUES (b);
        INSERT INTO masar.student_profile_details(user_id) VALUES (b);
        IF (SELECT count(*) FROM masar.student_profile_details) <> 1
          OR EXISTS (SELECT 1 FROM masar.student_profile_details WHERE user_id = a) THEN
          RAISE EXCEPTION 'Academic details isolation failed';
        END IF;
        UPDATE masar.student_profile_details SET major = 'Blocked' WHERE user_id = a;
        GET DIAGNOSTICS changed_count = ROW_COUNT;
        IF changed_count <> 0 THEN RAISE EXCEPTION 'Cross-account update'; END IF;
        PERFORM set_config('masar.user_id', a::text, true);
        IF NOT EXISTS (SELECT 1 FROM masar.student_profile_details WHERE user_id = a AND major = 'Restore sample') THEN
          RAISE EXCEPTION 'Own academic data missing';
        END IF;
      END;
      $$;
      ROLLBACK;
    `);
    console.log('PASS: Restored academic profile permissions and RLS');
  }

  if (version >= 4) {
    stage = 'restore learning progress privileges';
    await query(`
      REVOKE ALL ON TABLE masar.student_learning_progress FROM PUBLIC, masar_runtime;
      GRANT SELECT ON masar.student_learning_progress TO masar_runtime;
      GRANT INSERT (user_id) ON masar.student_learning_progress TO masar_runtime;
      GRANT UPDATE (revision, completed_chapters_mask, passed_labs_mask)
      ON masar.student_learning_progress TO masar_runtime;

      DO $$
      DECLARE api_role text;
      BEGIN
        FOR api_role IN SELECT rolname FROM pg_roles
          WHERE rolname IN ('anon', 'authenticated', 'service_role')
        LOOP
          EXECUTE format('REVOKE ALL ON TABLE masar.student_learning_progress FROM %I', api_role);
        END LOOP;
      END;
      $$;
    `);
    stage = 'validate restored learning progress permissions';
    const learningPermissions = await query(`
      SELECT
        has_table_privilege('masar_runtime', 'masar.student_learning_progress', 'SELECT')
        AND NOT has_table_privilege('masar_runtime', 'masar.student_learning_progress',
          'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        AND (
          SELECT bool_and(
            has_column_privilege('masar_runtime', 'masar.student_learning_progress', attname, 'INSERT') = (attname = 'user_id')
            AND has_column_privilege('masar_runtime', 'masar.student_learning_progress', attname, 'UPDATE')
              = (attname IN ('revision', 'completed_chapters_mask', 'passed_labs_mask'))
            AND NOT has_column_privilege('masar_runtime', 'masar.student_learning_progress', attname, 'REFERENCES')
          )
          FROM pg_attribute
          WHERE attrelid = 'masar.student_learning_progress'::regclass AND attnum > 0 AND NOT attisdropped
        )
        AND (SELECT relrowsecurity FROM pg_class WHERE oid = 'masar.student_learning_progress'::regclass)
        AND (SELECT count(*) = 3 FROM pg_policies WHERE schemaname = 'masar' AND tablename = 'student_learning_progress')
        AND NOT EXISTS (
          SELECT 1 FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role')
          AND (has_table_privilege(rolname, 'masar.student_learning_progress', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
            OR has_any_column_privilege(rolname, 'masar.student_learning_progress', 'SELECT,INSERT,UPDATE,REFERENCES'))
        )
        AND EXISTS (
          SELECT 1 FROM pg_roles WHERE rolname = 'masar_runtime'
          AND NOT (rolsuper OR rolcreaterole OR rolcreatedb OR rolinherit OR rolbypassrls OR rolreplication)
        )
        AND NOT EXISTS (
          SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.member WHERE r.rolname = 'masar_runtime'
        )
    `);
    if (learningPermissions !== 't') throw new Error('Learning progress privileges validation failed');

    stage = 'validate restored learning progress isolation';
    await query(`
      BEGIN;
      SET LOCAL ROLE masar_runtime;
      DO $$
      DECLARE
        a uuid := gen_random_uuid();
        b uuid := gen_random_uuid();
        changed_count integer;
      BEGIN
        PERFORM set_config('masar.user_id', '', true);
        IF EXISTS (SELECT 1 FROM masar.student_learning_progress) THEN
          RAISE EXCEPTION 'Learning progress visible without identity';
        END IF;
        PERFORM set_config('masar.user_id', a::text, true);
        INSERT INTO masar.student_profiles(user_id) VALUES (a);
        INSERT INTO masar.student_learning_progress(user_id) VALUES (a);
        UPDATE masar.student_learning_progress
        SET completed_chapters_mask = 1, passed_labs_mask = 128, revision = 1
        WHERE user_id = a AND revision = 0;
        IF NOT FOUND THEN RAISE EXCEPTION 'Own learning progress update failed'; END IF;
        PERFORM set_config('masar.user_id', b::text, true);
        INSERT INTO masar.student_profiles(user_id) VALUES (b);
        INSERT INTO masar.student_learning_progress(user_id) VALUES (b);
        IF (SELECT count(*) FROM masar.student_learning_progress) <> 1
          OR EXISTS (SELECT 1 FROM masar.student_learning_progress WHERE user_id = a) THEN
          RAISE EXCEPTION 'Learning progress isolation failed';
        END IF;
        UPDATE masar.student_learning_progress SET revision = 8 WHERE user_id = a;
        GET DIAGNOSTICS changed_count = ROW_COUNT;
        IF changed_count <> 0 THEN RAISE EXCEPTION 'Cross-account learning update'; END IF;
        PERFORM set_config('masar.user_id', a::text, true);
        IF NOT EXISTS (SELECT 1 FROM masar.student_learning_progress WHERE user_id = a
          AND revision = 1 AND completed_chapters_mask = 1 AND passed_labs_mask = 128) THEN
          RAISE EXCEPTION 'Own learning progress missing';
        END IF;
        BEGIN
          UPDATE masar.student_learning_progress SET completed_chapters_mask = 128 WHERE user_id = a;
          RAISE EXCEPTION 'Learning progress constraint missing';
        EXCEPTION WHEN check_violation THEN
          NULL;
        END;
      END;
      $$;
      ROLLBACK;
    `);
    console.log('PASS: Restored learning progress permissions and RLS');
  }

  console.log(
    `Local restore drill: PASSED ` +
    `(schema ${version}, 1 course, 7 chapters, ` +
    `26 concepts, ${version} migrations, restricted ACL).`
  );

} catch {
  console.error(
    `Local restore drill failed at ${stage}. ` +
    'Verify the disposable db-test container.'
  );

  process.exitCode = 1;
} finally {
  if (input) {
    await input.close();
  }

  if (created) {
    await exec([
      'dropdb',
      '-U',
      'postgres',
      target,
    ]).catch(() => {
      console.error(
        'Could not remove temporary restore database:',
        target
      );

      process.exitCode = 1;
    });
  }
}
