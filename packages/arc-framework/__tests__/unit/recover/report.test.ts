/** Runtime contract coverage for complete recovery-audit reports. */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";
import { assertSchemaRefuses } from "../../helpers/schema-assertion.js";

import {
  assertRecoverAuditReport,
  narrowRecoverAuditReport,
  RecoverAuditReportSchema,
} from "../../../src/lib/recover/report.js";
import { RecoveryAuditStopKindSchema } from "../../../src/lib/recover/audit.js";
import { RUN_SUMMARY } from "../../fixtures/run-summary.js";

const FIXTURE_DIR = join(import.meta.dirname, "..", "..", "fixtures", "session-envelope");

function report(name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(FIXTURE_DIR, `recovery-audit-${name}.json`), "utf8")) as Record<string, unknown>;
}

function readyReport(): Record<string, unknown> {
  const value = report("ready");
  const previous = value.verdict as Record<string, unknown>;
  value.verdict = {
    ...previous,
    status: "ready",
    ready: true,
    stopReasons: [],
    loadSetAudit: {
      status: "match",
      diverged: false,
      diff: {
        manifestVersion: null,
        membership: { added: [], removed: [] },
        readModeChanges: [],
        pathDrifts: [],
      },
    },
  };
  return value;
}

function earlyStop(): Record<string, unknown> {
  return {
    mode: "recover-audit",
    seedPath: null,
    seed: null,
    recover: null,
    verdict: {
      status: "stop",
      ready: false,
      stopReasons: [{ kind: "identity-missing", message: "missing" }],
      explainedDrift: [],
      loadSetAudit: null,
      locus: null,
      locusHint: null,
      dirtyFiles: {
        expected: [],
        actual: [],
        pathSetMatch: false,
        dirtyStateConsistent: null,
        match: false,
        explainedByCommittedProgress: false,
      },
      taskCursor: null,
    },
  };
}

function setPath(value: Record<string, unknown>, path: readonly string[], replacement: unknown): void {
  let parent: unknown = value;
  for (const segment of path.slice(0, -1)) {
    parent = (parent as Record<string, unknown>)[segment];
  }
  const leaf = path.at(-1);
  if (leaf === undefined) throw new Error("mutation path must not be empty");
  (parent as Record<string, unknown>)[leaf] = replacement;
}

