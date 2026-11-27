# Nettoyage des établissements de démonstration

Script : `tools/cleanup_demo_centres.php`

```bash
cd medisecours-backend

# 1. Simulation : liste ce qui serait supprimé, sans rien changer
php tools/cleanup_demo_centres.php

# 2. Sauvegarde recommandée
pg_dump -Fc -f backup-avant-nettoyage.dump <nom_de_la_base>

# 3. Suppression effective (transactionnelle)
php tools/cleanup_demo_centres.php --apply
```

## Éléments conservés automatiquement

- Établissements du carrousel d'accueil : équipe `DIRECTEUR` active.
- Établissements référencés par : comptes utilisateurs, SOS, consultations,
  dossiers médicaux, hospitalisations, affiliations, équipes, avis,
  suggestions, favoris, tarifs et policies d'appel.
- Établissements supplémentaires via `KEEP_CENTRE_IDS=12,45,90` si besoin.

Les relations en `ON DELETE CASCADE` ou `SET NULL` sont gérées par la base.
Le centre « Mère et Enfants Rosaire » et les centres de test sont conservés.

## Résultat du nettoyage effectué

- 244 établissements avant nettoyage.
- 25 conservés.
- 219 établissements de démonstration supprimés.
- Carrousel d'accueil inchangé : 23 partenaires.
- Carte publique : 25 établissements, recherche « Rosaire » fonctionnelle.
