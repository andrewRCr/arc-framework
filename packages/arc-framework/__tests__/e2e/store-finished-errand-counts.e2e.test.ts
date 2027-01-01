/** what the autonomy logs of finished Errands add to the commands whose cost must not grow with finished work */
import { appendFile, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setMetaBulletFields } from "../../src/lib/active/meta-reader.js";
import { ParsedMetaRecordSchema } from "../../src/lib/active/meta-schema.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { readErrandLog } from "../../src/lib/merge-word/errand-log-read.js";
import type { MergeWordGiveInput } from "../../src/lib/merge-word/give-step.js";
import { OwnerIdentitySchema, recordReferences, type RecordReference, type Store, type WritePlacement } from "../../src/lib/store/index.js";
import { createProjectionEnginePorts } from "../../src/lib/store/projection/engine-ports.js";
import type { ProjectionStartApplied } from "../../src/lib/store/projection/engine.js";
import { readProjectionIndex } from "../../src/lib/store/projection/index-file.js";
import { locateProjection } from "../../src/lib/store/projection/location.js";
import { MERGE_ENTRIES } from "../fixtures/merge-word-log.js";
import { makeGitExec } from "../helpers/integration.js";
import { CONFIG, ON } from "../helpers/merge-word-checkout.js";
import { invocations } from "../helpers/store/cli-invocations.js";
import {
  claimId, closeErrands, createFinishedErrandTemplates, errandStore, finishedQuarterRef, openErrands, otherClone, type ErrandOwner, type FinishedErrandFixture,
  type FinishedErrandSet,
} from "../helpers/store/finished-errand-fixture.js";
import {
  expectNamesAlone, finishedSets, measureFinishedSets, stateReads, type ExpectedReads, type GrowingRead, type StateReads,
} from "../helpers/store/finished-errand-reads.js";
import { atHost, holdErrandToLand, holdLandedErrand, landedLog, landing, mergeRequest } from "../helpers/store/landing-errand-fixture.js";
import { measureStoreCli, type MeasuredStoreCli } from "../helpers/store/measure-cli.js";
import { copyProjectionTimingRepository } from "../helpers/store/ref-projection-timing.js";
import { TIMING_CURRENT_UNIT, timingLinkedUnits } from "../helpers/store/ref-projection-timing-checkouts.js";
import { success } from "../helpers/store/suite-tools.js";
import { projectionIndexVersion, timingUnitCheckout } from "../helpers/store/timing-evidence-fixture.js";
import { removeGitBackedDir } from "../helpers/temp-repo.js";

const CLI_RUN_TIMEOUT_MS = 120_000;
const TEMPLATE_BUILD_TIMEOUT_MS = 180_000;
const CASE_TIMEOUT_MS = 300_000;
const channels = ["object-read", "projection-start", "pull", "content-parse"] as const;
const dependency = "timing-backlog-0003";

/**
 * a growing read, which every case that shows it names. a check before a write also looks up the claim that lets a
 * checkout edit its unit's metadata and task list, so a command that finds either one edited makes this read, whatever
 * the edit says.
 */
const wholeArchivesInWriteCheck: GrowingRead = {
  source: "createRefWriteViews",
  loads: "every record of every finished item, for a check before a write that looks a work item up by its name or claim",
  repair: "load only the folder metadata of finished items there, and a record once a lookup or a read takes it",
};

/** one copy of a template, as its current unit's checkout and as the other clone of its remote see it */
interface Copy {
  root: string;
  cwd: string;
  own: Store;
  other: Store;
  unit: RecordReference;
  set: FinishedErrandSet;
}

/** one command on a fresh copy of each archive, since it changes what it reads. a command that writes a log is one more of these. */
interface CountCase {
  label: string;
  args: readonly string[];
  expected?: ExpectedReads;
  prepare?: (copy: Copy) => Promise<void>;
  /** what the command finds in its environment, such as a stand-in for the host */
  env?: (root: string) => NodeJS.ProcessEnv;
  /** run it in the primary checkout, where the current unit's is the usual one */
  inPrimary?: true;
  applied?: ProjectionStartApplied;
  /** show that the command took the path the case is about, and that its write and the refresh after it happened */
  check: (copy: Copy, run: MeasuredStoreCli) => Promise<void>;
}

function errandNames(name: string, count: number): string[] {
  return Array.from({ length: count }, (_, at) => `${name}-${String(at)}`);
}

