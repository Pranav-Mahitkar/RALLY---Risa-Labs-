import type { Metadata, Viewport } from "next";
import "@fontsource-variable/bricolage-grotesque/standard.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "RALLY — CampusFest Growth Command Center", template: "%s · RALLY" },
  description: "Turn attention into attendance. The growth command center for CampusFest.",
  icons: { icon: "/icon.svg" },
};
export const viewport: Viewport = { themeColor: "#efeee8" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body>{children}</body>
    </html>
  );
}
