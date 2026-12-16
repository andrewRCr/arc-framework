## Description

### `[ ]` **Read and write managed entry fields from the entry's structure, not from line shapes**
- _WU_Target:_ `TBD`
- _Created:_ `2026-12-15`
- _Id:_ `0e1d0746`

- _Observation:_ Errand `entry-field-bullets` reads a managed field only from a column-0 line holding the field and
  its backticked value, or with the value alone on the next indented line. Three review looks in a row found more
  line shapes under one cause, which lines count as fields: each narrowing drops a shape main read, and each
  allowance lets prose back in. Still open and unchanged from before the Errand: a whole column-0 line inside a
  paragraph or a wrapped memory title that holds an Id and its value sets the entry's Id; rewriting keeps a wrapped
  field's two-line form beside the rewritten one, so a cleared wrapped Hold stays set; first stamping can put the
  new Id line between a field and a value indented by one tab. Narrowed by the Errand, with no stored list holding
  them: a descriptor group indented by one space, a value flush left on the line after its field, and a bullet
  directly after a comment's closing delimiter, which the reminder reader still sees and the store does not.

- _Approach:_ one shared notion of where an entry's descriptor fields sit, by grammar: a heading entry's top-level
  descriptor list and a memory's field-header lines after its title, with fenced code, comments, titles and
  paragraphs opaque. The reader, the writer's field-line removal, stamp placement and the taken-in text matcher all
  use it, so a field is read, removed and placed as one span. The read sites take only the entry text today, so the
  grammar has to reach them. Fenced examples (`6a4bf94d`) are one case of this; `fac194f7` works in the same files.

- _Files:_ `lib/store/concurrency/entries.ts`, `lib/store/kinds/entry-fields.ts`, `lib/store/concurrency/stamp.ts`,
  `lib/store/projection/taken-in.ts`, `lib/store/kinds/personal-inbox.ts`, `lib/session-init/managed-field.ts`.

- _Captured during:_ Errand `entry-field-bullets`, deferred at its second fix check.
