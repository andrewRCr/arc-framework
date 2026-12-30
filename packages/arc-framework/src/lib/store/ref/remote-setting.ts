/** Explicit remote settings preserve one state publisher and the layout it owns. */

import type { Store } from "../contract.js";
import type { StoreCommandResult, StoreRemoteResult, StoreRemoteView } from "../commands.js";
import type { RefBackendContext } from "./context.js";
import type { Remedy } from "../refusal.js";
import { displayRemoteAddress } from "../remote-address.js";
import { quoteShellArgument } from "../../release/commit-message-retry.js";
import { ambiguousDesignation, readRefDesignation, statePublisher, type RefDesignation } from "./designation.js";
import { readRefRepository, restartOnVanishedStore } from "./repository.js";
import { designatedStoreLayout } from "./layout-state.js";
import { moveRefLayout } from "./migrate-layout.js";
import type { LayoutSetting, StoreLayout } from "./migrate-record.js";
import { checkRemoteProject } from "./remote-project.js";
import { setRefBacking } from "./remote-backing.js";
import type { PersonalMoveAuthority } from "../personal-move.js";

/** Read the physical layout and clone-local roles without creating or moving state. */
export async function remoteView(context: RefBackendContext): Promise<StoreRemoteView> {
  return restartOnVanishedStore(context, async (repository) => {
    const designation = await readRefDesignation(context);
    const publisher = statePublisher(designation), pointer = publisher ? await context.backingRepository() : null;
    return { layout: repository.repository?.gitDir ? "separate" : "default",
      remotes: [...designation.codeRemotes, ...designation.backing ? [designation.backing] : []]
        .map(remote => ({ ...remote, url: displayRemoteAddress(remote.url) })),
      ...publisher && pointer && pointer !== publisher.url
        ? { pointerMismatch: { remote: publisher.name, repository: publisher.repository, pointer: displayRemoteAddress(pointer) } } : {} };
  });
}

/** Apply one validated setting after the caller finishes any recorded move. */
export async function applyRefRemoteSetting(context: RefBackendContext, store: Store, setting: LayoutSetting, ownState?: boolean, personal?: PersonalMoveAuthority): Promise<StoreRemoteResult> {
  const designation = await readRefDesignation(context);
  if (setting.remote === "backing") {
    const applied = await setRefBacking(context, store, designation, setting.role, personal);
    return applied.status === "refused" ? applied : { status: "ok", result: { ...await remoteView(context),
      ...applied.result ? { report: applied.result } : {} } };
  }
  const refused = otherPublisherRefusal(designation, setting);
  if (refused) return refused;
  return applyCodeSetting(context, store, designation, setting, ownState);
}

function otherPublisherRefusal(designation: RefDesignation, setting: LayoutSetting): Extract<StoreRemoteResult, { status: "refused" }> | undefined {
  const other = [...designation.codeRemotes, ...designation.backing ? [designation.backing] : []]
    .find(({ name, role, repository }) => name !== setting.remote && role === "push" && (name !== "backing" || repository === "backing"));
  if (setting.role === "push" && other) return { status: "refused", refusal: { code: "role-conflict", class: "recoverable",
    condition: `${other.name} is the configured state publisher.`,
    remedy: otherPushRemedy(other.repository, setting.remote) } };
}

/** an address given in place of a name can hold a password, so its remedy repeats neither it nor a command with it */
function otherPushRemedy(repository: "code" | "backing", remote: string): Remedy {
  const hidden = displayRemoteAddress(remote) !== remote, holder = hidden ? "that address" : remote;
  const operand = hidden ? "with that address" : /^[\w][\w./-]*$/u.test(remote) ? remote : quoteShellArgument(remote);
  const move = `Run arc store migrate --to ${operand} to move state and its designation.`;
  const text = repository === "code" ? move
    : `${move} If the backing repository is gone and ${holder} holds the project's state, run arc store migrate --leave-source --to ${operand}.`;
  return hidden ? { text } : { text, argv: ["arc", "store", "migrate", "--to", remote] };
}

