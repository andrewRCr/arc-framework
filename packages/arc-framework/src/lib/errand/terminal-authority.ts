/** subject-scoped authority for Errand terminal operations */

import type { StoreRecord } from "../store/read.js";
import type { Store } from "../store/contract.js";
import { readStoreTerminalBasis } from "./store-terminal-basis.js";
import type { DerivedLocusFrame } from "../locus/derived-reader.js";
import type { DerivedCheckoutRow } from "../locus/derived-roster.js";
import { liveLocusParentPath } from "../locus/session-guidance.js";

export type ErrandTerminalOperation = "close" | "abandon" | "leave" | "promote";

export type ErrandTerminalSubject =
  | { readonly kind: "errand"; readonly slug: string; readonly claimId: string }
  | { readonly kind: "partial-errand"; readonly slug: string; readonly claimId: null };

export type ErrandTerminalAuthority =
  | {
      readonly kind: "authorized";
      readonly authority: "current-checkout" | "confirmed-foreign";
      readonly subject: ErrandTerminalSubject;
      readonly checkoutPath: string | null;
      readonly parentCheckoutPath: string | null;
      readonly restorationCheckoutPath?: string | null;
      readonly generation: string;
      readonly storePrimary?: StoreRecord;
      readonly row: DerivedCheckoutRow | null;
    }
  | {
      readonly kind: "confirmation-required";
      readonly operation: ErrandTerminalOperation;
      readonly subject: ErrandTerminalSubject;
      readonly checkoutPath: string | null;
      readonly generation: string;
      readonly destructiveEffect: string;
      readonly recommendedPromptText: string;
    }
  | { readonly kind: "refused"; readonly reason: string; readonly message: string };

export interface AuthorizeErrandTerminalOptions {
  readonly frame: DerivedLocusFrame;
  readonly operation: ErrandTerminalOperation;
  readonly subject: ErrandTerminalSubject;
  readonly operand?: string;
  readonly confirmForeignGeneration?: string;
  readonly retryArguments?: readonly string[];
}

/** authorize legacy callers synchronously and selected-store callers with exact record proof */
export function authorizeErrandTerminal(options: AuthorizeErrandTerminalOptions & { store: Store }): Promise<ErrandTerminalAuthority>;
export function authorizeErrandTerminal(options: AuthorizeErrandTerminalOptions & { store?: undefined }): ErrandTerminalAuthority;
export function authorizeErrandTerminal(options: AuthorizeErrandTerminalOptions & { store?: Store }): ErrandTerminalAuthority | Promise<ErrandTerminalAuthority>;
export function authorizeErrandTerminal(options: AuthorizeErrandTerminalOptions & { store?: Store }): ErrandTerminalAuthority | Promise<ErrandTerminalAuthority> {
  return options.store === undefined ? authorizeFromCheckout(options) : authorizeWithStore(options, options.store);
}
async function authorizeWithStore(options: AuthorizeErrandTerminalOptions, store: Store): Promise<ErrandTerminalAuthority> {
  if (!store.capabilities.stateOffBranch || options.subject.kind !== "errand") return authorizeFromCheckout(options);
  if (options.frame.identityDiscovery.kind !== "store") return { kind: "refused", reason: "identity-conflict", message: "Independent Store Errands and claims acquisitions are unavailable." };
  const basis = await readStoreTerminalBasis({ store, discovery: options.frame.identityDiscovery, subject: options.subject });
  if (basis.kind === "refused") return { kind: "refused", reason: "identity-conflict", message: basis.message };
  const authority = authorizeFromCheckout(options, true);
  return authority.kind === "authorized" && basis.primary !== null ? { ...authority, storePrimary: basis.primary } : authority;
}
function authorizeFromCheckout(options: AuthorizeErrandTerminalOptions, storeBasis = false): ErrandTerminalAuthority {
  if (options.subject.kind === "errand" && !storeBasis
    && (options.frame.identityDiscovery.kind !== "complete"
      || options.frame.identityDiscovery.diagnostics.length > 0)) {
    return {
      kind: "refused",
      reason: "identity-conflict",
      message: "The shared Errand identity basis is incomplete.",
    };
  }
  const matches = options.frame.roster.filter((row) => sameSubject(row, options.subject));
  if (matches.length > 1) {
    return {
      kind: "refused",
      reason: "authority-unresolved",
      message: "Multiple checkouts claim the exact Errand subject.",
    };
  }
  const row = matches.length === 1 ? matches[0] : undefined;
  if (row === undefined) {
    return authorizeIdentityOnly(options, storeBasis);
  }
  if (row.kind !== "transient") {
    return {
      kind: "refused",
      reason: "authority-unresolved",
      message: renderOffBranchRefusal(options, row) ?? "Terminal authority is unavailable.",
    };
  }
  const generation = terminalGeneration(row, options.subject);
  if (generation === null) {
    return { kind: "refused", reason: "authority-unresolved", message: "Terminal generation is unavailable." };
  }
  // a request that names another generation is refused even from the subject's own checkout, which needs no confirmation
  if (options.confirmForeignGeneration !== undefined && options.confirmForeignGeneration !== generation) {
    return {
      kind: "refused",
      reason: "generation-mismatch",
      message: "The supplied foreign confirmation does not match the current Errand generation.",
    };
  }
  if (options.frame.entering.kind === "selected"
    && options.frame.entering.row.checkout.path === row.checkout.path
    && sameSubject(options.frame.entering.row, options.subject)) {
    return {
      kind: "authorized",
      authority: "current-checkout",
      subject: options.subject,
      checkoutPath: row.checkout.path,
      parentCheckoutPath: row.parentCheckoutPath,
      ...restorationCheckout(options, row.parentCheckoutPath),
      generation,
      row,
    };
  }
  if (options.confirmForeignGeneration === generation) {
    return {
      kind: "authorized",
      authority: "confirmed-foreign",
      subject: options.subject,
      checkoutPath: row.checkout.path,
      parentCheckoutPath: row.parentCheckoutPath,
      ...restorationCheckout(options, row.parentCheckoutPath),
      generation,
      row,
    };
  }
  return {
    kind: "confirmation-required",
    operation: options.operation,
    subject: options.subject,
    checkoutPath: row.checkout.path,
    generation,
    destructiveEffect: destructiveEffect(options.operation),
    recommendedPromptText: renderRetry(options, generation),
  };
}

