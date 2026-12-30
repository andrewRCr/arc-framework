/** Promotion replaces the Errand role and preserves its exact code cut. */
import { access, chmod, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { delimiter, dirname, join } from "node:path";

import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

import { expect, it, onTestFinished, vi } from "vitest";

import { localPathsEqual, nativeGitPath } from "../../src/lib/local-path-identity.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import {
  ERRAND_TIMEOUT_MS, errandRepository, markerPath, openErrand, primaryReference, resultJson, workItemUid, type ErrandRepository,
} from "../helpers/store-errand-fixture.js";
import { timeLimit } from "../helpers/time-limit.js";

async function promotionSource(repo: ErrandRepository, slug: string, isolate = false) {
  const opened = await openErrand(repo, slug, "--intent", "Retain the Errand's description", ...(isolate ? ["--isolate"] : []));
  const holder = opened.checkout;
  const source = await repo.read(primaryReference(slug));
  const description = await repo.read(recordReferences["work-item/description"](source.reference.owner));
  const sourceBranch = await repo.git(["branch", "--show-current"], holder);
  const marker = await readFile(markerPath(holder), "utf8");
  await writeFile(join(holder, "errand-work.txt"), "Original Errand work\n");
  await repo.git(["add", "errand-work.txt"], holder);
  await repo.git(["commit", "-m", "Keep Errand work"], holder);
  const cut = await repo.git(["rev-parse", "HEAD"], holder);
  return { holder, source, description, sourceBranch, marker, cut, uid: workItemUid(source), claimId: opened.subject.claimId };
}

function promote(slug: string, name: string, floor: "derivation" | "scale"): string[] {
  return ["errand", "promote", slug, "--name", name, "--type", "feat", "--floor", floor, "--class", "Light", "--json"];
}

function metaReference(name: string) {
  return recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name }));
}

it.each(["derivation", "scale"] as const)("preserves a conflicting branch and cuts the promoted %s branch at the Errand head", async floor => {
  const repo = await errandRepository();
  const slug = "promote-work";
  const name = "continued-work";
  const branch = `feat/${name}`;
  const { holder, source, description, sourceBranch, marker, cut, uid, claimId } = await promotionSource(repo, slug);
  const args = promote(slug, name, floor);
  await repo.git(["branch", branch, "main"]);
  const refs = await repo.git(["show-ref", "--heads"]);
  expect(resultJson(await repo.arc(args, holder), 1)).toMatchObject({ outcome: "refused",
    recommendedPromptText: expect.stringContaining(`target branch ${branch} already exists`) });
  expect(await repo.read(source.reference)).toEqual(source);
  expect(await repo.read(description.reference)).toEqual(description);
  await expect(repo.read(metaReference(name))).rejects.toThrow(/not-found/u);
  expect(await readFile(markerPath(holder), "utf8")).toBe(marker);
  expect(await repo.git(["branch", "--show-current"], holder)).toBe(sourceBranch);
  expect(await repo.git(["show-ref", "--heads"])).toBe(refs);

  await repo.git(["branch", "-m", branch, "preserved-target"]);
  expect(resultJson(await repo.arc(args, holder))).toMatchObject({ outcome: "applied", branch, checkoutPath: holder,
    settlement: { state: "settled", identity: "retired" } });
  const meta = await repo.read(metaReference(name));
  expect(workItemUid(meta)).toBe(uid);
  expect(meta.fields).toMatchObject({ state: floor === "derivation" ? "Planning" : "Active", promotionReceipt: `errand-v1/${slug}/${claimId}` });
  expect(meta.links?.branches).toEqual(expect.arrayContaining([
    expect.objectContaining({ ref: sourceBranch, linkedAs: "created" }),
    expect.objectContaining({ ref: branch, linkedAs: "created", excluded: [] }),
  ]));
  const retained = await repo.read(recordReferences["work-item/description"](meta.reference.owner));
  expect(retained.content).toBe(description.content);
  expect(retained.version).toBe(description.version);
  expect(await repo.git(["rev-parse", "refs/heads/preserved-target"])).toBe(repo.base);
  expect(await repo.git(["rev-parse", `refs/heads/${sourceBranch}`])).toBe(cut);
  expect(await repo.git(["rev-parse", "HEAD"], holder)).toBe(cut);
  expect(await repo.git(["branch", "--show-current"], holder)).toBe(branch);
  expect(JSON.parse(await readFile(markerPath(holder), "utf8"))).toMatchObject({ spawnedByArc: false, createdFor: { kind: "work-unit", name, uid } });
}, ERRAND_TIMEOUT_MS);

