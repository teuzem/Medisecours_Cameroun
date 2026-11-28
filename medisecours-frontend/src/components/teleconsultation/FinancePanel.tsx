'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { useTranslation } from 'react-i18next'
import { Banknote, RefreshCw, Wallet } from 'lucide-react'
import { fetcher } from '@/lib/fetcher'
import { useToast } from '@/components/ui/Toast'

type WalletData = { id: number; ownerType: string; solde: number; devise: string; updatedAt?: string }
type LedgerEntry = { id: number; type: string; montant: number; reference: string; libelle: string; createdAt: string }
type Payout = { id: number; montant: number; provider: string; statut: string; reference: string; message?: string; createdAt: string }
type PayoutConfig = { id: number; provider: string; beneficiaire: string; envProfile: string; actif: boolean; configure: boolean }

const PROVIDERS = ['MTN_MOMO', 'ORANGE_MONEY', 'WAVE', 'PAWAPAY', 'FLUTTERWAVE', 'MANUAL']

export default function FinancePanel({ role, centreId }: { role: 'admin' | 'etablissement'; centreId?: number }) {
  const { t } = useTranslation()
  const toast = useToast()
  const suffix = role === 'admin' && centreId ? `?centre=${centreId}` : ''
  const { data: wallet, mutate: reloadWallet } = useSWR<WalletData>(`/api/teleconsultation/wallet${suffix}`, fetcher)
  const { data: ledger, mutate: reloadLedger } = useSWR<{ items: LedgerEntry[] }>(`/api/teleconsultation/wallet/ledger${suffix}`, fetcher)
  const { data: payouts, mutate: reloadPayouts } = useSWR<{ items: Payout[] }>(`/api/teleconsultation/payouts${suffix}`, fetcher)
  const { data: configs, mutate: reloadConfigs } = useSWR<{ items: PayoutConfig[] }>(
    role === 'etablissement' ? '/api/teleconsultation/payout-config' : null,
    fetcher,
  )
  const [montant, setMontant] = useState('')
  const [provider, setProvider] = useState('MTN_MOMO')
  const [beneficiaire, setBeneficiaire] = useState('')
  const [busy, setBusy] = useState(false)
  const [cfgProvider, setCfgProvider] = useState('MTN_MOMO')
  const [cfgBeneficiaire, setCfgBeneficiaire] = useState('')
  const [cfgEnvProfile, setCfgEnvProfile] = useState('DEFAULT')

  const money = (value: number) => new Intl.NumberFormat('fr-CM').format(value) + ' FCFA'
  const refresh = () => {
    void reloadWallet(); void reloadLedger(); void reloadPayouts(); void reloadConfigs()
  }

  const withdraw = async () => {
    setBusy(true)
    try {
      const response = await fetch('/api/teleconsultation/wallet/withdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ montant: Number(montant), provider, beneficiaire }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Erreur')
      toast.success(data.message || t('teleconsultation.wallet.success'))
      setMontant(''); setBeneficiaire('')
      refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erreur')
    } finally {
      setBusy(false)
    }
  }

  const saveConfig = async () => {
    setBusy(true)
    try {
      const response = await fetch('/api/teleconsultation/payout-config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ provider: cfgProvider, beneficiaire: cfgBeneficiaire, envProfile: cfgEnvProfile, actif: true }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Erreur')
      toast.success(t('teleconsultation.wallet.configure'))
      void reloadConfigs()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erreur')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mt-6 grid gap-5 lg:grid-cols-3">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900">
        <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
          <Wallet className="h-5 w-5 text-emerald-600" />
          <h2 className="text-sm font-semibold">{t('teleconsultation.wallet.title')}</h2>
          <button type="button" onClick={refresh} className="ml-auto rounded-full p-1 hover:bg-slate-100 dark:hover:bg-white/10" aria-label="Actualiser">
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-4 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">{money(wallet?.solde ?? 0)}</p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('teleconsultation.wallet.solde')} · {wallet?.devise ?? 'XAF'}</p>

        <div className="mt-6 space-y-3 border-t pt-4 dark:border-white/10">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
            <Banknote className="h-4 w-4" /> {t('teleconsultation.wallet.withdraw')}
          </h3>
          <input value={montant} onChange={(e) => setMontant(e.target.value)} inputMode="numeric" placeholder={t('teleconsultation.wallet.montant')}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-white/15 dark:bg-slate-800" />
          <select value={provider} onChange={(e) => setProvider(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-white/15 dark:bg-slate-800">
            {PROVIDERS.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <input value={beneficiaire} onChange={(e) => setBeneficiaire(e.target.value)} placeholder={t('teleconsultation.wallet.beneficiaire')}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-white/15 dark:bg-slate-800" />
          <button type="button" onClick={() => void withdraw()} disabled={busy || !montant || !beneficiaire}
            className="w-full rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
            {t('teleconsultation.wallet.confirm')}
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900">
        <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{t('teleconsultation.wallet.ledger')}</h2>
        <div className="mt-4 max-h-80 space-y-2 overflow-y-auto">
          {(ledger?.items ?? []).map((entry) => (
            <div key={entry.id} className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 text-xs dark:border-white/10">
              <div className="min-w-0">
                <p className="truncate font-medium text-slate-800 dark:text-slate-100">{entry.libelle}</p>
                <p className="truncate text-slate-400">{entry.reference}</p>
              </div>
              <span className={`ml-2 shrink-0 font-semibold ${entry.type === 'CREDIT' ? 'text-emerald-600' : 'text-rose-600'}`}>
                {entry.type === 'CREDIT' ? '+' : '−'}{money(entry.montant)}
              </span>
            </div>
          ))}
          {(ledger?.items ?? []).length === 0 && <p className="text-sm text-slate-400">—</p>}
        </div>
      </div>

      <div className="space-y-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{t('teleconsultation.wallet.payouts')}</h2>
          <div className="mt-4 max-h-48 space-y-2 overflow-y-auto">
            {(payouts?.items ?? []).map((p) => (
              <div key={p.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-white/5">
                <span className="font-medium text-slate-700 dark:text-slate-200">{p.provider} · {money(p.montant)}</span>
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">{p.statut}</span>
              </div>
            ))}
            {(payouts?.items ?? []).length === 0 && <p className="text-sm text-slate-400">{t('teleconsultation.wallet.noPayouts')}</p>}
          </div>
        </div>

        {role === 'etablissement' && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{t('teleconsultation.wallet.config')}</h2>
            <div className="mt-3 space-y-2">
              <select value={cfgProvider} onChange={(e) => setCfgProvider(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-white/15 dark:bg-slate-800">
                {PROVIDERS.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
              <input value={cfgBeneficiaire} onChange={(e) => setCfgBeneficiaire(e.target.value)} placeholder={t('teleconsultation.wallet.beneficiaire')}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-white/15 dark:bg-slate-800" />
              <input value={cfgEnvProfile} onChange={(e) => setCfgEnvProfile(e.target.value)} placeholder="DEFAULT"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-white/15 dark:bg-slate-800" />
              <button type="button" onClick={() => void saveConfig()} disabled={busy}
                className="w-full rounded-lg border border-emerald-600 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 dark:text-emerald-300 dark:hover:bg-emerald-500/10">
                {t('teleconsultation.wallet.configure')}
              </button>
              {(configs?.items ?? []).map((c) => (
                <p key={c.id} className="text-xs text-slate-500 dark:text-slate-400">
                  {c.provider} · {c.beneficiaire} · {c.configure ? '✓' : '⚠ ' + t('teleconsultation.wallet.pending')}
                </p>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
