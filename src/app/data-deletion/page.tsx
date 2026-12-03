import type { Metadata } from "next";
import Link from "next/link";

import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Data deletion instructions | Maple Studios",
  description: "Request deletion of information held by Maple Studios Platform.",
};

export default function DataDeletionPage() {
  return (
    <main className="min-h-screen bg-[#fffaf0] px-6 py-12 text-[#28211c] sm:py-20">
      <article className="mx-auto max-w-3xl space-y-8 text-base leading-7">
        <Link href="/" className="font-semibold text-[#741a14] underline underline-offset-4">Maple Studios</Link>
        <h1 className="text-4xl font-semibold leading-tight">Request data deletion</h1>
        <p>To request deletion of information held by Maple Studios Platform, email <a className="break-all text-[#741a14] underline" href="mailto:admin@maplestudios.ai?subject=Platform%20data%20deletion%20request">admin@maplestudios.ai</a> with the subject <strong>Platform data deletion request</strong>.</p>
        <ol className="list-decimal space-y-4 pl-6">
          <li>Identify the relevant service: WhatsApp, Instagram, Facebook, a Canva or Figma connection, or the Maple Studios project platform.</li>
          <li>Include your account handle, the email associated with your platform account, or the WhatsApp number involved, and describe the information you want removed. For a Canva or Figma connection, name the provider and the design links, content items or connection records you want reviewed; include a record link only when it is needed to identify them.</li>
          <li>We will verify the request, identify the applicable records and reply with the action taken or an explanation of records that must remain.</li>
        </ol>
        <p>Do not include passwords, verification codes, access tokens, API keys, government ID documents, payment details or copies of confidential designs. We will request proportionate verification if needed.</p>
        <p>You can remove an active Canva or Figma connection yourself in My connections by choosing Disconnect, and revoke the authorization separately in that provider&apos;s account settings. Neither step automatically deletes existing project content, saved design links or files stored with the provider. Delete or manage files held by Canva or Figma through that provider.</p>
        <p>Disconnecting Maple Studios through your Meta account settings revokes the connection. It does not automatically erase existing Maple Studios records or posts already published to your account. Delete published posts through the destination platform if you want them removed there.</p>
        <p>Recovery backups have a separate lifecycle. We will explain any backup copies or required business records that remain rather than promise immediate deletion of every copy.</p>
        <p className="text-sm text-[#6b6259]">Requests are handled by {LEGAL.operator}. Updated {LEGAL.privacyUpdated}.</p>
        <p className="flex flex-wrap gap-x-6 gap-y-2">
          <Link href="/privacy" className="text-[#741a14] underline underline-offset-4">Read the platform privacy notice</Link>
          <Link href="/terms" className="text-[#741a14] underline underline-offset-4">Workspace terms</Link>
        </p>
      </article>
    </main>
  );
}
