# Random merges of direction documents

These modules check the merge of two changed copies of a document of outcomes and entries from outside: the base, the
two copies, what came out, and nothing of how it was worked out.

| File                     | What it holds                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------------- |
| `seeded.ts`              | The seeded source of numbers, and what is drawn from it                                     |
| `documents.ts`           | Random documents, and the changes a person makes to one                                     |
| `remarks.ts`             | A person's own lines with a comment that spans several of them, and how they change         |
| `cases.ts`               | A base and two copies for one seed, and merges whose right result follows from their making |
| `reading.ts`             | A document as the checks see it                                                             |
| `checks.ts`              | The promises about items, places, text and conflicts, and the comparison of both sides      |
| `confirmation-checks.ts` | The promises about `Order confirmed`                                                        |
| `random-merge.ts`        | One run: a merge for each seed, both ways round, with its figures and reports               |
| `run-many.ts`            | The same run split over several processes                                                   |

`outcome-merge-random.test.ts` makes a short run in the unit tier. `ARC_DIRECTION_MERGES` sets how many merges it makes
and prints the figures. A failure names its seed and shows every document; `ARC_DIRECTION_MERGE_SEED` runs that seed
alone. For a long run, from the repository root:

```sh
node --import tsx packages/arc-framework/__tests__/helpers/store/outcome-merge/run-many.ts 1000000 8
```

Some seeds draw copies made around one item: one copy removed it, the other reworded it, and items moved beside its place.
`BESIDE` in `documents.ts` names them in the figures. Changes drawn one by one almost never meet there.

A check says undefined when a merge did not put its promise to the test, so the figures tell a promise that held from
one that never came up. `outcome-merge-checks.test.ts` shows that each check passes right results and catches wrong
ones. A new check needs a wrong result there. A new change in `documents.ts` gives every item it adds a new ID.