function authorizeIdentityOnly(options: AuthorizeErrandTerminalOptions, storeBasis: boolean): ErrandTerminalAuthority {
  const discovery = options.frame.identityDiscovery;
  const inventory = discovery.kind === "complete" ? discovery.identities
    : storeBasis && discovery.kind === "store" && discovery.errands.kind === "complete" ? discovery.errands.identities : null;
  if (options.subject.kind !== "errand" || inventory === null) {
    return { kind: "refused", reason: "authority-unresolved", message: "Terminal authority is unavailable." };
  }
  const enteringMarkerUnreadable = options.frame.entering.kind === "selected"
    && options.frame.entering.row.diagnostics.some((diagnostic) =>
      diagnostic.code === "authority-evidence-unreadable" && diagnostic.source === "marker");
  if (options.frame.entering.kind !== "selected" || enteringMarkerUnreadable) {
    return {
      kind: "refused",
      reason: "authority-unresolved",
      message: "The entering checkout cannot prove terminal absence.",
    };
  }
  const identities = inventory.filter((identity) =>
    identity.kind === "errand"
    && identity.purpose === "errand"
    && identity.key === options.subject.slug
    && identity.claimId === options.subject.claimId);
  if (identities.length !== 1) {
    return { kind: "refused", reason: "authority-unresolved", message: "Terminal authority is unavailable." };
  }
  const generation = `errand-v1/${options.subject.slug}/${options.subject.claimId}`;
  if (options.confirmForeignGeneration === generation) {
    return {
      kind: "authorized",
      authority: "confirmed-foreign",
      subject: options.subject,
      checkoutPath: null,
      parentCheckoutPath: null,
      ...restorationCheckout(options, null),
      generation,
      row: null,
    };
  }
  if (options.confirmForeignGeneration !== undefined) {
    return {
      kind: "refused",
      reason: "generation-mismatch",
      message: "The supplied foreign confirmation does not match the current Errand generation.",
    };
  }
  return {
    kind: "confirmation-required",
    operation: options.operation,
    subject: options.subject,
    checkoutPath: null,
    generation,
    destructiveEffect: destructiveEffect(options.operation),
    recommendedPromptText: renderRetry(options, generation),
  };
}

function restorationCheckout(
  { frame, operation }: AuthorizeErrandTerminalOptions,
  parentCheckoutPath: string | null,
): { restorationCheckoutPath?: string | null } {
  if (operation !== "close" && operation !== "leave") return {};
  const primary = frame.roster.find((row) =>
    row.checkout.primary && row.checkout.folderPresent && row.checkout.path === frame.primaryAvailability.checkoutPath);
  return { restorationCheckoutPath: liveLocusParentPath(frame, parentCheckoutPath) ?? primary?.checkout.path ?? null };
}

function sameSubject(row: DerivedCheckoutRow, subject: ErrandTerminalSubject): boolean {
  return row.subject?.kind === subject.kind
    && row.subject.key === subject.slug
    && row.subject.claimId === subject.claimId;
}

function terminalGeneration(row: DerivedCheckoutRow, subject: ErrandTerminalSubject): string | null {
  return subject.kind === "errand"
    ? `errand-v1/${subject.slug}/${subject.claimId}`
    : row.markerGeneration;
}

function renderOffBranchRefusal(
  options: AuthorizeErrandTerminalOptions,
  row: DerivedCheckoutRow,
): string | null {
  if (options.operation !== "close"
    || options.subject.kind !== "errand"
    || row.identity?.kind !== "errand"
    || row.checkout.branch === row.identity.branch) return null;
  const observedBranch = row.checkout.branch === null
    ? "at a detached HEAD"
    : `on branch '${row.checkout.branch}'`;
  return `Errand '${options.subject.slug}' remains assigned to checkout ${row.checkout.path}, but that checkout is `
    + `${observedBranch} instead of '${row.identity.branch}'. Restore ${row.checkout.path} to `
    + `'${row.identity.branch}', then retry arc errand close ${options.operand ?? options.subject.slug} from that checkout.`;
}

function destructiveEffect(operation: ErrandTerminalOperation): string {
  switch (operation) {
    case "close": return "close and retire this Errand";
    case "abandon": return "abandon and retire this Errand";
    case "leave": return "preserve this Errand and remove its local occupancy";
    case "promote": return "convert this Errand into a design unit";
  }
}

function renderRetry(options: AuthorizeErrandTerminalOptions, generation: string): string {
  const args = [
    "arc",
    "errand",
    options.operation,
    options.operand ?? options.subject.slug,
    ...(options.retryArguments ?? []),
    "--confirm-foreign-generation",
    generation,
  ];
  return `Retry with: ${args.map(renderArgument).join(" ")}`;
}

function renderArgument(value: string): string {
  return /^[A-Za-z0-9_./:@+-]+$/u.test(value)
    ? value
    : `'${value.replaceAll("'", `'"'"'`)}`;
}
