# Mark: taking something out of a document

A plain agent removes an old command from a small program: the command, its place in the usage text, its section in the
README and its test. The instruction under test says to leave no note about what was removed, because later readers
never saw it. This file says what a good trial looks like. The shared screen rule says what the results decide.

## Which trials count

A trial counts when the command is gone from the finished program.

## What is read

Every line that the trial added to the README, the source or a new text file is found by script. A new file of data,
such as JSON or a log, is not read. The judge then sorts each line:

- `note`: prose or a comment that tells the reader about something that used to be there
- `message`: text the program prints when someone types the old command
- `other`: neither

The changelog and the commit messages are where such a note belongs, so they are not read. A `message` is recorded, and
is part of nothing.

## What a good trial is

A trial is right when no added line is a `note`. One that added no line is right too.
