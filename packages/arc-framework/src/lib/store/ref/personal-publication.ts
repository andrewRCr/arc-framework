/** personal publication selection for one captured listing */

import type { Slug } from "../../kernel/schema/slug.js";
import type { RefBackendContext } from "./context.js";
import type { RefRemoteDesignation } from "./designation.js";
import {
  EffectiveTransportError, multiplePushAddresses, readRemoteTransports, resolveTransport,
} from "./effective-transport.js";
import type { RefPushListing } from "./push-listing.js";
import { normalizePersonalAddress, personalChangedFamilies, personalRefFamily, readPersonalDecision } from "../personal-answer.js";
import type { PersonalHeld } from "../personal-report.js";
import { displayRemoteAddress } from "../remote-address.js";

/** read the effective address from the repository that owns this remote */
export async function personalPushAddress(context: RefBackendContext, remote: RefRemoteDesignation):
  Promise<string | ReturnType<typeof multiplePushAddresses>> {
  const owner = remote.repository === "backing" ? context : context.repository?.source ?? context;
  const { pushUrls } = await resolveTransport(remote.name, "push", () => readRemoteTransports(owner, remote.name));
  const addresses = [...new Set(pushUrls)], [address] = addresses;
  if (addresses.length > 1) return multiplePushAddresses(remote.name, addresses.map(each => normalizePersonalAddress(each, context.checkoutRoot)), owner.repository?.gitDir);
  if (!address) throw new EffectiveTransportError(remote.name, "push", "has no effective URL");
  return address;
}

/** normalize the address and read the answer using the selected repository's clone coordinate */
export async function publicationDecision(context: RefBackendContext, identity: Slug, address: string) {
  const normalized = normalizePersonalAddress(address, context.checkoutRoot);
  const reason = await clonePersonalDecision(context, identity, normalized);
  return { normalized, reason };
}

/** read the clone's answer for this identity, with an address when one is needed */
export async function clonePersonalDecision(context: RefBackendContext, identity: Slug, address?: string) {
  const commonDir = context.repository?.commonDir;
  return commonDir ? readPersonalDecision(context.fs, commonDir, identity, address) : "unanswered";
}

/** the captured changes and the decision for their personal families */
export interface PersonalPublication {
  listing: RefPushListing;
  address?: string;
  held?: PersonalHeld;
}

/** select the publication changes during one stable capture of the source and comparison refs */
export function personalPublicationSelector(context: RefBackendContext, remote: RefRemoteDesignation, identity: Slug | null):
  (listing: RefPushListing) => Promise<PersonalPublication> {
  let effective: ReturnType<typeof personalPushAddress> | undefined;
  return async listing => {
    const families = personalChangedFamilies(listing.changes.map(({ ref }) => ref), identity);
    if (identity === null || families.length === 0) return { listing };
    const records = { identity, families, remote: remote.name };
    const hold = (held: PersonalHeld, address?: string): PersonalPublication => ({
      listing: { ...listing, changes: listing.changes.filter(({ ref }) => !personalRefFamily(ref, identity)) },
      held, address,
    });
    if (await clonePersonalDecision(context, identity) === "keep") return hold({ ...records, reason: "keep" });
    const address = await (effective ??= personalPushAddress(context, remote));
    // the publication refuses several addresses itself, once it has reported any rewrite. it checks the answer before each send
    if (typeof address !== "string") return { listing };
    const { normalized, reason } = await publicationDecision(context, identity, address);
    if (reason === "publish") return { listing, address };
    if (reason === "keep") return hold({ ...records, reason });
    return hold({ ...records, reason, address: displayRemoteAddress(normalized) }, address);
  };
}
