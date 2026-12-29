/** GitHub branch rules for one target branch */

import { z } from "zod";

import type { BranchRules, BranchRulesPort } from "../../branch-rules.js";
import { runGhRead, type HostedProcessRunner } from "../../hosted/gh-process.js";
import { MergeMethodSchema, type MergeMethod } from "../../merge-method.js";
import {
  parseGhClassicStatusContexts,
  parseGhRulesetRules,
  startGhRequiredStatusPolicyRead,
  type GhRequiredStatusPolicy,
} from "./checks-await.js";

const QUERY = "query($owner:String!,$name:String!,$branch:String!,$ref:String!){repository(owner:$owner,name:$name){"
  + "mergeQueue(branch:$branch){id} ref(qualifiedName:$ref){"
  + "branchProtectionRule{requiresLinearHistory requiresConversationResolution requiresStatusChecks "
  + "requiredStatusCheckContexts requiresApprovingReviews requiresCommitSignatures requiresDeployments lockBranch} "
  + "refUpdateRule{requiresLinearHistory requiresConversationResolution requiredStatusCheckContexts "
  + "requiredApprovingReviewCount requiresCodeOwnerReviews requiresSignatures}}}}";

const classicFields = {
  requiresLinearHistory: z.boolean(),
  requiresConversationResolution: z.boolean(),
  requiredStatusCheckContexts: z.array(z.string()).nullable(),
};

const ClassicResponseSchema = z.object({
  errors: z.array(z.never()).optional(),
  data: z.object({
    repository: z.object({
      mergeQueue: z.object({ id: z.string().min(1) }).nullable(),
      ref: z.object({
        branchProtectionRule: z.object({
          ...classicFields,
          requiresStatusChecks: z.boolean(),
          requiresApprovingReviews: z.boolean(),
          requiresCommitSignatures: z.boolean(),
          requiresDeployments: z.boolean(),
          lockBranch: z.boolean(),
        }).nullable(),
        refUpdateRule: z.object({
          ...classicFields,
          requiredApprovingReviewCount: z.number().int().nullable(),
          requiresCodeOwnerReviews: z.boolean(),
          requiresSignatures: z.boolean(),
        }).nullable(),
      }),
    }),
  }),
});

const RuleSchema = z.object({
  type: z.string().trim().min(1),
  parameters: z.record(z.string(), z.unknown()).nullish(),
});

const PullRequestParametersSchema = z.object({
  required_review_thread_resolution: z.boolean().optional(),
  allowed_merge_methods: z.array(MergeMethodSchema).optional(),
});

// checks and reviews explain the first two; the rest govern the ref or the repository, never a pull request's merge
const excludedRules = new Set(["required_status_checks", "pull_request", "creation", "deletion", "non_fast_forward",
  "repository_create", "repository_delete", "repository_transfer", "repository_visibility"]);

interface RuleEvidence {
  threadsMustBeResolved: boolean;
  mergeQueue: boolean;
  otherRules: string[];
}

interface RulesetEvidence extends RuleEvidence {
  contexts: string[];
  allowedMethods: Set<MergeMethod>;
}

interface ClassicEvidence extends RuleEvidence {
  linearHistory: boolean;
}

type Read<T> = { value: T; unread: null } | { value: null; unread: string };

function decode<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const path = issue?.path.join(".");
  throw new Error(path ? `Malformed response at ${path}.` : "Malformed response.");
}

function rulesetEvidence(stdout: string): RulesetEvidence {
  const { rules, contexts } = parseGhRulesetRules(stdout);
  const entries = rules.map((rule) => decode(RuleSchema, rule));
  const types = new Set(entries.map((rule) => rule.type));
  const pullRequests = entries.filter((rule) => rule.type === "pull_request")
    .map((rule) => decode(PullRequestParametersSchema, rule.parameters ?? {}));
  const allowedMethods = new Set(MergeMethodSchema.options.filter((method) =>
    pullRequests.every((rule) => rule.allowed_merge_methods?.includes(method) ?? true)));
  if (types.has("required_linear_history")) allowedMethods.delete("merge");
  return {
    contexts,
    allowedMethods,
    threadsMustBeResolved: pullRequests.some((rule) => rule.required_review_thread_resolution === true),
    mergeQueue: types.has("merge_queue"),
    otherRules: [...types].filter((type) => !excludedRules.has(type)).map((type) => type.replaceAll("_", " ")),
  };
}

