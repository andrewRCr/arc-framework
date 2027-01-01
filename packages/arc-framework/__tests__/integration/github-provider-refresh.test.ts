/** Real-Git coverage for native provider refresh preparation and fork-point recovery. */

import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import { afterEach, describe, expect, it } from "vitest";

import {
  deriveDeliveryProviderRefreshSubject,
} from "../../src/lib/delivery/provider-refresh-observation.js";
import { createSpawnRawGitExec } from "../../src/lib/change-facts.js";
import {
  proveGitDeliveryProviderRefreshContribution,
} from "../../src/lib/delivery/git-contribution-proof.js";
import { DeliveryStateV1Schema } from "../../src/lib/delivery/schema.js";
import {
  changedDeliveryProviderRefreshMovements,
  selectDeliveryProviderRefreshProofMovements,
} from "../../src/lib/delivery/suffix-reconciliation.js";
import {
  GhDeliveryProviderRefreshPort,
  type GhStackView,
} from "../../src/scripts/delivery/hosts/github-refresh.js";
import {
  DeliveryProviderProcessError,
  type DeliveryProviderProcessRunner,
} from "../../src/scripts/delivery/provider-process.js";
import {
  deliveryFourMemberStackPlanFixture,
  deliveryStackPlanWithMemberTitlesFixture,
} from "../fixtures/delivery-plan.js";
import { deliveryStateFixture } from "../fixtures/delivery-state.js";
import { makeGitProcessError } from "../helpers/git-exec-fake.js";
import { makeGitExec } from "../helpers/integration.js";
import { createTempRepoCore, removeGitBackedDirs } from "../helpers/temp-repo.js";

const execFileAsync = promisify(execFile);
const roots: string[] = [];

afterEach(async () => {
  await removeGitBackedDirs(roots.splice(0));
});

async function git(cwd: string, args: readonly string[]): Promise<string> {
  return (await execFileAsync("git", [...args], { cwd })).stdout.trim();
}

async function commitFile(
  repository: string,
  path: string,
  content: string,
  message: string,
): Promise<string> {
  await writeFile(join(repository, path), content, "utf8");
  await git(repository, ["add", path]);
  await git(repository, ["commit", "-m", message]);
  return git(repository, ["rev-parse", "HEAD"]);
}

