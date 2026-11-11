import Image from 'next/image'
import Link from 'next/link'
import { ArrowLeft, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

export type DirectoryHeroStat = { icon: LucideIcon; value: ReactNode; label: string }

type DirectoryHeroProps = {
  image: string
  credit: string
  title: string
  subtitle: string
  stats: DirectoryHeroStat[]
  back?: { href: string; label: string }
  children?: ReactNode
}

export default function DirectoryHero({ image, credit, title, subtitle, stats, back, children }: DirectoryHeroProps) {
  return (
    <section className="relative isolate overflow-hidden bg-[#0F2C52] text-white">
      <Image src={image} alt="" fill priority sizes="100vw" className="-z-20 object-cover object-[70%_center]" />
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(15,44,82,0.78)_0%,rgba(15,44,82,0.92)_55%,#0F2C52_100%)] lg:bg-[linear-gradient(90deg,#0F2C52_0%,rgba(15,44,82,0.95)_36%,rgba(15,44,82,0.66)_68%,rgba(15,44,82,0.4)_100%)]"
      />

      <div className="px-5 pb-10 pt-7 sm:px-8 sm:pb-14 sm:pt-9 lg:px-12 lg:pb-16 lg:pt-11">
        {back ? (
          <Link
            href={back.href}
            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/20 px-3.5 text-[13px] font-semibold text-white/80 transition hover:border-white/40 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {back.label}
          </Link>
        ) : null}

        <h1 className="mt-9 max-w-[19ch] font-display text-[2.3rem] font-semibold leading-[1.04] tracking-[-0.035em] text-white sm:mt-12 sm:text-[3.2rem] lg:text-[3.9rem]">
          {title}
        </h1>
        <p className="mt-5 max-w-[58ch] text-[15px] leading-7 text-white/75 sm:text-base sm:leading-8">{subtitle}</p>

        {children ? <div className="mt-8 max-w-3xl">{children}</div> : null}

        <dl className="mt-10 grid max-w-3xl grid-cols-3 border-t border-white/15 pt-6">
          {stats.map((stat) => (
            <div key={stat.label} className="min-w-0 border-l border-white/15 px-3 first:border-l-0 first:pl-0 sm:px-6">
              <dt className="flex items-center gap-1.5 text-[11px] font-medium text-white/60 sm:text-[12px]">
                <stat.icon className="h-3.5 w-3.5 shrink-0 text-[#6EE7B7]" aria-hidden="true" />
                <span className="truncate">{stat.label}</span>
              </dt>
              <dd className="mt-2 font-display text-[1.7rem] font-semibold leading-none tabular-nums text-white sm:text-[2.3rem]">
                {stat.value}
              </dd>
            </div>
          ))}
        </dl>

        <p className="mt-8 text-[11px] text-white/45">{credit}</p>
      </div>
    </section>
  )
}
