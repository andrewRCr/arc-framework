import { expect, it } from "vitest";
import { readLatestReviewStartingPoint } from "../../src/lib/store/kinds/review/launch/starting-point.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { hostedCheckout, maxPasses, repositoryId, requestResult, slug, testTimeout } from "../helpers/hosted-admission-e2e.js";
import { readResult } from "../helpers/review-closure-e2e.js";

it("seals the base refusal even when the original base is unavailable", async () => {
  const fixture = await hostedCheckout();
  const request = requestResult(await fixture.request({ launch: await fixture.launchInput() }));
  await fixture.deliverReceipt({ baseAfterReceipt: "other-base", nextTip: null });
  const refused = readResult(await fixture.awaitReview(request.action), 0);
  expect(refused).toMatchObject({ state: "clean", nextAction: "review-again", completion: {
    kind: "refused-completion", reason: "pull-request-base-changed", countsPass: true, remedy: { kind: "fresh-read" },
  } });
  expect(refused.completion.observation).toEqual({
    pullRequestHeadSha: fixture.headSha, pullRequestBase: "other-base",
  });
  const outcomes = await fixture.outcomes.list();
  if (outcomes.status !== "complete") throw new Error("Expected the sealed outcome");
  const outcome = outcomes.records[0]?.value;
  const sealed = outcome?.hosted?.sealedResult;
  expect(sealed).toMatchObject({ completion: refused.completion });
  for (const observation of [
    { pullRequestHeadSha: fixture.headSha, pullRequestBase: "main" },
    { pullRequestHeadSha: fixture.baseTipSha, pullRequestBase: "other-base" },
  ]) {
    expect(ReviewOutcomeSchema.safeParse({ ...outcome, hosted: { ...outcome?.hosted, sealedResult: {
      ...sealed, completion: { ...refused.completion, observation },
    } } }).success).toBe(false);
  }

  await fixture.git("push", "origin", `${fixture.baseTipSha}:refs/heads/main`);
  await fixture.deliverReceipt({});
  const replay = readResult(await fixture.awaitReview(request.action), 0);
  expect(replay.completion).toEqual(refused.completion);
  expect(await fixture.receiptReads()).toBe("receipt");
  expect(await readLatestReviewStartingPoint({ ...fixture, owner: fixture.workItem, repositoryId }))
    .toMatchObject({ kind: "read", startingPoint: null });
}, testTimeout);

it("re-enters published readiness using its printed hosted wait and the concluded receipt", async () => {
  const fixture = await hostedCheckout(undefined, maxPasses, "singleton", "codex-pr", undefined, false, true);
  const requested = requestResult(await fixture.request({ launch: { ...await fixture.launchInput(), criteriaReaderUnavailable: true } }));
  const publication = () => fixture.run(["review", "pre-publication", slug, "--self-review", "settled", "--json"]);
  const pending = readResult(await publication(), 1);
  expect(pending).toMatchObject({ error: { code: "review-in-progress" },
    remedy: { argv: ["arc", "review", "hosted", "await", "-"], stdin: requested.action } });
  await fixture.deliverReceipt({});
  expect(readResult(await fixture.awaitReview(pending.remedy.stdin), 0)).toMatchObject({ state: "clean" });
  expect(readResult(await publication(), 0)).toMatchObject({ state: "act-ready", nextAction: "push" });
}, testTimeout);
