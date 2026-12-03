# ESLint Evaluation — coolboard

**Date:** 2026-11-29
**Scope:** ESLint setup, coverage, enforcement, and health of the linted code
**Environment note:** evaluated on Node v24.22.3 (project `engines` asks for 26.x); pnpm 12.21.0. Dependencies were installed with `pnpm install --frozen-lockfile`.

---

## Verdict

**The ESLint configuration is healthy and the codebase is nearly lint-clean — but ESLint is dead in the committed state.** `pnpm lint` crashes on every run (hard incompatibility between `typescript@7.0.2` and `typescript-eslint@8.73.0`), lint is not wired into `next build`/`next dev`, no CI job runs it, and no editor integration exists. Effective enforcement today: **0 files**.

---

## 1. CRITICAL — `pnpm lint` is broken (crash, zero files linted)

`package.json` declares:

- `typescript: 7.0.2` (devDependency)
- `typescript-eslint: 8.73.0` (devDependency)

`eslint.config.js` imports `typescript-eslint`, which throws at load time:

```
typescript-eslint does not support TS 7.0.
Error: typescript-eslint does not support TS 7.0.
    at Object.<anonymous> (.../node_modules/typescript-eslint/dist/index.js:52:11)
ESLint: 10.15.0
[ELIFECYCLE] Command failed with exit code 2.
```

