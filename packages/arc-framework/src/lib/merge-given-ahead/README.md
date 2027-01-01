# Merge given ahead

What decides whether a merge can be approved before it is ready. More than one feature asks, each with its own record of
who approved what, so nothing here knows of a stored approval.

`settings.ts` reads the project's three `merge.given_ahead` settings from `arc-config.yml` at one commit. It reads the
file from Git and never from the checkout, and fetches nothing. `readGivenAheadSettings` returns one of three states:

- `on`, with the excluded path patterns, the line limit and a digest of both
- `off`, with the reason: the switch is not `true`, no list is named, a value is not in its form, or the commit holds no
  settings file
- `unread`, with the reason, where Git cannot read the file at that commit or the file is not UTF-8

An unnamed list and `[]` differ. The first leaves the step off; the second turns it on with no path excluded.

A caller that shows a person these terms keeps the digest and compares it with a later read. Spacing and quotes do not
change it. Any other change to the list or the limit does, except that two Unicode spellings of one text share a digest.

Patterns are matched by `matchesGlob` in `../change-facts.ts`, against the whole path from the repository root.

`change-range.ts` reads the paths a change touches and its size, both from its merge base to its head. It judges neither,
and says when the history gives no single merge base. `change-size.ts` counts the lines. Where Git gives no count for a
file whose content is text, as a person's attributes can make it do, the size is not known. A binary file counts as a path
and as no lines.

`working-change.ts` reads the paths and the size of the change a checkout holds before it is committed: tracked changes,
edits an index mark hides, and every line of an untracked file that Git does not ignore.

What such a merge has to meet is judged beside the merge command, by `checkGivenAheadConditions` in
`../../scripts/integration/given-ahead-conditions.ts`. It answers all eight conditions from what that command already
read and from a few reads of its own, which `given-ahead-reads.ts` there binds to a checkout and its host.
