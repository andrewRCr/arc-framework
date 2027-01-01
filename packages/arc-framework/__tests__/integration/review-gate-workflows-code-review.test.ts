/** Content contracts for shared code-review procedures and their lifecycle dispatches. */
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { codeReviewSection } from "../helpers/code-review-section.js";
import { indexOfSoftWrappedProse, softWrappedPattern, softWrappedProse } from "../helpers/soft-wrapped-prose.js";

const root = resolve(import.meta.dirname, "../../../..");
const readRepositoryFile = async (path: string): Promise<string> => readFile(resolve(root, path), "utf8");
const readCodeMethod = async (): Promise<string> => readRepositoryFile(
  "packages/arc-framework/arc/system/methods/code-review.md",
);

async function sharedSection(workflow: string, fragment: string): Promise<string> {
  return codeReviewSection(workflow, fragment, await readCodeMethod());
}

function sectionBetween(content: string, start: string, end?: string): string {
  const startIndex = start.startsWith("#")
    ? content.indexOf(start)
    : indexOfSoftWrappedProse(content, start);
  if (startIndex === -1) throw new Error(`missing section start: ${start}`);
  if (end === undefined) return content.slice(startIndex);
  const endIndex = end.startsWith("#")
    ? content.indexOf(end, startIndex + 1)
    : indexOfSoftWrappedProse(content, end, startIndex + 1);
  if (endIndex === -1) throw new Error(`missing section end after "${start}": ${end}`);
  return content.slice(startIndex, endIndex);
}

async function expectProducerBackedResponseOrder(content: string, start: string, end: string): Promise<void> {
  expect(sectionBetween(content, start, end)).toContain("[code-findings-round]");
  const response = (await sharedSection(content, "findings-round")).replace(/\s+/gu, " ");
  const triage = response.indexOf("[review-triage]");
  const gatingPolicy = response.indexOf("proposal.severityGatingPolicy", triage);
  const proposalCall = response.indexOf("arc review respond -", gatingPolicy);
  const report = response.indexOf("payload.dispositionReportText", proposalCall);
  const approval = response.indexOf("complete-set approval", report);
  const approvedCall = response.indexOf("the second call", approval);
  const policyBinding = response.indexOf("`payload.approvalPolicyBinding`", approvedCall);
  const performance = response.indexOf("[review-response]", policyBinding);
  const replay = response.indexOf("Once the fix is committed");
  const push = response.indexOf("`push-interlock`", replay);
  expect(triage).toBeGreaterThanOrEqual(0);
  expect(gatingPolicy).toBeGreaterThan(triage);
  expect(proposalCall).toBeGreaterThan(gatingPolicy);
  expect(report).toBeGreaterThan(proposalCall);
  expect(approval).toBeGreaterThan(report);
  expect(approvedCall).toBeGreaterThan(approval);
  expect(policyBinding).toBeGreaterThan(approvedCall);
  expect(performance).toBeGreaterThan(policyBinding);
  expect(replay).toBeGreaterThan(performance);
  expect(push).toBeGreaterThan(replay);
}

async function expectPushedDescriptionUpkeep(workflow: string): Promise<string> {
  const round = await sharedSection(workflow, "findings-round");
  const settlement = await sharedSection(workflow, "hosted-settlement");
  const push = round.indexOf("`push-interlock` release");
  expect(push).toBeGreaterThan(round.indexOf("Once the fix is committed"));
  expect(round.lastIndexOf("[hosted-settlement]")).toBeGreaterThan(push);
  const upkeep = settlement.indexOf("load [pull-request-format][pull-request-format]");
  const afterFix = settlement.indexOf("Then settle every `afterFixFindingIds`");
  expect(upkeep).toBeGreaterThan(-1);
  expect(afterFix).toBeGreaterThan(upkeep);
  const description = settlement.slice(upkeep, afterFix).replace(/\s+/gu, " ");
  for (const command of ["git diff --quiet <pinned> HEAD -- <paths>", "git merge-base --is-ancestor <pinned> HEAD"]) {
    expect(description).toContain(command);
  }
  expect(description).toContain("every section and qualifying decision");
  expect(description).toContain("every linked path of a layered design");
  expect(description).toContain("when either test fails");
  expect(description).toContain("With no design link, skip those tests");
  return settlement;
}

