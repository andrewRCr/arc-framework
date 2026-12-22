import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DeliveryStateV1Schema,
  type DeliveryPlanV1,
  type DeliveryStateV1,
} from "../../src/lib/delivery/schema.js";
import {
  RepositoryDeliveryPlanStore,
  RepositoryDeliveryStateStore,
} from "../../src/lib/delivery/local-stores.js";
import { DeliveryPlanV1Codec } from "../../src/lib/delivery/plan.js";
import type { DeliveryRenameTransitionSource } from "../../src/lib/delivery/plan-resolution.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { canonicalDigest } from "../../src/lib/kernel/index.js";
import { RepositoryDeliveryMemberLookup } from "../../src/scripts/review-gate/hosts/local/delivery-member-lookup.js";
import { resolveReviewHeadRef } from "../../src/scripts/review-gate/core/review-subject.js";
import {
  deliveryPlanFixture,
  deliveryStackPlanWithMemberTitlesFixture,
} from "../fixtures/delivery-plan.js";
import { deliveryStateFixture } from "../fixtures/delivery-state.js";
import { createTempRepo, makeCommit, makeGitExec } from "../helpers/integration.js";
import { denyRead } from "../helpers/deny-read.js";
import { removeGitBackedDirs } from "../helpers/temp-repo.js";
import { IN_REPO_STORE_OVERRIDE } from "../../src/lib/store/selection.js";
import type { Store } from "../../src/lib/store/contract.js";

const selection = vi.hoisted(() => ({ environment: null as Record<string, string> | null }));
vi.mock("../../src/lib/store/create.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../src/lib/store/create.js")>();
  return { ...original, createStore: (...args: Parameters<typeof original.createStore>) => selection.environment === null
    ? original.createStore(...args) : original.selectStore(args[0], selection.environment) };
});

const PLAN_ID = "8ddfd842-4c92-4ccb-9958-ae47b43e2c44";
const OTHER_PLAN_ID = "f7f35d3f-8d46-4443-b36b-c4e7d463d5b8";
const FIRST_HEAD = "a".repeat(40);
const SECOND_HEAD = "d".repeat(40);
const BASE = "c".repeat(40);
const TREE = "b".repeat(40);
const authority = { status: "established", ref: "refs/heads/main" } as const;

const roots: string[] = [];

afterEach(async () => {
  await removeGitBackedDirs(roots.splice(0));
});

async function repository(): Promise<{ cwd: string; lookup: RepositoryDeliveryMemberLookup }> {
  const cwd = await createTempRepo("arc-review-delivery-lookup-");
  roots.push(cwd);
  return {
    cwd,
    lookup: new RepositoryDeliveryMemberLookup({
      exec: makeGitExec(cwd),
      cwd,
      transitionSource: { enumerate: async () => ({ status: "ok", value: [] }) },
    }),
  };
}

function stateDirectory(cwd: string): string {
  return join(cwd, ".git", "arc", "delivery", "state");
}

async function writeStateRecord(cwd: string, recordName: string, content: string): Promise<void> {
  await mkdir(stateDirectory(cwd), { recursive: true });
  await writeFile(join(stateDirectory(cwd), recordName), content, "utf8");
}

async function publishStateOnly(cwd: string, value: DeliveryStateV1, expectedRevision = 0): Promise<void> {
  const store = new RepositoryDeliveryStateStore(
    new RepositoryGitCommonStatePublisher(makeGitExec(cwd), cwd),
  );
  const published = await store.publish(value.planId, value, expectedRevision);
  expect(published.status).toBe("ok");
}

async function publishPlan(cwd: string, plan: DeliveryPlanV1): Promise<void> {
  const store = new RepositoryDeliveryPlanStore(
    new RepositoryGitCommonStatePublisher(makeGitExec(cwd), cwd),
    DeliveryPlanV1Codec,
  );
  const published = await store.publishCurrent(plan.planId, plan, null);
  expect(published.status).toBe("ok");
}

