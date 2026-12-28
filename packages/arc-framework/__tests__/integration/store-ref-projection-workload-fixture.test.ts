import { expect, it } from "vitest";
import { timeStoreSetup } from "../helpers/store/profile-timing.js";
import { listInbox } from "../../src/lib/inbox/index.js";
import { projectUserReferenceSessionResult } from "../../src/lib/user-reference-reconcile.js";
import { createStoreUserReferencePrepareContext } from "../../src/lib/user-reference-reconcile-store.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { composeProjectReadinessViewResult } from "../../src/lib/status/project-view.js";
import { readStoreProjectViewInput } from "../../src/lib/status/store-project-input.js";
import { createDefaultRefStorePorts, createRefStore, sameOwner, type ListInput } from "../../src/lib/store/index.js";
import { ParsedMetaRecordSchema } from "../../src/lib/active/meta-schema.js";
import { createProjectionTimingTemplates, type ProjectionTimingCounts } from "../helpers/store/ref-projection-timing.js";
import { timingTerms } from "../helpers/store/ref-projection-timing-workload.js";
import { success } from "../helpers/store/suite-tools.js";
import { timeLimit } from "../helpers/time-limit.js";

// a hang guard only: these cases check what the fixture holds, not how fast it builds. Windows builds the templates
// several times slower, up to 59 s a case.
const FIXTURE_TIMEOUT_MS = process.platform === "win32" ? timeLimit("interim300s") : timeLimit("interim90s");
const reducedCounts = {
  backlog: 6, active: 1, archived: 2, quarters: 2, archiveExtra: 0,
  lifecycle: {
    renamedBacklog: 3,
    small: { abandoned: 1, decomposed: 1 },
    large: { abandoned: 2, decomposed: 2, renamedAbandoned: 1, renamedDecomposed: 1 },
  },
  workload: { slugWords: 32 },
} satisfies ProjectionTimingCounts;

type RefStore = ReturnType<typeof createRefStore>;

async function withStores<T>(check: (root: string, store: RefStore) => Promise<T>): Promise<[T, T]> {
  const fixture = await createProjectionTimingTemplates(reducedCounts);
  const read = ({ root }: typeof fixture.baseline) =>
    check(root, timeStoreSetup(() => createRefStore(createDefaultRefStorePorts({ checkoutRoot: root, backingRepository: async () => null }))));
  try {
    return [await read(fixture.baseline), await read(fixture.archive)];
  } finally {
    await fixture.cleanup();
  }
}

async function records(store: RefStore, input: ListInput) {
  const listed = success(await store.list(input));
  if (listed.status === "absent") return [];
  if (listed.status !== "complete") throw new Error(listed.condition);
  expect(listed).toMatchObject({ diagnostics: [], missed: false });
  return listed.records;
}

it("seeds the same volume of dependency names and current-unit words at both sizes", async () => {
  const [small, large] = await withStores(async (_root, store) => {
    const units = await records(store, { family: "work-item", kind: "work-item/meta" });
    const live = units.filter(unit => unit.placement?.kind !== "completed");
    const currentNames = new Set(live.map(unit => unit.reference.owner.name));
    const formerNames = new Set(live.flatMap(unit => unit.aliases ?? []));
    const ended = await records(store, { family: "lineage", kind: "lineage/transition" });
    const endedNames = new Set(ended.map(record => record.reference.owner.name));
    const dependencies = new Set(live.flatMap(unit => ParsedMetaRecordSchema.parse(unit.fields).dependsOn));
    expect.soft(dependencies.size).toBe(5);
    for (const name of dependencies) {
      expect(currentNames.has(SlugSchema.parse(name))).toBe(false);
      expect(formerNames.has(SlugSchema.parse(name)) || endedNames.has(SlugSchema.parse(name))).toBe(true);
    }

    const current = success(await store.lookup({ kind: "slug", slug: SlugSchema.parse("timing-active-0000") }));
    const currentRecords = (await records(store, { family: "work-item" }))
      .filter(record => sameOwner(record.reference.owner, current.reference.owner));
    const words = new Set(currentRecords.flatMap(record => record.content.match(/\b[a-z0-9]+(?:-[a-z0-9]+)+\b/gu) ?? []));
    // the generated terms alone carry the requested volume, so a repeated or truncated term list fails
    expect.soft(timingTerms(currentRecords).size).toBe(reducedCounts.workload.slugWords);
    expect.soft([...formerNames].filter(name => words.has(name)).length).toBeGreaterThanOrEqual(2);
    expect.soft([...endedNames].filter(name => words.has(name)).length).toBeGreaterThanOrEqual(2);
    expect(currentRecords.map(record => record.reference.kind)).toEqual(expect.arrayContaining(["work-item/task-list", "work-item/notes"]));
    const currentMeta = currentRecords.find(record => record.reference.kind === "work-item/meta");
    const cohortName = SlugSchema.parse(ParsedMetaRecordSchema.parse(currentMeta?.fields).cohort);
    const cohort = success(await store.lookup({ kind: "slug", slug: cohortName }));
    expect(cohort.reference.kind).toBe("cohort/document");
    return { live, currentRecords, cohort };
  });
  expect(small).toEqual(large);
}, FIXTURE_TIMEOUT_MS);