async function applyCodeSetting(context: RefBackendContext, store: Store, designation: RefDesignation,
  setting: LayoutSetting, ownState?: boolean): Promise<StoreRemoteResult> {
  const codeRemotes = designation.codeRemotes.filter(({ name }) => name !== "backing");
  const remote = codeRemotes.find(({ name }) => name === setting.remote);
  if (!remote) return remoteRefusal("request-invalid", `Remote ${displayRemoteAddress(setting.remote)} is not configured.`);
  const pointer = setting.role === "push" ? await context.backingRepository() : null;
  if (pointer && !ownState) return { status: "confirmation-needed", repository: pointer,
    condition: `Publish this clone's project state on ${setting.remote} instead of ${pointer}? This includes project state pulled from that repository.`,
    remedy: { text: `Use arc store remote backing push to keep publishing to ${pointer}, or arc store remote ${setting.remote} push --own-state to choose ${setting.remote} for this clone's project state.`,
      argv: ["arc", "store", "remote", setting.remote, "push", "--own-state"] } };
  if (setting.role === "push") {
    const refused = await checkRemoteProject(context, remote, designation);
    if (refused) return refused;
  }
  const moved = await moveDesignatedLayout(context, store, designation, setting);
  if (moved.status === "ok" && setting.role === "push" && (await readRefDesignation(context)).backing) {
    await (await readRefRepository(context)).exec("git", ["remote", "remove", "backing"]);
  }
  if (moved.status === "ok" && pointer) moved.result.notices.push({ condition: `This clone now publishes its store independently of ${pointer}.`,
    remedy: { text: `To keep ${pointer} as a read source, add it as a code repository remote under another name and run arc store remote <name> read.`,
      argv: ["git", "remote", "add", "state-source", pointer] } });
  return moved.status === "refused" ? moved : { status: "ok", result: { ...await remoteView(context), report: moved.result } };
}

/** Resolve the prospective setting before allowing any physical layout effect. */
async function moveDesignatedLayout(context: RefBackendContext, store: Store, designation: RefDesignation, setting: LayoutSetting) {
  const initial = settingLayout(designation, setting);
  if (initial.status === "refused") return initial;
  return moveRefLayout(context, store, initial.result, setting, undefined, async () => {
    const fresh = await readRefDesignation(context);
    const refused = otherPublisherRefusal(fresh, setting);
    if (refused) return refused;
    const remote = fresh.codeRemotes.find(({ name }) => name === setting.remote && name !== "backing");
    if (!remote || remote.url !== designation.codeRemotes.find(({ name }) => name === setting.remote)?.url) {
      return remoteRefusal("request-invalid", `Remote ${setting.remote} changed during designation; retry its setting.`);
    }
    return settingLayout(fresh, setting);
  });
}

function settingLayout(designation: RefDesignation, setting: LayoutSetting): StoreCommandResult<StoreLayout> {
  const backing = setting.role === "push" ? null : designation.backing;
  const remotes = designation.codeRemotes.filter(({ name }) => name !== "backing")
    .map(remote => remote.name === setting.remote ? { ...remote, role: setting.role } : remote)
    .filter(({ name, role }) => !backing || name === designation.codeRemote || role === "read");
  if (backing) remotes.push(backing);
  const next = { ...designation, backing, remotes, pushes: remotes.filter(({ role }) => role === "push") };
  const layout = designatedStoreLayout(next);
  if (layout === null) return { status: "refused" as const, refusal: { code: "role-conflict" as const, class: "recoverable" as const,
    ...ambiguousDesignation(next) } };
  return { status: "ok", result: layout };
}

function remoteRefusal(code: "unsupported" | "request-invalid", condition: string): Extract<StoreRemoteResult, { status: "refused" }> {
  return { status: "refused", refusal: { code, class: "terminal", condition,
    remedy: { text: "Correct the remote setting and retry." } } };
}
