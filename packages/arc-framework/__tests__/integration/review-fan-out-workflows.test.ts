/** Shipped workflow contracts for typed hosted-review fan-out. */

import { codeReviewSection } from "../helpers/code-review-section.js";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { indexOfSoftWrappedProse, softWrappedPattern, softWrappedProse } from "../helpers/soft-wrapped-prose.js";

const ROOT = resolve(import.meta.dirname, "../../../..");
const paths = {
  delivery: [
    "packages/arc-framework/arc/system/workflows/arc/supplemental/deliver-stack.md",
    ".arc/system/workflows/arc/supplemental/deliver-stack.md",
  ],
  integration: [
    "packages/arc-framework/arc/system/workflows/arc/design-unit-lifecycle/integrate-design-unit.md",
    ".arc/system/workflows/arc/design-unit-lifecycle/integrate-design-unit.md",
  ],
  preparation: [
    "packages/arc-framework/arc/system/workflows/arc/design-unit-lifecycle/prepare-design-unit.md",
    ".arc/system/workflows/arc/design-unit-lifecycle/prepare-design-unit.md",
  ],
} as const;

async function copies(kind: keyof typeof paths): Promise<readonly [string, string]> {
  const [packaged, project] = await Promise.all(paths[kind].map((path) => readFile(resolve(ROOT, path), "utf8")));
  return [packaged!, project!];
}

function reviewSection(workflow: string, start: string, end: string): string {
  const startIndex = start.startsWith("#")
    ? workflow.indexOf(start)
    : indexOfSoftWrappedProse(workflow, start);
  const endIndex = end.startsWith("#")
    ? workflow.indexOf(end, startIndex + 1)
    : indexOfSoftWrappedProse(workflow, end, startIndex + 1);
  expect(startIndex).toBeGreaterThanOrEqual(0);
  expect(endIndex).toBeGreaterThan(startIndex);
  return workflow.slice(startIndex, endIndex);
}

function expectTypedProgression(section: string, workflow: string, method: string): void {
  const hosted = codeReviewSection(workflow, "hosted-await-and-settlement", method);
  const local = codeReviewSection(workflow, "local-operation", method);
  const ceiling = codeReviewSection(workflow, "ceiling-override", method).replace(/\s+/gu, " ");
  const commands = ["arc review hosted request -", "arc review hosted await -", "arc review hosted settle -"];
  const positions = commands.map(command => hosted.indexOf(command));
  expect(section).toContain("arc review status");
  expect(positions.every(position => position >= 0)).toBe(true);
  expect(positions).toEqual([...positions].sort((left, right) => left - right));
  expect(section).toMatch(softWrappedProse("Dispatch only on `nextAction`"));
  for (const action of ["review-hosted-request", "review-local-prepare", "review-local-resume"]) {
    expect(section).toContain(action);
  }
  expect(section).toContain("arc review local prepare -");
  expect(local).toContain("arc review local resume -");
  expect(section).toMatch(/action` unchanged[\s\S]*`deliveryAdmission/iu);
  const preparation = section.slice(section.indexOf("`review-local-prepare` returns"),
    section.indexOf("`respond-to-findings`"));
  expect(preparation).not.toContain("memberHeadObjectId");
  expect(section).toMatch(/local operation[\s\S]*(?:same status scope|arc review status)/iu);
  expect(section).toContain("--ceiling-override");
  expect(ceiling).toContain("Render the exact consequence");
  expect(ceiling).toContain("then stop. Only explicit approval of that consequence admits its one complete pass");
  expect(section).toContain("resolve-review-applicability");
  expect(section).toContain("arc candidate applicability resolve");
  expect(hosted).toContain("actions unchanged");
  expect(hosted.replace(/\s+/gu, " ")).toContain("retains the newly returned `action` unchanged");
  expect(hosted).toContain("payload.hostedSettlementPlan.actorIdentity");
  expect(hosted).toContain("payload.hostedFixTarget");
  expect(hosted).toMatch(/delivery-member-advanced[\s\S]*delivery-member-current/iu);
  expect(section).toMatch(softWrappedProse("typed discharge conjunction"));
  expect(section).not.toMatch(
    /for\s+each\s+(?:retained\s+)?member|enumerate\s+(?:the\s+)?members|priorAttemptId|priorHead|currentHead|priorBase|currentBase|projectionDigest|residualDigest/iu,
  );
  expect(section).not.toMatch(/arc review (?:delivery|fan-?out|member)\b/iu);
}

