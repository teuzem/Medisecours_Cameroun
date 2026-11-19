'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { GoogleLogin } from '@react-oauth/google'
import { Loader2 } from 'lucide-react'
import { useToast } from '../ui/Toast'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../hooks/useAuth'
import { apiErrorMessage } from '../../lib/apiError'
import { destinationForUser } from '../../lib/auth-routing'

const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || ''
const GOOGLE_ENABLED = Boolean(GOOGLE_CLIENT_ID)

/** G multicolore officiel (logo Google), dessiné en dur. */
function GoogleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.08 7.94-2.91l-3.86-3c-1.08.72-2.45 1.16-4.08 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24Z" />
      <path fill="#FBBC05" d="M5.27 14.29a7.18 7.18 0 0 1 0-4.58v-3.1H1.29a11.99 11.99 0 0 0 0 10.78l3.98-3.1Z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.6l3.98 3.1C6.22 6.86 8.87 4.75 12 4.75Z" />
    </svg>
  )
}

/**
 * Bouton Google du hero — reprend exactement le design du bouton principal
 * (même typographie, même hauteur, même radius). Sans clé côté local, c'est
 * un lien vers /login ; avec la clé (production), GoogleLogin transparent
 * est posé par-dessus pour déclencher le vrai flux OAuth.
 */
export default function GoogleSmartButton({ label }: { label: string }) {
  const { t } = useTranslation()
  const toast = useToast()
  const router = useRouter()
  const { loginWithGoogle } = useAuth()

  const base =
    'inline-flex min-h-12 w-[240px] items-center justify-center gap-2.5 rounded-md border border-[#D2D9E4] bg-white px-5 text-[15px] font-semibold text-[#1A3958] shadow-[0_1px_2px_rgba(16,34,55,0.06)] transition hover:border-[#B9C6D8] hover:bg-[#FBFCFE] focus:outline-none focus:ring-4 focus:ring-[#1A3958]/15 dark:border-white/15 dark:bg-white/[0.06] dark:text-white dark:hover:bg-white/10'

  if (!GOOGLE_ENABLED) {
    return (
      <Link href="/login" className={base} aria-label={t('visitor.landing.v3.hero.ctaGoogleAria')}>
        <GoogleMark className="h-5 w-5 shrink-0" />
        <span className="truncate">{label}</span>
      </Link>
    )
  }

  const handleGoogle = async (credentialResponse: { credential?: string }) => {
    if (!credentialResponse.credential) {
      toast.error(t('visitor.login.googleNoToken'))
      return
    }
    try {
      const result = await loginWithGoogle(credentialResponse.credential)
      if (result?.status === 'mfa') {
        router.push('/login')
        return
      }
      toast.success(t('visitor.login.googleSuccess'))
      router.push(destinationForUser(result?.user ?? {}))
    } catch (error: any) {
      const status = error?.response?.status
      const message = apiErrorMessage(error, t('visitor.login.googleFailed'))
      if (status === 403 || status === 429) {
        toast.error(message || t('visitor.login.googleDenied'))
      } else {
        toast.error(message)
      }
    }
  }

  return (
    <div className={`${base} relative cursor-pointer select-none overflow-hidden`}>
      <GoogleMark className="h-5 w-5 shrink-0" />
      <span className="truncate">{label}</span>
      {/* GoogleLogin transparent, posé par-dessus pour garder le design voulu */}
      <div
        className="absolute inset-0 overflow-hidden opacity-0 [&>div]:!h-full [&>div]:!w-full [&_iframe]:!h-full [&_iframe]:!w-full"
        aria-hidden="true"
      >
        <GoogleLogin
          onSuccess={handleGoogle}
          onError={() => toast.error(t('visitor.login.googleFailed'))}
          text="signin_with"
          shape="rectangular"
          width={240}
        />
      </div>
      <Loader2 className="hidden h-4 w-4 animate-spin" aria-hidden="true" />
    </div>
  )
}
