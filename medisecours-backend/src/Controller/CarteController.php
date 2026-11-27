<?php

declare(strict_types=1);

namespace App\Controller;

use App\Enum\EtablissementCatalogue;
use App\Entity\CentreDeSante;
use App\Entity\EtablissementEquipe;
use App\Entity\EtablissementManager;
use App\Entity\EtablissementPreference;
use App\Entity\AvisEtablissement;
use App\Entity\MediaObject;
use App\Entity\Medecin;
use App\Entity\PersonnelSante;
use App\Entity\User;
use App\Repository\AffiliationMedecinRepository;
use App\Repository\AvisEtablissementRepository;
use App\Repository\CentreDeSanteRepository;
use App\Repository\DemandeSosRepository;
use App\Repository\EtablissementEquipeRepository;
use App\Repository\SignatureNumeriqueRepository;
use App\Repository\UserRepository;
use App\Service\ExternalVideoParser;
use App\Service\StructureSyncService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Annotation\Route;

/**
 * API "Carte Santé" - rôle établissement.
 *
 * Gestion par niveau d'accès au sein de la hiérarchie de l'établissement :
 *  - mon-etablissement : établissement rattaché à l'utilisateur connecté,
 *  - equipes           : gestion des membres et de leurs niveaux d'accès
 *    (DIRECTEUR / GESTIONNAIRE / MEDECIN / INFIRMIER / LECTURE),
 *  - dashboard         : indicateurs temps réel (SOS, avis, équipe, médecins).
 *
 * Seuls les managers (DIRECTEUR/GESTIONNAIRE) ou un admin (ROLE_ADMIN)
 * peuvent gérer l'équipe et consulter le tableau de bord.
 */
class CarteController extends AbstractController
{
    public function __construct(
        private EntityManagerInterface $em,
        private CentreDeSanteRepository $centreRepository,
        private UserRepository $userRepository,
        private EtablissementEquipeRepository $equipeRepository,
        private AffiliationMedecinRepository $affiliationRepository,
        private AvisEtablissementRepository $avisRepository,
        private DemandeSosRepository $sosRepository,
        private StructureSyncService $structureSync,
        private SignatureNumeriqueRepository $signatureRepository
    ) {
    }

    /**
     * Accents de personnalisation acceptés (miroir de ACCENTS côté frontend).
     */
    private const PREFERENCE_ACCENTS = ['#1E3A5F', '#059669', '#4f46e5', '#0284c7', '#7c3aed', '#e11d48', '#d97706'];
    private const PREFERENCE_LANGUAGES = ['fr', 'en'];
    private const PREFERENCE_WEEK_STARTS = ['monday', 'sunday'];
    private const PREFERENCE_NOTIFICATION_KEYS = ['sos', 'avis', 'equipe', 'affiliations'];

