import OfferDetail from "@/components/pages/admin/team/OfferDetail";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OfferDetail key={id} id={id} />;
}
