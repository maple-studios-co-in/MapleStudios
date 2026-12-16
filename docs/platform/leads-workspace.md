# Leads

Built and released 16 December 2026 (live revision `8b026b48`). The same release added products and services as tags and follow-up dates in imports: see `lead-plan.md`.

- **Lists.** Today, Overdue, Upcoming, Waiting for client, Unassigned and All leads, with the same server rules as before. Cards are the default on phones and lines elsewhere, until the person chooses.
- **When a list is empty** (`leadView.ts`): no leads at all, no match for the search and filters, and nothing due are different answers, each with a way on. Counts come from `GET /leads`, so they include only leads the person may see.
- **Filters** are folded away; each one in force stays visible and can be removed alone. Import, export and segments are in the menu beside New lead, shown only to people who may use them.
- **New lead** asks for contact, company, owner and next follow-up first. Research, business details and custom fields are folded, and open by themselves when they hold something or need a correction.
- **The lead panel** (`LeadPanel.tsx`) keeps focus and Tab inside, closes on Escape, and returns to the lead's line. It asks before dropping unsaved details, notes, call summaries or proposal text. Deleting asks in the same place.
- **Unchanged:** consent, visibility, proposal approval and version freezing, and the Won and acceptance checks before client onboarding. The server enforces all of them.
- **Search** matches whole words, as before: "Rit" does not find "Ritu".
