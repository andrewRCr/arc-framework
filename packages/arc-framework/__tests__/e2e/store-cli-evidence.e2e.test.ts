import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SessionInitAgenda } from "../../src/commands/agenda/schema.js";
import type { SessionInitProbeResult, StatusResult } from "../../src/commands/status/types.js";
import { setMetaBulletFields } from "../../src/lib/active/meta-reader.js";
import type { ProjectReadinessViewResult } from "../../src/lib/status/project-view.js";
import { expandStoredPath } from "../../src/lib/store/stored-path.js";
import { createProjectionEnginePorts } from "../../src/lib/store/projection/engine-ports.js";
import { PROJECTION_INDEX_FILE } from "../../src/lib/store/projection/index-file.js";
import { locateProjection } from "../../src/lib/store/projection/location.js";
import { withProjectionLock } from "../../src/lib/store/projection/lock.js";
import { makeGitExec } from "../helpers/integration.js";
import { PREPARED_REMOTE_PATH } from "../helpers/prepared-repository.js";
import { invocations } from "../helpers/store/cli-invocations.js";
import {
  measuredJson, requireAgendaResume, requireCurrentUnit, requireInboxEntries, requireLocusRoster, requireProjectStatus,
} from "../helpers/store/cli-output-evidence.js";
import { requireBranchEvidence, requireProjectionStart, requireStatePull, type BranchEvidenceCommand } from "../helpers/store/cli-run-evidence.js";
import { measureStoreCli } from "../helpers/store/measure-cli.js";
import { plantRef, type PlantTreeEntry } from "../helpers/store/ref-plant.js";
import {
  copyProjectionTimingRepository, createSmallProjectionTimingTemplate, projectionLatencyCounts, timingId, type ProjectionTimingOwner,
} from "../helpers/store/ref-projection-timing.js";
import { TIMING_CURRENT_UNIT as CURRENT_UNIT, timingLinkedUnits } from "../helpers/store/ref-projection-timing-checkouts.js";
import { timingDependencyEdges, timingInboxSeeds } from "../helpers/store/ref-projection-timing-workload.js";
import { publishedTimingRefs, timingUnitCheckout } from "../helpers/store/timing-evidence-fixture.js";
import { removeGitBackedDir } from "../helpers/temp-repo.js";
import { timeLimit } from "../helpers/time-limit.js";

const TEMPLATE_TIMEOUT_MS = timeLimit("derived498789ms");
const COMMAND_TIMEOUT_MS = timeLimit("derived147790ms");
const EVIDENCE_TEST_TIMEOUT_MS = timeLimit("derived332526ms");
const STATUS = ["status", "--json"];
const SESSION_INIT = ["status", "--session-init", "--json"];
const AGENDA = ["agenda", "session-init", "--json"];
const BRANCH_COMMANDS: ReadonlyArray<{ command: BranchEvidenceCommand; args: readonly string[] }> = [
  { command: "session-init", args: SESSION_INIT },
  { command: "agenda", args: AGENDA },
  { command: "session-handoff", args: ["status", "--session-handoff", "--json"] },
];

async function alterSeededMeta(root: string, unit: ProjectionTimingOwner, fields: Parameters<typeof setMetaBulletFields>[1]): Promise<void> {
  const { ref, path } = expandStoredPath(unit.reference);
  const oldMeta = await makeGitExec(root)("git", ["show", `${ref}:${path}`]);
  await replaceSeededFile(root, ref, path, setMetaBulletFields(oldMeta.stdout, fields));
}

async function replaceSeededFile(root: string, ref: string, path: string, content: string): Promise<void> {
  const git = makeGitExec(root);
  const [listing, tip] = await Promise.all([
    git("git", ["ls-tree", "-z", "--format=%(objectmode)%x09%(objectname)%x09%(path)", ref]),
    git("git", ["rev-parse", ref]),
  ]);
  const entries = listing.stdout.split("\0").filter(Boolean).map((line): PlantTreeEntry => {
    const [mode, oid, file] = line.split("\t");
    if (!file || !oid || (mode !== "040000" && mode !== "100644")) throw new Error(`Unexpected seeded tree entry: ${line}`);
    return file === path ? { path, content } : { path: file, oid, mode };
  });
  if (!entries.some(entry => entry.path === path)) throw new Error(`Missing seeded file: ${path}`);
  await plantRef(root, ref, entries, { parents: [tip.stdout.trim()] });
}

