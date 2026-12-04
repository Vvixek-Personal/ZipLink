import type { Metadata } from "next";
import ClientApp from "@/components/ziplink/ClientApp";

export const metadata: Metadata = {
  title: "Shared files — ZipLink",
  robots: { index: false, follow: false },
};

export default function SharePage() {
  return <ClientApp />;
}
