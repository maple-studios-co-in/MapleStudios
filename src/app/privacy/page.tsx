import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Platform privacy notice | Maple Studios",
  description: "How Maple Studios Platform handles connected social accounts, WhatsApp conversations and production content.",
};

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-[#fffaf0] px-6 py-12 text-[#28211c] sm:py-20">
      <article className="mx-auto max-w-3xl space-y-8 text-base leading-7">
        <Link href="/" className="font-semibold text-[#741a14] underline underline-offset-4">Maple Studios</Link>
        <header>
          <p className="mb-3 text-sm text-[#6b6259]">Updated 2 December 2026</p>
          <h1 className="text-4xl font-semibold leading-tight">Platform privacy notice</h1>
          <p className="mt-5">This notice covers Maple Studios Platform, including its project content workflow, connected social accounts and WhatsApp Business inbox. Contact us at <a href="mailto:admin@maplestudios.ai" className="break-all underline">admin@maplestudios.ai</a>.</p>
        </header>
        <section className="space-y-3"><h2 className="text-2xl font-semibold">Information we use</h2>
          <p>When an authorized administrator connects a social account, the platform stores its account identifiers, display name, granted permissions, connection status and access credentials. It uses these to publish content selected and approved by authorized team members and to record publishing results.</p>
          <p>Project content includes briefs, captions, scripts, uploaded images or videos, assignments, comments and approval history. Connecting a social account does not make the project library publicly accessible. Selected approved assets are made available to the publishing provider when a publishing job runs.</p>
          <p>When you message our WhatsApp Business number, the inbox receives your WhatsApp identifier, message text or message type, timestamps and delivery information so an authorized operator can respond. This version does not download incoming WhatsApp media into the inbox.</p>
        </section>
        <section className="space-y-3"><h2 className="text-2xl font-semibold">Access and service providers</h2>
          <p>Access inside the platform is controlled by individual accounts and permissions. WhatsApp inbox access is limited to company owners in this version. Stored social access tokens, WhatsApp text and contact identifiers are encrypted in the application database.</p>
          <p>Meta processes connected Facebook, Instagram and WhatsApp activity under its own policies. Maple Studios runs the platform on its production server and uses Cloudflare R2 for private creative assets and encrypted recovery copies. A published post is visible according to the destination account and platform settings.</p>
          <p>The content-generation feature sends the prompts and references selected for that feature to the configured AI provider. The WhatsApp inbox does not automatically forward your messages to an AI model.</p>
        </section>
        <section className="space-y-3"><h2 className="text-2xl font-semibold">Retention and disconnection</h2>
          <p>WhatsApp inbox records have a 30-day active retention period from the message or event time. Expired records are excluded from the inbox and scheduled for database deletion. Project content and publishing history are retained for the work they support and can be reviewed through a deletion request.</p>
          <p>Recovery backups are separate from the active database. Deleting an active record does not immediately remove every backup copy. Backup copies remain restricted to recovery and administration; we will explain any remaining backup or required record retention when handling a deletion request.</p>
          <p>An authorized administrator can disconnect a social account in Content → Channels. You can also revoke the app&apos;s permissions in the relevant Meta account settings. Disconnecting the platform does not delete posts already published on Instagram or Facebook.</p>
        </section>
        <section className="space-y-3"><h2 className="text-2xl font-semibold">Your requests</h2>
          <p>Email us to request access, correction or deletion of information held by this platform. We may ask for enough information to verify that the request relates to your account. Do not send passwords, access tokens, identity documents or payment details with an initial request.</p>
          <Link href="/data-deletion" className="inline-block text-[#741a14] underline underline-offset-4">How to request data deletion</Link>
        </section>
      </article>
    </main>
  );
}
