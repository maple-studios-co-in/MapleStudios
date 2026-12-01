# Employee login and private workspace

## Agreed direction
Use Maple Studios' existing individual-account login, with an expiring setup link and a private workspace. Gulafsan Shaheen is Lead Designer (gulafsan.shaheen@gmail.com); Kumari Anushree is SDE Intern (km.anushree25@gmail.com). Both start 1 December 2026. Both receive Member access, not Admin access. Lead Designer is a job title, not a grant of administrator permissions.

## First version
- Owner creates or reissues a 48-hour, single-use account setup invitation for a matching employee record. Only a token hash is stored, issuing a new invitation invalidates the old one, and account activation requires the employee to choose a password of at least 12 characters. Rate limits and generic invalid/expired errors protect the setup flow. Existing accounts and passwords must never be silently replaced. Setup links are kept out of server URLs/logs using a URL fragment and POST exchange. No shared passwords or passwords in chat.
- After sign-in, Members land on My workspace, with a compact profile/designation card, assigned tasks/deliverables and project links, attendance/leave, and personal documents/onboarding. Empty task lists explain that the founder has not assigned work yet.
- Reuse the existing project/deliverable assignment and attendance/leave features. Members can view assigned work and update only their permitted progress; deadlines, assignments, approvals and employment terms remain manager-controlled. No new invented tasks or attendance entries.
- Members can download only documents attached to their own employee record. Server-side ownership checks protect every list and file download, including guessed IDs. Manager-only notes, other employees' documents, payroll, client financial details and settings remain inaccessible. Employee returned signed copies can be submitted for manager review; an upload alone never marks a contract accepted.
- Keep employer-issued files separate from employee-returned signed files. Gulafsan's offer plus agreement may initially be one downloadable package, preserving every page. Anushree's employer-signed offer stays approved/unsent until actually sent. Gulafsan's delivery is recorded as 1 December 2026, 18:28 IST, with acceptance pending. No employee is recorded as having accepted either offer.
- Onboarding checklist entries remain incomplete unless evidence supports completion. Account setup completion is tracked separately from employment acceptance.

## Release and validation
Build a narrow feature/employee-workspace change against the deployed baseline so unfinished WhatsApp/content changes are not accidentally deployed. Use existing styling/components. Test invitation expiry, replay, reissue, inactive accounts, rate limits, personal document access, cross-employee denial, attendance isolation and assigned-task access. Run frontend/backend checks and verify the production routes after deployment, with rollback artifacts retained.

## Delivery
Create both employee records and import approved files now. Prepare account invitation emails only after the new flow is tested and deployed; explicit send authorization is needed before emailing login invitations. Employees enter their own passwords. Account activation and first login cannot be claimed until observed. Provisioning does not grant GitHub or external service access.
