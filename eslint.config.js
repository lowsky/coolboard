// @ts-check

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import configNext from 'eslint-config-next';
import prettierConfigRecommended from 'eslint-plugin-prettier/recommended';
import { defineConfig, includeIgnoreFile } from 'eslint/config';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const gitignorePath = path.resolve(__dirname, '.gitignore');

export default defineConfig([
  // Official Next.js flat config: next rules, react, react-hooks, import,
  // jsx-a11y, tseslint parser for .ts/.tsx, node+browser globals,
  // global ignores for .next/**, out/**, build/**, next-env.d.ts
  ...configNext,

  // Preserve the project's pre-existing choice of react/prop-types
  // (the official config sets it to 'off'). Scoped to the official config's
  // file set - the react plugin is only defined for those extensions.
  {
    files: ['**/*.{js,jsx,mjs,ts,tsx,mts,cts}'],
    rules: { 'react/prop-types': 'warn' },
  },

  // useDisableIntrospection (Yoga) and the local useAuth() are plugin
  // factories at module scope, not React hooks - known false positive
  // (the old config worked around it by scoping react-hooks to js/tsx)
  {
    files: ['app/api/graphql/route.ts'],
    rules: { 'react-hooks/rules-of-hooks': 'off' },
  },

  // Pothos resolver files intentionally use anonymous default-export objects
  { rules: { 'import/no-anonymous-default-export': 'off' } },

  js.configs.recommended,
  ...tseslint.configs.recommended,

  {
    // temporary until code get changed
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },

  prettierConfigRecommended,

  includeIgnoreFile(gitignorePath),
  {
    // ignore the smoketest folder and generated files; .agents is local
    // agent tooling (untracked) with vendored build bundles
    ignores: ['smoketest/', 'src/gql/', '.agents/'],
  },
]);
