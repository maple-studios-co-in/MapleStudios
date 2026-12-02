import { redirect } from "next/navigation";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const incoming = await searchParams;
  const query = new URLSearchParams({ view: "channels" });
  for (const key of ["connected", "error"]) {
    const value = incoming[key];
    if (typeof value === "string") query.set(key, value);
  }
  redirect(`/admin/content?${query}`);
}
