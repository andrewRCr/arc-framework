import { expect, it } from "vitest";
import { canonicalize } from "../../src/lib/kernel/canonical/canonical-json.js";
import { ConflictRecordSchema, RecordReferenceSchema, type ListInput, type ListingDiagnostic, type StoreRecord } from "../../src/lib/store/index.js";
import { expandStoredPath } from "../../src/lib/store/stored-path.js";
import { createRefFixture, type RefConformanceFixture } from "../helpers/store/ref-fixture.js";
import { capturedEntries } from "../helpers/store/ref-fixture-plant.js";
import { plantRef, type PlantTreeEntry } from "../helpers/store/ref-plant.js";
import { seed, success, testProvenance } from "../helpers/store/suite-tools.js";

type Fixture = RefConformanceFixture;

async function editStoredEntry(f: Fixture, ref: string, path: string, change: (content: string) => string) {
  const parent = (await f.ports.exec("git", ["rev-parse", ref])).stdout.trim();
  const content = (await f.ports.exec("git", ["show", `${parent}:${path}`])).stdout;
  const replacement: PlantTreeEntry = { path, content: change(content) };
  const entries = await capturedEntries(f, ref);
  await plantRef(f.root, ref, entries.map(entry => entry.path === path ? replacement : entry), { parents: [parent] });
}

async function putConflict(f: Fixture, subject: StoreRecord) {
  const reference = RecordReferenceSchema.parse({ owner: subject.reference.owner, kind: "work-item/conflict-record", key: "sibling" });
  const { reference: record, content, version, formatVersion, placement } = subject;
  const value = { reference: record, content, version, formatVersion, placement };
  const label = { actor: "external-writer", time: "2026-01-01T00:00:00.000Z" };
  const conflict = ConflictRecordSchema.parse({ record, location: { kind: "record" }, base: value,
    current: { value, label }, incoming: { value: null, label } });
  success(await f.store.write({ action: "put", reference, content: canonicalize(conflict), expected: null, provenance: testProvenance }));
  return reference;
}

async function expectDiagnostic(f: Fixture, input: ListInput, diagnostic: ListingDiagnostic) {
  const listed = success(await f.store.list({ ...input, filter: { locations: ["provisional"] } }));
  expect(listed).toEqual({ status: "complete", records: [], missed: true, diagnostics: [diagnostic],
    asOf: input.asOf ?? expect.any(String) });
}

function repair(key: string): { text: string } {
  return { text: `Repair the stored entry at ${key}, then retry.` };
}

function schemaCondition(...messages: string[]): string {
  return JSON.stringify(messages.map(message => ({ code: "custom",
    ...message.includes("placement") ? { path: ["placement"], message } : { message, path: [] } })), null, 2);
}

it.each(["malformed", "unknown-format-version"] as const)("reports excluded content with %s", async defect => {
  const f = await createRefFixture();
  const { reference } = await seed(f, f.reference("work-item/meta"));
  await f.plant(reference, defect);
  const { path: key } = expandStoredPath(reference);
  await expectDiagnostic(f, { family: "work-item", kind: "work-item/meta" }, defect === "malformed"
    ? { kind: defect, key, condition: "Expected the valid test machine-record JSON format.", remedy: repair(key) }
    : { kind: defect, key, condition: "Stored format version is newer than this build supports.",
      remedy: { text: `If a newer ARC build wrote ${key}, update this checkout's ARC CLI and retry. If the record is damaged, restore a valid version and retry.` } });
});

it("reports an excluded conflict that names another owner", async () => {
  const f = await createRefFixture();
  const subject = await seed(f, f.reference("work-item/meta"));
  const conflict = await putConflict(f, subject);
  await f.plant(conflict, "key-mismatch");
  const { path: key } = expandStoredPath(conflict);
  await expectDiagnostic(f, { family: "work-item", kind: "work-item/conflict-record" }, {
    kind: "key-mismatch", key, condition: "Stored conflict names an owner other than its ref's metadata", remedy: repair(key),
  });
});

it.each(["missing", "invalid"] as const)("reports an excluded unit with %s placement", async defect => {
  const f = await createRefFixture();
  const { reference } = await seed(f, f.reference("work-item/record"));
  const { ref, metadataPath, path: key } = expandStoredPath(reference);
  await editStoredEntry(f, ref, metadataPath, content => {
    const metadata = JSON.parse(content) as { primary?: unknown };
    if (defect === "missing") delete metadata.primary;
    else metadata.primary = { role: "work-item/record", placement: { kind: "backlog", commitment: "planned" } };
    return canonicalize(metadata);
  });
  const issues = defect === "missing" ? ["Work-item records require placement", "Invalid Errand read placement"] : ["Invalid Errand read placement"];
  await expectDiagnostic(f, { family: "work-item", kind: "work-item/record" }, {
    kind: "malformed", key, rule: "placement", condition: schemaCondition(...issues), remedy: repair(key),
  });
});

it("reports every schema issue for an excluded cohort whose metadata carries links", async () => {
  const f = await createRefFixture();
  const { reference } = await seed(f, f.reference("cohort/document"));
  const { ref, metadataPath, path: key } = expandStoredPath(reference);
  await editStoredEntry(f, ref, metadataPath, content => canonicalize({
    ...JSON.parse(content) as object,
    primary: { role: "work-item/meta", placement: { kind: "active" }, links: { branches: [] } },
  }));
  await expectDiagnostic(f, { family: "cohort", kind: "cohort/document" }, {
    kind: "malformed", key, condition: schemaCondition("Invalid completed-cohort read placement", "Only primary records carry links"),
    remedy: repair(key),
  });
});

it.each(["live", "saved"] as const)("reports unreadable sibling conflicts beside an excluded record in a %s listing", async source => {
  const f = await createRefFixture();
  const subject = await seed(f, f.reference("work-item/meta"));
  const conflict = await putConflict(f, subject);
  await f.plant(conflict, "malformed");
  const asOf = source === "saved" ? await f.settle() : undefined;
  await expectDiagnostic(f, { family: "work-item", kind: "work-item/meta", asOf }, {
    kind: "unreadable", key: expandStoredPath(subject.reference).path,
    condition: "The sibling conflict at conflicts/sibling.json cannot be decoded; its target and the record's conflict set cannot be established.",
    remedy: { text: source === "saved"
      ? "Restore the original conflict objects or select a readable saved state after repair; do not infer historical conflict evidence."
      : "Repair the sibling conflict forward with its original supported payload, or rebuild with support for its format, then retry." },
  });
});
