/** Coverage for the plain-text recovery-audit page a session reads as written. */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { renderRecoverAuditPage } from "../../../src/lib/recover/page.js";
import {
  narrowRecoverAuditReport,
  RecoverAuditReportSchema,
  type RecoverAuditReport,
} from "../../../src/lib/recover/report.js";
import { RUN_SUMMARY } from "../../fixtures/run-summary.js";

const FIXTURE_DIR = join(import.meta.dirname, "..", "..", "fixtures", "session-envelope");
const WORKFLOW = ".arc/system/workflows/arc/session-lifecycle/session-recover.md";

const FIXTURE_READS = [
  "Read these files in order, whole unless a part is named. They are the complete recovery read: read no harness"
    + " instruction file, method or design file beyond them.",
  "1. .arc/reference/agent-briefs/AGENT-BRIEF.ARC.md",
  "2. .arc/reference/agent-briefs/AGENT-BRIEF.PROJECT.md",
  "3. .arc/system/rules/DEV-RULES.ARC.md",
  "4. .arc/system/rules/DEV-RULES.PROJECT.md",
  "5. .arc/reference/strategies/STRATEGY-INDEX.md",
  "6. .arc/reference/QUICK-REFERENCE.md: only the section \"Environment & Path Context\", with its subsections",
  "7. .arc/active/current/meta-active-widget.md",
  "8. /redacted/primary/.arc/user/test-user/WORKING-MEMORY.md",
  "9. .arc/active/current/tasks-active-widget.md: the header, the current phase preamble and task 1.1 \"Exercise"
    + " the envelope\" (near line 12; current item 1.1), sliced as .arc/system/methods/read-load-set.md says",
  "10. .arc/system/workflows/arc/process-task-loop.md",
  "11. .arc/backlog/planned/fixture-cohort/cohort-fixture-cohort.md",
];
const CLOSING =
  "Recovered ARC context governs procedure and state; the compacted summary covers only the work in progress."
  + " Context loaded on demand before compaction (methods, design files, nested workflows) is not restored: load"
  + " it at its usual trigger. Recovery runs nothing else (no session-init, sync, pull, commit or push); keep any"
  + " recovery note brief.";

type Recover = NonNullable<RecoverAuditReport["recover"]>;
type ReadyFrame = Extract<Extract<Recover["recoveryFrame"], { ok: true }>["value"], { kind: "resolved" }>;

function report(name: "ready" | "dirty-path-drift"): RecoverAuditReport {
  const raw: unknown = JSON.parse(readFileSync(join(FIXTURE_DIR, `recovery-audit-${name}.json`), "utf8"));
  return RecoverAuditReportSchema.parse(raw);
}

function recoverOf(value: RecoverAuditReport): Recover {
  if (value.recover === null) throw new Error("fixture carries no recovery state");
  return value.recover;
}

function withFrame(value: RecoverAuditReport, frame: Recover["recoveryFrame"]): RecoverAuditReport {
  return { ...value, recover: { ...recoverOf(value), recoveryFrame: frame } };
}

function readyFrame(value: RecoverAuditReport): ReadyFrame {
  const frame = recoverOf(value).recoveryFrame;
  if (!frame.ok || frame.value.kind !== "resolved") throw new Error("fixture frame is not resolved");
  return frame.value;
}

function withRoster(value: RecoverAuditReport, size: number): RecoverAuditReport {
  const recover = recoverOf(value);
  if (!recover.derivedLocusState.ok) throw new Error("fixture carries no derived locus state");
  const first = recover.derivedLocusState.value.roster?.[0];
  if (first === undefined) throw new Error("fixture roster is empty");
  const roster = Array.from({ length: size }, (_unused, index) => ({
    ...first,
    checkout: { ...first.checkout, path: `/redacted/checkout-${index}` },
  }));
  return {
    ...value,
    recover: { ...recover, derivedLocusState: { ok: true, value: { ...recover.derivedLocusState.value, roster } } },
  };
}