it.each(["files", "reftable"])("recovers the recorded cut after branch creation fails with %s refs", async format => {
  vi.stubEnv("GIT_DEFAULT_REF_FORMAT", format);
  onTestFinished(() => { vi.unstubAllEnvs(); });
  const repo = await errandRepository();
  expect(await repo.git(["rev-parse", "--show-ref-format"])).toBe(format);
  const slug = "interrupted-promotion";
  const name = "recovered-work";
  const branch = `feat/${name}`;
  const { holder, description, sourceBranch, marker, cut, uid, claimId } = await promotionSource(repo, slug);
  const args = promote(slug, name, "scale");
  const workRef = `refs/arc/work/${uid}`;
  const beforeRole = await repo.git(["rev-parse", workRef]);
  const blockingBranch = `${branch}/blocker`;
  // Git rejects the new ref while leaving the exact target branch absent.
  await repo.git(["branch", blockingBranch, "main"]);
  expect(resultJson(await repo.arc(args, holder), 1)).toMatchObject({ outcome: "error",
    error: { message: expect.stringContaining(`refs/heads/${blockingBranch}`) } });
  const role = await repo.read(metaReference(name));
  const roleTip = await repo.git(["rev-parse", workRef]);
  expect(roleTip).not.toBe(beforeRole);
  expect(await repo.git(["merge-base", beforeRole, roleTip])).toBe(beforeRole);
  expect(JSON.parse(await repo.git(["show", `${beforeRole}:errand-${uid}.json`]))).toMatchObject({ slug, claimId, branch: sourceBranch });
  expect(workItemUid(role)).toBe(uid);
  expect(role.fields).toMatchObject({ state: "Active", promotionReceipt: `errand-v1/${slug}/${claimId}` });
  expect(await readFile(markerPath(holder), "utf8")).toBe(marker);
  expect(await repo.git(["branch", "--show-current"], holder)).toBe(sourceBranch);
  expect(await repo.git(["rev-parse", "HEAD"], holder)).toBe(cut);
  expect(await repo.git(["branch", "--list", branch])).toBe("");
  await repo.git(["branch", "-d", blockingBranch]);

  await repo.git(["config", "arc.identity", "another-user"]);
  expect(resultJson(await repo.arc(args, holder), 1)).toMatchObject({ outcome: "refused", reason: "identity-conflict",
    recommendedPromptText: expect.stringContaining("owned by test-user") });
  expect(await repo.read(role.reference)).toEqual(role);
  expect(await readFile(markerPath(holder), "utf8")).toBe(marker);
  expect(await repo.git(["rev-parse", "HEAD"], holder)).toBe(cut);
  expect(await repo.git(["branch", "--list", branch])).toBe("");
  await repo.git(["config", "arc.identity", "test-user"]);

  await writeFile(join(holder, "errand-work.txt"), "Original Errand work\nLater source work\n");
  await repo.git(["add", "errand-work.txt"], holder);
  await repo.git(["commit", "-m", "Keep later source work separately"], holder);
  const moved = await repo.git(["rev-parse", "HEAD"], holder);
  await repo.git(["branch", branch, "main"]);
  const refs = await repo.git(["show-ref", "--heads"]);
  expect(resultJson(await repo.arc(args, holder), 1)).toMatchObject({ outcome: "refused",
    recommendedPromptText: expect.stringMatching(/branch conflict.*recorded.*repair.*retry/isu) });
  expect(await repo.read(role.reference)).toEqual(role);
  expect(await readFile(markerPath(holder), "utf8")).toBe(marker);
  expect(await repo.git(["show-ref", "--heads"])).toBe(refs);
  expect(await repo.git(["branch", "--show-current"], holder)).toBe(sourceBranch);
  await repo.git(["branch", "-m", branch, "preserved-conflict"]);

  expect(resultJson(await repo.arc(args, holder))).toMatchObject({ outcome: "applied", branch, checkoutPath: holder,
    settlement: { state: "settled", identity: "retired" } });
  expect(await repo.read(role.reference)).toEqual(role);
  expect(await repo.git(["rev-parse", workRef])).toBe(roleTip);
  const retained = await repo.read(recordReferences["work-item/description"](role.reference.owner));
  expect(retained.content).toBe(description.content);
  expect(retained.version).toBe(description.version);
  expect(await repo.git(["rev-parse", "HEAD"], holder)).toBe(cut);
  expect(await repo.git(["branch", "--show-current"], holder)).toBe(branch);
  expect(await repo.git(["rev-parse", `refs/heads/${sourceBranch}`])).toBe(moved);
  expect(await repo.git(["rev-parse", "refs/heads/preserved-conflict"])).toBe(repo.base);
  expect(JSON.parse(await readFile(markerPath(holder), "utf8"))).toMatchObject({ spawnedByArc: false, createdFor: { kind: "work-unit", name, uid } });
  expect(resultJson(await repo.arc(args, holder))).toMatchObject({ outcome: "idempotent", branch, checkoutPath: holder });

  const tasks = recordReferences["work-item/task-list"](role.reference.owner);
  await repo.put(tasks, `# Task List: ${name}\n\n### \`[ ]\` **1.1 Finish the useful change**\n\n- _Goal:_ Keep the useful change.\n\n    - \`[ ]\` **1.1.a Preserve the Errand work**\n`);
  const closed = await repo.arc(["task", "close"], holder);
  expect(closed.exitCode, closed.stdout + closed.stderr).toBe(0);
  expect(closed.stdout + closed.stderr).toContain(`Captured ${cut}.`);
  expect((await repo.read(tasks)).content).toContain("`[x]` **1.1.a Preserve the Errand work**");
  const captured = Object.values((await repo.read(role.reference)).links?.taskCaptures ?? {}).flat();
  expect(captured.map(entry => entry.sha)).toEqual([cut]);
  expect(await repo.git(["rev-parse", "HEAD"], holder)).toBe(cut);
}, ERRAND_TIMEOUT_MS);

