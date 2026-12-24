import type { Metadata, Viewport } from "next";
import "@fontsource-variable/public-sans";
import "@fontsource-variable/source-serif-4";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "CommerceGuard", template: "%s | CommerceGuard" },
  description: "Check recalls, returns, retailer policies and import duty before you buy, list or ship.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#0b1526" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