async function publish(cwd: string, value: DeliveryStateV1, expectedRevision = 0): Promise<void> {
  const store = new RepositoryDeliveryPlanStore(
    new RepositoryGitCommonStatePublisher(makeGitExec(cwd), cwd),
    DeliveryPlanV1Codec,
  );
  const existing = await store.readCurrent(value.planId);
  expect(existing.status).toBe("ok");
  if (existing.status === "ok" && existing.value === null) {
    await publishPlan(cwd, deliveryPlanFixture(value.planId));
  }
  await publishStateOnly(cwd, value, expectedRevision);
}

function state(options: {
  readonly heads?: readonly string[];
  readonly planId?: string;
} = {}): DeliveryStateV1 {
  const planId = options.planId ?? PLAN_ID;
  const current = deliveryStateFixture(deliveryPlanFixture(planId));
  const heads = options.heads ?? [FIRST_HEAD, "e".repeat(40)];
  current.target = { ref: "refs/heads/main", coordinates: null };
  for (const [index, member] of current.members.entries()) {
    member.ref = `refs/heads/delivery/example/member-${index}`;
    member.coordinates = {
      base: BASE,
      head: heads[index] ?? "e".repeat(40),
      tree: TREE,
    };
  }
  return DeliveryStateV1Schema.parse(current);
}

