/** Required standard review routing survives opaque pre-publication replay. */

import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { handleAttest } from "../../src/handlers/lifecycle-delivery-review.js";
import { handleReviewPrePublication } from "../../src/handlers/review.js";
import { resolveProcessInteractionContext } from "../../src/lib/command-input/interaction-context.js";
import { readStoredSubmissionBoundaryVersioned } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import {
  createPrePublicationCompositionDependencies,
} from "../../src/scripts/review-gate/policy/pre-publication-composition.js";
import { composePrePublicationReviewRequest } from "../../src/scripts/review-gate/policy/pre-publication-request.js";
import { SingletonPrePublicationResultSchema } from "../../src/scripts/review-gate/policy/singleton-pre-publication-result.js";
import { PrePublicationReviewEnvelopeSchema } from "../../src/scripts/review-gate/policy/pre-publication-procedure.js";
import { decodePrePublicationReplay, replayTokenFromAction } from "../../src/scripts/review-gate/policy/pre-publication-replay.js";
import { runHandlerAt } from "../helpers/handler.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { cleanupTempDir, DEFAULT_PROMPTS, execFileAsync, makeGitExec } from "../helpers/integration.js";
import { initInTempRepo } from "../helpers/init-temp-repo.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";

const roots: string[] = [];
const workUnit = "example";
const branch = `feat/${workUnit}`;
const machine = () => resolveProcessInteractionContext({ noInput: false, machineReadable: true, yes: "absent" });

afterEach(async () => {
  await Promise.all(roots.splice(0).map(cleanupTempDir));
});

async function git(root: string, args: string[]): Promise<string> {
  return (await execFileAsync("git", ["-c", "core.hooksPath=/dev/null", ...args], { cwd: root })).stdout.trim();
}

async function candidate(backend: "in-repo" | "ref") {
  const root = await initInTempRepo(DEFAULT_PROMPTS);
  roots.push(root);
  const configPath = join(root, ".arc", "system", "arc-config.yml");
  const config = (await readFile(configPath, "utf8"))
    .replace(/^review.standard_sources:.*$/mu, "review.standard_sources: [delegated-agent]");
  await writeFile(configPath, config);
  await git(root, ["add", "-A"]);
  await git(root, ["commit", "-m", "initialize"]);
  await git(root, ["update-ref", "refs/remotes/origin/main", "HEAD"]);
  const origin = "https://github.com/owner/repository.git";
  const remote = join(root, ".git", "origin.git");
  await git(root, ["init", "--bare", remote]);
  await git(root, ["config", `url.${remote}.insteadOf`, origin]);
  await git(root, ["remote", "add", "origin", origin]);
  await git(root, ["switch", "-c", branch]);
  const meta = makeMetaFixture(workUnit, {
    owner: "test-user", branch, workClass: "Light", taskList: `tasks-${workUnit}.md`,
    lastCompleted: "verification", nextTask: "Verification complete", nextAction: "prepare publication",
  });
  const taskList = "# Task List: Example\n\n## **Phase 1:** Verification\n\n### `[x]` **1.1 Verification complete**\n";
  if (backend === "in-repo") {
    await mkdir(join(root, ".arc", "active"), { recursive: true });
    await writeFile(join(root, ".arc", "active", `meta-${workUnit}.md`), meta);
    await git(root, ["add", `.arc/active/meta-${workUnit}.md`]);
  }
  await writeFile(join(root, "README.md"), "# Design\n\nA settled design.\n");
  await git(root, ["add", "README.md"]);
  await git(root, ["commit", "-m", "write design"]);
  const seeded = backend === "ref" ? await seedWorkUnit(root, workUnit, {
    identity: "test-user", branch, bind: root, content: meta, taskList,
  }) : undefined;
  if (backend === "in-repo") {
    await writeFile(join(root, ".arc", "active", `tasks-${workUnit}.md`), taskList);
    await git(root, ["add", `.arc/active/tasks-${workUnit}.md`]);
    const attested = await runHandlerAt(root, () => handleAttest(workUnit, { json: true }, machine()));
    expect(attested.exitCode, attested.stdout + attested.stderr).toBe(0);
  }
  const bin = join(root, ".arc-fixture", "bin");
  await mkdir(bin, { recursive: true });
  await writeFile(join(root, ".git", "info", "exclude"), ".arc-fixture/\n", { flag: "a" });
  const host = join(bin, "gh");
  await writeFile(host, ["#!/bin/sh", 'case "$1:$2" in',
    `repo:view) printf '%s\\n' '{"nameWithOwner":"owner/repository"}' ;;`,
    "pr:list) printf '%s\\n' '[]' ;;",
    '*) echo "unexpected host invocation: $*" >&2; exit 1 ;;', "esac", ""].join("\n"));
  await chmod(host, 0o755);
  return { root, owner: seeded?.meta.reference.owner, env: { PATH: `${bin}${delimiter}${process.env.PATH ?? ""}` } };
}

