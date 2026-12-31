/** Bind shared project files to the selected store's established project identity. */
import { ProjectIdentityError, readProjectIdentityBinding } from "../project-identity.js";
import { RecordReferenceSchema } from "../identity.js";
import type { KindId } from "../catalog.js";
import type { ProjectionSelectionContext } from "./selection-context.js";
import type { AdoptionReference } from "./adoption-target.js";
import { markStoreRefusal } from "./refusal-mark.js";

/** A new file of a document the project owns creates no project owner; its namespace comes from the existing registry identity. */
export async function resolveProjectDocumentAdoption(root: ProjectionSelectionContext, kind: KindId): Promise<AdoptionReference> {
  try {
    const binding = await readProjectIdentityBinding(root.store);
    return { kind: "reference", reference: RecordReferenceSchema.parse({ kind, owner: binding.owner }) };
  } catch (error) {
    if (!(error instanceof ProjectIdentityError)) throw error;
    const failure = error.failure;
    return { kind: "refused", mark: failure.refusal === undefined ? { reason: failure.reason, remedy: failure.remedy }
      : markStoreRefusal(failure.refusal, root.context.verb), ...(failure.readFailure === true ? { readFailure: true } : {}) };
  }
}
