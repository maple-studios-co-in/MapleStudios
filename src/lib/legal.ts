/* Facts shared by the public Terms, privacy and data-deletion pages.
   Change the version and effective date together whenever the Terms text changes,
   and the privacy date whenever the privacy or deletion text changes. */
export const LEGAL = {
  brand: "Maple Studios",
  // The legal operator as recorded in Company & templates settings and the GST registration.
  operator: "Manisha Agrawal, sole proprietor, trading as Maple Studios",
  noticeAddress:
    "Third and Fourth Floor, Plot No. 56, Block A-2, Ware Housing Scheme, Kirti Nagar, New Delhi, Delhi 110015, India",
  supportEmail: "admin@maplestudios.ai",
  termsVersion: "1.4",
  termsEffective: "9 December 2026",
  privacyUpdated: "16 December 2026",
} as const;
