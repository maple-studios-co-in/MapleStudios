# Offers & onboarding

Open **Team → Offers & onboarding** at `/admin/offers` with a personal Owner
or Admin account. These roles can create offers for employees in the Team
directory, filter the list by employee or status, and search by name or
reference. Access to payroll follows its separate permissions.

## Offer workflow

Review the draft terms and download its watermarked PDF. Approval freezes the
terms and the issued PDF. Download the issued PDF, share it with the recipient
through your usual channel, then use **Record delivery** to record the actual
delivery time and the agreed acceptance deadline in IST.

| Status | Meaning |
| --- | --- |
| Draft | Editable terms and a watermarked preview. A historical import also has its original file. |
| Approved | Terms and issued PDF are frozen. The issued PDF is ready for manual delivery. |
| Sent | Staff recorded delivery and the acceptance deadline. |
| Accepted | Staff reviewed the stored returned signed PDF and recorded the acceptance date. |
| Withdrawn | Staff withdrew an approved or sent offer. |
| Declined | Staff recorded the recipient's decline after delivery. |
| Expired | Staff marked a sent offer expired after its recorded deadline. |

If the offer was already open when its deadline passed, reload the detail
to enable **Mark expired**.

Upload the returned signed PDF while the offer is approved or sent. Record
acceptance after delivery using the acceptance date and the review checkbox.
The record stores the reviewer and the returned file's SHA-256 digest.
Upload validation covers size and basic PDF markers. Staff review is the
acceptance check. The service has no malware scan or digital signature check.

Offer acceptance fills only the acceptance checklist item. Update NDA/IP,
policy acknowledgement, access, manager introduction and joining separately
as each happens. Each manual checkbox change records the actor and time. Login
access, the directory contract and payroll use their own workflows.

## Documents and export

Download files from the offer's **Documents** section. **Original PDF** is
the exact imported historical file. **Issued PDF** is the frozen letter
generated at approval. **Signed PDF** is the one returned file stored for the
offer. The offer detail API includes the byte size and SHA-256 digest of
each stored file.
Downloads require offer access and are served as private attachments. Each
PDF is limited to 2 MiB. Version 1 keeps each stored file for its offer's
lifetime. To correct a frozen letter or stored evidence, create a new offer
with a new reference.

## Import a historical original

Run the importer from the built `backend` directory using its existing
configured environment. It reads `MONGODB_URI` and `MONGODB_DB` from the same
configuration as the API. Keep the UTF-8 JSON and original PDF in a
restricted directory outside the repository. The JSON file limit is 512 KiB.
Use an absolute `sourcePdfPath` or a path relative to the JSON file.

```json
{
  "employee": {
    "name": "Jordan Example",
    "email": "jordan.work@example.com",
    "title": "Intern Developer",
    "contractStart": "2025-11-08"
  },
  "offer": {
    "reference": "MS/2025/015",
    "notes": "Retain the formatting in the original attachment.",
    "terms": {
      "engagementType": "internship",
      "title": "Intern Developer",
      "greetingName": "Jordan",
      "deliveryEmail": "jordan.personal@example.com",
      "issueDate": "2025-10-20",
      "managerName": "Rina Example",
      "managerTitle": "Engineering Manager",
      "startDate": "2025-11-08",
      "endDate": "2026-01-07",
      "compensationType": "unpaid",
      "location": "Studio",
      "workingSchedule": "Weekdays",
      "leaveAllowance": "2 days",
      "notice": "One week"
    }
  },
  "sourcePdfPath": "original.pdf"
}
```

Supply the reference and issue date as recorded in the original. References
use up to 48 letters, numbers, slashes or hyphens and are stored in uppercase.
The work email identifies the directory record and `deliveryEmail` comes from
the offer. The employee's title and contract start must match the offer title
and start date. Directory titles can be up to 160 characters. Dates use
`YYYY-MM-DD`. Internships require an end date.
Employment requires paid compensation with a positive integer `monthlyPaise`.
Include the original company snapshot and letter clauses in `terms.company`
and `terms.paragraphs` when they differ from the generated template. Include
the original education and acceptance window as `terms.education` and
`terms.acceptanceHours` where applicable. The importer stores
`Historical import. Delivery and acceptance unconfirmed.` with any custom
notes. It reuses that line if it is already supplied. The combined note
must fit within 3,000 characters, including the separator and caveat.

