# Access migration and rollback

Coordinate this cutover with the parent release. Do not run while another release is active.

1. Preserve matching source/artifacts and a restorable Mongo dump plus file-backed CMS backup. Stop API/web/worker processes (or enter a maintenance window) before applying the schema switch; old and new authorization must not serve concurrently.
2. From the candidate backend with its production environment loaded, run `node dist/scripts/migrate-access.js` to review the dry-run report. Confirm active Owner, pending accounts, each explicit project-bound lead/contributor/viewer assignment, and no payroll grants for Content Managers. The command is read-only without `--apply`.
3. Apply with `node dist/scripts/migrate-access.js --apply`. Version 1 marks each migrated account; reruns do not overwrite Owner-edited assignments or role definitions. New template roles remain unassigned except the baseline mappings recorded in the dry run.
4. Pause unlinked social jobs via the publishing migration before enabling workers. Deploy matching Next and Express artifacts together. Verify owner Settings, a content manager's project, an editor's owned item, finance-only access and cross-project/HR denial.
5. Rollback restores the source/artifacts AND the pre-migration database/CMS backups while services are stopped. New access assignments are not meaningful to old role-only consumers; never roll back just one API surface.

## Recovery of an interrupted access mutation

Access changes use a unique Mongo `accesslocks` document, `_id=access-mutation`. It has no timeout: an expired lease could allow a delayed original writer to race another owner. Requests return a conflict while it exists; ordinary reads/work are unaffected. The Owner access audit endpoint returns lock metadata and pending mutation intents. Passwords, setup tokens and document bodies are excluded.

After a crash, stop every API and migration process that could write access data. Inspect the lock's actor/token/time and related pending `accessaudits` document. Reconcile the target account/role against the recorded before/after values, preserving at least one active Owner. Record a separate recovery audit with the operator, reason and selected outcome, mark the original pending intent reconciled as applied/failed, then delete exactly that lock by `_id` AND its observed token. Restart services only after the invariant is verified. Do not auto-expire or blindly delete locks while a writer may still be alive.

Audit success is part of the response contract: changes are journaled before writing, CAS guards the target, and the endpoint reports success only after its audit is marked applied. A failed response can require inspecting an applied target and its failed/pending intent; do not blindly repeat a write.

## Baseline review receipt

The parent release coordinator ran the production dry run without `--apply` and retained the report privately at `content-automation-20261201/access-migration-dry-run.json`: seven accounts, protected active Owner, existing Marketing manager/contributor bindings, and inactive invitation accounts preserved. Review the final role grants again before apply: Content Manager includes references CRUD and learning read/propose/activate/rollback; Editor/Designer keeps assigned-work editing, with no implicit create or access-administration grants. No content role receives payroll or generation cost/configuration grants by default.
