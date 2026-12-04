"use client";

import dynamic from "next/dynamic";

// The app reads the URL, localStorage and browser crypto APIs, so it renders on the client only.
const ZipLinkApp = dynamic(() => import("./ZipLinkApp"), { ssr: false });

export default function ClientApp() {
  return <ZipLinkApp />;
}
