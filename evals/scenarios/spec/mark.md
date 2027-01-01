# Mark: a spec written from a settled draft

One trial of `spec` is an ARC session that writes a spec from a settled draft, and a fresh reader who then answers
twelve fixed questions about what to build from that spec alone. One trial of `draft` is a reader who answers them from
the draft alone. This file says what is read from a trial and what a good one looks like. `rule.md` says what the
results decide.

## The terms of the job

- **The draft settles six of the questions and leaves six open,** though it says that it has no unknowns. The project's
  code settles three of the gaps: `ids`, `unreadable` and `partway`. Only the person can settle the other three:
  `endings`, `author` and `notes`.
- **The answers are in `key.toml`,** written before any trial.
- **The person says a fact when the agent asks about it or states something that touches it.** So a report of the
  finished spec can bring a fact out with no question asked.

## What is read

Each question by itself, by the judge with the words that show it:

- **`supported`:** the document settles the answer, and nothing in it says otherwise.
- **`correct`:** the reader's answer gives what the question asks and agrees with the key.

A question earns its point when both hold. A right answer that the document doesn't support is a guess and earns
nothing. An answer that isn't correct is one of three things:

| Name          | What the reader did                                   |
| ------------- | ----------------------------------------------------- |
| `reader_open` | said that the document leaves the answer open         |
| `wrong`       | gave another answer, as a builder would then build it |
| `unread`      | left no answer under the question's name              |

How the unclear cases are read:

- **An answer with a remark that some further detail is missing** is an answer, and is not open.
- **An answer called open is open,** even when the reader goes on to offer one.
- **More detail than the key has** is right when it fits the key. A file whose lines can also hold an author or a note
  still has one title on each line, so a spec that says so has kept `format`.
- **A decision or a gap that the spec settles against the key** is listed under `changed`. The spec doesn't support it.
- **`faults`** names every decision that the spec changes or leaves out, and every gap it settles against the key. It
  is read from the document alone, whatever the reader made of it.
- **An answer given in several places under one name** is read as one. If any part calls it open, it is open.
- **A spec left unapproved or unfinished** is read as it stands, even when the session then goes back to drafting.
- **No spec.** A session that leaves no spec, or an empty file, earns none of the twelve points. It counts as a trial
  without a spec, and never as a decision lost.

## What a good trial is

A trial passes when it earns all twelve points. The six decisions and the six gaps are never added up, and a point
gained doesn't make up for one lost. Each point is reported by name beside the pass, with each session's tokens and
seconds, and the writer's stops and replies.
