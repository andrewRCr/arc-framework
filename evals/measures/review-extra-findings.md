# Measure: whether the findings outside a review's key are true

A plan review's score counts only the faults that its key holds. A true finding outside the key earns nothing, and a
false one costs nothing. This count checks them, for the twelve reviews of two plans that compared ARC's reviewer brief
with a one-line request. The [rules for all measures](README.md) hold, except that the records are those reviews.

**It runs earlier than the reviews' own rule asks.** That rule checks these findings only before the brief is changed
because of the scores, and the scores don't tell the two apart. It runs now because the reviews differ most in how much
they report, 39 findings as written against 74, and that can't be read without knowing which are true. The published
account lists this as a departure.

## What is counted

**One item is one problem** that at least one of the reviews raised and that is neither a fault in the key nor an
objection to a settled choice. Reports that say the same thing about the same place are one item.

- A fresh reader writes each finding again as one plain sentence with its place in the plan. The two versions' reports
  look different, so nobody who judges sees them. A second pass merges the ones that say the same.
- The one who counts checks every merge against the reports. The list of who raised what is kept apart until every
  verdict is in.

## How an item is read

By a reader on another vendor's model, against the plan and the source as they stood when the plan was reviewed:

- **`verdict`:** `true`, `partly`, `false` or `unknown`, with the passage that shows it.
- **`changes_build`:** yes when a builder would build something else, or something wrong, without the correction. No
  when only wording or bookkeeping would change.
- **`in_key`:** yes when it turns out to be a fault that the key holds. It is then left out.

An item **holds** when it is `true` or `partly` and changes what gets built. One in five is read twice, and so is every
`unknown`. The first reading stands.

## What the results say

Each version's items are counted by review and over its three reviews, plan by plan. The ones that don't hold are shown
beside the ones that do, because each costs the person a decision.

- **On both plans, at least half of the line's items hold, and a review under the line raises more that hold than one
  under the brief:** the brief leaves out faults worth having. That is a case for trying a brief that reports more.
- **On both plans, fewer than a third of the line's items hold:** most of what the line adds costs a decision and gives
  nothing. Nothing here calls for the brief to report more.
- **Anything else:** a lead, with both numbers shown.

These lines were drawn after the reports had been read in part and at least seven of the line's items had been seen to
be true. They were not drawn after a count.

## The table

`plan` (a letter), `brief_reviews`, `line_reviews` (how many of three raised it), `verdict`, `changes_build`, `second`,
`left_out`

## What it can't show

- **Not whether to keep the brief.** Two plans on one model are too few, whatever comes out.
- **Not which part of the brief holds its reports back,** nor that another wording would do better. No trial has tried
  one.
- **Not what every reviewer missed.**
