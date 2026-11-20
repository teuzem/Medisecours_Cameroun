import type { Metadata, Viewport } from "next"
import "./globals.css"
import Providers from "./providers"
import ThemeInit from "../components/ui/ThemeInit"
import InstallBanner from "../components/pwa/InstallBanner"
import ServiceWorkerRegistrar from "../components/pwa/ServiceWorkerRegistrar"

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://medisecours.batirlepays.com"

const title = "MediSecours+ | SOS, premiers soins et centres de santé au Cameroun"
const description =
  "Une urgence ne prévient pas. Envoyez un SOS suivi jusqu'à l'hôpital, trouvez un centre proche et gardez votre dossier médical dans votre poche."

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: title,
    template: "%s | MediSecours+",
  },
  description,
  applicationName: "MediSecours+",
  keywords: [
    "MediSecours",
    "santé Cameroun",
    "urgence SOS",
    "premiers soins",
    "centres de santé Yaoundé",
    "consultation médicale",
    "dossier médical",
    "suivi grossesse",
    "vaccination enfant",
  ],
  authors: [{ name: "MediSecours+" }],
  creator: "MediSecours+",
  publisher: "MediSecours+",
  category: "Health",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "fr_CM",
    alternateLocale: "en_US",
    siteName: "MediSecours+",
    url: SITE_URL,
    title,
    description,
    images: [
      {
        url: "/opengraph-image.png",
        width: 1200,
        height: 630,
        alt: "MediSecours+, une alerte SOS suivie jusqu'à l'hôpital",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    site: "@Medisecours_cmr",
    creator: "@Medisecours_cmr",
    title,
    description,
    images: ["/twitter-image.png"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large" },
  },
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/favicon-64.png", sizes: "64x64", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon-180.png", sizes: "180x180", type: "image/png" }],
  },
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "MediSecours+",
    statusBarStyle: "black-translucent",
  },
  formatDetection: { telephone: true, date: false, address: false, email: false },
  other: {
    "apple-mobile-web-app-capable": "yes",
    "mobile-web-app-capable": "yes",
    "application-name": "MediSecours+",
  },
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  // Une seule balise : les variantes light/dark multipliaient les `theme-color`
  // et pouvaient empêcher les navigateurs de peindre la barre d'installation.
  themeColor: "#102237",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="fr"
      className="h-dvh antialiased"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <link rel="apple-touch-startup-image" href="/splash/iphone-1170x2532.png" media="(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" />
      <link rel="apple-touch-startup-image" href="/splash/iphone-1179x2556.png" media="(device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" />
      <link rel="apple-touch-startup-image" href="/splash/iphone-1290x2796.png" media="(device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" />
      <link rel="apple-touch-startup-image" href="/splash/iphone-1284x2778.png" media="(device-width: 428px) and (device-height: 926px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" />
      <link rel="apple-touch-startup-image" href="/splash/iphone-1125x2436.png" media="(device-width: 375px) and (device-height: 812px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" />
      <link rel="apple-touch-startup-image" href="/splash/iphone-828x1792.png" media="(device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" />
      <link rel="apple-touch-startup-image" href="/splash/iphone-750x1334.png" media="(device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" />
      <link rel="apple-touch-startup-image" href="/splash/ipad-1536x2048.png" media="(device-width: 768px) and (device-height: 1024px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" />
      <link rel="apple-touch-startup-image" href="/splash/ipad-1668x2388.png" media="(device-width: 834px) and (device-height: 1194px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" />
      <link rel="apple-touch-startup-image" href="/splash/ipad-2048x2732.png" media="(device-width: 1024px) and (device-height: 1366px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" />
      <body className="min-h-dvh flex flex-col">
        <InstallBanner />
        <ServiceWorkerRegistrar />
        <ThemeInit />
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
