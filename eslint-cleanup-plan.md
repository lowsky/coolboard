# ESLint Cleanup Plan — coolboard

**Companion to:** `eslint-evaluation.md` (findings, evidence, severity)
**Scope of this plan:**
1. **Task 1** — Fix the 2 existing prettier errors (`src/components/Board/Board.tsx`)
2. **Task 2** — Clean up the ESLint setup

**Explicitly out of scope** (tracked in the evaluation, not part of this plan):
- The permanent TypeScript 7 vs typescript-eslint fix (§Prerequisites documents the only local workaround available meanwhile)
- Adding a lint CI job
- **Adding a `lint:fix` script** (decided: not part of the cleanup)
- Migrating to oxlint/biome (decision step 2.5 handles the leftover files only)

**Suggested delivery:** two commits — (A) Task 1, (B) Task 2. Both are small and independently reviewable.

---

## Prerequisites — the verification blocker

`pnpm lint` currently **crashes at config load** (`typescript-eslint@8.73.0` refuses `typescript@7.0.2`), so **no lint or config change can be verified end-to-end with the committed dependency set** until that is fixed separately.

Every verification step in this plan therefore runs through the **local-only TS 6.0.3 side-by-side workaround** (the approach from the TypeScript 7.0 release notes). It touches only gitignored `node_modules/` — zero repo diff.

```bash
# 1) Stage typescript@6.0.3 in pnpm's virtual-store layout
mkdir -p node_modules/.pnpm/typescript@6.0.3_eval/node_modules
cd node_modules/.pnpm/typescript@6.0.3_eval
npm pack typescript@6.0.3 --silent
tar xzf typescript-6.0.3.tgz && mv package node_modules/typescript && rm typescript-6.0.3.tgz

# 2) Re-point every typescript peer symlink (17 links in this tree)
cd ../../../..
cd node_modules/.pnpm
for l in $(find . -maxdepth 3 -name typescript -type l); do
  t=$(readlink "$l")
  case "$t" in *typescript@7.0.2*)
    ln -sfn ../../typescript@6.0.3_eval/node_modules/typescript "$l"
  ;; esac
done

# 3) Verify every link resolves to 6.0.3
for l in $(find . -maxdepth 3 -name typescript -type l); do
  node -p "require('./$(dirname $l)/typescript/package.json').version"
done   # expect: 17 × "6.0.3"
```

**Restore when the plan is done (or at any time):**

```bash
cd <repo root>
rm -rf node_modules/.pnpm/typescript@6.0.3_eval
pnpm install            # re-links all 17 symlinks back to typescript@7.0.2
node -p "require('typescript/package.json').version"   # expect "7.0.2"
```

> Set up the workaround **before** starting Task 1, since its verification step is an ESLint run.

---

## Task 1 — Fix the 2 prettier errors

**File:** `src/components/Board/Board.tsx` (committed in HEAD, the dnd-kit migration)
**Errors (from `npx eslint src app server`):**

```
92:1   error  Delete `⏎`                                                                                  prettier/prettier
139:22 error  Replace `⏎······onDragStart={handleDragStart}⏎·····` with `·onDragStart={handleDragStart}`  prettier/prettier
```

Both are formatting-only; no code semantics change.

### Step 1.1 — Apply

```bash
npx prettier --write src/components/Board/Board.tsx
```

### Step 1.2 — Expected diff (exactly two hunks; reject anything else)

Hunk 1 — remove the stray blank line at 92 (double blank after the `moveCard` mutation):

```diff
   const [moveCard] = useMutation(MoveCard2Doc);
 
-
   const [activeCard, setActiveCard] = useState<Card | undefined>();
```

Hunk 2 — collapse the JSX opening tag (fits in 80 cols; `printWidth: 80`):

```diff
   return (
-    <DragDropProvider
-      onDragStart={handleDragStart}
-      onDragEnd={handleDragEnd}>
+    <DragDropProvider onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
```

Review with `git diff src/components/Board/Board.tsx` and confirm it contains **only** these two hunks.

### Step 1.3 — Verify

