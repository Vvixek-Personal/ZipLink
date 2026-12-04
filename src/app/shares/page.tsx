import type { Metadata } from "next";
import ClientApp from "@/components/ziplink/ClientApp";

export const metadata: Metadata = {
  title: "Active shares — ZipLink",
  robots: { index: false },
};

export default function SharesPage() {
  return <ClientApp />;
}
