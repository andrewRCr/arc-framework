/**
 * Sizes of a session's load set: each entry's whole file in bytes, summed apart for entries read whole and entries read
 * in part, whose whole files bound what the session reads of them. Session start and recovery measure a path alike;
 * each sums the entries it reads.
 *
 * @module
 */

import { z } from "zod";

import { LoadSetPathSchema, ReadModeSchema, type LoadSetEntry, type ReadMode } from "./types.js";

/** Bytes per token used for the estimate, as measured on ARC's own rule files. */
export const LOAD_SET_BYTES_PER_TOKEN = 3.9;

const BYTES = z.number().int().nonnegative();

/** The sums a session reads, with an estimated token count at a stated ratio. */
export const LoadSetSizeSchema = z.strictObject({
  wholeReadBytes: BYTES.describe("Bytes of the entries read whole."),
  partReadFileBytes: BYTES.describe("Whole-file bytes of the entries read in part: an upper bound on what is read."),
  bytesPerToken: z.literal(LOAD_SET_BYTES_PER_TOKEN).describe("Ratio behind estimatedTokens."),
  estimatedTokens: BYTES.describe("Both sums at bytesPerToken, rounded up: an upper bound."),
});
export type LoadSetSize = z.infer<typeof LoadSetSizeSchema>;

/** One entry's whole-file bytes, or null when the file could not be measured. */
export const LoadSetEntrySizeSchema = z.strictObject({
  path: LoadSetPathSchema,
  readMode: ReadModeSchema,
  bytes: BYTES.nullable(),
});
export type LoadSetEntrySize = z.infer<typeof LoadSetEntrySizeSchema>;

/**
 * Sum measured entries apart by read discipline; an entry with no measured size counts in neither sum.
 *
 * @param reads - Each entry's read discipline and whole-file bytes.
 * @returns The two sums and the token estimate.
 */
export function summarizeLoadSetSize(reads: readonly { readMode: ReadMode; bytes: number | null }[]): LoadSetSize {
  let wholeReadBytes = 0;
  let partReadFileBytes = 0;
  for (const read of reads) {
    if (read.bytes === null) continue;
    if (read.readMode.kind === "full") wholeReadBytes += read.bytes;
    else partReadFileBytes += read.bytes;
  }
  return {
    wholeReadBytes,
    partReadFileBytes,
    bytesPerToken: LOAD_SET_BYTES_PER_TOKEN,
    estimatedTokens: Math.ceil((wholeReadBytes + partReadFileBytes) / LOAD_SET_BYTES_PER_TOKEN),
  };
}

/**
 * Measure each entry's whole file in order. A file that cannot be measured reports null; sizing never fails a caller.
 *
 * @param entries - Load-set entries in manifest order.
 * @param sizeOf - Byte size of the file at an entry's path, resolved as the caller's checkout requires.
 * @returns Each entry with its bytes.
 */
export async function measureLoadSetEntries(
  entries: readonly LoadSetEntry[],
  sizeOf: (path: string) => Promise<number>,
): Promise<LoadSetEntrySize[]> {
  return Promise.all(entries.map(async (entry) => {
    let bytes: number | null;
    try {
      bytes = await sizeOf(entry.path);
    } catch {
      bytes = null;
    }
    return { path: entry.path, readMode: entry.readMode, bytes };
  }));
}
