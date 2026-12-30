/** units, cohorts and Errands that end or change name in a real store, for the lookup of a name in its records */
import { onTestFinished, vi } from "vitest";
import { answerName } from "../../../src/lib/direction/name-answer.js";
import { readNameRecords } from "../../../src/lib/direction/name-records.js";
import type { NameAnswer } from "../../../src/lib/direction/name-schema.js";
import { runStoreDecomposeAdditive } from "../../../src/lib/decompose/additive.js";
import { runStoreDecomposeFinish } from "../../../src/lib/decompose/finish.js";
import { SlugSchema } from "../../../src/lib/kernel/index.js";
import { OwnerIdentitySchema, recordReferences, type OwnerIdentity, type StoreRecord, type WritePlacement } from "../../../src/lib/store/index.js";
import { writeLineageRecord, type LineageRecord } from "../../../src/lib/store/kinds/lineage/index.js";
import { runStoreRename } from "../../../src/lib/work-unit/verbs/rename-store.js";
import { transientContent } from "./in-repo-substrates.js";
import { nativeDecomposeFixture } from "./ref-decompose.js";
import { success } from "./suite-tools.js";

/** a real store beside the steps a name goes through in it */
export type NameFixture = Awaited<ReturnType<typeof nameFixture>>;

/** the UID the store gave a record's owner */
export function uidOf({ reference: { owner } }: StoreRecord): string {
  if (owner.type === "person" || owner.uid === undefined) throw new Error("Expected an owner with a UID");
  return owner.uid;
}

/** date everything saved from here on, until the test ends */
export function saveOn(date: string): void {
  vi.stubEnv("GIT_COMMITTER_DATE", date);
  onTestFinished(() => { vi.unstubAllEnvs(); });
}

/**
 * create a store that holds one open unit, `origin`, with a draft and a map that would split it
 * @param extraction - whether the unit has started, and the map takes a part out and keeps the unit
 */
export async function nameFixture(extraction = false) {
  const h = await nativeDecomposeFixture("default", { extraction });
  const git = (...args: string[]) => h.ports.exec("git", args, { cwd: h.root });
  const lineage = (unit: StoreRecord, record: Pick<LineageRecord, "kind" | "successors"> & Partial<LineageRecord>) => ({
    action: "put" as const, reference: recordReferences["lineage/transition"](unit.reference.owner), expected: null,
    content: writeLineageRecord({ schemaVersion: 2, origin: { name: unit.reference.owner.name, uid: uidOf(unit) }, incoming: [], ...record }) });
  return { ...h, git, lineage,
    answer: async (name: string): Promise<NameAnswer> => answerName(success(await readNameRecords(h.store, SlugSchema.parse(name)))),
    rename: async (from: string, to: string, cohort = false): Promise<void> => {
      const renamed = await runStoreRename({ store: h.store, cwd: h.root, exec: h.ports.exec, baseBranch: "main" }, { operand: from, targetSlug: to, cohort });
      if (renamed.status !== "renamed") throw new Error(JSON.stringify(renamed));
    },
    abandon: async ({ reference }: StoreRecord): Promise<StoreRecord> => {
      const unit = success(await h.store.read({ reference }));
      success(await h.store.batch({ writes: [lineage(unit, { kind: "abandon", successors: [] }), { action: "remove", reference: unit.reference, expected: unit.version }],
        provenance: { verb: "abandon", lifecycleAction: "abandon" } }));
      return unit;
    },
    cohort: (name: string, parent = "[none]", placement?: WritePlacement) => h.seed(recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name })),
      `# Cohort: \`${name}\`\n\n**Parent:** ${parent}\n\n**Purpose:** Coordinate the work.\n`, placement),
    errand: (name: string, placement: WritePlacement = { kind: "active" }) => {
      const reference = recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name }));
      return h.seed(reference, transientContent(reference), placement);
    } };
}

/**
 * take `origin` through the whole of the split its map describes
 * @param homes - the existing units that the map sends work to
 * @returns the units it made
 */
export async function split(h: NameFixture, kind: "execute" | "extract", homes: readonly OwnerIdentity[] = []): Promise<StoreRecord[]> {
  const added = await runStoreDecomposeAdditive(h.ctx, "origin", kind, { cutMap: h.map, cutMapPath: "cut.json" });
  if (added.status === "refused") throw new Error(JSON.stringify(added));
  const made = await Promise.all(added.result.members.map(async ({ primary }) => success(await h.store.read({ reference: primary }))));
  for (const owner of [...made.map(({ reference }) => reference.owner), ...homes]) {
    const draft = await h.store.read({ reference: recordReferences["work-item/draft"](owner) });
    if (draft.status === "ok") await h.handEdit(draft.result, `${draft.result.content}\nOwned work, with detail of its own.\n`);
  }
  const preview = await runStoreDecomposeFinish(h.ctx, "origin");
  if (preview.status === "refused" || preview.result.kind !== "preview") throw new Error(JSON.stringify(preview));
  const finished = await runStoreDecomposeFinish(h.ctx, "origin", { applyAuthority: preview.result.applyAuthority });
  if (finished.status === "refused") throw new Error(JSON.stringify(finished));
  return made;
}

/**
 * split `origin` into `member-a` and `member-b`, sending its scope to the existing unit `home` and nothing to `spare`
 * @param before - what the store goes through before those two units are planned
 */
export async function splitFixture(before?: (h: NameFixture) => Promise<unknown>) {
  const h = await nameFixture();
  await before?.(h);
  const home = await h.seedMeta("home", { design: ["draft-home.md"] }), spare = await h.seedMeta("spare");
  await h.seed(recordReferences["work-item/draft"](home.reference.owner), "# Home\n\n## Scope\n\nExisting work.\n");
  h.map.authoring.shape = "heterogeneous";
  h.map.authoring.destinations.push({ kind: "existing-home", destinationId: "y-spare", target: { kind: "work-unit", slug: "spare" } },
    { kind: "existing-home", destinationId: "z-home", target: { kind: "work-unit", slug: "home" } });
  const scope = h.map.authoring.sourceAllocations.find(({ disposition }) => disposition.kind === "target" && JSON.stringify(disposition.targetLocator).includes("Scope"));
  if (scope?.disposition.kind !== "target") throw new Error("Expected the scope to be sent somewhere");
  scope.disposition.destinationId = "z-home";
  scope.disposition.targetLocator.artifact = "draft-home.md";
  const [memberA, memberB] = await split(h, "execute", [home.reference.owner]);
  if (memberA === undefined || memberB === undefined) throw new Error("Expected the split to make two units");
  return { ...h, home, spare, memberA, memberB };
}
