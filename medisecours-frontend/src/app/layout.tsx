import type { Metadata } from "next"
import "./globals.css"
import Providers from "./providers"
import ThemeInit from "../components/ui/ThemeInit"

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
    icon: "/icon.svg",
    apple: "/apple-icon.png",
  },
  manifest: "/manifest.webmanifest",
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
        <ThemeInit />
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
