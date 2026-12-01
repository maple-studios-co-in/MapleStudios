import ClientDetail from "@/components/pages/admin/business/ClientDetail";
import { notFound } from "next/navigation";
import { onboardingEnabled } from "@/components/pages/admin/business/api";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!onboardingEnabled) notFound();
  const { id } = await params;
  return <ClientDetail id={id} />;
}
