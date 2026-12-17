# Job pages: "Location" and a Qualification line

**Live since 17 December 2026, about 13:06 UTC** at `a329e05`, from `release/2026-12-17-job-qualification`. Previous live version: `a5d2b74`. Approved by the owner in session ("Yes, release").

**The next release must be built on `a329e05`.** Scripts and receipt: `/home/deploy/private/job-qualification-release/`. Backup: `pre-carousel-a329e051`. Server candidate: 1,658 tests passed, 2 skipped, none failed; both builds passed.

Asked for by the owner in session, for the Sales Intern page.

- "Place" reads "Location" on every job page and in Admin → Careers.
- A job can have a Qualification, shown beside its type, location and team. Optional; a job without one shows nothing.

Changed in the live console the same day, with no release: the Sales Intern team is Business Development, both "Why do you want this role?" and the 20-second question are required, and the degree is the first line of "What we are looking for". Saving there means the console's own list now counts, not the seed.

After the release the degree moved from the list to the Qualification on the Sales Intern and UI/UX Designer pages.

## Vacancies opened from the console the same day

Founder's Office, Content Writer, Video Editor, AI Engineer and Product Designer interns. The UI/UX Designer became a hybrid internship with a broader brief. These live only in the console's list on the server (`data/cms/careers.json`, in the CMS backup), not in the seed.
