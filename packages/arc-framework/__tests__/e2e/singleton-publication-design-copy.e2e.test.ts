/** publish a singleton with and without a committed design copy, and land it after the copy's removal */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";

import { SlugSchema } from "../../src/lib/kernel/index.js";
import { resolveWorkUnitSpecExportPath } from "../../src/lib/layout/index.js";
import { readStoredSubmissionBoundaryVersioned } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { listReviewLaunches } from "../../src/lib/store/kinds/review/launch/access.js";
import { writeMetaDesign } from "../../src/lib/store/kinds/meta/writers.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import type { ReviewLaunchDesign } from "../../src/scripts/review-gate/core/review-launch-design.js";
import { verificationTaskList } from "../fixtures/verification-task.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { makeGitExec } from "../helpers/integration.js";
import { launchSizing, localPrepareRequest } from "../helpers/review-protocol.js";
import { attestRead, installReviewScenarioHost, prepareRead, readResult, type PreparedRead } from "../helpers/review-closure-e2e.js";
import { seedProjectIdentity } from "../helpers/store/seed-store.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { cleanupTempDir, createTempRepo, git, runArc, runArcWithStdin } from "./helpers.js";
import { withResultJson } from "../helpers/review-result-reading.js";
import { timeLimit } from "../helpers/time-limit.js";

const slug = "copied-unit";
const branch = `feat/${slug}`;
const repository = "owner/repo";
const copyPath = resolveWorkUnitSpecExportPath(slug);
const spec = "# Copied unit\n\nThe reviewed design.\n";
// hosted Windows runs these about six times slower than Linux, whose slowest case takes about 9 s
const testTimeout = timeLimit("derived332526ms");

