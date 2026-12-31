/** units that ended without being completed, each of which leaves a record in the project registry */
import { RecordReferenceSchema } from "../../../src/lib/store/identity.js";
import type { StoreRecord } from "../../../src/lib/store/read.js";
import type { ConformanceFixture } from "./fixture-contract.js";
import { seed, success } from "./suite-tools.js";

/**
 * end a unit without completing it
 * @param f - the store's fixture
 * @param suffix - tells the unit and its registry record from any other's
 * @param unit - the unit's saved record, or none to seed one first
 */
export async function retireUnit(f: ConformanceFixture, suffix: string, unit?: StoreRecord): Promise<void> {
  const meta = unit ?? await seed(f, f.reference("work-item/meta", suffix));
  const lineage = RecordReferenceSchema.parse({ owner: meta.reference.owner, kind: "lineage/transition" });
  // each unit's record needs its own bytes: equal records are one Git object, whose reads would not grow
  const content = JSON.stringify({ ...JSON.parse(f.content(lineage)) as object, unit: suffix });
  success(await f.store.batch({ writes: [
    { action: "put", reference: lineage, expected: null, content },
    { action: "remove", reference: meta.reference, expected: meta.version },
  ], provenance: { verb: "decompose", lifecycleAction: "terminal" } }));
}