it.each([false, true])("requires exact foreign confirmation and settles the Errand's own checkout (isolated=%s)", async isolate => {
  const repo = await errandRepository();
  const slug = "foreign-promotion";
  const name = "confirmed-work";
  const { holder, source, description, sourceBranch, marker, cut, uid, claimId } = await promotionSource(repo, slug, isolate);
  const caller = isolate ? repo.root : join(repo.root, ".arc-checkouts", "other-caller");
  if (!isolate) await repo.git(["worktree", "add", "--detach", caller, "main"]);
  const args = promote(slug, name, "derivation");
  const generation = `errand-v1/${slug}/${claimId}`;
  const refs = await repo.git(["show-ref", "--heads"]);
  const roster = await repo.git(["worktree", "list", "--porcelain"]);
  expect(resultJson(await repo.arc(args, caller), 1)).toMatchObject({ outcome: "confirmation-required", checkoutPath: holder, generation });
  expect(await repo.read(source.reference)).toEqual(source);
  expect(await readFile(markerPath(holder), "utf8")).toBe(marker);
  expect(await repo.git(["show-ref", "--heads"])).toBe(refs);
  const confirmed = [...args, "--confirm-foreign-generation", generation];

  const competing = markerPath(caller);
  await mkdir(dirname(competing), { recursive: true });
  const competingBytes = JSON.stringify({ spawnedByArc: false, spawningIdentity: "test-user", createdAt: "2026-01-01T00:00:00Z",
    createdFor: { kind: "work-unit", name, uid } });
  await writeFile(competing, competingBytes);
  expect(resultJson(await repo.arc(confirmed, caller), 1)).toMatchObject({ outcome: "refused",
    recommendedPromptText: expect.stringContaining(caller) });
  expect(await repo.read(source.reference)).toEqual(source);
  expect(await repo.read(description.reference)).toEqual(description);
  expect(await readFile(markerPath(holder), "utf8")).toBe(marker);
  expect(await readFile(competing, "utf8")).toBe(competingBytes);
  expect(await repo.git(["worktree", "list", "--porcelain"])).toBe(roster);
  expect(await repo.git(["show-ref", "--heads"])).toBe(refs);
  expect(await repo.git(["branch", "--show-current"], holder)).toBe(sourceBranch);

  await rm(competing);
  expect(resultJson(await repo.arc(confirmed, caller))).toMatchObject({ outcome: "applied", checkoutPath: holder,
    allocation: isolate ? "spawned" : "primary", branch: `feat/${name}` });
  const meta = await repo.read(metaReference(name));
  expect(workItemUid(meta)).toBe(uid);
  expect(await repo.git(["branch", "--show-current"], holder)).toBe(`feat/${name}`);
  expect(await repo.git(["rev-parse", "HEAD"], holder)).toBe(cut);
  expect(await repo.git(["rev-parse", "HEAD"], caller)).toBe(repo.base);
  expect(JSON.parse(await readFile(markerPath(holder), "utf8"))).toMatchObject({
    spawnedByArc: isolate, createdFor: { kind: "work-unit", name, uid },
  });
  await expect(access(competing)).rejects.toMatchObject({ code: "ENOENT" });
}, ERRAND_TIMEOUT_MS);

