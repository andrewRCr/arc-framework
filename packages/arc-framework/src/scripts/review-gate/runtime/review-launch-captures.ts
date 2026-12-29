/** check launch capture admission against the invocation's store */
import { resolveIdentity } from "../../../lib/git/identity.js";
import { listInbox } from "../../../lib/inbox/listing.js";
import type { InboxContext } from "../../../lib/inbox/types.js";
import { ReviewOwnerSelectionError } from "../../../lib/store/kinds/review/errors.js";
import type { ReviewLaunchBasis } from "../core/review-launch-basis.js";
import type { ReviewInvocationContext, ReviewInvocationInput } from "./invocation.js";

/** require personal captures and inbound work to be routed before review begins */
export async function requireRoutedLaunchCaptures(input: ReviewInvocationInput & ReviewInvocationContext,
  basis: ReviewLaunchBasis): Promise<void> {
  if (basis.kind !== "singleton" || basis.owner.type !== "work-item") return;
  const { name } = basis.owner;
  const identity = await (input.reads?.identity() ?? resolveIdentity({
    exec: (command, args, controls) => input.exec(command, args, { cwd: input.cwd, ...controls }),
  }));
  const context = { store: input.store, identity: identity ?? "", now: () => new Date() };
  await requireEmptyPersonalCaptureList(name, context);
  const selector = name === "personal" || name === "project" ? basis.owner.uid ?? name : name;
  await requireEmptyInboundList(selector, name, context);
}

async function requireEmptyPersonalCaptureList(name: string, context: InboxContext): Promise<void> {
  const personal = await listInbox({ list: "personal", target: name }, context);
  if (personal.state === "refused") throw new ReviewOwnerSelectionError("invalid-input", personal.reason, personal.remedy);
  if (personal.state === "named") {
    const captures = personal.entries.map(({ title, id }) => `${title} (${id})`).join(", ");
    throw new ReviewOwnerSelectionError("invalid-input", `Personal captures still name ${name}: ${captures}.`,
      { text: `Read arc inbox personal --target ${name} --json, route the captures with arc route, then retry the launch.` });
  }
}


async function requireEmptyInboundList(selector: string, name: string, context: InboxContext): Promise<void> {
  const inbound = await listInbox({ list: selector }, context);
  if (inbound.state === "refused") throw new ReviewOwnerSelectionError("invalid-input", inbound.reason, inbound.remedy);
  if (inbound.pending?.count === 0) return;
  const entries = [...inbound.entries, ...(inbound.malformed ?? [])].map(({ title }) => title).join(", ");
  const condition = inbound.pending === undefined ? `The inbound list for ${name} did not report a pending count.`
    : `The inbound list for ${name} has ${inbound.pending.count} pending entries: ${entries}.`;
  throw new ReviewOwnerSelectionError("invalid-input", condition,
    { text: `Read arc inbox ${selector} --json, repair any malformed entries and have the unit owner route the pending work with arc route, then retry the launch.` });
}
