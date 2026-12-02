# Migration plan: ESLint → oxlint (linting) + standalone Prettier (formatting)

Status: **ready for implementation** — config validated in-place, parity measured, cutover reversible.
Supersedes the oxlint/Biome out-of-scope note in `eslint-cleanup-plan.md` (decision D1 below).

## 1. Why

- `pnpm lint` is **currently broken**: `typescript-eslint@8.73.0` refuses `typescript@7.0.2`
  (`Error: typescript-eslint does not support TS 7.0`), crash at config load, exit 2.
  Renovate bumped TS to 7.0.2 on Nov 29; the typescript-eslint 8.x line caps at TS 5.x.
- Effective lint coverage today is the **144 enabled rules** resolved from `eslint.config.js`
  (flat config: `eslint-config-next` + `typescript-eslint` + `eslint-plugin-prettier` + 13
  hand-tuned overrides). Baseline with a temporary local TS 6.0.3 side-by-side shim
  (node_modules-only, reverted afterwards): **0 errors, 0 warnings** repo-wide, 1.8 s.
- No lint CI, no editor integration exists — cutover risk is low.
- oxlint 1.96: same rules universe, single Rust binary, **0.1–0.4 s** on this repo,
  `--fix`, JSON output, no JS dependency tree, unaffected by the TS 7 issue
  (no TypeScript compiler dependency in non-type-aware mode, see D3).

## 2. Decisions

| # | Decision |
|---|----------|
| D1 | oxlint replaces ESLint for **linting**. Prettier stays as a **standalone** formatting step (`eslint-plugin-prettier` and every conflict-off family removed). Verified safe: in the resolved ESLint config the unicorn/flowtype/babel/@babel/standard/vue/prettier rules are all explicitly **off** (prettier-conflict set) — zero active rules lost. The old `.oxlintrc.json` experiment's 55-rule `unicorn` re-enable set is dropped entirely. |
| D2 | **Strict parity**: mirror the 144 enabled ESLint rules into oxlint (131 direct matches + 3 cross-namespace = 134 rules; 10 accepted gaps, §5). Parity is per file type, not per rule name: `.js` files run 144 rules, `.ts/.tsx` run 130 (tseslint toggles 22 core rules per file type) — mirrored via an oxlint file-scope override (§3). |
| D3 | **No type-aware linting** (`typeCheck`/`typeAware` stay off). Keeps oxlint at <0.5 s and avoids creating a second TS-version-sensitive dependency. The ESLint stack was also non-type-aware (no `projectService` in the flat config). |
| D4 | The TS 7 / typescript-eslint blocker stays as-is during this migration (D4a: optional Phase 0 if the team wants `pnpm lint` working in the meantime; it is **not** a prerequisite — oxlint works regardless, and the cutover deletes the broken stack, which is the real fix). |
| D5 | oxlint `plugins` key is an **overwrite** of the base plugin set: we enable `eslint, typescript, react, jsx_a11y, nextjs` → the default-on `unicorn` (125 rules, all off in our ESLint baseline) and `oxc` plugins are excluded by construction. |

## 3. The new `.oxlintrc.json` (validated)

Derived mechanically: `eslint --print-config` on a `.tsx` and a `.js` entry → enabled sets →
name mapping (`eslint`→`eslint`, `@typescript-eslint`→`typescript`, `react-hooks`→`react`,
`jsx-a11y`→`jsx_a11y`, `@next/next/*`→`nextjs/*`) → union with original levels.

- 134 global rules (levels preserved: 131 `error`/`warn` mix from the ESLint baseline)
- one file-scope override for `**/*.ts,*.tsx,*.mts,*.cts`: 17 core rules off (JS-only in
  ESLint, e.g. `no-undef`, `no-redeclare`) + 4 core rules on (TS-only: `no-var`,
  `prefer-const`, `prefer-rest-params`, `prefer-spread`) — mirrors tseslint exactly
- one file-scope override for `app/api/graphql/route.ts`: `react/rules-of-hooks` off
  (module-scope Yoga plugin factories named `use*` — the known false positive the ESLint
  config already works around, with the same comment intent)
- `categories.correctness: "off"` + the explicit rule list = exactly the ESLint semantics,
  no unlisted rule can fire
- `env: { browser, node }` (parity with configNext globals — without this, `no-undef`
  false-positives on `process`/`console` in `instrumentation.js`)
