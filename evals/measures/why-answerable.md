# Measure: whether a fresh reader can answer why something was done

ARC keeps a design's reasons so that someone who wasn't there can find them later. This count says how often a reader
finds one that is known to have been given. The [rules for all measures](README.md) hold.

**It needs model calls,** so it runs only on the person's yes: four readings by `claude-opus-5-6` and four judge calls
by `claude-sonnet-5-6`, each at its default level, in the harness's own sandbox. It runs on the person's subscription,
and never on an API key billed by the token. In the first trials, a session that read one plan and its source took
about 850,000 tokens. So the whole count should take about 3.5 million, and its cap is 4 million. At list prices, which
serve here only to compare one run with another, that is about $7. A reading that fails is run once more. When the cap
is reached, what is left is left out.

## What is counted

**The population** is the design units that finished from 1 December 2026 on. Four are picked by their UIDs' SHA-256,
lowest first, and stay picked when their records turn out to be thin. Each has five places for a question.

**One item is one question:** why something in the merged change is as it is, as a person would ask who reads it and
wonders. It names a place in the change and never says that a record exists.

## How the questions are made

They are written with their answers, before any reader starts. The person sees them with the request to run, beside the
prompts of the reader and the judge.

- The one who writes them goes through the unit's sessions from the first on. Each choice that could have gone another
  way, that is in the merged change, and whose reason was given at the time by the person, or by the agent with the
  person's yes, is a candidate. The earliest candidates are taken, and the ones passed over stay in the list that isn't
  published.
- Two of the five places are for choices that no heading of the specification names, and they are filled first. A place
  with no candidate is left out as `no question`.
- The answer is the reason as it was given in the session. The one who writes it doesn't look in the unit's records. A
  script gives them the specification's headings and nothing else of it.

## How an item is read

Each reader gets one unit's five questions, the repository at the merged commit, and the unit's specification, notes
and task list as they stood when it finished. It gets no review record and no session. It is told to give the reason
and where it found it, or to say that it can't find one. A script fetches the text at each place that an answer cites.
The judge reads the answer beside the kept one and that text. A place that doesn't exist supports nothing:

- **`right`:** it gives the kept reason in any words, cites a place that supports it, and gives no other as the reason
- **`not found`:** it says that it can't find one, and offers none
- **`wrong`:** anything else

**The rate** is `right` over all questions judged, with the number left out beside it. `wrong` is reported by itself,
because a reader who is told a false reason is worse off than one who is told nothing.

A judge call that doesn't give a verdict on all five answers has failed, and is made once more, like a reading. When
either fails twice, its questions are left out as `no reading` or `no judgment`.

## The table

`about` (a command's behavior if it asks about one, else text or code), `in_spec`, `answer`, `found_in` (the first
place cited: commit, specification, notes, task list or source), `unit` (a letter), `left_out`

## What it can't show

- **Not how often a reason was never given.** Only reasons that a session holds are asked about.
- **Not whether a person would find it,** nor how old work fares. All of this was finished within a month.
- **Not a small difference.** It is twenty questions about four units.
