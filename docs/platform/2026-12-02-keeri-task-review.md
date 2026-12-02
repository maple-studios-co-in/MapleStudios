# Keeri task creation and review

Requested: let Anushree and Shakthi create and update Keeri tasks, with a separate reviewer field.

Implementation decisions:
- Keep the existing project-bound custom role. Add task create and project-scoped update; add review with own scope, interpreted as the task's assigned reviewer. Preserve other permissions and keep task reassignment restricted.
- Creators without assignment permission get their own account as assignee. They can edit task details and choose an active contributing project teammate who has project/task read and review access. Reviewers cannot be the assignee. No reviewer is preselected for existing work.
- Keep the existing backlog, in-progress, in-review and done workflow. The assigned reviewer or an authorized project approver can approve submitted work. Request changes requires a comment and returns work to in-progress. Review decisions use optimistic revisions and cannot bundle task edits. Self-approval is prohibited.
- Add Create task and To review to the employee Tasks page. Review-only roles may decide a submitted task but cannot edit its brief. Reviewer reassignment and permission revocation immediately affect review access and the queue.
- Preserve linked content-task workflow restrictions, unrelated project isolation, and existing HR/commercial access boundaries. No automatic email or chat notification is added.

Verification and rollout:
1. Exercise task creation, detail updates, reviewer eligibility, self-review denial, review-only permissions, reviewer changes, stale decisions, review queue and content-task protections against an isolated database.
2. Run backend authorization/workspace regressions and frontend lint/build, then check desktop/mobile task creation and review in an isolated preview.
3. Deploy matching frontend/backend builds with retained rollback copies. Change only the two Keeri users' contributor role after checking its bindings. Verify production capabilities, task visibility, reviewer choices and unrelated-project denial without creating synthetic production work.

The `tasks.review` own scope uses `reviewerId`, while task update own scope continues to use `assigneeId`. Task read own scope includes either relationship. Broad project review remains available to existing project approvers, but never for their own assigned work.
