/** Coverage for the read-budget audit: each refusal names its remedy, and the remedy turns the audit green. */

import { describe, expect, it } from "vitest";

import {
  auditReadBudget,
  parseReadBudgetRecord,
  readBudgetPaths,
  type ReadBudgetRecord,
} from "../../../src/scripts/audit-read-budget.js";

const WORKFLOW = ".arc/system/workflows/arc/long-workflow.md";
const METHOD = ".arc/system/methods/short-method.md";

function record(overBudget: Record<string, number> = {}): ReadBudgetRecord {
  return { budgetBytes: 1000, overBudget };
}

function sizes(entries: Record<string, number>): Map<string, number> {
  return new Map(Object.entries(entries));
}

describe("read-budget audit", () => {
  it("passes files within the budget", () => {
    expect(auditReadBudget(sizes({ [WORKFLOW]: 1000, [METHOD]: 10 }), record())).toEqual({
      pass: true, diagnostics: [], pruned: record(),
    });
  });

  it("refuses an unrecorded file over the budget until it is trimmed", () => {
    const refused = auditReadBudget(sizes({ [WORKFLOW]: 1200 }), record());
    expect(refused.pass).toBe(false);
    expect(refused.diagnostics).toEqual([`${WORKFLOW}: 1200 bytes, 200 over the 1000-byte read budget, so a session`
      + " reading it whole gets it cut. Split or trim it to 1000 bytes or less."]);
    expect(refused.pruned).toEqual(record());
    expect(auditReadBudget(sizes({ [WORKFLOW]: 990 }), record()).pass).toBe(true);
  });

  it("holds a recorded file at its size: growth fails, a shrink passes and prune lowers the record", () => {
    const held = record({ [WORKFLOW]: 1500 });
    const grown = auditReadBudget(sizes({ [WORKFLOW]: 1510 }), held);
    expect(grown.diagnostics).toEqual([`${WORKFLOW}: 1510 bytes, 10 more than its recorded 1500; a file over the`
      + " 1000-byte read budget may not grow. Trim it back to 1500 bytes or less."]);
    expect(grown.pruned).toEqual(held);
    expect(auditReadBudget(sizes({ [WORKFLOW]: 1500 }), held).pass).toBe(true);

    const shrunk = auditReadBudget(sizes({ [WORKFLOW]: 1300 }), held);
    expect(shrunk.pass).toBe(true);
    expect(shrunk.pruned).toEqual(record({ [WORKFLOW]: 1300 }));
    expect(auditReadBudget(sizes({ [WORKFLOW]: 1310 }), shrunk.pruned).pass).toBe(false);
  });

  it("asks to prune an entry whose file is back within the budget or no longer measured", () => {
    const held = record({ [WORKFLOW]: 1500, [METHOD]: 1100 });
    const stale = auditReadBudget(sizes({ [WORKFLOW]: 900 }), held);
    expect(stale.diagnostics).toEqual([
      `${METHOD}: recorded at 1100 bytes but no longer measured. Drop it: npm run -s lint:arc:read-budget -- --prune`,
      `${WORKFLOW}: 900 bytes, now within the 1000-byte read budget. Drop it from the record so it cannot grow back:`
        + " npm run -s lint:arc:read-budget -- --prune",
    ]);
    expect(stale.pruned).toEqual(record());
    expect(auditReadBudget(sizes({ [WORKFLOW]: 900 }), stale.pruned).pass).toBe(true);
  });

  it("never prunes a file into the record or raises a recorded size", () => {
    const result = auditReadBudget(sizes({ [WORKFLOW]: 1600, [METHOD]: 1200 }), record({ [WORKFLOW]: 1500 }));
    expect(result.pass).toBe(false);
    expect(result.pruned).toEqual(record({ [WORKFLOW]: 1500 }));
    expect(auditReadBudget(sizes({ [WORKFLOW]: 1600, [METHOD]: 1200 }), result.pruned).pass).toBe(false);
  });

  it("measures the session-start files read whole, not a section-only read, then the procedures once each", () => {
    const paths = readBudgetPaths([WORKFLOW, ".arc/system/rules/DEV-RULES.ARC.md"]);
    expect(paths).toEqual([
      ".arc/reference/agent-briefs/AGENT-BRIEF.ARC.md",
      ".arc/reference/agent-briefs/AGENT-BRIEF.PROJECT.md",
      ".arc/system/rules/DEV-RULES.ARC.md",
      ".arc/system/rules/DEV-RULES.PROJECT.md",
      ".arc/reference/strategies/STRATEGY-INDEX.md",
      WORKFLOW,
    ]);
  });

  it("explains an unusable record", () => {
    expect(parseReadBudgetRecord("{")).toMatch(/^not JSON \(/u);
    expect(parseReadBudgetRecord("[]")).toBe("budgetBytes must be a positive integer");
    expect(parseReadBudgetRecord('{"budgetBytes":0,"overBudget":{}}')).toBe("budgetBytes must be a positive integer");
    expect(parseReadBudgetRecord('{"budgetBytes":1000}')).toBe("overBudget must map paths to byte counts");
    expect(parseReadBudgetRecord('{"budgetBytes":1000,"overBudget":{"a.md":"1200"}}'))
      .toBe("each overBudget size must be a positive integer");
    expect(parseReadBudgetRecord('{"budgetBytes":1000,"overBudget":{"a.md":1200}}'))
      .toEqual(record({ "a.md": 1200 }));
  });

  it("asks to prune entries a raised budget now covers, and passes once pruned", () => {
    const raised = parseReadBudgetRecord(`{"budgetBytes":2000,"overBudget":{"${WORKFLOW}":1500}}`);
    if (typeof raised === "string") throw new Error(raised);
    const stale = auditReadBudget(sizes({ [WORKFLOW]: 1500 }), raised);
    expect(stale.diagnostics).toEqual([`${WORKFLOW}: 1500 bytes, now within the 2000-byte read budget. Drop it from the`
      + " record so it cannot grow back: npm run -s lint:arc:read-budget -- --prune"]);
    expect(auditReadBudget(sizes({ [WORKFLOW]: 1500 }), stale.pruned).pass).toBe(true);
  });
});
