/**
 * Clés SWR centralisées - MediSecours.
 *
 * Pourquoi : SWR déduplique et mutualise le cache PAR CLÉ exacte.
 * Si une page fetch '/api/consultations' et une autre '/api/consultations?itemsPerPage=30',
 * ce sont DEUX entrées de cache distinctes → 2 requêtes réseau.
 *
 * En centralisant les clés, toutes les pages qui consomment la même ressource
 * partagent le même cache, et les mutations (globalMutate) invalident partout.
 */

/** Clé pour la collection de consultations (filtrée par CurrentUserExtension back). */
export const CONVERSATIONS_KEY = '/api/conversations'

export const CONSULTATIONS_KEY = '/api/consultations'

/** Clé "optimisée" pour le compteur du sidebar (1 seul item, ne charge que totalItems). */
export const CONSULTATIONS_PENDING_KEY = '/api/consultations?itemsPerPage=1&statut=OUVERTE'

/** Clé pour la liste des patients (filtrée par CurrentUserExtension). */
export const PATIENTS_KEY = '/api/patients'

/** Clé pour la liste des prescriptions (filtrée par CurrentUserExtension). */
export const PRESCRIPTIONS_KEY = '/api/prescriptions'

/** Clé pour la liste publique des médecins. */
export const MEDECINS_KEY = '/api/medecins-publics'

/** Clé du compteur de messages non lus (endpoint dédié, léger). */
export const UNREAD_MESSAGES_KEY = '/api/messages/unread-count'

/** Liste persistée des notifications de l'utilisateur connecté. */
export const NOTIFICATIONS_KEY = '/api/notifications?itemsPerPage=100&order[createdAt]=desc'

/** Compteur léger des notifications persistées non lues. */
export const UNREAD_NOTIFICATIONS_KEY = '/api/notifications/unread-count'

/** Compteurs unifiés messagerie + notifications, partagés par tous les headers. */
export const MESSAGING_COUNTERS_KEY = '/api/messaging/counters'

/** Dashboard agrégé du médecin connecté. */
export const DASHBOARD_KEY = '/api/me/dashboard'

/** Préférences de personnalisation de l'utilisateur connecté (médecin ou patient). */
export const ME_PREFERENCES_KEY = '/api/me/preferences'

/** Fiches établissements (recherche patient, filtres type/région/ville). */
export const ETABLISSEMENTS_KEY = '/api/centre_de_santes'

/** Établissements favoris de l'utilisateur connecté (ids). */
export const FAVORIS_KEY = '/api/carte/saved'

/** Avis d'établissement publiés par l'utilisateur connecté. */
export const AVIS_ETABLISSEMENTS_KEY = '/api/avis_etablissements'

/** Statistiques agrégées des consultations du patient connecté. */
export const PATIENT_CONSULTATIONS_STATS_KEY = '/api/patient/consultations/stats'

/** Dashboard patient enrichi (séries, répartitions, prescriptions). */
export const PATIENT_DASHBOARD_KEY = '/api/patient/dashboard'

/** Signature numérique de l'utilisateur connecté (médecin ou dirigeant). */
export const ME_SIGNATURE_KEY = '/api/me/signature'

/** Suivi maternité du patient connecté (grossesses, ANC, postnatal). */
export const PATIENT_MATERNITE_KEY = '/api/patient/maternite'

/** Carnet de vaccination EPI des enfants du patient connecté. */
export const PATIENT_VACCINATIONS_KEY = '/api/patient/vaccinations'

/** Rappels santé à venir (CPN, DPA, CPON, vaccinations). */
export const PATIENT_RAPPELS_KEY = '/api/patient/rappels'

/** Fiche abonnement au flux iCalendar (jeton + liens). */
export const AGENDA_TOKEN_KEY = '/api/agenda/token'

/** Clé publique VAPID pour les abonnements push. */
export const PUSH_VAPID_KEY = '/api/push/vapid-key'

/** File de vaccination EPI du service personnel (tableau de bord). */
export const PERSONNEL_VACCINATIONS_TABLEAU_KEY = '/api/personnel/vaccinations/tableau'

/** File de vaccination EPI : doses prévues et en retard. */
export const PERSONNEL_VACCINATIONS_PLANNING_KEY = '/api/personnel/vaccinations/planning'

/** Sceaux officiels (logo + cachet + dirigeant) des documents administratifs. */
export const DOCUMENT_SEAUX_KEY = '/api/documents/seaux'

/** Profil du personnel connecté (types, statut de validation, établissement). */
export const PERSONNEL_MOI_KEY = '/api/personnel/moi'

/** Construit la clé SWR conditionnelle : retourne null si l'utilisateur n'est pas prêt. */
export function keyed<T>(key: T, condition: unknown): T | null {
  return condition ? key : null
}