const PUBLISHED_PROMOTION_TIMEOUT_MS = timeLimit("derived332526ms");
const pullRequest = { number: 42, url: "https://github.com/test-owner/test-repo/pull/42" };
const closeArgs = ["pr", "close", "42", "--repo", "github.com/test-owner/test-repo"];

async function promotionHost(repo: ErrandRepository, branch: string, head: string) {
  const bin = join(repo.root, ".git", "fake-host");
  await mkdir(bin);
  const data = join(bin, "pulls.json");
  const pull = { ...pullRequest, state: "OPEN", headRefName: branch, headRefOid: head,
    baseRefName: "main", reviewDecision: "", isCrossRepository: false };
  await writeFile(data, JSON.stringify([pull]));
  const script = `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
const option = name => args[args.indexOf(name) + 1];
const file = ${JSON.stringify(data)};
const pulls = JSON.parse(fs.readFileSync(file, "utf8"));
if (args[0] !== "pr" || !["github.com/test-owner/test-repo", "test-owner/test-repo"].includes(option("--repo"))) throw Error(args.join(" "));
if (args[1] === "close" && args[2] === "42") {
  fs.writeFileSync(file, JSON.stringify(pulls.map(pr => pr.number === 42 ? { ...pr, state: "CLOSED" } : pr)));
} else if (args[1] === "list" && args.includes("--head") && !args.includes("--search")) {
  const keys = option("--json").split(",");
  const matches = pulls.filter(pr => pr.headRefName === option("--head")
    && (option("--state") === "all" || pr.state.toLowerCase() === option("--state")));
  process.stdout.write(JSON.stringify(matches.map(pr => Object.fromEntries(keys.map(key => [key, pr[key]])))));
} else throw Error(args.join(" "));
`;
  await writeFile(join(bin, "gh"), script);
  await chmod(join(bin, "gh"), 0o755);
  await writeFile(join(bin, "gh.cjs"), script);
  if (process.platform === "win32") {
    await writeFile(join(bin, "gh.cmd"), `@"${process.execPath}" "%~dp0gh.cjs" %*\r\n`);
  }
  await repo.git(["remote", "set-url", "origin", "https://github.com/test-owner/test-repo.git"]);
  await repo.git(["config", `url.${pathToFileURL(repo.remote).href}.insteadOf`, "https://github.com/test-owner/test-repo.git"]);
  const env = { PATH: `${bin}${delimiter}${process.env.PATH ?? ""}` };
  return {
    env,
    setPull(overrides: Partial<typeof pull>) {
      return writeFile(data, JSON.stringify([{ ...pull, ...overrides }]));
    },
    async close() {
      expect(JSON.parse(await readFile(data, "utf8"))).toEqual([pull]);
      const closed = spawnSync(process.execPath, [join(bin, "gh.cjs"), ...closeArgs],
        { encoding: "utf8" });
      expect(closed.status, closed.stderr).toBe(0);
      expect(JSON.parse(await readFile(data, "utf8"))).toEqual([{ ...pull, state: "CLOSED" }]);
    },
  };
}

