import type { Metadata } from "next";
import ComponentDemo from "./component-demo";

export const metadata: Metadata = { title: "Components — Maple Studios" };

export default function Page() {
  return <ComponentDemo />;
}
