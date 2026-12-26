import { fixtureHuskProof } from "../../helpers/worktree-husk-fixture.js";
/** Cleanup orientation retains published authorization and outside-checkout boundaries. */
import { makeHuskStamp } from "../../helpers/worktree-husk-fixture.js";
import { describe, expect, it } from "vitest";
import { createAgendaFixtureInput, frameWithRow, workUnitRow } from "../../helpers/agenda-fixtures.js";
import { sessionInitFixture, worktreeSync } from "../../helpers/session-init-fixtures.js";
import { StaleWorktreeSweepResultSchema } from "../../../src/lib/session-init/stale-worktree-sweep-schema.js";
import type { StaleWorktreeSweepResult } from "../../../src/lib/session-init/stale-worktree-sweep.js";
import { SlugSchema } from "../../../src/lib/kernel/index.js";
import type { OrphanBranchReport } from "../../../src/lib/session-init/orphan-branch-sweep.js";
import { missingRegistrationActions } from "../../../src/lib/session-init/missing-worktree-folders.js";
import { PROJECTION_LOCK_REASON } from "../../../src/lib/git/worktree-removal.js";
import {
  projectRenameMoveRemedy,
  type RenameMoveRemedy,
  type RenameMoveReplay,
  type RenameMoveResidue,
} from "../../../src/lib/session-init/lifecycle-residue-sweep.js";
import { projectSuccessorReadiness } from "../../../src/lib/work-unit/retirement-lifecycle-result.js";
import { deriveCurrentHuskAdvisory } from "../../../src/lib/session-init/current-husk-advisory.js";
import { compileCleanupOrientation } from "../../../src/commands/agenda/cleanup.js";
import { orderOrientationSurfaces } from "../../../src/commands/agenda/orientation.js";
import { type AgendaStep } from "../../../src/commands/agenda/schema.js";
import type { WorktreeMarkerReadResult } from "../../../src/lib/git/worktree-marker.js";
import type { Store } from "../../../src/lib/store/contract.js";

const refStore = { capabilities: { stateOffBranch: true } } as Store;

async function huskInput(kind: "current" | "manual-only", primary = true) {
  const original = workUnitRow(false, true);
  const row = { ...original, checkout: { ...original.checkout, path: "/repo/work" } };
  const base = frameWithRow(row);
  const frame = primary ? base : { ...base, roster: [row], primaryAvailability: { kind: "unsafe" as const, checkoutPath: null, reasons: ["primary is unavailable"] } };
  const marker: WorktreeMarkerReadResult = { kind: "present", marker: { spawnedByArc: true, wuName: "work",
    spawningIdentity: "andrew", createdAt: "2026-11-01T00:00:00Z", husk: makeHuskStamp({ sha: "a".repeat(40),
      at: "2026-11-01T00:00:00Z", subject: { kind: "work-unit", name: "work" }, branch: "feat/work",
      ...(kind === "current" ? { authorization: "discard-confirmed", remoteRef: null,
        evidence: { kind: "git-transition", transition: "abandon", resultDigest: `sha256:${"b".repeat(64)}` } } : {}),
    }) } };
  const husk = deriveCurrentHuskAdvisory({ worktreePath: "/repo/work", branch: null, head: "a".repeat(40), marker,
    stateOffBranch: kind === "manual-only" });
  if (husk === null) throw new Error("Expected a husk fixture");
  const envelope = await sessionInitFixture({ derivedLocusState: async () => frame,
    worktreeIdentity: async () => ({ kind: "linked", path: "/repo/work" }),
    worktree: async () => worktreeSync({ branch: null, state: "detached-head" }), currentHusk: async () => husk });
  return createAgendaFixtureInput(envelope, { signals: { next: true } });
}
function offers(steps: AgendaStep[]) { return steps.filter(step => step.type === "offer"); }