it("stops a published Errand until its own pull request is closed", async () => {
  const repo = await errandRepository();
  const slug = "published-errand";
  const name = "wider-work";
  const { holder, source, sourceBranch, cut, marker } = await promotionSource(repo, slug);
  await repo.git(["push", "origin", sourceBranch], holder);
  const host = await promotionHost(repo, sourceBranch, cut);
  await repo.git(["commit", "--allow-empty", "-m", "Grow locally"], holder);
  const ahead = await repo.git(["rev-parse", "HEAD"], holder);
  const args = promote(slug, name, "scale");

  expect(resultJson(await repo.arc(args, holder, host.env), 1)).toMatchObject({
    outcome: "refused", reason: "change-request-open",
    recommendedPromptText: expect.stringContaining(`gh ${closeArgs.join(" ")}, then retry: arc ${args.join(" ")}`),
  });
  expect(await repo.read(source.reference)).toEqual(source);
  expect(await readFile(markerPath(holder), "utf8")).toBe(marker);
  expect(await repo.git(["branch", "--show-current"], holder)).toBe(sourceBranch);
  expect(await repo.git(["branch", "--list", `feat/${name}`])).toBe("");

  await host.close();
  expect(resultJson(await repo.arc(args, holder, host.env))).toMatchObject({
    outcome: "applied", branch: `feat/${name}`, closedChangeRequest: pullRequest,
    recommendedPromptText: expect.stringContaining(`#42 (${pullRequest.url}) closed without merging`),
  });
  expect(await repo.git(["rev-parse", "HEAD"], holder)).toBe(ahead);
}, PUBLISHED_PROMOTION_TIMEOUT_MS);