type Roster = NonNullable<Extract<Recover["derivedLocusState"], { ok: true }>["value"]["roster"]>;
type Subject = NonNullable<Roster[number]["subject"]>;

type Identity = Roster[number]["identity"];

const PAUSED: Identity = { kind: "errand", key: "set-aside", claimId: "c".repeat(32), protection: "full",
  branch: "fix/set-aside", purpose: "errand", origin: "description", originEntry: null, state: "paused",
  savedHead: "a".repeat(40), changeRequest: null };
const AWAITING: Identity = { ...PAUSED, key: "handed-off", branch: "fix/handed-off", state: "awaiting-merge",
  savedHead: null, changeRequest: { repositoryRef: "example/repo", hostRef: "github.com", baseRef: "main",
    headRef: "fix/handed-off", headSha: "a".repeat(40) } };

function freeWithTransients(entering: string,
  transients: ReadonlyArray<[Subject, string, Identity?]>): RecoverAuditReport {
  const value = report("ready");
  const recover = recoverOf(value);
  if (!recover.derivedLocusState.ok) throw new Error("fixture carries no derived locus state");
  const state = recover.derivedLocusState.value;
  const rows = state.roster ?? [];
  const first = rows[0];
  if (first === undefined) throw new Error("fixture roster is empty");
  const roster: Roster = [...rows, ...transients.map(([subject, path, identity = null]) =>
    ({ ...first, kind: "transient" as const, subject, identity, context: null, checkout: { ...first.checkout, path } }))];
  return { ...value, recover: { ...recover,
    derivedLocusState: { ok: true, value: { ...state, roster } },
    recoveryFrame: { ok: true, value: { kind: "none", subject: null, checkoutPath: entering, parentCheckoutPath: null,
      workflow: null, sessionType: null } } } };
}

function lines(page: string): string[] {
  return page.trimEnd().split("\n");
}

