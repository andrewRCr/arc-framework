import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SessionInitAgenda } from "../../src/commands/agenda/schema.js";
import { setMetaBulletFields } from "../../src/lib/active/meta-reader.js";
import type { ProjectReadinessViewResult } from "../../src/lib/status/project-view.js";
import { expandStoredPath } from "../../src/lib/store/stored-path.js";
import { createProjectionEnginePorts } from "../../src/lib/store/projection/engine-ports.js";
import { PROJECTION_INDEX_FILE } from "../../src/lib/store/projection/index-file.js";
import { locateProjection } from "../../src/lib/store/projection/location.js";
import { withProjectionLock } from "../../src/lib/store/projection/lock.js";
import { makeGitExec } from "../helpers/integration.js";
import { PREPARED_REMOTE_PATH } from "../helpers/prepared-repository.js";
import { measuredJson, requireAgendaResume, requireInboxEntries, requireLocusRoster, requireProjectStatus } from "../helpers/store/cli-output-evidence.js";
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

const TEMPLATE_TIMEOUT_MS = 360_000;
const COMMAND_TIMEOUT_MS = 120_000;
const EVIDENCE_TEST_TIMEOUT_MS = 300_000;
const STATUS = ["status", "--json"];
const SESSION_INIT = ["status", "--session-init", "--json"];
const AGENDA = ["agenda", "session-init", "--json"];
const BRANCH_COMMANDS: ReadonlyArray<{ command: BranchEvidenceCommand; args: readonly string[] }> = [
  { command: "session-init", args: SESSION_INIT },
  { command: "agenda", args: AGENDA },
  { command: "session-handoff", args: ["status", "--session-handoff", "--json"] },
];

async function alterSeededMeta(root: string, unit: ProjectionTimingOwner, fields: Parameters<typeof setMetaBulletFields>[1]): Promise<void> {
  const git = makeGitExec(root);
  const { ref, path } = expandStoredPath(unit.reference);
  const [listing, oldMeta, tip] = await Promise.all([
    git("git", ["ls-tree", "-z", "--format=%(objectmode)%x09%(objectname)%x09%(path)", ref]),
    git("git", ["show", `${ref}:${path}`]),
    git("git", ["rev-parse", ref]),
  ]);
  const entries = listing.stdout.split("\0").filter(Boolean).map((line): PlantTreeEntry => {
    const [mode, oid, file] = line.split("\t");
    if (!file || !oid || (mode !== "040000" && mode !== "100644")) throw new Error(`Unexpected seeded tree entry: ${line}`);
    return file === path ? { path, content: setMetaBulletFields(oldMeta.stdout, fields) } : { path: file, oid, mode };
  });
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
      // An archive folder with active placement cannot establish the live ref's lifecycle.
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
      // Keep the actual manifest tree intact so the current unit still resolves in locus.
      await alterSeededMeta(root, unit, { "State at Handoff": `\`${"f".repeat(40)}\`` });
      const run = await measureStoreCli(AGENDA, { cwd, channels: [], timeout: COMMAND_TIMEOUT_MS });
      const agenda = measuredJson<SessionInitAgenda>(run, "agenda");
      expect(agenda.steps).toContainEqual(expect.objectContaining({ type: "note", surface: "freshness-gap",
        text: expect.stringContaining("Freshness cannot be compared") }));
      expect(() => requireAgendaResume(run, CURRENT_UNIT, fixture.owners)).toThrow(/agenda freshness note.*unavailable/u);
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