- `options.respectEslintDisableDirectives: true` — 20 files carry `eslint-disable`
  comments; keeping them honored means cutover changes zero suppression semantics
- `ignorePatterns` = `.gitignore`-derived list from the old draft + `smoketest/**`,
  `src/gql/`, `server/src/schema/generated`, `.agents/`, `next-env.d.ts` (generated code)

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "env": {
    "browser": true,
    "node": true
  },
  "categories": {
    "correctness": "off"
  },
  "plugins": ["eslint", "typescript", "react", "jsx_a11y", "nextjs"],
  "ignorePatterns": [
    "node_modules",
    "coverage",
    "build",
    ".DS_Store",
    ".env",
    "**/.env.local",
    "**/.env.development.local",
    "**/.env.test.local",
    "**/.env.production.local",
    "npm-debug.log*",
    "pnpm-debug.log*",
    "yarn-debug.log*",
    "yarn-error.log*",
    ".pnp/",
    ".pnp.js",
    "**/.pnp.*",
    ".vercel",
    "/.next/",
    "/out/",
    "**/*.pem",
    "public/meta.json",
    "smoketest/**",
    "src/gql/",
    ".agents/",
    "server/src/schema/generated",
    "next-env.d.ts"
  ],
  "rules": {
    "eslint/constructor-super": "error",
    "eslint/for-direction": "error",
    "eslint/getter-return": "error",
    "eslint/no-array-constructor": "error",
    "eslint/no-async-promise-executor": "error",
    "eslint/no-case-declarations": "error",
    "eslint/no-class-assign": "error",
    "eslint/no-compare-neg-zero": "error",
    "eslint/no-cond-assign": "error",
    "eslint/no-const-assign": "error",
    "eslint/no-constant-binary-expression": "error",
    "eslint/no-constant-condition": "error",
    "eslint/no-control-regex": "error",
    "eslint/no-debugger": "error",
    "eslint/no-delete-var": "error",
    "eslint/no-dupe-class-members": "error",
    "eslint/no-dupe-else-if": "error",
    "eslint/no-dupe-keys": "error",
    "eslint/no-duplicate-case": "error",
    "eslint/no-empty": "error",
    "eslint/no-empty-character-class": "error",
    "eslint/no-empty-pattern": "error",
    "eslint/no-empty-static-block": "error",
    "eslint/no-ex-assign": "error",
    "eslint/no-extra-boolean-cast": "error",
    "eslint/no-fallthrough": "error",
    "eslint/no-func-assign": "error",
    "eslint/no-global-assign": "error",
    "eslint/no-import-assign": "error",
    "eslint/no-invalid-regexp": "error",
    "eslint/no-irregular-whitespace": "error",
    "eslint/no-loss-of-precision": "error",
    "eslint/no-misleading-character-class": "error",
    "eslint/no-new-native-nonconstructor": "error",
    "eslint/no-nonoctal-decimal-escape": "error",
    "eslint/no-obj-calls": "error",
    "eslint/no-prototype-builtins": "error",
    "eslint/no-redeclare": "error",
    "eslint/no-regex-spaces": "error",
    "eslint/no-self-assign": "error",
    "eslint/no-setter-return": "error",
    "eslint/no-shadow-restricted-names": "error",
    "eslint/no-sparse-arrays": "error",
    "eslint/no-this-before-super": "error",
    "eslint/no-unassigned-vars": "error",
    "eslint/no-undef": "error",
    "eslint/no-unreachable": "error",
    "eslint/no-unsafe-finally": "error",
    "eslint/no-unsafe-negation": "error",
    "eslint/no-unsafe-optional-chaining": "error",
    "eslint/no-unused-expressions": "error",
    "eslint/no-unused-labels": "error",
    "eslint/no-unused-private-class-members": "error",
    "eslint/no-unused-vars": "error",
    "eslint/no-useless-assignment": "error",
    "eslint/no-useless-backreference": "error",
    "eslint/no-useless-catch": "error",
    "eslint/no-useless-escape": "error",
    "eslint/no-with": "error",
    "eslint/preserve-caught-error": "error",
    "eslint/require-yield": "error",
    "eslint/use-isnan": "error",
    "eslint/valid-typeof": "error",
    "jsx_a11y/alt-text": "warn",
    "jsx_a11y/aria-props": "warn",
    "jsx_a11y/aria-proptypes": "warn",
    "jsx_a11y/aria-unsupported-elements": "warn",
    "jsx_a11y/role-has-required-aria-props": "warn",
    "jsx_a11y/role-supports-aria-props": "warn",
    "nextjs/google-font-display": "warn",
    "nextjs/google-font-preconnect": "warn",
    "nextjs/inline-script-id": "error",
    "nextjs/next-script-for-ga": "warn",
    "nextjs/no-assign-module-variable": "error",
    "nextjs/no-async-client-component": "warn",
    "nextjs/no-before-interactive-script-outside-document": "warn",
    "nextjs/no-css-tags": "warn",
    "nextjs/no-document-import-in-page": "error",
    "nextjs/no-duplicate-head": "error",
    "nextjs/no-head-element": "warn",
    "nextjs/no-head-import-in-document": "error",
    "nextjs/no-html-link-for-pages": "warn",
    "nextjs/no-img-element": "warn",
    "nextjs/no-page-custom-font": "warn",
    "nextjs/no-script-component-in-head": "error",
    "nextjs/no-styled-jsx-in-document": "warn",
    "nextjs/no-sync-scripts": "warn",
    "nextjs/no-title-in-document-head": "warn",
    "nextjs/no-typos": "warn",
    "nextjs/no-unwanted-polyfillio": "warn",
    "react/display-name": "error",
    "react/error-boundaries": "error",
    "react/exhaustive-deps": "warn",
    "react/globals": "error",
    "react/immutability": "error",
    "react/incompatible-library": "warn",
    "react/jsx-key": "error",
    "react/jsx-no-comment-textnodes": "error",
    "react/jsx-no-duplicate-props": "error",
    "react/jsx-no-undef": "error",
    "react/no-children-prop": "error",
    "react/no-danger-with-children": "error",
    "react/no-direct-mutation-state": "error",
    "react/no-find-dom-node": "error",
    "react/no-is-mounted": "error",
    "react/no-render-return-value": "error",
    "react/no-string-refs": "error",
    "react/no-unescaped-entities": "error",
    "react/preserve-manual-memoization": "error",
    "react/purity": "error",
    "react/refs": "error",
    "react/require-render-return": "error",
    "react/rules-of-hooks": "error",
    "react/set-state-in-effect": "error",
    "react/set-state-in-render": "error",
    "react/static-components": "error",
    "react/unsupported-syntax": "warn",
    "react/use-memo": "error",
    "typescript/ban-ts-comment": "error",
    "typescript/no-duplicate-enum-values": "error",
    "typescript/no-empty-object-type": "error",
    "typescript/no-extra-non-null-assertion": "error",
    "typescript/no-misused-new": "error",
    "typescript/no-namespace": "error",
    "typescript/no-non-null-asserted-optional-chain": "error",
    "typescript/no-require-imports": "error",
    "typescript/no-this-alias": "error",
    "typescript/no-unnecessary-type-constraint": "error",
    "typescript/no-unsafe-declaration-merging": "error",
    "typescript/no-unsafe-function-type": "error",
    "typescript/no-wrapper-object-types": "error",
    "typescript/prefer-as-const": "error",
    "typescript/prefer-namespace-keyword": "error",
    "typescript/triple-slash-reference": "error"
  },
  "overrides": [
    {
      "files": ["**/*.ts", "**/*.tsx", "**/*.mts", "**/*.cts"],
      "rules": {
        "eslint/constructor-super": "off",
        "eslint/getter-return": "off",
        "eslint/no-class-assign": "off",
        "eslint/no-const-assign": "off",
        "eslint/no-dupe-class-members": "off",
        "eslint/no-dupe-keys": "off",
        "eslint/no-func-assign": "off",
        "eslint/no-import-assign": "off",
        "eslint/no-new-native-nonconstructor": "off",
        "eslint/no-obj-calls": "off",
        "eslint/no-redeclare": "off",
        "eslint/no-setter-return": "off",
        "eslint/no-this-before-super": "off",
        "eslint/no-undef": "off",
        "eslint/no-unreachable": "off",
        "eslint/no-unsafe-negation": "off",
        "eslint/no-var": "error",
        "eslint/no-with": "off",
        "eslint/prefer-const": "error",
        "eslint/prefer-rest-params": "error",
        "eslint/prefer-spread": "error"
      }
    },
    {
      "files": ["app/api/graphql/route.ts"],
      "rules": {
        "react/rules-of-hooks": "off"
      }
    }
  ],
  "options": {
    "respectEslintDisableDirectives": true
  }
}
```

### Validation results (oxlint 1.96, config above, in-place)

| Check | Result |
|-------|--------|
| Full repo run | **exit 0, 1 warning** in 0.11–0.37 s (ESLint: exit 0, 0 findings, 1.8 s with shim) |
| The 1 warning | `app/imprint/page.tsx:52 next(no-html-link-for-pages)` — semantic diff: oxlint flags any absolute `<a href>`, ESLint's rule only flags known page routes; the link targets a license **file** (`.txt` in public/). False positive class, not a real issue. Options: leave the warning, or switch to `<Link>` at cutover. |
| Negative tests (synthetic violation file) | `react-hooks(rules-of-hooks)`, `react-hooks(exhaustive-deps)`, `next(no-img-element)`, `jsx-a11y(alt-text)` all fire at the correct levels (error/warn) |
| Route handler RoH false positive | suppressed by the file override ✓ |
| Generated code / smoketest | ignored ✓ |

Known 1.96 quirks baked into the config: the hook rules run under the `react_hooks`
engine (reported as `react-hooks(...)` in output) but accept `react/*` rule names in
config and disable directives (verified); the React-Compiler rules (`react/purity`,
`react/set-state-in-effect`, …) fire as **warnings by default** — they are *additions*
beyond the ESLint baseline, kept intentionally (valuable, never fail builds).

## 4. Formatting (the other half of the split)

Today `prettier` runs only through `eslint-plugin-prettier` on files ESLint lints.
After cutover it must run standalone — and `prettier --check .` as-is would flag
**308 files** that were never Prettier-formatted (smoketest, `.next-docs/**` vendored
mdx, `*.md` docs, `pnpm-lock.yaml`, `tsconfig.json`, `.idea/` request logs, …).

Solution: extend `.prettierignore` so the standalone check covers exactly what the old
plugin covered. Adding these 13 entries makes `prettier --check .` pass with **zero
source reflows**:

```
smoketest/**
*.md
*.mdx
pnpm-lock.yaml
tsconfig*.json
biome-example.json
next-env.d.ts
.agents/
src/gql/
server/src/schema/generated
public/favicons/html_code.html
.next-docs/
.idea/
```

(New scripts added at cutover: `format: prettier --write .`, `format:check: prettier --check .`.)

## 5. Accepted parity gaps (10) — ESLint rules with no oxlint equivalent

| Rule (ESLint name) | Why it can be dropped |
|---|---|
| `@next/next/no-location-assign-relative-destination` | Next-16-only client-routing nicety; no oxlint nextjs port. Watch item for future oxlint releases. |
| `no-dupe-args` | Obsolete core rule (ES2015 `...args` makes it moot); not ported. |
| `no-octal` | Deprecated core rule (legacy octal literals); `no-loss-of-precision` + parser strictness cover the real cases. |
| `prettier/prettier` | Replaced by the standalone Prettier step (D1). |
| `react-hooks/config` | New in react-hooks 7: declarative config of the hook plugin; oxlint has no equivalent. Nothing is lost — it only *configures* other rules. |
| `react-hooks/gating` | Type-aware gating of exhaustive-deps; covered by D3 (no type-aware linting). |
| `react/jsx-uses-react` | Legacy JSX pragma bookkeeping; no-op under the `react-jsx` transform we use. |
| `react/jsx-uses-vars` | Same as above. |
| `react/no-deprecated` | Flags usage of removed React APIs; codebase clean, no oxlint port. |
| `react/prop-types` | Warn-only for `.js` in our config; the only `.js` files are `instrumentation.js`, `next.config.js`, `config.cjs` — no components, zero impact. (`.tsx` files never ran it: tseslint disables it for typed files, mirrored in the TS override.) |

Cross-namespace matches (counted as covered, not gaps): `@typescript-eslint/no-unused-vars`
and `@typescript-eslint/no-array-constructor` → oxlint core `eslint/*` (applies to TS files natively).

## 6. Phases (one PR each)

**Phase 0 — optional, unblock the old lint (independent of 1–3)**
Fix the TS7 crash so `pnpm lint` works as a fallback during the transition:
bump `typescript-eslint`/`@typescript-eslint/parser` to a TS-7-compatible release (or pin
`typescript` to 6.x). If no such release exists, skip — the cutover makes it moot.

**Phase 1 — add oxlint alongside ESLint**
- `pnpm add -D oxlint@1.96.0` (npm wrapper + platform binaries; no build script, no
  `allowBuilds` entry needed)
- commit the new `.oxlintrc.json` (§3); **delete** the old experiment artifacts
  `.oxlintrc.json.bak`, `biome-example.json` (and the old draft `.oxlintrc.json` is
  replaced by the new file of the same name)
- add `"lint:ox": "oxlint -c .oxlintrc.json ."` (does **not** touch `lint`)
- expected: exit 0 + the 1 imprint warning (§3)

**Phase 2 — parity gate**
- local: already done — the §3 table is the record (1 warning delta, explained)
- optional CI: add a job running `pnpm lint:ox` (and `pnpm format:check` after Phase 3);
  there is currently no lint CI, so this is a net gain
- (optional) diff ESLint-vs-oxlint finding sets once after any future Renovate oxlint bump

**Phase 3 — cutover**
- `package.json` scripts: `"lint": "oxlint -c .oxlintrc.json ."` → simplify to
  `"lint": "oxlint ."` (config auto-discovered), `"lint:fix": "oxlint --fix ."`,
  `"format": "prettier --write ."`, `"format:check": "prettier --check ."`
- delete `eslint.config.js` and 6 deps: `eslint`, `@eslint/js`, `typescript-eslint`,
  `@typescript-eslint/parser`, `eslint-config-next`, `eslint-plugin-prettier`
  (`eslint-config-prettier` is transitive via config-next — it vanishes with it)
- extend `.prettierignore` with the 13 entries (§4)
- convert the 5 hand-written `eslint-disable` comments to `oxlint-disable` with oxlint
  names (`@next/next/no-before-interactive-script-outside-document` →
  `nextjs/no-before-interactive-script-outside-document`, `@typescript-eslint/no-empty-object-type` →
  `typescript/no-empty-object-type`, `@typescript-eslint/no-require-imports` →
  `typescript/no-require-imports`, `@typescript-eslint/no-unused-vars` → `eslint/no-unused-vars`);
  the 15 `eslint-disable` comments in generated files are moot (ignored paths);
  `respectEslintDisableDirectives` stays on as a safety net
- (optional, cosmetic) fix `app/imprint/page.tsx` `<a>` → `<Link>` to silence the last warning
- docs: update `AGENTS.md`/README dev workflow (lint = oxlint, format = prettier);
  keep `eslint-evaluation.md` + this plan as history

**Phase 4 — optional CI**
A GitHub Actions / CircleCI job: `pnpm lint && pnpm format:check` on PRs.

**Rollback**: `git revert` of the Phase-3 commit restores the ESLint stack byte-for-byte
(all ESLint files only change there; `pnpm-lock.yaml` re-resolves on `pnpm install`).

**Out of scope**: `smoketest/` (separate yarn project, own `eslint.config.js` — migrate
separately if ever desired); Biome (deleted as `biome-example.json`; if revisited, it would
compete for the *formatter* seat against Prettier, not the linter seat).

## 7. Risks

| Risk | Mitigation |
|------|------------|
| oxlint rule semantics differ from ESLint ports (proven case: `no-html-link-for-pages` over-triggering) | parity gate in Phase 2; known-diff register in §3; warnings don't fail builds |
| Renovate bumps oxlint and new default-on rules appear | `correctness: off` + explicit 134-rule list pins behavior; bump PRs must re-run the parity gate |
| `react-hooks` naming (engine renamed in 1.96; config accepts `react/*` alias) | verified both names work; if a future release drops the alias, rename 4 rules in config (RoH, exhaustive-deps + 2 in the route override) |
| TS 7 crash persists until Phase 3 | `pnpm lint` is broken *today already*; oxlint is independent of it; Phase 0 optional |
| Prettier standalone check drifts from old coverage | `.prettierignore` extension validated → 0 findings, 0 rewrites (§4) |

## Appendix: derivation artifacts (scratch, in /tmp — the config is the source of truth)

`oxprobe/` (oxlint 1.96 install, `--rules` universe = 893 rules, `configuration_schema.json`),
`eslint-rules.txt` (144 enabled), `pc-tsx.json`/`pc-js.json` (per-extension resolved configs:
130 vs 144 rules), `on-tsx.json`/`on-js.json` (enabled sets), `ox-rules.json` (134 mapped rules),
`parity-*.txt` (131 covered / 13 raw gaps → 10 accepted + 3 cross-namespace + 1 prettier split).
