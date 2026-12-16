/** Named native status reads the boundary without materialized operational records. */
import { expect, it, onTestFinished, vi } from "vitest";
import { handleLifecycleStatus } from "../../src/handlers/status/lifecycle.js";
import { StatusCommandInputSchema } from "../../src/handlers/status/input.js";
import { createSessionStatusContext } from "../../src/handlers/status/session-context.js";
import { createRawGitExec } from "../../src/lib/io-context.js";
import { canonicalDigest } from "../../src/lib/kernel/index.js";
import { IntegrationBoundaryLocusV2Schema } from "../../src/scripts/review-gate/policy/integration-boundary-locus-v2.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { boundaryV2Fixture } from "../fixtures/review-boundary.js";
import { frontlinePolicyBoundaryV1, frontlineResolverBoundaryV2 } from "../fixtures/stored-frontline/boundaries-and-replay.js";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { recordKey } from "../helpers/store/model.js";

async function readNamedStatus(boundaryBytes: string, retainedVersionOne = false) {
  const h = await createReviewRepositoryHarness();
  onTestFinished(h.cleanup);
  const { cwd, exec } = h.native;
  await exec("git", ["config", "arc.identity", "test-user"], { cwd });
  await h.reference.seedProject("123e4567-e89b-42d3-a456-426614174099");
  const meta = await h.reference.seedMeta("example", { state: "Integrating", branch: null, currentWorkflow: "integrate-work-unit" });
  const reference = recordReferences["review/integration-boundary"](meta.reference.owner);
  if (retainedVersionOne) {
    await h.reference.seedBoundary(meta.reference.owner, IntegrationBoundaryLocusV2Schema.parse(boundaryV2Fixture()));
    // The current store can read this older record but refuses new version-one writes.
    const record = h.reference.store.state.records.get(recordKey(reference));
    if (record === undefined) throw new Error("Missing boundary record");
    record.content = boundaryBytes;
  } else {
    await h.reference.seed(reference, boundaryBytes);
  }
  const before = await h.reference.store.version();
  const raw = createRawGitExec(cwd);
  const context = await createSessionStatusContext(cwd, exec, raw, raw, undefined, { store: h.reference.store });
  let output = "";
  const stdout = vi.spyOn(process.stdout, "write").mockImplementation(value => { output += String(value); return true; });
  onTestFinished(() => stdout.mockRestore());
  const input = StatusCommandInputSchema.parse({ slug: "example", json: true });
  if (input.slug === undefined) throw new Error("Expected a named status request");
  await handleLifecycleStatus(context, input.slug, input);
  expect(await h.reference.store.version()).toEqual(before);
  expect((await exec("git", ["diff", "--cached", "--name-only"], { cwd })).stdout.trim()).toBe("");
  return JSON.parse(output) as Record<string, unknown>;
}

it("reports the stored publication push for a work unit with no holding checkout or projected boundary", async () => {
  const boundary = IntegrationBoundaryLocusV2Schema.parse({ ...boundaryV2Fixture("publication-pending"),
    readinessBinding: canonicalDigest({ readiness: 1 }) });
  expect(await readNamedStatus(JSON.stringify(boundary))).toMatchObject({
    slug: "example", state: "integrating", integrationBoundary: boundary,
  });
});

const standardContinuation = IntegrationBoundaryLocusV2Schema.parse({
  ...boundaryV2Fixture(),
  nextAction: frontlinePolicyBoundaryV1.expected.nextAction,
  postAttestContinuation: {
    reviewedHead: "a".repeat(40), nextAction: frontlinePolicyBoundaryV1.expected.nextAction,
  },
});
const frontlineContinuation = {
  ...standardContinuation,
  postAttestContinuation: {
    reviewedHead: "a".repeat(40), nextAction: frontlineResolverBoundaryV2.expected.nextAction,
  },
};

it.each([
  ["a standard post-attest continuation", JSON.stringify(standardContinuation), standardContinuation],
  ["a frontline post-attest continuation", JSON.stringify(frontlineContinuation), frontlineContinuation],
  ["a frontline resolver action", frontlineResolverBoundaryV2.bytes, frontlineResolverBoundaryV2.expected],
  ["a version-one frontline policy", frontlinePolicyBoundaryV1.bytes, frontlinePolicyBoundaryV1.expected],
] as const)("reports %s as stored in named JSON status", async (_label, bytes, expected) => {
  const status = await readNamedStatus(bytes, expected.schemaVersion === 1);
  expect(status).toMatchObject({ slug: "example", state: "integrating" });
  expect(status.integrationBoundary).toEqual(expected);
});
