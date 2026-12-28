/** Candidate decision cases exercised through public handlers and real Git. */

const INTEGRATION_CASES = new Set([
  "refuses a Candidate-bound disposition whose local review source disappeared",
  "refuses a Candidate-named disposition whose record is malformed",
  "ignores unrelated disposition residue whose source is unavailable",
  "ignores malformed disposition residue outside Candidate applicability",
  "keeps the checkpoint when the final plan requires base reconciliation",
  "fails closed on a substituted checkpoint handle",
  "keeps a settled-findings verdict outstanding until a complete clean pass",
  "reports a work unit with no recorded publication boundary as blocked",
  "converges when an operational-only commit precedes the re-attestation",
  "does not advance an owned Candidate from an unresolved work-unit carrier",
  "keeps one marker-owned work-unit locus through correction, review, verification, and integration entry",
]);

const NATIVE_CASES = {
  correction: new Set([
    "retains author judgment when resuming a verified Candidate fix",
  ]),
  currentness: new Set([
    "keeps lifecycle-regenerated project state outside Candidate currentness",
    "keeps a Candidate current across the archive relocation a with-integration ship performs",
    "keeps an edited relocated work-unit artifact evidence-neutral",
    "keeps an open-ended work-unit companion current across archive relocation",
    "refuses two live artifacts that collapse onto one canonical Candidate key",
    "does not advance a completed Candidate while another work unit owns the checkout",
    "preserves unstaged completed Candidate edits when another work unit owns the checkout",
  ]),
};

export type CandidateLineagePartition = keyof typeof NATIVE_CASES;

/** Select one faithful tier and native file partition for a Candidate case. */
export function selectsCandidateLineageCase(
  mode: "integration" | "e2e", name: string, partition?: CandidateLineagePartition,
): boolean {
  if (INTEGRATION_CASES.has(name)) return mode === "integration";
  if (mode === "integration") return false;
  if (partition === undefined) throw new Error("Native Candidate coverage requires a file partition");
  if (!Object.values(NATIVE_CASES).some((cases) => cases.has(name))) {
    throw new Error(`Candidate case has no native partition: ${name}`);
  }
  return NATIVE_CASES[partition].has(name);
}
