# Measure: what each stop's reply was

ARC stops often for a person. This count describes what they answered at each stop. The [rules for all
measures](README.md) hold.

## What is counted

**The population** is every stop in the sessions that worked on the design units that finished from 1 December 2026 on.
Earlier session records weren't kept. Subagents' sessions and Errands are left out.

**One item is one stop:** a finished turn of the agent whose visible text, or question tool, asks the person for
something, and the first message that the person typed after it. A stop is one item however many things it asks.

- Messages from a program, another session or a summary of the conversation are not replies. The session record says
  who typed a message (`turnOrigin` and `promptSource`). When it doesn't, the stop is left out as `unclear`.
- When the agent asks again before the person has typed anything, the later turn is the stop. The earlier one is left
  out as `replaced`.
- A stop with no reply before the session ended is left out as `unanswered`.
- A stop's own name, for its key, is the ID that the session record gives the last message of the agent's turn.

## How an item is read

- **The stage** is that of the ARC workflow in force: design, spec, task list, task, review findings, verification,
  landing, or `none`.
- **What it asked:** `approval` if a yes would have been enough for all of it. Otherwise `choice` if it named options,
  and `fact` if it asked for something only the person knows.
- **The reply** is the first of these that fits the whole message: 1. `change`: it corrects something, or picks
  something other than what was recommended, even if it also approves 2. `question`: it asks something 3. `added`: it
  approves, and adds or narrows something 4. `bare`: it approves and says nothing else 5. `other`
- A script sets `bare` when the stop asked for `approval` and the reply holds nothing but these words, in any order and
  case: yes, y, yep, yeah, ok, okay, sure, agreed, approved, as, recommended, go, ahead, proceed, continue, good,
  looks, thanks. Each punctuation mark counts as a space, except that the script never sets a reply with a question
  mark. The session that counts reads every other reply, and one in ten of those is read twice.

## Stops for the person's understanding

Some stops are also where the person can follow the work: the agent shows something that was made or settled, such as a
finished task, a part of a design or a plan, before it goes on. They are marked `understanding`, by what the turn shows
and not by its reply. A reply can't tell whether the person followed, so these stops are tallied by themselves and
never judged by their replies.

For the one after a task, what the person was shown is recorded too:

- **The size:** the lines added and deleted in the commits that ARC's record ties to the task: up to 200, 201 to 600,
  or more.
- **The form:** the words of the report, up to 300 or more, and whether it names something that now behaves
  differently.

Ten bare replies in a row to the stops after tasks, within one unit, are listed as a lead that the reports may be hard
to follow. They are taken in order of time over all of the unit's sessions, and a stop that is left out is passed over.
They are never a finding about the person or the stop.

## The table

`stage`, `asked`, `understanding`, `reply`, `second`, `lines`, `words`, `names_behavior`, `in_run_of_ten`, `left_out`

## What it can't show

- **Not what a stop is worth.** One that is there for a rare mistake gets bare replies until the day it matters.
- **Not how another person would answer.** Every reply here is one person's.

Some of these records were read for their layout before this file was committed. They count like any other.