describe("agenda current husk cleanup", () => {
  it("offers current teardown from the primary and hands off", async () => {
    const value = await huskInput("current");
    const steps = orderOrientationSurfaces(compileCleanupOrientation(value));
    expect(steps).toEqual(expect.arrayContaining([expect.objectContaining({ type: "render", surface: "husk",
      text: expect.stringContaining("discard-confirmed") })]));
    const offer = offers(steps)[0];
    expect(offer).toMatchObject({ ask: "orientation", choices: [{ kind: "actions", accepts: [],
      actions: [{ argv: ["arc", "teardown", "work", "--husk", "/repo/work"], checkout: "/repo" }], then: { kind: "handoff" } }] });
  });

  it("keeps a husk teardown as text when no primary checkout resolves", async () => {
    const steps = orderOrientationSurfaces(compileCleanupOrientation(await huskInput("current", false)));
    expect(steps).toEqual([expect.objectContaining({ type: "render", surface: "husk", text: expect.stringContaining("arc teardown") })]);
  });

  it("keeps manual-only cleanup subject to inspection and saving personal state", async () => {
    const value = await huskInput("manual-only");
    const steps = orderOrientationSurfaces(compileCleanupOrientation({ ...value, entry: { ...value.entry, store: refStore } }));
    expect(steps).toEqual([expect.objectContaining({ type: "render", surface: "husk", text: expect.stringContaining("pre-store-husk") })]);
    const render = steps[0];
    if (render?.type !== "render") throw new Error("Expected manual cleanup guidance");
    expect(render.text).toMatch(/inspect[\s\S]*manual decision[\s\S]*arc save[\s\S]*git worktree list[\s\S]*ls-files -v[\s\S]*git worktree unlock[\s\S]*git -c status.showUntrackedFiles=normal worktree remove/iu);
    expect(render.text).toContain("primary checkout");
    expect(offers(steps)).toEqual([]);
  });

  it("directs a backend with no projection save to copy the husk's files out by hand", async () => {
    const value = await huskInput("manual-only");
    const inRepo = { capabilities: { stateOffBranch: false } } as Store;
    const steps = orderOrientationSurfaces(compileCleanupOrientation({ ...value, entry: { ...value.entry, store: inRepo } }));
    const render = steps[0];
    if (render?.type !== "render") throw new Error("Expected manual cleanup guidance");
    expect(render.text).toMatch(/inspect[\s\S]*manual decision[\s\S]*copy out by hand[\s\S]*worktree remove/iu);
    expect(render.text).not.toContain("arc save");
  });
});

async function sweepInput(overrides: Partial<StaleWorktreeSweepResult>, linked = false, orphans: OrphanBranchReport[] = [],
  extra: { orphanWarnings?: string[]; storeBacked?: boolean } = {}) {
  const sweep = StaleWorktreeSweepResultSchema.parse({ remoteEvidence: "exact", missingFolders: [], worktrees: [],
    renameMoves: [], retirements: [], warnings: [], ...overrides });
  const original = workUnitRow();
  const row = { ...original, checkout: { ...original.checkout, primary: !linked, path: linked ? "/repo/work" : "/repo" } };
  const input = createAgendaFixtureInput(await sessionInitFixture({ derivedLocusState: async () => frameWithRow(row),
    worktreeIdentity: async () => linked ? { kind: "linked", path: "/repo/work" } : { kind: "primary" },
    sweep: async () => sweep, orphanBranchSweep: async () => ({ remoteEvidence: "exact", orphans,
      ...(extra.orphanWarnings === undefined ? {} : { warnings: extra.orphanWarnings }) }) }), { signals: { next: true, seed: "-literal seed" } });
  return extra.storeBacked ? { ...input, entry: { ...input.entry, store: refStore } } : input;
}
function actionableRetirement(candidates: string[] = []) {
  const pending = { status: "pending" as const };
  return { status: "actionable" as const, worktreePath: "/repo/old", lifecycle: {
    subject: { slug: "old", branch: "feat/old" }, transition: "abandon" as const,
    cleanup: { branch: pending, worktree: pending, userWorkspace: pending },
    successorReadiness: projectSuccessorReadiness(candidates, true),
  }, teardown: { text: "arc teardown old", argv: ["arc", "teardown", "old"] as const } };
}

