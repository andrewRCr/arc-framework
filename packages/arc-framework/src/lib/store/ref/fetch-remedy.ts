/** Render exact, lease-bound choices for a remote rewrite without choosing one for the caller. */

import { quoteShellArgument } from "../../release/commit-message-retry.js";
import { HistoryRefSchema, type Remedy } from "../refusal.js";
import type { RefBackendContext } from "./context.js";
import type { RefDesignation, RefRemoteDesignation } from "./designation.js";
import { EffectiveTransportError, multiplePushAddresses, readNamedTransport, resolveTransport } from "./effective-transport.js";
import { refFetchArgs, refFetchNegotiation, refFetchTarget, refPushTarget } from "./fetch-target.js";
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
  const keep = await severalPushAddresses(context, remote)
    ?? command(["push", `--force-with-lease=${ref}:${observed}`, "--", await refPushTarget(context, remote, designation), `${local}:${ref}`]);
  return { text: `Keep ours (discard the remote rewrite):\n${keep}\nTake theirs (discard this ref's local changes):\n${fetch}\n${take}`
    + merge };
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