describe.each(["in-repo", "ref"] as const)("pre-publication standard policy routing (%s)", (backend) => {
  const schemaVersion = backend === "ref" ? 2 : 1;
  if (backend === "in-repo") useInRepoStoreForEach();

  it.each(["design-authority", "constitutional"] as const)(
    "continues required standard review when resuming %s routing", async (surfaceAuthority) => {
      const fixture = await candidate(backend);
      const facts = { changeSetState: "known", contentKind: "documentation", reviewRisk: "routine",
        changeDeterminacy: "ordinary", ownership: "self", surfaceAuthority };
      const factsPath = join(fixture.root, ".arc-fixture", "facts.json");
      await writeFile(factsPath, JSON.stringify(facts));
      const initial = await runHandlerAt(fixture.root, () => handleReviewPrePublication(workUnit,
        { selfReview: "settled", changeSet: factsPath }, {}, machine()), { env: fixture.env });
      expect(initial.exitCode, initial.stdout + initial.stderr).toBe(0);
      const raw = JSON.parse(initial.stdout) as { policy?: unknown; closure?: unknown };
      const offered = backend === "ref" ? SingletonPrePublicationResultSchema.parse(raw) : PrePublicationReviewEnvelopeSchema.parse(raw);
      const resumeCommand = "candidateId" in offered ? offered.nextAction.command
        : offered.state === "closure-open" ? offered.retry?.argv.join(" ") ?? "" : "";
      const resume = replayTokenFromAction(resumeCommand, workUnit);
      expect(decodePrePublicationReplay(resume, schemaVersion).changeSet).toEqual(facts);
      if (backend === "in-repo") await expectTrackedPolicy(fixture, facts, surfaceAuthority);
      const resumed = await runHandlerAt(fixture.root, () => handleReviewPrePublication(workUnit,
        { resume }, {}, machine()), { env: fixture.env });
      expect(resumed.exitCode, resumed.stdout + resumed.stderr).toBe(0);
      const identity = "candidateId" in offered
        ? { schemaVersion, candidateId: offered.candidateId, locus: "candidate-review-pending" }
        : { schemaVersion: 3, ownerUid: offered.ownerUid, headSha: offered.headSha, locus: "review-pending" };
      expect(JSON.parse(resumed.stdout)).toMatchObject({
        ...identity,
        policy: { state: "ready", nextAction: "local-prepare", payload: { lane: "standard", sourceId: "delegated-agent" } },
        ...(backend === "ref"
          ? { state: "closure-open", nextAction: "finish-review",
            continuation: { argv: ["arc", "review", "local", "prepare", "-"] },
            retry: { argv: expect.arrayContaining(["arc", "review", "pre-publication", "example", "--resume"]) } }
          : { nextAction: { command: expect.stringContaining("arc review pre-publication example --resume ") } }),
      });
      expect((await readStoredSubmissionBoundaryVersioned(fixture.root, workUnit, { owner: fixture.owner })).boundary)
        .toMatchObject(identity);
    },
  );
});

async function expectTrackedPolicy(fixture: Awaited<ReturnType<typeof candidate>>,
  facts: { changeSetState: string; contentKind: string; reviewRisk: string; changeDeterminacy: string; ownership: string; surfaceAuthority: string },
  surfaceAuthority: string) {
  const composed = await runHandlerAt(fixture.root, async () => {
    const composition = await composePrePublicationReviewRequest({ workUnit, selfReview: "settled", changeSet: facts },
      createPrePublicationCompositionDependencies({ cwd: fixture.root, exec: makeGitExec(fixture.root), workItem: fixture.owner }));
    if (composition.status !== "composed" || composition.request.target === null) throw new Error("target missing");
    const { request } = composition;
    expect(request.standard.standardReview).toMatchObject({
      obligation: "required", reasons: expect.arrayContaining([
        surfaceAuthority === "constitutional" ? "constitutional-surface" : surfaceAuthority,
      ]),
    });
  }, { env: fixture.env });
  expect(composed.exitCode, composed.stdout + composed.stderr).toBe(0);
}