async function singleton(tracking: "absent" | "none" | "specs", layered = false) {
  const cwd = await createTempRepo("arc-singleton-copy-");
  onTestFinished(() => cleanupTempDir(cwd));
  const runGit = (...args: string[]) => git(cwd, args);
  const origin = join(cwd, ".git", "fixture-origin.git");
  const url = `https://github.com/${repository}.git`;
  await mkdir(join(cwd, ".arc", "system"), { recursive: true });
  await writeFile(join(cwd, ".arc", "system", "arc-config.yml"), "branch.base: main\narchive.cadence: manual\n"
    + `${tracking === "absent" ? "" : `storage.track_design_docs: ${tracking}\n`}review.standard_sources: [delegated-agent]\n`
    + "review.standard_max_passes: 8\n");
  await writeFile(join(cwd, ".arc", "system", "arc-checks.yml"), JSON.stringify({
    checks: { verification: { command: [process.execPath, "-e", "process.exit(0)"], inputs: ["src/**"], gate: "merge" } },
  }));
  await mkdir(join(cwd, ".arc", "user"));
  await writeFile(join(cwd, ".arc", "user", ".npmignore"), "*\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/user/*\n!.arc/user/.npmignore\n.arc/system/.internal/\n");
  await runGit("add", "-A");
  await runGit("commit", "-m", "Configure review and checks");
  await runGit("init", "--bare", "--initial-branch=main", origin);
  await runGit("remote", "add", "origin", url);
  await runGit("config", `url.${origin}.insteadOf`, url);
  await runGit("push", "origin", "main");
  await runGit("switch", "-c", branch);
  await seedProjectIdentity(cwd, SlugSchema.parse("test-user"));
  const { meta } = await seedWorkUnit(cwd, slug, {
    identity: "test-user", branch, bind: cwd,
    content: `${makeMetaFixture(slug, { owner: "test-user", branch, workClass: "Light", priority: "P2",
      design: [`spec-${slug}.md`], taskList: `tasks-${slug}.md`, lastCompleted: "verification",
      nextAction: "verification complete" })}\n## Completion Notes\n\nAdded the reviewed content.\n`,
    taskList: verificationTaskList("x").replace("## **Phase", "## Success Criteria\n\n- [x] Add the content.\n\n## **Phase"),
    records: [{ kind: "work-item/spec", content: spec }],
  });
  const { owner } = meta.reference;
  await mkdir(join(cwd, "src"));
  await writeFile(join(cwd, "src", "reviewed.ts"), "export const reviewed = true;\n");
  await runGit("add", "src/reviewed.ts");
  await runGit("commit", "-m", "Add the reviewed content");
  const host = await installReviewScenarioHost({ directory: join(cwd, ".git", "scenario-host"), origin, branch, repository, pull: 42 });
  const routing = { ...localPrepareRequest().routingFacts, reviewRisk: "sensitive" };
  const changeSet = join(cwd, ".git", "change-set.json");
  const lanes = join(cwd, ".git", "lanes.json");
  await writeFile(changeSet, JSON.stringify({ changeSetState: "known", ...routing }));
  await writeFile(lanes, JSON.stringify({ standard: { scopeMode: "whole-target" } }));
  const exec = makeGitExec(cwd);
  const { family, store } = createReviewCompositionContext({ cwd, exec, workItem: owner });
  if (family.mode !== "stored") throw new Error("Expected stored review records");
  const version = async (reference: Parameters<typeof store.read>[0]["reference"]) => lifecycleSuccess(await store.read({ reference })).version;
  if (layered) {
    const provenance = { verb: "save", lifecycleAction: "edit" } as const;
    for (const [key, content] of [["spec-prd", "# Copied unit PRD\n"], ["spec-rfc", "# Copied unit RFC\n"]] as const) {
      lifecycleSuccess(await store.write({ action: "put", reference: recordReferences["work-item/companion"](owner, key), expected: null,
        content, provenance }));
    }
    const current = lifecycleSuccess(await store.read({ reference: meta.reference }));
    lifecycleSuccess(await store.write({ action: "put", reference: meta.reference, expected: current.version, placement: { kind: "active" },
      content: writeMetaDesign(current.content, [`spec-${slug}-prd.md`, `spec-${slug}-rfc.md`]), links: current.links, provenance }));
  }
  const cli = (args: string[]) => runArc(args, cwd, { env: host.env });
  const review = (args: string[], request: unknown) => runArcWithStdin(["review", ...withResultJson(args), "-"], cwd, `${JSON.stringify(request)}\n`,
    { env: host.env });
  const launch = async () => {
    const sizing = readResult(await review(["changeset", "resolve"], { schemaVersion: 1, forLaunch: true, target: { kind: "change-set",
      baseRef: "main", diffBaseSha: await runGit("merge-base", "HEAD", "origin/main"), headSha: await runGit("rev-parse", "HEAD") } }), 0);
    return { schemaVersion: 1, ...launchSizing(sizing), purpose: "criteria-walk", criteriaReaderUnavailable: true,
      marks: [{ locus: "Success Criteria > 1", state: "[x]", evidence: "src/reviewed.ts", deviation: null }] };
  };
  const read: PreparedRead & { reviewerPayload: { design?: ReviewLaunchDesign } } =
    await prepareRead(review, { ...localPrepareRequest(), routingFacts: routing, launch: await launch() }, "complete");
  await attestRead(review, read, `clean-${slug}`);
  return { cwd, git: runGit, host, head: read.target.headSha, read,
    amend: async (content: string) => {
      const reference = recordReferences["work-item/spec"](owner);
      lifecycleSuccess(await store.write({ action: "put", reference, expected: await version(reference), content,
        provenance: { verb: "save", lifecycleAction: "edit" } }));
    },
    relaunch: async () => readResult(await review(["launch"], await launch()), 0),
    ready: async () => expect(readResult(await cli(["review", "pre-publication", slug, "--self-review", "settled",
      "--change-set", changeSet, "--lanes", lanes, "--json"]), 0)).toMatchObject({ locus: "publication-ready" }),
    refresh: async () => readResult(await cli(["review", "pre-publication", slug, "--json"]), 0),
    publish: async (code = 0) => {
      const result = readResult(await cli(["publish", slug, "--action", "open the PR", "--json"]), code);
      if (result.status !== "commit-required") return result;
      // under the default manual commit interlock the session commits the copy as printed, then runs publication again
      const { continuation, retry } = result as { continuation: { argv: string[] }; retry: { argv: string[] } };
      expect(retry.argv).toEqual(["arc", "publish", slug, "--action", "open the PR"]);
      await runGit(...continuation.argv.slice(1));
      return readResult(await cli([...retry.argv.slice(1), "--json"]), code);
    },
    checkpoint: async () => readResult(await cli(["integrate", "checkpoint", slug, "--json"]), 0),
    merge: async (handle: string) => readResult(await cli(["integrate", "merge", slug, "--checkpoint", handle, "--json"]), 0),
    open: async () => { await runGit("push", "-u", "origin", branch); await host.open(); },
    boundary: async () => (await readStoredSubmissionBoundaryVersioned(cwd, slug, { store, owner })).boundary,
    records: async () => ({ launches: await listReviewLaunches(store, owner), outcomes: await family.ports.outcomes.list() }),
  };
}

