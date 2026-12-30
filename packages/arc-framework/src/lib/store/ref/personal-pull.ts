/** capture a publisher's address while observing pending personal changes */

import type { Slug } from "../../kernel/schema/slug.js";
import type { RefBackendContext } from "./context.js";
import type { RefRemoteDesignation } from "./designation.js";
import { EffectiveTransportError, readRemoteTransports, resolveTransport } from "./effective-transport.js";
import { personalChangedFamilies, personalFamilyRefs } from "../personal-answer.js";
import type { UnansweredPersonalHold } from "../personal-report.js";
import { displayRemoteAddress } from "../remote-address.js";
import type { RefFetchObservation } from "./fetch.js";
import type { PullNotice } from "../sync.js";
import type { RefFetchBasis } from "./fetch-seen.js";
import { clonePersonalDecision, publicationDecision } from "./personal-publication.js";

/** capture a question address before comparing with this publisher */
export async function personalComparisonAddress(context: RefBackendContext, remote: RefRemoteDesignation, identity: Slug | null,
  local: ReadonlyMap<string, string> | undefined, basis: RefFetchBasis): Promise<string | undefined> {
  if (!identity || !local || ![...local].some(([ref, tip]) => tip !== basis.tracking.get(`refs/arc-remotes/${remote.name}/${ref.slice("refs/arc/".length)}`))) return;
  if (await clonePersonalDecision(context, identity) === "keep") return;
  const owner = remote.repository === "backing" ? context : context.repository?.source ?? context;
  try {
    const { pushUrls } = await resolveTransport(remote.name, "push", () => readRemoteTransports(owner, remote.name));
    const unique = [...new Set(pushUrls)], [address] = unique;
    if (!address || unique.length !== 1) return;
    const { normalized, reason } = await publicationDecision(context, identity, address);
    if (reason === "unanswered") return normalized;
  } catch (error) { if (!(error instanceof EffectiveTransportError)) throw error; }
}

/** prepare to check the final local tips against the compared publisher */
export async function observePersonalComparison(context: RefBackendContext, remote: string, observation: RefFetchObservation,
  notices: readonly PullNotice[], setQuestion: (question: UnansweredPersonalHold | undefined) => void):
  Promise<((local: ReadonlyMap<string, string>) => void) | undefined> {
  const { personalAddress, tracking, keepers } = observation;
  if (!personalAddress) return;
  const identity = await context.identity();
  if (!identity) return;
  return local => {
    const diverged = new Set(notices.filter(notice => notice.kind === "history-diverged").map(({ ref }) => ref));
    setQuestion(personalComparisonQuestion(remote, personalAddress, identity, local, tracking, keepers, diverged));
  };
}

function personalComparisonQuestion(remote: string, address: string, identity: Slug,
  local: ReadonlyMap<string, string>, tracking: ReadonlyMap<string, string>, kept: ReadonlyMap<string, string>,
  diverged: ReadonlySet<string>): UnansweredPersonalHold | undefined {
  const changed = personalFamilyRefs(identity).flatMap(ref => {
    const tip = local.get(ref), relative = ref.slice("refs/arc/".length);
    if (tip === undefined) return [];
    const basis = tracking.get(`refs/arc-remotes/${remote}/${relative}`)
      ?? (diverged.has(ref) ? kept.get(`refs/arc/tmp/seen/${remote}/${relative}`) : undefined);
    return tip !== basis ? [ref] : [];
  });
  const families = personalChangedFamilies(changed, identity);
  return families.length ? { identity, families, remote, address: displayRemoteAddress(address), reason: "unanswered" } : undefined;
}
