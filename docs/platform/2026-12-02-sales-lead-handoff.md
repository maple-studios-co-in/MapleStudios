# Sales lead handoff

The existing Leads workspace supports manual and CSV entry, owner and stage filters, saved segments, bulk owner/stage/tag updates, notes, activity, and CSV export. It does not contact a prospect when a lead is created or assigned. Owner is a free-text coordination label, not an account invitation or access grant; existing workspace permissions still apply.

## Handoff fields

The lead drawer now groups sales context in a Sales handoff section. This reuses existing persisted fields and custom data, without a schema or authorization change.

| Information | Storage | Guidance |
| --- | --- | --- |
| Salesperson | `owner` | Use a consistent name; leave unassigned until confirmed. |
| Potential service | `custom.service_interest` | Proposed service, not an assertion of buying interest. |
| Potential fit | `custom.service_fit` | State the observed business need and mark inference explicitly. |
| Source name | `source` | Where the business was found. |
| Evidence URL | `custom.source_url` | Public page supporting the contact or fit. |
| Contact verification date | `custom.verified_at` | `YYYY-MM-DD`; leave empty unless verified. |
| Next step and date | `nextAction.note`, `nextAction.at` | Date entered/displayed in IST and persisted as an ISO instant. |
| Contact status | `stage` | Update after the salesperson actually contacts or qualifies the prospect. |
| Conversation record | `notes` | Record date, channel, outcome, and next step. |

CSV import accepts the four custom fields using `custom:service_interest`, `custom:service_fit`, `custom:source_url`, and `custom:verified_at` mappings. Existing unrelated custom fields remain available in the drawer and are preserved when saving. Keep additional source references in other custom fields or notes.

Use a real public business contact label when a named person is unavailable. Do not invent an individual's name or a contact channel. A lead needs a first name/contact label and email or phone under the existing API contract. A candidate without a public contact channel belongs in the research backlog until verified.

## Queue behavior

The queue shows company, potential service and fit, salesperson, next follow-up and action, and last recorded contact. Missing owners and dates say Unassigned and Not scheduled. A missing contact timestamp says Not recorded; it does not assert that no off-platform call or message took place. Notes and stage remain the manual sales record.

Clearing a saved follow-up now sends `nextAction: null`, which the existing API handles as an unset. Previously the drawer omitted it from JSON, retaining the old schedule. A next-action note requires a date to avoid silently losing the note.

## Validation and release checks

Run the focused request-payload regressions with Node 22:

```sh
node --experimental-strip-types --test src/components/pages/admin/growth/leadHandoff.test.mjs
```

Before release, run the frontend typecheck/build and inspect Leads at desktop and mobile widths. Confirm saving and reopening an existing lead preserves unrelated custom/source fields, clearing follow-up removes it after reload, manual contact notes remain visible, and scoped users retain their existing access boundaries. This change does not research or import candidates, assign a salesperson, send messages, create campaigns, or grant access.

## Sales role boundaries

Leads currently support company-wide (`all`) permissions only. A salesperson can manage the shared lead book with `leads.read/create/update/delete`; the Owner retains access. Owner names are coordination labels and do not enforce record isolation. The built-in Legacy Admin baseline includes every lead permission; other built-in baselines do not. Exclusive salesperson access therefore requires reviewing all active roles and assignments, including custom roles, rather than just assigning an owner label.

The drawer omits unchanged owner and stage values from patches. This lets update-only salespeople edit research and follow-ups without accidentally requesting `leads.assign` or `leads.consent`. Assignment controls and unsubscribe transitions reflect the account's actual capabilities; backend authorization remains authoritative. Import, export, bulk updates, delete, and outreach controls also respect their corresponding capabilities. Leads access does not require segment permissions.
