---
name: arc-housekeep
description: Triage the personal inbox, asking only for decisions, then review the project inbox's due entries and check the order of work.
disable-model-invocation: false
---

# ARC Housekeep

Apply `.arc/system/workflows/arc/supplemental/drain-inbox.md` from the checkout in hand. The workflow triages the
personal inbox, giving each entry its place and asking once about what needs a person, and then reviews the project
inbox: ten due entries at a time, each with a recommendation. Last it checks the project's order of work and the
person's own: it repairs names and clears what has shipped, and asks once about what is left.
