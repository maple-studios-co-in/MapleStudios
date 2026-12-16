# Careers and job applications

Built and released 16 December 2026; see `releases/2026-12-16-careers-reporting-lines-and-tasks.md`.

- **Vacancies** are the website's `careers` collection, edited in Admin → Careers. `/careers` lists published roles; `/careers/<page address>` shows one with its form at `#apply`. Unpublishing a role removes its page and refuses new applications. Until someone saves a role on a server, the list is the UI/UX Designer vacancy in `src/lib/admin/cms/seed.ts`; after that, only the console's list counts.
- **Applications** go browser → `/api/careers/apply` (checks origin, size, fields and that the role is open) → `POST /api/v1/careers/applications` (checks again, PDF only, 5 MB, 10 an hour per connection, 300 a day) → `JobApplication` in MongoDB, resume included. The general `/api/v2` proxy refuses the public path. Nothing is written to the CMS files, which are public.
- **Review** is Admin → Job applications: status, private notes, resume download, permanent delete. Permissions are `applications` read, update, download and delete. No existing role has them, so only Owners see applications until a role is edited in Settings.
- **Limits.** Resumes are not virus-scanned. No email is sent to the applicant or the team. There is no automatic deletion date; the privacy notice says so. Database backups include applications.

## New look and one Careers screen

Built 16 December 2026 on `dev/careers-design`, on top of `dev/notifications`. Not released yet.

- **Type.** Careers pages use Anek Latin (Ek Type, Open Font License) from Google Fonts, set by two lines in `.careers` in `src/app/globals.css`. The rest of the website uses Catilde and Red Hat Display, set by `.font-serif-luxury` and `.font-sans-luxury` in the same file; changing those two changes the whole site. The logo lettering also uses the first one, so it needs a class of its own if that is done.
- **Website.** `/careers` opens with the studio's own hiring line from the About page, then the roles, then real projects. A role page has the facts and an Apply button first, and on phones the button stays in reach. The form takes a dropped file.
- **Admin.** Careers replaces the table editor and Job applications. Roles: written as the page reads, saved on purpose, opened and closed as a separate step. Applicants: a board by stage, with the resume, details and notes side by side. The resume opens in the browser's PDF reader and is not scanned for viruses. `/admin/applications` still works.
- **Access** is unchanged: roles need `website.careers`, applicants need `applications`; someone with one sees only that part.
