/** Render exact, lease-bound choices for a remote rewrite without choosing one for the caller. */

import { quoteShellArgument } from "../../release/commit-message-retry.js";
import { HistoryRefSchema, type Remedy } from "../refusal.js";
import type { RefBackendContext } from "./context.js";
import type { RefDesignation, RefRemoteDesignation } from "./designation.js";
import { EffectiveTransportError, multiplePushAddresses, readNamedTransport, resolveTransport } from "./effective-transport.js";
import { refFetchArgs, refFetchNegotiation, refFetchTarget, refPushTarget } from "./fetch-target.js";
import { normalizePersonalAddress, personalRefFamily, readPersonalAnswer } from "../personal-answer.js";
import { personalPushAddress } from "./personal-publication.js";
import { readSyncRefs } from "./sync-graph.js";

/** Keep every command in the selected store repository and protect later local or remote changes. */
export async function refFetchRewriteRemedy(context: RefBackendContext, remote: RefRemoteDesignation,
  designation: RefDesignation, ref: string, observed: string): Promise<Remedy> {
  const git = ["git", ...context.repository?.gitDir ? [`--git-dir=${context.repository.gitDir}`] : []];
  const command = (args: string[]) => [...git, ...args].map(quoteShellArgument).join(" ");
  const target = await refFetchTarget(context, remote, designation);
  const tracking = `refs/arc-remotes/${remote.name}/${ref.slice("refs/arc/".length)}`;
  const negotiation = await refFetchNegotiation(context, remote.role === "read" ? null : await context.identity());
  const seen = `refs/arc/tmp/seen/${remote.name}/${ref.slice("refs/arc/".length)}`;
  const fetchArgs = refFetchArgs(remote.name, negotiation, target, [`+${ref}:${tracking}`, `+${ref}:${seen}`]);
  // Choosing a rewrite records one advertised tip in both comparison namespaces, or neither.
  fetchArgs.splice(fetchArgs.indexOf("fetch") + 1, 0, "--atomic");
  const fetch = command(fetchArgs);
  if (remote.role === "read") return { text: `Take theirs (replace the read source’s saved history):\n${fetch}`, argv: [...git, ...fetchArgs] };
  const history = HistoryRefSchema.safeParse(ref.replace(/^refs\/arc\//u, "refs/arc/history/"));
  const held = await readSyncRefs(context, history.success ? [ref, history.data] : ref);
  const local = held.get(ref);
  const take = command(["update-ref", ref, tracking, local ?? "0".repeat(observed.length)]);
  const merge = `\nMerge both (retain both histories):\n${fetch}\nThen pull state again to merge the fetched history.`;
  if (local === undefined) {
    const restore = `Take theirs (restore the missing local ref):\n${fetch}\n${take}`;
    return { text: history.success && held.has(history.data) ? restore + merge : restore };
  }
  const takeAndMerge = `Take theirs (discard this ref's local changes):\n${fetch}\n${take}` + merge;
  if (!await canKeepOurs(context, remote, designation, ref)) return { text: takeAndMerge };
  const keep = await severalPushAddresses(context, remote)
    ?? command(["push", `--force-with-lease=${ref}:${observed}`, "--", await refPushTarget(context, remote, designation), `${local}:${ref}`]);
  return { text: `Keep ours (discard the remote rewrite):\n${keep}\n${takeAndMerge}` };
}

/** whether the person's own answer, where the ref is theirs, lets a push of it be offered */
async function canKeepOurs(context: RefBackendContext, remote: RefRemoteDesignation, designation: RefDesignation, ref: string): Promise<boolean> {
  const identity = await context.identity();
  if (!identity || !personalRefFamily(ref, identity)) return true;
  const commonDir = context.repository?.commonDir;
  const answer = commonDir && await readPersonalAnswer(context.fs, commonDir, identity);
  if (!answer || answer.answer !== "publish") return false;
  try {
    const address = await personalPushAddress(context, remote);
    // several addresses get their own explanation in place of a command
    return typeof address !== "string" || normalizePersonalAddress(address, context.checkoutRoot) === answer.address;
  } catch (error) {
    if (!(error instanceof EffectiveTransportError)) throw error;
    // an address Git can't read matches no answer. a command that would have needed it reports the failure here
    await refPushTarget(context, remote, designation);
    return false;
  }
}

/** why no push command is offered while a remote has several push addresses, since Git would send to each of them */
async function severalPushAddresses(context: RefBackendContext, remote: RefRemoteDesignation): Promise<string | null> {
  const owner = remote.repository === "backing" ? context : context.repository?.source ?? context;
  try {
    const addresses = [...new Set(await resolveTransport(remote.name, "push", () => readNamedTransport(owner, remote.name, "push")))];
    if (addresses.length < 2) return null;
    const { condition } = multiplePushAddresses(remote.name, addresses, owner.repository?.gitDir);
    return `${condition} Leave one push address for it, then pull state again for the command.`;
  } catch (error) {
    // an address Git can't resolve is reported where it is used
    if (error instanceof EffectiveTransportError) return null;
    throw error;
  }
}