function classicEvidence(stdout: string): ClassicEvidence {
  const { data } = decode(ClassicResponseSchema, JSON.parse(stdout) as unknown);
  const { mergeQueue, ref: { branchProtectionRule, refUpdateRule } } = data.repository;
  const rule = branchProtectionRule ?? refUpdateRule;
  const linearHistory = rule?.requiresLinearHistory ?? false;
  const signatures = branchProtectionRule === null
    ? refUpdateRule?.requiresSignatures
    : branchProtectionRule.requiresCommitSignatures;
  const otherRules = [
    ...(linearHistory ? ["required linear history"] : []),
    ...(signatures ? ["required signatures"] : []),
    ...(branchProtectionRule?.requiresDeployments ? ["required deployments"] : []),
    ...(branchProtectionRule?.lockBranch ? ["lock branch"] : []),
    ...(mergeQueue === null ? [] : ["merge queue"]),
  ];
  return {
    linearHistory,
    threadsMustBeResolved: rule?.requiresConversationResolution ?? false,
    mergeQueue: mergeQueue !== null,
    otherRules,
  };
}

async function readClassicEvidence(
  runner: HostedProcessRunner,
  repository: string,
  branch: string,
  signal: AbortSignal,
): Promise<ClassicEvidence> {
  const [owner, name] = repository.split("/");
  const output = await runGhRead(runner, "GraphQL classic branch protection and merge queue", [
    "api", "graphql",
    "--raw-field", `query=${QUERY}`,
    "--raw-field", `owner=${owner ?? ""}`,
    "--raw-field", `name=${name ?? ""}`,
    "--raw-field", `branch=${branch}`,
    "--raw-field", `ref=refs/heads/${branch}`,
  ], { signal });
  return classicEvidence(output.stdout);
}

async function readPart<T>(label: string, read: Promise<T>): Promise<Read<T>> {
  try {
    return { value: await read, unread: null };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { value: null, unread: `Could not read GitHub ${label}. ${detail}` };
  }
}

function requiredStatusCheck(
  policy: GhRequiredStatusPolicy | null,
  classic: string[] | null,
  rulesets: RulesetEvidence | null,
): BranchRules["requiredStatusCheck"] {
  if (policy !== null && classic !== null && rulesets !== null) {
    return policy.contexts.length > 0 ? "named" : "none";
  }
  if (classic?.length || rulesets?.contexts.length) return "named";
  return "unknown";
}

function eitherRequires(first: boolean | undefined, second: boolean | undefined): boolean | null {
  if (first === true || second === true) return true;
  return first === false && second === false ? false : null;
}

function methodAllowed(
  method: MergeMethod,
  rulesets: RulesetEvidence | null,
  classic: ClassicEvidence | null,
): boolean | null {
  if (rulesets?.allowedMethods.has(method) === false) return false;
  if (method === "merge" && classic?.linearHistory === true) return false;
  return rulesets === null || (method === "merge" && classic === null) ? null : true;
}

/** read the rules for one branch, keeping evidence from each successful source */
export async function readGhBranchRules(
  runner: HostedProcessRunner,
  repository: string,
  branch: string,
  signal: AbortSignal,
): Promise<BranchRules> {
  signal.throwIfAborted();
  const status = startGhRequiredStatusPolicyRead(runner, repository, branch, signal);
  const [statusClassic, rulesets, classic, policy] = await Promise.all([
    readPart("classic status checks", status.branch.then(({ stdout }) => parseGhClassicStatusContexts(stdout))),
    readPart("rulesets", status.rules.then(({ stdout }) => rulesetEvidence(stdout))),
    readPart("classic protection and merge queue", readClassicEvidence(runner, repository, branch, signal)),
    status.policy.catch(() => null),
  ]);
  signal.throwIfAborted();
  const rules = rulesets.value;
  const protection = classic.value;
  return {
    requiredStatusCheck: requiredStatusCheck(policy, statusClassic.value, rules),
    threadsMustBeResolved: eitherRequires(rules?.threadsMustBeResolved, protection?.threadsMustBeResolved),
    mergeQueue: eitherRequires(rules?.mergeQueue, protection?.mergeQueue),
    mergeMethods: {
      merge: methodAllowed("merge", rules, protection),
      rebase: methodAllowed("rebase", rules, protection),
      squash: methodAllowed("squash", rules, protection),
    },
    otherRules: [...new Set([...(rules?.otherRules ?? []), ...(protection?.otherRules ?? [])])].sort(),
    unread: [statusClassic.unread, rulesets.unread, classic.unread].filter((failure) => failure !== null),
  };
}

/** create the GitHub branch-rules port */
export function createGhBranchRulesPort(runner: HostedProcessRunner): BranchRulesPort {
  return { read: (repository, branch, signal) => readGhBranchRules(runner, repository, branch, signal) };
}
