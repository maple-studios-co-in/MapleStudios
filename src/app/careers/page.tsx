import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import Footer from "@/components/common/Footer";
import Navbar from "@/components/common/Navbar";
import SeoJsonLd from "@/components/common/SeoJsonLd";
import { getOpenRoles, getWorkProjects } from "@/lib/admin/cms/public";
import { withSeo } from "@/lib/admin/cms/seo";
import { ABOUT_PAGE } from "@/lib/constants";

/* A role opened or closed in the console shows on the next visit. */
export const revalidate = 0;

const { manifestoLead, manifestoStandard } = ABOUT_PAGE.team;
// The studio's own line, in its two sentences: the first sets up, the second is the headline.
const [setUp, headline] = manifestoLead.split(/(?<=\.)\s+/);

export async function generateMetadata(): Promise<Metadata> {
  return withSeo("/careers", { title: "Careers | Maple Studios", description: `${manifestoLead} See the open roles at Maple Studios, New Delhi.` });
}

export default async function CareersPage() {
  const [roles, projects] = await Promise.all([getOpenRoles(), getWorkProjects()]);
  const work = projects.filter((p) => p.image).slice(0, 4);
  return (
    <main className="careers min-h-screen selection:bg-[#741a14] selection:text-white">
      <Navbar />
      <SeoJsonLd path="/careers" />
      <header className="bg-[#741a14] px-5 pb-14 pt-[132px] text-[#fff3d3] sm:px-10 lg:px-[5vw] lg:pb-20 lg:pt-[168px]">
        <p className="text-lg text-[#fff3d3]/85 lg:text-xl">{setUp}</p>
        <h1 className="mt-3 max-w-[15ch] text-[clamp(2.75rem,7.2vw,7rem)] leading-[0.98]">{headline ?? manifestoLead}</h1>
        <p className="mt-8 max-w-[46ch] text-lg leading-relaxed lg:text-xl">{manifestoStandard.charAt(0).toUpperCase() + manifestoStandard.slice(1)}</p>
      </header>

      <section aria-labelledby="open-roles" className="px-5 py-16 sm:px-10 lg:px-[5vw] lg:py-24">
        <h2 id="open-roles" className="text-[clamp(1.75rem,2.6vw,2.5rem)] leading-tight">{roles.length ? (roles.length === 1 ? "One open role" : `${roles.length} open roles`) : "No open roles right now"}</h2>
        {roles.length ? (
          <ul className="mt-8 space-y-4 lg:mt-10">
            {roles.map((role) => (
              <li key={role.id}>
                <Link href={`/careers/${role.slug}`} className="group grid gap-x-12 gap-y-5 rounded-3xl bg-[#fdf4e3] p-6 outline-none transition-colors duration-200 hover:bg-[#fbe9c8] focus-visible:ring-4 focus-visible:ring-[#741a14] sm:p-9 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:p-12">
                  <div>
                    <h3 className="text-[clamp(2rem,4vw,3.75rem)] leading-[1.02] text-[#741a14]">{role.role}</h3>
                    <p className="mt-4 text-[17px]">{[role.type, role.location].filter(Boolean).join(", ").replace(/(\w)-(\w)/g, "$1\u2011$2")}</p>
                  </div>
                  <div className="flex flex-col justify-between gap-7">
                    <p className="max-w-[52ch] text-lg leading-relaxed">{role.description.split("\n")[0]}</p>
                    <span className="inline-flex min-h-13 w-fit items-center rounded-full bg-[#741a14] px-7 text-[17px] font-semibold text-white transition-transform duration-200 group-hover:translate-x-1">See the role and apply</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="mt-4 max-w-[52ch] text-lg">New roles are posted on this page first. Please look again later.</p>}
      </section>

      {work.length ? (
        <section aria-labelledby="the-work" className="px-5 pb-20 sm:px-10 lg:px-[5vw] lg:pb-28">
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
            <h2 id="the-work" className="text-[clamp(1.75rem,2.6vw,2.5rem)] leading-tight">Work you would be part of</h2>
            <Link href="/work" className="text-[17px] font-semibold text-[#741a14] underline decoration-2 underline-offset-[6px] hover:decoration-4">See all our work</Link>
          </div>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:mt-10 lg:grid-cols-6">
            {work.map((p, i) => (
              <li key={p.id} className={i === 0 || i === 3 ? "lg:col-span-4" : "lg:col-span-2"}>
                <Link href={`/work/${p.id}`} className="group block rounded-3xl outline-none focus-visible:ring-4 focus-visible:ring-[#741a14]">
                  <span className="relative block aspect-[4/3] overflow-hidden rounded-3xl bg-[#f3ece4] lg:aspect-auto lg:h-[min(26vw,400px)]">
                    {/^\//.test(p.image) ? <Image src={p.image} alt="" fill sizes={i === 0 || i === 3 ? "(min-width: 1024px) 60vw, (min-width: 640px) 50vw, 100vw" : "(min-width: 1024px) 30vw, (min-width: 640px) 50vw, 100vw"} className="object-cover transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transform-none" />
                      // eslint-disable-next-line @next/next/no-img-element
                      : <img src={p.image} alt="" className="size-full object-cover" />}
                  </span>
                  <span className="mt-3 block text-[17px] font-semibold">{p.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <Footer />
    </main>
  );
}
