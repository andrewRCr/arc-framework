import { join } from "node:path";
import { ParsedMetaRecordSchema } from "../../../src/lib/active/meta-schema.js";
import { createDefaultRefStorePorts, createRefStore } from "../../../src/lib/store/index.js";
import { createProjectionEnginePorts } from "../../../src/lib/store/projection/engine-ports.js";
import { locateProjection } from "../../../src/lib/store/projection/location.js";
import { readProjectionIndex } from "../../../src/lib/store/projection/index-file.js";
import { makeGitExec } from "../integration.js";
import { PREPARED_REMOTE_PATH, type PreparedRepositoryTemplate } from "../prepared-repository.js";
import type { ProjectionTimingOwner } from "./ref-projection-timing.js";
import { success } from "./suite-tools.js";

export function timingUnitCheckout(root: string, slug: string): string {
  return join(root, ".arc-fixture", "worktrees", slug);
}

export async function publishedTimingRefs(root: string): Promise<string[]> {
  const git = makeGitExec(root);
  const [listing, identity] = await Promise.all([
    git("git", [`--git-dir=${join(root, PREPARED_REMOTE_PATH)}`, "for-each-ref", "--format=%(refname)", "refs/arc/"]),
    git("git", ["config", "--get", "arc.identity"]),
  ]);
  const person = identity.stdout.trim();
  const prefixes = ["work/", "cohort/", "archive/", "project/", `user/${person}/personal`, `user/${person}/claims`];
  const { stdout } = listing;
  const refs = stdout.trim().split("\n").filter(ref => prefixes.some(prefix => ref.startsWith(`refs/arc/${prefix}`)));
  if (refs.length === 0) throw new Error("The timing fixture published no state refs");
  return refs;
}

export async function projectionIndexVersion(cwd: string): Promise<string | null> {
  const location = await locateProjection(cwd, createProjectionEnginePorts(cwd));
  const read = await readProjectionIndex(location, true, { groups: [] });
  if (read.kind !== "index") throw new Error(`projection index at ${cwd} is ${read.kind}`);
  return read.index.state;
}

export async function seededProjectionWindow(template: PreparedRepositoryTemplate, current: ProjectionTimingOwner) {
  const checkoutRoot = template.root;
  const store = createRefStore(createDefaultRefStorePorts({ checkoutRoot, backingRepository: async () => null }));
  const record = success(await store.read({ reference: current.reference }));
  const { stateAtHandoff } = ParsedMetaRecordSchema.parse(record.fields);
  const latest = success(await store.version());
  if (!stateAtHandoff || stateAtHandoff === latest) throw new Error("Expected a seeded idle projection window");
  return { from: stateAtHandoff, to: latest };
}
