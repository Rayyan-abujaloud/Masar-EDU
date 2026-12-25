import { drizzle } from 'drizzle-orm/postgres-js';
import { eq, sql } from 'drizzle-orm';
import type { openDatabase } from './connection.js';
import { studentProfileDetails } from './schema.js';
import { parseAcademicPatch, type AcademicDetails, type AcademicPatch, type StudentDetails } from './profile-details-contract.js';

type Row = typeof studentProfileDetails.$inferSelect;
function serialize(row: Row | undefined): StudentDetails {
  if (!row) throw new Error('Academic profile unavailable');
  // Explicit projection: never return future private columns automatically.
  const details = parseAcademicPatch({
    university: row.university, major: row.major, bio: row.bio, learningGoal: row.learningGoal,
    academicYear: row.academicYear, weeklyGoalMinutes: row.weeklyGoalMinutes,
    programmingLevel: row.programmingLevel, learningFormat: row.learningFormat,
    preferredLanguages: row.preferredLanguages,
  }) as AcademicDetails;
  return { ...details, userId: row.userId, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}

export function createProfileDetailsRepository(client: ReturnType<typeof openDatabase>) {
  const db = drizzle(client);
  async function run(identity: string, patch?: AcademicPatch): Promise<StudentDetails> {
    if (typeof identity !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(identity)) {
      throw new Error('Invalid profile identity');
    }
    const userId = identity.toLowerCase();
    return db.transaction(async tx => {
      await tx.execute(sql`select set_config('masar.user_id', ${userId}, true)`);
      await tx.execute(sql`insert into masar.student_profiles(user_id) values (${userId}::uuid) on conflict (user_id) do nothing`);
      await tx.execute(sql`insert into masar.student_profile_details(user_id) values (${userId}::uuid) on conflict (user_id) do nothing`);
      if (patch) {
        const [row] = await tx.update(studentProfileDetails).set(patch)
          .where(eq(studentProfileDetails.userId, userId)).returning();
        return serialize(row);
      }
      const [row] = await tx.select().from(studentProfileDetails).where(eq(studentProfileDetails.userId, userId));
      return serialize(row);
    });
  }
  return Object.freeze({
    readOrCreate: (userId: string) => run(userId),
    update: async (userId: string, input: unknown) => run(userId, parseAcademicPatch(input)),
  });
}
