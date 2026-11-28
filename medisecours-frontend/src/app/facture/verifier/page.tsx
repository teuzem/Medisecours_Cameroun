'use client'

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import { BadgeCheck, Loader2, ShieldAlert } from 'lucide-react'

type Invoice = {
  numero: string
  date: string
  montant: number
  devise: string
  statut: string
  reference: string
  etablissement?: string
  patient?: string
  valide: boolean
}

function VerifyInvoice() {
  const { t } = useTranslation()
  const params = useSearchParams()
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading')
  const [invoice, setInvoice] = useState<Invoice | null>(null)

  useEffect(() => {
    const numero = params.get('numero')
    const token = params.get('token')
    if (!numero || !token) { setState('error'); return }
    let cancelled = false
    fetch(`/api/factures/verifier?numero=${encodeURIComponent(numero)}&token=${encodeURIComponent(token)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error('invalid')
        return response.json() as Promise<Invoice>
      })
      .then((data) => {
        if (!cancelled) { setInvoice(data); setState(data.valide ? 'ok' : 'error') }
      })
      .catch(() => { if (!cancelled) setState('error') })
    return () => { cancelled = true }
  }, [params])

  const money = (value: number) => new Intl.NumberFormat('fr-CM').format(value) + ' FCFA'

  return (
    <main className="mx-auto max-w-xl px-4 py-16">
      <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-lg dark:border-white/10 dark:bg-slate-900">
        {state === 'loading' && <Loader2 className="mx-auto h-10 w-10 animate-spin text-emerald-600" />}
        {state === 'ok' && invoice && (
          <>
            <BadgeCheck className="mx-auto h-14 w-14 text-emerald-600" />
            <h1 className="mt-4 text-2xl font-bold text-slate-900 dark:text-white">{t('teleconsultation.invoice.valid')}</h1>
            <dl className="mt-6 space-y-2 text-left text-sm">
              <div className="flex justify-between gap-4 border-b border-slate-100 py-2 dark:border-white/10"><dt className="text-slate-500">{t('teleconsultation.invoice.number')}</dt><dd className="font-semibold">{invoice.numero}</dd></div>
              <div className="flex justify-between gap-4 border-b border-slate-100 py-2 dark:border-white/10"><dt className="text-slate-500">{t('teleconsultation.invoice.date')}</dt><dd className="font-semibold">{new Date(invoice.date).toLocaleDateString('fr-CM')}</dd></div>
              <div className="flex justify-between gap-4 border-b border-slate-100 py-2 dark:border-white/10"><dt className="text-slate-500">{t('teleconsultation.invoice.amount')}</dt><dd className="font-semibold">{money(invoice.montant)}</dd></div>
              {invoice.etablissement && <div className="flex justify-between gap-4 border-b border-slate-100 py-2 dark:border-white/10"><dt className="text-slate-500">{t('teleconsultation.invoice.facility')}</dt><dd className="font-semibold">{invoice.etablissement}</dd></div>}
              {invoice.patient && <div className="flex justify-between gap-4 border-b border-slate-100 py-2 dark:border-white/10"><dt className="text-slate-500">{t('teleconsultation.invoice.patient')}</dt><dd className="font-semibold">{invoice.patient}</dd></div>}
            </dl>
          </>
        )}
        {state === 'error' && (
          <>
            <ShieldAlert className="mx-auto h-14 w-14 text-rose-600" />
            <h1 className="mt-4 text-2xl font-bold text-slate-900 dark:text-white">{t('teleconsultation.invoice.invalid')}</h1>
          </>
        )}
      </div>
    </main>
  )
}

export default function VerifyInvoicePage() {
  return <Suspense fallback={<div className="p-10 text-center">…</div>}><VerifyInvoice /></Suspense>
}
