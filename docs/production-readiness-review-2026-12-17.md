# Arbor — Production Readiness Review (2026-12-17)

> **Historical snapshot:** This review reflects the repository state on 2026-12-17. Several items flagged below (such as missing `.git`, missing error tracking, and `.gitignore` scan scope) have since been addressed on this branch. See `git log` and `README.md` for current state.

Method: read the code, ran the gates, and **ran Arbor's own engine on two repositories**
to measure accuracy instead of guessing at it. Claims below are tagged FACT (read/ran it)
or INFERENCE.

---

## 1. Verdict

**Not production grade.** It is a well-built *prototype*: clean gates, tidy architecture,
honest internal docs. What disqualifies it is not code quality — it is that **the product's
one claim (a trustworthy codebase audit) does not survive contact with real repositories.**

| Gate | Result |
|---|---|
| `npm run typecheck` | 0 errors [FACT] |
| `npm run lint` | 0 warnings [FACT] |
| `npm test` | 32 files / 163 tests pass [FACT] |
| `next build` | succeeds, 19 routes [FACT] |
| **Version control** | **no `.git` directory at all** [FACT] |
| Error tracking / APM | none (no Sentry/OTel/Datadog in deps or src) [FACT] |
| Scan correctness | see §2 — fails on its own repo [FACT] |

The three blockers are: **no version control**, **no error tracking**, and **an analysis
engine whose output is mostly noise on real input**.

---

## 2. The accuracy problem, measured

### 2a. Arbor scanning Arbor

Ran `runAnalysis(process.cwd())` on this repo.

```
scores:   architecture 100 | techDebt 40 | performance 96
          documentation 89 | security 0  | designSystem 51 | overall 68
coverage: 1,114 files, 59,572 LOC
```

**`src/` is 140 files / 16,422 lines.** [FACT] Arbor measured **59,572 lines across 1,114
files** — roughly 4× the product — because **the walker never reads `.gitignore`.** [FACT]
It only skips a hardcoded list (`node_modules`, `.next`, `dist`, …), so it walked
`.agents/`, `.claude/`, `.freebuff`, `.mimosa`, `.zcode`, `.playwright-mcp` and `case-study`
— agent tooling and vendored third-party skill files — and treated all of it as your code.

Consequences, all from that single root cause:

- **Dead exports: 20 of 20 reported are in `.agents/skills/stageshow/`.** Zero come from
  product code. 100% noise. [FACT]
- **Huge-file findings: 4 of 5 are in `.agents/` or `.claude/vendor/`** (vendored
  `eslint-stylistic` rules). [FACT]
- **LOC, average file length, comment ratio, hardcoded-color count and `console.log`
  count are all computed over the wrong denominator.** [FACT]

### 2b. Independent defects the same scan exposed

| # | Defect | Evidence |
|---|---|---|
| 1 | **`security: 0`** from 4 "critical" secrets in a repo whose `.env` is gitignored. The generic pattern `(api_key\|secret\|token\|password)\s*[:=]\s*"..{16,}"` fires on vendored skill files. | [FACT] run output |
| 2 | **14 of ~34 finding slots went to `a11y-img-alt`.** a11y findings are `warning`-severity and capped at 50 in `index.ts:498`, so they crowd out structural and environment findings. | [FACT] run output |
| 3 | **Finding IDs are not unique** — `secret-hardcoded-credential` appears 3× in one report. Will collide as a React key and defeat any dedup. | [FACT] run output |
| 4 | **`unusedDeps: ["eslint-config-next"]` is a false positive.** It *is* used, as `"extends": "next/core-web-vitals"` in `.eslintrc.json`; `detectUnusedDeps` looks for the literal package name and misses ESLint's `next` → `eslint-config-next` shorthand. | [FACT] run output + `.eslintrc.json` |
| 5 | **`architecture: 100`** for a codebase containing a 1,400-line component. The architecture score ignores the import graph it already built (fan-in/out, layering, depth) except for a cycle count. | [FACT] `score.ts:60-66` |

### 2c. The silent-failure case: a repo it cannot read at all

Fixture: a Go repo, one `main.go` containing a hardcoded `AKIAIOSFODNN7EXAMPLE` and a
production DB password, plus a one-line `README.md`.

```
scores:   architecture 85 | techDebt 100 | performance 100
          documentation 50 | security 90 | overall 85
coverage: sourceFiles 0, parsedFiles 0, partial: FALSE
findings: no-config (warning), no-comments (info)
loc: 0, files: 0
```

[FACT] **Arbor correctly identifies the language as Go, parses nothing, finds neither
committed secret, reports `partial: false` — no "limited coverage" warning — and awards
85/100 with a 90/100 security score.**

