import tseslint from 'typescript-eslint';
export default tseslint.config(
  { ignores: ['build/**', 'node_modules/**'] },
  ...tseslint.configs.recommended,
  { files: ['tests/**/*.mjs'], rules: { '@typescript-eslint/no-unused-vars': 'error' } },
);