describe.skipIf(process.platform !== "linux").sequential("store CLI evidence", () => {
  let fixture: Awaited<ReturnType<typeof createSmallProjectionTimingTemplate>>;

  beforeAll(async () => {
    fixture = await createSmallProjectionTimingTemplate(projectionLatencyCounts);
  }, TEMPLATE_TIMEOUT_MS);
  afterAll(async () => { await fixture?.cleanup(); });

  async function withCopy(run: (root: string, cwd: string) => Promise<void>, longIdle = false): Promise<void> {
    const root = await copyProjectionTimingRepository(fixture.baseline, { longIdle });
    try {
      await run(root, join(root, ".arc-fixture", "worktrees", CURRENT_UNIT));
    } finally {
      await removeGitBackedDir(root);
    }
  }

  it("rejects a skipped projection start", async () => {
    await withCopy(async (_root, cwd) => {
      const location = await locateProjection(cwd, createProjectionEnginePorts(cwd));
      const locked = await withProjectionLock(location, () => measureStoreCli(STATUS, {
        cwd, channels: ["projection-start"], timeout: COMMAND_TIMEOUT_MS, warmUp: false,
      }));
      if (locked.status !== "done") throw new Error(`Could not hold the fixture projection lock: ${locked.status}`);
      const run = locked.value;
      expect(run.events).toContainEqual(expect.objectContaining({ channel: "projection-start",
        payload: expect.objectContaining({ outcome: expect.objectContaining({ kind: "skipped" }) }) }));
      expect(() => requireProjectionStart(run)).toThrow(/projection start.*skipped/u);
    });
  }, EVIDENCE_TEST_TIMEOUT_MS);

  it("rejects a caught-up checkout rebuilt after warm-up", async () => {
    await withCopy(async (_root, cwd) => {
      const options = { cwd, channels: ["projection-start"] as const, timeout: COMMAND_TIMEOUT_MS, warmUp: false };
      await measureStoreCli(STATUS, options);
      const location = await locateProjection(cwd, createProjectionEnginePorts(cwd));
      await writeFile(join(location.stateDir, PROJECTION_INDEX_FILE), "unusable index");
      const run = await measureStoreCli(STATUS, options);
      expect(run.events).toContainEqual(expect.objectContaining({ channel: "projection-start",
        payload: expect.objectContaining({ outcome: expect.objectContaining({ kind: "ready" }), applied: "rebuilt" }) }));
      expect(() => requireProjectionStart(run)).toThrow(/projection start.*rebuilt/u);
    });
  }, EVIDENCE_TEST_TIMEOUT_MS);

  it("rejects a rebuild when the long-idle window is unavailable", async () => {
    await withCopy(async (_root, cwd) => {
      const location = await locateProjection(cwd, createProjectionEnginePorts(cwd));
      const path = join(location.stateDir, PROJECTION_INDEX_FILE);
      const header = JSON.parse(await readFile(path, "utf8")) as Record<string, unknown>;
      await writeFile(path, JSON.stringify({ ...header, state: "f".repeat(40) }));
      const run = await measureStoreCli(STATUS, {
        cwd, channels: ["projection-start"], timeout: COMMAND_TIMEOUT_MS, warmUp: false,
      });
      expect(run.events).toContainEqual(expect.objectContaining({ channel: "projection-start",
        payload: expect.objectContaining({ outcome: expect.objectContaining({ kind: "ready" }), applied: "rebuilt" }) }));
      expect(() => requireProjectionStart(run, true)).toThrow(/projection start.*rebuilt/u);
    }, true);
  }, EVIDENCE_TEST_TIMEOUT_MS);

  it("rejects plain status with a refused view inventory", async () => {
    await withCopy(async (root, cwd) => {
      const sibling = fixture.owners.find(owner => owner.role === "active" && owner.reference.owner.name !== CURRENT_UNIT);
      if (!sibling) throw new Error("Missing sibling fixture unit");
      const { ref, metadataPath } = expandStoredPath(sibling.reference);
      await replaceSeededFile(root, ref, metadataPath, "broken metadata");
      const run = await measureStoreCli(STATUS, { cwd, channels: [], timeout: COMMAND_TIMEOUT_MS, warmUp: false });
      const result = measuredJson<StatusResult>(run, "status");
      expect(result.active.ok).toBe(true);
      expect(result.projection).toMatchObject({ ok: true, value: { kind: "ready", view: { diagnostics: expect.arrayContaining([
        expect.objectContaining({ reason: expect.stringMatching(/metadata|namespace/iu) }),
      ]) } } });
      expect(() => requireCurrentUnit(run, CURRENT_UNIT)).toThrow(/status.*projection view/u);
    });
  }, EVIDENCE_TEST_TIMEOUT_MS);

  it("rejects session start with state pull disabled", async () => {
    await withCopy(async (root, cwd) => {
      const refs = await publishedTimingRefs(root);
      await writeFile(join(cwd, ".arc", "system", "arc-config.yml"), "session.remote_sync: disabled\n");
      const run = await measureStoreCli(SESSION_INIT, { cwd, channels: ["pull"], timeout: COMMAND_TIMEOUT_MS });
      expect(run.events).toEqual([]);
      expect(() => requireStatePull(run, refs)).toThrow(/state pull.*no event/u);
    });
  }, EVIDENCE_TEST_TIMEOUT_MS);

  it("rejects a pull missing a published state ref", async () => {
    await withCopy(async (root, cwd) => {
      const refs = await publishedTimingRefs(root);
      const omitted = refs.find(ref => ref.endsWith("/personal"));
      if (!omitted) throw new Error("The fixture has no published personal ref");
      await makeGitExec(root)("git", [`--git-dir=${join(root, PREPARED_REMOTE_PATH)}`, "update-ref", "-d", omitted]);
      const run = await measureStoreCli(SESSION_INIT, { cwd, channels: ["pull"], timeout: COMMAND_TIMEOUT_MS });
      expect(run.events).toHaveLength(1);
      const pull = run.events[0];
      if (pull?.channel !== "pull") throw new Error("Expected the state pull event");
      expect(pull.payload.notices).toEqual([]);
      expect(pull.payload.incomingRefs.filter(ref => !ref.startsWith("refs/arc/history/")).sort())
        .toEqual(refs.filter(ref => ref !== omitted).sort());
      expect(() => requireStatePull(run, refs)).toThrow(/state pull.*missing.*\/personal/u);
    });
  }, EVIDENCE_TEST_TIMEOUT_MS);

  it("rejects a pull with a lifecycle-held incoming ref", async () => {
    await withCopy(async (root, cwd) => {
      const unit = fixture.owners.find(owner => owner.reference.owner.name === CURRENT_UNIT);
      if (!unit) throw new Error("Missing fixture current unit");
      const home = expandStoredPath(unit.reference);
      const metadata = await makeGitExec(root)("git", ["show", `${home.ref}:${home.metadataPath}`]);
      const archive = "refs/arc/archive/2026-q4";
      // an archive folder with active placement cannot establish the live ref's lifecycle
      await plantRef(root, archive, [{ path: `1_${CURRENT_UNIT}/${home.metadataPath}`, content: metadata.stdout }],
        { gitDir: join(root, PREPARED_REMOTE_PATH) });
      const refs = await publishedTimingRefs(root);
      const run = await measureStoreCli(SESSION_INIT, { cwd, channels: ["pull"], timeout: COMMAND_TIMEOUT_MS });
      const pull = run.events.find(event => event.channel === "pull");
      expect(pull?.payload.incomingRefs.filter(ref => !ref.startsWith("refs/arc/history/")).sort()).toEqual([...refs].sort());
      expect(pull?.payload.notices).toContainEqual(expect.objectContaining({ kind: "namespace-corrupt",
        ref: home.ref, condition: expect.stringContaining("remains held until incoming") }));
      expect(() => requireStatePull(run, refs)).toThrow(/state pull.*notice.*namespace-corrupt/u);
    });
  }, EVIDENCE_TEST_TIMEOUT_MS);

  it.each(["status", "agenda"] as const)("rejects %s session start with an incomplete state pull", async command => {
    await withCopy(async (root, cwd) => {
      const invocation = invocations.find(item => item.sessionStart && item.args[0] === command);
      if (!invocation) throw new Error(`Missing session start invocation for ${command}`);
      const git = makeGitExec(root);
      const remotePath = join(root, "missing-read-remote.git");
      await git("git", ["remote", "add", "unavailable", remotePath]);
      await git("git", ["config", "remote.unavailable.arc-state", "read"]);
      const run = await measureStoreCli(invocation.args, { cwd, channels: ["pull"], timeout: COMMAND_TIMEOUT_MS });
      requireStatePull(run, await publishedTimingRefs(root));
      if (command === "status") {
        const result = measuredJson<SessionInitProbeResult>(run, "session init");
        expect(result.user).toMatchObject({ ok: true, value: { status: "incomplete",
          condition: expect.stringContaining(remotePath) } });
      } else {
        const agenda = measuredJson<SessionInitAgenda>(run, "agenda");
        expect(agenda.steps).toContainEqual(expect.objectContaining({ type: "note", surface: "store-sync",
          text: expect.stringContaining(remotePath) }));
      }
      expect(() => invocation.requireOutput(run, fixture, root)).toThrow(command === "status"
        ? /state pull.*incomplete/u : /branch comparison.*store-sync/u);
    });
  }, EVIDENCE_TEST_TIMEOUT_MS);

  async function expectBranchFailures(cwd: string): Promise<void> {
    for (const { command, args } of BRANCH_COMMANDS) {
      const run = await measureStoreCli(args, { cwd, channels: [], timeout: COMMAND_TIMEOUT_MS });
      expect.soft(() => requireBranchEvidence(run, command), args.join(" ")).toThrow(/branch comparison/u);
    }
  }

  it("rejects all branch comparisons without origin", async () => {
    await withCopy(async (_root, cwd) => {
      await makeGitExec(cwd)("git", ["remote", "remove", "origin"]);
      await expectBranchFailures(cwd);
    });
  }, EVIDENCE_TEST_TIMEOUT_MS);

  it("rejects all branch comparisons when the unit checkout is detached", async () => {
    await withCopy(async (_root, cwd) => {
      await makeGitExec(cwd)("git", ["switch", "--detach"]);
      await expectBranchFailures(cwd);
    });
  }, EVIDENCE_TEST_TIMEOUT_MS);

  it("rejects agenda branch comparison when origin's unit tip is absent locally", async () => {
    await withCopy(async (root, cwd) => {
      const gitDir = join(root, PREPARED_REMOTE_PATH);
      const branch = `refs/heads/feat/${CURRENT_UNIT}`;
      const { stdout: parent } = await makeGitExec(root)("git", [`--git-dir=${gitDir}`, "rev-parse", branch]);
      await plantRef(root, branch, [], { parents: [parent.trim()], gitDir });
      const run = await measureStoreCli(AGENDA, { cwd, channels: [], timeout: COMMAND_TIMEOUT_MS });
      const agenda = measuredJson<SessionInitAgenda>(run, "agenda");
      expect(agenda.steps).toContainEqual(expect.objectContaining({ type: "render", surface: "worktree-remote-unavailable",
        text: expect.stringContaining("origin advanced to a commit not yet present locally") }));
      expect(() => requireBranchEvidence(run, "agenda")).toThrow(/branch comparison.*worktree-remote-unavailable/u);
    });
  }, EVIDENCE_TEST_TIMEOUT_MS);

  it("rejects project status with a dangling dependency", async () => {
    await withCopy(async (root, cwd) => {
      const edge = timingDependencyEdges(fixture.owners)[0];
      if (!edge) throw new Error("Expected a seeded dependency edge");
      const name = "timing-missing-prerequisite";
      await alterSeededMeta(root, edge.target, { "Depends On": `\`${edge.retired}\`, \`${name}\`` });
      const run = await measureStoreCli(["status", "--project", "--json"], { cwd, channels: [], timeout: COMMAND_TIMEOUT_MS });
      const view = measuredJson<ProjectReadinessViewResult>(run, "project status");
      expect(view.warnings).toContainEqual(expect.objectContaining({ code: "dangling-dependency",
        workUnit: edge.target.reference.owner.name, dependency: name }));
      expect(() => requireProjectStatus(run, fixture.owners)).toThrow(/project status.*dangling-dependency/u);
    });
  }, EVIDENCE_TEST_TIMEOUT_MS);

  it("rejects an agenda whose freshness note reports itself unavailable", async () => {
    await withCopy(async (root, cwd) => {
      const unit = fixture.owners.find(owner => owner.reference.owner.name === CURRENT_UNIT);
      if (!unit) throw new Error("Missing fixture current unit");
      // keep the actual manifest tree intact so the current unit still resolves in locus
      await alterSeededMeta(root, unit, { "State at Handoff": `\`${"f".repeat(40)}\`` });
      const run = await measureStoreCli(AGENDA, { cwd, channels: [], timeout: COMMAND_TIMEOUT_MS });
      const agenda = measuredJson<SessionInitAgenda>(run, "agenda");
      expect(agenda.steps).toContainEqual(expect.objectContaining({ type: "note", surface: "freshness-gap",
        text: expect.stringContaining("Freshness cannot be compared") }));
      expect(() => requireAgendaResume(run, CURRENT_UNIT, fixture.owners)).toThrow(/agenda freshness note.*unavailable/u);
    });
  }, EVIDENCE_TEST_TIMEOUT_MS);

  it("rejects an agenda whose current work-unit reconcile is unavailable", async () => {
    await withCopy(async (root, cwd) => {
      const uid = timingId("owner", "unreadable-cohort");
      const ref = `refs/arc/cohort/${uid}`;
      // an unreadable cohort leaves artifact slug lookups inconclusive without hiding the current unit's cohort
      await plantRef(root, ref, [
        { path: `metadata-${uid}.json`, content: "broken metadata" },
        { path: "cohort-unreadable.md", content: "# Unreadable cohort\n" },
      ]);
      const run = await measureStoreCli(AGENDA, { cwd, channels: [], timeout: COMMAND_TIMEOUT_MS });
      const agenda = measuredJson<SessionInitAgenda>(run, "agenda");
      expect(agenda.steps).toContainEqual(expect.objectContaining({ type: "render", surface: "current-wu-reconcile",
        text: expect.stringContaining(ref) }));
      expect(agenda.steps).toContainEqual(expect.objectContaining({ type: "note", surface: "freshness-gap",
        text: expect.stringMatching(/^State changes since handoff /u) }));
      expect(() => requireAgendaResume(run, CURRENT_UNIT, fixture.owners)).toThrow(/agenda.*reconcile.*pending tracked/u);
    });
  }, EVIDENCE_TEST_TIMEOUT_MS);

  it("rejects an inbox list that was never saved", async () => {
    await withCopy(async (root, cwd) => {
      const entry = timingInboxSeeds(CURRENT_UNIT, timingId).find(seed => seed.list === "project");
      const ref = (await publishedTimingRefs(root)).find(name => name === "refs/arc/project/inbox");
      if (!entry || !ref) throw new Error("Missing seeded project inbox");
      const git = makeGitExec(root);
      await git("git", ["update-ref", "-d", ref]);
      await git("git", [`--git-dir=${join(root, PREPARED_REMOTE_PATH)}`, "update-ref", "-d", ref]);
      const run = await measureStoreCli(["inbox", entry.list], { cwd, channels: [], timeout: COMMAND_TIMEOUT_MS });
      expect(run.stdout.trim()).toBe("No inbox entries.");
      expect(() => requireInboxEntries(run, entry)).toThrow(/inbox project.*seeded entries/u);
    });
  }, EVIDENCE_TEST_TIMEOUT_MS);

  it("rejects a locus roster missing a registered checkout", async () => {
    await withCopy(async (root, cwd) => {
      const units = timingLinkedUnits(fixture.owners, fixture.counts.linkedCheckouts ?? 0);
      const omitted = units.at(-1);
      if (!omitted || omitted.reference.owner.name === CURRENT_UNIT) throw new Error("Expected a sibling checkout");
      const path = timingUnitCheckout(root, omitted.reference.owner.name);
      await makeGitExec(root)("git", ["worktree", "remove", "--force", path]);
      const run = await measureStoreCli(["locus"], { cwd, channels: [], timeout: COMMAND_TIMEOUT_MS });
      expect(run.stdout).toContain(`Checkout: ${cwd}\nRole: work-unit`);
      expect(run.stdout).not.toContain(`Checkout: ${path}\n`);
      expect(() => requireLocusRoster(run, root, units)).toThrow(/locus roster.*checkout/u);
    });
  }, EVIDENCE_TEST_TIMEOUT_MS);
});
