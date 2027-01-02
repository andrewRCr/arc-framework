/** an Errand started from an inbox entry in a real store, its run, and each command that ends it as the command line runs it */
import { mkdir, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { expect, vi } from "vitest";
import { wholeGrant } from "../../fixtures/autonomy-grant.js";
import { ENTRIES, withEntry } from "../../fixtures/autonomy-log.js";
import { entry } from "../inbox-harness.js";
import { createInboxRaceHarness } from "../inbox-race.js";
import { addBareRemote } from "../integration.js";
import { repairCli, repairCliFixture } from "../repair-cli.js";
import { CLONE_IDS, giveId, put } from "./shared-errand.js";
import { success } from "./suite-tools.js";
import { closeMergedErrandGeneration } from "../../../src/handlers/errand-merge-close.js";
import { SlugSchema } from "../../../src/lib/kernel/index.js";
import type { Store } from "../../../src/lib/store/contract.js";
import { recordReferences, type RecordReference } from "../../../src/lib/store/identity.js";
import { readAutonomyGrant, writeAutonomyGrant, type AutonomyGrant } from "../../../src/lib/store/kinds/autonomy/index.js";
import { parseAutonomyLog, type AutonomyEntry } from "../../../src/lib/store/kinds/autonomy-log/index.js";
import { ReviewCommandReads } from "../../../src/scripts/review-gate/runtime/command-reads.js";

/** the Errand's slug, and the project inbox's entry it was started from */
export const SLUG = "tidy-imports", CAPTURE = "12345678";
/** the entry that gives the run, which is also the grant's generation */
export const GIVEN = "00000001";
/** the change request that the host knows */
export const PULL_REQUEST = 42;
const ADDRESS = "https://github.com/owner/repo.git", IDENTITY = "test-user";

/** the Errand, open in the primary checkout of a repository on GitHub. it has no grant and no log yet */
export async function errandToEnd() {
  const f = await repairCliFixture("full"), h = await createInboxRaceHarness(), { store } = h.context;
  await addBareRemote(f.cwd);
  await h.inbox("project", entry(CAPTURE, "Tidy imports"));
  const arc = (args: readonly string[], options: { store?: Store; stdin?: string } = {}) => repairCli(f, args, { store, ...options });
  const opened = await arc(["errand", "open", SLUG, "--from-inbox", `project:${CAPTURE}`, "--json"]);
  expect(opened, opened.stdout + opened.stderr).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  const git = async (...args: string[]): Promise<string> => (await f.exec("git", args)).stdout.trim();
  const origin = await git("config", "--get", "remote.origin.url");
  await git("config", `url.${origin}.insteadOf`, ADDRESS);
  await git("config", "remote.origin.url", ADDRESS);
  await giveId(f.cwd, CLONE_IDS[0], IDENTITY);

  const { reference: primary } = success(await store.lookup({ kind: "slug", slug: SlugSchema.parse(SLUG) })), { owner } = primary;
  const { claimId, branch } = JSON.parse(success(await store.read({ reference: primary })).content) as { claimId: string; branch: string };
  const grant = recordReferences["work-item/autonomy-grant"](owner), log = recordReferences["work-item/autonomy-log"](owner);
  const read = async (reference: RecordReference) => {
    const found = await store.read({ reference });
    return found.status === "ok" ? found.result : null;
  };
  const text = async (): Promise<string | null> => (await read(log))?.content ?? null;
  const add = async (id: string, added: AutonomyEntry): Promise<void> => { await put(store, log, withEntry(await text(), id, added)); };
  /** both records as they are stored, to see that nothing was written */
  const stored = async () => Promise.all([grant, log].map(async reference => {
    const found = await read(reference);
    return found === null ? null : { content: found.content, version: found.version, conflicts: found.conflicts };
  }));
  const give = async (changes: Record<string, unknown> = {}): Promise<AutonomyGrant> => {
    if (owner.type === "person") throw new Error("The Errand's record has a person for its owner");
    const given = wholeGrant({ subject: { kind: "errand", slug: SLUG, uid: owner.uid, claimId }, clone: CLONE_IDS[0], generation: GIVEN, ...changes });
    await put(store, grant, writeAutonomyGrant(given));
    await add(given.generation, { ...ENTRIES.given, grant: given.id });
    return given;
  };
  const storedGrant = async () => readAutonomyGrant((await read(grant))?.content ?? "");
  const entries = async () => parseAutonomyLog(await text()).entries;
  /** whether the Errand's claim is retired */
  const retired = async (): Promise<boolean> => (await read(primary))?.placement?.kind === "completed";

  /** commit a change to the Errand's branch and push it */
  const work = async (): Promise<string> => {
    await writeFile(join(f.cwd, "sorted.txt"), "Sorted\n");
    await git("add", "sorted.txt");
    await git("commit", "-q", "-m", "Sort each import");
    await git("push", "-q", "origin", branch);
    return git("rev-parse", "HEAD");
  };
  /** land a pushed head on the base branch, as the host does, and have the host say so */
  const land = async (head: string): Promise<string> => {
    const landing = await git("commit-tree", await git("rev-parse", `${head}^{tree}`), "-p", "main", "-p", head, "-m", "Merge the Errand");
    await git("push", "-q", "origin", `${landing}:refs/heads/main`);
    await answerAsHost([{ number: PULL_REQUEST, state: "MERGED", baseRefName: "main", headRefName: branch, headRefOid: head, reviewDecision: "APPROVED", mergeCommit: { oid: landing } }]);
    return landing;
  };
  const answerAsHost = async (pulls: readonly unknown[]): Promise<void> => {
    const bin = join(f.cwd, ".git/host"), script = `#!/usr/bin/env node\nconsole.log(${JSON.stringify(JSON.stringify(pulls))});\n`;
    await mkdir(bin, { recursive: true });
    await writeFile(join(bin, "gh"), script, { mode: 0o755 });
    // Windows runs no file by its first line, and would go on to the host's real command
    await writeFile(join(bin, "gh.cjs"), script);
    if (process.platform === "win32") await writeFile(join(bin, "gh.cmd"), `@"${process.execPath}" "%~dp0gh.cjs" %*\r\n`);
    vi.stubEnv("PATH", `${bin}${delimiter}${process.env.PATH ?? ""}`);
  };
  /** close the Errand as `arc errand merge` does once the host has confirmed its landing */
  const closeMerged = async (head: string, mergeCommitSha: string, from: Store = store) => {
    const command = new ReviewCommandReads(f.exec), reads = command.forCheckout(f.cwd, { store: from });
    return command.run(() => closeMergedErrandGeneration(reads, f.cwd, IDENTITY, { slug: SlugSchema.parse(SLUG), claimId, branch, generation: `errand-v1/${SLUG}/${claimId}` },
      { target: { repository: "owner/repo", pullRequest: PULL_REQUEST, baseRef: "main", headRef: branch, headSha: head }, mergeCommitSha }));
  };
  return { f, h, store, arc, git, owner, primary, claimId, branch, grant, log, text, add, give, stored, storedGrant, entries, retired, work, land, answerAsHost, closeMerged };
}
/** what `errandToEnd` gives */
export type ErrandToEnd = Awaited<ReturnType<typeof errandToEnd>>;

/** what a command told the session, where it did what it was asked */
export function toldBy(ran: Awaited<ReturnType<ErrandToEnd["arc"]>>): string {
  expect(ran.exitCode, ran.stdout + ran.stderr).toBe(0);
  return (ran.result as { recommendedPromptText: string }).recommendedPromptText;
}
