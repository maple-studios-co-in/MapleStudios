# Project task drawer and theme

User requested project tasks in a side drawer and selected light shadcn styling with subtle Maple rose accents. This refines the existing Projects implementation.

- Reuse the Radix Sheet primitive. Right-aligned, 42rem maximum desktop width; full-width on small screens. Keep the board visible behind a light overlay.
- Header identifies project, task and status. Body scrolls independently; save/review actions remain in a fixed footer. All existing task assignment, progress, review, content routing and record capabilities remain authoritative.
- Escape, outside click and Close protect unsaved changes, including comments and new task defaults. Restore focus to the initiating control. Full-page navigation warns when edits are pending.
- Existing task deep links from employee and owner work pages open this drawer through the existing ProjectDetail route.
- Apply scoped rose action/focus tokens, consistent status labels and subtle board surfaces; do not retheme public pages or unrelated modules.
- Collapse milestone list, task history and lifecycle actions; preserve records and existing scope verbatim. No additional backend APIs, permissions or dependencies.

## Approaches
The user chose a side drawer. A separate task page would lose board context; the existing centred modal obscures it. The drawer reuses existing components and business operations. Theme direction was explicitly confirmed via the async question.

## Further enhancements to propose
Saved views for My work, overdue and blocked tasks; acceptance checklists and dependencies; a concise delivery-health strip; live GitHub PR/CI links; notification routing. These are proposals, not part of this release.

Maple AI remains planned only. First version reads authorized projects, tasks and content with cited sources. Later phases add confirmed changes and verified connectors; no employee effort scoring or scope rewriting.