describe("recovery-audit report schema", () => {
  it("asserts report defects with the registered contract identity", () => {
    expect(() => assertRecoverAuditReport({ ...earlyStop(), mode: "wrong" })).toThrow(/recovery-audit-report: mode:/u);
  });

  it.each([
    ["load-set-audit-verdict", ["verdict", "loadSetAudit", "status"], "unknown", "verdict.loadSetAudit.status"],
    ["recovery-audit-verdict", ["verdict", "status"], "unknown", "verdict.status"],
  ] as const)("rejects a representative %s family-root defect", (_root, path, replacement, expectedPath) => {
    const value = readyReport();
    setPath(value, path, replacement);
    expect(() => assertRecoverAuditReport(value)).toThrow(`recovery-audit-report: ${expectedPath}:`);
  });

  it.each(RecoveryAuditStopKindSchema.options)("accepts the %s structured stop kind", (kind) => {
    const value = earlyStop();
    const verdict = value.verdict as {
      stopReasons: Array<{ kind: string; message: string }>;
    };
    verdict.stopReasons[0] = { kind, message: `${kind} stop` };
    expect(RecoverAuditReportSchema.parse(value)).toEqual(value);
  });

  it.each(["ready", "dirty-path-drift"])("accepts the %s stop characterization fixture", (name) => {
    const value = report(name);
    expect(RecoverAuditReportSchema.parse(value)).toEqual(value);
  });

  it("accepts a complete ready report", () => {
    const value = readyReport();
    expect(RecoverAuditReportSchema.parse(value)).toEqual(value);
  });

  it("carries the run with and without the roster, and only a whole one", () => {
    const value = { ...readyReport(), autonomy: RUN_SUMMARY };
    const parsed = RecoverAuditReportSchema.parse(value);
    expect(parsed).toEqual(value);
    for (const roster of [true, false]) expect(narrowRecoverAuditReport(parsed, { roster })).toMatchObject({ autonomy: RUN_SUMMARY });
    expect(narrowRecoverAuditReport(RecoverAuditReportSchema.parse(readyReport()), { roster: true })).not.toHaveProperty("autonomy");
    assertSchemaRefuses(RecoverAuditReportSchema, { ...value, autonomy: { ...RUN_SUMMARY, state: "unknown" } });
  });

  it("accepts an atomic locus hint in the seed summary", () => {
    const value = readyReport();
    const seed = value.seed as Record<string, unknown>;
    const hint = {
      checkoutPath: "/repo-child",
      parentCheckoutPath: "/repo",
    };
    seed.locus = hint;
    (value.verdict as Record<string, unknown>).locusHint = {
      expected: hint,
      actual: hint,
      match: true,
    };
    expect(RecoverAuditReportSchema.parse(value)).toEqual(value);
  });

  it("rejects a ready hint-bearing seed without a locus comparison", () => {
    const value = readyReport();
    const seed = value.seed as Record<string, unknown>;
    seed.locus = {
      checkoutPath: "/repo-child",
      parentCheckoutPath: "/repo",
    };
    (value.verdict as Record<string, unknown>).locusHint = null;
    assertSchemaRefuses(RecoverAuditReportSchema, value);
  });

  it("rejects a ready locus comparison that does not match its seed hint", () => {
    const value = readyReport();
    const hint = {
      checkoutPath: "/repo-child",
      parentCheckoutPath: "/repo",
    };
    (value.seed as Record<string, unknown>).locus = hint;
    (value.verdict as Record<string, unknown>).locusHint = {
      expected: { ...hint, checkoutPath: "/other-child" },
      actual: hint,
      match: true,
    };
    assertSchemaRefuses(RecoverAuditReportSchema, value);
  });

  it("accepts a valid early-stop report with no seed or recovery envelope", () => {
    expect(RecoverAuditReportSchema.parse(earlyStop())).toEqual(earlyStop());
  });

  it("rejects undeclared root keys and malformed seed summaries", () => {
    assertSchemaRefuses(RecoverAuditReportSchema, {
        ...earlyStop(),
        undeclared: true,
      });
    assertSchemaRefuses(RecoverAuditReportSchema, {
        ...report("ready"),
        seed: { ...(report("ready").seed as object), schemaVersion: 3 },
      });
  });

  it("rejects ready reports without complete live state", () => {
    assertSchemaRefuses(RecoverAuditReportSchema, {
        ...readyReport(),
        recover: null,
      });
    assertSchemaRefuses(RecoverAuditReportSchema, {
        ...readyReport(),
        seed: null,
      });
    assertSchemaRefuses(RecoverAuditReportSchema, {
        ...readyReport(),
        seedPath: null,
      });
  });

  it("rejects contradictory early and progressed report state", () => {
    assertSchemaRefuses(RecoverAuditReportSchema, {
        ...earlyStop(),
        recover: report("ready").recover,
      });
    assertSchemaRefuses(RecoverAuditReportSchema, {
        ...earlyStop(),
        seed: report("ready").seed,
      });
  });
});

describe("recovery-audit report narrowing", () => {
  it("reports the verdict first and leaves out every registered checkout's row by default", () => {
    const value = RecoverAuditReportSchema.parse(report("ready"));
    const narrowed = narrowRecoverAuditReport(value, { roster: false });
    expect(Object.keys(narrowed).slice(0, 2)).toEqual(["mode", "verdict"]);
    const state = narrowed.recover?.derivedLocusState;
    expect(state).toMatchObject({ ok: true, value: { entering: { kind: "selected" } } });
    expect(state?.ok === true && Object.hasOwn(state.value, "roster")).toBe(false);
    expect(RecoverAuditReportSchema.parse(narrowed)).toEqual(narrowed);
  });

  it("keeps the complete report when the roster is asked for", () => {
    const value = RecoverAuditReportSchema.parse(report("ready"));
    expect(narrowRecoverAuditReport(value, { roster: true })).toEqual(value);
  });

  it("holds a report with its roster to every lean-envelope rule and one without it to its shape", () => {
    const value = report("ready");
    const recover = value.recover as Record<string, unknown>;
    delete recover.taskCursor;
    expect(() => assertRecoverAuditReport(value)).toThrow("recovery-audit-report: recover.taskCursor:");
    delete (recover.derivedLocusState as { value: Record<string, unknown> }).value.roster;
    expect(RecoverAuditReportSchema.safeParse(value).success).toBe(true);
    assertSchemaRefuses(RecoverAuditReportSchema, { ...value, recover: { ...recover, undeclared: true } });
  });
});
