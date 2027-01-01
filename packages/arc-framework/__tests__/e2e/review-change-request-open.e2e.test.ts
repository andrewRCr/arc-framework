/** open an Errand's and a singleton's change request through the verb each route names */
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { verificationTaskList } from "../fixtures/verification-task.js";
import { identity, seedHostedErrand, slug as errandSlug, branch as errandBranch } from "../helpers/hosted-admission-e2e.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { setupWorktreeSiblings } from "../helpers/multi-clone.js";
import { attestRead, prepareRead, readResult } from "../helpers/review-closure-e2e.js";
import { launchSizing, localPrepareRequest } from "../helpers/review-protocol.js";
import { seedProjectIdentity } from "../helpers/store/seed-store.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { git, runArcNoTty, runArcWithStdin } from "./helpers.js";
import { withResultJson } from "../helpers/review-result-reading.js";

const repository = "owner/repo";
const singletonSlug = "opened-unit";
// hosted Windows runs these about six times slower than Linux
const caseLimit = process.platform === "win32" ? 600_000 : 300_000;
const cliLimit = process.platform === "win32" ? 120_000 : 40_000;
const standardReview = { obligation: "required", reasons: ["sensitive-change-set"], count: 1, retrigger: "full-final",
  rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest };

/** a GitHub double that keeps its pull requests in a file and reads heads from the real remote */
async function installHost(bin: string, origin: string) {
  await mkdir(bin, { recursive: true });
  const pulls = join(bin, "pulls.json");
  const faults = join(bin, "faults.json");
  await writeFile(pulls, "[]");
  await writeFile(faults, "[]");
  const script = `#!/usr/bin/env node
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const args = process.argv.slice(2);
const option = name => args.includes(name) ? args[args.indexOf(name) + 1] : undefined;
const pulls = JSON.parse(fs.readFileSync(${JSON.stringify(pulls)}, "utf8"));
const faults = JSON.parse(fs.readFileSync(${JSON.stringify(faults)}, "utf8"));
const save = () => fs.writeFileSync(${JSON.stringify(pulls)}, JSON.stringify(pulls));
const tip = ref => { try { return execFileSync("git", ["--git-dir", ${JSON.stringify(origin)}, "rev-parse", "--verify", "refs/heads/" + ref],
  { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return null; } };
const live = pull => pull.state === "OPEN" ? { ...pull, headRefOid: tip(pull.headRefName) ?? pull.headRefOid } : pull;
const pick = (pull, keys) => Object.fromEntries(keys.map(key => [key, live(pull)[key]]));
const find = () => {
  const pull = pulls.find(entry => entry.number === Number(args.slice(2).find(value => /^[0-9]+$/.test(value))));
  if (!pull) process.exit(1);
  return pull;
};
if (faults.includes("down")) { console.error("HTTP 503: Service Unavailable (https://api.github.com/graphql)"); process.exit(1); }
if (args[0] === "pr" && option("--repo") === undefined && ["view", "close", "ready"].includes(args[1])) {
  // reopen names the request by its branch, as gh resolves it from the checkout's repository
  const pull = pulls.filter(entry => entry.headRefName === args[2]).at(-1);
  if (!pull) { console.error("no pull requests found for branch " + args[2]); process.exit(1); }
  if (args[1] === "view") console.log(JSON.stringify(pick(pull, option("--json").split(","))));
  else if (args[1] === "close" && faults.includes("close-lost")) { console.error("connection reset by peer"); process.exit(1); }
  else if (args[1] === "close") { pull.state = "CLOSED"; save(); }
  else if (args.includes("--undo")) { pull.isDraft = true; save(); }
  else { console.error("Unexpected gh arguments:", ...args); process.exit(1); }
  process.exit(0);
}
if (args[0] !== "pr" || option("--repo") !== ${JSON.stringify(repository)}) {
  console.error("Unexpected gh arguments:", ...args); process.exit(1);
}
if (args[1] === "list") {
  const keys = option("--json").split(",");
  const matches = pulls.map(live).filter(pull => option("--head") !== undefined ? pull.headRefName === option("--head")
    : pull.headRefOid === option("--search"));
  console.log(JSON.stringify(matches.map(pull => pick(pull, keys))));
} else if (args[1] === "create") {
  const head = tip(option("--head"));
  if (head === null) { console.error("head branch not found"); process.exit(1); }
  const number = 42 + pulls.length;
  pulls.push({ number, url: "https://github.com/${repository}/pull/" + number, state: "OPEN", baseRefName: option("--base"),
    headRefName: option("--head"), headRefOid: head, isDraft: args.includes("--draft"), title: option("--title"),
    body: fs.readFileSync(option("--body-file"), "utf8") });
  save();
  console.log("https://github.com/${repository}/pull/" + number);
} else if (args[1] === "reopen") {
  find().state = "OPEN"; save();
} else if (args[1] === "ready" && args.includes("--undo")) {
  if (faults.includes("convert")) { console.error("GraphQL: conversion refused"); process.exit(1); }
  find().isDraft = true; save();
} else if (args[1] === "ready") {
  if (faults.includes("ready")) { console.error("GraphQL: ready for review refused"); process.exit(1); }
  find().isDraft = false; save();
} else if (args[1] === "view") {
  console.log(JSON.stringify(pick(find(), option("--json").split(","))));
} else { console.error("Unexpected gh arguments:", ...args); process.exit(1); }
`;
  await writeFile(join(bin, "gh"), script, { mode: 0o755 });
  await writeFile(join(bin, "gh.cjs"), script);
  if (process.platform === "win32") await writeFile(join(bin, "gh.cmd"), `@"${process.execPath}" "%~dp0gh.cjs" %*\r\n`);
  return {
    env: { PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`, GIT_TERMINAL_PROMPT: "0", FORCE_COLOR: undefined },
    pulls: async () => JSON.parse(await readFile(pulls, "utf8")) as {
      number: number; state: string; isDraft: boolean; title: string; body: string;
    }[],
    /** close a request that its lock release had already marked ready */
    closeReady: async (number: number) => {
      const all = JSON.parse(await readFile(pulls, "utf8")) as { number: number; state: string }[];
      await writeFile(pulls, JSON.stringify(all.map(pull => pull.number === number ? { ...pull, state: "CLOSED", isDraft: false } : pull)));
    },
    fault: (names: string[]) => writeFile(faults, JSON.stringify(names)),
    gh: (argv: readonly string[]) => execFileSync(process.execPath, [join(bin, "gh.cjs"), ...argv], { encoding: "utf8" }),
  };
}

async function checkout(kind: "errand" | "singleton", lock = "none", settings = "") {
  const slug = kind === "errand" ? errandSlug : singletonSlug;
  const branch = kind === "errand" ? errandBranch : `feat/${slug}`;
  const { sibling: cwd, primary, origin, cleanup } = await setupWorktreeSiblings({ siblingBranch: branch });
  onTestFinished(cleanup);
  const run = (...args: string[]) => git(cwd, args);
  const system = join(cwd, ".arc", "system");
  await mkdir(system, { recursive: true });
  await mkdir(join(cwd, ".arc", "user"));
  await writeFile(join(cwd, ".arc", "user", ".npmignore"), "*\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n.arc/user/*\n!.arc/user/.npmignore\n");
  await writeFile(join(system, "arc-config.yml"), "branch.base: main\narchive.cadence: manual\nbranch.protection: full\n"
    + `storage.track_design_docs: none\nreview.standard_sources: [delegated-agent]\nreview.standard_max_passes: 8\nmerge.lock: ${lock}\n${settings}`);
  await writeFile(join(system, "arc-checks.yml"), JSON.stringify({
    checks: { verification: { command: [process.execPath, "-e", "process.exit(0)"], inputs: ["src/**"], gate: "merge" } },
  }));
  await run("config", "arc.identity", identity);
  await run("config", `url.${origin}.insteadOf`, `https://github.com/${repository}.git`);
  await run("remote", "set-url", "origin", `https://github.com/${repository}.git`);
  await run("add", ".");
  await run("commit", "-m", "Configure the review");
  await run("push", "origin", "HEAD:main");
  await run("fetch", "origin", "main");
  const base = await run("rev-parse", "origin/main");
  await mkdir(join(cwd, "src"));
  await writeFile(join(cwd, "src", "change.ts"), "export const reviewed = true;\n");
  await run("add", "src/change.ts");
  await run("commit", "-m", "Add the reviewed contribution");
  const head = await run("rev-parse", "HEAD");
  const location = join(primary, ".git", "opening-host");
  const host = await installHost(location, origin);
  const title = join(location, "title.txt");
  const body = join(location, "body.txt");
  const cli = (args: string[], input?: unknown) => {
    const options = { timeout: cliLimit, env: host.env };
    const argv = ["--skip-projection", ...withResultJson(args)];
    return input === undefined ? runArcNoTty(argv, cwd, options) : runArcWithStdin(argv, cwd, JSON.stringify(input), options);
  };
  /** run a remedy or continuation as named, with the composed files in place of the placeholders */
  const follow = (remedy: { argv: string[]; stdin?: unknown }) => {
    expect(remedy.argv[0]).toBe("arc");
    return cli(remedy.argv.slice(1).map(value => value === "<title-file>" ? title : value === "<body-file>" ? body : value), remedy.stdin);
  };
  return { cwd, branch, slug, base, head, origin, location, host, title, body, cli, follow, run,
    remoteHead: () => git(cwd, ["ls-remote", "--heads", "origin", `refs/heads/${branch}`]) };
}

type Checkout = Awaited<ReturnType<typeof checkout>>;

async function concludeLocal(f: Checkout, marks: unknown[]) {
  const sizing = readResult(await f.cli(["review", "changeset", "resolve", "-"], {
    schemaVersion: 1, forLaunch: true, target: { kind: "change-set", baseRef: "main", diffBaseSha: f.base, headSha: f.head },
  }), 0);
  const review = (args: string[], input: unknown) => f.cli(["review", ...args, "-"], input);
  const request = localPrepareRequest();
  const pending = await prepareRead(review, { ...request, routingFacts: { ...request.routingFacts, reviewRisk: "sensitive" },
    launch: { schemaVersion: 1, ...launchSizing(sizing), purpose: "follow-up", criteriaReaderUnavailable: true, marks } }, "complete");
  await attestRead(review, pending, `clean-${f.slug}`);
}

it("refuses an Errand's change request before its push while closure is open, and opens it at the pushed head", async () => {
  const f = await checkout("errand");
  await seedHostedErrand(f.cwd);
  const request = { schemaVersion: 1, errandAct: "push", lane: "standard", frontlineActive: false, standardReview,
    completedPasses: 0, attempts: [], target: { repository, pullRequest: null, headSha: f.head } };
  const verb = ["review", "change-request", "open", "--head-ref", f.branch, "--head-sha", f.head,
    "--title-file", f.title, "--body-file", f.body];

  const missing = readResult(await f.cli([...verb, "-"], request), 1);
  expect(missing).toMatchObject({ state: "blocked", reason: "invalid-input",
    detail: expect.stringContaining(`the title file ${f.title} cannot be read`) });
  await writeFile(f.title, "Open the reviewed contribution\n");
  await writeFile(f.body, "Adds the reviewed contribution.\n");
  const unrequested = readResult(await f.cli(verb), 1);
  expect(unrequested).toMatchObject({ state: "blocked", reason: "invalid-input",
    remedy: { argv: ["arc", ...verb, "-"] } });

  const exempt = { ...request, standardReview: { ...standardReview, obligation: "exempt" } };
  const refused = readResult(await f.follow({ ...unrequested.remedy, stdin: exempt }), 1);
  expect(refused).toMatchObject({ state: "closure-open", reason: "Review closure remains open.",
    closure: { blockers: [{ kind: "code-read-owed" }] }, remedy: { argv: ["arc", ...verb, "-"], stdin: exempt } });
  expect(await f.host.pulls()).toEqual([]);
  expect(await f.remoteHead()).toBe("");

  await concludeLocal(f, []);
  const push = readResult(await f.cli(["review", "resolve", "-"], request), 0);
  expect(push).toMatchObject({ state: "act-ready", nextAction: "push", errandAct: "push",
    continuation: { argv: ["arc", "review", "change-request", "open", "--head-ref", f.branch, "--head-sha", f.head,
      "--title-file", "<title-file>", "--body-file", "<body-file>", "-"], stdin: request } });
  const owed = readResult(await f.follow(push.continuation), 0);
  expect(owed).toMatchObject({ state: "push-required", nextAction: "push",
    continuation: { argv: ["git", "push", "origin", `${f.head}:refs/heads/${f.branch}`] }, retry: { argv: ["arc", ...verb, "-"] } });
  expect(await f.host.pulls()).toEqual([]);

  const reading = () => runArcWithStdin(["--skip-projection", ...verb, "-"], f.cwd, JSON.stringify(request),
    { timeout: cliLimit, env: f.host.env });
  const exactPush = `Run: git push origin ${f.head}:refs/heads/${f.branch}`;
  const manual = await reading();
  expect(manual.exitCode, manual.stderr).toBe(0);
  expect(manual.stdout).toContain("Wait for the Owner's approval");
  expect(manual.stdout).toContain(exactPush);
  expect(manual.stdout).toContain("| arc review change-request open");
  expect(manual.stdout).toContain("Then run:");

  await f.run("config", "arc.pushInterlock", "on-workflow");
  const raw = await reading();
  expect(raw.exitCode, raw.stderr).toBe(0);
  expect(raw.stdout).toContain(exactPush);
  expect(raw.stdout).not.toContain("Owner's approval");

  await f.run("config", "arc.releaseOptedIn", "true");
  const wrapped = await reading();
  expect(wrapped.exitCode, wrapped.stderr).toBe(0);
  expect(wrapped.stdout).toContain(`Run: arc release push origin ${f.branch}`);
  expect(wrapped.stdout).toContain(`only while ${f.branch} is at ${f.head}`);
  expect(wrapped.stdout).not.toContain("Owner's approval");

  const wrapper = readResult(await f.follow(owed.retry), 0);
  const pushed = await f.follow(wrapper.continuation);
  expect(pushed.exitCode, pushed.stdout + pushed.stderr).toBe(0);
  expect(await f.remoteHead()).toBe(`${f.head}\trefs/heads/${f.branch}`);
  const moved = await f.run("commit-tree", `${f.base}^{tree}`, "-p", f.base, "-m", "Advance the base after the push");
  await f.run("push", "origin", `${moved}:main`);
  const opened = readResult(await f.follow(owed.retry), 0);
  const { errandAct: _act, ...laneRequest } = request;
  void _act;
  expect(opened).toMatchObject({ state: "open", effect: "created", draft: false,
    candidate: { number: 42, headRefName: f.branch, headRefOid: f.head, baseRefName: "main" },
    continuation: { argv: ["arc", "review", "resolve", "-"],
      stdin: { ...laneRequest, target: { repository, pullRequest: 42, headSha: f.head } } } });
  expect(opened.continuation.stdin).not.toHaveProperty("errandAct");
  expect(await f.host.pulls()).toMatchObject([{ number: 42, title: "Open the reviewed contribution", isDraft: false }]);
  expect(readResult(await f.follow(owed.retry), 0)).toMatchObject({ state: "open", effect: "reused", candidate: { number: 42 } });
  expect(await f.host.pulls()).toHaveLength(1);
}, caseLimit);

it("opens an Errand's change request where only the project's autonomy ceiling is invalid", async () => {
  const f = await checkout("errand", "none", "autonomy.ceiling: hands-off\n");
  await seedHostedErrand(f.cwd);
  await writeFile(f.title, "Open the reviewed contribution\n");
  await writeFile(f.body, "Adds the reviewed contribution.\n");
  await concludeLocal(f, []);
  await f.run("push", "origin", `${f.head}:refs/heads/${f.branch}`);
  const opened = readResult(await f.cli(["review", "change-request", "open", "--head-ref", f.branch, "--head-sha", f.head,
    "--title-file", f.title, "--body-file", f.body, "-"], { schemaVersion: 1, errandAct: "push", lane: "standard",
    frontlineActive: false, standardReview, completedPasses: 0, attempts: [],
    target: { repository, pullRequest: null, headSha: f.head } }), 0);
  expect(opened).toMatchObject({ state: "open", effect: "created", candidate: { number: 42, headRefOid: f.head } });
  expect(await f.host.pulls()).toHaveLength(1);
}, caseLimit);

async function prepareSingleton(f: Checkout, seedIdentity = true) {
  if (seedIdentity) await seedProjectIdentity(f.cwd, identity);
  await seedWorkUnit(f.cwd, f.slug, { identity, branch: f.branch, bind: f.cwd,
    content: `${makeMetaFixture(f.slug, { owner: identity, branch: f.branch, workClass: "Light", priority: "P2",
      design: [`spec-${f.slug}.md`], taskList: `tasks-${f.slug}.md`, lastCompleted: "verification",
      nextAction: "verification complete" })}\n## Completion Notes\n\nAdded reviewed content.\n`,
    taskList: verificationTaskList("x").replace("## **Phase", "## Success Criteria\n\n- [x] Add the contribution.\n\n## **Phase"),
    records: [{ kind: "work-item/spec", content: "# Opened design unit\n" }],
  });
  const changeSet = join(f.location, "change-set.json");
  const lanes = join(f.location, "lanes.json");
  await writeFile(changeSet, JSON.stringify({ changeSetState: "known", ...localPrepareRequest().routingFacts, reviewRisk: "sensitive" }));
  await writeFile(lanes, JSON.stringify({ standard: { scopeMode: "whole-target" } }));
  await f.run("config", "user.name", identity);
  await f.run("config", "--unset", "arc.identity");
  await concludeLocal(f, [{ locus: "Success Criteria > 1", state: "[x]", evidence: "src/change.ts", deviation: null }]);
  const prePublication = ["review", "pre-publication", f.slug, "--self-review", "settled", "--change-set", changeSet, "--lanes", lanes];
  expect(readResult(await f.cli(prePublication), 0)).toMatchObject({ locus: "publication-ready" });
  return prePublication;
}

async function publishSingleton(f: Checkout) {
  const prePublication = await prepareSingleton(f);
  return { prePublication, published: readResult(await f.cli(["publish", f.slug, "--action", "open the PR", "--json"]), 0) };
}

it("names a singleton's ordinary refusals and opens its request after each remedy", async () => {
  const f = await checkout("singleton");
  await writeFile(f.title, "Publish the opened unit\n");
  await writeFile(f.body, "Adds the reviewed contribution.\n");
  const verb = ["review", "change-request", "open", "--head-ref", f.branch, "--head-sha", f.head,
    "--title-file", f.title, "--body-file", f.body];
  await seedProjectIdentity(f.cwd, identity);
  expect(readResult(await f.cli(verb), 1)).toMatchObject({ state: "blocked", reason: "vehicle-unsupported",
    detail: `The checkout of ${f.branch} holds neither an Errand nor a singleton design unit.`,
    remedy: { argv: ["arc", "errand", "open", "--help"], text: expect.stringContaining("checkout of the Errand or design unit") } });

  await prepareSingleton(f, false);
  const owedPublication = readResult(await f.cli(verb), 1);
  expect(owedPublication).toMatchObject({ state: "blocked", reason: "publication-owed",
    detail: `Design unit ${f.slug} is not published at ${f.head}.`,
    remedy: { argv: ["arc", "publish", f.slug] }, retry: { argv: ["arc", ...verb] } });
  expect(await f.host.pulls()).toEqual([]);
  const publication = await f.cli(owedPublication.remedy.argv.slice(1));
  expect(publication.exitCode, publication.stdout + publication.stderr).toBe(0);
  const owedPush = readResult(await f.follow(owedPublication.retry), 0);
  expect(owedPush).toMatchObject({ state: "push-required", retry: { argv: ["arc", ...verb] } });
  await f.run(...owedPush.continuation.argv.slice(1));

  await f.host.fault(["down"]);
  const unreachable = readResult(await f.follow(owedPush.retry), 1);
  expect(unreachable).toMatchObject({ state: "blocked", reason: "host-failure", detail: expect.stringContaining("HTTP 503"),
    remedy: { argv: ["arc", ...verb] } });
  expect(await f.host.pulls()).toEqual([]);
  await f.host.fault([]);
  expect(readResult(await f.follow(unreachable.remedy), 0)).toMatchObject({ state: "open", nextAction: "review",
    effect: "created", draft: false, candidate: { number: 42, headRefOid: f.head } });
}, caseLimit);

it("opens a published singleton's draft under the lock, and reopens its closed ready request as a draft after the remedy", async () => {
  const f = await checkout("singleton", "draft");
  const { prePublication, published } = await publishSingleton(f);
  const named = ["arc", "review", "change-request", "open", "--head-ref", f.branch, "--head-sha", f.head,
    "--title-file", "<title-file>", "--body-file", "<body-file>"];
  expect(published).toMatchObject({ status: "published", continuation: { argv: named } });
  await writeFile(f.title, "Publish the opened unit\n");
  await writeFile(f.body, "Adds the reviewed contribution.\n");
  const owed = readResult(await f.follow(published.continuation), 0);
  expect(owed).toMatchObject({ state: "push-required",
    continuation: { argv: ["git", "push", "origin", `${f.head}:refs/heads/${f.branch}`] } });
  await f.run(...owed.continuation.argv.slice(1));
  const targetRef = { repository, headRef: f.branch, headSha: f.head };
  const subdir = join(f.cwd, "src");
  const relativeBody = "request-body.md";
  await writeFile(join(f.cwd, relativeBody), "The root-level body must not be posted.\n");
  await writeFile(join(subdir, relativeBody), "The body checked in the invocation directory.\n");
  const fromSubdir = (owed.retry.argv as string[]).slice(1).map(value => value === f.body ? relativeBody : value);
  const opened = readResult(await runArcNoTty(["--skip-projection", ...withResultJson(fromSubdir)], subdir,
    { timeout: cliLimit, env: f.host.env }), 0);
  expect(opened).toMatchObject({ state: "open", effect: "created", draft: true,
    candidate: { number: 42 }, continuation: { argv: ["arc", "review", "status", "--target", JSON.stringify(targetRef)] } });
  expect(await f.host.pulls()).toMatchObject([{ body: "The body checked in the invocation directory.\n" }]);

  const resumed = readResult(await f.cli(prePublication), 0);
  expect(resumed).toMatchObject({ locus: "publication-claimed", continuation: { argv: named } });
  await f.host.closeReady(42);
  await f.host.fault(["convert"]);
  const stopped = readResult(await f.follow(resumed.continuation), 1);
  expect(stopped).toMatchObject({ state: "blocked", reason: "draft-unconfirmed",
    detail: expect.stringContaining(`#42 (https://github.com/${repository}/pull/42) is open and not a draft`),
    observed: { number: 42, state: "OPEN", isDraft: false },
    remedy: { argv: ["gh", "pr", "ready", "--undo", "42", "--repo", repository] } });
  await f.host.fault([]);
  f.host.gh(stopped.remedy.argv.slice(1));
  expect(readResult(await f.follow(stopped.retry), 0)).toMatchObject({ state: "open", effect: "reused", draft: true });
  expect(await f.host.pulls()).toMatchObject([{ number: 42, state: "OPEN", isDraft: true }]);
}, caseLimit);

it.each([false, true])("puts a reopened singleton's request back before people only through a new publication (kept: %s)",
  async keepPr => {
    const f = await checkout("singleton");
    const { prePublication, published } = await publishSingleton(f);
    await writeFile(f.title, "Publish the opened unit\n");
    await writeFile(f.body, "Adds the reviewed contribution.\n");
    const owed = readResult(await f.follow(published.continuation), 0);
    await f.run(...owed.continuation.argv.slice(1));
    expect(readResult(await f.follow(owed.retry), 0)).toMatchObject({ state: "open", effect: "created", draft: false });
    const reopened = await f.cli(["reopen", f.slug, ...(keepPr ? ["--keep-pr"] : [])]);
    expect(reopened.exitCode, reopened.stdout + reopened.stderr).toBe(0);
    const withdrawn = [{ number: 42, state: keepPr ? "OPEN" : "CLOSED", isDraft: keepPr }];
    expect(await f.host.pulls()).toMatchObject(withdrawn);

    // the commands the approval before the reopen ran, replayed at the head it approved
    expect(readResult(await f.cli(["publish", f.slug, "--action", "open the PR", "--json"]), 1)).toMatchObject({
      status: "rejected", remedy: { argv: ["arc", "review", "pre-publication", f.slug] } });
    const unsettled = readResult(await f.follow(owed.retry), 1);
    expect(unsettled).toMatchObject({ state: "blocked", reason: "publication-owed",
      remedy: { argv: ["arc", "review", "pre-publication", f.slug] }, retry: { argv: owed.retry.argv } });
    expect(readResult(await f.cli(prePublication), 0)).toMatchObject({ locus: "publication-ready" });
    const unpublished = readResult(await f.follow(unsettled.retry), 1);
    expect(unpublished).toMatchObject({ state: "blocked", reason: "publication-owed", remedy: { argv: ["arc", "publish", f.slug] } });
    expect(await f.host.pulls()).toMatchObject(withdrawn);

    const publication = await f.cli(unpublished.remedy.argv.slice(1));
    expect(publication.exitCode, publication.stdout + publication.stderr).toBe(0);
    expect(readResult(await f.follow(unpublished.retry), 0)).toMatchObject({ state: "open",
      effect: keepPr ? "reused" : "reopened", draft: false, candidate: { number: 42, headRefOid: f.head } });
    expect(await f.host.pulls()).toMatchObject([{ number: 42, state: "OPEN", isDraft: false }]);
  }, caseLimit);

/** publish, open the request, reopen keeping it as a draft, then publish again and return the open verb's own rerun */
async function republishKept(f: Checkout) {
  const { prePublication, published } = await publishSingleton(f);
  await writeFile(f.title, "Publish the opened unit\n");
  await writeFile(f.body, "Adds the reviewed contribution.\n");
  const owed = readResult(await f.follow(published.continuation), 0);
  await f.run(...owed.continuation.argv.slice(1));
  readResult(await f.follow(owed.retry), 0);
  const reopened = await f.cli(["reopen", f.slug, "--keep-pr"]);
  expect(reopened.exitCode, reopened.stdout + reopened.stderr).toBe(0);
  expect(readResult(await f.cli(prePublication), 0)).toMatchObject({ locus: "publication-ready" });
  const publication = await f.cli(["publish", f.slug]);
  expect(publication.exitCode, publication.stdout + publication.stderr).toBe(0);
  expect(await f.host.pulls()).toMatchObject([{ number: 42, state: "OPEN", isDraft: true }]);
  return owed.retry;
}

it("keeps a republished singleton's kept request a draft under the draft merge lock", async () => {
  const f = await checkout("singleton", "draft");
  const rerun = await republishKept(f);
  expect(readResult(await f.follow(rerun), 0)).toMatchObject({ state: "open", effect: "reused", draft: true });
  expect(await f.host.pulls()).toMatchObject([{ number: 42, state: "OPEN", isDraft: true }]);
}, caseLimit);

it("names the ready conversion when the host keeps a republished request a draft, and continues after it", async () => {
  const f = await checkout("singleton");
  const rerun = await republishKept(f);
  await f.host.fault(["ready"]);
  const stopped = readResult(await f.follow(rerun), 1);
  expect(stopped).toMatchObject({ state: "blocked", reason: "draft-unconfirmed",
    detail: expect.stringContaining(`#42 (https://github.com/${repository}/pull/42) is open and a draft`),
    observed: { number: 42, state: "OPEN", isDraft: true },
    remedy: { argv: ["gh", "pr", "ready", "42", "--repo", repository] }, retry: { argv: rerun.argv } });
  await f.host.fault([]);
  f.host.gh(stopped.remedy.argv.slice(1));
  expect(readResult(await f.follow(stopped.retry), 0)).toMatchObject({ state: "open", effect: "reused", draft: false });
  expect(await f.host.pulls()).toMatchObject([{ number: 42, state: "OPEN", isDraft: false }]);
}, caseLimit);

it("finishes a reopen whose close was lost after its records were saved, once the host can be read again", async () => {
  const f = await checkout("singleton");
  const { published } = await publishSingleton(f);
  await writeFile(f.title, "Publish the opened unit\n");
  await writeFile(f.body, "Adds the reviewed contribution.\n");
  const owed = readResult(await f.follow(published.continuation), 0);
  await f.run(...owed.continuation.argv.slice(1));
  expect(readResult(await f.follow(owed.retry), 0)).toMatchObject({ state: "open", effect: "created" });
  const exposed = [{ number: 42, state: "OPEN", isDraft: false }];

  await f.host.fault(["close-lost"]);
  const lost = await f.cli(["reopen", f.slug]);
  expect(lost.exitCode, lost.stdout + lost.stderr).toBe(1);
  expect(lost.stdout + lost.stderr).toContain("Records saved; physical step `withdraw-pr` remains");
  expect(await f.host.pulls()).toMatchObject(exposed);
  await f.host.fault(["down"]);
  const unread = await f.cli(["reopen", f.slug]);
  expect(unread.exitCode, unread.stdout + unread.stderr).toBe(1);
  expect(unread.stdout + unread.stderr).toContain("merge state can't be confirmed");
  expect(unread.stdout + unread.stderr).toContain(`arc reopen ${f.slug}`);
  expect(await f.host.pulls()).toMatchObject(exposed);

  await f.host.fault([]);
  const finished = await f.cli(["reopen", f.slug]);
  expect(finished.exitCode, finished.stdout + finished.stderr).toBe(0);
  expect(await f.host.pulls()).toMatchObject([{ number: 42, state: "CLOSED" }]);
  expect(readResult(await f.follow(owed.retry), 1)).toMatchObject({ state: "blocked", reason: "publication-owed" });
}, caseLimit);