```bash
npx prettier --check src/components/Board/Board.tsx   # → passes (a "jsxBracketSameLine is deprecated" warning may still print; harmless here, removed in step 2.3)
npx eslint src app server                             # via §Prerequisites workaround → 0 errors, 0 warnings
```

**Done when:** `git diff` matches Step 1.2 exactly, and the full run is clean.

---

## Task 2 — Clean up the ESLint setup

Steps are ordered so each is independently verifiable. Steps 2.1–2.3 are the core; 2.4 is a decision; 2.5 is optional.

### Step 2.1 — Use the official `eslint-config-next` flat config

**Why:** the config is already installed but hand-wired around (`@next/eslint-plugin-next` + `@eslint/compat`'s `fixupPluginRules`). `eslint-config-next@16.4.6` exports a proper flat config (entries: `next` with 67 rules, `next/typescript` which sets the tseslint parser for `.ts/.tsx`, and global ignores for `.next/**`, `out/**`, `build/**`, `next-env.d.ts`). It also sets `languageOptions.globals: { ...browser, ...node }` (so `process` won't trigger `no-undef` in `.js` files) and covers `.jsx/.mjs/.cjs/.mts/.cts` which the manual `**/*.{js,ts,tsx}` glob misses. It bundles `eslint-plugin-react`, `eslint-plugin-react-hooks`, `eslint-plugin-import`, `eslint-plugin-jsx-a11y`, `globals` as its own dependencies — self-contained under pnpm's strict layout.

**Replace `eslint.config.js` with:**

```js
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
  // (the official config sets it to 'off')
  { rules: { 'react/prop-types': 'warn' } },

  js.configs.recommended,
  ...tseslint.configs.recommended,

  {
    // temporary until code get changed
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },

  prettierConfigRecommended,

  includeIgnoreFile(gitignorePath),
  {
    // ignore the smoketest folder and generated files
    ignores: ['smoketest/', 'src/gql/'],
  },
]);
```

Notes:
- `import configNext from 'eslint-config-next'` — the package is CJS exporting an array; the ESM default import is that array, spreadable.
- The `react/prop-types: 'warn'` override preserves today's behavior; if the team prefers the official default, delete that block (triage in 2.2 covers the flip).
- Dropped vs. old config: `fixupPluginRules` wiring, manual `react`/`react-hooks` entries (official config includes both), `settings: { react: { version: '19' } }` (not needed by the official config).

### Step 2.2 — Triage the newly-active rules

The official config additionally activates `eslint-plugin-import` and `eslint-plugin-jsx-a11y` (a11y rules at `warn`) and flips `react/no-unknown-property` / `react/jsx-no-target-blank` off. New findings are expected.

```bash
npx eslint src app server   # via §Prerequisites workaround
```

For each new finding, choose one:
- **Real issue** → fix the code (keep findings at zero, see Definition of Done), or
- **False positive / not wanted** → add a targeted rule override after `...configNext` (e.g. `{ rules: { 'jsx-a11y/alt-text': 'off' } }`) with a one-line comment justifying it.

Do **not** globally disable a plugin to make findings go away.

### Step 2.3 — Remove the deprecated `.prettierrc` option

`.prettierrc` currently contains:

```json
{
  "trailingComma": "es5",
  "singleQuote": true,
  "jsxBracketSameLine": true,
  "endOfLine": "lf",
  "printWidth": 80
}
```

`jsxBracketSameLine` was renamed `bracketSameLine` in Prettier 3. Prettier 3.10.1 **ignores it** (with a deprecation warning) — the codebase is in fact formatted with the v3 default (`false`).

⚠️ **Do not rename it to `"bracketSameLine": true`.** That activates the option, changes formatting of every multi-line JSX opening tag, and reflows the whole codebase. The safe cleanup codifies reality:

```json
{
  "trailingComma": "es5",
  "singleQuote": true,
  "endOfLine": "lf",
  "printWidth": 80
}
```

(If the team actually wants the original pre-Prettier-3 intent, that is a separate one-shot `npx prettier --write` decision with an explicit `bracketSameLine: true` — not part of this plan.)

**Verify no formatting drift:**

```bash
npx prettier --check src app server   # → all clean, no deprecated-option warning
```

### Step 2.4 — Remove now-unused devDependencies

