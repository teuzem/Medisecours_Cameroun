<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\Admin;
use App\Entity\EtablissementManager;
use App\Entity\Medecin;
use App\Entity\Patient;
use App\Entity\PersonnelSante;
use App\Entity\User;

/**
 * Sérialise un utilisateur en tableau JSON pour les réponses d'authentification.
 *
 * Centralise la logique de sérialisation pour éviter la duplication dans
 * JWTController, GoogleAuthController, SecurityController et AdminMedecinController.
 *
 * ⚠️  Ne jamais exposer : password, emailVerificationToken, passwordResetToken.
 */
final class UserSerializer
{
    /**
     * Retourne le tableau de données utilisateur exposé dans les réponses JWT.
     *
     * @return array<string, mixed>
     */
    public function serialize(User $user): array
    {
        $data = [
            'id'            => (string) $user->getId(),
            'email'         => $user->getEmail(),
            'nom'           => $user->getNom(),
            'prenom'        => $user->getPrenom(),
            'telephone'     => $user->getTelephone(),
            'dateNaissance' => $user->getDateNaissance()?->format('Y-m-d'),
            'sexe'          => $user->getSexe(),
            'quartier'      => $user->getQuartier(),
            'photoProfil'   => $user->getPhotoProfil(),
            'roles'         => $user->getRoles(),
            'emailVerified' => $user->isEmailVerified(),
            'actif'         => $user->isActif(),
            'banni'         => $user->isBanni(),
            'estEnLigne'    => $user->isEstEnLigne(),
            'dernierePresence' => $user->getDernierePresence()?->format('c'),
            'authProvider'  => $user->getGoogleId() !== null ? 'google' : 'local',
            'type'          => $user instanceof EtablissementManager
                ? 'etablissement'
                : ($user instanceof Medecin ? 'medecin' : ($user instanceof Admin ? 'admin' : ($user instanceof PersonnelSante ? 'personnel' : 'patient'))),
        ];

        if ($user instanceof PersonnelSante) {
            $data['typePersonnel']   = $user->getTypePersonnel();
            $data['fonction']        = $user->getFonction();
            $data['numeroOrdre']     = $user->getNumeroOrdre();
            $data['statutValidation'] = $user->getStatutValidation();
            $data['estValide']       = $user->estValide();
            $data['etablissement']   = $user->getEtablissement() ? [
                'id'   => $user->getEtablissement()->getId(),
                'nom'  => $user->getEtablissement()->getNom(),
                'type' => $user->getEtablissement()->getType(),
                'ville' => $user->getEtablissement()->getVille(),
            ] : null;
        }

        if ($user instanceof Patient) {
            $data['groupeSanguin']   = $user->getGroupeSanguin();
            $data['allergies']       = $user->getAllergies();
            $data['contactsUrgence'] = $user->getContactsUrgence();
            $data['grossesseDeclaree']    = $user->getGrossesseDeclaree();
            $data['grossesseDeclareeDdr'] = $user->getGrossesseDeclareeDdr()?->format('Y-m-d');
        }

        if ($user instanceof Medecin) {
            $data['specialite']              = $user->getSpecialite();
            $data['specialites']             = $user->getSpecialites();
            $data['numeroOrdre']             = $user->getNumeroOrdre();
            $data['estValide']               = $user->isEstValide();
            $data['etablissementActif']      = $user->getEtablissementActif() ? [
                'id' => $user->getEtablissementActif()->getId(),
                'nom' => $user->getEtablissementActif()->getNom(),
                'ville' => $user->getEtablissementActif()->getVille(),
            ] : null;
            $data['disponibilites']          = $user->getDisponibilites();
            $data['disponibilitesTexte']     = $user->getDisponibilitesTexte();
            $data['disponibilitesLabel']     = $user->getDisponibilitesLabel();
            $data['isDisponibleMaintenant']  = $user->isDisponibleMaintenant();
        }

        if ($user instanceof EtablissementManager) {
            $data['etablissementNom'] = $user->getEtablissementNom();
            $data['fonction']         = $user->getFonction();
        }

        return $data;
    }
}
