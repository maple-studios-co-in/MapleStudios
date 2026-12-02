# Unified content workflow

The user approved merging Publishing into Content after reviewing the existing split. Use the existing Next/React, shadcn UI and project-scoped content APIs.

Content has Production, Publishing and Channels tabs. Production retains ideas, calendars, tasks and review. Publishing shows approved content awaiting scheduling and paginated publishing receipts for the selected project; opening an entry uses the existing editor and immutable approval/scheduling controls. Channels connects, reconnects and disconnects destination accounts. Previous standalone social drafts/history remain readable under Channels, with no separate composer or publish path.

Remove Publishing from the sidebar. Redirect `/admin/social` to `/admin/content?view=channels`, preserving OAuth result parameters. Update Settings and OAuth return links. Social-only users must retain access to Channels without making project/content requests they cannot use. Content-only users retain the planner and project publishing receipts without gaining account administration.

Approaches: merely embedding the old composer would retain duplicate workflows; replacing the publishing engine would expand scope unnecessarily. Reuse approved-content publishing and consolidate navigation and read models. The user approved the consolidation; tab names and implementation details are builder decisions.

Existing approval, project/record permissions, provider flags and storage remain authoritative. No data migration, credential changes, account connection or external publication is part of this change.
