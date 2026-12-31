/** Exhaustive refusal scenarios and the corresponding success-path repairs. */

import {
  UNSUPPORTED_CASES, type RefusalCode, type StoreRefusal,
} from "../../../src/lib/store/index.js";
import type { RecoveryCaseId } from "./fixture-contract.js";

/** One named refusal case with the observed condition and applicable repair operation. */
export interface RecoveryCase {
  id: RecoveryCaseId;
  class: StoreRefusal["class"];
  produce: string;
  repair: string;
}

function transient(id: "unreachable" | "refused" | "retries-exhausted" | "version-conflict" | "record-malformed"): RecoveryCase {
  return { id: `transient-write:${id}`, class: id === "refused" ? "terminal" : "recoverable",
    produce: `Cause ${id} while publishing or reconciling a transient identity write.`,
    repair: "Apply the named write refusal's remedy, then repeat the write successfully." };
}

/** Compile-time complete table of refusal codes and their backend fixture cases. */
export const refusalRecoveryTable: Record<RefusalCode, readonly RecoveryCase[]> = {
  "not-found": [
    { id: "not-found:name", class: "recoverable", produce: "Lookup a name with no primary record.", repair: "Create its valid primary record, then repeat lookup." },
    { id: "not-found:identity", class: "recoverable", produce: "Read a personal record with arc.identity unset.", repair: "Set arc.identity to the record owner, then read it again." },
  ],
  "version-conflict": [{ id: "version-conflict", class: "recoverable", produce: "Update a single-writer record from a stale version.", repair: "Re-read the record version and re-apply the intended content." }, transient("version-conflict")],
  "record-malformed": [{ id: "record-malformed", class: "recoverable", produce: "Write bytes rejected by the record's pure parser.", repair: "Repair the content to the parser's documented shape." }, transient("record-malformed")],
  // The cohort lifecycle CLI suite exercises this command-level refusal and its remedy over both backends.
  "confirmation-required": [],
  "identity-mismatch": [{ id: "identity-mismatch", class: "recoverable", produce: "Read an entry whose stored key disagrees with its record.", repair: "Restore the record under the correct identity and repeat the read." }],
  "ambiguous-match": [{ id: "ambiguous-match", class: "recoverable", produce: "Lookup a logical handle that resolves to two work items.", repair: "Remove the erroneous competing resolution and repeat lookup." }],
  "lock-held": [{ id: "lock-held", class: "recoverable", produce: "Hold the injected surface write lock while a write waits.", repair: "Release that lock and repeat the original write." }],
  "namespace-corrupt": [{ id: "namespace-corrupt", class: "terminal", produce: "Break the namespace record index.", repair: "Rebuild the index from its saved record state." }],
  "checkout-not-writable": [{ id: "checkout-not-writable", class: "recoverable", produce: "Attempt a write in a checkout without authority.", repair: "Repeat the write in the authorized checkout named by its remedy." }],
  "store-imported": [{ id: "store-imported", class: "recoverable", produce: "Write from the interim backend once the repository's store has been imported.",
    repair: "Repeat the write where no import has run; the fixture removes the imported registry ref to stand in for a current build." }],
  // the command handle's location and pull suites exercise its refusal and the rerun
  "store-moved": [],
  "tracked-state": [{ id: "tracked-state", class: "recoverable", produce: "Compose the default store over a HEAD tree that tracks ARC state.",
    repair: "Delete the tracked state, commit the deletion, and compose the store again." }],
  "state-unresolvable": [{ id: "state-unresolvable", class: "recoverable", produce: "Read a saved state the backend holds no snapshot for.",
    repair: "Read the current version and rebuild the query from that saved state." }],
  "window-too-long": [{ id: "window-too-long", class: "recoverable", produce: "Compare two saved states with a commit limit below the window between them.",
    repair: "Compare them again without the limit, or lay current state instead." }],
  unsupported: (Object.keys(UNSUPPORTED_CASES) as (keyof typeof UNSUPPORTED_CASES)[]).map((value) => ({
    id: `unsupported:${value}`, class: UNSUPPORTED_CASES[value],
    produce: {
      "projection-admission": "Submit a prepared projection request to an interim backend.",
      "open-work": "Read all open work from an interim backend.",
      "past-removals": "Search an interim backend for past removals.",
      "past-version": "Ask an interim backend for the version of a record saved by a given time.",
      "batch-observations": "Submit a nonempty atomic observation basis to an interim backend.",
      "cross-substrate-batch": "Batch records across the interim backend's physical substrates.",
      "uncovered-state-version": "Request saved state for records outside that version's coverage.",
      "work-item-kind-required": "List the interim work-item family without naming its kind.",
      "held-here": "List checkout-held records on a store whose state lives off the code branch.",
      "unhomed-kind": "Write a kind or key without an admitted storage home.",
      "personal-history": "Request history for a personal file with no saved state.",
      "links-write": "Write links on the interim backend that does not store links.",
      "placement-move": "Move a work item by an interim backend's placement write.",
      "completed-create": "Create a completed work item through the interim backend.",
      rename: "Rename a work item through an interim backend without UIDs.",
    }[value],
    repair: {
      "projection-admission": "Use a backend supporting atomic prepared projection admission.",
      "open-work": "Use a backend that keeps every open item's names beside its record.",
      "past-removals": "Use a backend that records why an entry was removed.",
      "past-version": "Use a backend that finds a record's version by its time.",
      "batch-observations": "Use a backend that supports atomic read observations.",
      "cross-substrate-batch": "Sequence the writes in their separate substrates.",
      "uncovered-state-version": "Bind reads and changes by each record's own version.",
      "work-item-kind-required": "List each requested work-item kind.",
      "held-here": "Use lookup with the checkout claim, or list without the held-here flag.",
      "unhomed-kind": "Use a supported kind or key, or a backend that serves it.",
      "personal-history": "Use a backend that saves personal record history after the flip.",
      "links-write": "Use a backend that stores links after the flip.",
      "placement-move": "Use the appropriate lifecycle or Errand close verb.",
      "completed-create": "Create active work then archive it or close its Errand.",
      rename: "Use arc rename for a work unit; no interim verb renames an Errand.",
    }[value],
  })),
  "retries-exhausted": [{ id: "retries-exhausted", class: "recoverable", produce: "Move the remote at every compare-and-swap retry.", repair: "Retry sync once the remote stops contending." }, transient("retries-exhausted")],
  "command-line-capacity": [{ id: "command-line-capacity", class: "recoverable", produce: "Refuse the ref publisher before starting its native process.",
    repair: "Resolve the local execution constraint and retry the same pending publication." }],
  "multiple-push-addresses": [{ id: "multiple-push-addresses", class: "recoverable", produce: "Set two distinct push addresses for the state publisher.",
    repair: "Keep one push address and publish the pending state." }],
  unreachable: [{ id: "unreachable", class: "recoverable", produce: "Take the configured remote transport down.", repair: "Restore the remote and retry sync." }, transient("unreachable")],
  refused: [{ id: "refused", class: "terminal", produce: "Make the remote refuse with its policy message.", repair: "Change the server policy named by that message." }, transient("refused")],
};
