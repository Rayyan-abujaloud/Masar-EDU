// Restore into a disposable local database only.
// Supports schema versions 1 and 2.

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
    result !== '2|1|7|26|2'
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

  if (version === 2) {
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
