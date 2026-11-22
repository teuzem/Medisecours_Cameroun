'use client'

import MyStories from '../../../components/stories/MyStories'

/** Espace personnel de gestion des témoignages, accessible à tous les rôles
 *  sauf administrateurs (le composant applique lui-même ce contrôle). */
export default function MyStoriesPage() {
  return <MyStories />
}
