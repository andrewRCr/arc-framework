## Description

### `[ ]` **Stop the progress spinner from flickering**

- _Created:_ `2026-12-28`
- _Id:_ `cc97de26`

- _Kind:_ Fix
- _Area:_ Session start and status

- _Observation:_ the spinner flickers during `arc start` and other commands that show progress. In `@clack/prompts`
  1.5.1, each frame (every 80 ms) erases the line with one or more writes and draws the new frame with another. A
  recording of `arc start --new` in a new project shows the erase and the frame arriving separately for every frame. Any
  gap between them shows a blank line, which a remote terminal makes more likely. The cause is suspected, not confirmed.
- _Approach:_ reproduce it first, by recording the output in a pseudo-terminal with a delay between writes. Then have
  the `spinner` wrapper in `lib/terminal.ts` send each frame, erase and text together, as one write, so every caller
  gets it. Keep Ctrl-C handling, the routing to stderr in machine output, and what is printed without a terminal as they
  are. Test that no write to a terminal erases the line without also drawing on it, except the final clear.
- _Captured during:_ a look at how the CLI presents itself, before launch
