import type { Metadata } from "next";
import Link from "next/link";

import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Platform privacy notice | Maple Studios",
  description: "How Maple Studios Platform handles connected social accounts, Canva and Figma connections, WhatsApp conversations and production content.",
};

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-[#fffaf0] px-6 py-12 text-[#28211c] sm:py-20">
      <article className="mx-auto max-w-3xl space-y-8 text-base leading-7">
        <Link href="/" className="font-semibold text-[#741a14] underline underline-offset-4">Maple Studios</Link>
        <header>
          <p className="mb-3 text-sm text-[#6b6259]">Updated {LEGAL.privacyUpdated}</p>
          <h1 className="text-4xl font-semibold leading-tight">Platform privacy notice</h1>
          <p className="mt-5">This notice covers Maple Studios Platform, including its project content workflow, connected social accounts, personal Canva and Figma connections, WhatsApp Business inbox and the job applications sent through our careers page. The platform is operated by {LEGAL.operator}, {LEGAL.noticeAddress}. Contact us at <a href={`mailto:${LEGAL.supportEmail}`} className="break-all underline">{LEGAL.supportEmail}</a>.</p>
        </header>
        <section className="space-y-3"><h2 className="text-2xl font-semibold">Information we use</h2>
          <p>When an authorized administrator connects a social account, the platform stores its account identifiers, display name, granted permissions, connection status and access credentials. It uses these to publish content selected and approved by authorized team members and to record publishing results.</p>
          <p>Project content includes briefs, captions, scripts, uploaded images or videos, assignments, comments and approval history. Connecting a social account does not make the project library publicly accessible. Selected approved assets are made available to the publishing provider when a publishing job runs.</p>
          <p>When you message our WhatsApp Business number, the inbox receives your WhatsApp identifier, message text or message type, timestamps and delivery information so an authorized operator can respond. This version does not download incoming WhatsApp media into the inbox.</p>
        </section>
        <section id="job-applications" className="space-y-3"><h2 className="text-2xl font-semibold">Job applications</h2>
          <p>When you apply for a role on our careers page, we store the name, email, phone number, portfolio link and message you enter, your answers to the questions asked for that role, the resume you attach, the role you applied for, and when you applied and agreed to this. We use them to consider you for that role and to contact you about it. Only people at Maple Studios who have been given access to job applications can see them, and they may add review notes.</p>
          <p>Applications have no fixed automatic deletion period. Email us at any time to ask for your application and resume to be deleted.</p>
        </section>
        <section id="invite-requests" className="space-y-3"><h2 className="text-2xl font-semibold">Invite requests for Maple Content</h2>
          <p>If you ask for an invite to Maple Content, we keep your email address and your optional answer to contact you about access and plan the beta. We delete the list when Maple Content opens to the public, or sooner if you ask.</p>
        </section>
        <section id="creative-connections" className="space-y-3"><h2 className="text-2xl font-semibold">Your Canva and Figma connections</h2>
          <p>You can connect your own Canva or Figma account to your individual Maple Studios account. Maple uses that authorization only for actions you request on content you are permitted to access. Connecting a provider does not give you access to additional Maple projects or give other Maple users your provider credentials.</p>
          <p>Maple stores the access and refresh credentials needed to keep your connection working, their expiry information and the connection&apos;s link to your Maple account. Figma may also return an account identifier, which Maple stores with that connection. Stored provider credentials are encrypted on the server. While you are authorizing, Maple also holds a temporary request identifier, its expiry and an encrypted verification value.</p>
          <p>When you create a blank Canva design from Maple, Maple sends Canva the content item&apos;s title and the design dimensions. When you send a saved carousel deck to Canva, Maple sends Canva a file containing that deck&apos;s slide text, colours and layout and its still images, and the item title. Maple keeps a record of the request: who sent it, the content item, Canva&apos;s job identifier, revisions and time. When you ask Maple to bring text back from a Canva design that was made from a saved deck, Maple requests a PowerPoint export of that design, downloads it and reads the text on its pages to compare it with the saved slides. The file is used for that comparison and is not stored. Text you choose to apply is saved in the content item&apos;s slides. Maple keeps a record of the request: who made it, the content item, the design, Canva&apos;s job identifier, revisions and time. When you check a linked design, Maple requests available details such as its title, update time and page count. The Figma connection reads available details of a file you link, including its name, update time, editor type and version. If you choose to attach finished frames to a draft, Maple also asks Figma for images of that file&apos;s slide frames, the ones you returned with the Maple Content plugin, and stores those images with the content item as review files. The permission Figma grants for this covers the contents of files you can access; Maple requests only those frames, only when you ask, and does not store the file&apos;s layers. Maple does not edit the Figma file or synchronize its canvas.</p>
          <p>Details fetched through your connection are shown to you; they are not saved for other project members. When you save a design link, Maple keeps the provider, the file link or design identifier, the related project and content item, who linked it, and revision and timing information. People permitted to read that content item can see the saved link. Saving it does not change the design&apos;s sharing permissions in Canva or Figma.</p>
          <p>When you request a Canva export, Maple keeps what it needs to track the request: the export and design identifiers, chosen format, requesting account, related content item, revisions and request time. Download links returned by Canva are shown to you and are not stored in those records. Exported artwork enters Maple&apos;s content storage only when you choose to attach an export to a draft or upload it yourself. When you attach an export, Maple downloads the files from Canva and stores them as review assets of that content item. Review and publishing remain separate actions.</p>
          <p>Canva and Figma process what you do in their services under their own policies. Editing or deleting a file there is separate from managing a Maple content item.</p>
          <p>If you add your own Google Gemini API key, Maple stores it encrypted and linked to your account alone: Maple gives no other user, owners included, a way to use or see it, and you can remove it at any time in My connections. When you confirm a video run, Maple sends Google, with your key, the clip&apos;s wording, its opening still and the character and product images you chose, and for a talking take the finished clip for a transcript. Maple keeps, with the project&apos;s content, the clips Google returns, the identifier of each request, the usage Google reported for it and the transcript; Maple does not receive your Google billing details. Google handles what it receives under its own privacy terms, keeps a stored request for the period set in your own Google project, and marks generated video with its SynthID watermark.</p>
        </section>
        <section className="space-y-3"><h2 className="text-2xl font-semibold">Access and service providers</h2>
          <p>Access inside the platform is controlled by individual accounts and permissions. WhatsApp inbox access is limited to company owners in this version. Stored social access tokens, WhatsApp text and contact identifiers are encrypted in the application database.</p>
          <p>Meta processes connected Facebook, Instagram and WhatsApp activity under its own policies. Maple Studios runs the platform on its production server and uses Cloudflare R2 for private creative assets and encrypted recovery copies. Platform email is delivered through Resend. A published post is visible according to the destination account and platform settings.</p>
          <p>The content-generation features send the prompts and references selected for them to the configured AI providers: currently Anthropic for writing, and OpenAI for images, including illustrations, character reference images and stills for reels. Reference images you choose, such as a style&apos;s, a character&apos;s or a product&apos;s, are sent with an image request. Connecting Canva or Figma does not send your designs to an AI model, and the WhatsApp inbox does not automatically forward your messages to one.</p>
        </section>
        <section className="space-y-3"><h2 className="text-2xl font-semibold">Retention and disconnection</h2>
          <p>WhatsApp inbox records have a 30-day active retention period from the message or event time. Expired records are excluded from the inbox and scheduled for database deletion. Project content and publishing history are retained for the work they support and can be reviewed through a deletion request.</p>
          <p>Recovery backups are separate from the active database. Deleting an active record does not immediately remove every backup copy. Backup copies remain restricted to recovery and administration; we will explain any remaining backup or required record retention when handling a deletion request.</p>
          <p>Choose Disconnect for Canva or Figma in My connections to remove the active credentials and pending authorization requests Maple holds for that connection. This stops Maple from using it. Disconnecting in Maple does not revoke the authorization at the provider; use the provider&apos;s account settings to revoke Maple&apos;s access there. Disconnecting does not delete saved design links, export records, records of decks sent to Canva and of text brought back from it, uploaded artwork, images attached from Figma, project history, Canva designs or Figma files, and those records have no fixed automatic deletion period; you can ask us to review them for deletion.</p>
          <p>An authorized administrator can disconnect a social account in Content → Channels. You can also revoke the app&apos;s permissions in the relevant Meta account settings. Disconnecting the platform does not delete posts already published on Instagram or Facebook.</p>
        </section>
        <section className="space-y-3"><h2 className="text-2xl font-semibold">Your requests</h2>
          <p>Email us to request access, correction or deletion of information held by this platform. We may ask for enough information to verify that the request relates to your account. Do not send passwords, access tokens, identity documents or payment details with an initial request.</p>
          <p className="flex flex-wrap gap-x-6 gap-y-2">
            <Link href="/data-deletion" className="text-[#741a14] underline underline-offset-4">How to request data deletion</Link>
            <Link href="/terms" className="text-[#741a14] underline underline-offset-4">Workspace terms</Link>
          </p>
        </section>
      </article>
    </main>
  );
}