- typescript-eslint 8.73 supports TypeScript up to 6.x. TS ≥ 7.1 support is tracked in [typescript-eslint#10940](https://github.com/typescript-eslint/typescript-eslint/issues/10940) (not yet shipped in 8.73).
- The crash is a **config-load** failure: no file is parsed, no rule runs, exit code 2.
- The `smoketest/eslint.config.js` (untracked) imports `typescript-eslint` too — it would crash identically.
- **`eslint-config-next@16.4.6` also requires `typescript-eslint` internally** (plus `eslint-plugin-import`, `eslint-plugin-jsx-a11y`, `globals` as its own deps) — it crashes the same way. So both the current manual wiring *and* the official Next config are unusable until the TS version mismatch is resolved.
- Root cause is dep drift: Renovate bumps `eslint`, `typescript`, `typescript-eslint` independently; the incompatibility was introduced silently.

**Workaround verified during this evaluation (not a fix):** run typescript-eslint against the TS 6 API side-by-side (the approach from the TypeScript 7.0 release notes) by re-linking the `typescript` peer symlinks inside `node_modules/.pnpm/**/node_modules/typescript` to a staged `typescript@6.0.3`. With that in place the real committed config runs fine (see §3).

---

## 2. CRITICAL — zero enforcement anywhere

| Gate | Lint? |
|---|---|
| `next build` | **No.** This Next 16.4.6 has no ESLint integration in `next/dist` (build + dev verified: only comment markers and a `next-info` version print reference eslint). The bundled doc `node_modules/next/dist/docs/.../config/02-eslint.md` describes the *old* build-time behavior ("reports ESLint errors during builds by default") — stale relative to the code. |
| `next dev` | **No** (same check; Turbopack hot-reloader has no eslint path). |
| CircleCI (`.circleci/config.yml`) | **No** — Cypress e2e only. |
| GitHub Actions (`.github/workflows/`) | **No** — Neon branch cleanup only. |
| Editor (`.vscode/`) | **Empty** — no `settings.json`, no eslint/oxlint integration. |
| `pnpm lint` script | Exists, but **crashes** (§1). |

There is no safety net. Lint findings cannot block a merge or a deploy.

---

## 3. Code quality when lint actually runs (good)

Using the TS 6.0.3 side-by-side workaround, the **real committed config** was executed:

```
$ npx eslint src app server
→ 81 files linted, 1.8 s
→ 2 errors, 0 warnings
```

Both errors are `prettier/prettier` formatting in `src/components/Board/Board.tsx` (introduced by the dnd-kit migration, commit `55122ca9`):

```
src/components/Board/Board.tsx
  92:1   error  Delete `⏎`                                  prettier/prettier
  139:22 error  Replace `⏎······onDragStart…⏎·····` with `·onDragStart…`  prettier/prettier
```

Confirmed against `npx prettier` CLI: exactly two hunks — one stray blank line (line 92, double blank after `moveCard`), and a JSX opening tag that fits in 80 cols but is split across lines. See `eslint-cleanup-plan.md` (Task 1) for the exact diff.

**Interpretation:** the codebase is effectively lint-clean; the rule set is not producing debt. The problem is purely toolchain/enforcement, not code.

---

## 4. Coverage analysis (intentional and consistent)

- `lint` script targets `src app server`; config ignores `smoketest/`, `src/gql/` (generated GraphQL), and `.gitignore` (which excludes `server/src/schema/generated`).
- Math checks out: 94 `.ts/.tsx/.js` files in scope − 13 generated = **81 linted**. No accidental leakage or gaps.
- Not covered (by design or accident):
  - Root files: `next.config.js`, `instrumentation.js`, `codegen*.ts`, `config.cjs`, `prisma.config.ts`, `playwright.config.ts` — outside `src app server`.
  - `smoketest/` — has its own (untracked, dead) config; no lint script there.
  - File globs `**/*.{js,ts,tsx}` miss `.jsx/.mjs/.cjs/.mts/.cts` — moot in practice (no such files in scope) but the official Next config (see §5) does cover them.

---

## 5. Config file issues (`eslint.config.js`, minor)

| # | Issue | Detail |
|---|---|---|
| 1 | `eslint-config-next` installed but unused | Config hand-wires `@next/eslint-plugin-next` via `fixupPluginRules` from `@eslint/compat` and spreads `recommended`/`core-web-vitals` rules. The installed `eslint-config-next@16.4.6` exports a proper **flat config** (3 entries: `next` w/ 67 rules, `next/typescript` sets the tseslint parser for `.ts/.tsx`, global ignores for `.next/out/build/next-env.d.ts`). It also sets `globals: { ...browser, ...node }` and covers `.jsx/.mjs/.cjs/.mts/.cts`. Drop-in replacement. |
| 2 | Behavior deltas if switching to the official config | Official config sets `react/prop-types: off` (current: `warn`), adds `eslint-plugin-import` + `eslint-plugin-jsx-a11y` (a11y rules at `warn`), turns off `react/no-unknown-property` and `react/jsx-no-target-blank`. Expect a triage pass over new findings. |
| 3 | `@eslint/eslintrc` is a dead devDependency | Never imported by any config file. |
| 4 | `.prettierrc` uses removed option | `jsxBracketSameLine` was renamed `bracketSameLine` in Prettier 3. Prettier 3.10.1 prints `[warn] jsxBracketSameLine is deprecated.` and **ignores it** — the codebase is actually formatted with the v3 default (`false`). Do **not** blindly rename to `true` (that flips behavior and reflows every multi-line JSX tag); safe cleanup is to delete the key (or set explicit `false`). |
| 5 | Prettier runs as an ESLint rule | `eslint-plugin-prettier/recommended` makes every lint pass parse+format-check in ESLint. It works (1.8 s here) but the modern split is `prettier --check` + `eslint-config-prettier` (already in tree as a peer of the plugin). Perf is acceptable; keep or split is a judgment call — see cleanup plan. |
| 6 | `@typescript-eslint/no-explicit-any: 'off'` | Comment says "temporary until code get changed" — fine to keep, but it is debt; track it. |
| 7 | No type-aware linting | tseslint `recommended` only (no `projectService`/type-checked rules). Acceptable for speed; no TS-semantic rules run. |
| 8 | `lint` script has no `--fix` variant and no `prettier --check` variant | Manual `--fix` works fine today; see cleanup plan for what is deliberately **not** included (no new `lint:fix` script per decision). |

---

## 6. Abandoned migration debris (untracked files polluting the tree)

`git status` shows untracked, never-committed linter experiments:

- `.oxlintrc.json` + `.oxlintrc.json.bak` — an oxlint migration attempt. **`oxlint` is not in `devDependencies`** (no binary anywhere), so the config is inert. Notable smell: `"categories": { "correctness": "off" }` followed by ~50 correctness rules re-enabled one-by-one as `error` — a pattern from older oxlint versions that lacked category support; redundant on current oxlint.
- `biome-example.json` — a third linter (Biome 1.8.3 schema) example.
- `smoketest/eslint.config.js` — imports `typescript-eslint` (crashes on TS 7.0.2, §1) and is referenced by **no script** in `smoketest/package.json`.

Three different linter stacks coexist in the working tree. None of them is enforceable as-is.

---

## 7. Recommendations (priority order)

1. **Fix the TS 7 vs typescript-eslint crash** — options: (a) pin `typescript` to 6.x for linting only (pnpm alias, validated in this evaluation); (b) wait for / upgrade to a typescript-eslint release supporting TS ≥ 7.1 (#10940); (c) pin TypeScript 6.x project-wide. Nothing else in this evaluation can be *enforced* until one of these lands. *(Deliberately out of scope of the cleanup plan; tracked here.)*
2. **Add a lint CI step** (GitHub Actions is the simplest host) — the only real safety net; today every PR skips linting. *(Also out of scope of the cleanup plan.)*
3. **Perform the config cleanups + fix the 2 prettier errors** — detailed in **`eslint-cleanup-plan.md`**.
4. **Commit or delete** the oxlint/biome/smoketest experiments (§6) — part of the cleanup plan as a decision step.
5. If speed is the goal, **migrate to oxlint** as a follow-up project: install the binary, rework `.oxlintrc.json` (drop the category hack), delete the ESLint stack. The uncommitted config shows the intended shape; the crash in §1 makes "keep ESLint as-is" the high-maintenance path.

---

## Appendix — evidence

```
$ pnpm install --frozen-lockfile     # 5.7 s (warm store)
$ npx eslint --version                # v10.15.0
$ pnpm lint                           # → typescript-eslint does not support TS 7.0. / exit 2
$ npx eslint src app server           # (with TS 6.0.3 peer relink workaround)
                                      # → 81 files, 2 errors (both prettier/prettier), 1.8 s
$ npx eslint src app server -f json   # rule breakdown: {"prettier/prettier": 2}
$ npx prettier src/components/Board/Board.tsx 2>&1
                                      # → [warn] jsxBracketSameLine is deprecated.
$ node -e "require('eslint-config-next')"      # → same TS 7.0 crash (it bundles typescript-eslint)
$ grep -rln "eslint" node_modules/next/dist/build node_modules/next/dist/server
                                      # → no functional integration in Next 16.4.6
$ cat .circleci/config.yml; ls .github/workflows   # → no lint jobs
$ ls .vscode/                             # → empty
```
