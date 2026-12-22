import { drizzle } from 'drizzle-orm/postgres-js';
import { asc, eq } from 'drizzle-orm';
import type { openDatabase } from './connection.js';
import { schemaState, courses, chapters, concepts } from './schema.js';
export const EXPECTED_SCHEMA_VERSION = 2;
export function createCatalogRepository(client: ReturnType<typeof openDatabase>) {
  const db = drizzle(client);
  return {
    async schemaVersion() {
      const [row] = await db.select({ version: schemaState.version }).from(schemaState).where(eq(schemaState.id, 1));
      return row?.version ?? null;
    },
    async listCourses() { return db.select().from(courses).orderBy(asc(courses.slug)); },
    async listChapters(courseSlug: string) { return db.select().from(chapters).where(eq(chapters.courseSlug, courseSlug)).orderBy(asc(chapters.number)); },
    async listConcepts(courseSlug: string) { return db.select().from(concepts).where(eq(concepts.courseSlug, courseSlug)).orderBy(asc(concepts.chapterNumber), asc(concepts.key)); },
    async probe() {
      const [identity] = await client`select current_user as role`;
      if (identity?.role !== 'masar_runtime') throw new Error('Unexpected database role');
      const [row] = await client`select version, (select count(*) from masar.courses) as courses, (select count(*) from masar.chapters) as chapters, (select count(*) from masar.concepts) as concepts from masar.schema_state where id = 1`;
      return row?.version === EXPECTED_SCHEMA_VERSION && Number(row.courses) > 0 && Number(row.chapters) > 0 && Number(row.concepts) > 0;
    },
  };
}
