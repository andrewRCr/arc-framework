## Description

### `[ ]` **Say how an execution relaxation may stand, where it is written, and what the primary still checks**
- _Created:_ `2026-11-24`
- _Id:_ `19b33b4d`

- _Observation:_ `DEV-RULES.ARC` § Sub-agent scope keeps execution with the primary, "delegable only under an explicit,
  user-approved relaxation — never inferred, never self-invoked". It doesn't say whether a relaxation may stand past one
  change, where it is written so that it survives a handoff, or what the primary checks when someone else built the
  increment. Units answer for themselves: one recorded all three in its notes, another recorded nothing. Sessions also
  read "fresh subagent" differently: some took it to rule out a headless session of another model.

- _Approach:_ clarify the section, in the package source and this repository's copy, by the Owner's answers
  (2026-11-24; 1 to 3 at 11:02 am, 4 at 3:21 pm):
    1. A relaxation may stand for a work unit or a whole project if it names the kinds of work it covers and when it
       ends. It is never assumed or self-granted.
    2. It is written in a tracked file: the unit's notes, or the project's own rules file for a project-wide one.
    3. The primary reviews the diff against the task and spec, runs the checks and tests itself, and keeps the gates and
       the commit. The builder's report is never evidence.
    4. A "fresh subagent" is fresh, independent context, with only the artifacts, upstream chain and orientation the
       workflow supplies; a separate session, of any harness, meets it (Owner, 2026-11-24, 3:21 pm). What makes a
       review independent stays as now: no author reasoning, and the runner never worked on the artifact.

- _Boundary:_ a clarification of the current rule, with no configuration, roles or profiles, which stay with
  `execution-delegation-doctrine`. Its draft holds two positions this touches (a standing-consent posture, and no
  standing relaxations), so note the answers there when it is next planned. ADR-002 is unchanged. Name no local tool or
  model. Check whether ADR-036's point 1 ("a subagent", with a fresh session where none exists) needs an amendment for
  point 4; if so, it comes to the Owner.

- _Sequencing:_ after `cutover-flip` lands and its canaries, and before `autonomy-levels` starts (Owner, 2026-11-24;
  `project-manager.ARC`). `primary.ARC` runs it.
