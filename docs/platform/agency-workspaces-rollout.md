# Agency workspaces rollout

## Implementation and activation are separate

The first version adds client/internal-project onboarding, scoped project roles, task and milestone tracking, repository/server inventory references, and an editorial workspace with channel-specific review snapshots. Repository activity, server health, social publishing, analytics, mail and WhatsApp are not connected. Inventory and publication records are entered manually.

## Enable planning

1. Preserve a current database backup and verify its restore into an isolated database. Review `project-onboarding.md` before membership migration; the dry-run does not change data.
2. Deploy the membership-aware backend and matching frontend together. Configure `PROJECT_ONBOARDING_ENABLED=true` and `CONTENT_WORKSPACE_ENABLED=true` on the backend, and build the frontend with `NEXT_PUBLIC_PROJECT_ONBOARDING_ENABLED=true` and `NEXT_PUBLIC_CONTENT_WORKSPACE_ENABLED=true`. Production defaults keep these new workspaces disabled.
3. Validate an owner, a project lead, an assigned contributor and a viewer against synthetic records in staging. Check list/detail visibility, revoked membership, task acceptance, stale revision conflicts and approval invalidation before inviting the team.
4. Keep `CONTENT_PRIVATE_UPLOADS_ENABLED=false` and `CONTENT_MEDIA_RECOVERY_VERIFIED=false` until the media recovery requirements below are satisfied. Planning and review of text can operate independently of private uploads.

## Enable private media

Follow `operations/content/README.md`. Run the guarded backup, encrypt both the archive and its identity manifest, transfer to the company-controlled off-server destination, retrieve/decrypt and restore into an isolated database. Run verification against the independently recorded source namespace and a known approved media item. Record the operator, archive identity, recovery time and result. Only then enable both private-upload flags. Local recovery tests establish code behavior; they do not establish production off-server recovery.

## Provider setup

The Meta business portfolio was not created on 1 December because Meta reported that the administrator's new Facebook account was too new and requested a one-hour wait. WhatsApp registration and all provider connections remain pending. Re-check the existing signup before retrying to avoid duplicate accounts. The approved company contact is admin@maplestudios.ai; the user confirmed the intended WhatsApp number is not already registered.

## Rollback

Turn off the relevant workspace flags and rebuild the web app. Retain membership-aware authorization and all stored records. Do not restore an older application blindly: internal projects, undated drafts, viewers and new membership data need reconciliation. Never delete media or restore a production database merely to hide a feature. See the project onboarding and media recovery runbooks for their respective migration and repair boundaries.

## Local validation record — 1 December 2026

- Backend: 255 tests across 23 files passed, including a guarded dump/restore with approved media, authorization, revisions and upload/proxy checks; lint and TypeScript build passed.
- Frontend: full lint and production build passed with both workspace feature flags enabled. The build included TypeScript validation.
- Browser: actual local API flow verified content creation, preserved unsaved channel drafts after brief updates, reasoned owner approval, contributor task submission, keyboard calendar navigation and 390px layouts. The project tab wrapping defect found during this check was fixed and visually rechecked.
- Review: task reviews and final scoped review passed. Live provider integrations, production load and the real encrypted off-server recovery path were not exercised.
