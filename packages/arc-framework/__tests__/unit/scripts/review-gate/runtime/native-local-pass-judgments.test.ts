/** Ordinary local pass judgments read only the standard lane's stored extra-pass decisions. */
import { expect, it } from "vitest";

import { createNativeLocalPassJudgmentResolver } from "../../../../../src/scripts/review-gate/runtime/native-local-pass-judgments.js";
import type { LocalPrepareRequest } from "../../../../../src/scripts/review-gate/runtime/local-prepare.js";

type Context = Parameters<typeof createNativeLocalPassJudgmentResolver>[0];

function resolverWith(lane: "frontline" | "standard") {
  const decision = { lane, choice: { kind: "extra-pass", passCount: 1,
    precondition: { kind: "ceiling", targetBinding: { kind: "call-target" } } } };
  const nativeFacts = {
    decisions: { list: async () => ({ status: "complete", records: [{ value: decision }] }) },
    readProjectId: async (): Promise<never> => { throw new Error("The host's policy target was read"); },
  };
  const context = { input: {}, operationStore: { stateOffBranch: true, nativeFacts } } as unknown as Context;
  const resolve = createNativeLocalPassJudgmentResolver(context);
  if (resolve === undefined) throw new Error("Expected the native resolver");
  return resolve;
}

const request = { schemaVersion: 1, evaluatorIdentity: "reviewer",
  routingFacts: { contentKind: "code-bearing", reviewRisk: "routine", changeDeterminacy: "ordinary",
    ownership: "self", surfaceAuthority: "ordinary" }, policyJudgment: { scopeMode: "whole-target" } } as LocalPrepareRequest;

it("replays a local request unchanged past a stored frontline extra-pass decision", async () => {
  await expect(resolverWith("frontline")(request)).resolves.toBe(request);
});

it("reads the pass subject for a stored standard extra-pass decision", async () => {
  await expect(resolverWith("standard")(request)).rejects.toThrow("The host's policy target was read");
});