describe("agenda retirement cleanup", () => {
  it("offers the published teardown and unique successor independently", async () => {
    const steps = orderOrientationSurfaces(compileCleanupOrientation(await sweepInput({ retirements: [actionableRetirement(["next"])] })));
    const choices = offers(steps)[0]?.choices;
    expect(steps[0]).toMatchObject({ type: "render", surface: "retirements", text: expect.stringContaining("**Landed retirement cleanup:** 1") });
    expect(choices).toEqual([
      { kind: "actions", label: "arc teardown old", accepts: [], actions: [{ text: "arc teardown old", argv: ["arc", "teardown", "old"] }],
        then: { kind: "recompile", argv: ["arc", "agenda", "session-init", "--json", "--", "-literal seed"] } },
      { kind: "actions", label: "arc start next", accepts: [], actions: [{ text: "arc start next", argv: ["arc", "start", "next"] }], then: { kind: "handoff" } },
    ]);
  });

  it("renders several ready successors without selecting a default", async () => {
    const steps = orderOrientationSurfaces(compileCleanupOrientation(await sweepInput({ retirements: [actionableRetirement(["next", "other"])] })));
    expect(steps[0]).toMatchObject({ type: "render", surface: "retirements", text: expect.stringContaining("Ready successors: `next`, `other`; no default selected") });
    expect(offers(steps)[0]?.choices).toHaveLength(1);
  });

  it("renders a blocked retirement and its reason with no offer", async () => {
    const steps = orderOrientationSurfaces(compileCleanupOrientation(await sweepInput({ retirements: [{ status: "blocked", worktreePath: "/repo/old",
      subject: { slug: "old", branch: "feat/old" }, reason: "uncommitted" }] })));
    expect(steps).toEqual([{ type: "render", surface: "retirements", text: "**Landed retirement cleanup:** 1 design unit(s) have authoritative cleanup residue:\n- `old` (`feat/old`) — uncommitted; surfaced without an action" }]);
  });
});


function renameMove(from: string) {
  const worktree = { path: from, head: "a".repeat(40), branch: "feat/new-name", detached: false, primary: false, folderPresent: true };
  const move = projectRenameMoveRemedy(worktree, { kind: "present", marker: { spawnedByArc: true, wuName: "new-name",
    createdFor: { kind: "work-unit", name: "new-name" }, spawningIdentity: "andrew", createdAt: "2026-11-01T00:00:00Z",
    renameMovePending: { oldSlug: "old-name", newSlug: "new-name", branch: worktree.branch, head: worktree.head, from,
      to: "/repo/new path$(literal)'suffix" },
  } }, [worktree]);
  if (move === null || !isMoveThenSettle(move)) throw new Error("Expected a rename move fixture");
  return move;
}

function isMoveThenSettle(move: RenameMoveResidue): move is Extract<RenameMoveResidue, { actions: [RenameMoveRemedy, RenameMoveReplay] }> {
  return move.actions.length === 2;
}

describe("agenda deferred rename moves", () => {
  it("offers the move from outside and the replay from the destination", async () => {
    const move = renameMove("/repo/old path;literal");
    const steps = orderOrientationSurfaces(compileCleanupOrientation(await sweepInput({ renameMoves: [move] })));
    expect(steps[0]).toMatchObject({ type: "render", surface: "rename-moves", text: expect.stringContaining(move.remedy.text) });
    expect(offers(steps)[0]).toMatchObject({ ask: "orientation", choices: [{ kind: "actions", actions: [
      { argv: move.remedy.argv, checkout: "/repo" },
      { argv: ["arc", "rename", "old-name", "new-name"], checkout: move.to },
    ], then: { kind: "recompile" } }] });
  });
});

function huskReport(subject: { kind: "work-unit"; name: string } | { kind: "branch"; ref: string } | { kind: "errand"; slug: string }) {
  const key = subject.kind === "work-unit" ? subject.name : subject.kind === "branch" ? subject.ref : subject.slug;
  const argv = subject.kind === "work-unit" ? ["arc", "teardown", subject.name]
    : subject.kind === "branch" ? ["arc", "teardown", "--branch", subject.ref] : undefined;
  return { kind: "husk" as const, worktreePath: `/repo/${key}`, branch: null, stampedBranch: `feat/${key}`, completedWorkUnit: null,
    subject, stamp: fixtureHuskProof, decision: { action: "removable" as const },
    actions: argv === undefined ? [{ text: `No exact husk cleanup driver serves ${key}; cleanup is manual.` }] : [{ text: argv.join(" "), argv }],
  };
}