describe("GitHub provider refresh preparation", () => {
  it("recovers the fork boundary after a contribution-equivalent dependent adoption", async () => {
    const repository = await createTempRepoCore({ prefix: "arc-github-provider-refresh-" });
    roots.push(repository);
    const remoteParent = await mkdtemp(join(tmpdir(), "arc-github-provider-refresh-remote-"));
    roots.push(remoteParent);
    const remote = join(remoteParent, "remote.git");
    await execFileAsync("git", ["init", "--bare", remote]);
    await git(repository, ["remote", "add", "origin", remote]);

    const plan = deliveryFourMemberStackPlanFixture();
    const selectedName = `delivery/example/${plan.members[0]!.chunkKey}`;
    const firstDependentName = `delivery/example/${plan.members[1]!.chunkKey}`;
    const secondDependentName = `delivery/example/${plan.members[2]!.chunkKey}`;
    const topName = "feat/example";

    const base = await commitFile(repository, "base.txt", "base\n", "base");
    await git(repository, ["push", "origin", `${base}:refs/heads/main`]);

    await git(repository, ["switch", "-c", selectedName]);
    const originalSelected = await commitFile(
      repository,
      "selected.txt",
      "selected zero\n",
      "original selected",
    );

    await git(repository, ["switch", "-c", firstDependentName]);
    const firstDependent = await commitFile(
      repository,
      "first-dependent.txt",
      "first dependent\n",
      "first dependent",
    );

    await git(repository, ["switch", "-c", secondDependentName]);
    const secondDependent = await commitFile(
      repository,
      "second-dependent.txt",
      "second dependent\n",
      "second dependent",
    );

    await git(repository, ["switch", "-c", topName]);
    const top = await commitFile(repository, "top.txt", "top\n", "top");

    await git(repository, ["switch", selectedName]);
    const recordedPredecessor = await commitFile(
      repository,
      "selected.txt",
      "selected one\n",
      "first selected correction",
    );
    const selected = await commitFile(
      repository,
      "selected.txt",
      "selected two\n",
      "second selected correction",
    );

    for (const [name, head] of [
      [selectedName, selected],
      [firstDependentName, firstDependent],
      [secondDependentName, secondDependent],
      [topName, top],
    ] as const) {
      await git(repository, ["push", "origin", `${head}:refs/heads/${name}`]);
    }

    const coordinate = async (head: string) => ({
      head,
      tree: await git(repository, ["rev-parse", `${head}^{tree}`]),
    });
    const fixture = deliveryStateFixture(plan);
    const state = DeliveryStateV1Schema.parse({
      ...fixture,
      target: { ref: "refs/heads/main", coordinates: await coordinate(base) },
      members: [
        {
          ...fixture.members[0],
          ref: `refs/heads/${selectedName}`,
          changeRequest: { providerId: "github", changeRequestId: "501" },
          coordinates: { base, ...await coordinate(selected) },
        },
        {
          ...fixture.members[1],
          ref: `refs/heads/${firstDependentName}`,
          changeRequest: { providerId: "github", changeRequestId: "502" },
          coordinates: { base: recordedPredecessor, ...await coordinate(firstDependent) },
        },
        {
          ...fixture.members[2],
          ref: `refs/heads/${secondDependentName}`,
          changeRequest: { providerId: "github", changeRequestId: "503" },
          coordinates: { base: firstDependent, ...await coordinate(secondDependent) },
        },
        {
          ...fixture.members[3],
          ref: `refs/heads/${topName}`,
          changeRequest: { providerId: "github", changeRequestId: "504" },
          coordinates: { base: secondDependent, ...await coordinate(top) },
        },
      ],
    });
    const derived = deriveDeliveryProviderRefreshSubject({
      plan,
      state,
      facts: { target: state.target, members: state.members, landedDeliverableIds: [] },
    });
    if (derived.status !== "derived") throw new Error("refresh subject must derive");
    const before = derived.subject.before;

    let rebased = false;
    let observedForkPoint: string | null = null;
    const branchNames = [selectedName, firstDependentName, secondDependentName] as const;
    const view = async (cwd: string): Promise<GhStackView> => {
      const heads = await Promise.all(branchNames.map(async (name) => git(cwd, ["rev-parse", name])));
      return {
        trunk: "main",
        currentBranch: selectedName,
        branches: branchNames.map((name, index) => ({
          name,
          head: heads[index]!,
          base: index === 0 ? base : heads[index - 1]!,
          isCurrent: index === 0,
          isMerged: false,
          isQueued: false,
          needsRebase: !rebased && index > 0,
          pr: {
            number: 501 + index,
            url: `https://github.com/owner/repo/pull/${501 + index}`,
            state: "OPEN",
          },
        })),
      };
    };
    const gh: DeliveryProviderProcessRunner = {
      run: async (args, options) => {
        const cwd = options?.cwd;
        if (cwd === undefined) throw new Error("provider cwd is required");
        if (args[1] === "--version") return { stdout: "gh-stack 0.1.0\n", stderr: "" };
        if (args[1] === "checkout") {
          await git(cwd, ["config", "user.email", "test@test.com"]);
          await git(cwd, ["config", "user.name", "Test User"]);
          for (const name of ["main", ...branchNames]) {
            await git(cwd, [
              "update-ref",
              `refs/heads/${name}`,
              `refs/remotes/origin/${name}`,
            ]);
          }
          return { stdout: "", stderr: "" };
        }
        if (args[1] === "view") {
          return { stdout: JSON.stringify(await view(cwd)), stderr: "" };
        }
        if (args[1] === "rebase") {
          try {
            observedForkPoint = await git(cwd, [
              "merge-base",
              "--fork-point",
              selectedName,
              firstDependentName,
            ]);
            const oldFirstDependent = await git(cwd, ["rev-parse", firstDependentName]);
            await git(cwd, ["switch", firstDependentName]);
            await git(cwd, ["rebase", "--onto", selectedName, observedForkPoint, firstDependentName]);
            const refreshedFirstDependent = await git(cwd, ["rev-parse", firstDependentName]);
            await git(cwd, ["switch", secondDependentName]);
            await git(cwd, [
              "rebase",
              "--onto",
              refreshedFirstDependent,
              oldFirstDependent,
              secondDependentName,
            ]);
            rebased = true;
            return { stdout: "", stderr: "" };
          } catch (error) {
            throw new DeliveryProviderProcessError("provider rebase failed", {
              stdout: "",
              stderr: error instanceof Error ? error.message : String(error),
              exitCode: 1,
            });
          }
        }
        throw new Error(`unexpected provider invocation: ${args.join(" ")}`);
      },
    };
    const port = new GhDeliveryProviderRefreshPort({
      git: makeGitExec(repository),
      gh,
      nativeStack: { observe: async () => ({ status: "registered", stackNumber: 558 }) },
      checkoutPath: repository,
      remote: "origin",
    });

    const result = await port.prepare({
      plan,
      repository: "owner/repo",
      scope: { kind: "dependent-suffix", selectedDeliverableId: plan.members[0]!.deliverableId },
      before,
    });
    if (result.status === "refused") {
      throw new Error(`${result.reason}: ${result.detail ?? "no detail"}`);
    }

    expect(result).toMatchObject({
      status: "prepared",
      candidates: [
        { deliverableId: plan.members[1]!.deliverableId },
        { deliverableId: plan.members[2]!.deliverableId },
      ],
    });
    expect(observedForkPoint).toBe(originalSelected);
    const movements = changedDeliveryProviderRefreshMovements(before, result.observation);
    const dependentMovements = movements === null
      ? null
      : selectDeliveryProviderRefreshProofMovements(
          result.observation.snapshot,
          movements,
          plan.members[0]!.deliverableId,
        );
    const firstMovement = dependentMovements?.[0];
    const beforeMember = firstMovement?.before.coordinates;
    const afterMember = firstMovement?.after.coordinates;
    if (firstMovement === undefined || beforeMember === null || beforeMember === undefined
      || afterMember === null || afterMember === undefined) {
      throw new Error("first dependent movement must be available");
    }
    const proof = await proveGitDeliveryProviderRefreshContribution({
      exec: createSpawnRawGitExec(repository),
      before: {
        predecessor: await coordinate(beforeMember.base),
        member: { head: beforeMember.head, tree: beforeMember.tree },
      },
      after: {
        predecessor: await coordinate(afterMember.base),
        member: { head: afterMember.head, tree: afterMember.tree },
      },
    });
    expect(proof).toEqual({ status: "accepted", proof: "mechanical-reapply" });
    expect(await git(repository, ["ls-remote", "--refs", "origin", `refs/heads/${firstDependentName}`]))
      .toContain(firstDependent);
    expect(await git(repository, ["ls-remote", "--refs", "origin", `refs/heads/${secondDependentName}`]))
      .toContain(secondDependent);
  });

  it("refreshes a corrected middle member's suffix without rewriting that member", async () => {
    const repository = await createTempRepoCore({ prefix: "arc-github-provider-refresh-middle-" });
    roots.push(repository);
    const remoteParent = await mkdtemp(join(tmpdir(), "arc-github-provider-refresh-remote-"));
    roots.push(remoteParent);
    const remote = join(remoteParent, "remote.git");
    await execFileAsync("git", ["init", "--bare", remote]);
    await git(repository, ["remote", "add", "origin", remote]);

    const plan = deliveryFourMemberStackPlanFixture();
    const names = plan.members.slice(0, -1).map(({ chunkKey }) => `delivery/example/${chunkKey}`);
    const [firstName, selectedName, dependentName] = names;
    if (firstName === undefined || selectedName === undefined || dependentName === undefined) {
      throw new Error("the fixture must have three provider-native members");
    }
    const base = await commitFile(repository, "base.txt", "base\n", "base");
    await git(repository, ["push", "origin", `${base}:refs/heads/main`]);
    await git(repository, ["switch", "-c", firstName]);
    const first = await commitFile(repository, "first.txt", "first\n", "first");
    await git(repository, ["switch", "-c", selectedName]);
    const oldSelected = await commitFile(repository, "selected.txt", "old\n", "selected");
    await git(repository, ["switch", "-c", dependentName]);
    const dependent = await commitFile(repository, "dependent.txt", "dependent\n", "dependent");
    await git(repository, ["switch", "-c", "feat/example"]);
    const top = await commitFile(repository, "top.txt", "top\n", "top");
    await git(repository, ["switch", selectedName]);
    const selected = await commitFile(repository, "selected.txt", "corrected\n", "selected correction");
    for (const [name, head] of [
      [firstName, first],
      [selectedName, selected],
      [dependentName, dependent],
      ["feat/example", top],
    ] as const) {
      await git(repository, ["push", "origin", `${head}:refs/heads/${name}`]);
    }

    const coordinate = async (head: string) => ({
      head,
      tree: await git(repository, ["rev-parse", `${head}^{tree}`]),
    });
    const fixture = deliveryStateFixture(plan);
    const heads = [first, selected, dependent, top];
    const bases = [base, first, oldSelected, dependent];
    const refs = [...names, "feat/example"];
    const state = DeliveryStateV1Schema.parse({
      ...fixture,
      target: { ref: "refs/heads/main", coordinates: await coordinate(base) },
      members: await Promise.all(fixture.members.map(async (member, index) => ({
        ...member,
        ref: `refs/heads/${refs[index]}`,
        changeRequest: { providerId: "github", changeRequestId: String(601 + index) },
        coordinates: { base: bases[index], ...await coordinate(heads[index]!) },
      }))),
    });
    const derived = deriveDeliveryProviderRefreshSubject({
      plan,
      state,
      facts: { target: state.target, members: state.members, landedDeliverableIds: [] },
    });
    if (derived.status !== "derived") throw new Error("refresh subject must derive");
    const before = derived.subject.before;

    const prepare = async (providerChangesSelected: boolean) => {
      const gh: DeliveryProviderProcessRunner = {
        run: async (args, options) => {
          const cwd = options?.cwd;
          if (cwd === undefined) throw new Error("provider cwd is required");
          if (args[1] === "--version") return { stdout: "gh-stack 0.1.0\n", stderr: "" };
          if (args[1] === "checkout") {
            await git(cwd, ["config", "user.email", "test@test.com"]);
            await git(cwd, ["config", "user.name", "Test User"]);
            for (const name of ["main", ...names]) {
              await git(cwd, ["update-ref", `refs/heads/${name}`, `refs/remotes/origin/${name}`]);
            }
            return { stdout: "", stderr: "" };
          }
          if (args[1] === "view") {
            const current = await git(cwd, ["symbolic-ref", "--short", "HEAD"]);
            const nativeHeads = await Promise.all(names.map((name) => git(cwd, ["rev-parse", name])));
            const branches: GhStackView["branches"] = names.map((name, index) => ({
              name,
              head: nativeHeads[index]!,
              base: index === 0 ? base : nativeHeads[index - 1]!,
              isCurrent: current === name,
              isMerged: false,
              isQueued: false,
              needsRebase: index === 2 && nativeHeads[index] === dependent,
              pr: {
                number: 601 + index,
                url: `https://github.com/owner/repo/pull/${601 + index}`,
                state: "OPEN",
              },
            }));
            return {
              stdout: JSON.stringify({ trunk: "main", currentBranch: current, branches }),
              stderr: "",
            };
          }
          if (args[1] === "rebase") {
            const current = await git(cwd, ["symbolic-ref", "--short", "HEAD"]);
            if (current === selectedName || providerChangesSelected) {
              await git(cwd, ["switch", selectedName]);
              await git(cwd, ["commit", "--amend", "-m", "provider rewrote selected"]);
            }
            await git(cwd, ["switch", dependentName]);
            await git(cwd, ["rebase", "--onto", selectedName, oldSelected, dependentName]);
            return { stdout: "", stderr: "" };
          }
          throw new Error(`unexpected provider invocation: ${args.join(" ")}`);
        },
      };
      const port = new GhDeliveryProviderRefreshPort({
        git: makeGitExec(repository),
        gh,
        nativeStack: { observe: async () => ({ status: "registered", stackNumber: 558 }) },
        checkoutPath: repository,
        remote: "origin",
      });
      return port.prepare({
        plan,
        repository: "owner/repo",
        scope: { kind: "dependent-suffix", selectedDeliverableId: plan.members[1]!.deliverableId },
        before,
      });
    };

    const prepared = await prepare(false);
    if (prepared.status !== "prepared") {
      throw new Error(`${prepared.reason}: ${prepared.detail ?? "no detail"}`);
    }
    expect(prepared.observation.snapshot.members.map((member) => member.coordinates?.head).slice(0, 2))
      .toEqual([first, selected]);
    expect(prepared.candidates).toMatchObject([{
      deliverableId: plan.members[2]!.deliverableId,
    }]);
    expect(prepared.candidates[0]?.head).not.toBe(dependent);

    await expect(prepare(true)).resolves.toEqual({ status: "refused", reason: "scope-mismatch" });
    expect(await git(repository, ["rev-parse", selectedName])).toBe(selected);
  });

  it("absorbs a provider history collision when the exact natural merge is clean", async () => {
    const repository = await createTempRepoCore({ prefix: "arc-github-provider-refresh-collision-" });
    roots.push(repository);
    const remoteParent = await mkdtemp(join(tmpdir(), "arc-github-provider-refresh-collision-remote-"));
    roots.push(remoteParent);
    const remote = join(remoteParent, "remote.git");
    await execFileAsync("git", ["init", "--bare", remote]);
    await git(repository, ["remote", "add", "origin", remote]);

    const plan = deliveryFourMemberStackPlanFixture();
    const selectedName = `delivery/example/${plan.members[0]!.chunkKey}`;
    const firstDependentName = `delivery/example/${plan.members[1]!.chunkKey}`;
    const secondDependentName = `delivery/example/${plan.members[2]!.chunkKey}`;
    const duplicateName = "duplicate/first-dependent";
    const topName = "feat/example";

    const base = await commitFile(repository, "base.txt", "base\n", "base");
    await git(repository, ["push", "origin", `${base}:refs/heads/main`]);
    await git(repository, ["switch", "-c", selectedName]);
    const originalSelected = await commitFile(repository, "selected.txt", "selected zero\n", "original selected");
    await git(repository, ["switch", "-c", firstDependentName]);
    const firstDependent = await commitFile(
      repository,
      "first-dependent.txt",
      "first dependent\n",
      "first dependent",
    );
    await git(repository, ["switch", "-c", secondDependentName]);
    await commitFile(repository, "second-dependent.txt", "second dependent\n", "second dependent");
    await git(repository, ["switch", "-c", duplicateName, base]);
    await commitFile(repository, "first-dependent.txt", "duplicate first dependent\n", "duplicate first dependent");
    await git(repository, ["switch", secondDependentName]);
    await expect(execFileAsync(
      "git",
      ["merge", "--no-ff", duplicateName, "-m", "duplicate union"],
      { cwd: repository },
    )).rejects.toBeDefined();
    await writeFile(join(repository, "first-dependent.txt"), "first dependent\n", "utf8");
    await git(repository, ["add", "first-dependent.txt"]);
    await git(repository, ["commit", "-m", "duplicate union"]);
    const secondDependent = await git(repository, ["rev-parse", "HEAD"]);
    await git(repository, ["switch", "-c", topName]);
    const top = await commitFile(repository, "top.txt", "top\n", "top");
    await git(repository, ["switch", selectedName]);
    const selected = await commitFile(repository, "selected.txt", "selected one\n", "selected correction");

    for (const [name, head] of [
      [selectedName, selected],
      [firstDependentName, firstDependent],
      [secondDependentName, secondDependent],
      [topName, top],
    ] as const) {
      await git(repository, ["push", "origin", `${head}:refs/heads/${name}`]);
    }

    const coordinate = async (head: string) => ({
      head,
      tree: await git(repository, ["rev-parse", `${head}^{tree}`]),
    });
    const fixture = deliveryStateFixture(plan);
    const state = DeliveryStateV1Schema.parse({
      ...fixture,
      target: { ref: "refs/heads/main", coordinates: await coordinate(base) },
      members: [
        {
          ...fixture.members[0],
          ref: `refs/heads/${selectedName}`,
          changeRequest: { providerId: "github", changeRequestId: "601" },
          coordinates: { base, ...await coordinate(selected) },
        },
        {
          ...fixture.members[1],
          ref: `refs/heads/${firstDependentName}`,
          changeRequest: { providerId: "github", changeRequestId: "602" },
          coordinates: { base: originalSelected, ...await coordinate(firstDependent) },
        },
        {
          ...fixture.members[2],
          ref: `refs/heads/${secondDependentName}`,
          changeRequest: { providerId: "github", changeRequestId: "603" },
          coordinates: { base: firstDependent, ...await coordinate(secondDependent) },
        },
        {
          ...fixture.members[3],
          ref: `refs/heads/${topName}`,
          changeRequest: { providerId: "github", changeRequestId: "604" },
          coordinates: { base: secondDependent, ...await coordinate(top) },
        },
      ],
    });
    const derived = deriveDeliveryProviderRefreshSubject({
      plan,
      state,
      facts: { target: state.target, members: state.members, landedDeliverableIds: [] },
    });
    if (derived.status !== "derived") throw new Error("refresh subject must derive");
    const before = derived.subject.before;
    const branchNames = [selectedName, firstDependentName, secondDependentName] as const;
    const remoteHeads = [selected, firstDependent, secondDependent] as const;
    const remoteView = (): GhStackView => ({
      trunk: "main",
      currentBranch: selectedName,
      branches: branchNames.map((name, index) => ({
        name,
        head: remoteHeads[index]!,
        base: index === 0 ? base : remoteHeads[index - 1]!,
        isCurrent: index === 0,
        isMerged: false,
        isQueued: false,
        needsRebase: index > 0,
        pr: {
          number: 601 + index,
          url: `https://github.com/owner/repo/pull/${601 + index}`,
          state: "OPEN",
        },
      })),
    });
    const gh: DeliveryProviderProcessRunner = {
      run: async (args, options) => {
        const cwd = options?.cwd;
        if (cwd === undefined) throw new Error("provider cwd is required");
        if (args[1] === "--version") return { stdout: "gh-stack 0.1.0\n", stderr: "" };
        if (args[1] === "checkout") {
          await git(cwd, ["config", "user.email", "test@test.com"]);
          await git(cwd, ["config", "user.name", "Test User"]);
          for (const name of ["main", ...branchNames]) {
            await git(cwd, ["update-ref", `refs/heads/${name}`, `refs/remotes/origin/${name}`]);
          }
          return { stdout: "", stderr: "" };
        }
        if (args[1] === "view") return { stdout: JSON.stringify(remoteView()), stderr: "" };
        if (args[1] === "rebase") {
          const forkPoint = await git(cwd, ["merge-base", "--fork-point", selectedName, firstDependentName]);
          await git(cwd, ["switch", firstDependentName]);
          await git(cwd, ["rebase", "--onto", selectedName, forkPoint, firstDependentName]);
          const refreshedFirst = await git(cwd, ["rev-parse", firstDependentName]);
          await git(cwd, ["switch", secondDependentName]);
          await expect(execFileAsync(
            "git",
            ["rebase", "--onto", refreshedFirst, firstDependent, secondDependentName],
            { cwd },
          )).rejects.toBeDefined();
          throw new DeliveryProviderProcessError("provider history collision", {
            stdout: "",
            stderr: "conflicted while replaying duplicate history",
            exitCode: 3,
          });
        }
        throw new Error(`unexpected provider invocation: ${args.join(" ")}`);
      },
    };
    const port = new GhDeliveryProviderRefreshPort({
      git: makeGitExec(repository),
      gh,
      nativeStack: { observe: async () => ({ status: "registered", stackNumber: 558 }) },
      checkoutPath: repository,
      remote: "origin",
    });

    const result = await port.prepare({
      plan,
      repository: "owner/repo",
      scope: { kind: "dependent-suffix", selectedDeliverableId: plan.members[0]!.deliverableId },
      before,
    });
    if (result.status === "refused") throw new Error(`${result.reason}: ${result.detail ?? "no detail"}`);

    expect(result).toMatchObject({
      status: "prepared",
      candidates: [
        { deliverableId: plan.members[1]!.deliverableId },
        { deliverableId: plan.members[2]!.deliverableId },
      ],
    });
    const refreshedSecond = result.observation.snapshot.members[2]?.coordinates;
    expect(refreshedSecond?.head).not.toBe(secondDependent);
    expect(await git(repository, ["rev-list", "--parents", "-n", "1", refreshedSecond!.head]))
      .toBe(`${refreshedSecond!.head} ${secondDependent} ${refreshedSecond!.base}`);
    expect(await git(repository, ["ls-remote", "--refs", "origin", `refs/heads/${secondDependentName}`]))
      .toContain(secondDependent);
  });

  /**
   * builds a stack whose first dependent conflicts with its corrected predecessor, with controls for the provider's
   * history and for Git's worktree commands
   */
  const conflictedHistory = async () => {
    const repository = await createTempRepoCore({ prefix: "arc-github-provider-refresh-resolution-" });
    roots.push(repository);
    const remoteParent = await mkdtemp(join(tmpdir(), "arc-github-provider-refresh-resolution-remote-"));
    roots.push(remoteParent);
    const remote = join(remoteParent, "remote.git");
    await execFileAsync("git", ["init", "--bare", remote]);
    await git(repository, ["remote", "add", "origin", remote]);

    const plan = deliveryFourMemberStackPlanFixture();
    const selectedName = `delivery/example/${plan.members[0]!.chunkKey}`;
    const firstDependentName = `delivery/example/${plan.members[1]!.chunkKey}`;
    const secondDependentName = `delivery/example/${plan.members[2]!.chunkKey}`;
    const topName = "feat/example";

    const base = await commitFile(repository, "base.txt", "base\n", "base");
    await git(repository, ["push", "origin", `${base}:refs/heads/main`]);
    await git(repository, ["switch", "-c", selectedName]);
    const originalSelected = await commitFile(repository, "shared.txt", "original\n", "original selected");
    await git(repository, ["switch", "-c", firstDependentName]);
    const firstDependent = await commitFile(
      repository,
      "shared.txt",
      "dependent\n",
      "first dependent",
    );
    await git(repository, ["switch", "-c", secondDependentName]);
    const secondDependent = await commitFile(
      repository,
      "second-dependent.txt",
      "second dependent\n",
      "second dependent",
    );
    await git(repository, ["switch", "-c", topName]);
    const top = await commitFile(repository, "top.txt", "top\n", "top");
    await git(repository, ["switch", selectedName]);
    const selected = await commitFile(repository, "shared.txt", "selected\n", "selected correction");

    for (const [name, head] of [
      [selectedName, selected],
      [firstDependentName, firstDependent],
      [secondDependentName, secondDependent],
      [topName, top],
    ] as const) {
      await git(repository, ["push", "origin", `${head}:refs/heads/${name}`]);
    }

    const coordinate = async (head: string) => ({
      head,
      tree: await git(repository, ["rev-parse", `${head}^{tree}`]),
    });
    const fixture = deliveryStateFixture(plan);
    const state = DeliveryStateV1Schema.parse({
      ...fixture,
      target: { ref: "refs/heads/main", coordinates: await coordinate(base) },
      members: [
        {
          ...fixture.members[0],
          ref: `refs/heads/${selectedName}`,
          changeRequest: { providerId: "github", changeRequestId: "701" },
          coordinates: { base, ...await coordinate(selected) },
        },
        {
          ...fixture.members[1],
          ref: `refs/heads/${firstDependentName}`,
          changeRequest: { providerId: "github", changeRequestId: "702" },
          coordinates: { base: originalSelected, ...await coordinate(firstDependent) },
        },
        {
          ...fixture.members[2],
          ref: `refs/heads/${secondDependentName}`,
          changeRequest: { providerId: "github", changeRequestId: "703" },
          coordinates: { base: firstDependent, ...await coordinate(secondDependent) },
        },
        {
          ...fixture.members[3],
          ref: `refs/heads/${topName}`,
          changeRequest: { providerId: "github", changeRequestId: "704" },
          coordinates: { base: secondDependent, ...await coordinate(top) },
        },
      ],
    });
    const derived = deriveDeliveryProviderRefreshSubject({
      plan,
      state,
      facts: { target: state.target, members: state.members, landedDeliverableIds: [] },
    });
    if (derived.status !== "derived") throw new Error("refresh subject must derive");
    const before = derived.subject.before;
    const branchNames = [selectedName, firstDependentName, secondDependentName] as const;
    const remoteHeads = [selected, firstDependent, secondDependent] as const;
    let providerFirstDependentHead = firstDependent;
    const providerFirstDependentBase = selected;
    const remoteView = (): GhStackView => ({
      trunk: "main",
      currentBranch: selectedName,
      branches: branchNames.map((name, index) => ({
        name,
        head: index === 1 ? providerFirstDependentHead : remoteHeads[index]!,
        base: index === 0
          ? base
          : index === 1 ? providerFirstDependentBase
            : providerFirstDependentHead,
        isCurrent: index === 0,
        isMerged: false,
        isQueued: false,
        needsRebase: index > 0,
        pr: {
          number: 701 + index,
          url: `https://github.com/owner/repo/pull/${701 + index}`,
          state: "OPEN",
        },
      })),
    });
    const gh: DeliveryProviderProcessRunner = {
      run: async (args, options) => {
        const cwd = options?.cwd;
        if (cwd === undefined) throw new Error("provider cwd is required");
        if (args[1] === "--version") return { stdout: "gh-stack 0.1.0\n", stderr: "" };
        if (args[1] === "checkout") {
          await git(cwd, ["config", "user.email", "test@test.com"]);
          await git(cwd, ["config", "user.name", "Test User"]);
          for (const name of ["main", ...branchNames]) {
            const head = name === "main" ? base : remoteHeads[branchNames.indexOf(name)]!;
            await git(cwd, ["update-ref", `refs/heads/${name}`, head]);
          }
          return { stdout: "", stderr: "" };
        }
        if (args[1] === "view") return { stdout: JSON.stringify(remoteView()), stderr: "" };
        if (args[1] === "rebase") {
          await git(cwd, ["switch", firstDependentName]);
          await expect(execFileAsync(
            "git",
            ["rebase", "--onto", selectedName, originalSelected, firstDependentName],
            { cwd },
          )).rejects.toBeDefined();
          throw new DeliveryProviderProcessError("provider history collision", {
            stdout: "",
            stderr: "conflicted while replaying the first dependent",
            exitCode: 3,
          });
        }
        throw new Error(`unexpected provider invocation: ${args.join(" ")}`);
      },
    };
    // makes Git refuse one worktree command on the resolution workspace, as a path limit or an open file does
    let failing: "add" | "remove" | null = null;
    const repositoryGit = makeGitExec(repository);
    const port = new GhDeliveryProviderRefreshPort({
      git: async (command, args, options) => {
        if (args[0] === "worktree" && args[1] === failing && args.some((arg) => arg.includes("delivery-resolutions"))) {
          throw makeGitProcessError({ command, args, exitCode: 128, stderr: `cannot ${failing} the workspace folder` });
        }
        return repositoryGit(command, args, options);
      },
      gh,
      nativeStack: { observe: async () => ({ status: "registered", stackNumber: 558 }) },
      checkoutPath: repository,
      remote: "origin",
    });
    const request = {
      plan,
      repository: "owner/repo",
      scope: { kind: "dependent-suffix" as const, selectedDeliverableId: plan.members[0]!.deliverableId },
      before,
    };
    return {
      repository, plan, port, request, base, originalSelected, selected, firstDependent,
      selectedName, firstDependentName, topName,
      refuseWorktree: (command: typeof failing) => { failing = command; },
      moveProviderFirstDependent: (head: string) => { providerFirstDependentHead = head; },
    };
  };

  /** commits the approved two-parent resolution in the prepared workspace */
  const commitResolution = async (workspace: string, predecessor: string) => {
    await expect(execFileAsync(
      "git",
      ["merge", "--no-ff", predecessor, "-m", "approved conflict resolution"],
      { cwd: workspace },
    )).rejects.toBeDefined();
    await writeFile(join(workspace, "shared.txt"), "dependent\nselected\n", "utf8");
    await git(workspace, ["add", "shared.txt"]);
    await git(workspace, ["commit", "-m", "approved conflict resolution"]);
    return git(workspace, ["rev-parse", "HEAD"]);
  };

  it("resumes a provider history conflict from the exact local two-parent resolution", async () => {
    const {
      repository, plan, port, request, base, originalSelected, selected, firstDependent,
      selectedName, firstDependentName, topName, moveProviderFirstDependent,
    } = await conflictedHistory();
    const conflict = await port.prepare(request);
    expect(conflict).toMatchObject({
      status: "refused",
      reason: "content-conflict",
      paths: ["shared.txt"],
      conflictPreparation: {
        topRef: `refs/heads/${firstDependentName}`,
        logicalMergeBase: originalSelected,
        parents: { top: firstDependent, refreshedPredecessor: selected },
        workspace: { head: firstDependent },
      },
    });
    expect(await git(repository, ["ls-remote", "--refs", "origin", `refs/heads/${firstDependentName}`]))
      .toContain(firstDependent);

    const resolutionWorkspace = conflict.status === "refused"
      && conflict.conflictPreparation !== undefined
      ? conflict.conflictPreparation.workspace?.path ?? null
      : null;
    if (resolutionWorkspace === null) throw new Error("prepared resolution workspace must be returned");
    expect(await git(resolutionWorkspace, ["rev-parse", "HEAD"])).toBe(firstDependent);
    const operatorNote = join(resolutionWorkspace, "operator-note.txt");
    await writeFile(operatorNote, "preserve me\n", "utf8");
    await expect(port.prepare(request)).resolves.toMatchObject({
      status: "refused",
      reason: "conflict-resolution-mismatch",
    });
    expect(await readFile(operatorNote, "utf8")).toBe("preserve me\n");
    await rm(operatorNote);
    const resolution = await commitResolution(resolutionWorkspace, selectedName);
    expect(await git(resolutionWorkspace, ["rev-list", "--parents", "-n", "1", resolution]))
      .toBe(`${resolution} ${firstDependent} ${selected}`);

    const resumed = await port.prepare(request);
    if (resumed.status === "refused") {
      throw new Error(`${resumed.reason}: ${resumed.detail ?? "no detail"}`);
    }
    expect(resumed).toMatchObject({
      status: "prepared",
      candidates: [
        { deliverableId: plan.members[1]!.deliverableId, head: resolution },
        { deliverableId: plan.members[2]!.deliverableId },
      ],
      locallyResolvedDeliverableIds: [plan.members[1]!.deliverableId],
    });
    expect(await git(repository, ["rev-parse", `refs/heads/${firstDependentName}`])).toBe(resolution);
    expect(await git(repository, ["ls-remote", "--refs", "origin", `refs/heads/${firstDependentName}`]))
      .toContain(firstDependent);

    await git(repository, ["switch", topName]);
    const resolutionTree = await git(repository, ["rev-parse", `${resolution}^{tree}`]);
    const invalidParentSets = [
      [selected, firstDependent],
      [firstDependent, selected, base],
      [firstDependent],
    ] as const;
    for (const parents of invalidParentSets) {
      const args = ["commit-tree", resolutionTree];
      for (const parent of parents) args.push("-p", parent);
      args.push("-m", "invalid conflict resolution");
      const invalid = await git(repository, args);
      await git(repository, ["update-ref", `refs/heads/${firstDependentName}`, invalid]);
      await expect(port.prepare(request)).resolves.toMatchObject({
        status: "refused",
        reason: "conflict-resolution-mismatch",
      });
    }

    await git(repository, ["update-ref", "-d", `refs/heads/${firstDependentName}`]);
    await expect(port.prepare(request)).resolves.toMatchObject({
      status: "refused",
      reason: "conflict-resolution-mismatch",
    });

    await git(repository, ["update-ref", `refs/heads/${firstDependentName}`, firstDependent]);
    await git(repository, ["update-ref", "refs/heads/differently-named-resolution", resolution]);
    await expect(port.prepare(request)).resolves.toMatchObject({
      status: "refused",
      reason: "content-conflict",
    });

    moveProviderFirstDependent(resolution);
    await expect(port.prepare(request)).resolves.toEqual({ status: "refused", reason: "scope-mismatch" });
  });

  it("gives Git's reason when it cannot add or remove the resolution workspace, then resumes", async () => {
    const {
      repository, plan, port, request, firstDependent, selectedName, firstDependentName, refuseWorktree,
    } = await conflictedHistory();

    refuseWorktree("add");
    await expect(port.prepare(request)).resolves.toMatchObject({
      status: "refused",
      reason: "resolution-workspace-unavailable",
      detail: expect.stringContaining("cannot add the workspace folder"),
    });
    refuseWorktree(null);
    const conflict = await port.prepare(request);
    const workspace = conflict.status === "refused" ? conflict.conflictPreparation?.workspace?.path : undefined;
    if (workspace === undefined) throw new Error("prepared resolution workspace must be returned");
    const resolution = await commitResolution(workspace, selectedName);

    refuseWorktree("remove");
    await expect(port.prepare(request)).resolves.toMatchObject({
      status: "refused",
      reason: "conflict-resolution-mismatch",
      detail: expect.stringContaining("cannot remove the workspace folder"),
    });
    // the same failure once the branch holds the resolution and the workspace is back at the old commit
    await git(workspace, ["switch", "--detach", firstDependent]);
    await expect(port.prepare(request)).resolves.toMatchObject({
      status: "refused",
      reason: "workspace-unavailable",
      detail: expect.stringContaining("cannot remove the workspace folder"),
    });
    refuseWorktree(null);
    await expect(port.prepare(request)).resolves.toMatchObject({
      status: "prepared",
      candidates: [
        { deliverableId: plan.members[1]!.deliverableId, head: resolution },
        { deliverableId: plan.members[2]!.deliverableId },
      ],
      locallyResolvedDeliverableIds: [plan.members[1]!.deliverableId],
    });
    expect(await git(repository, ["rev-parse", `refs/heads/${firstDependentName}`])).toBe(resolution);
    expect(await git(repository, ["ls-remote", "--refs", "origin", `refs/heads/${firstDependentName}`]))
      .toContain(firstDependent);
  });

  it("reuses a workspace-retained predecessor when the provider recreates its identity", async () => {
    const repository = await createTempRepoCore({ prefix: "arc-github-provider-refresh-retained-" });
    roots.push(repository);
    const remoteParent = await mkdtemp(join(tmpdir(), "arc-github-provider-refresh-retained-remote-"));
    roots.push(remoteParent);
    const remote = join(remoteParent, "remote.git");
    await execFileAsync("git", ["init", "--bare", remote]);
    await git(repository, ["remote", "add", "origin", remote]);

    const plan = deliveryFourMemberStackPlanFixture();
    const selectedName = `delivery/example/${plan.members[0]!.chunkKey}`;
    const mechanicalName = `delivery/example/${plan.members[1]!.chunkKey}`;
    const conflictingName = `delivery/example/${plan.members[2]!.chunkKey}`;
    const topName = "feat/example";

    const base = await commitFile(repository, "base.txt", "base\n", "base");
    await git(repository, ["push", "origin", `${base}:refs/heads/main`]);
    await git(repository, ["switch", "-c", selectedName]);
    const originalSelected = await commitFile(repository, "shared.txt", "original\n", "original selected");
    await git(repository, ["switch", "-c", mechanicalName]);
    const mechanical = await commitFile(repository, "mechanical.txt", "mechanical\n", "mechanical dependent");
    await git(repository, ["switch", "-c", conflictingName]);
    const conflicting = await commitFile(repository, "shared.txt", "dependent\n", "conflicting dependent");
    await git(repository, ["switch", "-c", topName]);
    const top = await commitFile(repository, "top.txt", "top\n", "top");
    await git(repository, ["switch", selectedName]);
    const selected = await commitFile(repository, "shared.txt", "selected\n", "selected correction");

    const branchNames = [selectedName, mechanicalName, conflictingName] as const;
    const remoteHeads = [selected, mechanical, conflicting] as const;
    for (const [name, head] of [...branchNames.map((name, index) => [name, remoteHeads[index]!] as const),
      [topName, top] as const]) {
      await git(repository, ["push", "origin", `${head}:refs/heads/${name}`]);
    }

    const coordinate = async (head: string) => ({
      head,
      tree: await git(repository, ["rev-parse", `${head}^{tree}`]),
    });
    const fixture = deliveryStateFixture(plan);
    const state = DeliveryStateV1Schema.parse({
      ...fixture,
      target: { ref: "refs/heads/main", coordinates: await coordinate(base) },
      members: [
        {
          ...fixture.members[0],
          ref: `refs/heads/${selectedName}`,
          changeRequest: { providerId: "github", changeRequestId: "751" },
          coordinates: { base, ...await coordinate(selected) },
        },
        {
          ...fixture.members[1],
          ref: `refs/heads/${mechanicalName}`,
          changeRequest: { providerId: "github", changeRequestId: "752" },
          coordinates: { base: originalSelected, ...await coordinate(mechanical) },
        },
        {
          ...fixture.members[2],
          ref: `refs/heads/${conflictingName}`,
          changeRequest: { providerId: "github", changeRequestId: "753" },
          coordinates: { base: mechanical, ...await coordinate(conflicting) },
        },
        {
          ...fixture.members[3],
          ref: `refs/heads/${topName}`,
          changeRequest: { providerId: "github", changeRequestId: "754" },
          coordinates: { base: conflicting, ...await coordinate(top) },
        },
      ],
    });
    const derived = deriveDeliveryProviderRefreshSubject({
      plan,
      state,
      facts: { target: state.target, members: state.members, landedDeliverableIds: [] },
    });
    if (derived.status !== "derived") throw new Error("refresh subject must derive");
    const before = derived.subject.before;
    const remoteView = (): GhStackView => ({
      trunk: "main",
      currentBranch: selectedName,
      branches: branchNames.map((name, index) => ({
        name,
        head: remoteHeads[index]!,
        base: index === 0 ? base : index === 1 ? selected : mechanical,
        isCurrent: index === 0,
        isMerged: false,
        isQueued: false,
        needsRebase: index > 0,
        pr: {
          number: 751 + index,
          url: `https://github.com/owner/repo/pull/${751 + index}`,
          state: "OPEN",
        },
      })),
    });
    let providerAttempt = 0;
    const gh: DeliveryProviderProcessRunner = {
      run: async (args, options) => {
        const cwd = options?.cwd;
        if (cwd === undefined) throw new Error("provider cwd is required");
        if (args[1] === "--version") return { stdout: "gh-stack 0.1.0\n", stderr: "" };
        if (args[1] === "checkout") {
          await git(cwd, ["config", "user.email", "test@test.com"]);
          await git(cwd, ["config", "user.name", "Test User"]);
          await git(cwd, ["update-ref", "refs/heads/main", base]);
          for (const [index, name] of branchNames.entries()) {
            await git(cwd, ["update-ref", `refs/heads/${name}`, remoteHeads[index]!]);
          }
          return { stdout: "", stderr: "" };
        }
        if (args[1] === "view") return { stdout: JSON.stringify(remoteView()), stderr: "" };
        if (args[1] === "rebase") {
          providerAttempt += 1;
          await git(cwd, ["switch", mechanicalName]);
          await git(cwd, ["rebase", "--onto", selectedName, originalSelected, mechanicalName]);
          const tree = await git(cwd, ["rev-parse", "HEAD^{tree}"]);
          const recreated = await git(cwd, [
            "commit-tree", tree, "-p", selected, "-m", `provider mechanical ${providerAttempt}`,
          ]);
          await git(cwd, ["update-ref", `refs/heads/${mechanicalName}`, recreated]);
          await git(cwd, ["switch", conflictingName]);
          await expect(execFileAsync(
            "git",
            ["rebase", "--onto", recreated, mechanical, conflictingName],
            { cwd },
          )).rejects.toBeDefined();
          throw new DeliveryProviderProcessError("provider history collision", {
            stdout: "",
            stderr: "conflicted after recreating a mechanical predecessor",
            exitCode: 3,
          });
        }
        throw new Error(`unexpected provider invocation: ${args.join(" ")}`);
      },
    };
    const port = new GhDeliveryProviderRefreshPort({
      git: makeGitExec(repository),
      gh,
      nativeStack: { observe: async () => ({ status: "registered", stackNumber: 558 }) },
      checkoutPath: repository,
      remote: "origin",
    });
    const request = {
      plan,
      repository: "owner/repo",
      scope: { kind: "dependent-suffix" as const, selectedDeliverableId: plan.members[0]!.deliverableId },
      before,
    };

    const conflict = await port.prepare(request);
    if (conflict.status !== "refused" || conflict.reason !== "content-conflict"
      || conflict.conflictPreparation?.workspace === undefined) {
      throw new Error(`provider conflict workspace must be prepared: ${JSON.stringify(conflict)}`);
    }
    const retainedPredecessor = conflict.conflictPreparation.parents.refreshedPredecessor;
    const resolutionWorkspace = conflict.conflictPreparation.workspace.path;
    await expect(execFileAsync(
      "git",
      ["merge", "--no-ff", retainedPredecessor, "-m", "approved conflict resolution"],
      { cwd: resolutionWorkspace },
    )).rejects.toBeDefined();
    await writeFile(join(resolutionWorkspace, "shared.txt"), "dependent\nselected\n", "utf8");
    await git(resolutionWorkspace, ["add", "shared.txt"]);
    await git(resolutionWorkspace, ["commit", "-m", "approved conflict resolution"]);
    const resolution = await git(resolutionWorkspace, ["rev-parse", "HEAD"]);

    const resumed = await port.prepare(request);
    if (resumed.status === "refused") throw new Error(`${resumed.reason}: ${resumed.detail ?? "no detail"}`);
    expect(providerAttempt).toBe(2);
    expect(resumed).toMatchObject({
      status: "prepared",
      candidates: [
        { deliverableId: plan.members[1]!.deliverableId, head: retainedPredecessor },
        { deliverableId: plan.members[2]!.deliverableId, head: resolution },
      ],
      locallyResolvedDeliverableIds: [plan.members[2]!.deliverableId],
    });
  });

  it("preserves an isolated predecessor across cascading provider conflicts", async () => {
    const repository = await createTempRepoCore({ prefix: "arc-github-provider-refresh-cascade-" });
    roots.push(repository);
    const remoteParent = await mkdtemp(join(tmpdir(), "arc-github-provider-refresh-cascade-remote-"));
    roots.push(remoteParent);
    const remote = join(remoteParent, "remote.git");
    await execFileAsync("git", ["init", "--bare", remote]);
    await git(repository, ["remote", "add", "origin", remote]);

    const plan = deliveryStackPlanWithMemberTitlesFixture([
      "Selected member",
      "First conflicting dependent",
      "First mechanical dependent",
      "Second mechanical dependent",
      "Second conflicting dependent",
      "Terminal member",
    ]);
    const registered = plan.members.slice(0, -1);
    const branchNames = registered.map(({ chunkKey }) => `delivery/example/${chunkKey}`);
    const [selectedName, firstName, middleName, laterMiddleName, secondName] = branchNames;
    const topName = "feat/example";
    if (selectedName === undefined || firstName === undefined || middleName === undefined
      || laterMiddleName === undefined || secondName === undefined) {
      throw new Error("registered branch fixture must be complete");
    }

    const base = await commitFile(repository, "base.txt", "base\n", "base");
    await git(repository, ["push", "origin", `${base}:refs/heads/main`]);
    await git(repository, ["switch", "-c", selectedName]);
    const originalSelected = await commitFile(repository, "shared.txt", "original\n", "original selected");
    await git(repository, ["switch", "-c", firstName]);
    const first = await commitFile(repository, "shared.txt", "first\n", "first dependent");
    await git(repository, ["switch", "-c", middleName]);
    const middle = await commitFile(repository, "middle.txt", "middle\n", "middle dependent");
    await git(repository, ["switch", "-c", laterMiddleName]);
    const laterMiddle = await commitFile(
      repository,
      "later-middle.txt",
      "later middle\n",
      "later middle dependent",
    );
    await git(repository, ["switch", "-c", secondName]);
    const second = await commitFile(repository, "shared.txt", "second\n", "second dependent");
    await git(repository, ["switch", "-c", topName]);
    const top = await commitFile(repository, "top.txt", "top\n", "top");
    await git(repository, ["switch", selectedName]);
    const selected = await commitFile(repository, "shared.txt", "selected\n", "selected correction");

    const registeredHeads = [selected, first, middle, laterMiddle, second] as const;
    for (const [name, head] of [
      [selectedName, selected],
      [firstName, first],
      [middleName, middle],
      [laterMiddleName, laterMiddle],
      [secondName, second],
      [topName, top],
    ] as const) {
      await git(repository, ["push", "origin", `${head}:refs/heads/${name}`]);
    }

    const coordinate = async (head: string) => ({
      head,
      tree: await git(repository, ["rev-parse", `${head}^{tree}`]),
    });
    const fixture = deliveryStateFixture(plan);
    const state = DeliveryStateV1Schema.parse({
      ...fixture,
      target: { ref: "refs/heads/main", coordinates: await coordinate(base) },
      members: [
        {
          ...fixture.members[0],
          ref: `refs/heads/${selectedName}`,
          changeRequest: { providerId: "github", changeRequestId: "801" },
          coordinates: { base, ...await coordinate(selected) },
        },
        {
          ...fixture.members[1],
          ref: `refs/heads/${firstName}`,
          changeRequest: { providerId: "github", changeRequestId: "802" },
          coordinates: { base: originalSelected, ...await coordinate(first) },
        },
        {
          ...fixture.members[2],
          ref: `refs/heads/${middleName}`,
          changeRequest: { providerId: "github", changeRequestId: "803" },
          coordinates: { base: first, ...await coordinate(middle) },
        },
        {
          ...fixture.members[3],
          ref: `refs/heads/${laterMiddleName}`,
          changeRequest: { providerId: "github", changeRequestId: "804" },
          coordinates: { base: middle, ...await coordinate(laterMiddle) },
        },
        {
          ...fixture.members[4],
          ref: `refs/heads/${secondName}`,
          changeRequest: { providerId: "github", changeRequestId: "805" },
          coordinates: { base: laterMiddle, ...await coordinate(second) },
        },
        {
          ...fixture.members[5],
          ref: `refs/heads/${topName}`,
          changeRequest: { providerId: "github", changeRequestId: "806" },
          coordinates: { base: second, ...await coordinate(top) },
        },
      ],
    });
    const derived = deriveDeliveryProviderRefreshSubject({
      plan,
      state,
      facts: { target: state.target, members: state.members, landedDeliverableIds: [] },
    });
    if (derived.status !== "derived") throw new Error("refresh subject must derive");
    const before = derived.subject.before;
    const remoteView = (): GhStackView => ({
      trunk: "main",
      currentBranch: selectedName,
      branches: branchNames.map((name, index) => ({
        name,
        head: registeredHeads[index]!,
        base: index === 0 ? base : registeredHeads[index - 1]!,
        isCurrent: index === 0,
        isMerged: false,
        isQueued: false,
        needsRebase: index > 0,
        pr: {
          number: 801 + index,
          url: `https://github.com/owner/repo/pull/${801 + index}`,
          state: "OPEN",
        },
      })),
    });
    const gh: DeliveryProviderProcessRunner = {
      run: async (args, options) => {
        const cwd = options?.cwd;
        if (cwd === undefined) throw new Error("provider cwd is required");
        if (args[1] === "--version") return { stdout: "gh-stack 0.1.0\n", stderr: "" };
        if (args[1] === "checkout") {
          await git(cwd, ["config", "user.email", "test@test.com"]);
          await git(cwd, ["config", "user.name", "Test User"]);
          await git(cwd, ["update-ref", "refs/heads/main", base]);
          for (const [index, name] of branchNames.entries()) {
            await git(cwd, ["update-ref", `refs/heads/${name}`, registeredHeads[index]!]);
          }
          return { stdout: "", stderr: "" };
        }
        if (args[1] === "view") return { stdout: JSON.stringify(remoteView()), stderr: "" };
        if (args[1] === "rebase") {
          await git(cwd, ["switch", firstName]);
          await expect(execFileAsync(
            "git",
            ["rebase", "--onto", selectedName, originalSelected, firstName],
            { cwd },
          )).rejects.toBeDefined();
          throw new DeliveryProviderProcessError("provider history collision", {
            stdout: "",
            stderr: "conflicted while replaying the first dependent",
            exitCode: 3,
          });
        }
        throw new Error(`unexpected provider invocation: ${args.join(" ")}`);
      },
    };
    let nativeRegistered = true;
    const port = new GhDeliveryProviderRefreshPort({
      git: makeGitExec(repository),
      gh,
      nativeStack: { observe: async () => nativeRegistered
        ? { status: "registered", stackNumber: 558 }
        : { status: "unsupported" } },
      checkoutPath: repository,
      remote: "origin",
    });
    const request = {
      plan,
      repository: "owner/repo",
      scope: { kind: "dependent-suffix" as const, selectedDeliverableId: registered[0]!.deliverableId },
      before,
    };

    const firstConflict = await port.prepare(request);
    expect(firstConflict).toMatchObject({
      status: "refused",
      reason: "content-conflict",
      conflictPreparation: {
        topRef: `refs/heads/${firstName}`,
        parents: { top: first, refreshedPredecessor: selected },
      },
    });
    await git(repository, ["switch", firstName]);
    await expect(execFileAsync(
      "git",
      ["merge", "--no-ff", selectedName, "-m", "first approved conflict resolution"],
      { cwd: repository },
    )).rejects.toBeDefined();
    await writeFile(join(repository, "shared.txt"), "first\nselected\n", "utf8");
    await git(repository, ["add", "shared.txt"]);
    await git(repository, ["commit", "-m", "first approved conflict resolution"]);
    const firstResolution = await git(repository, ["rev-parse", "HEAD"]);

    const secondConflict = await port.prepare(request);
    expect(secondConflict).toMatchObject({
      status: "refused",
      reason: "content-conflict",
      paths: ["shared.txt"],
      conflictPreparation: {
        topRef: `refs/heads/${secondName}`,
        logicalMergeBase: laterMiddle,
        parents: { top: second },
      },
    });
    if (secondConflict.status !== "refused" || secondConflict.conflictPreparation === undefined) {
      throw new Error("second conflict preparation must be returned");
    }
    const refreshedLaterMiddle = secondConflict.conflictPreparation.parents.refreshedPredecessor;
    expect(refreshedLaterMiddle).not.toBe(laterMiddle);
    await expect(git(repository, ["cat-file", "-e", `${refreshedLaterMiddle}^{commit}`])).resolves.toBe("");
    const refreshedLaterParents = (await git(
      repository,
      ["rev-list", "--parents", "-n", "1", refreshedLaterMiddle],
    )).split(" ");
    expect(refreshedLaterParents[1]).toBe(laterMiddle);
    const refreshedMiddle = refreshedLaterParents[2];
    if (refreshedMiddle === undefined) throw new Error("anchored predecessor chain must be complete");
    expect(refreshedMiddle).not.toBe(middle);
    const anchorRef = `refs/arc/delivery-refresh-candidates/${plan.planId}/${registered[3]!.chunkKey}`;
    expect(await git(repository, ["rev-parse", anchorRef])).toBe(refreshedLaterMiddle);
    expect(await git(repository, ["ls-remote", "--refs", "origin", `refs/heads/${laterMiddleName}`]))
      .toContain(laterMiddle);

    await git(repository, ["switch", secondName]);
    await expect(execFileAsync(
      "git",
      ["merge", "--no-ff", refreshedLaterMiddle, "-m", "second approved conflict resolution"],
      { cwd: repository },
    )).rejects.toBeDefined();
    await writeFile(join(repository, "shared.txt"), "second\nfirst\nselected\n", "utf8");
    await git(repository, ["add", "shared.txt"]);
    await git(repository, ["commit", "-m", "second approved conflict resolution"]);
    const secondResolution = await git(repository, ["rev-parse", "HEAD"]);
    expect(await git(repository, ["rev-list", "--parents", "-n", "1", secondResolution]))
      .toBe(`${secondResolution} ${second} ${refreshedLaterMiddle}`);

    const resumed = await port.prepare(request);
    if (resumed.status === "refused") throw new Error(`${resumed.reason}: ${resumed.detail ?? "no detail"}`);
    expect(resumed).toMatchObject({
      status: "prepared",
      candidates: [
        { deliverableId: registered[1]!.deliverableId, head: firstResolution },
        { deliverableId: registered[2]!.deliverableId, head: refreshedMiddle },
        { deliverableId: registered[3]!.deliverableId, head: refreshedLaterMiddle },
        { deliverableId: registered[4]!.deliverableId, head: secondResolution },
      ],
      locallyResolvedDeliverableIds: [
        registered[1]!.deliverableId,
        registered[4]!.deliverableId,
      ],
    });
    expect(await git(repository, ["ls-remote", "--refs", "origin", `refs/heads/${secondName}`]))
      .toContain(second);

    nativeRegistered = false;
    await expect(port.prepare(request)).resolves.toEqual({
      status: "refused",
      reason: "presentation-unsupported",
    });
    await expect(git(repository, ["rev-parse", "--verify", anchorRef])).rejects.toBeDefined();

    nativeRegistered = true;
    await expect(port.prepare(request)).resolves.toMatchObject({ status: "prepared" });
    expect(await git(repository, ["rev-parse", anchorRef])).toBe(refreshedLaterMiddle);
  });
});
