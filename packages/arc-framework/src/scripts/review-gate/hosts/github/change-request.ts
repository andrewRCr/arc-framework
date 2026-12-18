/** Git and GitHub adapters for exact-head change-request resolution. */

import type { GitExec } from "../../../../lib/git/exec.js";
import { isGitProcessError } from "../../../../lib/git/process-error.js";
import { resolveChangeRequestLifecycleConfiguration } from "../../../../lib/errand/change-request-lifecycle.js";
import { z } from "zod";
import {
  ChangeRequestCandidateSchema,
  type LocalChangeRequestResolutionPort,
} from "../../change-request.js";

const LocalCandidateSchema = ChangeRequestCandidateSchema.extend({ isCrossRepository: z.boolean() });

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
