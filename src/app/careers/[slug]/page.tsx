import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import Footer from "@/components/common/Footer";
import Navbar from "@/components/common/Navbar";
import SeoJsonLd from "@/components/common/SeoJsonLd";
import ApplicationForm from "@/components/pages/careers/ApplicationForm";
import ApplyBar from "@/components/pages/careers/ApplyBar";
import { getOpenRole } from "@/lib/admin/cms/public";
import { withSeo } from "@/lib/admin/cms/seo";

export const revalidate = 0;

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const role = await getOpenRole(slug);
  if (!role) return { title: "Role not found | Maple Studios" };
  return withSeo(`/careers/${slug}`, {
    title: `${role.role} | Careers at Maple Studios`,
    description: role.description.split("\n")[0].slice(0, 200) || `Apply for ${role.role} at Maple Studios.`,
  });
}

/** Heading on the left, words on the right, so each part can be found at a glance. */
function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-x-12 gap-y-5 border-t border-[#2a1a1b]/15 py-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)] lg:py-14">
      <h2 className="text-[clamp(1.6rem,2.3vw,2.25rem)] leading-[1.12]">{title}</h2>
      <div className="max-w-[62ch]">{children}</div>
    </section>
  );
}
const Points = ({ items }: { items: string[] }) => <ul className="space-y-4">{items.map((item) => <li key={item} className="grid grid-cols-[14px_1fr] gap-4 text-lg leading-relaxed"><span aria-hidden="true" className="mt-[0.62em] size-[9px] rounded-[2px] bg-[#c4462f]" />{item}</li>)}</ul>;

export default async function RolePage({ params }: Props) {
  const { slug } = await params;
  const role = await getOpenRole(slug);
  if (!role) notFound();
  const facts = [["Type", role.type], ["Location", role.location], ["Team", role.department], ["Qualification", role.qualification]].flatMap(([label, value]) => (label && value ? [{ label, value }] : []));

  return (
    <main className="careers min-h-screen selection:bg-[#741a14] selection:text-white">
      <Navbar />
      <SeoJsonLd path={`/careers/${slug}`} />
      <header className="bg-[#741a14] px-5 pb-12 pt-[124px] text-[#fff3d3] sm:px-10 lg:px-[5vw] lg:pb-16 lg:pt-[150px]">
        <Link href="/careers" className="text-[17px] underline decoration-[#fff3d3]/50 underline-offset-[6px] hover:decoration-[#fff3d3]">All open roles</Link>
        <h1 className="mt-5 max-w-[16ch] text-[clamp(2.75rem,7.6vw,7.25rem)] leading-[0.98]">{role.role}</h1>
        <div className="mt-9 flex flex-wrap items-end justify-between gap-x-12 gap-y-8">
          <dl className="flex flex-wrap gap-x-12 gap-y-4">
            {facts.map(({ label, value }) => <div key={label}><dt className="text-[15px] text-[#fff3d3]/80">{label}</dt><dd className="text-lg font-semibold">{value.replace(/(\w)-(\w)/g, "$1\u2011$2")}</dd></div>)}
          </dl>
          <a href="#apply" id="apply-top" className="inline-flex min-h-14 items-center rounded-full bg-[#fff3d3] px-8 text-lg font-semibold text-[#741a14] outline-none transition-colors hover:bg-white focus-visible:ring-4 focus-visible:ring-white">Apply for this role</a>
        </div>
      </header>
      <article className="px-5 pb-6 sm:px-10 lg:px-[5vw]">
        <div className="[&>section:first-child]:border-t-0">
          <Part title="The role">{role.description.split(/\n{2,}/).map((p, i) => <p key={i} className={i ? "mt-5 text-lg leading-relaxed" : "text-[clamp(1.2rem,1.65vw,1.55rem)] leading-[1.5]"}>{p}</p>)}</Part>
          {role.responsibilities?.length ? <Part title="What you will do"><Points items={role.responsibilities} /></Part> : null}
          {role.requirements?.length ? <Part title="What we are looking for"><Points items={role.requirements} /></Part> : null}
          {role.benefits?.length ? <Part title="What you will get"><Points items={role.benefits} /></Part> : null}
        </div>
      </article>
      <ApplicationForm slug={role.slug} role={role.role} contact={role.applyEmail} questions={role.questions} />
      <ApplyBar role={role.role} />
      <Footer />
    </main>
  );
}
