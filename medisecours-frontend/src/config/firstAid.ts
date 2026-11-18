/**
 * Constantes communes aux écrans de premiers secours.
 *
 * Le numéro d’urgence "fictif" a été retiré : toutes les actions d’urgence
 * déclenchent désormais le système SOS réel de la plateforme (/sos).
 */

/** Durée de validité du cache hors-ligne des premiers soins (en ms). */
export const FIRST_AID_OFFLINE_TTL = 1000 * 60 * 60 * 24 // 24 h
