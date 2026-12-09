import type { Metadata, Viewport } from "next";
import { Schibsted_Grotesk } from "next/font/google";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

const schibsted = Schibsted_Grotesk({ subsets: ["latin"], variable: "--font-schibsted", display: "swap" });

const description =
  "Desk Remote turns your iPhone or Android phone into a trackpad, keyboard and media remote for your Mac or Windows PC. Free, open source, no account.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Desk Remote: your phone is the trackpad",
  description,
  icons: { icon: "/favicon-32.png", apple: "/apple-touch-icon.png" },
  openGraph: {
    title: "Desk Remote",
    description,
    url: SITE_URL,
    siteName: "Desk Remote",
    images: [{ url: "/og.jpg", width: 1280, height: 640 }],
    type: "website",
  },
  twitter: { card: "summary_large_image", title: "Desk Remote", description, images: ["/og.jpg"] },
};

export const viewport: Viewport = { themeColor: "#e6eaee" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={schibsted.variable}>
      <body>{children}</body>
    </html>
  );
}
