import type { Metadata } from "next";

import "@fontsource-variable/manrope/index.css";
import "./globals.css";

import { site } from "@/config/site";

export const metadata: Metadata = {
  title: { default: `República ${site.name}`, template: `%s · ${site.name}` },
  description: site.description,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className="h-full antialiased">
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
