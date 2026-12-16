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
- **Limits.** Nobody is notified. People who may read but not change a task cannot comment on it, as before. Tasks in a column are ordered by date and priority, not by hand.
