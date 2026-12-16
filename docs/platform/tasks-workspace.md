# Tasks: board, list, panel and My work

Built and released 16 December 2026; see `releases/2026-12-16-careers-reporting-lines-and-tasks.md`.

- **Where.** A project's Tasks tab, and Tasks in the menu. Both use `src/components/pages/admin/tasks/`. They replace TaskBoard, WorkHistory, MyTasks and OwnerTasks.
- **Board.** One column for each status, left to right. Drag to move; columns that would refuse the task fade. Blocked takes a thin strip until something is in it. On a phone, columns swipe and the status picker moves a task.
- **List.** Grouped by status, person, due date, priority, project or milestone. Status, priority, date and person change on the line.
- **Panel.** Opens beside the list, which stays usable. Every detail is changed in place; there is no Save button. One button offers the usual next step. Blocking asks for a reason and sending back asks for a comment, in the message box. Comments and events read as one conversation.
- **My work.** Reviews first, then overdue, today, next 7 days, later and undated. Owners also get Everyone, up to 1,000 tasks.
- **Saving.** A change shows at once and is saved behind it, one at a time per task (`useTasks.ts`). On a revision clash it is saved again unless both people changed the same detail; then theirs is kept and the person is told.
- **Rules.** Unchanged, and enforced by the server as before. `task-logic.ts` mirrors them only to avoid offering a refused move.
- **Server.** Task lists also return rights and a comment count for each task; a new task may start in Ready or In progress; history names people; `GET /team/work` returns a person's own work and reviews.
- **Limits.** People who may read but not change a task cannot comment on it, as before. Tasks in a column are ordered by date and priority, not by hand.

## Required fields, linked content and addresses

Built and released 16 December 2026 (live revision `8b026b48`).

- **New task** from Everyone asks for a project and a title, and says which is missing. Who does it and who reviews it appear once a project is chosen. On a change of project, people who are on both stay; anyone else is cleared, with a reason. The milestone is always cleared. Quick add in My work is unchanged.
- **Linked content tasks** have one action, Open in Content, shown to people who can open Content. Content owns the title, status, assignee and reviewer: `syncProductionTask` writes the title too, so it is no longer editable here. The raw address Content puts in the link and description is hidden when it points at the same piece; nothing stored is changed.
- **The address** holds the view: `view`, `layout`, `by`, `q`, `people`, `priority`, `project`, `archived`, `task`. Reload, Back and a return from Content restore it. Filters replace the address, so Back leaves Tasks.
- **To Content:** `/admin/content?view=production&project=…&item=…&returnTo=…`, built in `task-address.ts`. `returnTo` is always `/admin/tasks` and its own query. A project's own Tasks tab sends no `returnTo`, because it is not `/admin/tasks`.
- **Keyboard.** Closing a task returns to its line. On a phone, where the panel covers the page, Tab stays inside it.