Root cause: `SOURCE_EXT` in `walk.ts:12` is JS/TS/Vue/Svelte only, and `scanSecrets` runs
**only inside the `sourceEntries` loop** (`index.ts:258`). So for any non-JS repo there are
zero source files, therefore zero secret scanning, zero findings — and because
`unsupportedSourceFiles` only counts `.vue`/`.svelte`, `partial` stays false. The scores
then default to ~100 for everything it didn't measure. **An unanalyzable repo is scored as
a healthy one.** This is the most serious defect in the product.

### 2d. Scoring model defects (`score.ts`)

- **`performance` is near-constant 100.** Only two penalties exist: client-component ratio
  > 0.6, and `next/image` present alongside raw `<img>`. A non-React project can never lose
  a point. It carries **20% of the overall score**. [FACT]
- **`documentation` is README-existence.** `if (readme) +50` — no content check, an empty
  `README.md` earns it. `jsdocCount > 0` jumps straight to +15 and maxes at 5 JSDoc blocks.
  Also **20% of overall**. [FACT]
- So **~40% of the headline score is close to noise**, which is why scores cluster high.
- **`security` is env-file hygiene mislabeled.** `missingEnvDocs > 12 → −40`. An
  undocumented env var is not a vulnerability. There is no CVE check, no injection check,
  no authn/authz check. [FACT]
- **Secret counting saturates instantly:** `scanSecrets` uses `text.match()` (one hit per
  pattern per file), `index.ts` does `secretFindings.slice(0, 5)`, and the score is
  `secrets === 1 ? 40 : 15`. **2 leaked keys and 200 leaked keys score identically.** [FACT]
- **`findCircularDeps` under-reports.** The global `visited` set means a cycle reachable
  only through an already-visited node is skipped (`checks.ts:118`); correct enumeration
  needs per-root state or Tarjan SCC. Results also depend on node iteration order. [FACT]
- **Next.js framework exports read as dead code.** `detectDeadExports` has no allowlist for
  framework contracts, so `metadata`, `dynamic`, `maxDuration`, `generateStaticParams`,
  `GET`/`POST` in route files are all "exports not found in static imports". [FACT —
  `checks.ts:227`, no path exclusion]

### 2e. Dashboard

- `dashboard/page.tsx:84` increments **`counts.error` for projects with no score yet**, the
  same counter as "critical health score". The summary bar's red number means two unrelated
  things at once. [FACT]
- `metrics.files` is `parsedFiles` while `structure.loc` counts every file — **"files" and
  "lines" on the report come from different denominators.** [FACT]

---

## 3. Comparison with the field

The ten products/stacks Arbor is implicitly competing with, and what each does that Arbor
does not:

| # | Tool | Its core capability | Arbor today |
|---|---|---|---|
| 1 | **SonarQube / SonarCloud** | 30+ languages, quality gates, PR decoration, taint analysis | JS/TS only; no gate, no PR |
| 2 | **CodeScene** | *Behavioral* analysis — code health × change frequency from git history ⇒ hotspots, delta analysis on PRs | Clones `depth=1` ⇒ **no history ⇒ hotspots are impossible** |
| 3 | **Code Climate Quality** | Maintainability grade + churn, per-file debt in hours | Opaque 0–100, no time estimate |
| 4 | **Codacy** | Aggregates ~40 mature linters per language; coverage tracking | 6 secret regexes + 2 a11y rules, hand-rolled |
| 5 | **DeepSource** | Low false-positive rate as the headline; **Autofix** PRs | FP rate is the main failure mode (§2) |
| 6 | **Qlty** | Plugin architecture, `qlty` CLI, OSS, per-repo config | No plugins, no CLI, no config |
| 7 | **Semgrep** | Custom rules as code, huge community ruleset, SARIF | Rules hardcoded in TS; no SARIF |
| 8 | **Snyk** | SCA: CVEs, transitive deps, licenses, fix PRs | **No dependency vulnerability check at all** |
| 9 | **CodeRabbit / Qodo** | AI review comments inline on the PR | No PR integration |
| 10 | **gitleaks + trufflehog + dependency-cruiser + madge** | The free stack Arbor reimplements: ~160 secret rules with entropy and verification; exact TS dep graphs with CI-enforced rules | 6 regexes, source-files-only; incomplete cycle detection |

**Baseline capabilities Arbor is missing entirely** [INFERENCE from the table]:
dependency/CVE scanning · git-history analysis · PR checks and quality gates · SARIF output ·
incremental or diff-vs-previous analysis · **finding suppression (you cannot dismiss a false
positive)** · per-repo config · multi-language AST · coverage ingestion.