describe("shared code-review workflow contracts", () => {
  it("routes local review through the public command surface", async () => {
    const paths = [
      ["system/workflows/arc/design-unit-lifecycle/prepare-design-unit.md", /targeted[\s\S]*focused[\s\S]*full/iu],
      ["system/workflows/arc/supplemental/run-errand.md", null],
    ] as const;
    for (const [path, applicabilityPattern] of paths) {
      const [packaged, project] = await Promise.all([
        readRepositoryFile(`packages/arc-framework/arc/${path}`),
        readRepositoryFile(`.arc/${path}`),
      ]);
      expect(project).toBe(packaged);
      const operation = await sharedSection(packaged, "local-operation");
      const response = await sharedSection(packaged, "findings-round");
      for (const command of [
        "arc review local prepare -",
        "arc review local attest -",
        "arc review local resume -",
        "arc review respond -",
        "arc review reduce -",
      ]) {
        const home = command === "arc review respond -" ? response
          : /local (?:attest|resume)|review reduce/u.test(command) ? operation : packaged;
        // an Errand's local read starts from the prepare its lane prints
        if (applicabilityPattern === null && command === "arc review local prepare -") continue;
        expect(home).toContain(command);
      }
      if (path.includes("prepare-design-unit")) {
        expect(packaged).toContain("`nextAction.command`");
      } else {
        expect(packaged).toContain("arc review resolve -");
      }
      expect(operation).toMatch(softWrappedPattern(/runtime-owned\s+bindings/iu));
      if (applicabilityPattern !== null) expect(packaged).toContain("`findings / respond`");
      expect(response).toContain("approvedVerification");
      expect(response).toMatch(softWrappedPattern(/scope\s+never\s+selects\s+fewer\s+checks/iu));
      if (applicabilityPattern !== null) {
        expect(packaged).toMatch(softWrappedPattern(/review\s+applicability|applicability\s+from\s+the\s+actual\s+delta/u));
        expect(packaged).toMatch(applicabilityPattern);
      }
      expect(operation).toMatch(softWrappedPattern(/command\s+error\s+carries\s+no\s+dispatchable\s+state/iu));
      expect(packaged).not.toMatch(/ReviewOperationStateStore|invalid-request/u);
      expect(packaged).not.toMatch(softWrappedPattern(/review-suspension|promoted\s+watcher|scheduled\s+wakeup/iu));
      expect(packaged).not.toMatch(softWrappedPattern(/project\s+review\s+coordinator|coordinate-pr-review/iu));
    }
  });

  it("documents the request for an Owner-accepted review stop", async () => {
    const workflow = await readRepositoryFile(
      "packages/arc-framework/arc/system/workflows/arc/design-unit-lifecycle/prepare-design-unit.md",
    );
    const stop = sectionBetween(workflow, "After the Owner of the active design unit", "Apply [code-review");
    const request = stop.match(/```json\n([^\n]+)\n```/u)?.[1];
    expect(request).toBeDefined();
    expect(JSON.parse(request ?? "")).toEqual({ standard: { terminus: { mode: "owner-accepted" } } });
    expect(stop).toContain("arc review pre-publication <design-unit> --lanes -");
    expect(stop).toMatch(softWrappedProse("`scopeMode` beside `terminus`"));
  });

  it("settles a verified Candidate fix before Candidate re-root", async () => {
    const path = "system/workflows/arc/design-unit-lifecycle/prepare-design-unit.md";
    const [packaged, project] = await Promise.all([
      readRepositoryFile(`packages/arc-framework/arc/${path}`),
      readRepositoryFile(`.arc/${path}`),
    ]);
    expect(project).toBe(packaged);

    const responseSection = sectionBetween(
      packaged,
      "For every durable producer findings action",
      "Proceed only from `candidate-publish-ready`",
    );
    const compactResponse = responseSection.replace(/\s+/gu, " ");
    const round = (await sharedSection(packaged, "findings-round")).replace(/\s+/gu, " ");
    const fixCommit = round.indexOf("Commit the verified fixes atomically");
    const replay = round.indexOf("Once the fix is committed");
    const verifiedResponse = compactResponse.indexOf("The shared committed `verifiedFix` replay");
    const responseCommit = compactResponse.indexOf("When it reports `design-exported`, commit the re-exported review copy");
    const candidateReroot = compactResponse.indexOf("rerun Step 1");
    expect(fixCommit).toBeGreaterThanOrEqual(0);
    expect(replay).toBeGreaterThan(fixCommit);
    const copyCommit = round.slice(replay, round.indexOf("Then push", replay));
    expect(copyCommit).toMatch(/(?:if|when)[^.]*`design-exported`[^.]*staged[^.]*commit/iu);
    expect(copyCommit).toMatch(/(?:without|no) (?:a )?staged (?:review )?copy[^.]*continue/iu);
    expect(verifiedResponse).toBeGreaterThanOrEqual(0);
    expect(responseCommit).toBeGreaterThan(verifiedResponse);
    expect(candidateReroot).toBeGreaterThan(responseCommit);
    expect(responseSection).toMatch(
      softWrappedPattern(/candidate-advanced\s+\/\s+continue-review[\s\S]*candidate-current\s+\/\s+continue-review/iu),
    );
  });

  it("commits nothing for convergence through returned prepublication re-entry", async () => {
    const preparePath = "system/workflows/arc/design-unit-lifecycle/prepare-design-unit.md";
    const verifyPath = "system/workflows/arc/design-unit-lifecycle/verify-design-unit.md";
    const [packagedPrepare, projectPrepare, packagedVerify, projectVerify] = await Promise.all([
      readRepositoryFile(`packages/arc-framework/arc/${preparePath}`),
      readRepositoryFile(`.arc/${preparePath}`),
      readRepositoryFile(`packages/arc-framework/arc/${verifyPath}`),
      readRepositoryFile(`.arc/${verifyPath}`),
    ]);
    expect(projectPrepare).toBe(packagedPrepare);
    expect(projectVerify).toBe(packagedVerify);

    const convergence = sectionBetween(
      packagedPrepare,
      "A null `policy` means no lane operation is open",
      "Proceed only from `candidate-publish-ready`",
    );
    expect(convergence).toMatch(/run-convergence-verification[\s\S]*nextAction\.attestArgv/iu);
    expect(convergence).toMatch(softWrappedProse("Complete the final forced merge check without an intervening commit."));
    expect(convergence).not.toMatch(softWrappedPattern(/projection\s+staged/iu));
    expect(convergence).not.toMatch(softWrappedPattern(/commit\s+(?:the\s+)?convergence/iu));
    expect(packagedVerify).toMatch(softWrappedPattern(/initial\s+Candidate\s+attestation[\s\S]*convergence\s+attestation/iu));
  });

  it("routes Errand review and re-entry through the public command protocol", async () => {
    const [packaged, project] = await Promise.all([
      readRepositoryFile("packages/arc-framework/arc/system/workflows/arc/supplemental/run-errand.md"),
      readRepositoryFile(".arc/system/workflows/arc/supplemental/run-errand.md"),
    ]);
    expect(project).toBe(packaged);
    const openedPr = packaged.indexOf("4. **Enter the open PR.**");
    const finalHead = packaged.indexOf("5. **Settle the final head.**");
    const integrationInterlock = packaged.indexOf("`integration-interlock`", finalHead);
    expect(finalHead).toBeGreaterThan(openedPr);
    expect(integrationInterlock).toBeGreaterThan(finalHead);
    expect(packaged).not.toContain("planning-grooming");
    expect(packaged).not.toContain("arc review planning-lane");
    expect(packaged).toContain("`changeDeterminacy`: `atomic`, as every Errand is.");
    expect(packaged).toMatch(/arc review resolve -[\s\S]*code-findings-round/iu);
    expect(packaged).toMatch(softWrappedProse("After an interruption, run the last printed command again"));
    expect(packaged).not.toMatch(softWrappedPattern(/vehicle-neutral\s+response-state\s+store|review-suspension|promoted\s+watcher/u));
    expect(packaged).toMatch(softWrappedPattern(/Never\s+reconstruct\s+it\s+from\s+prose[\s\S]*invent\s+design-unit\s+state/iu));
    const settlement = packaged.slice(finalHead, integrationInterlock);
    expect(settlement).toMatch(softWrappedProse("Ask only on `act-ready / request-approval`. It prints the merge request"));
    expect(settlement).toMatch(softWrappedProse("On `act-ready / merge-given`, the person approved this head ahead: take its request past the interlock"));
  });

  it("offers an Errand's merge ahead with each ask about it, and takes only an answer in words for one", async () => {
    const [errand, review] = await Promise.all([
      readRepositoryFile("packages/arc-framework/arc/system/workflows/arc/supplemental/run-errand.md"),
      readRepositoryFile("packages/arc-framework/arc/system/methods/code-review.md"),
    ]);
    const ahead = sectionBetween(errand, "**A merge approved ahead.**", "**Extended errand");
    expect(ahead).toMatch(softWrappedProse("is `true`, or this Errand was ever offered one"));
    expect(ahead).toContain("arc errand merge-word ask <slug> --at <change-gate | findings | author-check | other> --json");
    expect(ahead).toMatch(softWrappedProse("before any ask about the Errand, [code-review][code-findings-round]'s included, or result that stops for the person"));
    expect(ahead).toMatch(softWrappedProse("Skip it for a stop that only holds a commit or push, one whose own step merges the base in, and a wait that ends `pending / await`"));
    expect(ahead).toMatch(softWrappedProse("show `offerText` unchanged with the ask; on a failure, repair that first"));
    expect(ahead).toMatch(softWrappedProse("Only an answer that gives the merge in words, as `yes, and merge` does, leads to the printed `give` step"));
    expect(ahead).toContain("arc errand merge-word withdraw <slug> --json");

    const terminal = sectionBetween(errand, "6. **Run the approved terminal operation.**", "7. **Leave");
    expect(terminal).toMatch(softWrappedProse("A `given-ahead` request's `request-approval` takes its printed step instead, then Step 5's ask"));
    const steps = sectionBetween(review, "### Following a printed step", "### ");
    expect(steps).toMatch(softWrappedProse("Publication and the merge keep their asks whatever a result prints, but for a printed `merge-given`"));
  });

  it("surfaces exact-head CI failures while a hosted review remains pending", async () => {
    for (const path of [
      "system/workflows/arc/supplemental/run-errand.md",
      "system/workflows/arc/supplemental/deliver-stack.md",
      "system/workflows/arc/design-unit-lifecycle/integrate-design-unit.md",
    ]) {
      const [packaged, project] = await Promise.all([
        readRepositoryFile(`packages/arc-framework/arc/${path}`), readRepositoryFile(`.arc/${path}`),
      ]);
      expect(project).toBe(packaged);
      const hosted = await sharedSection(packaged, "hosted-await-and-settlement");
      const hostedAwait = hosted.indexOf("arc review hosted await -");
      const checksAwait = hosted.indexOf("arc review checks await", hostedAwait);
      expect(hostedAwait).toBeGreaterThanOrEqual(0);
      expect(checksAwait).toBeGreaterThan(hostedAwait);
      for (const field of ["--timeout-ms 10000", "--poll-interval-ms 10000", "diagnosticFailures",
        "failureLogs.logs[].path", "failureLogs.failures", "`unavailable / retry`", "`cause`", "`detail`",
        "continueAfterAttention: true"]) expect(hosted).toContain(field);
      expect(hosted).toMatch(softWrappedPattern(/read-only\s+diagnos/iu));
      expect(hosted).toMatch(softWrappedPattern(/inspect-or-extend[\s\S]*diagnostic\s+below,\s+then\s+stop/iu));
      expect(hosted).toMatch(softWrappedPattern(/same\s+hosted\s+action/iu));
      const compact = hosted.replace(/\s+/gu, " ");
      expect(compact).toContain("neither settles review, feeds the driver, moves the head, nor releases the draft lock");
      const lock = hosted.indexOf("nor releases the draft lock");
      expect(lock).toBeGreaterThan(checksAwait);
      const pushRule = hosted.slice(lock, hosted.indexOf("Feed clean", lock)).replace(/\s+/gu, " ");
      expect(pushRule).toContain("Before any head-moving push while the action is pending, conclude hosted await");
      expect(pushRule).toContain("handle its findings so they join that push");
      expect(pushRule).toContain("only explicit Owner direction may push while giving up that result");
    }
  });

  it("continues an Errand hosted await until its typed attention boundary", async () => {
    const [packaged, project] = await Promise.all([
      readRepositoryFile("packages/arc-framework/arc/system/workflows/arc/supplemental/run-errand.md"),
      readRepositoryFile(".arc/system/workflows/arc/supplemental/run-errand.md"),
    ]);
    expect(project).toBe(packaged);
    const hosted = (await sharedSection(packaged, "hosted-await-and-settlement")).replace(/\s+/gu, " ");
    expect(hosted).toContain("retains the newly returned `action` unchanged for one more bounded call");
    expect(hosted).toContain("without an agent polling schedule");
    expect(hosted).toContain("Repeat only this typed continuation until `inspect-or-extend` or a terminal outcome");
  });

  it("executes mixed hosted settlement phases in the command-projected order", async () => {
    for (const path of [
      "packages/arc-framework/arc/system/workflows/arc/supplemental/run-errand.md",
      "packages/arc-framework/arc/system/workflows/arc/design-unit-lifecycle/prepare-design-unit.md",
    ]) {
      const workflow = await readRepositoryFile(path);
      const settlement = await sharedSection(workflow, "hosted-settlement");
      expect(settlement).toContain("payload.hostedSettlementPlan.actorIdentity");
      expect(settlement).toMatch(softWrappedPattern(
        /beforeFixFindingIds[\s\S]*before\s+any\s+approved\s+fix\s+changes\s+the\s+head[\s\S]*afterFixFindingIds/iu,
      ));
      expect(settlement).toContain("fixTarget: null");
      expect(settlement).toMatch(softWrappedPattern(
        /not-applicable[\s\S]*no\s+hosted\s+settle,\s+reply,\s+resolution,\s+or\s+compensating\s+summary/iu,
      ));
      expect(settlement).toMatch(softWrappedPattern(
        /already-settled[\s\S]*exact\s+approved\s+reply,\s+actor,\s+comment,\s+and\s+resolved\s+thread\s+with\s+no\s+host\s+mutation/iu,
      ));
    }
  });

  it("publishes the canonical approved-disposition supersession choreography", async () => {
    const [packaged, project] = await Promise.all([
      readRepositoryFile("packages/arc-framework/arc/system/methods/review-response.md"),
      readRepositoryFile(".arc/system/methods/review-response.md"),
    ]);
    expect(project).toBe(packaged);
    expect(packaged).toMatch(softWrappedPattern(/two-call\s+supersession.*proposal\s+call.*approval\s+call/isu));
    expect(packaged).toContain("predecessorDispositionSetId");
    expect(packaged).toContain("expectedFixPaths");
    expect(packaged).toMatch(/carriedFindingIds.*reopenedFindingIds/isu);
    expect(packaged).toMatch(softWrappedPattern(/supersession-refused.*do\s+not\s+edit.*Git-common/isu));
  });

  it("re-enters retained hosted findings without spending a replacement review", async () => {
    const paths = [
      "packages/arc-framework/arc/system/workflows/arc/supplemental/deliver-stack.md",
      "packages/arc-framework/arc/system/workflows/arc/design-unit-lifecycle/prepare-design-unit.md",
    ];
    for (const path of paths) {
      const workflow = await readRepositoryFile(path);
      await expectProducerBackedResponseOrder(
        workflow,
        "`respond-to-findings` applies",
        path.includes("deliver-stack") ? "`resolve-review-applicability`" : "`delivery-correction-required",
      );
      expect((await sharedSection(workflow, "findings-round"))).toContain("never reapprove or replay a new producer");
    }
  });

  it("keeps producer-backed response choreography in every default caller", async () => {
    const [prepare, errand] = await Promise.all([
      readRepositoryFile(
        "packages/arc-framework/arc/system/workflows/arc/design-unit-lifecycle/prepare-design-unit.md",
      ),
      readRepositoryFile("packages/arc-framework/arc/system/workflows/arc/supplemental/run-errand.md"),
    ]);

    await expectProducerBackedResponseOrder(prepare, "For every durable producer findings action", "Proceed only from");
    await expectProducerBackedResponseOrder(errand, "   - **Findings:**", "   - `approval-required");
    await expectProducerBackedResponseOrder(errand, "4. **Enter the open PR.**", "5. **Settle the final head.**");
  });

  it("keeps author self-review on the direct non-producer triage path", async () => {
    const [selfReview, verification, method] = await Promise.all([
      readRepositoryFile("packages/arc-framework/arc/system/methods/code-review-author.md"),
      readRepositoryFile("packages/arc-framework/arc/system/workflows/arc/design-unit-lifecycle/verify-design-unit.md"),
      readCodeMethod(),
    ]);
    expect(selfReview).toContain("code-review.md#author-check");
    expect(selfReview).not.toContain("arc review respond -");
    const author = codeReviewSection(verification, "author-check", method);
    expect(author).toContain("[review-triage]");
    expect(author).toMatch(softWrappedPattern(/standalone\s+non-producer\s+report[\s\S]*complete-set\s+approval/iu));
    expect(author).toContain("Do not invoke the producer-backed response command");
    expect(author).not.toContain("arc review respond -");
    expect(verification).not.toContain("arc review respond -");
  });

  it("routes approved delivery-member fixes through the exact driver-owned authoring locus", async () => {
    const [packaged, project] = await Promise.all([
      readRepositoryFile(
        "packages/arc-framework/arc/system/workflows/arc/design-unit-lifecycle/prepare-design-unit.md",
      ),
      readRepositoryFile(".arc/system/workflows/arc/design-unit-lifecycle/prepare-design-unit.md"),
    ]);
    expect(project).toBe(packaged);
    expect(packaged).toMatch(
      softWrappedPattern(/delivery-correction-required\s+\/\s+continue-delivery-correction[\s\S]*payload\.correctionAction[\s\S]*authoring-required/iu),
    );
    expect(packaged).toMatch(
      /authoring\.checkoutPath[\s\S]*authoring\.ref[\s\S]*authoringAuthorization[\s\S]*resumeAction/iu,
    );
    expect(packaged).toMatch(softWrappedPattern(/ready-to-fix\s+\/\s+apply-fix[\s\S]*never\s+substitutes\s+for\s+the\s+delivery-owned\s+controller/iu));
  });

  it("carries an explicit standard-review provider through both review lifecycles", async () => {
    const [prepare, errand, integrate] = await Promise.all([
      readRepositoryFile(
        "packages/arc-framework/arc/system/workflows/arc/design-unit-lifecycle/prepare-design-unit.md",
      ),
      readRepositoryFile("packages/arc-framework/arc/system/workflows/arc/supplemental/run-errand.md"),
      readRepositoryFile(
        "packages/arc-framework/arc/system/workflows/arc/design-unit-lifecycle/integrate-design-unit.md",
      ),
    ]);

    expect(prepare).toMatch(/standard\.invocation:\s*\{ mode: "force", sourceId: "<source-id>" \}/u);
    expect(prepare).toMatch(
      softWrappedPattern(/After\s+each\s+review\s+operation,[\s\S]*typed\s+pre-publication[\s\S]*nextAction\.command[\s\S]*opaque\s+resume\s+carries\s+judgment/u),
    );
    expect(errand).toMatch(/invocation:\s*\{ "mode": "force", "sourceId": "<source-id>" \}/u);
    expect(errand).toMatch(softWrappedProse("keep them on later requests"));
    expect(integrate).toMatch(
      softWrappedPattern(/arc review status --target[\s\S]*comes\s+as\s+a\s+whole\s+`action`\.\s+Send\s+it\s+unchanged/u),
    );
  });

  it("refreshes ordinary and terminal delivery descriptions before review re-entry", async () => {
    const integration = await readRepositoryFile("packages/arc-framework/arc/system/workflows/arc/design-unit-lifecycle/integrate-design-unit.md");
    expect(integration).toContain("    - pull-request-format");
    const singleton = sectionBetween(integration, "### 2) Review iteration", "## Phase 2:");
    expect(singleton).toContain("[code-findings-round]");
    expect(singleton).toMatch(softWrappedProse("update the pull request's description where the fix made it wrong"));
    const preparation = await readRepositoryFile("packages/arc-framework/arc/system/workflows/arc/design-unit-lifecycle/prepare-design-unit.md");
    const review = sectionBetween(preparation, "## Member reviews during integration", "## Candidate actions at the integration checkpoint");
    expect(review).toContain("[code-hosted-settlement]");
    const settlement = await expectPushedDescriptionUpkeep(preparation);
    expect(settlement).toMatch(softWrappedProse("terminal request after a delivery-owned pushed correction"));
    const delivery = await readRepositoryFile("packages/arc-framework/arc/system/workflows/arc/supplemental/deliver-stack.md");
    const correction = sectionBetween(delivery,
      "Before authoring or publishing any approved correction", "### Complete a review-fix verification continuation");
    const upkeepAfterResult = sectionBetween(correction, "After every continuation result", "- `dispatch / dispatch`");
    expect(upkeepAfterResult).toMatch(softWrappedProse("After the approved correction is pushed"));
    expect(upkeepAfterResult).toContain("effectLog");
    expect(upkeepAfterResult).toContain("[code-hosted-settlement]");
    expect(upkeepAfterResult).toContain("terminal request");
    expect(upkeepAfterResult).toMatch(softWrappedProse("canonical delivery bindings"));
    expect(upkeepAfterResult).toContain("published head");
    for (const result of ["review-status-required", "position"]) expect(upkeepAfterResult).toContain(`\`${result}\``);
    const authority = sectionBetween(correction,
      "- `authority-required / dispatch-authority-action`", "- `idle / continue-work-unit`");
    expect(authority).not.toContain("[code-hosted-settlement]");
    expect(settlement).toMatch(softWrappedProse("before its next action"));
  });

  it("refreshes Errand descriptions after pushed fixes and before settlement re-entry", async () => {
    const workflow = await readRepositoryFile("packages/arc-framework/arc/system/workflows/arc/supplemental/run-errand.md");
    const review = sectionBetween(workflow, "4. **Enter the open PR.**", "5. **Settle the final head.**");
    expect(review).toContain("[code-hosted-settlement]");
    await expectPushedDescriptionUpkeep(workflow);
  });

  it("settles the Errand exact head without importing WU products", async () => {
    const packaged = await readRepositoryFile(
      "packages/arc-framework/arc/system/workflows/arc/supplemental/run-errand.md",
    );
    const full = sectionBetween(packaged, "### Ship — full protection", "### Ship — partial protection");
    expect(full).toContain("arc base drift --json");
    expect(full).not.toContain("applicability");
    expect(full).toMatch(/load \[pull-request-format\]\[pull-request-format\]/iu);
    expect(full).not.toContain("**Local review:**");
    expect(full).toMatch(softWrappedPattern(/An Errand\s+is\s+exempt\s+from\s+design-unit\s+composition\s+products/u));
    expect(full).toMatch(softWrappedPattern(/never\s+infer[\s\S]*absent\s+or\s+malformed\s+design-unit\s+state/iu));
    expect(full).toMatch(softWrappedProse("a missing or contradictory Errand identity stops"));

    const interlock = full.lastIndexOf("`integration-interlock`");
    const terminalMerge = full.lastIndexOf("arc errand merge <slug> - --json");
    expect(interlock).toBeLessThan(terminalMerge);
    const interlockText = full.slice(interlock, terminalMerge);
    const pinnedInterlockText = interlockText.replace(/^>\s?/gmu, "").replace(/\s+/gu, " ");
    expect(pinnedInterlockText).toContain("Surface the request");
    expect(pinnedInterlockText).toContain("proposed final dispositions");
    expect(pinnedInterlockText).toContain("authorizes the exact-head merge");
    expect(pinnedInterlockText).toMatch(/redirect[\s\S]*release-only/iu);
    expect(full).not.toContain("## Review");
    expect(full).not.toMatch(softWrappedPattern(/`Local`,\s+`Hosted PR`,\s+and\s+`Triage`|`Coverage`/u));
    expect(full).not.toMatch(softWrappedProse("authorizes the lane action only if"));
    expect(full).not.toMatch(softWrappedPattern(/changed\s+head[\s\S]*invalidates\s+approval/iu));
    expect(full).not.toContain("gh pr merge");

    const partial = sectionBetween(packaged, "### Ship — partial protection", "### Complete");
    expect(partial).toMatch(softWrappedProse("direct base-branch commit"));
    expect(partial).not.toContain("pre-merge");
    expect(partial).not.toContain("integration-interlock");
  });

  it("offers exact Owner acceptance when a provider completion lacks reviewed-commit metadata", async () => {
    const workflow = await readRepositoryFile(
      "packages/arc-framework/arc/system/workflows/arc/supplemental/run-errand.md",
    );
    const stop = (await sharedSection(workflow, "stop-line")).replace(/\s+/gu, " ");
    expect(stop).toContain("before the first pass and before a pull request included");
    expect(stop).toContain("recorded as accepted risk and never reads as a clean result");
    expect(stop).toContain("Await the Owner's explicit acceptance of it before recording anything");
    expect(workflow).toMatch(softWrappedProse("No reader can run, or the Owner would end review"));
  });

  it("carries explicit Errand review-risk acceptance through the protected merge path", async () => {
    const [packaged, project] = await Promise.all([
      readRepositoryFile("packages/arc-framework/arc/system/workflows/arc/supplemental/run-errand.md"),
      readRepositoryFile(".arc/system/workflows/arc/supplemental/run-errand.md"),
    ]);
    expect(project).toBe(packaged);

    const stop = (await sharedSection(packaged, "stop-line")).replace(/\s+/gu, " ");
    const compact = packaged.replace(/\s+/gu, " ");
    expect(compact).toContain("use [code-review's stop line][code-stop-line], before any pass too. Never skip a review yourself.");
    expect(stop).toContain("approved fixes are still made unless the Owner withdrew them");
    expect(stop).toContain("it survives its fixes and any movement after which the same content would land");
    expect(stop).toContain("A finding posted later on the pull request does not end it and is not taken in.");
    expect(stop).toContain("A required check, a blocking review or a required conversation still holds the merge");
    expect(compact).toContain("`accepted-stop` takes the [stop line][code-stop-line]");

    const triage = (await readRepositoryFile("packages/arc-framework/arc/system/methods/review-triage.md"))
      .replace(/\s+/gu, " ");
    expect(triage).toContain(
      "When a fix requires a fix check or complete pass, the recommendation covers that activity",
    );
    expect(triage).toContain("Its Decisions block leads with your `successorRecommendation` under `Recommended:`, then "
      + "carries the step the fixed head needs, naming each look it admits");
    expect(triage).toContain("as spend the approver may decline");
    expect(triage).toContain("confirmed there once before any pass is dispatched");

    const landing = sectionBetween(packaged, "5. **Settle the final head.**", "7. **Leave");
    const compactLanding = landing.replace(/\s+/gu, " ");
    expect(compactLanding).not.toContain("Read `arc review status --target <targetRef> --json` once");
    expect(compactLanding).not.toContain("`hostReview`");
    expect(compactLanding).toContain("Inspect the pull request's unresolved conversations before the ask");
    expect(compactLanding).toContain("before dismissing a review that requested changes, requesting another from its author, "
      + "or settling a thread outside ARC's own review");
    expect(compactLanding).toContain("arc review hosted dismiss - --json");
    expect(compactLanding).toContain("the act's verdict and any note");
    expect(landing).toMatch(softWrappedProse("the risk the Owner accepted, which is never a clean result"));
    expect(compactLanding).toContain("pass the approved request unchanged");
    expect(compactLanding).toContain("arc errand merge <slug> - --json");
  });

  it("covers Errand review outcomes and exact-target re-entry", async () => {
    const packaged = await readRepositoryFile(
      "packages/arc-framework/arc/system/workflows/arc/supplemental/run-errand.md",
    );
    expect(packaged).not.toContain("arc review changeset resolve");
    const prePublication = sectionBetween(packaged, "1. **Compose the review request**", "3. **Publish the Errand.**");
    expect(prePublication).toContain("[code-findings-round]");
    for (const outcome of ["`ready / local-prepare`", "`awaiting-change-request / open-change-request`", "`no-op / none`",
      "`approval-required / obtain-ceiling-override`"]) expect(prePublication).toContain(outcome);
    // the lane offers another pass at a covered head, so the acts say what is owed
    expect(prePublication).toMatch(softWrappedProse("so don't resolve the lane again to find out"));
    const round = await sharedSection(packaged, "findings-round");
    expect(round).toContain("arc review respond -");
    expect(round).toContain("the caller's review-fix quality request");
    expect(round).toMatch(softWrappedPattern(/quality\s+request[\s\S]*actual\s+new\s+target/iu));
    expect(prePublication).not.toContain("`chunk-pending / continue-chunks`");
    expect(round).toMatch(softWrappedPattern(/complete\s+no-action\s+record-only\s+set[\s\S]*approval\s+for\s+its\s+exact\s+target/iu));

    const openPr = sectionBetween(
      packaged,
      "4. **Enter the open PR.**",
      "5. **Settle the final head.**",
    );
    expect(openPr).toMatch(softWrappedProse("only when the push result named `deferredSources`, or when Step 5 owes a hosted read"));
    expect(openPr).toMatch(softWrappedProse("Send the request whole, with its vehicle and launch"));
    expect(openPr).toMatch(softWrappedProse("push the checked fix first"));
    expect(openPr).not.toMatch(softWrappedPattern(/review-suspension|promoted\s+watcher|bounded\s+schedule/u));

  });

});
