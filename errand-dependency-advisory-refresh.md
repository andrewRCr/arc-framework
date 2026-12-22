## Description

### `[ ]` **Update semver, Vite and cross-spawn for their new advisories, and assess minimatch's**

- _Created:_ `2026-12-21`
- _Id:_ `194fa505`

- _Observation:_ Dependabot opened advisories newer than `analysis-dependency-audit-2026-11-06.md`, which assesses none
  of these. Checked 2026-12-21 against `main` at `90c0efa2ec`:
  - semver 7.8.5, the only runtime one: `GHSA-rfgr-cjwv-66j6` (medium, slow range parsing), fixed in 7.8.6. ARC's own
    source imports only `valid`, `gt`, `lt`, `lte` and `neq`, which take versions, not ranges.
  - Vite 8.3.3, development: `GHSA-p4f5-76q4-ffq7` (critical, remote code execution), fixed in 8.3.7. It needs a
    development server exposed to the network.
  - cross-spawn 7.0.6, development, through ESLint: `GHSA-ghv9-86vm-4v8m` (critical), `GHSA-w3gc-668g-rf8f` and
    `GHSA-m6qr-m48x-3xhh` (high), command and argument injection on Windows. 7.1.1 fixes all three.
  - minimatch 10.2.6, development: `GHSA-c859-jr93-m5j4` (medium, `minimatch.escape()` output can match more or less
    than its input), fixed in 11.0.8. ESLint's packages hold it to major 10, and the audit's disposition for the
    earlier minimatch advisory says not to force a major override.
- _Approach:_ Update semver, Vite and cross-spawn within their declared ranges in the lockfile. For minimatch, check
  whether any lint package calls `escape()` and record a disposition. Refresh the audit for all six advisories.
- _Files:_ `package-lock.json`, `.arc/reference/supplemental/analysis/analysis-dependency-audit-2026-11-06.md`
- _Captured during:_ `store-cross-call-sharing`'s integration, at the Owner's request