describe("hosted review fan-out workflow", () => {
  it("keeps package/project parity and typed progression in the delivery workflow", async () => {
    const [packaged, project] = await copies("delivery");
    expect(project).toBe(packaged);
    const section = reviewSection(
      packaged,
      "### Settle exact member review authority",
      "Only a native arm admitted",
    );
    const method = await readFile(resolve(ROOT, "packages/arc-framework/arc/system/methods/code-review.md"), "utf8");
    expectTypedProgression(section, packaged, method);
    expect(section).toMatch(softWrappedPattern(/typed\s+settled\s+variant\s+without\s+a\s+conjunction\s+is\s+also\s+authoritative/iu));
    expect(packaged.indexOf("arc delivery native land-prepare -"))
      .toBeGreaterThan(packaged.indexOf("arc review status"));
    expect(packaged.indexOf("arc delivery land prepare -"))
      .toBeGreaterThan(packaged.indexOf("arc review status"));
    expect(packaged.indexOf("arc delivery land apply -"))
      .toBeGreaterThan(packaged.indexOf("arc delivery land prepare -"));
  });

  it("keeps package/project parity and typed progression through integration's member reviews", async () => {
    const [integration, installedIntegration] = await copies("integration");
    expect(installedIntegration).toBe(integration);
    const [packaged, project] = await copies("preparation");
    expect(project).toBe(packaged);
    const entryDispatch = reviewSection(
      integration,
      "Dispatch only on the returned route.",
      "Resolve the branch head",
    );
    expect(entryDispatch).toMatch(
      softWrappedPattern(/resolve-delivery-status[\s\S]*Step\s+2[\s\S]*do\s+not\s+resolve\s+a\s+singleton\s+change\s+request/iu),
    );
    expect(entryDispatch).toMatch(
      softWrappedPattern(/candidate-renewal-required[\s\S]*attestationAction[\s\S]*requires\s+`unchanged`[\s\S]*without\s+replaying[\s\S]*verification/iu),
    );
    expect(entryDispatch).toMatch(
      softWrappedPattern(/candidate-verification-required[\s\S]*verification\s+closeout[\s\S]*no[\s\S]*attestation\s+or\s+review\s+action/iu),
    );
    const section = reviewSection(
      packaged,
      "Read `integrationBoundary.reservation`",
      "While a hosted await is live",
    );
    const method = await readFile(resolve(ROOT, "packages/arc-framework/arc/system/methods/code-review.md"), "utf8");
    expectTypedProgression(section, packaged, method);
    expect(section).toContain("`action.scopeSelection.mode` is `chunked`");
    const chunk = codeReviewSection(packaged, "chunk-gate", method).replace(/\s+/gu, " ");
    expect(chunk).toContain("contract-closed chunks, the dedicated seam, and a fresh aggregate");
    expect(chunk).toContain("attest only the aggregate result, never partial chunks or seam reports");
    expect(section).toMatch(
      softWrappedPattern(/terminusAction[\s\S]*arc review terminus accept -[\s\S]*recorded\s+\/\s+continue[\s\S]*exact-replay\s+\/\s+continue[\s\S]*refused\s+\/\s+rerun-status/iu),
    );
    const terminusSection = reviewSection(
      section,
      "When the Owner accepts any returned delivery-member terminus",
      "`review-hosted-request` enters",
    );
    expect(terminusSection).not.toContain("commit-boundary");
    expect(terminusSection).toMatch(
      softWrappedPattern(/recorded\s+\/\s+continue[\s\S]*exact-replay\s+\/\s+continue[\s\S]*refused\s+\/\s+rerun-status[\s\S]*create\s+no\s+new\s+head\s+and\s+re-enter\s+status\s+directly/iu),
    );
    expect(section).toMatch(
      softWrappedPattern(/review-hosted-request[\s\S]*review-local-prepare[\s\S]*terminusAction[\s\S]*optional\s+Owner\s+alternative[\s\S]*absent\s+explicit\s+acceptance[\s\S]*review\s+action\s+unchanged/iu),
    );
    expect(section).toMatch(
      softWrappedProse("When `resolve-review-applicability` carries `terminusAction`, surface that exact Owner alternative first."),
    );
    expect(section).toMatch(
      softWrappedPattern(/Owner\s+alternative\s+first[\s\S]*Absent[\s\S]*explicit\s+acceptance[\s\S]*selectionAction/iu),
    );
    expect(section).toMatch(/terminus[\s\S]*never[\s\S]*(?:clean|converged)/iu);
    const deliveryResume = section.indexOf("`resolve-delivery-status`");
    const otherActions = section.indexOf("Every other boundary action stops", deliveryResume);
    expect(deliveryResume).toBeGreaterThanOrEqual(0);
    expect(otherActions).toBeGreaterThan(deliveryResume);
    const publicDeliveryResume = section.slice(deliveryResume, otherActions);
    expect(section).toMatch(softWrappedProse("selects the first outstanding retained member"));
    expect(publicDeliveryResume).toContain("integrationBoundary.nextAction.command");
    expect(publicDeliveryResume).not.toContain("arc review pre-publication");
  });
});
