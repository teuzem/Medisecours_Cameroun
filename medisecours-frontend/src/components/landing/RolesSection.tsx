'use client'

import Image from 'next/image'
import Link from 'next/link'
import {
  ArrowRight,
  BedDouble,
  ClipboardList,
  MapPin,
  MessageCircle,
  Siren,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import styles from './RolesSection.module.css'

type RoleKey = 'patient' | 'medecin' | 'personnel' | 'etablissement'

type RoleCard = {
  key: RoleKey
  href: string
  loginHref: string
  image: string
  alt: string
  color: string
  pointIcons: LucideIcon[]
  widgetIcon: LucideIcon
}

const ROLES: RoleCard[] = [
  {
    key: 'patient',
    href: '/register',
    loginHref: '/login',
    image: '/images/landing/hero-urgences.jpg',
    alt: 'Service des urgences de l’Hôpital Laquintinie de Douala',
    color: '#E33745',
    pointIcons: [Siren, MapPin, ClipboardList],
    widgetIcon: Siren,
  },
  {
    key: 'medecin',
    href: '/register',
    loginHref: '/login',
    image: '/images/landing/hero-consultation.jpg',
    alt: 'Médecin et infirmière en consultation dans un hôpital camerounais',
    color: '#3085A2',
    pointIcons: [Siren, ClipboardList, MessageCircle],
    widgetIcon: Siren,
  },
  {
    key: 'personnel',
    href: '/personnel/inscription',
    loginHref: '/personnel/connexion',
    image: '/images/landing/hero-equipes.jpg',
    alt: 'Équipe soignante en service à l’Hôpital Laquintinie de Douala',
    color: '#2F8663',
    pointIcons: [ClipboardList, Siren, Users],
    widgetIcon: ClipboardList,
  },
  {
    key: 'etablissement',
    href: '/register',
    loginHref: '/login',
    image: '/images/landing/terrain-centre.jpg',
    alt: 'Centre de santé de Baleveng au Cameroun',
    color: '#1A3958',
    pointIcons: [BedDouble, Users, Siren],
    widgetIcon: BedDouble,
  },
]

/** Section « rôles » : une porte d'entrée par profil, avec une photo réelle
 *  du terrain, trois gestes concrets et un accès direct au bon espace. */
export default function RolesSection() {
  const { t } = useTranslation()
  const base = 'roles'

  return (
    <section className={styles.section} aria-label={t(`${base}.ariaLabel`)}>
      <div className={styles.inner}>
        <div className={styles.head}>
          <div>
            <h2 className="text-center font-display text-[clamp(17px,5vw,24px)] font-extrabold leading-[1.16] tracking-[-0.03em] text-[#102237] dark:text-white sm:text-[2rem] xl:text-[2.5rem]">
              <span className="block md:inline">{t(`${base}.titleLine1`)}</span>{' '}
              <span className="block md:inline">
                <span className="text-[#E33745] dark:text-rose-300">{t(`${base}.titleLine2a`)}</span>{' '}
                <span className="text-[#3085A2] dark:text-mint-300">{t(`${base}.titleLine2b`)}</span>
              </span>
            </h2>
            <p className="mx-auto mt-3 max-w-[780px] hyphens-auto text-justify text-[13px] leading-6 text-[#35506B] dark:text-white/70 sm:text-[15px] xl:max-w-none xl:text-center">
              {t(`${base}.intro`)}
            </p>
          </div>
        </div>

        <div className={styles.rail}>
          {ROLES.map((role) => {
            const WidgetIcon = role.widgetIcon
            return (
              <article key={role.key} className={styles.card} style={{ ['--role-accent' as string]: role.color }}>
                <div className={styles.cover}>
                  <Image src={role.image} alt={role.alt} fill sizes="(min-width: 760px) 50vw, 86vw" className="object-cover" />
                  <span className={styles.coverVeil} aria-hidden="true" />
                  <span className={styles.roleTag}>{t(`${base}.${role.key}.label`)}</span>
                  <span className={styles.widget}>
                    <span className={styles.widgetDot} aria-hidden="true" />
                    <WidgetIcon className="h-3.5 w-3.5" style={{ color: role.color }} aria-hidden="true" />
                    {t(`${base}.${role.key}.widget`)} · {t(`${base}.${role.key}.widgetValue`)}
                  </span>
                </div>

                <div className={styles.body}>
                  <h3 className={styles.cardTitle}>{t(`${base}.${role.key}.title`)}</h3>
                  <p className={styles.cardText}>{t(`${base}.${role.key}.text`)}</p>
                  <ul className={styles.points}>
                    {role.pointIcons.map((Icon, index) => (
                      <li key={index} className={styles.point}>
                        <span className={styles.pointIcon}><Icon className="h-3.5 w-3.5" aria-hidden="true" /></span>
                        <span>{t(`${base}.${role.key}.points.${index}`)}</span>
                      </li>
                    ))}
                  </ul>
                  <Link href={role.href} className={styles.cardCta}>
                    {t(`${base}.${role.key}.cta`)} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <Link href={role.loginHref} className="mt-3 text-[11px] font-semibold text-[#6B8199] hover:text-[#3085A2] hover:underline">
                    {t('roles.signIn')}
                  </Link>
                </div>
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}
