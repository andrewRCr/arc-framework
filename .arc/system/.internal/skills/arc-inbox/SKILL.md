---
name: arc-inbox
description: Route a discovered concern now when committed, or capture it for later in the personal inbox with a candidate home.
disable-model-invocation: false
arc:
  methods:
    - route-discovered-work
    - classify-design-unit
---

# ARC Inbox

Route a discovered concern now or capture it for later. Consult `DEV-RULES.ARC § Discovered Work Routing` for the
inline / message / errand-now / defer call. `arc-housekeep` drains captures; `arc-session` enters execution.

1. Choose route-now or capture.

   - Fix a concern of the current design unit inline. A concern for another design unit with a checkout takes the fast
     path below whatever the commitment; the method decides any message to its session. For another concern, ask whether
     the session holds the commitment to place it now. Without commitment, continue at step 2 for capture; with it,
     invoke the fast path below.

   **Method fire-point** · `route-discovered-work` — load `.arc/system/methods/route-discovered-work.md`:

   ```yaml
   route-discovered-work:
     entry: the discovered concern, with any WU_Target and _Shapes_
     door: fast path
   ```

   > [!IMPORTANT]
   > `workflow-interlock`: Stop before carrying out the proposed route. Show the outcome, `_Shapes:_`, any unclear
   > pair and its four record answers, the coupled target's horizon advisory verbatim, and any message to a live
   > target. For a new stub, show every minting judgment the method requires. Await approval before the hand-off.

   **Hand-off — follow the method's binding.** A `fold` lands only in the session's own design unit. Run an immediate
   `errand` through `arc-errand`. Carry out a now-route outside the session's own design unit — a `hold` or a
   `new-stub` — here, through the binding's verbs, and send a live target's confirmed message beside it or hand it to
   the Owner to relay. An `errand` approved for later leaves through the binding's capture vehicles, which move an entry
   it already has. Pre-routed capture and `capture` outcomes continue at step 3, with section, `WU_Target` and
   `_Shapes:_` from the confirmed result, skipping step 2; one that has an entry already moves by its ID, as those
   vehicles say. A design-unit capture carries its candidate target or `TBD`. `dismiss` writes nothing.

2. Classify by fate → section.

   - **Errand** — self-evident, single-session, below both intrinsic floors → `## Errand`. Atomic in character:
     one indivisible concern (possibly an extended sweep), no design to record and no durable cross-session plan a
     correct execution must navigate.
   - **Design unit** — clears either floor (a design worth recording, or a durable cross-session plan) → `## Work Unit`.
   - Pick by _fate_ (the two-floor gate), not by destination — the section is the routing fate; the finer home
     (existing stub, new stub, standalone errand, shared flush) resolves later at the drain.
   - **Infra smell (advisory, never a gate):** touching load-bearing infrastructure is a review-lane signal.
     For a second look at design hiding in an Errand capture, load `.arc/system/methods/classify-design-unit.md` and
     apply boundary test 1's record questions; a design fork alone does not promote it. Capture stays coarse, and the
     drain re-triages it.

3. Write the entry.

   - With `--template`, `arc route --to personal --section <Errand | "Work Unit">` prints the section's entry and each
     field's grammar. Fill it in, adding descriptors such as `_Files:_` or `_Scope:_` as the entry warrants, and pass it
     on standard input to the same command without `--template`. The verb stamps `_Id:_` and `_Created:_` and refuses
     a malformed field with its grammar. ARC accepts personal inbox writes only from the inbox's identity, and anyone
     with read access to the state remote can read entries published by `arc sync`.
   - A design-unit capture's `_WU_Target:_` names a candidate the drain's gate checks: an existing design unit, whose
     existence alone never establishes a home; a slug marked `(planned)` or `(provisional)`, a new-stub commitment hint
     subject to the drain's Owner stop; or `TBD`, undecided. An optional `_Shapes:_` records capture-time coupling
     evidence, which the drain validates against the target's current design.
   - Set an Errand capture's `_Remind:_` only when the developer asks not to forget it; session-init then nudges after
     `inbox.remind_after_days` (`strategy-session-operations.md § INBOX.USER`).
   - An Errand capture has no design-unit home: the next drain places it. When the session has already decided with its
     person that the work is worth doing, write no capture. Follow **Approved for later** in the capture vehicles of
     `.arc/system/methods/route-discovered-work.md`: an entry the work already has, in any list, moves by its ID and
     listed version, and only work with no entry is added. Under `pm.mode: external` it goes where the project's
     convention says.
   - Leave every other personal entry in place for the `arc-housekeep` drain. To correct one, use `arc entry edit`; to
     drop one its person no longer wants, `arc entry remove` with the kind and their reason. Cite an entry by its ID,
     since it keeps that wherever it goes.
