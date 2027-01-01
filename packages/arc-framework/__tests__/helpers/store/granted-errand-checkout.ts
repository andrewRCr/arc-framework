/** an open Errand in a checkout of its own beside the design units of a command timing repository, with a run a person gave it */
import { join } from "node:path";
import { raiseErrandGrant, type RaiseInput } from "../../../src/lib/autonomy/raise.js";
import { writeWorktreeMarker } from "../../../src/lib/git/worktree-marker.js";
import { SlugSchema } from "../../../src/lib/kernel/index.js";
import { createDefaultRefStorePorts, createRefStore, RecordReferenceSchema, recordReferences } from "../../../src/lib/store/index.js";
import { commitAll } from "../temp-repo.js";
import { makeGitExec } from "../integration.js";
import { asked, BRANCH, CLAIM, PLAN } from "./errand-to-raise.js";
import { measureStoreCli } from "./measure-cli.js";
import { ADDRESS, configure, descriptionOf, errandRecord, put } from "./shared-errand.js";

/** where a copy of the repository has the Errand's checkout */
export const grantedErrandCheckout = (root: string): string => join(root, ".arc-fixture", "worktrees", "tidy-imports");

/** open the Errand and give it its run, and then leave its checkout settled */
export async function seedGrantedErrand(root: string, timeout: number): Promise<void> {
  const checkoutRoot = grantedErrandCheckout(root), exec = makeGitExec(checkoutRoot), identity = SlugSchema.parse("andrew");
  await makeGitExec(root)("git", ["worktree", "add", "-q", "-b", BRANCH, checkoutRoot, "main"]);
  await writeWorktreeMarker(checkoutRoot, { spawnedByArc: true, provisioning: "ready", spawningIdentity: identity, createdAt: new Date(0).toISOString(),
    createdFor: { kind: "errand", slug: SlugSchema.parse("tidy-imports"), claimId: CLAIM } });
  await configure(checkoutRoot);
  await commitAll(checkoutRoot, "Let a run be given");
  // a run is published to a repository on a host, while Git keeps to the fixture's own remote
  const remote = (await exec("git", ["config", "remote.origin.url"])).stdout.trim();
  await exec("git", ["config", "remote.origin.url", ADDRESS]);
  await exec("git", ["config", `url.${remote}.insteadOf`, ADDRESS]);

  const store = createRefStore(createDefaultRefStorePorts({ checkoutRoot, backingRepository: async () => null }));
  const { owner } = await put(store, RecordReferenceSchema.parse({ kind: "work-item/record", owner: { type: "work-item", name: "tidy-imports" } }), errandRecord("Sort the imports."), { kind: "active" });
  await put(store, recordReferences["work-item/description"](owner), descriptionOf("Sort the imports."));
  const raise = (confirm: string | null) => raiseErrandGrant({ store, checkoutRoot, exec, identity, plan: PLAN, reviewSource: null, move: false, confirm,
    now: () => new Date(), random: Math.random } satisfies RaiseInput);
  const given = await raise(asked(await raise(null)).confirmation.id);
  if (given.outcome !== "applied") throw new Error(`No run was given: ${JSON.stringify(given)}`);
  await measureStoreCli(["status", "--json"], { cwd: checkoutRoot, channels: [], timeout, warmUp: false, traceGit: false });
}