it.each(["absent", "none"] as const)("publishes the reviewed head with nothing exported when the setting is %s", async tracking => {
  const f = await singleton(tracking);
  await f.ready();
  expect(await f.publish()).toMatchObject({ status: "published", boundary: { locus: "publication-claimed", headSha: f.head } });
  expect(await f.git("rev-parse", "HEAD")).toBe(f.head);
  expect(await f.git("status", "--porcelain", "--untracked-files=all")).toBe("");
  await expect(readFile(join(f.cwd, copyPath), "utf8")).rejects.toMatchObject({ code: "ENOENT" });
}, testTimeout);

it("commits the design copy on the reviewed head under specs, claims that head, and lands after the copy's removal", async () => {
  const f = await singleton("specs");
  expect(f.read.reviewerPayload.design).toEqual([{ part: "spec", version: expect.any(String), content: spec }]);
  await f.ready();
  const reviewed = await f.records();
  const published = await f.publish();
  const head = await f.git("rev-parse", "HEAD");
  expect(published, JSON.stringify(published)).toMatchObject({ status: "published",
    boundary: { locus: "publication-claimed", headSha: head },
    mergeGate: { state: "passed", tree: await f.git("rev-parse", `${head}^{tree}`) } });
  expect(await f.git("rev-list", "--parents", "-n", "1", head)).toBe(`${head} ${f.head}`);
  expect(await f.git("diff", "--name-only", f.head, head)).toBe(copyPath);
  expect(await readFile(join(f.cwd, copyPath), "utf8")).toBe(spec);
  expect(await f.boundary()).toMatchObject({ locus: "publication-claimed", headSha: head });
  await f.open();
  expect(await f.publish()).toMatchObject({ status: "unchanged", boundary: { headSha: head } });
  expect(await f.git("rev-parse", "HEAD")).toBe(head);

  await f.git("rm", "--quiet", "--", copyPath);
  await f.git("commit", "-m", "Remove the design copy");
  const removed = await f.git("rev-parse", "HEAD");
  await f.git("push", "origin", branch);
  const stale = await f.checkpoint();
  expect(stale, JSON.stringify(stale)).toMatchObject({ state: "publication-required",
    remedy: { argv: ["arc", "review", "pre-publication", slug] } });
  expect(await f.refresh()).toMatchObject({ locus: "publication-claimed", headSha: removed,
    closure: { blockers: [], comparison: { kind: "carries" } } });
  const ready = await f.checkpoint();
  expect(ready, JSON.stringify(ready)).toMatchObject({ state: "ready", payload: { approvedHead: removed,
    closure: { blockers: [] }, mergeGate: { state: "passed", tree: await f.git("rev-parse", `${removed}^{tree}`) } } });
  expect(await f.merge(ready.payload.checkpointHandle)).toMatchObject({ state: "merged" });
  expect(await f.records()).toEqual(reviewed);
}, testTimeout);

