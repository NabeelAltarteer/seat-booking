import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import ts from 'typescript-eslint';

export default defineConfig(
  globalIgnores(['**/dist/', '**/.next/', '**/next-env.d.ts']),
  js.configs.recommended,
  ts.configs.recommended,
  { rules: { 'max-lines': ['error', 300] } },
  { files: ['web/**'], extends: [reactHooks.configs.flat.recommended] },
  // The tests read whatever the API sent, so the response body has no fixed type.
  { files: ['api/test/**'], rules: { '@typescript-eslint/no-explicit-any': 'off' } },
);
