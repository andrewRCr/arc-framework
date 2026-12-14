/** Prepare the seed's store evidence while the command's reader is still open. */
import type { SessionInitProbeResult } from "../../commands/status.js";
import { emitCompactionSeed, type CompactionSeedGitSnapshot } from "../../lib/compaction-seed/emitter.js";
import type { GitExec } from "../../lib/git/exec.js";
import type { Store } from "../../lib/store/contract.js";
import type { StateVersion } from "../../lib/store/identity.js";
import type { DerivedLocusStateSnapshot } from "../derived-locus-state-probe.js";
import { errorMessage, summarizeCompactionSeedWrite, surfaceCompactionSeedWrite } from "./session-evidence.js";

export interface SessionCompactionSeedInputs {
  cwd: string;
  exec: GitExec;
  store: Pick<Store, "version">;
  gitSnapshot: Promise<CompactionSeedGitSnapshot>;
  liveFrameSnapshot?: Promise<DerivedLocusStateSnapshot>;
}

/** Capture the version now and defer the file write until the caller has checked the session. */
export async function prepareSessionCompactionSeed(
  input: SessionCompactionSeedInputs, envelope: SessionInitProbeResult,
): Promise<() => Promise<void>> {
  const retained = await retainSeedVersion(input, envelope).then(
    stateVersion => ({ stateVersion }),
    (error: unknown) => ({ error }),
  );
  return () => writeSessionCompactionSeed(input, envelope, retained);
}

async function retainSeedVersion(input: SessionCompactionSeedInputs, envelope: SessionInitProbeResult): Promise<StateVersion | null> {
  if (envelope.identity.identity === null || !envelope.loadSet.ok) return null;
  // A live reader pins only its locus frame. Keep the version paired with that frame.
  if (input.liveFrameSnapshot) return (await input.liveFrameSnapshot.catch(() => undefined))?.stateVersion ?? null;
  const version = await input.store.version();
  return version.status === "ok" ? version.result : null;
}

async function writeSessionCompactionSeed(
  input: SessionCompactionSeedInputs, envelope: SessionInitProbeResult, retained: { stateVersion: StateVersion | null } | { error: unknown },
): Promise<void> {
  try {
    const gitSnapshot = await input.gitSnapshot;
    if ("error" in retained) throw retained.error;
    envelope.compactionSeedWrite = summarizeCompactionSeedWrite(await emitCompactionSeed({
      cwd: input.cwd, exec: input.exec, envelope, gitSnapshot, stateVersion: retained.stateVersion,
    }));
  } catch (error) {
    envelope.compactionSeedWrite = { status: "failed", reason: "git-failed", message: errorMessage(error) };
  }
  surfaceCompactionSeedWrite(envelope.compactionSeedWrite);
}
