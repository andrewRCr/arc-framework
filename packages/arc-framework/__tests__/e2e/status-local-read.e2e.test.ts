import { expect, it } from "vitest";
import { branch, hostedCheckout, maxPasses, repository, testTimeout } from "../helpers/hosted-admission-e2e.js";
import { writeFakeProgram } from "../helpers/fake-program.js";
import { readResult } from "../helpers/review-closure-e2e.js";

it.each([
  { vehicle: "awaiting-errand", sources: "", readerUnavailable: false, action: "none", detail: "Standard review is off" },
  { vehicle: "awaiting-errand", sources: "codex-pr", readerUnavailable: false, action: "stop", detail: "published" },
  { vehicle: "singleton", sources: "delegated-agent, codex-pr", readerUnavailable: false, action: "stop", detail: "published" },
  { vehicle: "awaiting-errand", sources: "delegated-agent, codex-pr", readerUnavailable: true, action: "stop", detail: "published" },
  { vehicle: "awaiting-errand", sources: "delegated-agent", readerUnavailable: true, action: "stop", detail: "No configured reviewer can run" },
  { vehicle: "awaiting-errand", sources: "delegated-agent, codex-pr", readerUnavailable: false, action: "run-review", detail: "locally" },
] as const)("routes the first ahead read for $vehicle with [$sources] and local reader unavailable: $readerUnavailable",
async ({ vehicle, sources, readerUnavailable, action, detail }) => {
  const fixture = await hostedCheckout(undefined, maxPasses, vehicle, sources);
  await fixture.git("commit", "--allow-empty", "-m", "Advance the unpublished head");
  const headSha = await fixture.git("rev-parse", "HEAD");
  const status = readResult(await fixture.run(["review", "status", "--target", JSON.stringify({ repository, headRef: branch, headSha }),
    ...(readerUnavailable ? ["--local-code-reader-unavailable"] : []), "--json"]), 0);
  expect(status).toMatchObject({ nextAction: action, routedObligation: { detail: expect.stringContaining(detail) } });
}, testTimeout);

it.each([
  { vehicle: "singleton", pushed: false, sources: "delegated-agent", nextAction: "run-review", detail: "local review" },
  { vehicle: "errand", pushed: true, sources: "delegated-agent", nextAction: "run-review", detail: "local review" },
  { vehicle: "singleton", pushed: true, sources: "codex-pr", nextAction: "stop", detail: "an open pull request" },
  { vehicle: "errand", pushed: false, sources: "codex-pr", nextAction: "stop", detail: "an open pull request" },
] as const)("names the first read for an unopened $vehicle (branch pushed: $pushed, reader: $sources)", async row => {
  const fixture = await hostedCheckout(undefined, maxPasses, row.vehicle, row.sources, undefined, true);
  if (!row.pushed) await fixture.git("push", "origin", "--delete", branch);
  const path = await writeFakeProgram(fixture.bin, "gh", { runtime: "node", body: 'console.log("[]");', basePath: process.env.PATH ?? "" });
  const args = ["review", "status", "--target", JSON.stringify({ repository, headRef: branch, headSha: fixture.headSha }), "--json"];
  const status = readResult(await fixture.run(args, { PATH: path }), 0);
  expect(status).toMatchObject({ nextAction: row.nextAction,
    routedObligation: { detail: expect.stringContaining(row.detail) } });
  if (row.sources === "codex-pr") {
    expect(status.remedy.text).toContain(row.vehicle === "singleton" ? "arc review pre-publication" : "an open pull request");
  }
}, testTimeout);
