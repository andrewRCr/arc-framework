/** what `arc review resolve` answers once an Errand's act is ready, in the form its own schema takes */
import { ReviewResolveCommandEnvelopeSchema } from "../../src/scripts/review-gate/review-resolve-envelope.js";

/** the claim that `runErrand` opens its Errand under */
export const CLAIM = "ab".repeat(16);
/** the base branch's head as review last saw it */
export const BASE_TIP = "b".repeat(40);

type Json = ReturnType<typeof JSON.parse>;
const terms = (sources: readonly string[]) => ({ sources, standardReview: { obligation: "required", count: 1, retrigger: "full-final" }, reads: { criteria: false, code: sources.length > 0 },
  afterApprovedFix: { read: "fresh", source: "read-source-rule" } });
const facts = (head: string, closure: object, sources: readonly string[]) => ({ schemaVersion: 1, mode: "review-resolve", diagnostics: [], headSha: head, baseTipSha: BASE_TIP,
  closure: { blockers: [], retired: [], comparison: { kind: "none" }, ...closure }, reviewTerms: terms(sources) });
/** check a made result by the schema of a real one, so that no test passes on a form review never gives */
function checked(result: object): Record<string, Json> { return ReviewResolveCommandEnvelopeSchema.parse(result) as Record<string, Json>; }

/** the review an Errand's act credits where a pass read it */
export const creditedAt = (head: string) => ({ creditedLook: { producerId: "review-pass-1", headSha: head } });
/** what review holds where a person accepted its risk */
export const ACCEPTED = { acceptedStop: { kind: "holds", decisionKey: `sha256:${"d".repeat(64)}` } };

/** the publication of a head, which the verb named here pushes and opens */
export function readyPush(head: string, { closure = creditedAt(head), sources = ["delegated-agent"], changes = {} }: { closure?: object; sources?: readonly string[]; changes?: object } = {}): Record<string, Json> {
  const request = { schemaVersion: 1, errandAct: "push", lane: "standard", target: { repository: "example/project", pullRequest: null, headSha: head } };
  return checked({ ...facts(head, closure, sources), errandAct: "push", state: "act-ready", nextAction: "push", continuation: { invariant: "The push is ready at this head.", text: "Open it.",
    argv: ["arc", "review", "change-request", "open", "--head-ref", "chore/tidy-imports", "--head-sha", head, "--title-file", "<title-file>", "--body-file", "<body-file>", "-"], stdin: request }, ...changes });
}

/** the merge of a head, with its method filled in unless `method` is null */
export function readyMerge(head: string, { method = "merge", closure = creditedAt(head), sources = ["delegated-agent"], pullRequest = 42, changes = {} }:
{ method?: "merge" | "squash" | null; closure?: object; sources?: readonly string[]; pullRequest?: number; changes?: object } = {}): Record<string, Json> {
  const draft = { schemaVersion: 1, identity: { slug: "tidy-imports", claimId: CLAIM, branch: "chore/tidy-imports", generation: `errand-v1/tidy-imports/${CLAIM}` },
    approvedTarget: { repository: "example/project", pullRequest, baseRef: "main", headRef: "chore/tidy-imports", headSha: head }, lane: "reviewed",
    ...method === null ? {} : { mergeMethod: { method, policyFingerprint: `sha256:${"c".repeat(64)}` } } };
  return checked({ ...facts(head, closure, sources), errandAct: "merge", state: "act-ready", nextAction: "request-approval", verdict: "allowed",
    continuation: { invariant: "Review is closed.", text: "Merge it.", argv: ["arc", "errand", "merge", "tidy-imports", "-", "--json"], stdin: draft,
      supply: [{ path: ["mergeMethod"], detail: "The method that `arc review merge-method resolve --base main` returns." }] }, ...changes });
}