describe("agenda stale worktree cleanup", () => {
  it("offers each removable report's teardown or published actions once", async () => {
    const action = { text: "arc teardown branched", argv: ["arc", "teardown", "branched"] as const };
    const steps = orderOrientationSurfaces(compileCleanupOrientation(await sweepInput({ worktrees: [
      { kind: "branched", branch: "feat/branched", worktreePath: "/repo/branched", decision: { action: "removable" }, teardown: action,
        actions: [{ ...action, argv: [...action.argv] }] },
      { kind: "detached", branch: null, workUnit: "detached", worktreePath: "/repo/detached", decision: { action: "removable" },
        actions: [{ text: "arc teardown detached", argv: ["arc", "teardown", "detached"] }] },
      huskReport({ kind: "work-unit", name: "husk" }), huskReport({ kind: "branch", ref: "feat/adopted" }),
    ] })));
    expect(steps[0]).toMatchObject({ type: "render", surface: "stale-worktrees", text: expect.stringContaining("**Stale worktrees:** 4") });
    const choices = offers(steps)[0]?.choices;
    expect(choices).toHaveLength(4);
    expect(choices?.flatMap(choice => choice.kind === "actions" ? choice.actions.map(item => item.argv) : [])).toEqual([
      ["arc", "teardown", "branched"], ["arc", "teardown", "detached"], ["arc", "teardown", "husk"], ["arc", "teardown", "--branch", "feat/adopted"],
    ]);
    expect(choices?.every(choice => choice.kind === "actions" && choice.then.kind === "recompile")).toBe(true);
  });

  it("says that another checkout inside a merged one keeps it", async () => {
    const steps = orderOrientationSurfaces(compileCleanupOrientation(await sweepInput({ worktrees: [{ kind: "branched", branch: "feat/outer",
      worktreePath: "/repo/outer", decision: { action: "blocked", reason: "nested-checkout" } }] })));
    expect(steps[0]).toMatchObject({ type: "render", surface: "stale-worktrees", text: expect.stringContaining("another checkout inside it; surfaced, not removed") });
  });
  it.each([{ subject: { kind: "errand" as const, slug: "done" } }, { subject: { kind: "work-unit" as const, name: "done" }, manual: true },
    { subject: { kind: "errand" as const, slug: "done" }, moved: true }])("gives what the removal check says in place of the steps for a husk that holds another checkout ($subject.kind, moved: $moved)", async ({ subject, manual, moved }) => {
    const report = { ...huskReport(subject), decision: { action: "blocked" as const, reason: "nested-checkout" as const },
      innerCheckouts: "commit or discard the changes in /repo/done/inner: draft.txt",
      ...(manual ? { stamp: { kind: "manual-only" as const, reason: "evidence-mismatch" as const } } : {}),
      ...(moved ? { movedHead: { stamped: "a".repeat(40), current: "b".repeat(40) } } : {}) };
    const [step] = orderOrientationSurfaces(compileCleanupOrientation(await sweepInput({ worktrees: [report] })));
    expect(step).toMatchObject({ text: expect.stringContaining(`; ${report.innerCheckouts}. Each session start checks again`) });
    expect(step).not.toMatchObject({ text: expect.stringMatching(/worktree (?:unlock|remove) '/u) });
  });
  it("keeps a blocked report's published teardown as text", async () => {
    const steps = orderOrientationSurfaces(compileCleanupOrientation(await sweepInput({ worktrees: [{ kind: "branched", branch: "feat/blocked",
      worktreePath: "/repo/blocked", decision: { action: "blocked", reason: "locked" }, teardown: { text: "arc teardown blocked", argv: ["arc", "teardown", "blocked"] } }] })));
    expect(steps[0]).toMatchObject({ type: "render", surface: "stale-worktrees", text: expect.stringContaining("locked") });
    expect(offers(steps)).toEqual([]);
  });

  it("renders external, manual-only, outside and errand husks without cleanup choices", async () => {
    const work = huskReport({ kind: "work-unit", name: "old" });
    const steps = orderOrientationSurfaces(compileCleanupOrientation(await sweepInput({ worktrees: [
      { kind: "branched", branch: "other", worktreePath: "/repo/external", decision: { action: "external" } },
      { ...work, stamp: { kind: "manual-only", reason: "pre-store-husk" }, decision: { action: "blocked", reason: "pre-store-husk" },
        actions: [{ text: "Inspect the pre-store-husk; cleanup requires a manual decision." }] },
      { ...work, worktreePath: "/repo/outside", decision: { action: "outside", reason: "untrusted-marker" }, actions: undefined },
      huskReport({ kind: "errand", slug: "reserved" }),
    ] })));
    expect(steps[0]).toMatchObject({ type: "render", surface: "stale-worktrees", text: expect.stringContaining("externally managed or anchored") });
    expect(steps[0]).toMatchObject({ text: expect.stringContaining("pre-store-husk") });
    expect(steps[0]).toMatchObject({ text: expect.stringContaining("untrusted") });
    expect(steps[0]).toMatchObject({ text: expect.stringContaining("reserved") });
    expect(offers(steps)).toEqual([]);
  });

  it.each([
    { name: "errand", manual: {} },
    { name: "pre-store", manual: { stamp: { kind: "manual-only" as const, reason: "pre-store-husk" as const } } },
  ])("withholds a manual $name husk's removal until its moved HEAD is back at the stamped commit", async ({ manual }) => {
    const worktreePath = "/repo/alice's husk", quotedPath = `'/repo/alice'"'"'s husk'`;
    const stamped = "a".repeat(40), current = "b".repeat(40);
    const report = { ...huskReport({ kind: "errand", slug: "manual" }), ...manual, worktreePath,
      decision: { action: "blocked" as const, reason: "evidence-unavailable" as const }, actions: undefined };
    const compile = async (moved: boolean) => orderOrientationSurfaces(compileCleanupOrientation(await sweepInput(
      { worktrees: [moved ? { ...report, movedHead: { stamped, current } } : report] }, false, [], { storeBacked: true })));

    const [held, ...rest] = await compile(true);
    if (held?.type !== "render") throw new Error("Expected manual cleanup guidance");
    expect(held.text).toContain("HEAD moved");
    expect(held.text).toContain(current);
    expect(held.text).toContain(`git -C ${quotedPath} log --oneline HEAD --not --branches`);
    expect(held.text).toContain(`git -C ${quotedPath} switch --detach --no-overwrite-ignore '${stamped}'`);
    expect(held.text).not.toMatch(/worktree (?:unlock|remove)/u);
    expect(rest).toEqual([]);

    const [returned] = await compile(false);
    if (returned?.type !== "render") throw new Error("Expected manual cleanup guidance");
    expect(returned.text).toContain(`git -c status.showUntrackedFiles=normal worktree remove ${quotedPath}`);
    expect(returned.text).not.toContain("HEAD moved");
  });

  it("quotes a damaged stamp in the switch it prints", async () => {
    const report = { ...huskReport({ kind: "errand", slug: "manual" }), decision: { action: "blocked" as const, reason: "head-moved" as const },
      actions: undefined, movedHead: { stamped: "main; echo it's run", current: "b".repeat(40) } };
    const [held] = orderOrientationSurfaces(compileCleanupOrientation(await sweepInput({ worktrees: [report] })));
    expect(held).toMatchObject({ type: "render", text: expect.stringContaining(`--no-overwrite-ignore 'main; echo it'"'"'s run'`) });
  });

  it("shows an unfinished teardown's retry as text, not as a choice, while remote evidence is missing", async () => {
    const report = { ...huskReport({ kind: "work-unit", name: "old" }), unfinishedRelease: true as const,
      decision: { action: "blocked" as const, reason: "evidence-unavailable" as const },
      actions: [{ text: "arc teardown old --husk /repo/old", argv: ["arc", "teardown", "old", "--husk", "/repo/old"] }] };
    const steps = orderOrientationSurfaces(compileCleanupOrientation(await sweepInput({ worktrees: [report] })));
    expect(steps).toEqual([expect.objectContaining({ type: "render", surface: "stale-worktrees",
      text: expect.stringMatching(/`design unit old` — an earlier teardown did not finish releasing its projected files; retry it from here, and if it refuses, make the repair it names; `arc teardown old --husk \/repo\/old`/u) })]);
  });

  it("quotes manual husk commands and keeps them non-executable", async () => {
    const worktreePath = "/repo/alice's $(save) husk";
    const quotedPath = `'/repo/alice'"'"'s $(save) husk'`;
    const report = huskReport({ kind: "errand", slug: "manual" });
    const steps = orderOrientationSurfaces(compileCleanupOrientation(await sweepInput({ worktrees: [{ ...report, worktreePath }] },
      false, [], { storeBacked: true })));
    const render = steps[0];
    if (render?.type !== "render") throw new Error("Expected manual cleanup guidance");
    expect(render.text).toContain(`git worktree unlock ${quotedPath}`);
    expect(render.text).toContain(`git -c status.showUntrackedFiles=normal worktree remove ${quotedPath}`);
    expect(render.text).toMatch(/arc save[\s\S]*saves only the records projected there[\s\S]*if it refuses there, copy out by hand[\s\S]*status --ignored --untracked-files=all[\s\S]*every commit no local branch holds[\s\S]*log --oneline HEAD --not --branches`[\s\S]*creating a branch for it[\s\S]*primary checkout/u);
    expect(steps.every(step => step.type === "render")).toBe(true);
  });
});


describe("agenda missing checkout registrations", () => {
  it("offers typed teardown actions while owner-held unlocks stay manual", async () => {
    const unlocked = missingRegistrationActions("/repo/gone", { lock: undefined, workUnitName: "gone" });
    const projection = missingRegistrationActions("/repo/projected", { lock: PROJECTION_LOCK_REASON, workUnitName: "projected" });
    const locked = missingRegistrationActions("/repo/locked path", { lock: null, workUnitName: "locked" });
    const steps = orderOrientationSurfaces(compileCleanupOrientation(await sweepInput({ missingFolders: [
      { worktreePath: "/repo/gone", branch: "feat/gone", outcome: "missing", actions: unlocked },
      { worktreePath: "/repo/projected", branch: "feat/projected", outcome: "missing", actions: projection },
      { worktreePath: "/repo/locked path", branch: "feat/locked", outcome: "locked", actions: locked },
    ] })));
    expect(steps[0]).toMatchObject({ type: "render", surface: "missing-folders", text: expect.stringContaining(unlocked[0]!.text) });
    expect(steps[0]).toMatchObject({ text: expect.stringContaining(locked[0]!.text) });
    const choices = offers(steps)[0]?.choices;
    expect(choices?.flatMap(choice => choice.kind === "actions" ? choice.actions.map(action => action.argv) : [])).toEqual([
      ["arc", "teardown", "gone"], ["arc", "teardown", "projected"],
    ]);
    expect(choices?.every(choice => choice.kind === "actions" && choice.then.kind === "recompile")).toBe(true);
    expect(steps.some(step => step.type === "exec")).toBe(false);
  });

});

it("keeps cleanup silent when a failed roster leaves the sweep absent", async () => {
  const envelope = await sessionInitFixture({ roster: async () => { throw new Error("Roster unavailable"); } });
  expect(orderOrientationSurfaces(compileCleanupOrientation(createAgendaFixtureInput(envelope)))).toEqual([]);
});


describe("agenda orphan branch cleanup", () => {
  it("offers shipped and merged reports using their published commands", async () => {
    const teardown = { text: "arc teardown shipped", argv: ["arc", "teardown", "shipped"] as const };
    const steps = orderOrientationSurfaces(compileCleanupOrientation(await sweepInput({}, false, [
      { branch: "feat/shipped", merged: false, shippedWorkUnit: SlugSchema.parse("shipped"), teardown, actions: [{ ...teardown, argv: [...teardown.argv] }] },
      { branch: "fix/adopted", merged: true, shippedWorkUnit: null, actions: [{ text: "git branch -D fix/adopted", argv: ["git", "branch", "-D", "fix/adopted"] }] },
    ])));
    expect(steps[0]).toMatchObject({ text: expect.stringContaining("`feat/shipped` — design unit shipped, but could not confirm this branch merged → clean up?; `arc teardown shipped`") });
    expect(steps[0]).toMatchObject({ type: "render", surface: "branch-orphans", text: expect.stringContaining("**Branch orphans:** 2") });
    expect(offers(steps)[0]?.choices).toMatchObject([
      { kind: "actions", actions: [{ argv: teardown.argv }], then: { kind: "recompile" } },
      { kind: "actions", actions: [{ argv: ["git", "branch", "-D", "fix/adopted"] }], then: { kind: "recompile" } },
    ]);
  });

  it("says nothing of an unconfirmed merge when a shipped design unit's branch did merge", async () => {
    const teardown = { text: "arc teardown shipped", argv: ["arc", "teardown", "shipped"] as const };
    const steps = orderOrientationSurfaces(compileCleanupOrientation(await sweepInput({}, false, [
      { branch: "feat/shipped", merged: true, shippedWorkUnit: SlugSchema.parse("shipped"), teardown, actions: [{ ...teardown, argv: [...teardown.argv] }] },
    ])));
    expect(steps[0]).toMatchObject({ text: expect.stringContaining("`feat/shipped` — design unit shipped → clean up?; `arc teardown shipped`") });
  });

  it("says a checkout's landing could not be confirmed, not that it is unmerged", async () => {
    const steps = orderOrientationSurfaces(compileCleanupOrientation(await sweepInput({ worktrees: [{ kind: "branched", branch: "feat/squashed",
      worktreePath: "/repo/squashed", decision: { action: "blocked", reason: "unmerged" } }] })));
    expect(JSON.stringify(steps)).toContain("could not confirm it merged; surfaced, not removed");
    expect(JSON.stringify(steps)).not.toContain("unmerged");
  });

  it("keeps unmerged and evidence-unavailable orphan branches as text", async () => {
    const steps = orderOrientationSurfaces(compileCleanupOrientation(await sweepInput({}, false, [
      { branch: "feat/keep", merged: false, shippedWorkUnit: null, actions: [{ text: "Branch feat/keep is kept for its owner. Its owner may run git branch -D feat/keep after preserving its work." }] },
      { branch: "fix/unknown", merged: null, shippedWorkUnit: null, blockingReason: "evidence-unavailable" },
    ])));
    expect(steps).toEqual([{ type: "render", surface: "branch-orphans", text: expect.stringContaining("could not confirm it merged; surfaced, not removed") }]);
    expect(steps[0]).toMatchObject({ text: expect.stringContaining("remote evidence unavailable; no cleanup authority") });
    expect(steps[0]).toMatchObject({ text: expect.stringContaining("Branch feat/keep is kept for its owner.") });
  });
});

describe("agenda cleanup from a linked checkout", () => {
  it("renders no other checkout's or branch's residue", async () => {
    const steps = orderOrientationSurfaces(compileCleanupOrientation(await sweepInput({
      worktrees: [huskReport({ kind: "work-unit", name: "other" })], renameMoves: [renameMove("/repo/work")],
    }, true, [{ branch: "fix/merged", merged: true, shippedWorkUnit: null,
      actions: [{ text: "git branch -D fix/merged", argv: ["git", "branch", "-D", "fix/merged"] }] }])));
    expect(steps).toEqual([]);
  });
});

describe("agenda cleanup guidance that names its own boundary", () => {
  it("renders a marked checkout's commands as alternatives in its own checkout and keeps markerless removal guidance", async () => {
    const steps = orderOrientationSurfaces(compileCleanupOrientation(await sweepInput({ worktrees: [
      { kind: "branched", branch: "feat/unbound", worktreePath: "/repo/unbound", decision: { action: "external" }, actions: [
        { text: "arc materialize unbound --here", argv: ["arc", "materialize", "unbound", "--here"], checkout: "/repo/unbound" },
        { text: "arc locus release", argv: ["arc", "locus", "release"], checkout: "/repo/unbound" }] },
      { kind: "branched", branch: "feat/anchored", worktreePath: "/repo/anchored", decision: { action: "external" },
        teardown: { text: "arc teardown anchored", argv: ["arc", "teardown", "anchored"] } },
      { kind: "branched", branch: "other", worktreePath: "/repo/external", decision: { action: "external" } },
    ] })));
    const render = steps[0];
    if (render?.type !== "render") throw new Error("Expected stale worktree guidance");
    const [unbound, anchored, external] = render.text.split("\n").slice(1);
    expect(unbound).toContain("ARC-marked with no cleanup driver here; use one of its commands rather than removing it by hand");
    expect(unbound).toContain("(`arc locus release` gives up the checkout and removes one ARC created)");
    expect(unbound).toContain("`arc materialize unbound --here` in `/repo/unbound` or `arc locus release` in `/repo/unbound`");
    expect(anchored).toContain("ARC-marked with no cleanup driver here; use one of its commands rather than removing it by hand; `arc teardown anchored`");
    expect(anchored).not.toContain("arc locus release");
    for (const line of [unbound, anchored]) expect(line).not.toContain("remove manually");
    expect(external).toContain("externally managed or anchored, with no ARC cleanup command here; inspect it before any manual removal");
    expect(external).not.toContain("no ARC marker");
    expect(offers(steps)).toEqual([]);
  });

  it("names the store's save before manual husk cleanup", async () => {
    const report = huskReport({ kind: "errand", slug: "manual" });
    const steps = orderOrientationSurfaces(compileCleanupOrientation(await sweepInput({ worktrees: [report] }, false, [], { storeBacked: true })));
    const render = steps[0];
    if (render?.type !== "render") throw new Error("Expected manual cleanup guidance");
    expect(render.text).toMatch(/`arc save` in the husk; it saves only the records projected there[\s\S]*status --ignored[\s\S]*worktree remove/u);
    expect(render.text).not.toContain("arc user save");
  });

  it("names the store's save for the current husk", async () => {
    const value = await huskInput("manual-only");
    const steps = orderOrientationSurfaces(compileCleanupOrientation({ ...value, entry: { ...value.entry, store: refStore } }));
    expect(steps).toEqual([expect.objectContaining({ type: "render", surface: "husk", text: expect.stringContaining("`arc save` in the husk") })]);
    expect(steps[0]).not.toMatchObject({ text: expect.stringContaining("arc user save") });
  });

  it("renders a blocked retirement's repair once without offering teardown", async () => {
    const repair = "The work-unit lineage has unresolved conflicts: {\"kind\":\"lineage/transition\"}. Resolve the named conflict records, then retry checkout cleanup.";
    const steps = orderOrientationSurfaces(compileCleanupOrientation(await sweepInput({ retirements: [{ status: "blocked", worktreePath: "/repo/old",
      subject: { slug: "old", branch: "feat/old" }, reason: "repair-required", repair, actions: [{ text: repair }] }] })));
    expect(steps).toEqual([{ type: "render", surface: "retirements",
      text: expect.stringContaining(`\`old\` (\`feat/old\`) — repair-required: ${repair}; surfaced without an action`) }]);
    expect(steps[0]?.type === "render" && steps[0].text.split(repair).length).toBe(2);
  });

  it("renders an unfinished orphan sweep's warning when it lists no orphan", async () => {
    const warning = "Branch claims are incomplete; restore complete claims and retry session status.";
    const failed = orderOrientationSurfaces(compileCleanupOrientation(await sweepInput({}, false, [], { orphanWarnings: [warning] })));
    expect(failed).toEqual([{ type: "render", surface: "branch-orphans", text: expect.stringContaining(`- Orphan sweep warning: ${warning}`) }]);
    expect(orderOrientationSurfaces(compileCleanupOrientation(await sweepInput({}, false, [])))).toEqual([]);
  });

  it("lists a move whose checkout left its recorded branch with the repair and no offer", async () => {
    const to = "/repo/new-name";
    const worktree = { path: to, head: "a".repeat(40), branch: "feat/other", detached: false, primary: false, folderPresent: true };
    const move = projectRenameMoveRemedy(worktree, { kind: "present", marker: { spawnedByArc: true, wuName: "new-name",
      createdFor: { kind: "work-unit", name: "new-name" }, spawningIdentity: "andrew", createdAt: "2026-11-01T00:00:00Z",
      renameMovePending: { oldSlug: "old-name", newSlug: "new-name", branch: "feat/new-name", head: worktree.head,
        from: "/repo/old-name", to },
    } }, [worktree]);
    if (move === null) throw new Error("Expected a listed rename fixture");
    expect(orderOrientationSurfaces(compileCleanupOrientation(await sweepInput({ renameMoves: [move] })))).toEqual([{
      type: "render", surface: "rename-moves", text: "**Deferred rename moves:** 1 renamed worktree path(s) lag:\n"
        + "- `/repo/old-name` → `/repo/new-name`; The checkout at '/repo/new-name' holds branch 'feat/other', not the "
        + "recorded branch 'feat/new-name'; switch it back with git switch 'feat/new-name' to settle the move. "
        + "Surfaced without an action." }]);
  });

  it("offers only the settlement for a checkout that already moved", async () => {
    const to = "/repo/new-name";
    const worktree = { path: to, head: "a".repeat(40), branch: "feat/new-name", detached: false, primary: false, folderPresent: true };
    const move = projectRenameMoveRemedy(worktree, { kind: "present", marker: { spawnedByArc: true, wuName: "new-name",
      createdFor: { kind: "work-unit", name: "new-name" }, spawningIdentity: "andrew", createdAt: "2026-11-01T00:00:00Z",
      renameMovePending: { oldSlug: "old-name", newSlug: "new-name", branch: worktree.branch, head: worktree.head, from: "/repo/old-name", to },
    } }, [worktree]);
    if (move === null) throw new Error("Expected a moved rename fixture");
    const steps = orderOrientationSurfaces(compileCleanupOrientation(await sweepInput({ renameMoves: [move] })));
    expect(steps[0]).toMatchObject({ type: "render", surface: "rename-moves", text: expect.stringContaining("already moved") });
    expect(offers(steps)).toEqual([expect.objectContaining({ choices: [expect.objectContaining({ kind: "actions",
      actions: [{ argv: ["arc", "rename", "old-name", "new-name"], text: "arc rename 'old-name' 'new-name'", checkout: to }],
      then: expect.objectContaining({ kind: "recompile" }) })] })]);
  });
});