it("commits a layered design's PRD and RFC as one copy under specs", async () => {
  const f = await singleton("specs", true);
  expect(f.read.reviewerPayload.design).toEqual([{ part: "prd", version: expect.any(String), content: "# Copied unit PRD\n" },
    { part: "rfc", version: expect.any(String), content: "# Copied unit RFC\n" }]);
  await f.ready();
  expect(await f.publish()).toMatchObject({ status: "published" });
  expect(await f.git("diff", "--name-only", f.head, "HEAD")).toBe(copyPath);
  expect(await readFile(join(f.cwd, copyPath), "utf8")).toBe("# Copied unit PRD\n\n# Copied unit RFC\n");
}, testTimeout);

it("refuses a design changed since its launch, then copies the design a new launch binds", async () => {
  const f = await singleton("specs");
  await f.ready();
  await f.amend("# Copied unit\n\nThe amended design.\n");
  const refused = await f.publish(1);
  expect(JSON.stringify(refused)).toMatch(/spec-copied-unit\.md changed after the launch bound version/u);
  expect(JSON.stringify(refused)).toContain("record a criteria-walk launch, which binds the design as it stands");
  expect(await f.git("rev-parse", "HEAD")).toBe(f.head);
  expect(await f.boundary()).toMatchObject({ locus: "publication-ready", headSha: f.head });
  expect(await f.relaunch()).toMatchObject({ state: "recorded" });
  await f.ready();
  expect(await f.publish()).toMatchObject({ status: "published" });
  expect(await readFile(join(f.cwd, copyPath), "utf8")).toBe("# Copied unit\n\nThe amended design.\n");
}, testTimeout);

it("completes a publication whose matching copy waits unstaged in the checkout", async () => {
  const f = await singleton("specs");
  await f.ready();
  await mkdir(join(f.cwd, copyPath, ".."), { recursive: true });
  await writeFile(join(f.cwd, copyPath), spec);
  expect(await f.publish()).toMatchObject({ status: "published" });
  const head = await f.git("rev-parse", "HEAD");
  expect(await f.git("diff", "--name-only", f.head, head)).toBe(copyPath);
  expect(await f.git("status", "--porcelain", "--untracked-files=all")).toBe("");
}, testTimeout);

it("completes a publication interrupted after the copy's commit, at that commit", async () => {
  const f = await singleton("specs");
  await f.ready();
  await mkdir(join(f.cwd, copyPath, ".."), { recursive: true });
  await writeFile(join(f.cwd, copyPath), spec);
  await f.git("add", "--", copyPath);
  await f.git("commit", "-m", "Add the design copy");
  const copied = await f.git("rev-parse", "HEAD");
  expect(await f.publish()).toMatchObject({ status: "published", boundary: { headSha: copied } });
  expect(await f.git("rev-parse", "HEAD")).toBe(copied);
}, testTimeout);

it("refuses a staged change beyond the copy, then publishes once it is set aside", async () => {
  const f = await singleton("specs");
  await f.ready();
  await writeFile(join(f.cwd, "src", "unreviewed.ts"), "export const unreviewed = true;\n");
  await f.git("add", "--", "src/unreviewed.ts");
  const refused = await f.publish(1);
  expect(refused, JSON.stringify(refused)).toMatchObject({ status: "rejected",
    reason: "The index holds staged changes beyond the design copy: src/unreviewed.ts.",
    remedy: { argv: ["git", "stash", "push", "--staged", "--message", `set aside before publishing ${slug}`] } });
  expect(await f.git("rev-parse", "HEAD")).toBe(f.head);
  expect(await f.boundary()).toMatchObject({ locus: "publication-ready", headSha: f.head });
  await f.git(...(refused.remedy.argv as string[]).slice(1));
  expect(await f.publish()).toMatchObject({ status: "published" });
  expect(await f.git("diff", "--name-only", f.head, "HEAD")).toBe(copyPath);
  expect(await f.git("status", "--porcelain", "--untracked-files=all")).toBe("");
  expect(await f.git("stash", "list")).toContain(`set aside before publishing ${slug}`);
}, testTimeout);