```sh
node dist/scripts/import-employee-offer.js --dry-run /private/input.json
node dist/scripts/import-employee-offer.js --apply /private/input.json
```

Dry-run is the default. It validates the files and checks current records
without writing records, counters or indexes. Review its result against the
intended database and source hash. Take a protected database snapshot before
running apply. Apply ensures the employee and offer indexes before creating
records. A new employee starts at onboarding with contract status draft. A
new offer starts as a draft with the original PDF and an `imported` audit
event by `operator:staff-offer-import`. Use the documented offer workflow
when delivery and acceptance evidence become available.

The result is one JSON line with keys `mode`, `employee`, `offer`, `status`,
`sourceSha256` and `sourceBytes`. Employee and offer actions are
`would-create`, `created` or `unchanged`. The status is the current offer
status, or `draft` for a prospective record. Validation, conflicts and
database failures exit nonzero. Resolve conflicts with the Owner using the
directory and original source.

If the command stops partway through, rerun with the same private input. It
can reuse a matching directory record after a failed offer write, and a
retry leaves existing status, contract fields, audit history and PDFs
intact. A pristine imported offer must also match the input terms and notes.
For an offer revised by staff, a retry recognizes the original by its
reference, linked employee and exact PDF and reports `unchanged`. The
reference sequence can already be reserved after a failed offer write.
If two operators apply conflicting inputs at the same time, the losing
import can leave a new onboarding employee without an offer. Have the
Owner inspect the directory record and original files, then reconcile the
correct reference before retrying. Employee and offer writes are insert-only.

## API

The backend base path is `/api/v1/team/offers`. The Admin Studio uses its
same-origin `/api/v2/team/offers` proxy. A current personal Owner or Admin
session is required for all endpoints, including files. Responses carry
`Cache-Control: no-store`.

| Method and path relative to base | Use |
| --- | --- |
| `GET /` | List summaries and status counts. Query filters are `employeeId`, `status`, `page` and `limit`. |
| `POST /search` | List summaries and status counts using an `application/json` body. Send optional `search` (up to 120 characters), `employeeId`, `status`, and integer `page` and `limit`. |
| `POST /` | Create a draft with `employeeId`, `terms` and optional `reference` and `notes`. |
| `GET /:id` | Read terms, history, checklist and file metadata. |
| `PATCH /:id` | Edit draft terms or notes with the current `revision`. |
| `POST /:id/actions` | Send `revision` and `action` as `approve`, `send`, `accept`, `withdraw`, `decline` or `expire`. Use `acceptanceDueAt` and optional `sentAt` for delivery (ISO timestamps). Use `verified: true` and `acceptedAt` (date only) for acceptance. |
| `GET /:id/pdf` | Download the generated draft or issued PDF. Use `?source=original` for the imported file. |
| `PUT /:id/signed?revision=N` | Store the returned PDF as a raw `application/pdf` body up to 2 MiB. |
| `GET /:id/signed` | Download the returned signed PDF. |
| `PATCH /:id/checklist` | Send `revision`, `key`, `done` and optional `note` for a manual checklist item. |

Missing authentication returns 401. Members and shared-key sessions receive
403. A missing PDF returns 404. Duplicate references and conflicts with the
current revision or lifecycle return 409. Reload the detail and review its
current state before retrying a conflicting change.

Both list endpoints default to page 1 with 25 items and accept up to 100
items per page. Status counts reflect the employee and search filters across
all statuses. Use the JSON body for name and reference searches so the terms
stay out of request URLs and access logs. A `search` query parameter on the
GET list or any query parameter on `POST /search` returns 400.

## Backup and recovery

The MongoDB collections for offers and counters are `teamoffers` and
`teamoffercounters`. A whole application database dump includes both
collections, the `employees` collection and the private PDF buffers embedded
in the offer records. Limit access to dumps and exported PDFs to the staff
authorized to handle those documents. See the existing MongoDB backup and
restore procedure. [MongoDB on the VPS](./mongo-on-vps.md#backups)

Before a release or historical import, snapshot the database and keep the
previous matched web and API artifacts. Ship `backend/assets/offers` with the
built API and its dependencies, and create the offer indexes before serving
the routes. If the release needs an application rollback, restore the matched
web and API artifacts. To recover database records, first restore the
snapshot into an isolated database and verify employee links, offer counts,
reference counters and PDF digests against the saved evidence. Coordinate a
live restore with the Owner so changes after the snapshot can be accounted for.
