# Shared work-item rules

`checkFormerSlug` protects a former name held by another generation during a creation or rename. It also keeps a
cohort's name and the names of the folders grouping in-flight work items (`design-units`, `errands`) from work items,
refuses a name with the form of a UID, which commands read as a UID, unless its owner already holds it, and admits a
name only completed work items hold while none of them has open conflicts: it lists every completed generation under
the name, since a lookup names only the latest completed work unit. It judges who holds the name as the store stood
before the batch, and those holders' conflicts as the batch leaves them, dropping a completed generation the batch
removes. A batch that itself changes who else holds the name, such as one that removes a live holder or adds a
completed cohort under the name, is outside both this rule and the live namespace check, which judges only live
claims; no command writes one. Name acquisition reads the prior primary identity, so it works for both metas and
Errand records independently of their field parsers.

All observations use the supplied before and after views. Unavailable identity evidence remains a rule refusal with
an actionable remedy; a proved missing slug is available for creation.

`checkSlugEdges` requires a batch reusing another generation's slug to settle each surviving dependency edge that
named it before the batch. It reads completed primaries and retired-origin lineage distinctly; missing primary
records alone do not establish retirement. Archived or removed dependents gate no write. Incomplete enumeration or
edge reads preserve a refusal and its repair route.

`inbound-held.ts` observes the proposed inbound list through its declared entry grammar. Missing lists prove empty,
unavailable observations retain their condition, and no declared grammar supplies no held-entry obligation.
