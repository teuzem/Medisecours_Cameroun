import ErrorShell from '../components/ui/ErrorShell'

/**
 * Page 401 : affichée quand un composant serveur appelle unauthorized().
 * Les espaces protégés côté client redirigent déjà vers /login ; cette page
 * couvre les cas serveur.
 */
export default function Unauthorized() {
  return <ErrorShell kind="unauthorized" />
}
