import type { Metadata } from "next";
import { ArrowDownRight } from "lucide-react";
import LogoMark from "@/components/common/LogoMark";
import { Button } from "@/components/ui/button";
import { SampleDeck } from "@/components/content-site/SampleDeck";
import { Waitlist } from "@/components/content-site/Waitlist";
import consent from "../../../backend/src/modules/waitlist/consent.json";
import "./site.css";

const url = "https://content.maplestudios.ai/";
const title = "Maple Content — Editable carousels in your brand";
const description = "Type a topic and get a full set of slides in your brand, with text you can still edit. Join the Maple Content waitlist.";
const images = [{ url: "/content-site/share.png", width: 1200, height: 630, alt: "Maple Content sample carousel" }];

export const metadata: Metadata = {
  metadataBase: new URL(url),
  title: { absolute: title },
  description,
  authors: null,
  keywords: null,
  alternates: { canonical: url },
  icons: { icon: "/content-site/icon.svg" },
  openGraph: { title, description, url, siteName: "Maple Content", type: "website", images },
  twitter: { card: "summary_large_image", title, description, images },
};

function Brand() {
  return <span className="mc-wordmark"><LogoMark /> Maple Content</span>;
}

function JoinLink() {
  return (
    <Button asChild className="mc-cta">
      <a href="#waitlist">Join the waitlist <ArrowDownRight aria-hidden /></a>
    </Button>
  );
}

export default function ContentSite() {
  return (
    <div className="mc-site">
      <header className="mc-row"><Brand /><JoinLink /></header>
      <main>
        <section className="mc-hero">
          <h1>Carousels that<br />look <span>designed.
            <i aria-hidden /><i aria-hidden /><i aria-hidden /><i aria-hidden />
            <svg aria-hidden viewBox="0 0 40 44">
              <path d="M4 3 36 23 21 26 14 40Z" stroke="white" strokeWidth="3" strokeLinejoin="round" fill="currentColor" />
            </svg>
          </span></h1>
          <p>Type a topic. Get a full set of slides in your brand, with text you can still edit.</p>
          <JoinLink />
        </section>
        <SampleDeck />
        <Waitlist consent={consent.wording} />
      </main>
      <footer className="mc-row">
        <Brand />
        {/* Native top-level navigation bypasses the agency link transition. */}
        <div><a target="_top" href="/privacy">Privacy</a><a target="_top" href="/terms">Terms</a></div>
      </footer>
    </div>
  );
}