describe("recovery-audit page", () => {
  it("names the checkout, the ordered reads with their parts, and the step to resume", () => {
    expect(lines(renderRecoverAuditPage(report("ready")))).toEqual([
      "recover-audit: ready",
      "Checkout: /redacted/worktree. Run every read and resumed command there.",
      "Resume: process-task-loop for design unit active-widget (execution), after the reads below.",
      ...FIXTURE_READS,
      CLOSING,
    ]);
  });

  it("gives the run beside the frame, with the one read that is no file", () => {
    const value = report("ready");
    const page = lines(renderRecoverAuditPage({ ...value, autonomy: RUN_SUMMARY }));
    expect(page).toEqual([
      "recover-audit: ready",
      "Checkout: /redacted/worktree. Run every read and resumed command there.",
      "Resume: process-task-loop for design unit active-widget (execution), after the reads below.",
      "Read these files in order, whole unless a part is named. With the `arc autonomy show` named below, they are the"
        + " complete recovery read: read no harness instruction file, method or design file beyond them.",
      ...FIXTURE_READS.slice(1),
      ...RUN_SUMMARY.text.split("\n"),
      "Required read: run `arc autonomy show` before you edit, ask a boundary or act. It prints the approved plan and the run's log.",
      CLOSING,
    ]);
  });

  it("counts what a run owes where naming each would take the page past one 2 KB preview", () => {
    const [line] = RUN_SUMMARY.text.split("\n"), ids = ["11111111", "22222222", "33333333"];
    const text = [line, "Owed:", ...ids.map(id => `- ${id}: \`${"Why. ".repeat(80)}\``)].join("\n");
    const page = renderRecoverAuditPage({ ...report("ready"), autonomy: { ...RUN_SUMMARY, text, owed: { stops: ids.slice(0, 2), decisions: ids.slice(2), unread: 0 } } });
    expect(Buffer.byteLength(page)).toBeLessThanOrEqual(2048);
    expect(lines(page).slice(-4)).toEqual([line,
      "Owed an answer: 2 stops and 1 provisional decision. Nothing is released while a stop is among them.",
      "Required read: run `arc autonomy show` before you edit, ask a boundary or act. It prints the approved plan and the run's log.",
      CLOSING]);
  });

  it("gives no run where recovery stops, since no work resumes", () => {
    const value = report("dirty-path-drift");
    expect(renderRecoverAuditPage({ ...value, autonomy: RUN_SUMMARY })).toBe(renderRecoverAuditPage(value));
  });

  it("stays within one 2 KB preview however many checkouts are registered", () => {
    const few = withRoster(report("ready"), 1);
    const many = withRoster(report("ready"), 15);
    const page = renderRecoverAuditPage(many);
    expect(page).toBe(renderRecoverAuditPage(few));
    expect(Buffer.byteLength(page)).toBeLessThanOrEqual(2048);
    const narrowed = JSON.stringify(narrowRecoverAuditReport(many, { roster: false }));
    expect(narrowed).toBe(JSON.stringify(narrowRecoverAuditReport(few, { roster: false })));
    expect(narrowed).not.toContain("/redacted/checkout-");
    expect(JSON.stringify(narrowRecoverAuditReport(many, { roster: true }))).toContain("/redacted/checkout-14");
  });

  it("stops instead of resuming when a task-list read has no verified anchor", () => {
    const value = report("ready");
    const page = renderRecoverAuditPage({ ...value, verdict: { ...value.verdict, taskCursor: null } });
    expect(page).toMatch(/^recover-audit: stop\n/u);
    expect(page).toContain("9. .arc/active/current/tasks-active-widget.md: task-list slices (no verified task anchor)");
    expect(page).toContain("Stop: .arc/active/current/tasks-active-widget.md needs a verified task anchor and the"
      + " audit has none.");
    expect(page).toContain("Recovery stopped: keep any recovery marker in place and resume no project work.");
    expect(page).not.toContain("Resume:");
  });

  it("names files dirtied after the seed, listing at most ten", () => {
    const value = report("ready");
    const drift = (addedPaths: string[]): RecoverAuditReport => ({
      ...value,
      verdict: {
        ...value.verdict,
        explainedDrift: [{
          kind: "dirty-path-drift",
          message: "files became dirty after the seed",
          detail: { resolvedPaths: [], addedPaths, committedSince: "a".repeat(40) },
        }],
      },
    });
    expect(renderRecoverAuditPage(drift(["a.ts", "b.ts"]))).toContain(
      "Dirty since the seed, and possibly missing from the compacted summary: a.ts, b.ts. Name them in your recovery"
        + " note and read their changes before resuming.",
    );
    const many = Array.from({ length: 25 }, (_unused, index) => `f${index}.ts`);
    expect(renderRecoverAuditPage(drift(many))).toContain("f9.ts and 15 more (--json lists them).");
  });

  it("routes each frame kind to its resume step", () => {
    const value = report("ready");
    const frame = readyFrame(value);
    const none = renderRecoverAuditPage(withFrame(value, { ok: true, value: {
      kind: "none", subject: null, checkoutPath: frame.checkoutPath, parentCheckoutPath: null, workflow: null,
      sessionType: null,
    } }));
    expect(none).toContain("Resume: no work is open in this checkout (between work items), after the reads below.");
    expect(none).toContain("If the compacted summary claims open Errand or other transient work, stop for direction");

    const errand = renderRecoverAuditPage(withFrame(value, { ok: true, value: {
      ...frame, subject: { kind: "errand", key: "fix-it", claimId: "c".repeat(32) }, workflow: "process-task-loop",
      parentCheckoutPath: "/redacted/parent",
    } }));
    expect(errand).toContain("Resume: process-task-loop for errand fix-it, before its parent design unit at"
      + " /redacted/parent, after the reads below.");
    expect(errand).toContain("When process-task-loop leaves or closes, derive the fresh frame with arc status --recover"
      + " --json and continue from it, never by auditing this seed again.");

    const planning = renderRecoverAuditPage({ ...value, recover: { ...recoverOf(value), recoveryFrame: { ok: true, value: {
      ...frame, workflow: "draft-design", sessionType: "planning",
    } }, loadSet: { ok: true, value: { manifestVersion: 1, entries: [
      { path: ".arc/system/rules/DEV-RULES.ARC.md", readMode: { kind: "full" } },
      { path: ".arc/active/current/meta-active-widget.md", readMode: { kind: "full" } },
      { path: ".arc/system/workflows/arc/draft-design.md", readMode: { kind: "full" } },
    ] } } }, verdict: { ...value.verdict, taskCursor: null } });
    expect(planning).toMatch(/^recover-audit: ready\n/u);
    expect(planning).toContain("Resume: draft-design for design unit active-widget (planning), after the reads below.");
    expect(planning).toContain("The planning stage comes from the meta and may lag: confirm draft-design against the"
      + " compacted summary, and if they disagree or it is unclear, stop for direction.");
    expect(planning).not.toContain("projection defect");
  });

  it.each([
    ["verify-work-unit", "execution", "verify-design-unit.md"],
    ["prepare-work-unit", "prepublication", "prepare-design-unit.md"],
    ["integrate-work-unit", "integration", "integrate-design-unit.md"],
  ] as const)("finds the document the recorded workflow %s names among the reads", (workflow, sessionType, document) => {
    const value = report("ready");
    const entries = [{ path: `.arc/system/workflows/arc/design-unit-lifecycle/${document}`, readMode: { kind: "full" as const } }];
    const page = renderRecoverAuditPage({ ...value, recover: { ...recoverOf(value),
      recoveryFrame: { ok: true, value: { ...readyFrame(value), workflow, sessionType } },
      loadSet: { ok: true, value: { manifestVersion: 1, entries } } } });
    expect(page).toContain(document);
    expect(page).not.toContain("projection defect");
  });

  it("reports a lifecycle workflow missing from the reads as a projection defect", () => {
    const value = report("ready");
    const page = renderRecoverAuditPage(withFrame(value, {
      ok: true, value: { ...readyFrame(value), workflow: "verify-work-unit" },
    }));
    expect(page).toContain("The list omits the verify-work-unit workflow, a projection defect: read"
      + " verify-design-unit.md from .arc/system/workflows too, and report the omission.");
  });

  it("carries the locus notes a ready recovery acts on", () => {
    const value = report("ready");
    const page = renderRecoverAuditPage({ ...value, recover: { ...recoverOf(value), locusGuidance: {
      kind: "ready", recovery: "Parent checkout /p was not found; return to base /b.", identities: [], cleanup: [],
      diagnostics: ["stale-marker at checkout '/w': marker parent is gone"],
    } } });
    expect(page).toContain("Note: Parent checkout /p was not found; return to base /b.");
    expect(page).toContain("Note: stale-marker at checkout '/w': marker parent is gone");
  });

  it("prints each stop reason with its detail, the marker rule, the remedy and the exact retry", () => {
    const seedPath = "/redacted/worktree/.arc/user/test-user/.internal/compaction-seed.json";
    const quoted = process.platform === "win32" ? `"${seedPath}"` : `'${seedPath}'`;
    expect(lines(renderRecoverAuditPage(report("dirty-path-drift"), { seedPath }))).toEqual([
      "recover-audit: stop",
      "- dirty-path-drift: fresh dirty-file path set differs from the compaction seed baseline",
      "  detail: {\"expected\":[\"dirty-before-seed.txt\"],\"actual\":[],\"dirty\":{\"state\":\"clean\",\"fileCount\":0}}",
      "Recovery stopped: keep any recovery marker in place and resume no project work.",
      `Each stop's remedy: ${WORKFLOW}. Retry: arc recover audit --seed-path ${quoted}`,
    ]);
  });

  it("renders the CLI's locus guidance for an unresolved checkout and truncates long detail", () => {
    const value = report("dirty-path-drift");
    const page = renderRecoverAuditPage({
      ...value,
      verdict: { ...value.verdict, stopReasons: [{ kind: "locus-unresolved", message: "no row", detail: {
        diagnostics: "x".repeat(400),
      } }] },
      recover: { ...recoverOf(value), locusGuidance: { kind: "unavailable", message: "Entering checkout /w is"
        + " unresolved (missing-identity: no claim)." } },
    });
    expect(page).toContain("… (whole in --json)");
    expect(page).toContain("Locus: Entering checkout /w is unresolved (missing-identity: no claim).");
    expect(page).toContain("Retry: arc recover audit\n");
  });

  it("names the transient work open in other checkouts, and stops only for work it does not list", () => {
    const claimId = "c".repeat(32);
    const page = lines(renderRecoverAuditPage(freeWithTransients("/redacted/primary", [
      [{ kind: "errand", key: "fix-it", claimId }, "/redacted/fix-it"],
      [{ kind: "groom", key: "sort-it", claimId }, "/redacted/sort-it"],
      [{ kind: "housekeep", key: "sweep", claimId }, "/redacted/sweep"],
      [{ kind: "errand", key: "set-aside", claimId }, "/redacted/set-aside", PAUSED],
      [{ kind: "errand", key: "handed-off", claimId }, "/redacted/handed-off", AWAITING],
      [{ kind: "errand", key: "entering", claimId }, "/redacted/primary"],
    ])));
    expect(page).toEqual([
      "recover-audit: ready",
      "Checkout: /redacted/primary. Run every read there.",
      "Resume: no work is open in this checkout (between work items), after the reads below.",
      ...FIXTURE_READS,
      "Open in other checkouts, by this session or another:",
      "- Errand fix-it, at /redacted/fix-it: .arc/system/workflows/arc/supplemental/run-errand.md",
      "- Grooming set sort-it, at /redacted/sort-it: .arc/system/workflows/arc/draft-design.md",
      "- Housekeep sweep sweep, at /redacted/sweep: .arc/system/workflows/arc/supplemental/drain-inbox.md",
      "If the compacted summary names one of these as this session's work, they agree: after the reads above, load the"
        + " workflow on its line and continue in its checkout. If it is an Errand with a reviewer's findings to"
        + " answer, also load .arc/system/methods/code-review.md, only its override when active and the section"
        + " \"Findings round\", and .arc/system/methods/review-triage.md. Leave the others alone.",
      "If the summary claims open Errand or other transient work not listed here, stop for direction: durable state and"
        + " the summary disagree.",
      CLOSING,
    ]);
  });

  it("stops for any transient work the summary claims when no other checkout has some open", () => {
    const page = renderRecoverAuditPage(freeWithTransients("/redacted/primary", []));
    expect(page).not.toContain("Open in other checkouts");
    expect(page).toContain("If the compacted summary claims open Errand or other transient work, stop for direction");
  });

  it("names a findings section the review method has", () => {
    const method = join(import.meta.dirname, "..", "..", "..", "arc", "system", "methods", "code-review.md");
    expect(readFileSync(method, "utf8")).toMatch(/^### Findings round$/mu);
  });

  it("lists every registered checkout only when asked", () => {
    const value = report("ready");
    expect(renderRecoverAuditPage(value)).not.toContain("Registered checkouts");
    const page = renderRecoverAuditPage(value, { roster: true });
    expect(page).toMatch(/\nRegistered checkouts \(2\):\n- /u);
    expect(page).toContain("- work-unit work-unit:active-widget /redacted/worktree\n");
  });
});