function depthByUnit(markdown: string): Map<string, number> {
  const depths = new Map<string, number>();
  for (const band of markdown.split(/^### Depth /mu).slice(1)) {
    const depth = Number(band.split("\n", 1)[0]);
    for (const match of band.matchAll(/^\|\s*`?(timing-[a-z0-9-]+)`?\s*\|/gmu)) {
      if (match[1] !== undefined) depths.set(match[1], depth);
    }
  }
  return depths;
}

it("moves every dependency on a former name to a deeper blocked band", async () => {
  await withStores(async (cwd, store) => {
    const input = await readStoreProjectViewInput({ cwd, store, reviewAfterDays: 14 });
    if (input.status !== "ok") throw new Error(input.refusal.condition);
    const project = input.result;
    const rendered = composeProjectReadinessViewResult(project);
    const actual = depthByUnit(rendered.markdown);
    const checked = [];
    for (const { slug, dependsOn } of project.records) {
      for (const dependency of dependsOn.filter(name => name.startsWith("timing-former-"))) {
        const byUnit = new Map(project.dependencyResolutions);
        const edges = new Map(byUnit.get(slug));
        edges.delete(dependency);
        byUnit.set(slug, edges);
        const control = composeProjectReadinessViewResult({ ...project, dependencyResolutions: byUnit });
        expect(actual.get(slug), `${slug} depends on ${dependency}`).toBe(2);
        expect(depthByUnit(control.markdown).get(slug)).toBe(1);
        expect(rendered.facts.find(fact => fact.slug === slug)?.unsatisfiedDependencies).toContain(dependency);
        checked.push(dependency);
      }
    }
    expect(checked).toHaveLength(3);
    expect(rendered.warnings).toHaveLength(3);
    expect(rendered.warnings).toEqual([
      expect.objectContaining({ code: "dependency-retired", dependency: "timing-abandoned-0000" }),
      expect.objectContaining({ code: "dependency-retired", dependency: "timing-decomposed-0000" }),
      expect.objectContaining({ code: "dependency-retired", dependency: "timing-abandoned-0000" }),
    ]);
  });
}, FIXTURE_TIMEOUT_MS);

it("lists saved personal, unit and project captures and surfaces the memory rename", async () => {
  const [small, large] = await withStores(async (cwd, store) => {
    const identity = "andrew";
    const workUnit = "timing-active-0000";
    const lists = [];
    for (const [list, title, section] of [
      ["personal", "Check capture wording", "Work Unit"],
      [workUnit, "Confirm reference intake", "Inbound"],
      ["project", "Record follow-up", "Inbox"],
    ] as const) {
      const result = await listInbox({ list }, { store, identity, now: () => new Date("2026-01-02T00:00:00Z") });
      expect.soft(result, list).toMatchObject({ state: "listed", entries: [
        { title, section, id: expect.stringMatching(/^[0-9a-f]{8}$/u), sourceVersion: expect.any(String) },
      ] });
      if (result.state !== "refused") {
        for (const entry of result.entries) {
          expect([undefined, workUnit]).toContain(entry.fields.WU_Target);
        }
      }
      lists.push(result);
    }
    const memory = await records(store, { family: "personal", kind: "personal/working-memory" });
    expect.soft(memory).toHaveLength(1);
    const prepared = success(await createStoreUserReferencePrepareContext({ cwd, store, identity, workUnit }));
    const userReferences = projectUserReferenceSessionResult(prepared.authority, prepared.surfaces);
    expect(userReferences).toMatchObject({ recommendedAction: "surface", plan: { edits: [], advisories: [
      { subject: "timing-former-backlog-0000", kind: "prose", disposition: "review-rename" },
    ] } });
    return { lists, memory };
  });
  expect(small).toEqual(large);
}, FIXTURE_TIMEOUT_MS);

it("rebuilds the same store versions for both workloads", async () => {
  const readVersions = () => withStores(async (_root, store) => success(await store.version()));
  const first = await readVersions();
  expect(await readVersions()).toEqual(first);
}, FIXTURE_TIMEOUT_MS);
