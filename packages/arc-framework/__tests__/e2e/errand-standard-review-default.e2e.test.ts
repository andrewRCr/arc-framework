import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { resolveReviewRouting } from "../../src/scripts/review-gate/policy/routing.js";
import { projectStandardReviewObligation } from "../../src/scripts/review-gate/policy/standard-review-projection.js";
import { cleanupTempDir, createTempRepo, git, runArc, runArcAnchored, runArcWithStdin } from "./helpers.js";
import { launchSizing } from "../helpers/review-protocol.js";
import { attachOriginWithoutPr, ORIGIN_WITHOUT_PR_REPOSITORY } from "./origin-without-pr.js";
import { timeLimit } from "../helpers/time-limit.js";

it("admits a complete local review for a changed full-protection Errand with the installed defaults", async () => {
  const repository = await createTempRepo("arc-errand-standard-review-");
  onTestFinished(() => cleanupTempDir(repository));
  const env = await attachOriginWithoutPr(repository);
  const initialized = await runArc(["init", "--yes", "--name", "example"], repository, { env });
  expect(initialized.exitCode, JSON.stringify(initialized)).toBe(0);
  const configPath = join(repository, ".arc", "system", "arc-config.yml");
  const config = await readFile(configPath, "utf8");
  await writeFile(configPath, config.replace(/^branch\.protection: .*$/mu, "branch.protection: full"));
  await git(repository, ["add", "-A"]);
  await git(repository, ["commit", "-m", "install ARC"]);

  await git(repository, ["push", "-u", "origin", "main"]);
  const opened = await runArcAnchored(["errand", "open", "example-change", "--json"], repository, { env });
  expect(opened.exitCode, JSON.stringify(opened)).toBe(0);
  await writeFile(join(repository, "example.ts"), "export const example = true;\n");
  await git(repository, ["add", "example.ts"]);
  await git(repository, ["commit", "-m", "implement example"]);
  const headSha = await git(repository, ["rev-parse", "HEAD"]);
  await git(repository, ["push", "-u", "origin", "HEAD"]);

  const routingFacts = {
    contentKind: "code-bearing", reviewRisk: "routine", changeDeterminacy: "ordinary",
    ownership: "self", surfaceAuthority: "ordinary",
  };
  const routing = resolveReviewRouting({
    schemaVersion: 1, changeSetState: "known", ...routingFacts,
    assurance: { workContext: "errand", workClass: "none" }, activity: { selfReview: true },
  });
  const target = { repository: ORIGIN_WITHOUT_PR_REPOSITORY, pullRequest: null, headSha };
  const resolved = await runArcWithStdin(["review", "resolve", "-", "--json"], repository, JSON.stringify({
    schemaVersion: 1, lane: "standard", target, attempts: [], completedPasses: 0,
    scopeSelection: { mode: "whole-target", target }, standardReview: projectStandardReviewObligation(routing.decision),
  }), { env });
  expect(resolved.exitCode, JSON.stringify(resolved)).toBe(0);
  expect(JSON.parse(resolved.stdout)).toMatchObject({
    state: "ready", nextAction: "local-prepare", payload: { lane: "standard", sourceId: "delegated-agent", pass: 1 },
  });

  const prepareArgs = ["review", "local", "prepare", "-", "--json"];
  const request = { schemaVersion: 1, evaluatorIdentity: "reviewer-1", routingFacts };
  const refused = await runArcWithStdin(prepareArgs, repository, JSON.stringify(request), { env });
  expect(refused.exitCode, refused.stdout + refused.stderr).toBe(1);
  expect(JSON.parse(refused.stdout)).toMatchObject({ error: { message: expect.stringMatching(/changeset resolve.*local prepare/u) } });
  const sized = await runArcWithStdin(["review", "changeset", "resolve", "-"], repository,
    JSON.stringify({ schemaVersion: 1, forLaunch: true }), { env });
  expect(sized.exitCode, sized.stdout + sized.stderr).toBe(0);
  const prepared = await runArcWithStdin(prepareArgs, repository, JSON.stringify({
    ...request, launch: { schemaVersion: 1, ...launchSizing(JSON.parse(sized.stdout)), purpose: "follow-up", marks: [] },
  }), { env });
  expect(prepared.exitCode, JSON.stringify(prepared)).toBe(0);
  const admission = JSON.parse(prepared.stdout);
  expect(admission).toMatchObject({
    state: "ready", nextAction: "launch-review",
    payload: { operationId: expect.any(String), target: { headSha }, reviewerPayload: { headSha } },
  });
  expect(admission.payload.reviewerPayload).not.toHaveProperty("correctionScope");
}, timeLimit("derived65685ms"));
