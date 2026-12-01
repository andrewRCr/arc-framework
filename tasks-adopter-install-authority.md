# Task List: adopter-install-authority

- **Design:** `spec-adopter-install-authority.md`

---

## **Phase 1:** Claims-table substrate

_Purpose:_ Build the pure parts every consumer will read — the claim schema, the shared condition evaluator, and
resolution — against fixtures, before any consumer moves, so the substrate's contract settles on its own.

_Mode:_ `layer` — closes on a settled claims-table schema, condition evaluator, and resolver.

_Exit criterion:_ Resolution returns the installed set, per-file deciding class, and ambiguous files for fixture
tables and listings, and `renderConditionals` renders every package template unchanged through the shared evaluator.

### `[ ]` **1.1 One evaluator for `arc:if` predicates and claim conditions — D2**

- Satisfies § 2.4 · subtasks: 1

### `[ ]` **1.2 Claims-table schema in the schema kernel — D2**

- Satisfies § 2.1, § 2.2 · subtasks: 2-3

### `[ ]` **1.3 Install-set resolution from claims, listing, and configuration — D2**

- Satisfies § 2.3, § 2.8 (claimed skill set) · subtasks: 2-3

## **Phase 2:** One install authority

_Purpose:_ Turn `init-recipe.json` into the claims table and move every install consumer onto resolution in one
change, retiring the hand lists, so a real install proves the authority end to end.

_Mode:_ `slice` — closes on real installs, updates, and reconfigures resolved from the claims table alone.

_Exit criterion:_ A fresh `arc init` for each `pm.mode` installs exactly the resolved claim set — the formerly
unclaimed files with their classes, both strategies, every skill, hooks executable — and `arc update` and
`arc reconfigure` plan from the same table.

### `[ ]` **2.1 Author the claims table and resolve every install consumer from it — D2, D7**

- Satisfies § 2.3, § 2.5, § 7.1 · subtasks: many

### `[ ]` **2.2 Retire the manifest's `layer` field — D2**

- Satisfies § 2.6 · subtasks: 1

### `[ ]` **2.3 Generate and remove skills from the claimed skill set — D2**

- Satisfies § 2.8 · subtasks: 2-3

### `[ ]` **2.4 Derive hook install mode from its path — D2**

- Satisfies § 2.7 · subtasks: 1

### `[ ]` **2.5 Move `run-shellcheck.sh` out of the package tree — D2**

- Satisfies § 2.5 · subtasks: 1

### `[ ]` **2.6 Install from the claims table end to end** — validate exit criterion at segment scope

## **Phase 3:** Coverage and closure check

_Purpose:_ Build the commit-gate check as one runnable command over the index, so its first run enumerates the real
defects the next phase closes.

_Mode:_ `slice` — closes on a check that audits every derived configuration from the index and names each defect's
remedy.

_Exit criterion:_ Run against the current index, the check reports every unclaimed file, broken installed link,
undefined reference, and relative skill target across the derived configurations, each with its remedy, and its unit
cases refuse and then pass once each remedy is applied.

### `[ ]` **3.1 Coverage check over the tracked listing — D4, D9**

- Satisfies § 4, § 9 · subtasks: many

### `[ ]` **3.2 Derive the configuration matrix from prompts and predicates — D5, D9**

- Satisfies § 5.1, § 9 · subtasks: 2-3

### `[ ]` **3.3 Render and audit each configuration's install in memory — D5**

- Satisfies § 5.2 · subtasks: 2-3

### `[ ]` **3.4 Hook-pattern pass and the skill relative-target rule — D5, D9**

- Satisfies § 5.3, § 9 · subtasks: 2-3

### `[ ]` **3.5 Keep the link audit near one configuration's cost — D5**

- Satisfies § 5.4 · subtasks: 2-3

### `[ ]` **3.6 Run the combined check against the index — D6, D9**

- Satisfies § 6.1 (index reading), § 9 · subtasks: 1

### `[ ]` **3.7 Audit the current tree** — validate exit criterion at segment scope

## **Phase 4:** Close the installed content

_Purpose:_ Exhaust the defects the check reports and make the shipped text match unconditional install, then gate the
check at commit.

_Mode:_ `replication` — closes when every reported defect is fixed and the check holds the commit gate.

_Exit criterion:_ The check passes with zero diagnostics for every derived configuration, is selected only when one
of its declared inputs changes, and costs about one configuration's audit as a cold process.

### `[ ]` **4.1 Name `.arc/` paths in skill sources from the repository root — D2**

- Satisfies § 2.8 · subtasks: 1

### `[ ]` **4.2 Make strategy text match unconditional install — D3**

- Satisfies § 3.3 · subtasks: 2-3

### `[ ]` **4.3 Retire install-condition logic from `verify-integrity.sh` — D3**

- Satisfies § 3.2 · subtasks: 1

### `[ ]` **4.4 Point inventory references at the claims table — D2, D3**

- Satisfies § 2.8 (skills README), § 3.3 · subtasks: 2-3

### `[ ]` **4.5 Declare the check at the commit gate — D6**

- Satisfies § 6.1 · subtasks: 1

### `[ ]` **4.6 Close the install across configurations** — validate exit criterion at segment scope

## **Phase 5:** Reclassification guard

_Purpose:_ Keep a claim that raises ARC's ownership from taking over a copy a project edited, through the update and
reconfigure paths that plan it.

_Mode:_ `slice` — closes on update and reconfigure holding edited raised files and taking over unedited ones.

_Exit criterion:_ Over a fixture install with a raised claim, an edited file keeps its recorded class across two
consecutive updates and is reported, an unedited one takes the claimed class and new bytes with a matching
`pristine_hash`, and `arc reconfigure` behaves the same.

### `[ ]` **5.1 Plan a raised claim by the file's recorded state — D8**

- Satisfies § 8.1, § 8.2 · subtasks: 2-3

### `[ ]` **5.2 Record the planned class and take over unedited files — D8**

- Satisfies § 8.2, § 8.3 · subtasks: 2-3

### `[ ]` **5.3 Hash raised copies in update and reconfigure and report held files — D8**

- Satisfies § 8.2, § 8.4 · subtasks: 2-3

### `[ ]` **5.4 Hold and take over through real updates** — validate exit criterion at segment scope

## **Phase 6:** Install tests and self-hosting

_Purpose:_ Carry the closure result to what `arc init` writes, align this repository's tests with the claims table,
and give a new Framework Markdown source a way to commit.

_Mode:_ `slice` — closes on derived-configuration install tests and a new Framework source committing through
`render:framework`.

_Exit criterion:_ The derived-configuration block runs three installs asserting whole-tree equality and Markdown byte
identity with the closure render, and a new Framework Markdown source commits once `render:framework` writes its copy
and the printed manifest entry is added.

### `[ ]` **6.1 Derived-configuration install membership tests — D6**

- Satisfies § 6.2 · subtasks: 2-3

### `[ ]` **6.2 Framework-sync assertions follow the claims table — D6**

- Satisfies § 6.3 · subtasks: 2-3

### `[ ]` **6.3 Pending Framework Markdown through `render:framework` — D7, D9**

- Satisfies § 7.2, § 9 · subtasks: 2-3

### `[ ]` **6.4 Commit a new Framework source end to end** — validate exit criterion at segment scope

## **Phase 7:** Verification

### `[ ]` **7.1 Complete verification** — load and follow `verify-work-unit.md`

---

## Success Criteria

- `[ ]` All quality gates pass (tests, linting, type checking)
- `[ ]` Ready for integration
