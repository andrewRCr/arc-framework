/** identify full-portability reports on all derivation platforms */

const namePattern = /^full-portability-report-(Windows|macOS|Linux)-(\d+|timing)-([1-9]\d*)$/u;

/** the tagged SHA-256 format GitHub uses for archive digests */
export const SHA256_DIGEST_PATTERN = /^sha256:[a-f0-9]{64}$/u;

/** a runner platform that contributes duration samples */
export type DerivationPlatform = "Windows" | "macOS" | "Linux";

/** a full-portability report archive and the name of its report file */
export interface DerivationArtifact {
  readonly name: string;
  readonly platform: DerivationPlatform;
  readonly shard: string;
  readonly attempt: number;
  readonly fileName: string;
}

/**
 * match a full-portability shard or timing report archive for any attempt
 *
 * a lifted-limit job uploads as `full-portability-report-<platform>-<job number>-<attempt>`, so it matches as a shard
 * named for its job while its record names shard 1 of 1
 */
export function derivationArtifact(name: string): DerivationArtifact | undefined {
  const match = namePattern.exec(name);
  const platform = match?.[1];
  const shard = match?.[2];
  const attempt = Number(match?.[3]);
  if (platform !== "Windows" && platform !== "macOS" && platform !== "Linux") return undefined;
  if (match?.[0] !== name || shard === undefined || !Number.isSafeInteger(attempt)) return undefined;
  const fileName = shard === "timing" ? "full-portability-timing-report.json" : "full-portability-report.json";
  return { name, platform, shard, attempt, fileName };
}
