import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import "@fontsource-variable/public-sans";
import "@fontsource-variable/source-serif-4";
import "./globals.css";
import { Toaster } from "@/components/toast";
import { themeScript } from "@/lib/theme";

export const metadata: Metadata = {
  title: { default: "CommerceGuard", template: "%s | CommerceGuard" },
  description: "Check recalls, returns, retailer policies and import duty before you buy, list or ship.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The script below sets data-theme before React starts, so the attributes differ by design.
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>
        {children}
        <Toaster />
        {/* Anonymous visit counts, without cookies. The user guide says so. */}
        {process.env.NODE_ENV === "production" && <Analytics />}
      </body>
    </html>
  );
}
