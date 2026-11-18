import { redirect } from 'next/navigation'

/**
 * L'espace d'authentification du personnel repose sur deux pages dédiées :
 * /personnel/connexion (connexion du personnel) et /personnel/inscription
 * (rejoindre un établissement). Cette racine redirige vers la connexion.
 */
export default function PersonnelPage() {
  redirect('/personnel/connexion')
}
