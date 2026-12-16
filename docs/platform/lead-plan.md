# Finding leads for Maple Studios

Written 16 December 2026. Contact details never go in this repository; lead files live outside it and in the Leads screen.

## Who each offer is for

| Offer | Look for | Ready to sell? |
|---|---|---|
| Keeri | Furniture, lighting, mattress and furnishing makers outside Delhi; interior studios that quote by room. India only. Poor fit: marketplace sellers, cash on delivery, several warehouses | As a guided trial: its plan is ten businesses by 31 March 2027 |
| Shoku | Cafés, bakeries and restaurant groups with 2 to 25 outlets, a PDF menu or orders only through delivery apps | Yes, as a small first project |
| Voice agent | Dairies, food brands, home services, developers, coaching and travel firms that print a helpline. Model: the dairy helpline work | Yes, a demo exists (`msva`) |
| Dubbing and translation | Institutes with recorded courses in English whose learners would follow Hindi better | Yes, English to Hindi (`maple-dub`) |
| Fabrication intelligence | Steel, sheet-metal, tank and conveyor makers that quote from drawings. Model: Sarvottam Udyog, shown on maplestudios.ai/work | Yes, as a sample on one of their drawing packages |
| Marketing agents | Firms that already post and advertise but follow up slowly | As part of another project first |
| Custom system, AI automation | Manufacturers, distributors, logistics and event firms that run on forms, PDFs and email | Yes |
| Website, Online store, Branding | Any of the above with a dated or broken site | Yes |
| Marketing, AI ads, Video and content | Consumer brands, schools, clinics and stays whose content has stopped | Yes |
| Dundies | Rewards and recognition, decided by the owner on 16 December 2026. Companies of about 50 to 1,000 people that already give awards, and event firms as partners | Needs a demo that shows recognition: its own repository still describes a virtual office |
| Content Engine | Designers and agencies that post for clients | Early users only |

## Where leads come from

1. **People who already know Maple:** clients, suppliers and past enquiries. Best odds, so first.
2. **Website enquiries**, already linked to leads from Audience, Enquiries.
3. **Weekly research.** A business is found by search, then its own website must show a need and a business email or phone. Every contact is checked against that page by script. Yashaswi gets only those that pass.
4. **Maple's own ads and posts**, once one offer has had replies. Needs a form that writes into Leads.
5. **Paid sources**, only if 1 to 4 run dry: a trade portal's own enquiry service, or exhibitor lists.

Not used: bought lists, LinkedIn or map scraping, personal numbers, bulk WhatsApp or SMS.

## The week

- **Monday:** new checked leads are imported, tagged with what they could use and given a first date, eight a day.
- **Daily:** work the Today list. One short email each, about the one thing seen on their site. Log every outcome.
- **If no reply:** one follow-up after three working days and a last one a week later, then Lost with the reason.
- **Friday:** look at replies and calls by offer. Do more of what gets replies, and drop what does not after about 30 tries.

A lead who says no, or asks not to be contacted, is marked Unsubscribed the same day.

## Next builds, in order

1. A review list where researched leads wait for a yes before they become leads, filled through Maple's Claude connection.
2. An enquiry form for ads that tags the offer by itself.
3. Replies and calls counted by offer, on the Leads screen.

## Import columns

Contact, Last name, Email, Phone, Company, Website, Industry, City, Segment, Tags, Source, Follow up on (`YYYY-MM-DD`, 11 am India time), Follow up note, then `custom:` fields. Choose the owner on the import screen. A follow-up someone already planned is never replaced. Offers are ordinary tags.

## Products and services

Leads, the menu beside New lead, Products and services. Whoever assigns leads may add, rename and remove. The list is `lead_offers` in the database (`leads/offers.ts`) and fills itself the first time Leads is opened. Removing hides one from the buttons and leaves every lead as it was. Renaming changes leads and saved segments; a draft campaign that filters by the old tag must be changed by hand.

## Naming clients

Work shown on maplestudios.ai may be shown to a lead. ISOMT and Sarvottam have confidentiality agreements: no client's data, drawings, calls or lectures are used as a sample, and ISOMT is not named without its written yes. Businesses Maple already works with or has pitched are not in the research lists, so nobody writes to them as a stranger.
