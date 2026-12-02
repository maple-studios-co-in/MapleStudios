# Project onboarding UX

The existing project dialog now guides the user through **Project → Scope & team → Review**, using the incumbent shadcn components and workspace colors. The project name and client (or internal-product choice) establish identity. Scope, team and dates remain optional for drafts. Dates start blank; the interface never supplies an assumed schedule or team.

Back preserves every entered field. Failed saves keep the review and input intact. The footer remains visible while longer team lists scroll. Each step focuses its heading, labels remain visible, dates receive ordering validation, and outside clicks cannot accidentally dismiss setup. Client creation opens a separate tab, with a refresh action that preserves project input.

Creation saves a draft when project onboarding is enabled and opens the returned project. With the existing feature flag off, the legacy planned-project payload remains supported and dates must be entered explicitly. Nothing is activated automatically.

The detail page shows scope, project lead and date readiness, with actions that focus the existing overview controls. It links only to work, deliverables, documents and inventory tabs the server-issued project capabilities allow. Missing details are described as unconfirmed, never as completed. Completed and archived projects omit setup guidance; active projects show it only when details are missing. Moving to active explains the existing API requirements before submission, while grandfathered active projects retain the server's existing validation behavior.

Creation separately respects client read/create, scope, team-assignment and directory permissions. Detail editing additionally honors the project's `updateProject` capability. No access grants, backend contracts, infrastructure records or client data are changed by this UI work.

## Validation

- TypeScript transpilation passed for both changed pages, both new components and the readiness helper.
- Readiness assertions passed for blank drafts, whitespace-only scope, contributor/viewer versus lead roles, reversed dates, equal dates and a complete plan. The helper leaves its input untouched.
- A lightweight JSX harness checked capability-gated actions, honest missing-detail wording, the scope focus target, internal-project document suppression, and completed/archived suppression. This does not replace browser interaction checks.
- Formatting and `git diff --check` passed.
- No dependencies were installed. Full application typecheck/build and browser validation remain for the release owner because this local checkout has no `node_modules`.

## Release validation

Check desktop and narrow mobile layouts with a long team list; keyboard progression and Back; retained input after an API error; client refresh after adding a client; internal-product creation without a client; a draft with blank dates; successful navigation; missing scope/team permissions; infrastructure-hidden accounts; readiness actions and active-status validation. Verify the onboarding flag is enabled in the intended release before expecting draft behavior.

## Assigned task navigation

The Team menu now includes **Tasks** when the account has task-read access. `/admin/tasks` reads the existing employee `/team/self` endpoint, whose task query already combines authenticated assignee, employee status, project membership and read scopes. It never requests the broader project task list for this page. Search, project and status filters operate on that assigned snapshot; open tasks appear by default, and an empty state can reset filters. The endpoint's existing 200-task cap is disclosed when reached.

Task links select the authorized project Work board and open the exact task using the existing detail endpoint and editor. Query IDs are validated, tab selection checks project capabilities, and all reads/updates still pass through the existing server permission checks. No roles or backend behavior change. Syntax and menu-permission assertions passed; release validation should confirm each employee sees their own assignments, exact task links open correctly, and progress updates honor own-task permissions.