async function put(store: Store, reference: RecordReference, edit: (content: string) => string, verb = "save"): Promise<void> {
  const record = success(await store.read({ reference }));
  const placement = reference.kind === "work-item/meta" ? { placement: record.placement as WritePlacement } : {};
  success(await store.write({ action: "put", reference: record.reference, expected: record.version, content: edit(record.content), ...placement,
    provenance: { verb, lifecycleAction: verb } }));
}

async function editFile(path: string, edit: (content: string) => string): Promise<void> {
  await writeFile(path, edit(await readFile(path, "utf8")));
}

function unitFile(copy: Copy, kind: "meta" | "notes" | "tasks"): string {
  return join(copy.cwd, ".arc", "active", "current", `${kind}-${TIMING_CURRENT_UNIT}.md`);
}

/** let the checkout take in state written beside it, so that the measured command starts from a settled projection */
async function settle({ cwd }: Copy): Promise<void> {
  await measureStoreCli(["status", "--json"], { cwd, channels: [], timeout: CLI_RUN_TIMEOUT_MS, warmUp: false, traceGit: false });
}

async function finishedErrand(store: Store): Promise<ErrandOwner> {
  const listing = success(await store.list({ family: "work-item", kind: "work-item/record", filter: { locations: ["completed"] } }));
  const owner = listing.status === "complete" ? listing.records.find(({ reference }) => reference.owner.name === "finished-0000")?.reference.owner : undefined;
  if (owner?.type !== "work-item" || owner.uid === undefined) throw new Error("The finished Errand was not listed");
  return owner as ErrandOwner;
}

/** every checkout shows the state the command left */
async function requireRefreshed({ root, own }: Copy, linked: readonly string[]): Promise<void> {
  const version = success(await own.version());
  for (const checkout of [root, ...linked.map(name => timingUnitCheckout(root, name))]) expect(await projectionIndexVersion(checkout), checkout).toBe(version);
}

async function unitFields({ own, unit }: Copy) {
  return ParsedMetaRecordSchema.parse(success(await own.read({ reference: unit })).fields);
}

async function requireMerge({ root }: Copy, ref: string): Promise<void> {
  const { stdout } = await makeGitExec(root)("git", ["rev-list", "--parents", "-n", "1", ref]);
  expect(stdout.trim().split(" "), `${ref} must end in a merge`).toHaveLength(3);
  const remote = await makeGitExec(otherClone(root))("git", ["ls-remote", "origin", ref]);
  expect(remote.stdout.split("\t")[0], `${ref} must be published`).toBe(stdout.split(" ")[0]);
}

async function archivedNames({ root }: Copy): Promise<string[]> {
  const { stdout } = await makeGitExec(root)("git", ["ls-tree", "--name-only", finishedQuarterRef]);
  return stdout.trim().split("\n").map(name => name.replace(/-[0-9a-f]{8}$/u, ""));
}

/** the merge of a unit both clones changed ran the rules over its metadata, which look another work item up by name */
async function requireMergedUnit(copy: Copy, run: MeasuredStoreCli): Promise<void> {
  await requireMerge(copy, `refs/arc/work/${(copy.unit.owner as ErrandOwner).uid}`);
  expect(run.events.filter(event => event.channel === "content-parse" && "check" in event.payload
    && event.payload.check === "sync-record:work-item/meta").length).toBeGreaterThan(0);
  expect(success(await copy.own.read({ reference: recordReferences["work-item/notes"](copy.unit.owner) })).content).toContain("Edited here.");
}

const editHere = (copy: Copy) => put(copy.own, recordReferences["work-item/notes"](copy.unit.owner), content => `${content}\nEdited here.\n`);
const pauseSection = `\n\n## Pause\n\n- **Paused By:** \`andrew\`\n- **Since:** \`2026-12-23T00:00:00.000Z\`\n- **Reason:** Wait for it.\n- **Waits On:** \`${dependency}\`\n`;

function closedElsewhere(count: number): CountCase {
  const names = errandNames("elsewhere", count);
  return { label: `arc sync after ${String(count)} closed in the other clone`, args: ["sync", "--json"], expected: { subjects: names },
    prepare: async copy => {
      const owners = await openErrands(copy.own, names, copy.set.withRecords);
      success(await copy.own.push());
      success(await copy.other.pull());
      await settle(copy);
      await closeErrands(copy.other, owners);
      success(await copy.other.push());
      expect(await archivedNames(copy)).not.toContain(names[0]);
    },
    check: async copy => { expect(await archivedNames(copy)).toEqual(expect.arrayContaining(names)); } };
}

