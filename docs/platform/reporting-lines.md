# Reporting lines

Built and released 16 December 2026; see `releases/2026-12-16-careers-reporting-lines-and-tasks.md`.

- **The line.** Each employee record may name one manager (`managerId`, an employee id; empty means nobody). Set in Admin → Team & attendance → Edit record → Reports to, by someone who may update every employee record. Self, loops and people who have left are refused; each change is written to the access audit. Nobody is given a manager by this release.
- **The chart.** Team & attendance → Organisation chart, for anyone who can read the directory. Names and titles only.
- **Review.** The people above an assignee may approve or return that person's submitted project tasks, and are offered as reviewers. They need no review permission, but must already be able to open the project and its whole task list; a line never opens a project. They get the decision only, not edits. Nobody can approve their own task. Content is still approved in the content item, under content permissions.
- **To review.** A person sees tasks sent to them, and tasks from their direct reports when no reviewer was chosen, in projects whose team they are on.
- **Leaving.** Deactivating a manager keeps the line, flags it on the Team screen and passes the decision to those above. An employee whom people still report to cannot be deleted.