The rewritten config no longer imports: `@eslint/compat`, `@next/eslint-plugin-next`, `@eslint/eslintrc` (was already unused), `eslint-plugin-react`, `eslint-plugin-react-hooks` (all provided inside `eslint-config-next`), and `eslint-config-prettier` (pulled in by `eslint-plugin-prettier/recommended`).

```bash
pnpm remove -D @eslint/compat @eslint/eslintrc @next/eslint-plugin-next \
  eslint-plugin-react eslint-plugin-react-hooks eslint-config-prettier
pnpm install --frozen-lockfile   # lockfile consistent
```

**Verify** the full run from Task 1.3 again (config must still load and pass after the removals).

Expected remaining lint-related devDeps: `eslint`, `@eslint/js`, `typescript-eslint`, `eslint-config-next`, `eslint-plugin-prettier`, `prettier`.

### Step 2.5 — DECISION: the untracked linter experiments

Untracked files in the tree: `.oxlintrc.json`, `.oxlintrc.json.bak`, `biome-example.json`, `smoketest/eslint.config.js`. None is wired to any script, and no linter binary for them is installed.

- **Default recommendation: delete all four.**
  ```bash
  mkdir -p /tmp/coolboard-linter-backup && cp .oxlintrc.json .oxlintrc.json.bak biome-example.json smoketest/eslint.config.js /tmp/coolboard-linter-backup/
  rm .oxlintrc.json .oxlintrc.json.bak biome-example.json smoketest/eslint.config.js
  ```
  (Untracked deletions are unrecoverable from git — hence the /tmp backup. If the oxlint migration is still a live plan, keep `.oxlintrc.json` in the tree and back up + delete the other three instead.)
- **Alternative:** commit `.oxlintrc.json` (modernized: drop the `correctness: off` + per-rule re-enable hack) as the start of an oxlint migration tracked separately. Not recommended in this task.

### Step 2.6 — OPTIONAL: widen lint scope to root files

Today `lint` targets `src app server`, leaving `next.config.js`, `instrumentation.js`, `codegen*.ts`, `config.cjs`, `prisma.config.ts`, `playwright.config.ts` unlinted. With the official config's ignores + `.gitignore`, the whole repo is safe to lint:

```json
"lint": "eslint ."
```

Only do this if the Step 2.2 triage culture is in place; root files may surface new findings (e.g. `no-undef` in `.js` files is handled by the official config's node globals, but `js.configs.recommended` may still flag something). If findings appear, fix or triage them as in 2.2. If this feels out of scope for the PR, skip 2.6 entirely — it is independent.

---

## Final verification (after all steps, workaround active)

| Check | Command | Expected |
|---|---|---|
| Full lint | `npx eslint src app server` | 0 errors, 0 warnings |
| Whole-repo lint (only if 2.6 done) | `npx eslint .` | 0 errors, 0 warnings |
| Prettier | `npx prettier --check src app server` | all files pass, **no deprecation warning** |
| Deps consistent | `pnpm install --frozen-lockfile` | success, no lockfile churn |
| `Board.tsx` diff | `git diff src/components/Board/Board.tsx` | exactly the two Step 1.2 hunks |
| Tree clean of experiments | `git status --short` | no linter experiment files (unless 2.5 alternative chosen) |
| Known limitation (documented, not fixed here) | `pnpm lint` (after restoring real deps) | still exits 2 — TS 7 / typescript-eslint mismatch, tracked in `eslint-evaluation.md` §1 |

Then restore the real dependency tree:

```bash
rm -rf node_modules/.pnpm/typescript@6.0.3_eval
pnpm install
node -p "require('typescript/package.json').version"   # "7.0.2"
```

## Rollback

Everything this plan touches in tracked files:

```bash
git checkout -- eslint.config.js .prettierrc package.json pnpm-lock.yaml src/components/Board/Board.tsx
```

Untracked deletions (2.5) recover from the `/tmp/coolboard-linter-backup/` copy.

## Effort estimate

| Task | Estimate |
|---|---|
| Task 1 (prettier fix) | ~10 min |
| Task 2 (steps 2.1–2.5) | ~1–2 h, dominated by 2.2 triage |
| Step 2.6 (optional) | +30 min incl. triage |
