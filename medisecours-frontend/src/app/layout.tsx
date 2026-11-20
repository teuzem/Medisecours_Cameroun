import type { Metadata, Viewport } from "next"
import "./globals.css"
import Providers from "./providers"
import ThemeInit from "../components/ui/ThemeInit"
import InstallBanner from "../components/pwa/InstallBanner"
import ServiceWorkerRegistrar from "../components/pwa/ServiceWorkerRegistrar"

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://medisecours.batirlepays.com"

const title = "MediSecours+ | Les premiers gestes qui sauvent"
const description =
  "Plateforme de santé d'urgence au Cameroun : premiers soins, orientation par symptômes, alerte SOS suivie jusqu'à l'hôpital, carte des centres partenaires et dossier médical signé."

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
        alt: "MediSecours+, les premiers gestes qui sauvent",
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
  themeColor: "#0C1A2C",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="fr"
      className="h-dvh antialiased"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <body className="min-h-dvh flex flex-col">
        <InstallBanner />
        <ServiceWorkerRegistrar />
        <ThemeInit />
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
