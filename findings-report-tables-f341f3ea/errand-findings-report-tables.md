## Description

### `[ ]` **Switch a very large findings report to grouped tables, with the full write-ups on request**

- _Created:_ `2026-12-28`
- _Id:_ `4ddd7500`

- _Kind:_ Improve
- _Area:_ Review
- _Waits on:_ `review-orchestration-right-sizing`, which changes the code that prints the report

- _Keep the format below a ceiling:_ the findings report works as it is for the usual set, a dozen findings or even 20:
  a header, a table for a quick scan of what needs attention, a full section for each finding, then the choice and the
  question. Leave it alone there.

- _Observation:_ a report of 79 findings ran to about 1,060 lines, filled the session's context, and lost the quick
  scan. Once findings are grouped, each group prints its own table and then its sections, so the four tables sat at
  lines 24, 313, 550 and 670, and the question at 1,063.

- _Approach:_ past a ceiling of about 25 findings, print the header, the groups' tables one after another, the choice
  and the question. Every finding keeps its row, with its grade, trigger and action, so nothing is left out.
    - The full sections come on request: for one finding, for a group, or for all of them. A command prints them from
      the stored record, so the session neither holds nor retypes them, and the report names it.
    - Settle the ceiling, and whether a won't-fix row needs a few words of reason, from real reports.

- _Also:_ a success-criteria finding is printed as one long bullet, with no table, grade or trigger to scan, and one
  report had 35 of them. The request for one takes only an ID, an action and an account. Give it the fields a code
  finding has, and the same table and sections.

- _First step:_ print the 79-finding report in the new form, with a report of about 20 beside it unchanged, and have
  the approver accept both before building.

- _Files:_ `core/findings-report.ts`, `runtime/response-report.ts` and `runtime/criteria-response.ts` under
  `packages/arc-framework/src/scripts/review-gate/`, and `methods/disposition-report.md`, in both copies.

- _Captured during:_ reading a large change's findings report before its approval.
