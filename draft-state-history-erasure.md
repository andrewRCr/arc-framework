# Draft: State-History Erasure

- **Origin:** [internal]. Split from capture `500576ea` when `saved-file-removal` was created (2026-12-31).
- **Purpose:** Let a project erase text from the history of ARC's store, where replacing an exposed secret does not
  solve the problem.
- **Provisional:** a direction only. Promote it when someone needs content gone for such a reason.

---

## Why it is separate

- The store keeps earlier versions by design, so removing a record leaves its text in history.
- Erasing it means force-updating shared `refs/arc/*`, the archive and history refs included.
- Other clones still hold the old text and could bring it back at their next sync.
- The host may keep the old commits after the refs move, so an exposed secret has to be replaced either way.

`history-policy` covers rewritten history on a code branch, which is a different problem.

## Open questions

- What does every other clone have to do, and how does ARC refuse a push that would bring the text back?
- What can ARC say truthfully about the host's own copies?

---
