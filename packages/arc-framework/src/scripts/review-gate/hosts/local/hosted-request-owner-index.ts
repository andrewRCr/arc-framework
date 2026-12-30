/** Keyed owner lookup for a hosted request before current checkout context is consulted. */

import { z } from "zod";
import { sameOwner, type OwnerIdentity } from "../../../../lib/store/identity.js";
import { NativeReviewOperationReferenceSchema } from "../../core/review-operation-reference.js";
import { CanonicalDigestSchema } from "../../../../lib/kernel/schema/vocabulary.js";

import type { GitCommonStatePublisher } from "../../../../lib/git-common-state.js";
import { canonicalDigest, canonicalize, type CanonicalDigest } from "../../../../lib/kernel/index.js";
import { LaneSubjectLineageSchema, type LaneSubjectLineage } from "../../core/lane-admission.js";
import { HostedRequestEnvelopeSchema, type HostedRequestEnvelope } from "../../hosted/request.js";
import { laneProgressOperationId } from "../../lane-progress.js";

const IndexRecordSchema = z.strictObject({
  schemaVersion: z.literal(1),
  semanticsVersion: z.literal("hosted-request-owner-index/v1"),
  fingerprint: CanonicalDigestSchema,
  repositoryId: z.string().min(1),
  workItem: NativeReviewOperationReferenceSchema.shape.workItem.optional(),
  lineage: LaneSubjectLineageSchema,
  operationId: z.string().min(1),
  logicalPass: z.number().int().positive(),
  completedPassesAtAdmission: z.number().int().nonnegative(),
  phase: z.enum(["reserved", "admitted"]),
});

export type HostedRequestOwnerIndexRecord = z.infer<typeof IndexRecordSchema>;
export type HostedRequestOwnerEntry = { record: HostedRequestOwnerIndexRecord; content: string };

const indexLocation = { root: "review-gate", namespace: "identity" } as const;
const indexPrefix = "hosted-request-owner-";

function fingerprint(repositoryId: string, request: HostedRequestEnvelope): CanonicalDigest {
  const parsed = HostedRequestEnvelopeSchema.parse(request);
  return canonicalDigest({
    domain: "arc.review.hosted-request-owner/v1",
    repositoryId,
    target: parsed.target,
    provider: parsed.provider,
    coverage: parsed.coverage,
    correctionScope: parsed.correctionScope ?? null,
    vehicle: parsed.vehicle ?? null,
  });
}

function name(digest: string): string {
  return `${indexPrefix}${digest.slice("sha256:".length)}.json`;
}

function expectedOperationId(
  repositoryId: string,
  request: HostedRequestEnvelope,
  lineage: LaneSubjectLineage,
): string {
  return laneProgressOperationId({
    lane: "standard",
    repositoryId,
    headSha: request.target.headSha,
    lineage,
  });
}

export class HostedRequestOwnerIndex {
  constructor(private readonly publisher: GitCommonStatePublisher) {}

  lockId(repositoryId: string, request: HostedRequestEnvelope): string {
    return `hosted-request-owner/${fingerprint(repositoryId, request)}`;
  }

  /** read the clone's exact hosted reservations without opening other identity records */
  async listOwnedEntries(repositoryId: string): Promise<readonly HostedRequestOwnerEntry[]> {
    const entries = await this.publisher.snapshot(indexLocation, indexPrefix);
    return entries.flatMap(entry => {
      if (!entry.name.startsWith(indexPrefix) || entry.kind !== "file") return [];
      const parsed = IndexRecordSchema.safeParse(tryDecodeIndex(entry.content));
      if (!parsed.success || parsed.data.repositoryId !== repositoryId || parsed.data.workItem?.type !== "work-item"
        || parsed.data.workItem.uid === undefined
        || name(parsed.data.fingerprint) !== entry.name) return [];
      return [{ record: parsed.data, content: entry.content }];
    });
  }

  /** verify that recovered admission terms prove this storage key and lane */
  matchesAdmission(record: HostedRequestOwnerIndexRecord, request: HostedRequestEnvelope, launchRequestId: CanonicalDigest | null): boolean {
    return record.operationId === expectedOperationId(record.repositoryId, request, record.lineage)
      && (record.fingerprint === launchRequestId || record.fingerprint === fingerprint(record.repositoryId, request));
  }

  /** remove only the observed version while the caller holds the original reservation lock */
  async removeObserved(entry: HostedRequestOwnerEntry): Promise<boolean> {
    return this.publisher.update(indexLocation, name(entry.record.fingerprint), current => current === entry.content
      ? { kind: "delete", result: true } : { kind: "keep", result: current === null });
  }

  /** read reservations for an exact work-item generation before looking at pending attempts */
  async listForOwner(repositoryId: string, owner: OwnerIdentity): Promise<readonly HostedRequestOwnerIndexRecord[]> {
    const reservations: HostedRequestOwnerIndexRecord[] = [];
    for (const entry of await this.publisher.snapshot(indexLocation)) {
      if (!entry.name.startsWith(indexPrefix)) continue;
      if (entry.kind !== "file") throw new Error(`Restore hosted owner index entry '${entry.name}', then retry.`);
      const record = IndexRecordSchema.safeParse(tryDecodeIndex(entry.content));
      if (!record.success || name(record.data.fingerprint) !== entry.name) {
        throw new Error(`Restore hosted owner index entry '${entry.name}', then retry.`);
      }
      if (record.data.repositoryId === repositoryId && record.data.workItem !== undefined && sameOwner(record.data.workItem, owner)) {
        reservations.push(record.data);
      }
    }
    return reservations;
  }