    private function requireUser(): User
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            throw new AccessDeniedHttpException('Authentification requise.');
        }

        return $user;
    }

    private function isAdmin(User $user): bool
    {
        return in_array('ROLE_ADMIN', $user->getRoles(), true);
    }

    /**
     * Centre visé (via query/body, priorité au centre géré par l'utilisateur).
     * Vérifie les droits managériaux quand l'utilisateur n'est pas admin.
     */
    private function resolveManagedCentre(User $user, Request $request): CentreDeSante
    {
        if ($this->isAdmin($user)) {
            $centreId = $request->query->get('centre') ?? $request->request->get('centre');
            if (!$centreId && str_contains((string) $request->headers->get('Content-Type'), 'application/json')) {
                $centreId = $request->getContent() ? ($request->toArray()['centre'] ?? null) : null;
            }

            if ($centreId) {
                $centre = $this->centreRepository->find((int) $centreId);
                if ($centre) {
                    return $centre;
                }
            }
        }

        $centre = $this->equipeRepository->findManagedCentre($user);
        if (!$centre) {
            throw new AccessDeniedHttpException(
                'Vous devez avoir un rôle managérial (DIRECTEUR / GESTIONNAIRE) sur un établissement.'
            );
        }

        return $centre;
    }

    private function assertCanManage(User $user, CentreDeSante $centre): void
    {
        if ($this->isAdmin($user) || $this->equipeRepository->canManage($user, $centre)) {
            return;
        }

        throw new AccessDeniedHttpException('Accès réservé aux managers de cet établissement.');
    }

    /**
     * Établissement rattaché à l'utilisateur connecté.
     *
     * GET /api/carte/mon-etablissement
     */
    #[Route('/api/carte/mon-etablissement', name: 'api_carte_mon_etablissement', methods: ['GET'])]
    public function monEtablissement(): JsonResponse
    {
        $user = $this->requireUser();

        // Manager → établissement dirigé
        $equipe = $this->equipeRepository->findManagedCentre($user);
        if ($equipe) {
            return new JsonResponse([
                'centre' => $this->serializeCentre($equipe),
                'role' => $this->equipeRepository
                    ->findActiveMember($user, $equipe)?->getRole(),
                'statut' => 'ACTIF',
                'via' => 'equipe',
                'galerie' => true,
                'gestionnaire' => true,
            ]);
        }

        // Médecin affilié (ACCEPTEE) → établissement d'exercice
        if ($user instanceof Medecin) {
            foreach ($this->affiliationRepository->findByMedecin($user) as $affiliation) {
                if ($affiliation->getStatut() === 'ACCEPTEE' && $affiliation->getEtablissement()) {
return new JsonResponse([
                        'centre' => $this->serializeCentre($affiliation->getEtablissement()),
                        'role' => 'MEDECIN',
                        'statut' => $affiliation->getStatut(),
                        'via' => 'affiliation',
                        // Un médecin affilié est praticien externe : il consulte la
                        // fiche mais n'alimente pas la galerie de l'établissement.
                        'galerie' => false,
                        'gestionnaire' => false,
                    ]);
                }
            }
        }

        // Personnel de santé rattaché (infirmiers, ambulanciers…) : c'est ce
        // rattachement qui débloque la galerie et l'import de médias. Sans
        // cette branche, un membre du personnel recevait « centre: null » et
        // l'import devenait un clic sans effet.
        if ($user instanceof PersonnelSante && $user->getEtablissement()) {
            if (!$user->estValide()) {
                return $this->json(['centre' => null, 'role' => null, 'via' => 'personnel', 'raison' => 'COMPTE_NON_VALIDE']);
            }

            return new JsonResponse([
                'centre' => $this->serializeCentre($user->getEtablissement()),
                'role' => $user->getTypePersonnel(),
                'statut' => 'ACTIF',
                'via' => 'personnel',
                'galerie' => true,
                'gestionnaire' => false,
            ]);
        }

        // Membre d'équipe non managérial (MEDECIN, INFIRMIER) : il n'a pas les
        // pouvoirs de gestion mais il alimente la galerie de son poste. Sans
        // cette branche, il recevait « centre: null » et la page affichait
        // l'assistant « réclamer un établissement » au lieu du tableau de bord.
        $centreGalerie = $this->equipeRepository->findGalerieCentre($user);
        if ($centreGalerie && !$this->isAdmin($user)) {
            $membre = $this->equipeRepository->findActiveMember($user, $centreGalerie);

            return new JsonResponse([
                'centre' => $this->serializeCentre($centreGalerie),
                'role' => $membre?->getRole(),
                'statut' => 'ACTIF',
                'via' => 'equipe',
                'galerie' => true,
                'gestionnaire' => false,
            ]);
        }

        return $this->json(['centre' => null, 'role' => null, 'via' => null]);
    }

    /**
     * Mise à jour de la fiche publique de l'établissement par son manager.
     *
     * PATCH /api/carte/mon-etablissement
     * Body (JSON, champs optionnels) : nom, type, adresse, ville, region, quartier,
     * telephone, email, siteWeb, horaires, urgences24h, description, specialites, services.
     *
     * Les modifications alimentent en temps réel la fiche de la Carte Santé
     * (GET /api/centre_de_santes/{id}/fiche) et la pastille de la carte.
     */
    #[Route('/api/carte/mon-etablissement', name: 'api_carte_mon_etablissement_update', methods: ['PATCH'])]
    public function modifierFiche(Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $centre = $this->resolveManagedCentre($user, $request);
        $this->assertCanManage($user, $centre);

        $data = $request->toArray();
        $allowedTypes = [
            'hopital_general', 'hopital_central', 'hopital_regional', 'hopital_de_district',
            'hopital', 'chu', 'cma', 'dispensaire', 'csi', 'clinique_privee', 'polyclinique',
            'cabinet_medical', 'centre_de_sante', 'pharmacie', 'laboratoire', 'centre_specialise',
        ];
        $allowedRegions = [
            'Adamaoua', 'Centre', 'Est', 'Extrême-Nord', 'Littoral',
            'Nord', 'Nord-Ouest', 'Ouest', 'Sud', 'Sud-Ouest',
        ];

        $nonEmpty = static function (mixed $value): ?string {
            $value = trim((string) $value);
            return $value === '' ? null : $value;
        };

        if (isset($data['nom'])) {
            $nom = trim((string) $data['nom']);
            if (mb_strlen($nom) < 2 || mb_strlen($nom) > 255) {
                throw new BadRequestHttpException('Le nom doit contenir entre 2 et 255 caractères.');
            }
            $centre->setNom($nom);
        }

        if (isset($data['type'])) {
            $type = (string) $data['type'];
            if (!in_array($type, $allowedTypes, true)) {
                throw new BadRequestHttpException('Catégorie d’établissement invalide.');
            }
            $centre->setType($type);
        }

        if (isset($data['adresse'])) {
            $adresse = trim((string) $data['adresse']);
            if (mb_strlen($adresse) < 5 || mb_strlen($adresse) > 255) {
                throw new BadRequestHttpException('L’adresse doit contenir entre 5 et 255 caractères.');
            }
            $centre->setAdresse($adresse);
        }

        if (isset($data['ville'])) {
            $ville = trim((string) $data['ville']);
            if ($ville === '' || mb_strlen($ville) > 100) {
                throw new BadRequestHttpException('La ville est invalide.');
            }
            $centre->setVille($ville);
        }

        if (isset($data['region'])) {
            $region = trim((string) $data['region']);
            // Une région vide conserve la valeur existante au lieu de faire
            // échouer tout l'enregistrement (la colonne est NOT NULL).
            if ($region !== '') {
                if (!in_array($region, $allowedRegions, true)) {
                    throw new BadRequestHttpException('Région invalide. Choisissez l’une des 10 régions du Cameroun.');
                }
                $centre->setRegion($region);
            }
        }

        // Noms de département/arrondissement : acceptés (saisie libre) quand
        // ils sont fournis. Les CODES, eux, ne sont appliqués que s'ils
        // forment un trio cohérent (voir plus bas) - un trio incomplet
        // n'empêche jamais d'enregistrer le reste de la fiche.
        if (array_key_exists('departement', $data)) {
            $centre->setDepartement($this->cleanFreeText($data['departement'], 100));
        }
        if (array_key_exists('arrondissement', $data)) {
            $centre->setArrondissement($this->cleanFreeText($data['arrondissement'], 120));
        }

        if (array_key_exists('regionCode', $data)
            || array_key_exists('departementCode', $data)
            || array_key_exists('arrondissementCode', $data)
            || array_key_exists('latitude', $data)
            || array_key_exists('longitude', $data)) {
            $regionCode = trim((string) ($data['regionCode'] ?? ''));
            $departementCode = trim((string) ($data['departementCode'] ?? ''));
            $arrondissementCode = trim((string) ($data['arrondissementCode'] ?? ''));
            $codesFournis = count(array_filter([$regionCode, $departementCode, $arrondissementCode], static fn (string $code): bool => $code !== ''));

            // Coordonnées : validées indépendamment des codes (mêmes bornes
            // que le référentiel géographique Cameroun).
            [$latitude, $longitude] = $this->validateCameroonCoordinates($data);

            if ($codesFournis === 3) {
                // Trio complet : il doit être cohérent avec le référentiel.
                [$geography, $geographyError] = $this->resolveCameroonGeography($data, $latitude, $longitude);
                if ($geography === null) {
                    throw new BadRequestHttpException($geographyError ?? 'La région, le département et l’arrondissement doivent être cohérents.');
                }
                $centre
                    ->setRegion($geography['region'])
                    ->setRegionCode($geography['regionCode'])
                    ->setDepartement($geography['departement'])
                    ->setDepartementCode($geography['departementCode'])
                    ->setArrondissement($geography['arrondissement'])
                    ->setArrondissementCode($geography['arrondissementCode'])
                    ->setLatitude($geography['latitude'])
                    ->setLongitude($geography['longitude']);
            } else {
                // Trio incomplet : conserver la géographie stockée (le front
                // envoie parfois des champs partiels, ex. département saisi
                // librement) - la fiche doit quand même s'enregistrer. On
                // applique seulement des coordonnées valides.
                if ($latitude !== null && $longitude !== null) {
                    $centre->setLatitude($latitude)->setLongitude($longitude);
                }
            }
        }

        if (isset($data['quartier'])) {
            $centre->setQuartier($nonEmpty($data['quartier']));
        }

        if (isset($data['telephone'])) {
            $centre->setTelephone($nonEmpty($data['telephone']));
        }

        if (isset($data['email'])) {
            $email = trim((string) $data['email']);
            if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
                throw new BadRequestHttpException('Adresse e-mail invalide.');
            }
            $centre->setEmail($email === '' ? null : $email);
        }

        if (isset($data['siteWeb'])) {
            $centre->setSiteWeb($nonEmpty($data['siteWeb']));
        }

        if (isset($data['rccm'])) {
            $rccm = trim((string) $data['rccm']);
            $centre->setRccm($rccm === '' ? null : mb_substr($rccm, 0, 64));
        }

        if (isset($data['niu'])) {
            $niu = trim((string) $data['niu']);
            $centre->setNiu($niu === '' ? null : mb_substr($niu, 0, 64));
        }

        if (isset($data['agrement'])) {
            $agrement = trim((string) $data['agrement']);
            $centre->setAgrement($agrement === '' ? null : mb_substr($agrement, 0, 190));
        }

        if (array_key_exists('imageUrl', $data)) {
            $imageUrl = $nonEmpty($data['imageUrl']);
            if ($imageUrl !== null && mb_strlen($imageUrl) > 500) {
                throw new BadRequestHttpException('La couverture sélectionnée est invalide.');
            }
            if ($imageUrl !== null) {
                $selectedMedia = null;
                foreach ($centre->getImages() as $media) {
                    if ($media->getContentUrl() === $imageUrl) {
                        $selectedMedia = $media;
                        break;
                    }
                }
                if (
                    !$selectedMedia instanceof MediaObject
                    || str_starts_with((string) $selectedMedia->getMimeType(), 'video/')
                ) {
                    throw new BadRequestHttpException('La couverture doit être une image déjà téléversée dans la galerie.');
                }
            }
            $centre->setImageUrl($imageUrl);
        }

        if (array_key_exists('logoUrl', $data)) {
            $logoUrl = $nonEmpty($data['logoUrl']);
            if ($logoUrl !== null && mb_strlen($logoUrl) > 500) {
                throw new BadRequestHttpException('Le logo sélectionné est invalide.');
            }
            if ($logoUrl !== null) {
                $selectedLogo = null;
                foreach ($centre->getImages() as $media) {
                    if ($media->getContentUrl() === $logoUrl) {
                        $selectedLogo = $media;
                        break;
                    }
                }

                $logoScheme = parse_url($logoUrl, PHP_URL_SCHEME);
                $logoHost = parse_url($logoUrl, PHP_URL_HOST);
                $isSecureExternalLogo = filter_var($logoUrl, FILTER_VALIDATE_URL) !== false
                    && is_string($logoScheme)
                    && strtolower($logoScheme) === 'https'
                    && is_string($logoHost)
                    && $logoHost !== '';

                if (
                    (!$selectedLogo instanceof MediaObject
                    || str_starts_with((string) $selectedLogo->getMimeType(), 'video/'))
                    && !$isSecureExternalLogo
                ) {
                    throw new BadRequestHttpException('Le logo doit être une image téléversée ou une URL HTTPS valide.');
                }
            }
            $centre->setLogoUrl($logoUrl);
        }

        if (array_key_exists('cachetUrl', $data)) {
            $cachet = $data['cachetUrl'];
            if ($cachet === null || $cachet === '') {
                $centre->setCachetUrl(null);
            } else {
                if (!is_string($cachet)
                    || !preg_match('#^data:image/(png|webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$#', $cachet)) {
                    throw new BadRequestHttpException('Cachet invalide : un data URI PNG/JPEG/WebP est attendu.');
                }
                if (strlen($cachet) > 2_500_000) {
                    throw new BadRequestHttpException('Cachet trop volumineux (2,5 Mo max).');
                }
                $centre->setCachetUrl($cachet);
            }
        }

        if (array_key_exists('dirigeantNom', $data)) {
            $nom = $data['dirigeantNom'] === null ? null : trim((string) $data['dirigeantNom']);
            if ($nom !== null && ($nom === '' || mb_strlen($nom) > 255)) {
                throw new BadRequestHttpException('Nom du dirigeant invalide (255 caractères max).');
            }
            $centre->setDirigeantNom($nom === '' ? null : $nom);
        }

        if (array_key_exists('dirigeantGrade', $data)) {
            $grade = $data['dirigeantGrade'] === null ? null : trim((string) $data['dirigeantGrade']);
            if ($grade !== null && ($grade === '' || mb_strlen($grade) > 120)) {
                throw new BadRequestHttpException('Grade du dirigeant invalide (120 caractères max).');
            }
            $centre->setDirigeantGrade($grade === '' ? null : $grade);
        }

        // Confirmation de la signature officielle : attache la signature
        // numérique du manager connecté au poste de dirigeant de l'établissement.
        if (!empty($data['confirmDirigeantSignature'])) {
            $signature = $this->signatureRepository->findOneActiveByUser($user);
            if ($signature === null) {
                throw new BadRequestHttpException(
                    'Enregistrez d\u2019abord votre signature numérique dans vos paramètres.'
                );
            }
            $centre->setDirigeant($user);
        }

        if (isset($data['horaires'])) {
            $horaires = trim((string) $data['horaires']);
            if ($horaires === '' || mb_strlen($horaires) > 255) {
                throw new BadRequestHttpException('Les horaires ne peuvent pas être vides (255 caractères max).');
            }
            $centre->setHoraires($horaires);
        }

        if (array_key_exists('horairesDetails', $data)) {
            $details = is_array($data['horairesDetails']) ? $data['horairesDetails'] : null;
            if ($details !== null && mb_strlen((string) json_encode($details)) > 60000) {
                throw new BadRequestHttpException('Les détails des horaires sont trop volumineux.');
            }
            $centre->setHorairesDetails($details);
        }

        if (isset($data['description'])) {
            $description = trim((string) $data['description']);
            $centre->setDescription(mb_strlen($description) > 4000 ? mb_substr($description, 0, 4000) : $description);
        }

        if (isset($data['urgences24h'])) {
            $centre->setUrgences24h((bool) $data['urgences24h']);
        }

        if (array_key_exists('specialites', $data)) {
            $centre->setSpecialites($this->cleanStringList($data['specialites'], 30));
        }

        if (array_key_exists('services', $data)) {
            $centre->setServices($this->cleanStringList($data['services'], 40));
        }

        if (array_key_exists('accessibilite', $data)) {
            $centre->setAccessibilite($this->cleanStringList($data['accessibilite'], 20));
        }

        if (array_key_exists('paiement', $data)) {
            $centre->setPaiement($this->cleanStringList($data['paiement'], 20));
        }

        if (array_key_exists('assurance', $data)) {
            $centre->setAssurance($this->cleanStringList($data['assurance'], 20));
        }

        if (array_key_exists('evacuationSanitaire', $data)) {
            $centre->setEvacuationSanitaire($this->cleanStringList($data['evacuationSanitaire'], 20));
        }

        if (array_key_exists('accesRoute', $data)) {
            $centre->setAccesRoute($this->cleanStringList($data['accesRoute'], 20));
        }

        if (array_key_exists('parking', $data)) {
            $centre->setParking($this->cleanStringList($data['parking'], 20));
        }

        if (array_key_exists('langues', $data)) {
            $centre->setLangues($this->cleanStringList($data['langues'], 20));
        }

        if (isset($data['teleconsultation'])) {
            $centre->setTeleconsultation((bool) $data['teleconsultation']);
        }

        if (isset($data['priseRendezVous'])) {
            $centre->setPriseRendezVous((bool) $data['priseRendezVous']);
        }

        if (isset($data['ambulancesDisponibles'])) {
            $centre->setAmbulancesDisponibles((bool) $data['ambulancesDisponibles']);
        }

        $this->em->flush();

        return new JsonResponse(['centre' => $this->serializeCentre($centre)]);
    }

    /**
     * Préférences de personnalisation de l'espace structure.
     *
     * GET /api/carte/mon-etablissement/preferences
     */
    #[Route('/api/carte/mon-etablissement/preferences', name: 'api_carte_mon_etablissement_preferences', methods: ['GET'])]
    public function mesPreferences(Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $centre = $this->resolveManagedCentre($user, $request);
        $this->assertCanManage($user, $centre);

        return new JsonResponse([
            'preferences' => $this->loadPreferences($centre),
        ]);
    }

    /**
     * Mise à jour partielle des préférences de personnalisation.
     *
     * PATCH /api/carte/mon-etablissement/preferences
     * Body : accent?, surface?, showSos?, compact?, animations?, showHeroCover?,
     *        language?, weekStart?, publicProfile?, notifications?
     */
    #[Route('/api/carte/mon-etablissement/preferences', name: 'api_carte_mon_etablissement_preferences_update', methods: ['PATCH'])]
    public function modifierPreferences(Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $centre = $this->resolveManagedCentre($user, $request);
        $this->assertCanManage($user, $centre);

        $data = $request->toArray();
        $current = $this->loadPreferences($centre);
        $updated = $current;

        if (array_key_exists('accent', $data)) {
            if (!is_string($data['accent']) || !in_array($data['accent'], self::PREFERENCE_ACCENTS, true)) {
                throw new BadRequestHttpException('Accent de personnalisation invalide.');
            }
            $updated['accent'] = $data['accent'];
        }

        if (array_key_exists('surface', $data)) {
            if (!is_string($data['surface']) || !in_array($data['surface'], ['glass', 'soft'], true)) {
                throw new BadRequestHttpException('Surface d\'affichage invalide.');
            }
            $updated['surface'] = $data['surface'];
        }

        if (array_key_exists('language', $data)) {
            if (!is_string($data['language']) || !in_array($data['language'], self::PREFERENCE_LANGUAGES, true)) {
                throw new BadRequestHttpException('Langue invalide.');
            }
            $updated['language'] = $data['language'];
        }

        if (array_key_exists('weekStart', $data)) {
            if (!is_string($data['weekStart']) || !in_array($data['weekStart'], self::PREFERENCE_WEEK_STARTS, true)) {
                throw new BadRequestHttpException('Jour de début de semaine invalide.');
            }
            $updated['weekStart'] = $data['weekStart'];
        }

        foreach (['showSos', 'compact', 'animations', 'showHeroCover', 'publicProfile'] as $boolKey) {
            if (array_key_exists($boolKey, $data)) {
                if (!is_bool($data[$boolKey])) {
                    throw new BadRequestHttpException(sprintf('Le réglage "%s" doit être un booléen.', $boolKey));
                }
                $updated[$boolKey] = $data[$boolKey];
            }
        }

        if (array_key_exists('notifications', $data)) {
            $updated['notifications'] = array_merge(
                $current['notifications'] ?? [],
                $this->sanitizeNotificationPreferences($data['notifications'])
            );
        }

        if ($updated === $current) {
            return new JsonResponse(['preferences' => $current]);
        }

        $preference = $this->em->find(EtablissementPreference::class, $centre->getId());
        if (!$preference instanceof EtablissementPreference) {
            $preference = new EtablissementPreference();
            $preference->setCentre($centre);
        }
        $preference
            ->setData($updated)
            ->setUpdatedAt(new \DateTimeImmutable())
            ->setUpdatedBy($user);

        $this->em->persist($preference);
        $this->em->flush();

        return new JsonResponse(['preferences' => $updated]);
    }

    /**
     * Préférences validées de la structure (défauts + valeurs stockées).
     *
     * @return array<string, mixed>
     */
    private function loadPreferences(CentreDeSante $centre): array
    {
        $preferences = self::defaultPreferences();

        $preference = $this->em->find(EtablissementPreference::class, $centre->getId());
        if (!$preference instanceof EtablissementPreference) {
            return $preferences;
        }

        $stored = $preference->getData();
        if (isset($stored['accent']) && is_string($stored['accent']) && in_array($stored['accent'], self::PREFERENCE_ACCENTS, true)) {
            $preferences['accent'] = $stored['accent'];
        }
        if (isset($stored['surface']) && is_string($stored['surface']) && in_array($stored['surface'], ['glass', 'soft'], true)) {
            $preferences['surface'] = $stored['surface'];
        }
        if (isset($stored['language']) && is_string($stored['language']) && in_array($stored['language'], self::PREFERENCE_LANGUAGES, true)) {
            $preferences['language'] = $stored['language'];
        }
        if (isset($stored['weekStart']) && is_string($stored['weekStart']) && in_array($stored['weekStart'], self::PREFERENCE_WEEK_STARTS, true)) {
            $preferences['weekStart'] = $stored['weekStart'];
        }
        foreach (['showSos', 'compact', 'animations', 'showHeroCover', 'publicProfile'] as $boolKey) {
            if (isset($stored[$boolKey]) && is_bool($stored[$boolKey])) {
                $preferences[$boolKey] = $stored[$boolKey];
            }
        }
        if (isset($stored['notifications']) && is_array($stored['notifications'])) {
            foreach (self::PREFERENCE_NOTIFICATION_KEYS as $notificationKey) {
                if (isset($stored['notifications'][$notificationKey]) && is_bool($stored['notifications'][$notificationKey])) {
                    $preferences['notifications'][$notificationKey] = $stored['notifications'][$notificationKey];
                }
            }
        }

        return $preferences;
    }

    /**
     * Valide un objet de préférences de notifications (clés partielles autorisées).
     *
     * @return array<string, bool>
     */
    private function sanitizeNotificationPreferences(mixed $value): array
    {
        if (!is_array($value)) {
            throw new BadRequestHttpException('Préférences de notifications invalides.');
        }

        $sanitized = [];
        foreach (self::PREFERENCE_NOTIFICATION_KEYS as $key) {
            if (!array_key_exists($key, $value)) {
                continue;
            }
            if (!is_bool($value[$key])) {
                throw new BadRequestHttpException(sprintf('Le réglage de notification "%s" doit être un booléen.', $key));
            }
            $sanitized[$key] = $value[$key];
        }

        return $sanitized;
    }

    /**
     * Valeurs par défaut (miroir de defaultPrefs() côté frontend).
     *
     * @return array<string, mixed>
     */
    private static function defaultPreferences(): array
    {
        return [
            'accent' => '#059669',
            'showSos' => true,
            'compact' => false,
            'animations' => true,
            'surface' => 'glass',
            'showHeroCover' => true,
            'language' => 'fr',
            'weekStart' => 'monday',
            'publicProfile' => true,
            'notifications' => [
                'sos' => true,
                'avis' => true,
                'equipe' => true,
                'affiliations' => true,
            ],
        ];
    }

    /**
     * Nettoie une liste de chaînes (tags spécialités / services) pour la fiche.
     *
     * @return string[]
     */
    private function cleanStringList(mixed $value, int $maxItems): array
    {
        if (!is_array($value)) {
            return [];
        }

        $items = [];
        foreach ($value as $item) {
            $item = trim((string) $item);
            if ($item !== '' && mb_strlen($item) <= 120) {
                $items[] = mb_substr($item, 0, 120);
            }
        }

        return array_slice(array_values(array_unique($items)), 0, $maxItems);
    }

    /**
     * Liste des membres de l'équipe (gestion des accès par niveau).
     *
     * GET /api/carte/equipes?centre=
     */
    #[Route('/api/carte/equipes', name: 'api_carte_equipes_list', methods: ['GET'])]
    public function listeEquipes(Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $centre = $this->resolveManagedCentre($user, $request);
        $this->assertCanManage($user, $centre);

        $members = array_map(
            static fn (EtablissementEquipe $member): array => [
                'id' => $member->getId(),
                'userId' => (string) $member->getUser()->getId(),
                'nom' => $member->getUser()->getNom(),
                'prenom' => $member->getUser()->getPrenom(),
                'email' => $member->getUser()->getEmail(),
                'photoProfil' => $member->getUser()->getPhotoProfil(),
                'role' => $member->getRole(),
                'statut' => $member->getStatut(),
                'createdAt' => $member->getCreatedAt()->format('c'),
            ],
            $this->equipeRepository->findByCentreOrdered($centre->getId())
        );

        return new JsonResponse(['centreId' => $centre->getId(), 'members' => $members, 'total' => count($members)]);
    }

    /**
     * Ajout d'un membre (par email) à l'équipe de l'établissement.
     *
     * POST /api/carte/equipes   body: {"centre"?: int, "email": string, "role": string}
     */
    #[Route('/api/carte/equipes', name: 'api_carte_equipes_add', methods: ['POST'])]
    public function ajouterMembre(Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $data = $request->toArray();
        $centre = $this->resolveManagedCentre($user, $request);
        $this->assertCanManage($user, $centre);

        $email = trim((string) ($data['email'] ?? ''));
        $role = (string) ($data['role'] ?? 'LECTURE');
        // LECTURE complète les rôles de contribution à la galerie.
        $allowedRoles = [...EtablissementEquipeRepository::ROLES_GALERIE, 'LECTURE'];

        if ($email === '') {
            throw new BadRequestHttpException("L'email du membre est obligatoire.");
        }
        if (!in_array($role, $allowedRoles, true)) {
            throw new BadRequestHttpException('Rôle invalide.');
        }

        $target = $this->userRepository->findOneBy(['email' => $email]);
        if (!$target) {
            throw new NotFoundHttpException('Aucun compte MediSecours avec cet email.');
        }
        if ($target === $user && !$this->isAdmin($user)) {
            throw new BadRequestHttpException('Vous êtes déjà manager de cet établissement.');
        }

        $existing = $this->equipeRepository->createQueryBuilder('e')
            ->select('e.id, e.role, e.statut')
            ->where('e.etablissement = :centre')
            ->andWhere('e.user = :user')
            ->setParameter('centre', $centre)
            ->setParameter('user', $target)
            ->getQuery()
            ->getOneOrNullResult();

        if ($existing) {
            $existing['id'] = (int) $existing['id'];
            return $this->json([
                'member' => [
                    'id' => $existing['id'],
                    'role' => $existing['role'],
                    'statut' => $existing['statut'],
                ],
                'alreadyExists' => true,
            ], Response::HTTP_CONFLICT);
        }

        $member = new EtablissementEquipe();
        $member->setEtablissement($centre);
        $member->setUser($target);
        $member->setRole($role);
        $member->setStatut('ACTIF');
        $member->setInvitePar($user);
        $member->setUpdatedAt(new \DateTimeImmutable());

        $this->em->persist($member);
        $this->em->flush();

        return $this->json([
            'member' => [
                'id' => $member->getId(),
                'userId' => (string) $member->getUser()->getId(),
                'nom' => $member->getUser()->getNom(),
                'prenom' => $member->getUser()->getPrenom(),
                'email' => $member->getUser()->getEmail(),
                'role' => $member->getRole(),
                'statut' => $member->getStatut(),
            ],
        ], Response::HTTP_CREATED);
    }

    /**
     * Modification du rôle / statut d'un membre.
     *
     * PATCH /api/carte/equipes/{id}   body: {"role"?: string, "statut"?: string}
     */
    #[Route('/api/carte/equipes/{id}', name: 'api_carte_equipes_update', methods: ['PATCH'])]
    public function modifierMembre(Request $request, int $id): JsonResponse
    {
        $user = $this->requireUser();
        $member = $this->em->getRepository(EtablissementEquipe::class)->find($id);
        if (!$member || !$member->getEtablissement()) {
            throw new NotFoundHttpException('Membre introuvable.');
        }
        $this->assertCanManage($user, $member->getEtablissement());

        $data = $request->toArray();

        if (isset($data['role'])) {
            // LECTURE complète les rôles de contribution à la galerie.
            $allowedRoles = [...EtablissementEquipeRepository::ROLES_GALERIE, 'LECTURE'];
            if (!in_array((string) $data['role'], $allowedRoles, true)) {
                throw new BadRequestHttpException('Rôle invalide.');
            }
            $member->setRole((string) $data['role']);
        }

        if (isset($data['statut'])) {
            if (!in_array((string) $data['statut'], ['INVITE', 'ACTIF', 'REVOQUE'], true)) {
                throw new BadRequestHttpException('Statut invalide.');
            }
            $member->setStatut((string) $data['statut']);
        }

        $member->setUpdatedAt(new \DateTimeImmutable());
        $this->em->flush();

        return $this->json([
            'member' => [
                'id' => $member->getId(),
                'userId' => (string) $member->getUser()->getId(),
                'nom' => $member->getUser()->getNom(),
                'prenom' => $member->getUser()->getPrenom(),
                'email' => $member->getUser()->getEmail(),
                'role' => $member->getRole(),
                'statut' => $member->getStatut(),
            ],
        ]);
    }

    /**
     * Retrait d'un membre de l'équipe.
     *
     * DELETE /api/carte/equipes/{id}
     */
    #[Route('/api/carte/equipes/{id}', name: 'api_carte_equipes_delete', methods: ['DELETE'])]
    public function supprimerMembre(int $id): JsonResponse
    {
        $user = $this->requireUser();
        $member = $this->em->getRepository(EtablissementEquipe::class)->find($id);
        if (!$member || !$member->getEtablissement()) {
            throw new NotFoundHttpException('Membre introuvable.');
        }
        $this->assertCanManage($user, $member->getEtablissement());

        $this->em->remove($member);
        $this->em->flush();

        return new JsonResponse(['deleted' => true], Response::HTTP_NO_CONTENT);
    }

    /**
     * Tableau de bord temps réel de l'établissement.
     *
     * GET /api/carte/dashboard?centre=
     */
    #[Route('/api/carte/dashboard', name: 'api_carte_dashboard', methods: ['GET'])]
    public function dashboard(Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $centre = $this->resolveManagedCentre($user, $request);
        $this->assertCanManage($user, $centre);

        $sosStats = $this->sosRepository->statsForEtablissement($centre->getId());

        // Avis : volume + répartition par statut
        $avisStats = [
            'total' => $centre->getTotalAvis(),
            'noteMoyenne' => round($centre->getNoteMoyenne(), 1),
            'totalEnBase' => (int) $this->avisRepository->createQueryBuilder('a')
                ->select('COUNT(a.id)')
                ->where('a.etablissement = :centre')
                ->setParameter('centre', $centre->getId())
                ->getQuery()->getSingleScalarResult(),
        ];

        // Médecins affiliés
        $medecinsStats = [
            'acceptes' => count($this->affiliationRepository->findValidatedByEtablissement($centre->getId())),
            'enAttente' => (int) $this->affiliationRepository->createQueryBuilder('a')
                ->select('COUNT(a.id)')
                ->where('a.etablissement = :centre')
                ->andWhere('a.statut = :statut')
                ->setParameter('centre', $centre)
                ->setParameter('statut', 'EN_ATTENTE')
                ->getQuery()->getSingleScalarResult(),
        ];

        // Équipe : effectif par rôle (membres ACTIF uniquement)
        $equipeStats = ['DIRECTEUR' => 0, 'GESTIONNAIRE' => 0, 'MEDECIN' => 0, 'INFIRMIER' => 0, 'AIDE_SOIGNANT' => 0, 'RECEPTIONNISTE' => 0, 'PHARMACIEN' => 0, 'LECTURE' => 0, 'total' => 0];
        foreach ($this->equipeRepository->findActiveByCentre($centre->getId()) as $member) {
            $role = $member->getRole();
            if (array_key_exists($role, $equipeStats)) {
                ++$equipeStats[$role];
            }
            ++$equipeStats['total'];
        }

        return new JsonResponse([
            'centre' => $this->serializeCentre($centre),
            'sos' => $sosStats,
            'avis' => $avisStats,
            'medecins' => $medecinsStats,
            'equipe' => $equipeStats,
            'generatedAt' => (new \DateTimeImmutable())->format('c'),
        ]);
    }

    /**
     * Diagnostic quand aucun fichier n'est parvenu au contrôleur.
     *
     * PHP vide $_FILES et $_POST en silence quand le corps de la requête
     * dépasse post_max_size : sans ce contrôle, l'utilisateur recevait un
     * message générique et ne pouvait pas comprendre pourquoi son import
     * échouait.
     */
    private function explainMissingUpload(Request $request): string
    {
        $contentLength = (int) $request->headers->get('Content-Length', '0');
        $postMax = self::iniBytes((string) ini_get('post_max_size'));

        if ($contentLength > 0 && $postMax > 0 && $contentLength >= $postMax) {
            return sprintf(
                'Fichier trop volumineux pour le serveur (%s Mo maximum par requête). Réduisez le fichier ou découpez la vidéo.',
                self::humanBytes($postMax)
            );
        }

        if ($request->request->count() === 0 && $request->files->count() === 0) {
            return 'Aucun fichier reçu : la requête a été rejetée par le serveur. Vérifiez la taille du fichier (10 Mo maximum) puis réessayez.';
        }

        return 'Un fichier image ou vidéo valide, ou un lien vidéo (videoUrl), est obligatoire.';
    }

    /** Convertit une directive php.ini (8M, 512K, 2G) en octets. */
    private static function iniBytes(string $value): int
    {
        $value = trim($value);
        if ($value === '') {
            return 0;
        }

        $number = (int) $value;

        return match (strtoupper(substr($value, -1))) {
            'G' => $number * 1024 * 1024 * 1024,
            'M' => $number * 1024 * 1024,
            'K' => $number * 1024,
            default => $number,
        };
    }

    private static function humanBytes(int $bytes): string
    {
        return $bytes % (1024 * 1024) === 0
            ? (string) intdiv($bytes, 1024 * 1024)
            : sprintf('%.1f', $bytes / (1024 * 1024));
    }

    /**
     * Autorisation d'écriture sur la galerie d'un établissement donné.
     *
     * Reprend la règle de resolveCentreGalerie() : le personnel de santé
     * validé et les membres d'équipe MEDECIN / INFIRMIER gèrent la galerie de
     * leur seul établissement de rattachement.
     */
    private function assertPeutGererGalerie(User $user, CentreDeSante $centre): void
    {
        if ($user instanceof PersonnelSante && $user->estValide() && $user->getEtablissement() === $centre) {
            return;
        }

        if (!$this->isAdmin($user) && $this->equipeRepository->canManageGalerie($user, $centre)) {
            return;
        }

        $this->assertCanManage($user, $centre);
    }

    /**
     * Galerie publique de l'etablissement gere.
     *
     * GET /api/carte/medias?centre=
     */
    #[Route('/api/carte/medias', name: 'api_carte_medias_list', methods: ['GET'])]
    public function listeMedias(Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $centre = $this->resolveCentreGalerie($user, $request);

        $items = array_map(
            fn (MediaObject $media): array => self::serializeMedia($media),
            $centre->getImages()->toArray()
        );

        usort(
            $items,
            static fn (array $left, array $right): int => strcmp($right['createdAt'], $left['createdAt'])
        );

        return new JsonResponse(['items' => $items, 'total' => count($items)]);
    }

    /**
     * Établissement dont on tient la galerie.
     *
     * Deux profils d'accès :
     *  - responsables (DIRECTEUR / GESTIONNAIRE, équipe ACTIVE) ;
     *  - contributeurs de la galerie : personnel de santé validé rattaché, ou
     *    membre d'équipe MEDECIN / INFIRMIER. Limités à leur établissement,
     *    jamais celui d'un autre poste, et sans les pouvoirs de gestion.
     *
     * Sans ce repli, le personnel obtenait 403 sur la liste alors que le dépôt
     * l'acceptait : la galerie était donc vide et l'import invisible.
     */
    private function resolveCentreGalerie(User $user, Request $request): CentreDeSante
    {
        try {
            $centre = $this->resolveManagedCentre($user, $request);
            $this->assertCanManage($user, $centre);

            return $centre;
        } catch (AccessDeniedHttpException $refus) {
            // Personnel de santé rattaché et validé : son seul établissement.
            if ($user instanceof PersonnelSante && $user->estValide() && $user->getEtablissement()) {
                return $user->getEtablissement();
            }

            // Membre d'équipe MEDECIN ou INFIRMIER : il alimente la galerie du
            // poste où il exerce, sans obtenir pour autant les pouvoirs de
            // gestion (fiche, équipe, préférences).
            $centreGalerie = $this->equipeRepository->findGalerieCentre($user);
            if ($centreGalerie && !$this->isAdmin($user)) {
                return $centreGalerie;
            }

            throw $refus;
        }
    }

    /**
     * Ajout d'une image, d'une video ou d'un lien video externe a la
     * galerie de l'etablissement.
     *
     * POST /api/carte/medias (multipart: file, centre? | JSON/form: videoUrl, centre?)
     * Le lien video accepte YouTube, TikTok, Instagram, Facebook, Vimeo et
     * Dailymotion. L'URL est normalisee en embed iframe cote API afin que
     * l'apercu instantane fonctionne sans televersement.
     */
    #[Route('/api/carte/medias', name: 'api_carte_medias_add', methods: ['POST'])]
    public function ajouterMedia(Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $centre = $this->resolveCentreGalerie($user, $request);

        $videoUrl = trim((string) ($request->request->get('videoUrl') ?? ''));
        if ($videoUrl === '' && str_contains((string) $request->headers->get('Content-Type'), 'application/json')) {
            $payload = $request->getContent() ? ($request->toArray(false) ?? []) : [];
            $videoUrl = trim((string) ($payload['videoUrl'] ?? ''));
        }

        if ($videoUrl !== '') {
            $parsed = self::parseExternalVideoUrl($videoUrl);
            if ($parsed === null) {
                throw new BadRequestHttpException('Lien vidéo non pris en charge. Collez un lien YouTube, TikTok, Instagram, Facebook, Vimeo ou Dailymotion complet (pas un lien raccourci).');
            }
            $media = new MediaObject();
            $media
                ->setExternalUrl($parsed['watchUrl'])
                ->setProvider($parsed['provider'])
                ->setEmbedUrl($parsed['embedUrl'])
                ->setThumbnailUrl($parsed['thumbnailUrl'])
                ->setOriginalName($parsed['watchUrl'])
                ->setMimeType('video/' . $parsed['provider'])
                ->setSize(null)
                ->setIsPublic(true)
                ->setPurpose(MediaObject::PURPOSE_GENERAL)
                ->setUploadedBy($user)
                ->setCentre($centre);

            $this->em->persist($media);
            $this->em->flush();

            return new JsonResponse(['media' => self::serializeMedia($media)], Response::HTTP_CREATED);
        }

        $file = $request->files->get('file');
        if (!$file instanceof UploadedFile || !$file->isValid()) {
            throw new BadRequestHttpException($this->explainMissingUpload($request));
        }

        $mimeType = strtolower((string) ($file->getMimeType() ?: $file->getClientMimeType()));
        $allowedMimeTypes = [
            'image/jpeg',
            'image/png',
            'image/webp',
            'image/gif',
            'video/mp4',
            'video/webm',
            'video/quicktime',
        ];
        if (!in_array($mimeType, $allowedMimeTypes, true)) {
            throw new BadRequestHttpException('Format refuse. Utilisez JPEG, PNG, WebP, GIF, MP4, WebM ou MOV.');
        }

        $maxBytes = 10 * 1024 * 1024;
        if (($file->getSize() ?? 0) > $maxBytes) {
            throw new BadRequestHttpException(
                str_starts_with($mimeType, 'video/')
                    ? 'La video ne doit pas depasser 10 Mo.'
                    : "L'image ne doit pas depasser 10 Mo."
            );
        }

        $binary = file_get_contents($file->getPathname());
        if ($binary === false || $binary === '') {
            throw new BadRequestHttpException('Le fichier televerse est vide ou illisible.');
        }

        $extension = strtolower($file->guessExtension() ?: $file->getClientOriginalExtension() ?: 'bin');
        $media = new MediaObject();
        $media
            ->setFilePath(bin2hex(random_bytes(16)) . '.' . preg_replace('/[^a-z0-9]+/', '', $extension))
            ->setOriginalName($file->getClientOriginalName())
            ->setMimeType($mimeType)
            ->setSize(strlen($binary))
            ->setData($binary)
            ->setIsPublic(true)
            ->setPurpose(MediaObject::PURPOSE_GENERAL)
            ->setUploadedBy($user)
            ->setCentre($centre);

        $this->em->persist($media);
        $this->em->flush();

        return new JsonResponse(['media' => self::serializeMedia($media)], Response::HTTP_CREATED);
    }

    /**
     * Source web officielle d'un établissement (scraping léger) : titre,
     * description et image OpenGraph du site officiel renseigné sur la
     * fiche. Lecture seule, sans stockage : relie la fiche à la présence
     * web réelle de l'établissement pour la crédibilité.
     *
     * GET /api/carte/etablissements/{id}/source-web
     */
    #[Route('/api/carte/etablissements/{id}/source-web', name: 'api_carte_etablissement_source_web', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function sourceWeb(int $id): JsonResponse
    {
        $centre = $this->em->getRepository(CentreDeSante::class)->find($id);
        if (!$centre) {
            throw new NotFoundHttpException('Établissement introuvable.');
        }
        $url = trim((string) ($centre->getSiteWeb() ?? ''));
        if ($url === '' || filter_var($url, FILTER_VALIDATE_URL) === false) {
            return new JsonResponse(['url' => null, 'titre' => null, 'description' => null, 'image' => null]);
        }
        try {
            $contexte = stream_context_create(['http' => [
                'timeout' => 6,
                'max_redirects' => 3,
                'header' => "User-Agent: MediSecoursBot/1.0\r\n",
            ]]);
            $html = @file_get_contents($url, false, $contexte, 0, 524288);
            if (!is_string($html) || $html === '') {
                return new JsonResponse(['url' => $url, 'titre' => null, 'description' => null, 'image' => null]);
            }
            $dom = new \DOMDocument();
            @$dom->loadHTML(mb_convert_encoding($html, 'HTML-ENTITIES', 'UTF-8'));
            $xpath = new \DOMXPath($dom);
            $meta = static function (string $cle) use ($xpath): ?string {
                foreach (["//meta[@property='{$cle}']/@content", "//meta[@name='{$cle}']/@content"] as $expression) {
                    $noeud = $xpath->query($expression)->item(0);
                    if ($noeud) {
                        $valeur = trim($noeud->nodeValue);
                        if ($valeur !== '') {
                            return mb_substr($valeur, 0, 500);
                        }
                    }
                }

                return null;
            };
            $titre = $meta('og:title');
            if ($titre === null) {
                $titres = $xpath->query('//title');
                $titre = $titres->length > 0 ? mb_substr(trim($titres->item(0)->textContent), 0, 200) : null;
            }
            $description = $meta('og:description') ?? $meta('description');
            $image = $meta('og:image');

            return new JsonResponse(['url' => $url, 'titre' => $titre, 'description' => $description, 'image' => $image]);
        } catch (\Throwable) {
            return new JsonResponse(['url' => $url, 'titre' => null, 'description' => null, 'image' => null]);
        }
    }

    /**
     * Suppression d'un media de la galerie geree.
     */
    #[Route('/api/carte/medias/{id}', name: 'api_carte_medias_delete', methods: ['DELETE'])]
    public function supprimerMedia(Request $request, int $id): JsonResponse
    {
        $user = $this->requireUser();
        $media = $this->em->getRepository(MediaObject::class)->find($id);
        if (!$media || !$media->getCentre()) {
            throw new NotFoundHttpException('Media introuvable.');
        }
        $this->assertPeutGererGalerie($user, $media->getCentre());

        $centre = $media->getCentre();
        if ($centre->getImageUrl() === $media->getContentUrl()) {
            $centre->setImageUrl(null);
        }
        if ($centre->getLogoUrl() === $media->getContentUrl()) {
            $centre->setLogoUrl(null);
        }
        $this->em->remove($media);
        $this->em->flush();

        return new JsonResponse(null, Response::HTTP_NO_CONTENT);
    }

    /**
     * Visibilité publique d'un media de la galerie geree (modération).
     *
     * PATCH /api/carte/medias/{id}/visibilite   body: {"isPublic": bool}
     */
    #[Route('/api/carte/medias/{id}/visibilite', name: 'api_carte_medias_visibilite', methods: ['PATCH'], requirements: ['id' => '\d+'])]
    public function visibiliteMedia(Request $request, int $id): JsonResponse
    {
        $user = $this->requireUser();
        $media = $this->em->getRepository(MediaObject::class)->find($id);
        if (!$media || !$media->getCentre()) {
            throw new NotFoundHttpException('Media introuvable.');
        }
        $this->assertPeutGererGalerie($user, $media->getCentre());

        $data = $request->toArray();
        if (!array_key_exists('isPublic', $data) || !is_bool($data['isPublic'])) {
            throw new BadRequestHttpException('Le champ isPublic (booléen) est obligatoire.');
        }
        $media->setIsPublic($data['isPublic']);
        $this->em->flush();

        return new JsonResponse(['media' => self::serializeMedia($media)]);
    }

    /**
     * Avis de l'etablissement, y compris ceux masques par moderation.
     */
    #[Route('/api/carte/avis', name: 'api_carte_avis_list', methods: ['GET'])]
    public function listeAvis(Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $centre = $this->resolveManagedCentre($user, $request);
        $this->assertCanManage($user, $centre);

        $statut = strtoupper(trim((string) $request->query->get('statut', '')));
        $qb = $this->avisRepository->createQueryBuilder('a')
            ->where('a.etablissement = :centre')
            ->setParameter('centre', $centre->getId())
            ->orderBy('a.createdAt', 'DESC');
        if (in_array($statut, ['PUBLIE', 'REJETE', 'EN_ATTENTE'], true)) {
            $qb->andWhere('a.statut = :statut')->setParameter('statut', $statut);
        }

        $items = array_map(
            fn (AvisEtablissement $avis): array => self::serializeAvis($avis),
            $qb->getQuery()->getResult()
        );

        return new JsonResponse(['items' => $items, 'total' => count($items)]);
    }

    /**
     * Publication ou masquage d'un avis - réservé aux administrateurs.
     *
     * Les avis sont publics dès leur publication, sans approbation préalable,
     * et les responsables d'établissement ne peuvent pas masquer les avis
     * qui les arrangent le moins : seule la modération admin peut le faire.
     */
    #[Route('/api/carte/avis/{id}', name: 'api_carte_avis_moderate', methods: ['PATCH'])]
    public function modererAvis(Request $request, int $id): JsonResponse
    {
        $user = $this->requireUser();
        if (!$this->isAdmin($user)) {
            throw new AccessDeniedHttpException('Modération des avis réservée aux administrateurs.');
        }
        $avis = $this->avisRepository->find($id);
        if (!$avis instanceof AvisEtablissement || !$avis->getEtablissement()) {
            throw new NotFoundHttpException('Avis introuvable.');
        }

        $data = $request->toArray();
        $statut = strtoupper(trim((string) ($data['statut'] ?? '')));
        if (!in_array($statut, ['PUBLIE', 'REJETE'], true)) {
            throw new BadRequestHttpException('Statut invalide. Valeurs autorisees: PUBLIE, REJETE.');
        }

        $avis
            ->setStatut($statut)
            ->setUpdatedAt(new \DateTimeImmutable());
        if ($statut === 'REJETE') {
            $avis->setSignale(true);
            $avis->setRaisonSignalement(mb_substr(trim((string) ($data['raison'] ?? 'Modere par l etablissement')), 0, 2000));
        } else {
            $avis->setSignale(false);
            $avis->setRaisonSignalement(null);
        }

        $this->em->flush();
        $this->avisRepository->refreshAggregates($avis->getEtablissement());

        return new JsonResponse(['avis' => self::serializeAvis($avis)]);
    }

    /**
     * Signalement d'un avis d'établissement par un utilisateur connecté.
     *
     * POST /api/avis_etablissements/{id}/signaler   body: {"raison"?: string}
     * Marque l'avis comme signalé pour la file de modération (manager, admin).
     */
    #[Route('/api/avis_etablissements/{id}/signaler', name: 'api_avis_etablissement_signaler', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function signalerAvis(Request $request, int $id): JsonResponse
    {
        $this->requireUser();
        $avis = $this->avisRepository->find($id);
        if (!$avis instanceof AvisEtablissement) {
            throw new NotFoundHttpException('Avis introuvable.');
        }
        $raison = mb_substr(trim((string) ($request->toArray()['raison'] ?? '')), 0, 500);
        $avis->setSignale(true);
        $avis->setRaisonSignalement($raison !== '' ? $raison : null);
        $this->em->flush();

        return new JsonResponse(['id' => $avis->getId(), 'signale' => true]);
    }

    /**
     * Réclamation d'un établissement par un manager (compte "etablissement").
     *
     * POST /api/carte/revendiquer   body: {"centre": int, "force"?: bool}
     * Crée / réactive le rattachement DIRECTEUR ACTIF de l'utilisateur au centre.
     */
    #[Route('/api/carte/revendiquer', name: 'api_carte_revendiquer', methods: ['POST'])]
    public function revendiquer(Request $request): JsonResponse
    {
        $user = $this->requireUser();

        if (!$user instanceof EtablissementManager && !$this->isAdmin($user)) {
            throw new AccessDeniedHttpException('Un compte de type établissement est requis.');
        }

        $data = $request->toArray();
        $centreId = isset($data['centre']) ? (int) $data['centre'] : 0;
        $centre = $centreId > 0 ? $this->centreRepository->find($centreId) : null;
        if (!$centre) {
            throw new NotFoundHttpException('Établissement introuvable.');
        }

        $existing = $this->equipeRepository->findActiveMember($user, $centre);
        if ($existing) {
            return new JsonResponse([
                'centre' => $this->serializeCentre($centre),
                'role' => $existing->getRole(),
                'alreadyClaimed' => true,
            ]);
        }

        // Un centre déjà dirigé par une équipe active ne peut pas être
        // revendiqué par un tiers : c'est un transfert de propriété, qui doit
        // passer par l'administration.
        if ($this->equipeRepository->findActiveDirector($centre) !== null && !$this->isAdmin($user)) {
            return new JsonResponse(
                ['error' => 'Cet établissement est déjà géré. Contactez l’administration pour demander un transfert.'],
                Response::HTTP_CONFLICT
            );
        }

        $isAdmin = $this->isAdmin($user);
        if (!$isAdmin && $this->equipeRepository->findOneBy(['user' => $user->getId(), 'statut' => 'ACTIF']) !== null) {
            return new JsonResponse(
                ['error' => 'Vous gérez déjà un établissement. Demandez un transfert à l’administration.'],
                Response::HTTP_CONFLICT
            );
        }

        $member = new EtablissementEquipe();
        $member
            ->setEtablissement($centre)
            ->setUser($user)
            ->setRole('DIRECTEUR')
            ->setStatut($isAdmin ? 'ACTIF' : 'INVITE')
            ->setInvitePar($user)
            ->setUpdatedAt(new \DateTimeImmutable());

        $this->em->persist($member);
        $this->em->flush();

        return new JsonResponse([
            'centre' => $this->serializeCentre($centre),
            'role' => 'DIRECTEUR',
            'statut' => $member->getStatut(),
            'alreadyClaimed' => false,
            'pending' => !$isAdmin,
        ], Response::HTTP_CREATED);
    }

    /**
     * Lancement de la synchronisation temps réel des structures (Google Places).
     *
     * POST /api/carte/sync   body: {"limitQuery"?: int, "cap"?: int}
     * Réservé aux administrateurs de plateforme.
     */
    #[Route('/api/carte/sync', name: 'api_carte_sync', methods: ['POST'])]
    public function syncStructures(Request $request): JsonResponse
    {
        $user = $this->requireUser();
        if (!$this->isAdmin($user)) {
            throw new AccessDeniedHttpException('Réservé aux administrateurs.');
        }

        $data = $request->toArray();
        $limitQuery = isset($data['limitQuery']) ? (int) $data['limitQuery'] : 60;
        $cap = isset($data['cap']) ? (int) $data['cap'] : 400;

        $stats = $this->structureSync->sync(null, max(1, min(100, $limitQuery)), max(1, min(2000, $cap)));

        return $this->json($stats);
    }

    /**
     * Catalogue de référence des établissements (types, régions, statuts)
     * utilisé par les filtres avancés et les formulaires d'intégration.
     *
     * GET /api/carte/catalogue
     */
    #[Route('/api/carte/catalogue', name: 'api_carte_catalogue', methods: ['GET'])]
    public function catalogue(): JsonResponse
    {
        return $this->json([
            'types' => EtablissementCatalogue::typesAsList(),
            'regions' => EtablissementCatalogue::REGIONS,
            'statuts' => EtablissementCatalogue::STATUTS,
            'verification' => EtablissementCatalogue::VERIFICATION,
        ]);
    }

    /**
     * Statistiques publiques de la carte (volume, types, régions, sources, dernier sync).
     *
     * GET /api/carte/stats
     */
    #[Route('/api/carte/stats', name: 'api_carte_stats', methods: ['GET'])]
    public function stats(): JsonResponse
    {
        $lastSyncValue = $this->em->createQueryBuilder()
            ->select('MAX(c.lastSyncedAt)')
            ->from(CentreDeSante::class, 'c')
            ->getQuery()
            ->getSingleScalarResult();

        return new JsonResponse([
            'total'       => (int) $this->centreRepository->count(['estActif' => true]),
            'parType'     => $this->statsGroup('type'),
            'parRegion'   => $this->statsGroup('region'),
            'parSource'   => $this->statsGroup('source'),
            'dernierSync' => $lastSyncValue
                ? (new \DateTimeImmutable((string) $lastSyncValue))->format('c')
                : null,
            'generatedAt' => (new \DateTimeImmutable())->format('c'),
        ]);
    }

    /**
     * Regroupe les centres actifs par valeur d'une colonne.
     *
     * @return array<string, int>
     */
    private function statsGroup(string $field): array
    {
        $rows = $this->em->createQueryBuilder()
            ->select(sprintf('c.%s AS cle, COUNT(c.id) AS nb', $field))
            ->from(CentreDeSante::class, 'c')
            ->where('c.estActif = true')
            ->groupBy('cle')
            ->getQuery()
            ->getResult();

        $out = [];
        foreach ($rows as $row) {
            $out[(string) $row['cle']] = (int) $row['nb'];
        }

        return $out;
    }

    private function serializeCentre(CentreDeSante $centre): array
    {
        $dirigeant = $centre->getDirigeant();
        $dirigeantSignature = null;
        if ($dirigeant) {
            $signature = $this->signatureRepository->findOneActiveByUser($dirigeant);
            if ($signature) {
                $dirigeantSignature = [
                    'imageData' => $signature->getImageData(),
                    'hashShort' => substr($signature->getHashSha256(), 0, 12),
                    'signedAt' => $signature->getSignedAt()->format(\DateTimeInterface::RFC3339),
                    'prenom' => $dirigeant->getPrenom(),
                    'nom' => $dirigeant->getNom(),
                ];
            }
        }

        return [
            'id' => $centre->getId(),
            'nom' => $centre->getNom(),
            'type' => $centre->getType(),
            'ville' => $centre->getVille(),
            'region' => $centre->getRegion(),
            'regionCode' => $centre->getRegionCode(),
            'departement' => $centre->getDepartement(),
            'departementCode' => $centre->getDepartementCode(),
            'arrondissement' => $centre->getArrondissement(),
            'arrondissementCode' => $centre->getArrondissementCode(),
            'quartier' => $centre->getQuartier(),
            'adresse' => $centre->getAdresse(),
            'telephone' => $centre->getTelephone(),
            'email' => $centre->getEmail(),
            'siteWeb' => $centre->getSiteWeb(),
            'rccm' => $centre->getRccm(),
            'niu' => $centre->getNiu(),
            'agrement' => $centre->getAgrement(),
            'imageUrl' => $centre->getImageUrl(),
            'logoUrl' => $centre->getLogoUrl(),
            'cachetUrl' => $centre->getCachetUrl(),
            'dirigeantNom' => $centre->getDirigeantNom(),
            'dirigeantGrade' => $centre->getDirigeantGrade(),
            'dirigeantId' => $dirigeant?->getId(),
            'dirigeantSignature' => $dirigeantSignature,
            'horaires' => $centre->getHoraires(),
            'horairesDetails' => $centre->getHorairesDetails(),
            'urgences24h' => $centre->isUrgences24h(),
            'accessibilite' => $centre->getAccessibilite(),
            'paiement' => $centre->getPaiement(),
            'assurance' => $centre->getAssurance(),
            'evacuationSanitaire' => $centre->getEvacuationSanitaire(),
            'accesRoute' => $centre->getAccesRoute(),
            'parking' => $centre->getParking(),
            'langues' => $centre->getLangues(),
            'teleconsultation' => $centre->hasTeleconsultation(),
            'priseRendezVous' => $centre->hasPriseRendezVous(),
            'ambulancesDisponibles' => $centre->hasAmbulancesDisponibles(),
            'noteMoyenne' => $centre->getNoteMoyenne(),
            'totalAvis' => $centre->getTotalAvis(),
            'verificationStatut' => $centre->getVerificationStatut(),
            'statut' => $centre->getStatut(),
            'description' => $centre->getDescription(),
            'services' => $centre->getServices(),
            'specialites' => $centre->getSpecialites(),
            'latitude' => $centre->getLatitude(),
            'longitude' => $centre->getLongitude(),
            'images' => array_map(
                fn (MediaObject $media): array => self::serializeMedia($media),
                $centre->getImages()->toArray()
            ),
        ];
    }

    /**
     * Coordonnées GPS Cameroun : [latitude, longitude] ou [null, null] si
     * absentes. Lève une BadRequestHttpException avec un message explicite
     * si la paire est incohérente ou hors des bornes du pays.
     *
     * @param array<string, mixed> $data
     * @return array{0: float|null, 1: float|null}
     */
    private function validateCameroonCoordinates(array $data): array
    {
        $isEmpty = static fn (mixed $value): bool => $value === null || trim((string) $value) === '';
        $latitude = $data['latitude'] ?? null;
        $longitude = $data['longitude'] ?? null;

        if ($isEmpty($latitude) && $isEmpty($longitude)) {
            return [null, null];
        }
        if ($isEmpty($latitude) !== $isEmpty($longitude)) {
            throw new BadRequestHttpException('La latitude et la longitude doivent être renseignées ensemble.');
        }
        if (!is_numeric($latitude) || !is_numeric($longitude)) {
            throw new BadRequestHttpException('Les coordonnées GPS ne sont pas valides (valeurs numériques attendues).');
        }

        $lat = (float) $latitude;
        $lng = (float) $longitude;
        if ($lat < 1.5 || $lat > 13.5 || $lng < 8.0 || $lng > 16.5) {
            throw new BadRequestHttpException('Les coordonnées sont hors du Cameroun (latitude 1.5 à 13.5, longitude 8.0 à 16.5).');
        }

        return [$lat, $lng];
    }

    /**
     * Texte libre borné : null si vide, exception si trop long.
     */
    private function cleanFreeText(mixed $value, int $maxLength): ?string
    {
        $text = trim((string) ($value ?? ''));
        if ($text === '') {
            return null;
        }
        if (mb_strlen($text) > $maxLength) {
            throw new BadRequestHttpException(sprintf('Le texte dépasse la taille maximale de %d caractères.', $maxLength));
        }

        return $text;
    }

    /**
     * Résout la géographie administrative à partir des codes du référentiel
     * OCHA (région → département → arrondissement). Les coordonnées sont
     * validées en amont via validateCameroonCoordinates.
     *
     * @param array<string, mixed> $data
     * @return array{0: array{region: string, regionCode: string, departement: string, departementCode: string, arrondissement: string, arrondissementCode: string, latitude: float|null, longitude: float|null}|null, 1: string|null}
     */
    private function resolveCameroonGeography(array $data, ?float $latitude, ?float $longitude): array
    {
        $reference = json_decode(
            (string) @file_get_contents(dirname(__DIR__) . '/Data/cameroon-administrative-divisions.json'),
            true
        );
        if (!is_array($reference)) {
            return [null, 'Le référentiel géographique est indisponible. Réessayez plus tard.'];
        }
        $regionCode = trim((string) ($data['regionCode'] ?? ''));
        $departementCode = trim((string) ($data['departementCode'] ?? ''));
        $arrondissementCode = trim((string) ($data['arrondissementCode'] ?? ''));
        $regions = array_column($reference['regions'] ?? [], null, 'id');
        $departments = array_column($reference['departments'] ?? [], null, 'id');
        $arrondissements = array_column($reference['arrondissements'] ?? [], null, 'id');
        $region = $regions[$regionCode] ?? null;
        if (!is_array($region)) {
            return [null, 'La région sélectionnée est inconnue du référentiel OCHA.'];
        }
        $department = $departments[$departementCode] ?? null;
        if (!is_array($department)) {
            return [null, 'Le département sélectionné est inconnu du référentiel OCHA.'];
        }
        $arrondissement = $arrondissements[$arrondissementCode] ?? null;
        if (!is_array($arrondissement)) {
            return [null, 'L’arrondissement sélectionné est inconnu du référentiel OCHA.'];
        }
        if (($department['regionId'] ?? null) !== $regionCode) {
            return [null, 'Le département sélectionné n’appartient pas à la région choisie.'];
        }
        if (($arrondissement['regionId'] ?? null) !== $regionCode) {
            return [null, 'L’arrondissement sélectionné n’appartient pas à la région choisie.'];
        }
        if (($arrondissement['departmentId'] ?? null) !== $departementCode) {
            return [null, 'L’arrondissement sélectionné n’appartient pas au département choisi.'];
        }

        return [
            [
                'region' => (string) $region['nameLocal'],
                'regionCode' => $regionCode,
                'departement' => (string) $department['nameLocal'],
                'departementCode' => $departementCode,
                'arrondissement' => (string) $arrondissement['nameLocal'],
                'arrondissementCode' => $arrondissementCode,
                'latitude' => $latitude,
                'longitude' => $longitude,
            ],
            null,
        ];
    }

    /**
     * Normalise un lien video externe vers un embed iframe jouable.
     * Retourne null si le fournisseur n'est pas pris en charge ou si
     * l'identifiant est introuvable (liens raccourcis type vm.tiktok.com,
     * fb.watch sans identifiant exploitable).
     *
     * @return array{provider: string, id: string|null, watchUrl: string, embedUrl: string, thumbnailUrl: string|null}|null
     */
    private static function parseExternalVideoUrl(string $url): ?array
    {
        return ExternalVideoParser::parse($url);
    }

    public static function serializeMedia(MediaObject $media): array
    {
        $uploadedBy = $media->getUploadedBy();
        $uploadedByName = $uploadedBy
            ? trim(sprintf('%s %s', (string) $uploadedBy->getPrenom(), (string) $uploadedBy->getNom()))
            : '';
        // Photo réelle du contributeur : téléversée, ou avatar Google déjà
        // rattaché au compte. La carte l'affiche à la place des initiales,
        // et se met à jour en direct via l'événement WebSocket
        // profile_photo_changed.
        $uploadedByPhoto = $uploadedBy ? $uploadedBy->getPhotoProfil() : null;
        $externalUrl = $media->getExternalUrl();
        $provider = $media->getProvider();

        return [
            'id' => $media->getId(),
            'contentUrl' => $externalUrl ?? $media->getContentUrl(),
            'originalName' => $media->getOriginalName(),
            'mimeType' => $media->getMimeType(),
            'size' => $media->getSize(),
            'kind' => ($provider !== null || str_starts_with((string) $media->getMimeType(), 'video/')) ? 'video' : 'image',
            'provider' => $provider,
            'externalUrl' => $externalUrl,
            'embedUrl' => $media->getEmbedUrl(),
            'thumbnailUrl' => $media->getThumbnailUrl(),
            'isPublic' => $media->isPublic(),
            'createdAt' => $media->getCreatedAt()->format('c'),
            'uploadedByName' => $uploadedByName !== '' ? $uploadedByName : null,
            'uploadedByPhoto' => $uploadedByPhoto,
            'uploadedBy' => $uploadedBy ? [
                'id' => $uploadedBy->getId(),
                'name' => $uploadedByName !== '' ? $uploadedByName : $uploadedBy->getEmail(),
                'photo' => $uploadedByPhoto,
            ] : null,
        ];
    }

    public static function serializeAvis(AvisEtablissement $avis): array
    {
        return [
            'id' => $avis->getId(),
            'note' => $avis->getNote(),
            'commentaire' => $avis->getCommentaire(),
            'statut' => $avis->getStatut(),
            'signale' => $avis->isSignale(),
            'raisonSignalement' => $avis->getRaisonSignalement(),
            'auteurNom' => $avis->getAuteurNom(),
            // Photo de profil de l'auteur (URL Google ou chemin téléversé) :
            // l'interface affiche l'image réelle et retombe sur les initiales
            // quand le compte n'a pas de photo.
            'auteurPhoto' => $avis->getUser()?->getPhotoProfil(),
            'createdAt' => $avis->getCreatedAt()->format('c'),
            'updatedAt' => $avis->getUpdatedAt()?->format('c'),
            'images' => array_map(
                fn (MediaObject $media): array => self::serializeMedia($media),
                $avis->getImages()->toArray()
            ),
        ];
    }
}
