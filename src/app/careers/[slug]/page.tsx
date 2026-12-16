import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import Footer from "@/components/common/Footer";
import Navbar from "@/components/common/Navbar";
import SeoJsonLd from "@/components/common/SeoJsonLd";
import ApplicationForm from "@/components/pages/careers/ApplicationForm";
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

function Points({ title, items }: { title: string; items?: string[] }) {
  if (!items?.length) return null;
  return (
    <div className="mt-12">
      <h2 className="font-serif-luxury text-[max(26px,2.1vw)] leading-tight text-[#741a14]">{title}</h2>
      <ul className="mt-5 space-y-3">
        {items.map((item) => (
          <li key={item} className="flex gap-4 font-sans-luxury text-[17px] leading-relaxed text-black/85">
            <span aria-hidden="true" className="mt-[0.65em] size-[6px] shrink-0 rounded-full bg-[#741a14]" />
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default async function RolePage({ params }: Props) {
  const { slug } = await params;
  const role = await getOpenRole(slug);
  if (!role) notFound();
  const facts = [["Team", role.department], ["Type", role.type], ["Location", role.location]].filter(([, value]) => value);

  return (
    <main className="min-h-screen bg-[#fff3d3] text-black selection:bg-[#761c17] selection:text-white">
      <Navbar />
      <SeoJsonLd path={`/careers/${slug}`} />
      <header className="px-[18px] pb-[max(40px,4vw)] pt-[max(130px,11vw)] lg:px-[8%]">
        <Link href="/careers" className="font-sans-luxury text-[15px] font-bold text-[#741a14] underline underline-offset-4">All open roles</Link>
        <h1 className="mt-6 font-serif-luxury text-[max(42px,5.29vw)] font-normal leading-[1.08] text-[#741a14]">{role.role}</h1>
      </header>
      <div className="grid gap-12 px-[18px] pb-[max(72px,8vw)] lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-[8%] lg:px-[8%]">
        <article className="max-w-[72ch] lg:row-start-1">
          <p className="whitespace-pre-line font-sans-luxury text-[18px] leading-relaxed text-black/85">{role.description}</p>
          <Points title="What you will do" items={role.responsibilities} />
          <Points title="What we are looking for" items={role.requirements} />
        </article>
        <aside className="order-first self-start border-t border-[#741a14]/40 pt-6 lg:order-none lg:sticky lg:top-28">
          <dl className="space-y-5 font-sans-luxury">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt className="text-[14px] text-black/65">{label}</dt>
                <dd className="mt-1 text-[17px] font-bold">{value}</dd>
              </div>
            ))}
          </dl>
          <a href="#apply" className="mt-8 inline-flex h-[52px] items-center rounded-[8px] bg-[#741a14] px-7 font-sans-luxury text-[16px] font-bold text-[#fff3d3] transition-colors hover:bg-[#520f0a]">Apply for this role</a>
        </aside>
      </div>
      <ApplicationForm slug={role.slug} role={role.role} contact={role.applyEmail} />
      <Footer />
    </main>
  );
}
