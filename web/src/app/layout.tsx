import type { Metadata, Viewport } from "next";
import "./globals.css";

const SPLASH: [number, number, number][] = [
  // device width, height (CSS px), pixel ratio — iOS 17+ iPhones
  [440, 956, 3], [402, 874, 3], [430, 932, 3], [393, 852, 3], [428, 926, 3], [390, 844, 3],
  [375, 812, 3], [414, 896, 3], [414, 896, 2], [375, 667, 2],
];

export const metadata: Metadata = {
  title: "Mac Remote",
  description: "Control your Mac from your iPhone",
  manifest: "/manifest.webmanifest",
  applicationName: "Mac Remote",
  appleWebApp: {
    capable: true,
    title: "Remote",
    statusBarStyle: "black-translucent",
    startupImage: SPLASH.flatMap(([w, h, r]) => [
      {
        url: `/splash/splash-${w * r}x${h * r}.png`,
        media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)`,
      },
      {
        url: `/splash/splash-${h * r}x${w * r}.png`,
        media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: landscape)`,
      },
    ]),
  },
  icons: {
    icon: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png?v=2", sizes: "1024x1024" }],
  },
  formatDetection: { telephone: false, email: false, address: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f2f7" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

// Set the theme before first paint so there is no flash.
const themeScript = `(function(){try{var s=JSON.parse(localStorage.getItem("macremote.settings.v1")||"{}");var t=s.theme||"auto";var d=t==="dark"||(t==="auto"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=d?"dark":"light";var a={blue:"#0a84ff",indigo:"#5e5ce6",purple:"#bf5af2",pink:"#ff375f",orange:"#ff9f0a",green:"#30d158",teal:"#40c8e0"}[s.accent||"blue"];if(a)document.documentElement.style.setProperty("--accent",a)}catch(e){}})()`;

// If the app hasn't started within 5 s (stale cache, iOS resume glitch), reload once by itself.
const watchdogScript = `(function(){var k="macremote.boot";setTimeout(function(){if(document.documentElement.dataset.ready)return;try{var n=+(sessionStorage.getItem(k)||0);if(n>=2)return;sessionStorage.setItem(k,String(n+1))}catch(e){}location.reload()},5000)})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: watchdogScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