function refreshAfterClose(view: "default" | "cohort"): CountCase {
  const names = errandNames("late", 1);
  return { label: `arc status after one more close, in the ${view} view`, args: ["status", "--json"], applied: "replayed", expected: { subjects: names },
    prepare: async copy => {
      if (view === "cohort") {
        await makeGitExec(copy.root)("git", ["config", "arc.inflightView", "cohort"]);
        await settle(copy);
      }
      await closeErrands(copy.own, await openErrands(copy.own, names, copy.set.withRecords));
    },
    check: async ({ cwd, own }) => {
      const read = await readProjectionIndex(await locateProjection(cwd, createProjectionEnginePorts(cwd)), true, { groups: [] });
      if (read.kind !== "index") throw new Error("The refreshed checkout has no projection index");
      expect(read.index.state).toBe(success(await own.version()));
      expect(read.index.projectedUnder.view.mode).toBe(view === "cohort" ? "cohort" : "mine");
    } };
}

const givenAhead = "given-ahead", givenInput = "give.json";
/** let the current unit's checkout hold an open Errand in its place, in a project with the step on, whose log lists one ending */
async function holdErrandToGive({ root, cwd, own }: Copy): Promise<void> {
  const git = makeGitExec(root), branch = `chore/${givenAhead}`;
  await openErrands(own, [givenAhead], false);
  await writeFile(join(root, CONFIG), ON);
  await git("git", ["add", CONFIG]);
  await git("git", ["commit", "-m", "Let a merge be approved ahead"]);
  await git("git", ["push", "--quiet", "origin", "main"]);
  await git("git", ["switch", "--quiet", "-c", branch, "main"], { cwd });
  await writeWorktreeMarker(cwd, { spawnedByArc: false, spawningIdentity: "andrew", createdAt: "2026-12-23T00:00:00.000Z",
    createdFor: { kind: "errand", slug: givenAhead, claimId: claimId(givenAhead) }, provisioning: "ready" });
  // a withdrawal writes the first ending without a host, and as an ask would, under this clone's own ID
  const { stdout } = await measureStoreCli(["errand", "merge-word", "withdraw", givenAhead, "--json"],
    { cwd, channels: [], timeout: CLI_RUN_TIMEOUT_MS, warmUp: false, traceGit: false });
  const { ending } = JSON.parse(stdout) as { readonly ending: string }, { base, method, policy, terms } = MERGE_ENTRIES.word;
  await writeFile(join(cwd, givenInput), JSON.stringify({ schemaVersion: 1, ask: "change-gate", claim: { slug: givenAhead, claimId: claimId(givenAhead), branch },
    base, method, policy, terms, endings: [ending] } satisfies MergeWordGiveInput));
}

/** the entries of the open Errand's log, or a failure where it holds none */
async function givenLog({ own }: Copy) {
  const { reference: { owner } } = success(await own.lookup({ kind: "slug", slug: SlugSchema.parse(givenAhead) }));
  const log = readErrandLog(success(await own.read({ reference: recordReferences["work-item/autonomy-log"](owner) })).content);
  if (log.status !== "read") throw new Error(log.reason);
  return log.entries;
}

/** a push that sends an open unit reads the history of each finished item in a process of its own, twice over */
const mergesOpenUnit: ExpectedReads = { gitStartsEach: 2, growing: [wholeArchivesInWriteCheck] };
const closedInBoth = errandNames("closed", 6);