it("re-enters an awaiting Errand for promotion after the session closes its pull request", async () => {
  const repo = await errandRepository();
  const slug = "awaiting-errand";
  const name = "wider-awaiting-work";
  const { holder, source, sourceBranch, cut, uid } = await promotionSource(repo, slug);
  await repo.git(["push", "origin", sourceBranch], holder);
  const host = await promotionHost(repo, sourceBranch, cut);
  expect(resultJson(await repo.arc(["errand", "leave", slug, "--state", "awaiting-merge", "--json"], holder, host.env)))
    .toMatchObject({ outcome: "applied" });
  const awaiting = await repo.read(source.reference);
  expect(JSON.parse(awaiting.content)).toMatchObject({ state: "awaiting-merge" });
  expect(await repo.git(["branch", "--show-current"])).toBe("main");
  const args = promote(slug, name, "scale");
  const roster = await repo.git(["worktree", "list", "--porcelain"]);
  const refs = await repo.git(["show-ref", "--heads"]);

  expect(resultJson(await repo.arc(args, repo.root, host.env), 1)).toMatchObject({
    outcome: "refused", reason: "change-request-open",
    recommendedPromptText: expect.stringContaining(`then retry: arc ${args.join(" ")}`),
  });
  expect(await repo.read(source.reference)).toEqual(awaiting);
  expect(await repo.git(["worktree", "list", "--porcelain"])).toBe(roster);
  expect(await repo.git(["show-ref", "--heads"])).toBe(refs);
  await host.close();

  expect(resultJson(await repo.arc(["errand", "open", slug, "--json"], repo.root, host.env), 1)).toMatchObject({
    outcome: "refused", reason: "change-request-unverifiable",
  });
  expect(await repo.read(source.reference)).toEqual(awaiting);
  await repo.git(["update-ref", "-d", `refs/remotes/origin/${sourceBranch}`]);
  const tree = await repo.git(["rev-parse", `${cut}^{tree}`]);
  const ahead = await repo.git(["commit-tree", tree, "-p", cut, "-m", "Local work retained after leave"]);
  await repo.git(["branch", "-f", sourceBranch, ahead]);
  const completed = resultJson(await repo.arc(args, repo.root, host.env)) as { checkoutPath: string };
  expect(completed).toMatchObject({ outcome: "applied", branch: `feat/${name}`, closedChangeRequest: pullRequest });
  expect(await localPathsEqual(nativeGitPath(completed.checkoutPath), repo.root)).toBe(true);
  expect(await repo.git(["branch", "--show-current"])).toBe(`feat/${name}`);
  expect(await repo.git(["rev-parse", "HEAD"])).toBe(ahead);
  expect(workItemUid(await repo.read(metaReference(name)))).toBe(uid);
}, PUBLISHED_PROMOTION_TIMEOUT_MS);

it("rechecks the recorded closed pull request after an interrupted promotion role write", async () => {
  const repo = await errandRepository();
  const slug = "interrupted-published";
  const name = "recovered-published";
  const { holder, sourceBranch, cut, uid, marker } = await promotionSource(repo, slug);
  const branch = `feat/${name}`;
  await repo.git(["push", "origin", sourceBranch], holder);
  const host = await promotionHost(repo, sourceBranch, cut);
  await host.close();
  const args = promote(slug, name, "scale");
  const blocker = `${branch}/blocker`;
  await repo.git(["branch", blocker, "main"]);

  expect(resultJson(await repo.arc(args, holder, host.env), 1)).toMatchObject({
    outcome: "error", error: { message: expect.stringContaining(`refs/heads/${blocker}`) },
  });
  const role = await repo.read(metaReference(name));
  expect(workItemUid(role)).toBe(uid);
  await repo.git(["branch", "-d", blocker]);
  await repo.git(["update-ref", "-d", `refs/remotes/origin/${sourceBranch}`]);

  await host.setPull({ state: "OPEN" });
  expect(resultJson(await repo.arc(args, holder, host.env), 1)).toMatchObject({
    outcome: "refused", reason: "change-request-open",
  });
  expect(await repo.read(role.reference)).toEqual(role);
  expect(await readFile(markerPath(holder), "utf8")).toBe(marker);
  expect(await repo.git(["branch", "--list", branch])).toBe("");
  await host.setPull({ state: "OPEN", number: 99, url: "https://github.com/test-owner/test-repo/pull/99" });
  expect(resultJson(await repo.arc(args, holder, host.env), 1)).toMatchObject({
    outcome: "refused", reason: "change-request-unverifiable",
    recommendedPromptText: expect.stringContaining("recorded pull request #42"),
  });
  expect(await repo.git(["branch", "--show-current"], holder)).toBe(sourceBranch);

  await host.setPull({ state: "OPEN" });
  await host.close();
  expect(resultJson(await repo.arc(args, holder, host.env))).toMatchObject({
    outcome: "applied", branch, closedChangeRequest: pullRequest,
  });
  expect(await repo.read(role.reference)).toEqual(role);
  expect(await repo.git(["rev-parse", "HEAD"], holder)).toBe(cut);
}, PUBLISHED_PROMOTION_TIMEOUT_MS);