  async read(repositoryId: string, request: HostedRequestEnvelope, requestId?: CanonicalDigest): Promise<HostedRequestOwnerIndexRecord | null> {
    const digest = requestId ?? fingerprint(repositoryId, request);
    const raw = await this.publisher.read(indexLocation, name(digest));
    if (raw === null) return null;
    const record = IndexRecordSchema.parse(JSON.parse(raw) as unknown);
    if (record.fingerprint !== digest
      || record.repositoryId !== repositoryId
      || record.operationId !== expectedOperationId(repositoryId, request, record.lineage)) {
      throw new Error("Hosted request owner index does not match its keyed request.");
    }
    return record;
  }

  async reserve(input: {
    repositoryId: string;
    workItem?: OwnerIdentity;
    request: HostedRequestEnvelope;
    requestId?: CanonicalDigest;
    lineage: LaneSubjectLineage;
    logicalPass: number;
    completedPassesAtAdmission: number;
    oldAdmissionAbsent(existing: HostedRequestOwnerIndexRecord): Promise<boolean>;
    oldPassCompleted(existing: HostedRequestOwnerIndexRecord): Promise<boolean>;
  }): Promise<"reserved" | "existing" | "collision"> {
    const digest = input.requestId ?? fingerprint(input.repositoryId, input.request);
    const record = IndexRecordSchema.parse({
      schemaVersion: 1,
      semanticsVersion: "hosted-request-owner-index/v1",
      fingerprint: digest,
      repositoryId: input.repositoryId,
      ...(input.workItem === undefined ? {} : { workItem: input.workItem }),
      lineage: input.lineage,
      operationId: expectedOperationId(input.repositoryId, input.request, input.lineage),
      logicalPass: input.logicalPass,
      completedPassesAtAdmission: input.completedPassesAtAdmission,
      phase: "reserved",
    });
    return this.publisher.update(indexLocation, name(digest), async (raw) => {
      if (raw === null) {
        return { kind: "write", content: `${JSON.stringify(record)}\n`, result: "reserved" as const };
      }
      const existing = IndexRecordSchema.parse(JSON.parse(raw) as unknown);
      if (existing.fingerprint !== digest || existing.repositoryId !== input.repositoryId) {
        throw new Error("Hosted request owner index does not match its keyed request.");
      }
      if (existing.operationId !== expectedOperationId(input.repositoryId, input.request, existing.lineage)) {
        throw new Error("Hosted request owner index does not match its keyed owner.");
      }
      if (input.requestId !== undefined) {
        const sameRequest = existing.logicalPass === record.logicalPass && existing.operationId === record.operationId
          && existing.workItem !== undefined && record.workItem !== undefined && sameOwner(existing.workItem, record.workItem)
          && canonicalize(existing.lineage) === canonicalize(record.lineage);
        return { kind: "keep", result: sameRequest ? "existing" as const : "collision" as const };
      }
      // An owned reservation replaces an entry written before the flip, which names no owner.
      if (record.workItem !== undefined && existing.workItem === undefined) {
        return { kind: "write", content: `${JSON.stringify(record)}\n`, result: "reserved" as const };
      }
      if (existing.logicalPass === record.logicalPass
        && existing.operationId === record.operationId
        && canonicalize(existing.lineage) === canonicalize(record.lineage)) {
        return { kind: "keep", result: "existing" as const };
      }
      if (record.logicalPass > existing.logicalPass && await input.oldPassCompleted(existing)) {
        return { kind: "write", content: `${JSON.stringify(record)}\n`, result: "reserved" as const };
      }
      if (existing.phase === "reserved"
        && record.logicalPass === existing.logicalPass
        && await input.oldAdmissionAbsent(existing)) {
        return { kind: "write", content: `${JSON.stringify(record)}\n`, result: "reserved" as const };
      }
      return { kind: "keep", result: "collision" as const };
    });
  }

  async markAdmitted(input: {
    repositoryId: string;
    request: HostedRequestEnvelope;
    requestId?: CanonicalDigest;
    lineage: LaneSubjectLineage;
    logicalPass: number;
  }): Promise<void> {
    const digest = input.requestId ?? fingerprint(input.repositoryId, input.request);
    const operationId = expectedOperationId(input.repositoryId, input.request, input.lineage);
    await this.publisher.update(indexLocation, name(digest), (raw) => {
      if (raw === null) throw new Error("Hosted request admission has no reserved owner index.");
      const existing = IndexRecordSchema.parse(JSON.parse(raw) as unknown);
      if (existing.fingerprint !== digest
        || existing.repositoryId !== input.repositoryId
        || existing.operationId !== operationId
        || existing.logicalPass !== input.logicalPass
        || canonicalize(existing.lineage) !== canonicalize(input.lineage)) {
        throw new Error("Hosted request admission owner index changed before provider dispatch.");
      }
      return existing.phase === "admitted"
        ? { kind: "keep", result: undefined }
        : {
            kind: "write",
            content: `${JSON.stringify({ ...existing, phase: "admitted" })}\n`,
            result: undefined,
          };
    });
  }
}

function tryDecodeIndex(content: string): unknown {
  try {
    return JSON.parse(content) as unknown;
  } catch {
    return null;
  }
}
