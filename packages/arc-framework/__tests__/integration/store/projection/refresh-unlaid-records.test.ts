/** a refresh settles over a record it lays nowhere, whatever is wrong with it, and never over one it lays as a file */
import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { wholeGrant } from "../../../fixtures/autonomy-grant.js";
import { createErrandAdoptionFixture } from "../../../helpers/store/projection/adoption-fixture.js";
import { removeGitBackedDirs } from "../../../helpers/temp-repo.js";
import { seed, success, testProvenance, update } from "../../../helpers/store/suite-tools.js";
import { ArchiveQuarterSchema } from "../../../../src/lib/kernel/index.js";
import { RecordReferenceSchema, recordReferences, sameReference } from "../../../../src/lib/store/identity.js";
import { writeAutonomyGrant } from "../../../../src/lib/store/kinds/autonomy/index.js";
import type { RecordParser } from "../../../../src/lib/store/registry.js";
import { startProjection, endProjection } from "../../../../src/lib/store/projection/engine.js";
import { readProjectionIndex } from "../../../../src/lib/store/projection/index-file.js";
import { projectionProcessState } from "../../../../src/lib/store/projection/process-state.js";

const directories: string[] = [];
afterEach(async () => { await removeGitBackedDirs(directories.splice(0)); });

const REFRESH_TIMEOUT_MS = 60_000;
const grant = "work-item/autonomy-grant", description = "work-item/description";

/** a laid Errand with a grant, where either record can stop parsing, as one written by a newer build does */
async function fixture(unreadable: typeof grant | typeof description) {
  let newer = false;
  const parser: RecordParser = () => newer ? { success: false, error: "Written by a newer build." } : { success: true, data: {} };
  const h = await createErrandAdoptionFixture({ own: false, parsers: { [unreadable]: parser } });
  directories.push(h.f.root);
  const inbound = await seed(h.f, recordReferences["work-item/inbound"](h.primary.reference.owner), "## Inbound\n\nA kept handoff.\n");
  await seed(h.f, RecordReferenceSchema.parse({ kind: grant, owner: h.primary.reference.owner }), writeAutonomyGrant(wholeGrant()));
  await rm(join(h.projected.location.stateDir, "index"));
  const command = { checkout: h.f.root, store: h.f.store };
  const refresh = async () => {
    expect(await startProjection(command)).toMatchObject({ kind: "ready" });
    const reports = projectionProcessState().diagnostics.map(({ mark }) => mark.reason);
    await endProjection(command);
    const read = await readProjectionIndex(h.projected.location, true, { groups: "all" });
    if (read.kind !== "index") throw new Error("The checkout has no projection index");
    const paths = Object.entries(read.index.entries).flatMap(([path, entry]) => entry.kind === "record"
      && sameReference(entry.reference, inbound.reference) ? [path] : []);
    return { state: read.index.state, paths, reports };
  };
  await refresh();
  const laid = await refresh();
  expect(laid).toEqual({ state: success(await h.f.store.version()), paths: [expect.stringContaining("inbound")], reports: [] });
  return { ...h, inbound, laid, refresh, setNewer: (value: boolean) => { newer = value; } };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;
const changes = {
  "its Errand closes": async ({ f, primary }: Fixture) => success(await f.store.write({ ...update(f, primary, primary.content),
    placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } })),
  "another of its Errand's records is removed": async ({ f, inbound }: Fixture) => success(await f.store.write({ action: "remove",
    reference: inbound.reference, expected: inbound.version, provenance: testProvenance })),
};

describe.each(Object.entries(changes))("a refresh after %s", (_, change) => {
  it("settles and reports nothing when the grant cannot be read", async () => {
    const h = await fixture(grant);
    h.setNewer(true);
    await change(h);

    const after = await h.refresh();

    expect(after).toMatchObject({ state: success(await h.f.store.version()), reports: [] });
    expect(after.paths).not.toEqual(h.laid.paths);
    await expect(readFile(join(h.f.root, h.laid.paths[0] ?? ""))).rejects.toMatchObject({ code: "ENOENT" });
  }, REFRESH_TIMEOUT_MS);

  it("stays unsettled while a record it lays as a file cannot be read", async () => {
    const h = await fixture(description);
    h.setNewer(true);
    await change(h);

    const held = await h.refresh();
    expect(held.state).toBe(h.laid.state);
    expect(held.reports).toContain("Written by a newer build.");

    h.setNewer(false);
    expect((await h.refresh()).state).toBe(success(await h.f.store.version()));
  }, REFRESH_TIMEOUT_MS);
});