it("finishes an interrupted promotion when its recorded pull request subsequently merges", async () => {
  const repo = await errandRepository();
  const slug = "merged-after-promotion";
  const name = "recovered-after-merge";
  const { holder, sourceBranch, cut, uid } = await promotionSource(repo, slug);
  const branch = `feat/${name}`;
  await repo.git(["push", "origin", sourceBranch], holder);
  const host = await promotionHost(repo, sourceBranch, cut);
  await host.close();
  const args = promote(slug, name, "scale");
  const blocker = `${branch}/blocker`;
  await repo.git(["branch", blocker, "main"]);
  expect(resultJson(await repo.arc(args, holder, host.env), 1)).toMatchObject({
    outcome: "error", error: { message: expect.stringContaining(`refs/heads/${blocker}`) },
  });
  const role = await repo.read(metaReference(name));
  expect(workItemUid(role)).toBe(uid);
  await repo.git(["branch", "-d", blocker]);
  await host.setPull({ state: "OPEN" });
  await repo.git(["push", "origin", `${sourceBranch}:main`], holder);
  await host.setPull({ state: "MERGED" });

  expect(resultJson(await repo.arc(args, holder, host.env))).toMatchObject({
    outcome: "applied", branch, closedChangeRequest: pullRequest,
  });
  expect(await repo.read(role.reference)).toEqual(role);
  expect(await repo.git(["branch", "--show-current"], holder)).toBe(branch);
  expect(await repo.git(["rev-parse", "HEAD"], holder)).toBe(cut);
}, PUBLISHED_PROMOTION_TIMEOUT_MS);

it("requires a closed pull request's missing and diverged head to be fetched and merged", async () => {
  const repo = await errandRepository();
  const slug = "unpreserved-pull";
  const { holder, source, sourceBranch, cut, marker } = await promotionSource(repo, slug);
  await repo.git(["push", "origin", sourceBranch], holder);
  const tree = await repo.git(["rev-parse", `${cut}^{tree}`], holder);
  const remote = ["--git-dir", repo.remote, "-c", "user.name=Host", "-c", "user.email=host@example.com"];
  const hostHead = await repo.git([...remote, "commit-tree", tree, "-p", cut, "-m", "Work committed on the host"]);
  const hostBranch = `refs/heads/${sourceBranch}`;
  await repo.git([...remote, "update-ref", hostBranch, hostHead, cut]);
  const host = await promotionHost(repo, sourceBranch, hostHead);
  await host.close();
  await repo.git(["commit", "--allow-empty", "-m", "Independent local growth"], holder);
  const local = await repo.git(["rev-parse", "HEAD"], holder);
  const args = promote(slug, "preserved-pull", "scale");

  async function expectPreservationRefusal() {
    expect(resultJson(await repo.arc(args, holder, host.env), 1)).toMatchObject({
      outcome: "refused", reason: "change-request-unverifiable",
      recommendedPromptText: expect.stringContaining(`head ${hostHead} is missing or outside`),
    });
    expect(await repo.read(source.reference)).toEqual(source);
    expect(await readFile(markerPath(holder), "utf8")).toBe(marker);
    expect(await repo.git(["rev-parse", "HEAD"], holder)).toBe(local);
  }
  await expect(repo.git(["cat-file", "-e", hostHead], holder)).rejects.toThrow();
  await expectPreservationRefusal();
  await repo.git(["fetch", "origin", sourceBranch], holder);
  await expectPreservationRefusal();
  await repo.git(["merge", "--no-edit", "FETCH_HEAD"], holder);
  const merged = await repo.git(["rev-parse", "HEAD"], holder);

  expect(resultJson(await repo.arc(args, holder, host.env))).toMatchObject({
    outcome: "applied", closedChangeRequest: pullRequest,
  });
  expect(await repo.git(["rev-parse", "HEAD"], holder)).toBe(merged);
}, PUBLISHED_PROMOTION_TIMEOUT_MS);
