# Notifications

Built and released 16 December 2026 (live revision `b1e2ee96`). Staff emails are off.

- **The bell** in the admin header lists what concerns the signed-in person, and refreshes every 45 seconds. Opening a task, or the applicants, reads its notices.
- **Who is told**, never the person who did it:
  - given a task or content piece: the new assignee or maker;
  - ready for review: the chosen reviewer, else the nearest manager who may decide, else everyone on the project who may. For content, the project team's content reviewers;
  - approved or sent back: the maker;
  - blocked: the nearest manager, else the project's leads;
  - a comment: the assignee, the reviewer and those who have already commented, if they can still open the task;
  - a job application: everyone who may read applications. The applicant is never named.
- **Tidy.** Unread notices of one kind about one thing are one line. A decided review clears for everyone.
- **Access** is checked each time the list is read: lose a project and its notices go too. Kept for 90 days.
- **Failure** to write a notice never undoes the work; it is logged.
- **Email** is built and off. It needs a real `RESEND_API_KEY`, `MAIL_FROM_EMAIL` and `STAFF_NOTICE_EMAILS=true` on the server; a key added for something else does not start it. Once on, a person gets one email with whatever is still unread after five minutes, for work given, reviews, returns, blocks and applications. Nothing from before it was turned on is sent. Each person can turn it off from the bell.
- **Alerts on this computer** use the browser's own notifications and work while Maple is open in a tab.
