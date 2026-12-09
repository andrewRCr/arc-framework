# Inbound

## Inbound

### `[ ]` **Keep author-written or author-altered content out of the reports a seam or aggregate evaluator reads**
- _Shapes:_ `§ The disclosure ("Other reviews"), and the chunked-pass rule ("In a chunked pass the attested disclosure lists every contributing evaluator's, and the worst label governs").`
- _Created:_ `2026-12-09`
- _Id:_ `fde5ef7d`

- _Observation:_ In a chunked local pass, higher seams read bounded child summaries (`review-chunking.md`), the aggregate reads the chunk and seam reports (`code-review-standard.md`), and only the aggregate is attested (`code-review.md`). The authoring session relays each evaluator's result into `arc review local attest`. A chunk report or summary the author altered could therefore reach a seam or the aggregate. Each evaluator would then disclose a report by name and by how it came to it, which the disclosure records, without anything showing who wrote the report's content.

- _Why it matters here:_ `local-review-default` makes local review the shipped default, and its D7 lands that default only once a contract keeps every contributing evaluator a non-author. That means nothing the author wrote, altered or reasoned reaches any evaluator, whether directly or through another evaluator's report or summary, and `arc review local attest` refuses a run whose disclosures show otherwise.

- _Captured during:_ `local-review-default` create-spec, spec review fix check round 2 (approved by the Owner, 2026-12-08, 6:04 pm CT).

