/** every review and landing command reads first as text, and prints its one JSON result behind `--json` */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { z } from "zod";
import { ErrandMergeCommandResultSchema } from "../../src/handlers/errand-merge.js";
import type { KernelRegistry } from "../../src/lib/kernel/index.js";
import { BaseMergePrintedResultSchema } from "../../src/scripts/base/merge-continuation.js";
import { IntegrationCheckpointPrintedResultSchema } from "../../src/scripts/integration/checkpoint-continuation.js";
import { IntegrationMergeResultSchema } from "../../src/scripts/integration/merge.js";
import { ChangeRequestOpenResultSchema } from "../../src/scripts/review-gate/change-request-open.js";
import { ChangeRequestResolvePrintedResultSchema, ChecksAwaitPrintedResultSchema }
  from "../../src/scripts/review-gate/change-request-continuations.js";
import { registerReviewCommandEnvelopeSchemas } from "../../src/scripts/review-gate/core/review-command-envelope-registry.js";
import { ReviewCommandErrorEnvelopeSchema } from "../../src/scripts/review-gate/core/review-command-envelope.js";
import { ReviewLaunchEnvelopeSchema } from "../../src/scripts/review-gate/core/review-launch-command-schema.js";
import { SingletonPrePublicationResultSchema } from "../../src/scripts/review-gate/policy/singleton-pre-publication-result.js";
import { ReviewStatusCommandResultSchema } from "../../src/scripts/review-gate/status.js";
import { withoutProjectionNotices } from "../helpers/review-result-reading.js";
import { runArcNoTty, runArcWithStdin } from "./helpers.js";
import { timeLimit } from "../helpers/time-limit.js";

const oid = "a".repeat(40);
const checkpoint = `checkpoint-v1:${oid}:sha256:${"b".repeat(64)}`;
// each refusal took under a second on a shared Linux runner; the limits allow more than ten times that
const cliLimit = process.platform === "win32" ? timeLimit("derived65685ms") : timeLimit("derived29193ms");
const tableLimit = process.platform === "win32" ? timeLimit("derived2525117ms") : timeLimit("derived1122275ms");

function envelope(id: string): z.ZodType {
  const envelopes = new Map<string, z.ZodType>();
  const registry = { register: (schema: z.ZodType, meta: { id: string }) => { envelopes.set(meta.id, schema); } };
  registerReviewCommandEnvelopeSchemas(registry as unknown as KernelRegistry);
  const schema = envelopes.get(id);
  if (schema === undefined) throw new Error(`No registered review envelope ${id}`);
  return z.union([schema, ReviewCommandErrorEnvelopeSchema]);
}

/** a refusal each command in the continuation inventory gives outside a project or for an empty request */
const REFUSALS: { args: string[]; stdin?: unknown; schema: z.ZodType }[] = [
  ...[
    ["readiness", "review-readiness-envelope"], ["lane", "read", "review-lane-read-envelope"],
    ["adversarial", "record", "review-adversarial-record-envelope"], ["resolve", "review-resolve-envelope"],
    ["stop", "review-stop-envelope"], ["local", "prepare", "review-local-prepare-envelope"],
    ["local", "attest", "review-local-attest-envelope"], ["local", "cancel", "review-local-cancel-envelope"],
    ["local", "resume", "review-local-resume-envelope"], ["respond", "review-respond-envelope"],
    ["reduce", "review-reduce-envelope"], ["hosted", "request", "review-hosted-request-envelope"],
    ["hosted", "await", "review-hosted-await-envelope"], ["hosted", "settle", "review-hosted-settle-envelope"],
    ["hosted", "dismiss", "review-hosted-dismiss-envelope"],
  ].map(words => ({ args: ["review", ...words.slice(0, -1), "-"], stdin: {}, schema: envelope(words.at(-1) ?? "") })),
  { args: ["review", "launch", "-"], stdin: {}, schema: z.union([ReviewLaunchEnvelopeSchema, ReviewCommandErrorEnvelopeSchema]) },
  { args: ["review", "status", "--target", "{}"], schema: ReviewStatusCommandResultSchema },
  { args: ["review", "change-request", "resolve", "--head-ref", "feat/x", "--head-sha", oid], schema: ChangeRequestResolvePrintedResultSchema },
  { args: ["review", "change-request", "open", "--head-ref", "feat/x", "--head-sha", oid, "--title-file", "title.txt",
    "--body-file", "body.txt"], schema: ChangeRequestOpenResultSchema },
  { args: ["review", "checks", "await", "--repository", "owner/repo", "--pull-request", "1", "--head-sha", "not-an-oid"],
    schema: ChecksAwaitPrintedResultSchema },
  { args: ["review", "pre-publication", "example"],
    schema: z.union([SingletonPrePublicationResultSchema, ReviewCommandErrorEnvelopeSchema]) },
  { args: ["integrate", "checkpoint", "example"], schema: IntegrationCheckpointPrintedResultSchema },
  { args: ["integrate", "merge", "example", "--checkpoint", checkpoint], schema: IntegrationMergeResultSchema },
  { args: ["base", "merge", "--expected-base", oid, "--expected-head", oid], schema: BaseMergePrintedResultSchema },
  { args: ["errand", "merge", "example", "-"], stdin: {}, schema: ErrandMergeCommandResultSchema },
];

let cwd: string;
beforeAll(async () => { cwd = await mkdtemp(join(tmpdir(), "arc-result-readings-")); });
afterAll(async () => { await rm(cwd, { recursive: true, force: true }); });

const run = (args: string[], stdin: unknown) => stdin === undefined
  ? runArcNoTty(args, cwd, { timeout: cliLimit }) : runArcWithStdin(args, cwd, JSON.stringify(stdin), { timeout: cliLimit });

it("prints each command's refusal as a reading on stderr, and its one JSON result on stdout with --json", async () => {
  for (const { args, stdin, schema } of REFUSALS) {
    const command = args.join(" ");
    const [reading, json] = [await run(args, stdin), await run([...args, "--json"], stdin)];

    expect(reading.exitCode, command).not.toBe(0);
    expect(json.exitCode, command).toBe(reading.exitCode);
    expect(reading.stdout, command).toBe("");
    const lines = withoutProjectionNotices(reading.stderr).split("\n").filter(line => line !== "");
    expect(lines[0], command).toMatch(/^(refused|blocked)\b/u);
    expect(lines.some(line => line.startsWith("{")), command).toBe(false);

    const printed = json.stdout.trim().split("\n");
    expect(printed, command).toHaveLength(1);
    const result = schema.safeParse(JSON.parse(printed[0] ?? "null"));
    expect(result.error?.issues ?? [], command).toEqual([]);
    expect(withoutProjectionNotices(json.stderr).trim(), command).toBe("");
  }
}, tableLimit);