const changeCases: readonly CountCase[] = [
  refreshAfterClose("default"), refreshAfterClose("cohort"),
  { label: "a full rebuild", args: ["--rebuild-projection", "status", "--json"], applied: "rebuilt", check: async () => {} },
  { label: "arc save with an edit to the notes", args: ["save", "--json"],
    prepare: copy => appendFile(unitFile(copy, "notes"), "\nOne more line.\n"),
    check: async copy => {
      expect(success(await copy.own.read({ reference: recordReferences["work-item/notes"](copy.unit.owner) })).content).toContain("One more line.");
    } },
  // every command first stores what was edited, so session start makes a save's reads where an edit is still unsent
  ...([["arc save with an edit to the task list", ["save", "--json"]],
    ["arc status --session-init with an edit to the task list unsent", ["status", "--session-init", "--json"]]] as const).map(([label, args]): CountCase => ({
    label, args, expected: { growing: [wholeArchivesInWriteCheck] },
    prepare: copy => appendFile(unitFile(copy, "tasks"), "\nOne more line.\n"),
    check: async copy => {
      expect(success(await copy.own.read({ reference: recordReferences["work-item/task-list"](copy.unit.owner) })).content).toContain("One more line.");
    } })),
  { label: "arc save with a new dependency", args: ["save", "--json"], expected: { growing: [wholeArchivesInWriteCheck] },
    prepare: copy => editFile(unitFile(copy, "meta"), content => setMetaBulletFields(content, { "Depends On": `\`${dependency}\`` })),
    check: async copy => { expect((await unitFields(copy)).dependsOn).toEqual([dependency]); } },
  { label: "arc save with another cohort", args: ["save", "--json"], expected: { growing: [wholeArchivesInWriteCheck] },
    prepare: async copy => {
      const reference = recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name: "other-cohort" }));
      success(await copy.own.write({ action: "put", expected: null, reference, content: "# Cohort: `other-cohort`\n\n**Purpose:** Hold one more unit.\n",
        provenance: { verb: "fixture", lifecycleAction: "seed" } }));
      await settle(copy);
      await editFile(unitFile(copy, "meta"), content => setMetaBulletFields(content, { Cohort: "`other-cohort`" }));
    },
    check: async copy => { expect((await unitFields(copy)).cohort).toBe("other-cohort"); } },
  // a save refuses a pause written by hand, so the command that owns the section writes it
  { label: "arc pause until another unit ends", args: ["pause", TIMING_CURRENT_UNIT, "--reason", "Wait for it.", "--waits-on", dependency],
    expected: { growing: [wholeArchivesInWriteCheck] },
    check: async copy => { expect((await unitFields(copy)).pause?.waitsOn).toEqual({ kind: "work-unit", slug: dependency }); } },
  { label: "arc sync of a finished Errand both clones edited", args: ["sync", "--json"], expected: { subjects: ["finished-0000"] },
    prepare: async copy => {
      const reference = recordReferences["work-item/description"](await finishedErrand(copy.own));
      await put(copy.own, reference, content => content.replace("## Description\n", "## Description\n\nEdited here.\n"));
      await put(copy.other, reference, content => `${content}\nEdited there.\n`);
      success(await copy.other.push());
      await settle(copy);
    },
    check: async copy => {
      const owner = await finishedErrand(copy.own);
      await requireMerge(copy, `refs/arc/history/work/${owner.uid}`);
      const { content } = success(await copy.own.read({ reference: recordReferences["work-item/description"](owner) }));
      expect(content).toContain("Edited here.");
      expect(content).toContain("Edited there.");
    } },
  { label: "arc sync of a quarter both clones closed several in", args: ["sync", "--json"], expected: { subjects: closedInBoth },
    prepare: async copy => {
      const owners = await openErrands(copy.own, closedInBoth, copy.set.withRecords), half = owners.length / 2;
      success(await copy.own.push());
      success(await copy.other.pull());
      await closeErrands(copy.own, owners.slice(0, half));
      await closeErrands(copy.other, owners.slice(half));
      success(await copy.other.push());
      await settle(copy);
    },
    check: async copy => {
      await requireMerge(copy, finishedQuarterRef);
      expect(await archivedNames(copy)).toEqual(expect.arrayContaining(closedInBoth));
    } },
  { label: "arc sync merging a new dependency", args: ["sync", "--json"], expected: mergesOpenUnit,
    prepare: async copy => {
      await put(copy.other, copy.unit, content => setMetaBulletFields(content, { "Depends On": `\`${dependency}\`` }));
      success(await copy.other.push());
      await editHere(copy);
      await settle(copy);
    },
    check: async (copy, run) => {
      await requireMergedUnit(copy, run);
      expect((await unitFields(copy)).dependsOn).toEqual([dependency]);
    } },
  { label: "arc sync merging a pause until another unit ends", args: ["sync", "--json"], expected: mergesOpenUnit,
    prepare: async copy => {
      await put(copy.other, copy.unit, content => content.trimEnd() + pauseSection, "pause");
      success(await copy.other.push());
      await editHere(copy);
      await settle(copy);
    },
    check: async (copy, run) => {
      await requireMergedUnit(copy, run);
      expect((await unitFields(copy)).pause?.waitsOn).toEqual({ kind: "work-unit", slug: dependency });
    } },
  closedElsewhere(1), closedElsewhere(10),
  { label: "arc errand merge-word give", args: ["errand", "merge-word", "give", givenAhead, givenInput, "--json"], prepare: holdErrandToGive,
    check: async (copy, run) => {
      const { word } = JSON.parse(run.stdout) as { readonly word?: string };
      expect(await givenLog(copy)).toMatchObject([{ entry: "ending" }, { entry: "word", id: word, branch: `chore/${givenAhead}` }]);
    } },
  // the log the merge stands on is the landing Errand's own, and its archived copy is none of the finished ones these count
  { label: "arc errand merge on an approval given ahead, with its entries", args: ["errand", "merge", landing, mergeRequest, "--json"], env: atHost, inPrimary: true,
    prepare: async copy => { await holdErrandToLand(copy); await settle(copy); },
    check: async (copy, run) => {
      expect(JSON.parse(run.stdout), run.stdout).toMatchObject({ state: "merged", close: { state: "closed", outcome: "applied" } });
      expect(await landedLog(copy.own)).toEqual(["ending", "word", "act", "close"]);
    } },
  { label: "arc errand close of a landed Errand that holds a log", args: ["errand", "close", landing, "--json"], env: atHost, inPrimary: true,
    prepare: async copy => { await holdLandedErrand(copy); await settle(copy); },
    check: async copy => { expect(await landedLog(copy.own)).toEqual(["ending", "word", "close"]); } },
];

