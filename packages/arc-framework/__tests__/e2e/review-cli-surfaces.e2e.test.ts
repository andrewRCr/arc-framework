/** E2E coverage for the packaged review CLI surface. */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { tmpdir } from "node:os";
import { promisify } from "node:util";
import { Ajv2020, type AnySchema } from "ajv/dist/2020.js";

import { createProductionSchemaRegistry } from "../../src/production-schema-registry.js";
import { projectKernelSchemaClosure } from "../../src/lib/kernel/schema/generate.js";
import { adversarialPassFixture } from "../fixtures/review-adversarial-pass.js";
import { runCli } from "../helpers/run-cli.js";
import { resolveRealProgram, writeFakeProgram } from "../helpers/fake-program.js";
import { useInRepoStore } from "../helpers/in-repo-store-override.js";
import { seedProjectIdentity } from "../helpers/store/seed-store.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { adversarialRecordStep } from "../../src/lib/store/pre-flip-steps.js";
import { quoteShellArgument } from "../../src/lib/release/commit-message-retry.js";
import { withResultJson } from "../helpers/review-result-reading.js";
import { githubBranchWithoutClassicRules } from "../helpers/github-branch-rules.js";

const root = resolve(import.meta.dirname, "../../../..");
const run = promisify(execFile);

