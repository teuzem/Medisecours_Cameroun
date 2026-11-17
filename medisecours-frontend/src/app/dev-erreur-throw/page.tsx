import { connection } from 'next/server'

// Route d'inspection provisoire : déclenche la frontière d'erreur pour
// vérifier le bouton de log technique. Supprimée juste après vérification.
export default async function Page() {
  await connection()
  throw new Error('Erreur d’inspection volontaire : vérification de la frontière d’erreur MediSecours.')
}
