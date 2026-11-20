<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\User;

/**
 * URLs des espaces Sécurité : il n'existe pas de route /securite globale,
 * chaque rôle a la sienne. Centralisé pour les emails, notifications in-app
 * et push afin qu'un lien ne mène jamais à une page 404.
 */
final class SecurityUrl
{
    public static function for(User $user): string
    {
        $roles = $user->getRoles();

        return match (true) {
            in_array('ROLE_ADMIN', $roles, true) => '/admin/securite',
            in_array('ROLE_ETABLISSEMENT', $roles, true) => '/espace-etablissement/securite',
            in_array('ROLE_MEDECIN', $roles, true) => '/medecin/securite',
            in_array('ROLE_PERSONNEL', $roles, true) => '/personnel/securite',
            default => '/patient/securite',
        };
    }
}
