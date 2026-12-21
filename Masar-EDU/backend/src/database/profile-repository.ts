import { drizzle } from 'drizzle-orm/postgres-js';
import { eq, sql } from 'drizzle-orm';

import type { openDatabase } from './connection.js';
import { studentProfiles } from './schema.js';

export type ProfileLocale = 'ar' | 'en';

export interface ProfilePatch {
  displayName?: string;
  locale?: ProfileLocale;
}

export interface StudentProfile {
  userId: string;
  displayName: string;
  locale: ProfileLocale;
  role: 'student';
  createdAt: string;
  updatedAt: string;
}

type ProfileRow = typeof studentProfiles.$inferSelect;

function normalizeIdentity(value: string): string {
  if (
    typeof value !== 'string' ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value)
  ) {
    throw new Error('Invalid profile identity');
  }

  return value.toLowerCase();
}

export function parseProfilePatch(
  value: unknown
): ProfilePatch {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value)
  ) {
    throw new Error('Invalid profile update');
  }

  const input = value as Record<string, unknown>;
  const keys = Object.keys(input);

  if (
    keys.length === 0 ||
    keys.some(
      key => key !== 'displayName' && key !== 'locale'
    )
  ) {
    throw new Error('Invalid profile update');
  }

  const patch: ProfilePatch = {};

  if (keys.includes('displayName')) {
    if (
      typeof input.displayName !== 'string' ||
      /\p{Cc}/u.test(input.displayName)
    ) {
      throw new Error('Invalid profile update');
    }

    const name = input.displayName.trim();

    if ([...name].length > 80) {
      throw new Error('Invalid profile update');
    }

    patch.displayName = name;
  }

  if (keys.includes('locale')) {
    if (
      input.locale !== 'ar' &&
      input.locale !== 'en'
    ) {
      throw new Error('Invalid profile update');
    }

    patch.locale = input.locale;
  }

  return patch;
}

function serialize(
  row: ProfileRow | undefined
): StudentProfile {
  if (
    !row ||
    row.role !== 'student' ||
    (row.locale !== 'ar' && row.locale !== 'en')
  ) {
    throw new Error('Profile unavailable');
  }

  return {
    userId: row.userId,
    displayName: row.displayName,
    locale: row.locale,
    role: row.role,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function createProfileRepository(
  client: ReturnType<typeof openDatabase>
) {
  const db = drizzle(client);

  async function run(
    identity: string,
    patch?: ProfilePatch
  ): Promise<StudentProfile> {
    const userId = normalizeIdentity(identity);

    return db.transaction(async tx => {
      // Identity exists only within this transaction.

      await tx.execute(sql`
        select set_config(
          'masar.user_id',
          ${userId},
          true
        )
      `);

      // explicitly insert only the authorized column

      await tx.execute(sql`
        insert into masar.student_profiles(user_id)
        values (${userId}::uuid)
        on conflict (user_id) do nothing
      `);

      if (patch) {
        const [updated] = await tx
          .update(studentProfiles)
          .set(patch)
          .where(eq(studentProfiles.userId, userId))
          .returning();

        return serialize(updated);
      }

      const [profile] = await tx
        .select()
        .from(studentProfiles)
        .where(eq(studentProfiles.userId, userId));

      return serialize(profile);
    });
  }

  async function readOrCreate(
    userId: string
  ): Promise<StudentProfile> {
    return run(userId);
  }

  async function update(
    userId: string,
    input: unknown
  ): Promise<StudentProfile> {
    return run(
      userId,
      parseProfilePatch(input)
    );
  }

  return Object.freeze({
    readOrCreate,
    update,
  });
}
