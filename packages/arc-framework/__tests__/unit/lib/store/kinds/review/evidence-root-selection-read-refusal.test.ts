/** A refused selector read is classified by that selector's own listing diagnostic, never a sibling's. */
import { expect, it } from "vitest";
import { OwnerIdentitySchema, recordReferences, type StateVersion } from "../../../../../../src/lib/store/identity.js";
import { reviewEvidenceRootSelectionKey } from "../../../../../../src/lib/store/kinds/review/evidence-root-selection/key.js";
import { selectorReadRefusal } from "../../../../../../src/lib/store/kinds/review/evidence-root-selection/loader.js";
import { StoreRefusalError } from "../../../../../../src/lib/store/refusal-error.js";
import { expandStoredPath } from "../../../../../../src/lib/store/stored-path.js";
import type { Store } from "../../../../../../src/lib/store/contract.js";

const owner = OwnerIdentitySchema.parse({ type: "work-item", name: "alpha", uid: "12345678-1234-4234-8234-123456789abc" });
const selector = (producerId: string) => recordReferences["review/evidence-root-selection"](owner,
  reviewEvidenceRootSelectionKey(owner, producerId));
const requested = selector("producer-a"), sibling = selector("producer-b");
const path = (reference: typeof requested): string => expandStoredPath(reference).path;
const refused = new StoreRefusalError({ code: "record-malformed", class: "recoverable", reference: requested,
  rule: "The read's own rule.", condition: "The read's own condition.", remedy: { text: "The read's own remedy." } }, true);
const asOf = "state-version" as unknown as StateVersion;

/** A store whose selector listing reports exactly these diagnostics. */
function listing(diagnostics: readonly { key: string; kind: string; storedPath?: string; rule?: string; condition?: string }[]): Store {
  return { list: async () => ({ status: "ok", result: { status: "complete", records: [], missed: true,
    diagnostics: diagnostics.map(entry => ({ condition: "The read's own condition.", remedy: { text: "Diagnostic remedy." }, ...entry })) } }) } as unknown as Store;
}

/** an archived entry's diagnostic, keyed by its folder and carrying its path inside that folder */
const archived = (storedPath: string, kind: string) => ({ key: `refs/arc/archive/2026-q4:01_alpha/${storedPath}`, storedPath, kind });

it.each([
  ["a live owner", { key: path(requested), kind: "malformed" }],
  ["an archived owner", archived(path(requested), "malformed")],
])("gives malformed selector content in %s the restore remedy that names the requested selector", async (_owner, diagnostic) => {
  const result = await selectorReadRefusal(listing([diagnostic]), owner, asOf, refused);
  expect(result.refusal).toMatchObject({ code: "record-malformed", reference: requested,
    remedy: { text: `Restore the exact selector content at ${JSON.stringify(requested)} before previewing root selection.` } });
});

it.each([
  ["alone", [{ key: path(requested), kind: "unknown-format-version" }]],
  ["beside a malformed sibling", [{ key: path(sibling), kind: "malformed" }, { key: path(requested), kind: "unknown-format-version" }]],
  ["beside a malformed nested path ending in its own", [{ key: `review/extra/${path(requested)}`, kind: "malformed" },
    { key: path(requested), kind: "unknown-format-version" }]],
  ["beside an archived malformed nested path ending in its own", [
    archived(`review/extra/${path(requested)}`, "malformed"), archived(path(requested), "unknown-format-version")]],
  ["beside a malformed live path that reads like its archived one", [
    { key: `refs/arc/archive/2026-q4:01_alpha/${path(requested)}`, kind: "malformed" },
    { key: path(requested), kind: "unknown-format-version" }]],
])("keeps a newer stored format's own refusal %s", async (_case, diagnostics) => {
  expect(await selectorReadRefusal(listing(diagnostics), owner, asOf, refused)).toBe(refused);
});

it.each([
  ["its owner's placement is at fault", { key: path(requested), kind: "malformed", rule: "placement" }],
  ["something other than its content stopped the read", { key: path(requested), kind: "malformed", condition: "The content's condition." }],
])("keeps the read's own refusal when %s", async (_case, diagnostic) => {
  expect(await selectorReadRefusal(listing([diagnostic]), owner, asOf, refused)).toBe(refused);
});