describe("packaged review CLI surfaces", () => {
  let fixtureRoot: string;
  let invalidInputPath: string;

  beforeEach(async () => {
    fixtureRoot = await mkdtemp(join(tmpdir(), "arc-review-cli-"));
    await run("git", ["init", "-q"], { cwd: fixtureRoot });
    const systemRoot = join(fixtureRoot, ".arc", "system");
    await mkdir(systemRoot, { recursive: true });
    await writeFile(
      join(systemRoot, "arc-config.yml"),
      await readFile(
        resolve(root, "packages/arc-framework/arc/system/arc-config.yml"),
        "utf8",
      ),
    );
    invalidInputPath = join(fixtureRoot, "invalid.json");
    await writeFile(invalidInputPath, "{}\n");
  });

  afterEach(async () => {
    await rm(fixtureRoot, { recursive: true, force: true });
  });

  it("reports adversarial recording's pre-flip remedy and repairs malformed request input", async () => {
    useInRepoStore();
    const command = ["review", "adversarial", "record", invalidInputPath, "--json"];
    const malformed = await runCli(command, { cwd: fixtureRoot });
    expect(malformed.exitCode).toBe(1);
    expect(JSON.parse(malformed.stdout)).toMatchObject({ mode: "review-adversarial-record",
      error: { code: "invalid-input", message: expect.stringContaining("--schema") } });
    const { artifacts, codeHead, ...header } = adversarialPassFixture();
    void artifacts; void codeHead;
    await writeFile(invalidInputPath, JSON.stringify({ ...header, workUnit: "example" }));
    const repaired = await runCli(command, { cwd: fixtureRoot });
    expect(repaired.exitCode).toBe(1);
    expect(repaired.stderr).toBe("");
    expect(JSON.parse(repaired.stdout)).toMatchObject({ mode: "review-adversarial-record", error: { code: "unsupported" },
      remedy: { text: adversarialRecordStep("draft-readiness", "example") } });
  });

  it("renders a corrected findings report and leaves the repository as it was", async () => {
    const before = await run("git", ["status", "--porcelain", "--ignored"], { cwd: fixtureRoot });
    const finding = { findingId: "p1-F1", locus: "draft.md", verificationRefs: ["draft.md"], title: "Two owners", issue: "Both claim it.",
      recommendation: "Name one.", rationale: "Read both.", openQuestions: [], fails: "Grounding", sourceVerification: "verified",
      verifiedSeverity: "major", disposition: "defer" };
    const request = { schemaVersion: 1, review: { kind: "design", pass: 1, passLimit: 2 }, findings: [finding],
      recommendation: "Name one owner." };
    const input = join(await mkdtemp(join(tmpdir(), "arc-review-report-")), "request.json");
    await writeFile(input, JSON.stringify(request));
    const refused = await runCli(["review", "report", input], { cwd: fixtureRoot });
    expect(refused.exitCode).toBe(1);
    expect(JSON.parse(refused.stdout)).toMatchObject({ mode: "review-report", error: { code: "invalid-input",
      message: expect.stringContaining("trigger") } });
    await writeFile(input, JSON.stringify({ ...request, findings: [{ ...finding, trigger: "seen" }] }));
    const rendered = await runCli(["review", "report", input], { cwd: fixtureRoot });
    expect(rendered.exitCode, rendered.stdout).toBe(0);
    expect(JSON.parse(rendered.stdout)).toMatchObject({ state: "rendered", nextAction: "show-report",
      payload: { dispositionReportText: expect.stringContaining("**Design review — pass 1** · 🟠 1 major") } });
    expect(await run("git", ["status", "--porcelain", "--ignored"], { cwd: fixtureRoot })).toEqual(before);
    // every command's shared store read leaves its temporary version ref behind
    const refs = await run("git", ["for-each-ref", "--format=%(refname)"], { cwd: fixtureRoot });
    expect(refs.stdout.split("\n").filter(ref => ref !== "" && !ref.startsWith("refs/arc/tmp/"))).toEqual([]);
    await rm(dirname(input), { recursive: true, force: true });
  });

  it("exposes every public review verb through packaged help", async () => {
    const [reviewHelp, hostedHelp] = await Promise.all([
      runCli(["review", "--help"], { cwd: fixtureRoot }),
      runCli(["review", "hosted", "--help"], { cwd: fixtureRoot }),
    ]);

    expect(reviewHelp.exitCode).toBe(0);
    expect(reviewHelp.stdout).toContain("readiness");
    expect(reviewHelp.stdout).not.toContain("planning-grooming");
    expect(reviewHelp.stdout).toContain("change-request");
    expect(reviewHelp.stdout).toContain("changeset");
    expect(reviewHelp.stdout).toContain("merge-method");
    expect(reviewHelp.stdout).toContain("checks");
    expect(reviewHelp.stdout).toMatch(/^\s+resolve(?:\s|\[)/mu);
    expect(reviewHelp.stdout).toContain("hosted");
    expect(reviewHelp.stdout).not.toContain("unlock");
    expect(hostedHelp.exitCode).toBe(0);
    expect(hostedHelp.stdout).toContain("request");
    expect(hostedHelp.stdout).toContain("await");
    expect(hostedHelp.stdout).toContain("settle");
    expect(hostedHelp.stdout).toContain("dismiss");
  });

  it.each([
    [["review", "changeset", "resolve"], "urn:arc:schema:review-chunking-resolve-request"],
    [["review", "resolve"], "urn:arc:schema:review-resolve-request"],
    [["review", "hosted", "await"], "urn:arc:schema:review-hosted-await-request"],
    [["review", "reduce"], "urn:arc:schema:review-reduce-request"],
    [["review", "respond"], "urn:arc:schema:review-respond-request"],
    [["review", "report"], "urn:arc:schema:review-report-request"],
    [["review", "hosted", "request"], "urn:arc:schema:review-hosted-request-request"],
    [["review", "lane", "read"], "urn:arc:schema:review-lane-read-request"],
    [["review", "adversarial", "record"], "urn:arc:schema:review-adversarial-record-request"],
    [["review", "readiness"], "urn:arc:schema:review-readiness-request"],
    [["review", "hosted", "settle"], "urn:arc:schema:review-hosted-settle-request"],
    [["review", "hosted", "dismiss"], "urn:arc:schema:review-hosted-dismiss-request"],
    [["review", "local", "prepare"], "urn:arc:schema:review-local-prepare-request"],
    [["review", "local", "attest"], "urn:arc:schema:review-local-attest-request"],
    [["review", "local", "cancel"], "urn:arc:schema:review-local-cancel-request"],
    [["review", "local", "resume"], "urn:arc:schema:review-local-resume-request"],
    [["review", "terminus", "accept"], "urn:arc:schema:review-terminus-accept-request"],
    [["review", "stop"], "urn:arc:schema:review-stop-request"],
  ] as const)("emits one self-contained public request schema at %s", async (
    command,
    rootId,
  ) => {
    const outsideProject = await mkdtemp(join(tmpdir(), "arc-review-schema-"));
    const [result, help] = await Promise.all([
      runCli([...command, "--schema"], { cwd: outsideProject }),
      runCli([...command, "--help"], { cwd: outsideProject }),
    ]).finally(async () => rm(outsideProject, { recursive: true, force: true }));

    expect(result.exitCode, result.stderr).toBe(0);
    expect(help.stdout).toContain("--schema");
    // a command whose result reads first lists the flag that prints its JSON instead
    expect(/^\s+--json\s/mu.test(help.stdout), help.stdout).toBe(withResultJson(command).includes("--json"));
    const output = JSON.parse(result.stdout) as {
      rootId: string;
      schemas: Record<string, AnySchema>;
    };
    expect(output.rootId).toBe(rootId);
    const schemaId = rootId.replace("urn:arc:schema:", "");
    expect(output.schemas[schemaId]).toEqual(projectKernelSchemaClosure(createProductionSchemaRegistry(), schemaId));
    if (rootId === "urn:arc:schema:review-adversarial-record-request") {
      const { artifacts, codeHead, ...header } = adversarialPassFixture();
      void artifacts; void codeHead;
      const validate = new Ajv2020({ strict: true, validateFormats: false }).compile(output.schemas[schemaId]!);
      expect(validate({ ...header, workUnit: "example" }), JSON.stringify(validate.errors)).toBe(true);
      expect(validate({ ...header, workUnit: "example", artifacts: { draft: "forged-version" } })).toBe(false);
    }
    const validator = new Ajv2020({ strict: true, validateFormats: false });
    for (const schema of Object.values(output.schemas)) validator.addSchema(schema);
    expect(validator.getSchema(rootId)).toBeDefined();
    expect(Object.keys(output.schemas)).toEqual([rootId.replace("urn:arc:schema:", "")]);
  });

  it("documents schema discovery at a request boundary reached only by hand", async () => {
    // `readiness` is invoked ad hoc rather than by a workflow step, so its help text is the only
    // place a caller learns the option exists.
    const help = await runCli(["review", "readiness", "--help"], { cwd: fixtureRoot });

    expect(help.exitCode).toBe(0);
    expect(help.stdout).toContain("--schema");
  });

  it.each([
    { name: "review changeset resolve", command: ["review", "changeset", "resolve"] },
    { name: "review terminus accept", command: ["review", "terminus", "accept"] },
  ])("explains unsupported --json at $name", async ({ command }) => {
    const result = await runCli([...command, invalidInputPath, "--json"], { cwd: fixtureRoot });

    expect(result.exitCode).not.toBe(0);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("--json");
    expect(result.stderr).toContain("JSON request file");
    expect(result.stderr).toContain("'-' for stdin");
    expect(result.stderr).toContain("JSON output is automatic");
  });

  it.each([
    { name: "review merge-method resolve", command: ["review", "merge-method", "resolve"], args: [] },
  ])("explains automatic JSON output at $name", async ({ name, command, args }) => {
    const [result, help] = await Promise.all([
      runCli([...command, ...args, "--json"], { cwd: fixtureRoot }),
      runCli([...command, "--help"], { cwd: fixtureRoot }),
    ]);

    expect(result.exitCode).not.toBe(0);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain(name);
    expect(result.stderr).toContain("JSON output is automatic");
    expect(result.stderr).toContain(`${name} --help`);
    expect(help.exitCode).toBe(0);
    expect(help.stdout).toContain("as JSON");
    expect(help.stdout).toContain("--base <branch>");
    expect(help.stdout).not.toMatch(/^\s+--json\s/mu);
  });

  it.each([{ branch: undefined }, { branch: "release/next" }])("repeats the printed merge-method command ($branch)", async ({ branch }) => {
    const bin = join(fixtureRoot, "bin");
    await mkdir(bin);
    const PATH = await writeFakeProgram(bin, "gh", { runtime: "node", basePath: process.env.PATH ?? "", body: `
const args = process.argv.slice(2);
const command = args.slice(0, 2).join(" ");
const repaired = process.env.ARC_TEST_MERGE_POLICY_REPAIRED === "1";
const branchPolicy = ${JSON.stringify(branch !== undefined)};
const print = value => console.log(JSON.stringify(value));
if (command === "repo view") print({ nameWithOwner: "owner/repo" });
else if (command === "api repos/owner/repo") print({
  allow_merge_commit: branchPolicy || repaired, allow_rebase_merge: false, allow_squash_merge: true,
});
else if (branchPolicy && command === "api repos/owner/repo/branches/release%2Fnext") print({ protected: false });
else if (branchPolicy && command === "api --paginate" && args.includes("repos/owner/repo/rules/branches/release%2Fnext?per_page=100"))
  print(repaired ? [[]] : [[{ type: "required_linear_history" }]]);
else if (branchPolicy && command === "api graphql" && args.includes("branch=release/next"))
  print(${JSON.stringify(githubBranchWithoutClassicRules)});
else { console.error("Unexpected host read", args); process.exitCode = 1; }
` });
    const argv = ["review", "merge-method", "resolve", ...(branch === undefined ? [] : ["--base", branch])];
    const settings = { cwd: fixtureRoot, env: { PATH, ARC_TEST_MERGE_POLICY_REPAIRED: "0" } };
    const blocked = await runCli(argv, settings);
    const result = JSON.parse(blocked.stdout);
    expect(result, blocked.stderr).toMatchObject({ state: "blocked", reason: "method-disallowed",
      remedy: { argv: ["arc", ...argv], text: expect.stringContaining(`\`arc ${argv.join(" ")}\``) } });
    const retried = await runCli(result.remedy.argv.slice(1), { ...settings, env: { PATH, ARC_TEST_MERGE_POLICY_REPAIRED: "1" } });
    expect(JSON.parse(retried.stdout), retried.stderr).toEqual({
      schemaVersion: 1, mode: "review-merge-method-resolve", repository: "owner/repo", stackPosition: "non-delivery",
      state: "validated", nextAction: "use-method", method: "merge", allowedMethods: ["merge", "squash"],
      policyFingerprint: "sha256:25268897f3dd87c4b9abb100ed59942f8f4f5f2c0b8aa81b92732921f391cec6",
    });
  });

  it("rejects combining schema discovery with a request source", async () => {
    const result = await runCli([
      "review", "changeset", "resolve", invalidInputPath, "--schema",
    ], { cwd: fixtureRoot });

    expect(result.exitCode).not.toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      rootId: "urn:arc:schema:review-chunking-resolve-request",
      schemas: {},
    });
  });

  it("refuses a bare schema-discoverable verb through its own typed contract", async () => {
    // Opting a verb into `--schema` makes its request operand optional to Commander, so the
    // typed layer — not the parser — has to be what still demands a request source.
    const result = await runCli(["review", "reduce", "--json"], { cwd: fixtureRoot });

    expect(result.exitCode).not.toBe(0);
    expect(result.stderr).not.toMatch(/missing required argument/iu);
    expect(JSON.parse(result.stdout)).toMatchObject({
      mode: "review-reduce",
      error: { code: "invalid-input" },
    });
  });

  it("rejects a malformed exact head before change-request lookup", async () => {
    const result = await runCli([
      "review",
      "change-request",
      "resolve",
      "--head-ref",
      "feat/example",
      "--head-sha",
      "not-an-oid", "--json",
    ], { cwd: fixtureRoot });

    expect(result.exitCode).toBe(64);
    expect(JSON.parse(result.stdout)).toMatchObject({
      schemaVersion: 1,
      mode: "review-change-request-resolve",
      state: "blocked",
      nextAction: "stop",
      reason: "invalid-input",
    });
  });

  it("closes stdin and disables prompts for machine-readable change-request Git reads", async () => {
    const basePath = process.env.PATH ?? "";
    const realGit = quoteShellArgument(resolveRealProgram("git", basePath).split(sep).join("/"));
    const bin = join(fixtureRoot, "bin");
    await mkdir(bin);
    const body = `if [ "$1" = "ls-remote" ]; then
  if [ "$GIT_TERMINAL_PROMPT" != "0" ]; then
    echo git-prompt-enabled >&2
    exit 91
  fi
  if IFS= read -r unexpected; then
    echo inherited-stdin >&2
    exit 92
  fi
  echo noninteractive-boundary-ok >&2
  exit 93
fi
exec ${realGit} "$@"
`;
    const PATH = await writeFakeProgram(bin, "git", { runtime: "shell", basePath, body });
    await run("git", ["config", "remote.origin.url", "https://github.com/arc-framework/example.git"], {
      cwd: fixtureRoot,
    });

    const result = await runCli([
      "review",
      "change-request",
      "resolve",
      "--head-ref",
      "feat/example",
      "--head-sha",
      "a".repeat(40), "--json",
    ], {
      cwd: fixtureRoot,
      env: { PATH },
      timeout: 2_000,
    });

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      state: "blocked",
      nextAction: "stop",
      reason: "host-failure",
    });
    expect(result.stdout).toContain("noninteractive-boundary-ok");
    expect(result.stdout).not.toContain("git-prompt-enabled");
  });

  it("advertises only the accepted author self-review state", async () => {
    const result = await runCli(["review", "pre-publication", "--help"], { cwd: fixtureRoot });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("Report completed author self-review: settled");
    expect(result.stdout).not.toMatch(/author self-review:.*(?:inactive|pending)/iu);
  });

  it("exposes every merge-lock verb through packaged help, under lock alone", async () => {
    const [mergeHelp, lockHelp] = await Promise.all([
      runCli(["merge", "--help"], { cwd: fixtureRoot }),
      runCli(["merge", "lock", "--help"], { cwd: fixtureRoot }),
    ]);

    expect(mergeHelp.exitCode).toBe(0);
    expect(mergeHelp.stdout).toContain("lock");
    expect(lockHelp.exitCode).toBe(0);
    expect(lockHelp.stdout).toMatch(/^\s+resolve(?:\s|\[)/mu);
    expect(lockHelp.stdout).toContain("hold");
    expect(lockHelp.stdout).toContain("release");
  });

  it("no longer resolves the retired review unlock verb", async () => {
    const result = await runCli(["review", "unlock", invalidInputPath], { cwd: fixtureRoot });

    expect(result.exitCode).not.toBe(0);
    expect(`${result.stdout}${result.stderr}`).toMatch(/unknown command/iu);
  });

  it.each([
    { args: ["review", "planning-lane"], diagnostic: "unknown command" },
    { args: ["review", "planning-grooming", "resolve"], diagnostic: "unknown command" },
    { args: ["hook-remedy-roadmap-conflict"], diagnostic: "unknown command" },
    { args: ["plan"], diagnostic: "unknown command" },
    { args: ["housekeep"], diagnostic: "unknown command" },
    { args: ["park"], diagnostic: "unknown command" },
    { args: ["store", "migrate", "--import"], diagnostic: "unknown option '--import'" },
    { args: ["user", "close"], diagnostic: "unknown command" },
    { args: ["user", "inbox-mark-execute-bound"], diagnostic: "unknown command" },
    { args: ["resume", "example", "--here"], diagnostic: "unknown option '--here'" },
    { args: ["activate", "example", "--task", "1.1"], diagnostic: "unknown option '--task'" },
    { args: ["publish", "--last-completed"], diagnostic: "unknown option '--last-completed'" },
    { args: ["teardown", "--force"], diagnostic: "unknown option '--force'" },
    { args: ["active", "in-flight", "--local"], diagnostic: "unknown option '--local'" },
    { args: ["active", "in-flight", "--no-fetch"], diagnostic: "unknown option '--no-fetch'" },
    { args: ["errand", "check", "--local"], diagnostic: "unknown option '--local'" },
    { args: ["errand", "check", "--no-fetch"], diagnostic: "unknown option '--no-fetch'" },
    { args: ["base", "merge", "--expected-base", "a".repeat(40), "--expected-head", "b".repeat(40), "--regenerate-roadmap"],
      diagnostic: "unknown option '--regenerate-roadmap'" },
    { args: ["status", "--project", "--staged"], diagnostic: "unknown option '--staged'" },
    { args: ["status", "--project", "--write"], diagnostic: "unknown option '--write'" },
  ])("rejects retired syntax $args before dispatch", async ({ args, diagnostic }) => {
    const result = await runCli(args, { cwd: fixtureRoot });
    expect(result.exitCode).not.toBe(0);
    expect(result.stderr).toContain(`error: ${diagnostic}`);
    expect(result.stdout).toBe("");
  });

  it.each([
    [["review", "readiness", "--json"], "review-readiness"],
    [["review", "resolve", "--json"], "review-resolve"],
    [["merge", "lock", "resolve"], "merge-lock-resolve"],
    [["merge", "lock", "hold"], "merge-lock-hold"],
    [["merge", "lock", "release"], "merge-lock-release"],
    [["review", "hosted", "request", "--json"], "review-hosted-request"],
    [["review", "hosted", "await", "--json"], "review-hosted-await"],
    [["review", "hosted", "settle", "--json"], "review-hosted-settle"],
  ] as const)("rejects malformed JSON contracts at %s", async (command, mode) => {
    const result = await runCli([...command, invalidInputPath], { cwd: fixtureRoot });

    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      schemaVersion: 1,
      mode,
      error: { code: "invalid-input" },
    });
  });

  it("resolves an empty standard review list without touching a review carrier", async () => {
    const configPath = join(fixtureRoot, ".arc", "system", "arc-config.yml");
    const config = await readFile(configPath, "utf8");
    await writeFile(configPath, config.replace(/^review\.standard_sources:.*$/mu, "review.standard_sources: []"));
    const inputPath = join(fixtureRoot, "resolve.json");
    await writeFile(inputPath, `${JSON.stringify({
      schemaVersion: 1,
      target: {
        repository: "arc-framework/example",
        pullRequest: 42,
        headSha: "a".repeat(40),
      },
      lane: "standard",
      standardReview: {
        obligation: "required",
        reasons: ["sensitive-change-set"],
        rubricVersion: "standard-review/v1",
        rubricDigest: `sha256:${"b".repeat(64)}`,
        retrigger: "full-final",
        count: 1,
      },
      completedPasses: 0,
      attempts: [],
    })}\n`);
    // The store records its project as a commit, and binds a review to the work unit on the checkout's branch, so the
    // repository needs an author and a first commit.
    await run("git", ["config", "user.email", "arc@example.invalid"], { cwd: fixtureRoot });
    await run("git", ["config", "user.name", "ARC Test"], { cwd: fixtureRoot });
    await run("git", ["commit", "--allow-empty", "-qm", "base"], { cwd: fixtureRoot });
    await seedProjectIdentity(fixtureRoot, SlugSchema.parse("test-user"));

    const result = await runCli(["review", "resolve", inputPath, "--json"], {
      cwd: fixtureRoot,
      env: {
        GH_TOKEN: "",
        GITHUB_TOKEN: "",
      },
    });

    expect(result, `${result.stderr}\n${result.stdout}`).toMatchObject({ exitCode: 0 });
    expect(JSON.parse(result.stdout)).toMatchObject({
      mode: "review-resolve",
      state: "no-op",
      nextAction: "none",
      payload: {
        lane: "standard",
        consumedPass: false,
        attemptedSources: [],
      },
    });
  });
});