describe("repository delivery member lookup", () => {
  it("resolves a plan's rename history through its default source both off the branch and before the flip", async () => {
    const cwd = await createTempRepo("arc-review-delivery-lookup-");
    roots.push(cwd);
    await makeCommit(cwd, "initial");
    const plan = deliveryPlanFixture();
    await publishPlan(cwd, plan);
    const lookup = (environment: Record<string, string>): RepositoryDeliveryMemberLookup => {
      selection.environment = environment;
      try { return new RepositoryDeliveryMemberLookup({ exec: makeGitExec(cwd), cwd }); } finally { selection.environment = null; }
    };

    await expect(lookup({}).resolveReservationRecords(plan.workUnitId, authority))
      .resolves.toEqual({ status: "planned", plan });
    await expect(lookup({ [IN_REPO_STORE_OVERRIDE]: "1" }).resolveReservationRecords(plan.workUnitId, authority))
      .resolves.toEqual({ status: "planned", plan });
  });

  it("reads rename history through the store it holds, after an explicit source", async () => {
    const cwd = await createTempRepo("arc-review-delivery-lookup-");
    roots.push(cwd);
    await makeCommit(cwd, "initial");
    const plan = deliveryPlanFixture();
    await publishPlan(cwd, plan);
    const exec = makeGitExec(cwd);
    const refusal = { code: "substrate-unreachable", condition: "The held store is unreachable.", remedy: { text: "Repair it." } };
    const held = {
      capabilities: { stateOffBranch: true },
      version: () => Promise.resolve({ status: "refused", refusal }),
    } as unknown as Store;
    const explicit: DeliveryRenameTransitionSource = { enumerate: () => Promise.resolve({ status: "ok", value: [] }) };

    await expect(new RepositoryDeliveryMemberLookup({ exec, cwd, store: held })
      .resolveReservationRecords(plan.workUnitId, authority)).resolves.toEqual({ status: "unavailable" });
    await expect(new RepositoryDeliveryMemberLookup({ exec, cwd, store: held, transitionSource: explicit })
      .resolveReservationRecords(plan.workUnitId, authority)).resolves.toEqual({ status: "planned", plan });
  });

  it("distinguishes absent, planned, and coherently bound reservation records", async () => {
    const { cwd, lookup } = await repository();
    const plan = deliveryPlanFixture();

    await expect(lookup.resolveReservationRecords(plan.workUnitId, authority))
      .resolves.toEqual({ status: "absent" });

    await publishPlan(cwd, plan);
    await expect(lookup.resolveReservationRecords(plan.workUnitId, authority))
      .resolves.toEqual({ status: "planned", plan });

    const current = deliveryStateFixture(plan);
    await publish(cwd, current);
    await expect(lookup.resolveReservationRecords(plan.workUnitId, authority))
      .resolves.toEqual({ status: "bound", plan, state: current });
  });

  it("reports duplicate plans and incoherent state as unavailable for reservation selection", async () => {
    const duplicate = await repository();
    const first = deliveryPlanFixture();
    const second = deliveryPlanFixture(OTHER_PLAN_ID);
    await publishPlan(duplicate.cwd, first);
    await publishPlan(duplicate.cwd, second);
    await expect(duplicate.lookup.resolveReservationRecords(first.workUnitId, authority))
      .resolves.toEqual({ status: "unavailable" });

    const incoherent = await repository();
    await publishPlan(incoherent.cwd, first);
    const wrongState = deliveryStateFixture(first);
    wrongState.boundPlan.planDigest = canonicalDigest({ wrong: "plan" });
    await publish(incoherent.cwd, wrongState);
    await expect(incoherent.lookup.resolveReservationRecords(first.workUnitId, authority))
      .resolves.toEqual({ status: "unavailable" });
  });

  it("refuses rename-resolved reservation intent whose stored identity no longer matches", async () => {
    const cwd = await createTempRepo("arc-review-delivery-rename-lookup-");
    roots.push(cwd);
    const plan = deliveryPlanFixture();
    await publishPlan(cwd, plan);
    const exec = makeGitExec(cwd);
    const renamed = new RepositoryDeliveryMemberLookup({
      cwd,
      exec,
      transitionSource: {
        enumerate: async () => ({
          status: "ok",
          value: [{
            subject: plan.workUnitId,
            outcome: { kind: "rename", targetSlug: "renamed-delivery-plan-record" },
          }],
        }),
      },
    });

    await expect(renamed.resolveReservationRecords("renamed-delivery-plan-record", authority))
      .resolves.toEqual({ status: "unavailable" });
    await expect(renamed.resolveReservationRecords(
      "renamed-delivery-plan-record",
      { status: "unestablished" },
    )).resolves.toEqual({ status: "unavailable" });

    const ambiguous = new RepositoryDeliveryMemberLookup({
      cwd,
      exec,
      transitionSource: {
        enumerate: async () => ({
          status: "ok",
          value: [
            {
              subject: plan.workUnitId,
              outcome: { kind: "rename", targetSlug: "renamed-delivery-plan-record" },
            },
            {
              subject: plan.workUnitId,
              outcome: { kind: "rename", targetSlug: "other-work-unit" },
            },
          ],
        }),
      },
    });
    await expect(ambiguous.resolveReservationRecords("renamed-delivery-plan-record", authority))
      .resolves.toEqual({ status: "unavailable" });
  });

  it("returns one coherent plan and state for terminal integration", async () => {
    const { cwd, lookup } = await repository();
    const plan = deliveryPlanFixture();
    const current = deliveryStateFixture(plan);
    await publishPlan(cwd, plan);
    await publish(cwd, current);

    await expect(lookup.resolveTerminalRecords(plan.workUnitId)).resolves.toEqual({
      status: "resolved",
      plan,
      state: current,
      stateRevision: 1,
    });
  });

  it("reports a work unit without a terminal delivery record as unbound", async () => {
    const { cwd, lookup } = await repository();
    const plan = deliveryPlanFixture();
    await publishPlan(cwd, plan);

    await expect(lookup.resolveTerminalRecords(plan.workUnitId))
      .resolves.toEqual({ status: "unbound" });
  });

  it("resolves a deliverable identity to the member's recorded binding", async () => {
    const { cwd, lookup } = await repository();
    const plan = deliveryPlanFixture();
    await publishPlan(cwd, plan);
    await publish(cwd, deliveryStateFixture(plan));

    await expect(lookup.resolveMemberByIdentity({
      planId: plan.planId,
      deliverableId: plan.members[0]!.deliverableId,
      workUnitId: plan.workUnitId,
    })).resolves.toEqual({
      status: "bound",
      member: {
        planId: plan.planId,
        deliverableId: plan.members[0]!.deliverableId,
        workUnitId: plan.workUnitId,
        base: "3".repeat(40),
        baseRef: "delivery-target",
        headRef: "member-1",
        head: "4".repeat(40),
        candidateHead: "5".repeat(40),
        successorHeads: ["5".repeat(40)],
        isFinalMember: false,
      },
    });
  });

  /**
   * Every bound head above a member, in position order — not just the nearest. Their order among themselves is
   * not guaranteed once a single-member republish has moved one, so a consumer bounding an advance needs all of
   * them; a member the state leaves unbound records no head and contributes none.
   */
  it("carries every bound head above a member, and skips one the state leaves unbound", async () => {
    const { cwd, lookup } = await repository();
    const plan = deliveryStackPlanWithMemberTitlesFixture(["first", "second", "third"]);
    const seeded = deliveryStateFixture(plan);
    const unboundMiddle = {
      ...seeded,
      members: seeded.members.map((member, index) => index === 1
        ? { ...member, coordinates: null }
        : member),
    };
    await publishPlan(cwd, plan);
    await publish(cwd, seeded);

    const identity = (index: number) => ({
      planId: plan.planId,
      deliverableId: plan.members[index]!.deliverableId,
      workUnitId: plan.workUnitId,
    });
    const headOf = (index: number) => seeded.members[index]!.coordinates!.head;

    await expect(lookup.resolveMemberByIdentity(identity(0))).resolves.toMatchObject({
      status: "bound",
      member: { successorHeads: [headOf(1), headOf(2)], isFinalMember: false },
    });
    await expect(lookup.resolveMemberByIdentity(identity(1))).resolves.toMatchObject({
      status: "bound",
      member: { successorHeads: [headOf(2)], isFinalMember: false },
    });
    await expect(lookup.resolveMemberByIdentity(identity(2))).resolves.toMatchObject({
      status: "bound",
      member: { successorHeads: [], isFinalMember: true },
    });

    await publish(cwd, unboundMiddle, 1);
    await expect(lookup.resolveMemberByIdentity(identity(0))).resolves.toMatchObject({
      status: "bound",
      member: { successorHeads: [headOf(2)] },
    });
  });

  it("reports a work unit no plan carries as a miss rather than an unavailability", async () => {
    const { cwd, lookup } = await repository();
    const plan = deliveryPlanFixture();
    await publishPlan(cwd, plan);
    await publish(cwd, deliveryStateFixture(plan));

    await expect(lookup.resolveMemberByIdentity({
      planId: plan.planId,
      deliverableId: plan.members[0]!.deliverableId,
      workUnitId: "ordinary-work-unit",
    })).resolves.toEqual({ status: "no-plan" });
  });

  it("reports a deliverable the resolved plan does not carry as an identity miss", async () => {
    const { cwd, lookup } = await repository();
    const plan = deliveryPlanFixture();
    await publishPlan(cwd, plan);
    await publish(cwd, deliveryStateFixture(plan));

    await expect(lookup.resolveMemberByIdentity({
      planId: plan.planId,
      deliverableId: deliveryPlanFixture(OTHER_PLAN_ID).members[0]!.deliverableId,
      workUnitId: plan.workUnitId,
    })).resolves.toEqual({ status: "not-in-plan" });
  });

  it("reports a planned member holding no binding as unbound inside its own plan", async () => {
    const plan = deliveryPlanFixture();
    const identity = {
      planId: plan.planId,
      deliverableId: plan.members[0]!.deliverableId,
      workUnitId: plan.workUnitId,
    };

    const unpublished = await repository();
    await publishPlan(unpublished.cwd, plan);
    await expect(unpublished.lookup.resolveMemberByIdentity(identity))
      .resolves.toEqual({ status: "in-plan-unbound" });

    const uncoordinated = await repository();
    const partial = deliveryStateFixture(plan);
    partial.members[0]!.coordinates = null;
    await publishPlan(uncoordinated.cwd, plan);
    await publish(uncoordinated.cwd, partial);
    await expect(uncoordinated.lookup.resolveMemberByIdentity(identity))
      .resolves.toEqual({ status: "in-plan-unbound" });
  });

  it("reports several matching plans and a bare root as unavailable", async () => {
    const plan = deliveryPlanFixture();
    const identity = {
      planId: plan.planId,
      deliverableId: plan.members[0]!.deliverableId,
      workUnitId: plan.workUnitId,
    };

    const duplicate = await repository();
    await publishPlan(duplicate.cwd, plan);
    await publishPlan(duplicate.cwd, deliveryPlanFixture(OTHER_PLAN_ID));
    await expect(duplicate.lookup.resolveMemberByIdentity(identity))
      .resolves.toEqual({ status: "unavailable" });

    const bare = await mkdtemp(join(tmpdir(), "arc-review-delivery-identity-bare-"));
    roots.push(bare);
    const outsideRepository = new RepositoryDeliveryMemberLookup({ exec: makeGitExec(bare), cwd: bare });
    await expect(outsideRepository.resolveMemberByIdentity(identity))
      .resolves.toEqual({ status: "unavailable" });
  });

  it("reports an unreadable record as unavailable", async () => {
    const plan = deliveryPlanFixture();
    const identity = {
      planId: plan.planId,
      deliverableId: plan.members[0]!.deliverableId,
      workUnitId: plan.workUnitId,
    };
    const unreadable = await repository();
    await publishPlan(unreadable.cwd, plan);
    await publish(unreadable.cwd, deliveryStateFixture(plan));
    const restoreUnreadable = await denyRead(stateDirectory(unreadable.cwd));
    try {
      await expect(unreadable.lookup.resolveMemberByIdentity(identity))
        .resolves.toEqual({ status: "unavailable" });
    } finally {
      await restoreUnreadable();
    }
  });

  it("admits the resolved plan in any case and refuses an asserted plan it is not", async () => {
    const { cwd, lookup } = await repository();
    const plan = deliveryPlanFixture();
    await publishPlan(cwd, plan);
    await publish(cwd, deliveryStateFixture(plan));
    const member = {
      deliverableId: plan.members[0]!.deliverableId,
      workUnitId: plan.workUnitId,
    };

    await expect(lookup.resolveMemberByIdentity({ ...member, planId: OTHER_PLAN_ID }))
      .resolves.toEqual({ status: "plan-mismatch" });
    await expect(lookup.resolveMemberByIdentity({ ...member, planId: plan.planId }))
      .resolves.toMatchObject({ status: "bound" });
    await expect(lookup.resolveMemberByIdentity({ ...member, planId: plan.planId.toUpperCase() }))
      .resolves.toMatchObject({ status: "bound" });
  });

  it("refuses an incomplete target set before resolving every retained member on a later read", async () => {
    const { cwd, lookup } = await repository();
    const plan = deliveryPlanFixture();
    const initial = deliveryStateFixture(plan);
    initial.members[0]!.changeRequest = { providerId: "github", changeRequestId: "41" };
    initial.members[1]!.ref = null;
    await publishPlan(cwd, plan);
    await publish(cwd, initial);

    await expect(lookup.resolveDischargeTargets(plan.workUnitId))
      .resolves.toEqual({ status: "unavailable" });

    const rebound = structuredClone(initial);
    rebound.members[1]!.changeRequest = { providerId: "github", changeRequestId: "42" };
    await publish(cwd, rebound, 1);

    await expect(lookup.resolveDischargeTargets(plan.workUnitId)).resolves.toMatchObject({
      status: "resolved",
      targets: [
        { deliverableId: plan.members[0]!.deliverableId, changeRequestId: "41" },
        { deliverableId: plan.members[1]!.deliverableId, ref: null, changeRequestId: "42" },
      ],
    });
  });

  it("reports an absent delivery work unit as authoritatively unbound", async () => {
    const { lookup } = await repository();
    await expect(lookup.resolveDischargeTargets("ordinary-work-unit"))
      .resolves.toEqual({ status: "unbound" });
  });

  it("refuses a bound head when its current plan is unavailable", async () => {
    const { cwd, lookup } = await repository();
    await publishStateOnly(cwd, state());

    await expect(lookup.resolveMemberByHead(FIRST_HEAD))
      .resolves.toEqual({ status: "unavailable" });
  });

  it("refuses a bound head when state no longer matches the current plan revision or order", async () => {
    const staleRevision = await repository();
    const plan = deliveryPlanFixture(PLAN_ID);
    const staleState = state();
    staleState.boundPlan.planDigest = canonicalDigest({ stale: "plan" });
    await publishPlan(staleRevision.cwd, plan);
    await publishStateOnly(staleRevision.cwd, staleState);
    await expect(staleRevision.lookup.resolveMemberByHead(FIRST_HEAD))
      .resolves.toEqual({ status: "unavailable" });

    const staleOrder = await repository();
    const reordered = state();
    reordered.members.reverse();
    await publishPlan(staleOrder.cwd, plan);
    await publishStateOnly(staleOrder.cwd, reordered);
    await expect(staleOrder.lookup.resolveMemberByHead(FIRST_HEAD))
      .resolves.toEqual({ status: "unavailable" });
  });

  it("resolves a bound head to its owning plan, member, work unit, and recorded commits", async () => {
    const { cwd, lookup } = await repository();
    const current = state({ heads: [FIRST_HEAD, SECOND_HEAD] });
    await publish(cwd, current);

    await expect(lookup.resolveMemberByHead(FIRST_HEAD)).resolves.toEqual({
      status: "resolved",
      member: {
        planId: PLAN_ID,
        deliverableId: current.members[0]!.deliverableId,
        workUnitId: "delivery-plan-record",
        base: BASE,
        baseRef: "main",
        headRef: "delivery/example/member-0",
        head: FIRST_HEAD,
        candidateHead: SECOND_HEAD,
        successorHeads: [SECOND_HEAD],
        isFinalMember: false,
      },
    });
  });

  it("keeps a bound member resolvable while terminal Candidate coordinates are absent", async () => {
    const { cwd, lookup } = await repository();
    const initial = state({ heads: [FIRST_HEAD, SECOND_HEAD] });
    const current = {
      ...initial,
      members: initial.members.map((member, index) => index === 1
        ? { ...member, coordinates: null }
        : member),
    };
    await publish(cwd, current);

    await expect(lookup.resolveMemberByHead(FIRST_HEAD)).resolves.toMatchObject({
      status: "resolved",
      member: {
        head: FIRST_HEAD,
        candidateHead: null,
        // The member above records no head, so it contributes none to stack under either.
        successorHeads: [],
        isFinalMember: false,
      },
    });
  });


  it("selects the retained member branch while running from the originating checkout", async () => {
    const { cwd, lookup } = await repository();
    await publish(cwd, state({ heads: [FIRST_HEAD, SECOND_HEAD] }));

    const resolved = await lookup.resolveMemberByHead(FIRST_HEAD);
    expect(resolved.status).toBe("resolved");
    if (resolved.status !== "resolved") return;
    expect(resolveReviewHeadRef("feat/delivery-plan-record", resolved.member))
      .toBe("delivery/example/member-0");
  });

  it("answers unbound for a head no member holds, distinct from unavailable", async () => {
    const { cwd, lookup } = await repository();
    await publish(cwd, state());

    await expect(lookup.resolveMemberByHead(SECOND_HEAD)).resolves.toEqual({ status: "unbound" });
  });

  it("marks only the last member of the state's member list as final", async () => {
    const { cwd, lookup } = await repository();
    await publish(cwd, state({ heads: [FIRST_HEAD, SECOND_HEAD] }));

    await expect(lookup.resolveMemberByHead(SECOND_HEAD)).resolves.toMatchObject({
      status: "resolved",
      member: { baseRef: "delivery/example/member-0", candidateHead: SECOND_HEAD, isFinalMember: true },
    });
    await expect(lookup.resolveMemberByHead(FIRST_HEAD)).resolves.toMatchObject({
      status: "resolved",
      member: { candidateHead: SECOND_HEAD, isFinalMember: false },
    });
  });

  it("reports an ambiguous match as unavailable rather than picking a candidate", async () => {
    const { cwd, lookup } = await repository();
    await publish(cwd, state());
    await publish(cwd, state({ planId: OTHER_PLAN_ID }));

    await expect(lookup.resolveMemberByHead(FIRST_HEAD)).resolves.toEqual({ status: "unavailable" });
  });

  it("reports a malformed record, a corrupt namespace, and an identity mismatch as unavailable", async () => {
    const malformed = await repository();
    await writeStateRecord(malformed.cwd, `${PLAN_ID}.json`, "{}\n");
    await expect(malformed.lookup.resolveMemberByHead(FIRST_HEAD))
      .resolves.toEqual({ status: "unavailable" });

    const corrupt = await repository();
    await publish(corrupt.cwd, state());
    await mkdir(join(stateDirectory(corrupt.cwd), "unexpected-directory"), { recursive: true });
    await expect(corrupt.lookup.resolveMemberByHead(FIRST_HEAD))
      .resolves.toEqual({ status: "unavailable" });

    const mismatched = await repository();
    await publish(mismatched.cwd, state());
    await writeStateRecord(
      mismatched.cwd,
      `${OTHER_PLAN_ID}.json`,
      `${JSON.stringify({
        schemaVersion: 1,
        semanticsVersion: "delivery-state-store/v1",
        planId: OTHER_PLAN_ID,
        revision: 1,
        value: state(),
      })}\n`,
    );
    await expect(mismatched.lookup.resolveMemberByHead(FIRST_HEAD))
      .resolves.toEqual({ status: "unavailable" });
  });

  it("reports an unreadable state directory as unavailable", async () => {
    const { cwd, lookup } = await repository();
    await publish(cwd, state());
    const restoreState = await denyRead(stateDirectory(cwd));
    try {
      await expect(lookup.resolveMemberByHead(FIRST_HEAD)).resolves.toEqual({ status: "unavailable" });
    } finally {
      await restoreState();
    }

    const reservation = await repository();
    const plan = deliveryPlanFixture();
    await publishPlan(reservation.cwd, plan);
    await publish(reservation.cwd, deliveryStateFixture(plan));
    const restoreReservation = await denyRead(stateDirectory(reservation.cwd));
    try {
      await expect(reservation.lookup.resolveReservationRecords(plan.workUnitId, authority))
        .resolves.toEqual({ status: "unavailable" });
    } finally {
      await restoreReservation();
    }
  });

  it("resolves each port against the repository root it was constructed with", async () => {
    const first = await repository();
    const second = await repository();
    await publish(first.cwd, state());
    await publish(second.cwd, state({
      heads: [SECOND_HEAD],
      planId: OTHER_PLAN_ID,
    }));

    await expect(first.lookup.resolveMemberByHead(FIRST_HEAD)).resolves.toMatchObject({
      status: "resolved",
      member: { planId: PLAN_ID, workUnitId: "delivery-plan-record" },
    });
    await expect(first.lookup.resolveMemberByHead(SECOND_HEAD)).resolves.toEqual({ status: "unbound" });
    await expect(second.lookup.resolveMemberByHead(SECOND_HEAD)).resolves.toMatchObject({
      status: "resolved",
      member: { planId: OTHER_PLAN_ID, workUnitId: "delivery-plan-record" },
    });
    await expect(second.lookup.resolveMemberByHead(FIRST_HEAD)).resolves.toEqual({ status: "unbound" });
  });

  it("reports a root that is not a repository as unavailable rather than throwing", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "arc-review-delivery-lookup-bare-"));
    roots.push(cwd);
    const lookup = new RepositoryDeliveryMemberLookup({ exec: makeGitExec(cwd), cwd });

    await expect(lookup.resolveMemberByHead(FIRST_HEAD)).resolves.toEqual({ status: "unavailable" });
  });
});
