# Jeu de test SOS — Centre de santé Mère et Enfants Rosaire

Tous les comptes utilisent le mot de passe : **`SosTest@2026!`**

## Commandes

```bash
cd medisecours-backend

# Créer / remettre à zéro le jeu de test
php tools/seed_sos_rosaire.php

# Vider uniquement ces profils et leurs alertes (le centre Rosaire est conservé)
php tools/remove_sos_rosaire.php
```

Le seed est idempotent : il peut être relancé sans doublon.

## Identifiants

| Rôle | Email | Mot de passe |
|---|---|---|
| Directrice / manager | `sos.manager@rosaire.cm` | `SosTest@2026!` |
| Administrateur | `sos.admin@medisecours.batirlepays.com` | `SosTest@2026!` |
| Super-administrateur | `sos.superadmin@medisecours.batirlepays.com` | `SosTest@2026!` |
| Patient demandeur | `sos.patient@rosaire.cm` | `SosTest@2026!` |
| Médecin urgentiste | `sos.dr.ngono@rosaire.cm` | `SosTest@2026!` |
| Pédiatre | `sos.dr.fotso@rosaire.cm` | `SosTest@2026!` |
| Gynécologue obstétricien | `sos.dr.essomba@rosaire.cm` | `SosTest@2026!` |
| Cardiologue | `sos.dr.bekolo@rosaire.cm` | `SosTest@2026!` |
| Chirurgien | `sos.dr.tchoumi@rosaire.cm` | `SosTest@2026!` |
| Réanimateur | `sos.dr.mvondo@rosaire.cm` | `SosTest@2026!` |
| Neurologue | `sos.dr.ayissi@rosaire.cm` | `SosTest@2026!` |
| Ambulancier 1 | `sos.ambulancier1@rosaire.cm` | `SosTest@2026!` |
| Ambulancier 2 | `sos.ambulancier2@rosaire.cm` | `SosTest@2026!` |
| Infirmière de triage | `sos.infirmier@rosaire.cm` | `SosTest@2026!` |
| Sage-femme | `sos.sagefemme@rosaire.cm` | `SosTest@2026!` |
| Archiviste | `sos.archiviste@rosaire.cm` | `SosTest@2026!` |

Les comptes admin passent par `/api/auth/admin-login` et le portail admin.
Tous les médecins sont validés, affiliés au centre Rosaire et disponibles pour les SOS.
Les ambulanciers sont en service.

## Scénarios créés

1. Douleur thoracique chez une personne de 72 ans — à vérifier.
2. Paludisme grave chez un enfant de 4 ans — vérifiée, sirène active, vidéo correcte.
3. Entorse légère — vérifiée, photo faible, prête pour l’ambulancier.
4. AVC avec trouble de la parole — en prise en charge, départ déclaré, neurologie.
5. Hémorragie obstétricale avec prééclampsie — équipe spécialisée demandée.
6. Accident de la route avec garrot — détérioration en transport, remise ambulance.
7. Brûlure étendue avec greffe probable — chirurgie demandée.
8. Paludisme grave admis — historique traité.

Chaque alerte porte un préfixe `[TEST-SOS]` dans sa description, ce qui permet au nettoyage de ne supprimer que ces données.

## Vérification rapide

```bash
curl -X POST http://127.0.0.1:8000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"sos.ambulancier1@rosaire.cm","password":"SosTest@2026!"}'
```

Le fil `/api/ambulancier/sos` doit renvoyer une alerte ouverte et une prise en charge.
Le fil `/api/admin/sos/alertes` doit contenir les 8 scénarios.
