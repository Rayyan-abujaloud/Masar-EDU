import { defineConfig } from 'drizzle-kit';
// Offline schema validation only; canonical, reviewed SQL lives in migrations/.
export default defineConfig({ dialect: 'postgresql', schema: './src/database/schema.ts', out: './drizzle-generated' });