**Where Arbor is genuinely differentiated** (worth protecting): zero-config one-click GitHub
audit with no YAML; the architecture graph (React Flow + dagre); the design-system audit,
which none of the ten do; and the `finding-guidance.ts` explanation/impact/recommendation
model, which reads better than most competitors' output.

---

## 4. On "delete half the codebase"

**That already happened, and the request is now based on a stale measurement.**

The `.ai/session.md` review dated 2026-12-16 measured **241 files / 45,500 lines, 30 Prisma
models, 42 deps**. The tree today is **140 files / 16,422 lines, 4 models, 28 deps** [FACT],
and `.ai/context.md` records the target as "~14–18k prod lines, 4 models, 24–28 deps" — i.e.
**the cut was executed and the codebase is already inside its own target.** Admin, billing,
workspaces/RBAC, notifications, API explorer, SBOM/SARIF, AI, sharing and the Redis/BullMQ
queue are all gone.

**Cutting another ~8,000 lines would start removing the product itself.** I have not deleted
anything.

What is actually still removable — about **750 lines, under 5%**, not half:

| Target | Lines | Why |
|---|---|---|
| `src/components/ui/createui/` | 603 | A **second, parallel UI kit** — duplicate `button`/`badge`/`input`/`tabs` alongside `src/components/ui/`. Both are live; `createui` is imported by only 6 files. Consolidate on one. [FACT] |
| `project-report.tsx` | 1,400 → split | Largest file in the repo; Arbor's own `huge-file` rule flags it. Not deletion — decomposition. [FACT] |
| `/projects/[slug]` bundle | 270 kB first-load JS | Heaviest route; React Flow should load lazily. [FACT] |

**The real optimization win is not deletion — it is the `.gitignore` fix.** One change drops
the work per scan from 1,114 files / 59,572 lines to roughly 300 files / 16,000 lines on
this repo: **~4× less I/O and parsing, and most false positives disappear at the same time.**

---

## 5. What to do, in order

**P0 — before anything else**
1. `git init`, commit, push. There is no version control. Everything below is unsafe without it.
2. Add error tracking (Sentry or OTel). Production failures are currently invisible.

**P1 — accuracy (fixes the user-visible complaint)**
3. **Honor `.gitignore`** in `walk.ts`, plus skip dot-directories by default. Single highest-value change; fixes §2a entirely and makes scans ~4× faster.
4. **Refuse to score what you did not analyze.** If `parsedFiles === 0`, return `partial: true` with an explicit "unsupported language" state and **no scores** — never 85/100. Fixes §2c.
5. **Scan secrets over all text files**, not just JS/TS source — `.env*`, `.yml`, `.json`, `.tf`, `.sh`. Use `matchAll`, drop the `slice(0, 5)` cap, and make the score scale with the count.
6. **Fix the finding budget:** allocate per category (e.g. ≤10 a11y) instead of letting one rule take 14 of 34 slots; make finding IDs unique.
7. **Allowlist framework exports** (`metadata`, `dynamic`, `GET`, `generateStaticParams`, …) in `detectDeadExports`; resolve ESLint/PostCSS shorthand in `detectUnusedDeps`.
8. **Rebalance scoring:** drop `performance` and `documentation` weights until they measure something, or replace them — the import graph is already built, so compute real coupling/fan-in for `architecture`. Rename `security` to what it measures, or give it real checks.
9. Split the dashboard's `error` counter into "never scanned" vs "low score".

**P2 — credibility**
10. **Add a suppression mechanism.** Without "dismiss this finding", false positives are permanent and users stop trusting the report.
11. **Clone with history** (`depth=50`+) and add churn/hotspots — this is CodeScene's whole moat and Arbor's clone config forecloses it.
12. Add SCA (CVE lookup against the lockfile) — the single biggest missing capability vs all ten competitors.
13. Add a PR check / quality gate; emit SARIF so findings surface in GitHub's Security tab.

**P3 — operations**
14. `vercel.json` cron is `0 3 * * *` — **once per day**, 12 jobs max per run. The GitHub Actions `*/5` workflow is the real scheduler; if it is ever disabled, queued scans wait up to 24 hours (this is the mechanism behind the historical "48-day stuck scan"). Make the dependency explicit or move to a real queue.
15. Add `next build` to CI — it currently runs typecheck/lint/test only, so a build break reaches `main`.
16. `consumeAnalysisQuota` is check-then-act with no lock; two concurrent requests both pass.

---

## 6. Honest scope note

Not verified in this review: runtime behaviour against a live database, production
deployment state, the React Flow graph's correctness, or auth/session security beyond
reading `auth.ts`. `npm run build` could not run the `prisma generate` step (a Windows file
lock held by another node process); `next build` alone succeeded.