function requireStart(run: MeasuredStoreCli, applied: ProjectionStartApplied): void {
  expect(run.events.flatMap(event => event.channel === "projection-start" ? [event.payload] : []))
    .toMatchObject([{ outcome: { kind: "ready" }, applied, diagnostics: [] }]);
}

function readsOf(root: string, run: MeasuredStoreCli): Promise<StateReads> {
  return stateReads(root, { gitStarts: run.gitStarts.length,
    reads: run.events.flatMap(event => event.channel === "object-read" ? [event.payload] : []) });
}

describe.skipIf(process.platform !== "linux").sequential("finished Errands with their autonomy logs", () => {
  let fixture: FinishedErrandFixture | undefined;
  beforeAll(async () => { fixture = await createFinishedErrandTemplates(finishedSets); }, TEMPLATE_BUILD_TIMEOUT_MS);
  afterAll(async () => { await fixture?.cleanup(); });

  async function copyOf(set: FinishedErrandSet): Promise<Copy> {
    const built = fixture?.templates.find(each => each.set.count === set.count && each.set.withRecords === set.withRecords);
    const unit = fixture?.owners.find(owner => owner.reference.owner.name === TIMING_CURRENT_UNIT)?.reference;
    if (!built || !unit) throw new Error("The finished Errands did not build");
    const root = await copyProjectionTimingRepository(built.template);
    return { root, cwd: timingUnitCheckout(root, TIMING_CURRENT_UNIT), own: errandStore(root), other: errandStore(otherClone(root)), unit, set };
  }

  describe("read commands", () => {
    const copies = new Map<string, Copy>();
    const key = (set: FinishedErrandSet) => JSON.stringify(set);
    beforeAll(async () => { for (const set of finishedSets) copies.set(key(set), await copyOf(set)); }, TEMPLATE_BUILD_TIMEOUT_MS);
    afterAll(async () => { for (const { root } of copies.values()) await removeGitBackedDir(root); });

    it.each(invocations.filter(invocation => invocation.case === "caught-up").map(invocation => ({ command: `arc ${invocation.args.join(" ")}`, invocation })))(
      "$command", async ({ invocation }) => {
        expectNamesAlone(await measureFinishedSets(async set => {
          const copy = copies.get(key(set));
          if (!copy || !fixture) throw new Error("The settled copies did not build");
          const run = await measureStoreCli(invocation.args, { cwd: copy.cwd, channels, timeout: CLI_RUN_TIMEOUT_MS });
          requireStart(run, "none");
          invocation.requireOutput(run, fixture, copy.root);
          return readsOf(copy.root, run);
        }));
      }, CASE_TIMEOUT_MS);
  });

  // a label given as an object's member is cut off in the test's name
  it.each(changeCases.map(each => [each.label, each] as const))("%s", async (_, { args, expected, prepare, env, inPrimary, applied = "none", check }) => {
    const linked = timingLinkedUnits(fixture?.owners ?? [], fixture?.counts.linkedCheckouts ?? 0).map(({ reference }) => reference.owner.name);
    expectNamesAlone(await measureFinishedSets(async set => {
      const built = await copyOf(set), copy = inPrimary === true ? { ...built, cwd: built.root } : built;
      try {
        await prepare?.(copy);
        const run = await measureStoreCli(args, { cwd: copy.cwd, channels, timeout: CLI_RUN_TIMEOUT_MS, warmUp: false, env: env?.(copy.root) });
        requireStart(run, applied);
        await check(copy, run);
        // only a command that writes refreshes the other checkouts
        if (applied === "none") await requireRefreshed(copy, linked);
        return await readsOf(copy.root, run);
      } finally { await removeGitBackedDir(copy.root); }
    }), expected);
  }, CASE_TIMEOUT_MS);
});
