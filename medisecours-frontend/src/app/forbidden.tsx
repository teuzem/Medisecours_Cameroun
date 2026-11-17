import ErrorShell from '../components/ui/ErrorShell'

/**
 * Page 403 : affichée quand un composant serveur appelle forbidden().
 * Les espaces protégés côté client redirigent déjà vers la bonne destination
 * selon le rôle ; cette page couvre les cas serveur.
 */
export default function Forbidden() {
  return <ErrorShell kind="forbidden" />
}
