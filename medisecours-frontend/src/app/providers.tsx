'use client'

import { memo, useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { GoogleOAuthProvider } from '@react-oauth/google'
import { SWRConfig } from 'swr'
import { swrConfig } from '../lib/fetcher'
import { AuthProvider } from '../contexts/AuthContext'
import { NotificationProvider } from '../contexts/NotificationContext'
import { ToastProvider } from '../components/ui/Toast'
import InstallBanner from '../components/pwa/InstallBanner'
import ServiceWorkerRegistrar from '../components/pwa/ServiceWorkerRegistrar'
import CallProvider from '../components/messages/CallProvider'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import i18n, { getStoredLocale, changeLanguage } from '../i18n'
import { useLocale } from '../hooks/useLocale'

const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || ''
const GOOGLE_ENABLED = Boolean(GOOGLE_CLIENT_ID)

// Sans client ID (poste local), on ne charge pas le script GSI : les boutons
// « Se connecter avec Google » ne sont pas rendus non plus.
const StableGoogleProvider = memo(function StableGoogleProvider({ children }: { children: React.ReactNode }) {
  if (!GOOGLE_ENABLED) {
    return <>{children}</>
  }
  return <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>{children}</GoogleOAuthProvider>
})

export default function Providers({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const { locale: currentLang } = useLocale()
  
  const isAdminRoute = pathname?.startsWith('/admin')
  const isMedecinRoute = pathname === '/medecin' || pathname?.startsWith('/medecin/')
  const isPersonnelRoute = pathname === '/personnel' || pathname?.startsWith('/personnel/')
  // L'espace patient conserve le header global (au dessus) : on retire seulement
  // le footer public et la barre mobile globale (l'espace a sa propre barre).
  const isPatientRoute = pathname === '/patient' || pathname?.startsWith('/patient/')
  const isEtablissementProfileRoute = pathname?.startsWith('/etablissements/')
  // Les pages d'authentification plein écran (connexion, inscription, récupération
  // de compte, portail d'administration) ne portent pas la coque publique : elles
  // partagent AuthLayout, sans header ni footer.
  const isFocusedAuthRoute =
    pathname === '/login' ||
    pathname === '/register' ||
    pathname === '/forgot-password' ||
    pathname === '/reset-password' ||
    pathname === '/verify-email' ||
    pathname === '/brenyayel-admin'
  const isMapRoute = pathname === '/carte'
  // La messagerie occupe tout le viewport : ni header public, ni footer,
  // ni barre mobile. Le rail d'icônes est interne au composant de chat.
  const isMessagingRoute = /\/messages(?:\/|$)|\/chat(?:\/|$)/.test(pathname ?? '')
  // L'espace personnel possède sa propre coque : portail d'authentification,
  // profil public et tableau de bord plein écran. Le header et le footer du
  // site public ne doivent jamais s'y superposer.
  const hideShell = isAdminRoute || isMedecinRoute || isPersonnelRoute || isEtablissementProfileRoute || isFocusedAuthRoute || isMapRoute || isMessagingRoute
  const isCentresRoute = pathname === '/centres'

  useEffect(() => {
    const stored = getStoredLocale()
    if (stored !== i18n.language) {
      changeLanguage(stored)
    }
    document.documentElement.lang = stored
  }, [])

  const content = hideShell ? (
    children
  ) : (
    <>
      <Navbar showMobileBar={!isPatientRoute} />
      <main className="flex-1 flex flex-col min-h-0">{children}</main>
      {!isMessagingRoute && !isCentresRoute && !isPatientRoute && <Footer compact={pathname.startsWith('/medecins/')} />}
    </>
  )

  return (
    <>
      <ServiceWorkerRegistrar />
      <InstallBanner />
      {/* SWRConfig global : sans fetcher, `useSWR(clé)` ne déclenche AUCUNE
          requête dans SWR 2. Les composants hors layout (ex. /carte) ne
          passent pas de fetcher explicite, donc aucune donnée n'était chargée. */}
      <SWRConfig value={swrConfig}>
      <StableGoogleProvider>
        <AuthProvider key={currentLang}>
          <ToastProvider>
            {/* The medecin layout mounts its own provider; nesting would open a second socket. */}
            {isMedecinRoute ? content : <NotificationProvider><CallProvider>{content}</CallProvider></NotificationProvider>}
          </ToastProvider>
        </AuthProvider>
      </StableGoogleProvider>
    </SWRConfig>
    </>
  )
}
