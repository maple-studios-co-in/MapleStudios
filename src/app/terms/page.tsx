import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Workspace terms | Maple Studios",
  description: "Terms for using the invitation-only Maple Studios workspace and its Canva and Figma connections.",
};

const link = "text-[#741a14] underline underline-offset-4";

const sections: { id: string; title: string; body: ReactNode[] }[] = [
  {
    id: "purpose",
    title: "1. Purpose and existing agreements",
    body: [
      <>These terms cover access to the invitation-only Maple Studios workspace and its Canva and Figma connections. An invitation permits only the work and access assigned to your individual account. It does not create an employment relationship, a client engagement or authority to act for another person.</>,
      <>Your employment, contractor, client, confidentiality, intellectual-property, data-processing and other signed agreements continue to govern the matters they cover. These terms do not amend or weaken those agreements, transfer ownership they allocate, reduce agreed service or security commitments, or replace their dispute provisions. If these terms conflict with such an agreement, that agreement governs the conflict. Nothing here excludes rights or obligations that applicable law does not permit the parties to exclude.</>,
    ],
  },
  {
    id: "accounts",
    title: "2. Who can use the workspace",
    body: [
      <>The workspace is for invited adults, aged 18 or older, acting in a professional capacity: Maple Studios staff and contractors, client representatives and approved vendor reviewers. There is no public sign-up. Do not use the workspace if you are under 18. We rely on the invitation process and your confirmation; we do not run a separate age-verification check.</>,
      <>Use your own invited account and protect its sign-in credentials. Do not share accounts, impersonate another person, bypass access controls or use another person&apos;s Canva or Figma credentials. Access only the projects, records and functions made available to you for your authorized work. Receiving a link does not authorize access to a restricted record.</>,
      <>You must have authority to perform the actions you request, including actions for an employer or client, and you must meet the eligibility requirements of any provider you connect.</>,
      <>Report suspected account misuse or access to unintended information to <a className={link} href={`mailto:${LEGAL.supportEmail}`}>{LEGAL.supportEmail}</a>. Do not include passwords, access tokens, verification codes or confidential source files in an initial report.</>,
    ],
  },
  {
    id: "connections",
    title: "3. Your own Canva, Figma and Google accounts",
    body: [
      <>Creative connections are optional. Authorize only an account you are entitled to use, through the provider&apos;s own authorization screen. Maple project permissions and the provider&apos;s file permissions apply separately: a connection does not expand your Maple access or share your provider credentials with teammates.</>,
      <>The Canva connection lets you request a blank design, send a saved carousel deck to your Canva account as a new editable design, save a design link, check available details of a linked design and request a supported export. For a design made from a saved deck, you can also ask Maple to read the design&apos;s text back: Maple requests a PowerPoint export, shows you the text that changed, and updates the saved slides only when you apply it. You edit the design in Canva. An exported file becomes Maple content only when you choose to attach it to a draft or upload it yourself; when you bring text back, only the text you apply is saved, not the file. Available formats and operations depend on the design, your provider permissions and the provider&apos;s service.</>,
      <>The Figma connection reads available details of a file you explicitly link, such as its name and when it was last changed. When you choose to attach finished frames, it also requests images of that file&apos;s slide frames and adds them to your draft. It does not edit or synchronize the Figma canvas. The separate Maple Figma plugin moves editable carousel text through manual import and export; it is not run by connecting your account.</>,
      <>When you save a design link, people permitted to read that Maple content item can see the link. Saving it does not change sharing permissions on the provider file. Details fetched using your connection are shown to you and are not stored for other project members. Check the recipient and permission settings before moving confidential material between services.</>,
      <>Canva and Figma supply their own services under their own agreements and policies. Maple does not grant provider subscriptions, licensed assets or permissions on their behalf, and their plan limits and licensing rules continue to apply. The integration is not an endorsement or certification by either provider.</>,
      <>Generating video clips is optional and uses your own Google Gemini API key, which you add in My connections. When you confirm a run, Maple sends Google, with your key, what that clip needs: its wording, the still it opens on, and the character and product images you chose; for a talking take, Maple also sends the finished clip to Google with your key to compare its words with the script. Google charges your own Google account for every clip it generates, whether or not you keep it. Maple shows an estimate first, but it cannot see, hold, dispute or refund Google&apos;s charges, and Google supplies its service under its own terms and policies. Add only a key you are entitled to use, and send only images you have the right to send.</>,
    ],
  },
  {
    id: "content",
    title: "4. Content, ownership and permissions",
    body: [
      <>Upload, link, export or share material only when you have the rights and authority needed for the intended use and recipients. This includes personal information, client-confidential material, images, music, fonts, trademarks and third-party design assets. Having technical access to a file does not by itself establish permission to use or distribute it.</>,
      <>Ownership and permitted use stay with the relevant rights holders and are governed by the applicable agreements and licenses. These terms do not make uploaded content your property, assign it to Maple or override an employer&apos;s or client&apos;s rights. A provider export or a Maple approval does not clear copyright, release, consent or licensing restrictions. Check the applicable license before client delivery, advertising, redistribution or reuse; content from a provider&apos;s library can carry additional restrictions even when it is part of your design.</>,
      <>To the extent you are authorized to give permission, you permit Maple to store, reproduce, display, process and transmit the material only as needed to operate the workspace workflow you request, make it available to authorized recipients, and meet security, recovery and record-keeping obligations. This permission is limited by the applicable agreement, the privacy notice and retention obligations. It is not permission for unrelated advertising, public portfolio use, sale of content or training a general-purpose AI model.</>,
    ],
  },
  {
    id: "review",
    title: "5. Review, approval and publishing",
    body: [
      <>Saving a draft, linking a design, downloading an export or connecting a provider does not approve a deliverable or publish it. Follow the project&apos;s approval process and use only the functions you are authorized to use. Check the actual file, revision, factual claims, rights and intended destination before approving or requesting publication.</>,
      <>Publishing and scheduling are separate, permission-controlled actions. A job that was already authorized and scheduled may run at its scheduled time; nothing is published merely because a creative account was connected. A connection, a successful export or an internal approval does not waive a required client sign-off or change an agreed scope of work, and these integrations do not themselves authorize charges, paid generation or additional deliverables.</>,
    ],
  },
  {
    id: "conduct",
    title: "6. Confidentiality and appropriate use",
    body: [
      <>Follow the confidentiality and information-handling obligations that apply to your work. Do not use the workspace or its connections for unlawful activity, infringement, deceptive impersonation, unauthorized collection of information, credential sharing or getting around a provider&apos;s restrictions. Do not move material to a provider when your client, employer, license or agreement prohibits that transfer. Vendor reviewers work with synthetic material only unless a separate, explicit approval says otherwise.</>,
    ],
  },
  {
    id: "privacy",
    title: "7. Privacy, disconnecting and deletion",
    body: [
      <>How information is handled is described in the <Link className={link} href="/privacy">platform privacy notice</Link> and the <Link className={link} href="/data-deletion">data-deletion instructions</Link>, together with any data-processing agreement that applies to you.</>,
      <>Choose Disconnect in My connections to remove the active credentials and pending authorization requests Maple holds for that connection. Disconnecting in Maple does not revoke the authorization at Canva or Figma; use the provider&apos;s account settings to revoke it there. Disconnecting cannot undo an action a provider has already completed.</>,
      <>Disconnecting, or archiving a Maple item, does not delete provider files, saved design links, uploaded exports, export records or project history. A deletion request is separate from disconnecting, and removing a record from the active system does not immediately erase every recovery backup. These terms set no retention period and create no right to keep material indefinitely.</>,
    ],
  },
  {
    id: "access",
    title: "8. Access changes, service limits and support",
    body: [
      <>Authorized administrators can change or suspend workspace access when work authorization changes, an account is compromised or access must be restricted to protect the workspace, subject to applicable agreements and law. Ending access does not by itself end an employment or client agreement, waive delivery obligations or decide who owns retained work. Arrange any handover through your project contact.</>,
      <>Provider availability, permissions and API changes can affect connection features. Report a problem to <a className={link} href={`mailto:${LEGAL.supportEmail}`}>{LEGAL.supportEmail}</a>. This section creates no uptime, response-time or deletion guarantee, and does not reduce any commitment already owed under an applicable agreement or law.</>,
    ],
  },
  {
    id: "changes",
    title: "9. Version and changes",
    body: [
      <>This is version {LEGAL.termsVersion}, effective {LEGAL.termsEffective}. It applies to your use of the workspace from that date, or from when you are first given access if that is later. Signing in before these terms were published, or authorizing Canva or Figma, was not by itself acceptance of them.</>,
      <>When the terms change we will publish the new version on this page with its version number and effective date, and tell account holders in the workspace or by email before a material change takes effect. Changes are not retroactive. A signed agreement can only be changed through the process that agreement sets out.</>,
    ],
  },
];

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-[#fffaf0] px-6 py-12 text-[#28211c] sm:py-20">
      <article className="mx-auto max-w-3xl space-y-8 text-base leading-7">
        <Link href="/" className="font-semibold text-[#741a14] underline underline-offset-4">Maple Studios</Link>
        <header>
          <p className="mb-3 text-sm text-[#6b6259]">Version {LEGAL.termsVersion} · Effective {LEGAL.termsEffective}</p>
          <h1 className="text-4xl font-semibold leading-tight">Workspace terms</h1>
          <p className="mt-5">The Maple Studios workspace is operated by {LEGAL.operator} (&ldquo;Maple&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;).</p>
          <address className="mt-3 not-italic text-[#4d443c]">
            {LEGAL.noticeAddress}
            <br />
            Support and notices: <a className={`break-all ${link}`} href={`mailto:${LEGAL.supportEmail}`}>{LEGAL.supportEmail}</a>
          </address>
        </header>
        {sections.map((section) => (
          <section key={section.id} id={section.id} className="space-y-3">
            <h2 className="text-2xl font-semibold">{section.title}</h2>
            {section.body.map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
          </section>
        ))}
        <p className="flex flex-wrap gap-x-6 gap-y-2">
          <Link href="/privacy" className={link}>Platform privacy notice</Link>
          <Link href="/data-deletion" className={link}>How to request data deletion</Link>
        </p>
      </article>
    </main>
  );
}
