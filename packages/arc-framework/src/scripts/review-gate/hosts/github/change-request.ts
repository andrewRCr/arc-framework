/** Git and GitHub adapters for exact-head change-request resolution and opening. */

import type { GitExec } from "../../../../lib/git/exec.js";
import { isGitProcessError } from "../../../../lib/git/process-error.js";
import { resolveChangeRequestLifecycleConfiguration } from "../../../../lib/errand/change-request-lifecycle.js";
import { z } from "zod";
import {
  ChangeRequestCandidateSchema,
  type ChangeRequestCandidate,
  type LocalChangeRequestResolutionPort,
  type OwnChangeRequestResolutionPort,
} from "../../change-request.js";

const LocalCandidateSchema = ChangeRequestCandidateSchema.extend({ isCrossRepository: z.boolean() });
const LOCAL_CANDIDATE_FIELDS = Object.keys(LocalCandidateSchema.shape).join(",");

function repositoryFromRemote(url: string): string {
  const https = /^(?:https?|ssh):\/\/(?:[^@/]+@)?[^/]+\/([^/]+\/[^/]+?)(?:\.git)?$/u.exec(url);
  const scp = /^(?:[^@]+@)?[^:]+:([^/]+\/[^/]+?)(?:\.git)?$/u.exec(url);
  const repository = https?.[1] ?? scp?.[1];
  if (repository === undefined) throw new Error("Git remote repository coordinates are unsupported.");
  return repository;
}

function parseCandidates(stdout: string) {
  const parsed: unknown = JSON.parse(stdout);
  return ChangeRequestCandidateSchema.array().parse(parsed);
}

/** Build the production GitHub boundary for exact-head change-request resolution. */
export function createGhChangeRequestResolutionPort(
  exec: GitExec,
  cwd: string,
  remote = "origin",
): LocalChangeRequestResolutionPort {
  return {
    resolveRepository: async () => repositoryFromRemote(
      (await exec("git", ["config", "--get", `remote.${remote}.url`], { cwd })).stdout.trim(),
    ),
    readHeadRef: async (headRef) => {
      await exec("git", ["check-ref-format", "--branch", headRef], { cwd });
      let local: string | null = null;
      try {
        local = (await exec("git", ["rev-parse", "--verify", `refs/heads/${headRef}^{commit}`], { cwd }))
          .stdout.trim();
      } catch {
        // A deleted local branch is expected on a stale invoking checkout.
      }
      const remoteOutput = (await exec("git", ["ls-remote", "--heads", remote, `refs/heads/${headRef}`], { cwd }))
        .stdout.trim();
      const remoteHead = remoteOutput === "" ? null : remoteOutput.split(/\s/u, 1)[0] ?? null;
      return { local, remote: remoteHead };
    },
    listByHead: async (repository, headRef) => parseCandidates((await exec("gh", [
      "pr", "list", "--repo", repository, "--state", "all", "--head", headRef,
      "--limit", "100", "--json", "number,url,state,baseRefName,headRefName,headRefOid",
    ], { cwd })).stdout),
    searchByHeadSha: async (repository, headSha) => parseCandidates((await exec("gh", [
      "pr", "list", "--repo", repository, "--state", "all", "--search", headSha,
      "--limit", "100", "--json", "number,url,state,baseRefName,headRefName,headRefOid",
    ], { cwd })).stdout),
    confirmLocalCandidate: async (repository, candidate) => {
      const configured = await resolveChangeRequestLifecycleConfiguration(
        (command, args, options) => exec(command, args, { ...options, cwd }), candidate.baseRefName, remote,
      );
      const url = new URL(candidate.url);
      if (configured === null || configured.repositoryRef.toLowerCase() !== repository.toLowerCase()
        || url.hostname.toLowerCase() !== configured.hostRef.toLowerCase()
        || url.pathname.toLowerCase() !== `/${repository}/pull/${candidate.number}`.toLowerCase()) return false;
      const { stdout } = await exec("gh", ["pr", "view", candidate.url, "--json",
        "number,url,state,baseRefName,headRefName,headRefOid,isCrossRepository"], { cwd });
      const live = LocalCandidateSchema.parse(JSON.parse(stdout));
      return !live.isCrossRepository && live.number === candidate.number && live.state === "OPEN"
        && live.url === candidate.url && live.baseRefName === candidate.baseRefName
        && live.headRefName === candidate.headRefName && live.headRefOid === candidate.headRefOid;
    },
    isAncestor: async (ancestor, descendant) => {
      try {
        for (const oid of [ancestor, descendant]) {
          await exec("git", ["rev-parse", "--verify", "--quiet", "--end-of-options", `${oid}^{commit}`],
            { cwd, objectAccess: "local-only" });
        }
        await exec("git", ["merge-base", "--is-ancestor", ancestor, descendant], { cwd, objectAccess: "local-only" });
        return true;
      } catch (error) {
        if (isGitProcessError(error) && error.kind === "nonzero-exit" && error.exitCode === 1) return false;
        throw error;
      }
    },
  };
}

/** Build the same boundary for a command that takes a request as its branch's own, which asks where each one's head is. */
export function createGhOwnChangeRequestResolutionPort(exec: GitExec, cwd: string): OwnChangeRequestResolutionPort {
  const list = async (repository: string, ...filter: string[]) => LocalCandidateSchema.array().parse(JSON.parse((await exec("gh", [
    "pr", "list", "--repo", repository, "--state", "all", ...filter, "--limit", "100", "--json", LOCAL_CANDIDATE_FIELDS,
  ], { cwd })).stdout));
  return { ...createGhChangeRequestResolutionPort(exec, cwd),
    listByHead: (repository, headRef) => list(repository, "--head", headRef),
    searchByHeadSha: (repository, headSha) => list(repository, "--search", headSha) };
}

const ObservedCandidateSchema = z.object({
  number: z.number().int().positive(),
  url: z.url(),
  state: z.enum(["OPEN", "CLOSED", "MERGED"]),
  isDraft: z.boolean(),
});

/** Build the production GitHub writes for opening one exact head's change request. */
export function createGhChangeRequestOpenWrites(exec: GitExec, cwd: string, target: {
  repository: string; baseRef: string; headRef: string; title: string; bodyFile: string;
}) {
  const pull = (candidate: ChangeRequestCandidate) => [String(candidate.number), "--repo", target.repository];
  return {
    create: async ({ draft }: { draft: boolean }) => {
      await exec("gh", ["pr", "create", "--repo", target.repository, "--base", target.baseRef, "--head", target.headRef,
        "--title", target.title, "--body-file", target.bodyFile, ...(draft ? ["--draft"] : [])], { cwd });
    },
    reopen: async (candidate: ChangeRequestCandidate) => { await exec("gh", ["pr", "reopen", ...pull(candidate)], { cwd }); },
    convertToDraft: async (candidate: ChangeRequestCandidate) => {
      await exec("gh", ["pr", "ready", "--undo", ...pull(candidate)], { cwd });
    },
    markReady: async (candidate: ChangeRequestCandidate) => { await exec("gh", ["pr", "ready", ...pull(candidate)], { cwd }); },
    view: async (candidate: ChangeRequestCandidate) => ObservedCandidateSchema.parse(JSON.parse((await exec("gh", ["pr", "view",
      ...pull(candidate), "--json", "number,url,state,isDraft"], { cwd })).stdout)),
  };
}
