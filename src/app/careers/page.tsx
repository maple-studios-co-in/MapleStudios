import type { Metadata } from "next";
import Link from "next/link";

import Footer from "@/components/common/Footer";
import Navbar from "@/components/common/Navbar";
import SeoJsonLd from "@/components/common/SeoJsonLd";
import { PageHero } from "@/components/pages/PageKit";
import { getOpenRoles } from "@/lib/admin/cms/public";
import { withSeo } from "@/lib/admin/cms/seo";

/* A role opened or closed in the console shows on the next visit. */
export const revalidate = 0;

const INTRO = "We are a small studio in New Delhi. Here is who we are looking for right now.";

export async function generateMetadata(): Promise<Metadata> {
  return withSeo("/careers", { title: "Careers | Maple Studios", description: INTRO });
}

export default async function CareersPage() {
  const roles = await getOpenRoles();
  return (
    <main className="min-h-screen bg-[#fff3d3] text-black selection:bg-[#761c17] selection:text-white">
      <Navbar />
      <SeoJsonLd path="/careers" />
      <PageHero title="Careers" subtitle={INTRO} />
      <section aria-label="Open roles" className="px-[18px] py-[max(64px,7vw)] lg:px-[8%]">
        {roles.length ? (
          <ul className="border-b border-[#741a14]/30">
            {roles.map((role) => (
              <li key={role.id} className="border-t border-[#741a14]/30">
                <Link href={`/careers/${role.slug}`} className="group flex flex-col gap-3 py-8 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
                  <span>
                    <span className="block font-serif-luxury text-[max(30px,2.9vw)] leading-tight text-[#741a14]">{role.role}</span>
                    <span className="mt-2 block font-sans-luxury text-[16px] text-black/75">
                      {[role.department, role.type, role.location].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-4 font-sans-luxury text-[15px] font-bold text-[#741a14]">
                    See the role
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/figma/arrow-maroon.svg" alt="" className="w-[15px] transition-transform duration-300 group-hover:translate-x-1" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="max-w-[620px]">
            <h2 className="font-serif-luxury text-[max(30px,2.9vw)] leading-tight text-[#741a14]">No open roles right now</h2>
            <p className="mt-4 font-sans-luxury text-[17px] leading-relaxed text-black/80">New roles are posted on this page. Please check again later.</p>
          </div>
        )}
      </section>
      <Footer />
    </main>
  );
}
