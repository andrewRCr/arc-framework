/** other work in flight in a run's own clone: each item with its record, its branch and, where asked for, its checkout */
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Client } from "./run-errand.js";
import { errandRecord } from "./shared-errand.js";
import { success } from "./suite-tools.js";
import { ensureWorktreeMarkerIgnored, nodeWorktreeMarkerIgnoreFs, writeWorktreeMarker } from "../../../src/lib/git/worktree-marker.js";
import { ArchiveQuarterSchema } from "../../../src/lib/kernel/index.js";
import { RecordReferenceSchema, type RecordReference, type WritePlacement } from "../../../src/lib/store/index.js";
import { makeMetaFixture } from "../meta-fixture.js";

const provenance = { verb: "user", lifecycleAction: "save" };
/** write files below a folder, each with new content */
export async function edit(folder: string, ...paths: readonly string[]): Promise<void> {
  for (const path of paths) { await mkdir(dirname(join(folder, path)), { recursive: true }); await writeFile(join(folder, path), `${randomUUID()}\n`); }
}
/** commit files to the branch that a checkout is on, and give the head that leaves */
export async function commitFiles({ exec }: Pick<Client, "exec">, folder: string, ...paths: readonly string[]): Promise<string> {
  await edit(folder, ...paths);
  await exec("git", ["add", "--", ...paths], { cwd: folder });
  await exec("git", ["-c", "user.name=a", "-c", "user.email=a@example.com", "commit", "-q", "-m", "change"], { cwd: folder });
  return (await exec("git", ["rev-parse", "HEAD"], { cwd: folder })).stdout.trim();
}

/** give the clone its project identity, without which no branch can be matched to its record, and a way to put work beside the run */
export async function workBeside(client: Client) {
  const { root, exec, store } = client, project = randomUUID();
  const write = async (reference: RecordReference, content: string, placement?: WritePlacement, branch?: string): Promise<RecordReference> => {
    const before = await store.read({ reference });
    return success(await store.write({ action: "put", reference, content, provenance, expected: before.status === "ok" ? before.result.version : null, ...placement === undefined ? {} : { placement },
      ...branch === undefined ? {} : { links: { branches: [{ repository: project, ref: branch, linkedAs: "created", excluded: [] }] } } })).reference;
  };
  await write(RecordReferenceSchema.parse({ kind: "project-registry/identity", owner: { type: "project", name: "project", uid: project } }), JSON.stringify({ projectId: project }));
  /** a branch that leaves the base with the files given, held nowhere */
  const branch = async (name: string, ...files: string[]): Promise<void> => {
    const path = join(root, "..", `writer-${randomUUID()}`);
    await exec("git", ["worktree", "add", "-q", "-b", name, path, "main"]);
    if (files.length > 0) await commitFiles(client, path, ...files);
    await exec("git", ["worktree", "remove", "--force", path]);
  };
  /** an Errand in flight, whose branch has the files given. without them it names a branch that this clone does not hold */
  const errand = async (slug: string, { owner = "bob", files }: { owner?: string; files?: readonly string[] } = {}) => {
    const claimId = randomUUID().replaceAll("-", ""), name = `chore/${slug}`, content = errandRecord("Other work.", { slug, claimId, branch: name, owner });
    const reference = await write(RecordReferenceSchema.parse({ kind: "work-item/record", owner: { type: "work-item", name: slug, uid: randomUUID() } }), content, { kind: "active" }, name);
    if (files !== undefined) await branch(name, ...files);
    return { reference,
      /** hold the branch in a checkout of its own, as an open does */
      hold: async (): Promise<string> => {
        const path = join(root, "..", slug);
        await exec("git", ["worktree", "add", "-q", path, name]);
        await ensureWorktreeMarkerIgnored(path, exec, nodeWorktreeMarkerIgnoreFs);
        await writeWorktreeMarker(path, { spawnedByArc: true, spawningIdentity: "andrew", createdAt: "2026-12-23T00:00:00Z", createdFor: { kind: "errand", slug, claimId }, provisioning: "ready" } as Parameters<typeof writeWorktreeMarker>[1]);
        return path;
      },
      finish: async (): Promise<void> => {
        await write(reference, content, { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") });
        await exec("git", ["branch", "-D", name]);
      } };
  };
  /** a design unit that waits in the backlog, with a branch */
  const parked = async (slug: string, ...files: string[]): Promise<void> => {
    await write(RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name: slug } }), makeMetaFixture(slug, { state: "Planning", currentWorkflow: null }), { kind: "backlog", commitment: "planned" }, `feat/${slug}`);
    await branch(`feat/${slug}`, ...files);
  };
  return { branch, errand, parked };
}
