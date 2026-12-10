<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\CentreDeSante;
use App\Entity\AffiliationMedecin;
use App\Entity\EtablissementEquipe;
use App\Entity\EtablissementManager;
use App\Entity\Medecin;
use App\Entity\MediaObject;
use App\Entity\Patient;
use App\Entity\User;
use App\Service\BirthdayService;
use App\Service\PresenceService;
use App\Service\UserSerializer;
use App\Service\EmailVerificationService;
use App\Service\IdentityDocumentStorage;
use App\Service\SessionService;
use App\Service\AuthSessionFactory;
use App\Service\SecurityAuditService;
use App\Service\SecurityMailerService;
use App\Service\MfaVerificationService;
use App\Service\PasswordHistoryService;
use Doctrine\ORM\EntityManagerInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\UnprocessableEntityHttpException;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Routing\Annotation\Route;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Endpoints d'authentification JWT pour MediSecours+.
 * Route principale : /api/auth/*
 *
 * Rate limiting activé pour résister aux attaques brute force
 * (dimensionné pour 200 000+ utilisateurs camerounais).
 */
class JWTController extends AbstractController
{
    public function __construct(
        private readonly UserSerializer $userSerializer,
        private readonly AuthSessionFactory $sessionFactory,
        private readonly SecurityAuditService $securityAudit,
        private readonly SecurityMailerService $securityMailer,
        private readonly PresenceService $presence,
        private readonly BirthdayService $birthdays,
    ) {
    }

    /**
     * Connexion email + mot de passe.
     * Rate limit : 10 tentatives / minute / IP.
     */
    #[Route('/api/auth/login', name: 'api_auth_login', methods: ['POST'])]
    public function login(
        Request $request,
        UserPasswordHasherInterface $passwordHasher,
        EntityManagerInterface $entityManager,
        #[Autowire(service: 'limiter.auth_login')] RateLimiterFactory $loginLimiter
    ): JsonResponse {
        // Appliquer le rate limit par IP
        $limiter = $loginLimiter->create($request->getClientIp());
        if (!$limiter->consume(1)->isAccepted()) {
            return new JsonResponse(
                ['error' => 'Trop de tentatives de connexion. Réessayez dans une minute.'],
                Response::HTTP_TOO_MANY_REQUESTS
            );
        }

        $data = json_decode($request->getContent(), true);

        if (!is_array($data) || !isset($data['email'], $data['password'])) {
            return new JsonResponse(['error' => 'Email et mot de passe obligatoires.'], Response::HTTP_BAD_REQUEST);
        }

        $user = $entityManager->getRepository(User::class)->findOneBy(['email' => strtolower(trim($data['email']))]);

        // Compte verrouillé après trop d'échecs : on n'évalue même pas le mot de passe.
        if ($user instanceof User && $user->isLocked()) {
            $retry = $user->getLockedUntil()?->getTimestamp() ?? (time() + 900);

            return new JsonResponse([
                'error' => 'Trop d\'échecs de connexion. Compte verrouillé temporairement.',
                'code' => 'account_locked',
                'retryAfter' => max(60, $retry - time()),
            ], Response::HTTP_LOCKED);
        }

        if (!$user || !$passwordHasher->isPasswordValid($user, (string) $data['password'])) {
            if ($user instanceof User) {
                $wasUnlocked = !$user->isLocked();
                $user->registerFailedLogin();
                $this->securityAudit->log($user, 'login_failed', $request);
                if ($wasUnlocked && $user->isLocked()) {
                    $this->securityAudit->log($user, 'login_locked', $request, ['lockMinutes' => 15]);
                    try {
                        $this->securityMailer->notifyAccountLocked($user, 15);
                    } catch (\Throwable) {
                        // L'alerte ne doit jamais bloquer la réponse.
                    }
                }
                $entityManager->flush();
            }
            // Message volontairement générique - ne pas indiquer lequel des deux est invalide
            return new JsonResponse(['error' => 'Identifiants invalides.'], Response::HTTP_UNAUTHORIZED);
        }

        if ($user->isBanni()) {
            return new JsonResponse(['error' => 'Votre compte a été banni.'], Response::HTTP_FORBIDDEN);
        }

        if (!$user->isActif()) {
            return new JsonResponse(['error' => 'Votre compte est désactivé.'], Response::HTTP_FORBIDDEN);
        }

        if (!$user->isEmailVerified() && $user->getEmailVerificationToken() !== 'delivery_unavailable') {
            return new JsonResponse([
                'error' => 'Confirmez votre adresse email avant de vous connecter.',
            ], Response::HTTP_FORBIDDEN);
        }

        // Le profil professionnel doit être vérifié avant l'ouverture de l'accès médecin.
        if ($user instanceof Medecin && !$user->isEstValide()) {
            return new JsonResponse([
                'error' => 'Votre compte médecin est en attente de vérification. Vous recevrez un email dès que votre accès sera activé.',
            ], Response::HTTP_FORBIDDEN);
        }

        // Un manager ne doit pas obtenir de droits sur un établissement avant
        // qu'un directeur existant ou l'administration ait approuvé son rattachement.
        if ($user instanceof EtablissementManager) {
            $activeMembership = $entityManager->getRepository(EtablissementEquipe::class)
                ->findOneBy(['user' => $user->getId(), 'statut' => 'ACTIF']);
            if ($activeMembership === null && !$user->isPlatformAdmin()) {
                return new JsonResponse([
                    'error' => 'Votre rattachement à un établissement est en attente de validation par l’administration.',
                    'code' => 'establishment_pending',
                ], Response::HTTP_FORBIDDEN);
            }
        }

        // Ce point d'entrée sert aux formulaires patient, médecin, personnel
        // et établissement. Un compte d'administration ne doit jamais y ouvrir
        // de session : il passe uniquement par /api/auth/admin-login, dont le
        // domaine email est verrouillé. Le message reste générique pour ne pas
        // révéler le rôle du compte ; le code permet à l'interface d'orienter
        // la personne vers le portail adapté.
        if ($user->isPlatformAdmin()) {
            $user->registerFailedLogin();
            $this->securityAudit->log($user, 'login_admin_rejected', $request);
            $entityManager->flush();

            return new JsonResponse([
                'error' => 'Identifiants invalides.',
                'code' => 'admin_portal_required',
            ], Response::HTTP_UNAUTHORIZED);
        }

        $this->presence->setOnline($user);
        // Souhaits d'anniversaire automatiques du jour (idempotent) : ils
        // partent sans effort dès la connexion, comme un geste de la plateforme.
        try {
            $this->birthdays->sendTodaysWishesFor($user);
        } catch (\Throwable) {
        }
        $result = $this->sessionFactory->buildLoginResult($user, $request);
        $entityManager->flush();

        if (isset($result['mfaRequired'])) {
            return new JsonResponse($result);
        }

        $response = new JsonResponse([
            'token' => $result['token'],
            'user'  => $result['user'],
        ]);
        foreach ($result['cookies'] as $cookie) {
            $response->headers->setCookie($cookie);
        }

        return $response;
    }

    #[Route('/api/auth/refresh', name: 'api_auth_refresh', methods: ['POST'])]
    public function refresh(Request $request, JWTTokenManagerInterface $jwtManager, EntityManagerInterface $entityManager, SessionService $sessionService, SecurityAuditService $securityAudit): JsonResponse
    {
        $plainRefreshToken = $request->cookies->get('medisecours_refresh');
        if (!is_string($plainRefreshToken) || trim($plainRefreshToken) === '') {
            $response = new JsonResponse(null, Response::HTTP_NO_CONTENT);
            foreach ($sessionService->clearCookies() as $cookie) {
                $response->headers->setCookie($cookie);
            }

            return $response;
        }

        $current = $sessionService->findRefreshToken($plainRefreshToken);
        if ($current?->getRevokedAt()) {
            $sessionService->revokeFamily($current->getFamily());
            $securityAudit->log($current->getUser(), 'refresh_token_reuse_detected', $request);
            $entityManager->flush();
            $response = new JsonResponse(['error' => 'Session compromise détectée.'], Response::HTTP_UNAUTHORIZED);
            foreach ($sessionService->clearCookies() as $cookie) {
                $response->headers->setCookie($cookie);
            }
            return $response;
        }

        $user = $current?->getUser();
        if (
            !$current?->isUsable()
            || !$user
            || $user->isBanni()
            || !$user->isActif()
            || (!$user->isEmailVerified() && $user->getEmailVerificationToken() !== 'delivery_unavailable')
            || ($user instanceof Medecin && !$user->isEstValide())
        ) {
            $response = new JsonResponse(['error' => 'Session expirée.'], Response::HTTP_UNAUTHORIZED);
            foreach ($sessionService->clearCookies() as $cookie) {
                $response->headers->setCookie($cookie);
            }
            return $response;
        }

        $current->revoke();
        $refresh = $sessionService->createRefreshSession($user, $current->getFamily(), $sessionService->deviceFingerprint($current));
        $jwt = $jwtManager->create($user);
        $entityManager->flush();

        $response = new JsonResponse(['token' => $jwt, 'user' => $this->userSerializer->serialize($user)]);
        $response->headers->setCookie($sessionService->accessCookie($jwt));
        $response->headers->setCookie($refresh['cookie']);
        return $response;
    }

    #[Route('/api/auth/logout', name: 'api_auth_logout', methods: ['POST'])]
    public function logout(Request $request, EntityManagerInterface $entityManager, SessionService $sessionService, SecurityAuditService $securityAudit): JsonResponse
    {
        $current = $sessionService->findRefreshToken($request->cookies->get('medisecours_refresh'));
        if ($current) {
            $this->presence->setOffline($current->getUser());
            $securityAudit->log($current->getUser(), 'logout', $request);
            $sessionService->revokeFamily($current->getFamily());
            $entityManager->flush();
        }

        $response = new JsonResponse(['message' => 'Session fermée.']);
        foreach ($sessionService->clearCookies() as $cookie) {
            $response->headers->setCookie($cookie);
        }
        return $response;
    }

    /**
     * Inscription patient ou médecin.
     * Rate limit : 5 créations / heure / IP.
     */
    #[Route('/api/auth/register', name: 'api_auth_register', methods: ['POST'])]
    public function register(

        Request $request,
        UserPasswordHasherInterface $passwordHasher,
        EntityManagerInterface $entityManager,
        EmailVerificationService $emailVerificationService,
        IdentityDocumentStorage $identityDocumentStorage,
        PasswordHistoryService $passwordHistory,
        #[Autowire(service: 'limiter.auth_register')] RateLimiterFactory $registerLimiter
    ): JsonResponse {
        $limiter = $registerLimiter->create($request->getClientIp());
        if (!$limiter->consume(1)->isAccepted()) {
            return new JsonResponse(
                ['error' => 'Trop de créations de compte. Réessayez dans une heure.'],
                Response::HTTP_TOO_MANY_REQUESTS
            );
        }

        $data = str_starts_with((string) $request->headers->get('Content-Type'), 'multipart/form-data')
            ? $request->request->all()
            : json_decode($request->getContent(), true);

        if (!is_array($data) || !isset($data['email'], $data['password'])) {
            return new JsonResponse(['error' => 'Email et mot de passe obligatoires.'], Response::HTTP_BAD_REQUEST);
        }

        // Validation de l'email
        $email = strtolower(trim($data['email']));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            return new JsonResponse(['error' => 'Adresse email invalide.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        // Validation de la force du mot de passe (majuscule, minuscule, chiffre, caractère spécial, 8+ chars)
        $password = (string) $data['password'];
        if (!preg_match('/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,}$/', $password)) {
            return new JsonResponse([
                'error' => 'Le mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule, un chiffre et un caractère spécial.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $existingUser = $entityManager->getRepository(User::class)->findOneBy(['email' => $email]);
        if ($existingUser) {
            return new JsonResponse(['error' => 'Un compte existe déjà avec cet email.'], Response::HTTP_CONFLICT);
        }

        $type = $data['type'] ?? 'patient';
        $user = match ($type) {
            'medecin'       => new Medecin(),
            'etablissement' => new EtablissementManager(),
            default         => new Patient(),
        };

        $user->setEmail($email);
        $user->setPassword($passwordHasher->hashPassword($user, $password));

        if (isset($data['nom'])) {
            $user->setNom((string) $data['nom']);
        }
        if (isset($data['prenom'])) {
            $user->setPrenom((string) $data['prenom']);
        }
        if (isset($data['telephone'])) {
            $user->setTelephone((string) $data['telephone']);
        }
        if (isset($data['quartier'])) {
            $user->setQuartier((string) $data['quartier']);
        }
        $geography = $this->validateCameroonGeography($data);
        if ($geography === null) {
            return new JsonResponse([
                'error' => 'Sélectionnez une région, un département et un arrondissement cohérents du Cameroun.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }
        $user
            ->setRegion($geography['region'])
            ->setRegionCode($geography['regionCode'])
            ->setDepartement($geography['departement'])
            ->setDepartementCode($geography['departementCode'])
            ->setArrondissement($geography['arrondissement'])
            ->setArrondissementCode($geography['arrondissementCode'])
            ->setLatitude($geography['latitude'])
            ->setLongitude($geography['longitude']);

        if ($user instanceof Patient) {
            if (isset($data['groupeSanguin'])) {
                $user->setGroupeSanguin((string) $data['groupeSanguin']);
            }
            if (isset($data['allergies'])) {
                // allergies est JSON array - accepte string (legacy) ou array
                $allergies = $data['allergies'];
                if (is_string($allergies) && $allergies !== '') {
                    $allergies = array_map('trim', explode(',', $allergies));
                }
                $user->setAllergies(is_array($allergies) ? $allergies : []);
            }
            if (isset($data['contactsUrgence'])) {
                // contactsUrgence est JSON array - accepte string (legacy) ou array
                $contacts = $data['contactsUrgence'];
                if (is_string($contacts) && $contacts !== '') {
                    $contacts = [['nom' => $contacts, 'telephone' => '', 'lien' => '']];
                }
                $user->setContactsUrgence(is_array($contacts) ? $contacts : []);
            }
            // Déclaration de grossesse à l'inscription : ouvre l'accès aux
            // modules « Ma grossesse » / « Vaccination enfant ».
            if (array_key_exists('grossesseDeclaree', $data)) {
                $user->setGrossesseDeclaree(filter_var($data['grossesseDeclaree'], FILTER_VALIDATE_BOOLEAN));
            }
            if (isset($data['grossesseDeclareeDdr']) && is_string($data['grossesseDeclareeDdr']) && trim($data['grossesseDeclareeDdr']) !== '') {
                $ddrParsing = \DateTimeImmutable::createFromFormat('!Y-m-d', trim($data['grossesseDeclareeDdr']));
                if ($ddrParsing instanceof \DateTimeImmutable) {
                    $user->setGrossesseDeclareeDdr($ddrParsing);
                    $user->setGrossesseDeclaree(true);
                }
            }
            if (!$user->getGrossesseDeclaree()) {
                $user->setGrossesseDeclareeDdr(null);
            }
        }

        if ($user instanceof EtablissementManager) {
            $fonction = trim((string) ($data['fonction'] ?? ''));
            if ($fonction !== '') {
                $user->setFonction($fonction);
            }
        }

        // Rattachement éventuel du médecin à un établissement (affiliation).
        $affiliationRequest = null;

        if ($user instanceof Medecin) {
            $specialite = trim((string) ($data['specialite'] ?? ''));
            $numeroOrdre = trim((string) ($data['numeroOrdre'] ?? ''));
            $typePieceIdentite = strtoupper(trim((string) ($data['typePieceIdentite'] ?? '')));
            $pieceIdentite = $request->files->get('pieceIdentite');
            $pieceIdentiteVerso = $request->files->get('pieceIdentiteVerso');
            $photoVerification = $request->files->get('photoVerification');

            if ($specialite === '' || $numeroOrdre === '') {
                return new JsonResponse([
                    'error' => 'La spécialité et le numéro d’ordre sont obligatoires pour un médecin.',
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }
            if (!in_array($typePieceIdentite, ['CNI', 'PASSPORT'], true)) {
                return new JsonResponse([
                    'error' => 'Choisissez une pièce d’identité valide : CNI ou passeport.',
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }
            if (!$pieceIdentite instanceof UploadedFile || !$photoVerification instanceof UploadedFile) {
                return new JsonResponse([
                    'error' => 'La pièce d’identité et la photo récente du médecin sont obligatoires.',
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }
            if ($typePieceIdentite === 'CNI' && !$pieceIdentiteVerso instanceof UploadedFile) {
                return new JsonResponse([
                    'error' => 'Les photos recto et verso de la CNI sont obligatoires.',
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            $user
                ->setSpecialite($specialite)
                ->setNumeroOrdre($numeroOrdre)
                ->setTypePieceIdentite($typePieceIdentite);

            try {
                $user
                    ->setPieceIdentite($identityDocumentStorage->createIdentityDocument($pieceIdentite, $user))
                    ->setPhotoVerificationIdentite($identityDocumentStorage->createVerificationPhoto($photoVerification, $user));
                if ($pieceIdentiteVerso instanceof UploadedFile) {
                    $user->setPieceIdentiteVerso(
                        $identityDocumentStorage->createIdentityDocument($pieceIdentiteVerso, $user)
                    );
                }
            } catch (UnprocessableEntityHttpException $exception) {
                return new JsonResponse(
                    ['error' => $exception->getMessage()],
                    Response::HTTP_UNPROCESSABLE_ENTITY
                );
            }

            // Rattachement optionnel à un établissement existant :
            // crée une affiliation EN_ATTENTE validée ensuite par le manager.
            $affiliationCentreId = filter_var($data['etablissementId'] ?? null, FILTER_VALIDATE_INT, [
                'options' => ['min_range' => 1],
            ]);
            if ($affiliationCentreId !== false && $affiliationCentreId !== null) {
                $affiliationCentre = $entityManager->getRepository(CentreDeSante::class)->find($affiliationCentreId);
                if (!$affiliationCentre instanceof CentreDeSante) {
                    return new JsonResponse([
                        'error' => 'L’établissement sélectionné n’existe plus. Relancez la recherche.',
                    ], Response::HTTP_UNPROCESSABLE_ENTITY);
                }
                $affiliationRequest = $affiliationCentre;
            }
        }

        $centre = null;
        $logoMedia = null;
        $claimExistingCentre = false;
        if ($user instanceof EtablissementManager) {
            $centreId = filter_var($data['etablissementId'] ?? null, FILTER_VALIDATE_INT, [
                'options' => ['min_range' => 1],
            ]);
            $manual = $data['etablissementManuel'] ?? null;

            if ($centreId !== false && $centreId !== null) {
                $centre = $entityManager->getRepository(CentreDeSante::class)->find($centreId);
                if (!$centre instanceof CentreDeSante) {
                    return new JsonResponse([
                        'error' => 'L’établissement sélectionné n’existe plus. Relancez la recherche.',
                    ], Response::HTTP_UNPROCESSABLE_ENTITY);
                }
                $user->setEtablissementNom($centre->getNom());
                $claimExistingCentre = true;
            } elseif (is_array($manual)) {
                $manualName = trim((string) ($manual['nom'] ?? ''));
                $manualType = trim((string) ($manual['type'] ?? ''));
                $manualAddress = trim((string) ($manual['adresse'] ?? ''));
                $manualCity = trim((string) ($manual['ville'] ?? ''));
                $manualRegion = trim((string) ($manual['region'] ?? ''));
                $manualGeography = $this->validateCameroonGeography($manual);
                if ($manualGeography === null) {
                    return new JsonResponse([
                        'error' => 'La région, le département et l’arrondissement de l’établissement sont incohérents.',
                    ], Response::HTTP_UNPROCESSABLE_ENTITY);
                }
                $latitude = $manual['latitude'] ?? null;
                $longitude = $manual['longitude'] ?? null;
                if ($latitude !== null || $longitude !== null) {
                    if (!is_numeric($latitude) || !is_numeric($longitude)
                        || !is_finite((float) $latitude) || !is_finite((float) $longitude)
                        || (float) $latitude < 1.5 || (float) $latitude > 13.5
                        || (float) $longitude < 8.0 || (float) $longitude > 16.5) {
                        return new JsonResponse([
                            'error' => 'La position choisie doit se trouver au Cameroun.',
                        ], Response::HTTP_UNPROCESSABLE_ENTITY);
                    }
                }
                $allowedTypes = [
                    'hopital_general',
                    'hopital_central',
                    'hopital_regional',
                    'hopital_de_district',
                    'hopital',
                    'chu',
                    'cma',
                    'dispensaire',
                    'csi',
                    'clinique_privee',
                    'polyclinique',
                    'cabinet_medical',
                    'centre_de_sante',
                    'pharmacie',
                    'laboratoire',
                    'centre_specialise',
                ];
                $allowedRegions = [
                    'Adamaoua', 'Centre', 'Est', 'Extrême-Nord', 'Littoral',
                    'Nord', 'Nord-Ouest', 'Ouest', 'Sud', 'Sud-Ouest',
                ];

                if (
                    mb_strlen($manualName) < 2
                    || mb_strlen($manualAddress) < 5
                    || mb_strlen($manualCity) < 2
                    || !in_array($manualType, $allowedTypes, true)
                    || !in_array($manualRegion, $allowedRegions, true)
                ) {
                    return new JsonResponse([
                        'error' => 'Les informations de l’établissement ajouté manuellement sont incomplètes ou invalides.',
                    ], Response::HTTP_UNPROCESSABLE_ENTITY);
                }

                $centre = (new CentreDeSante())
                    ->setNom(mb_substr($manualName, 0, 255))
                    ->setType($manualType)
                    ->setAdresse(mb_substr($manualAddress, 0, 255))
                    ->setVille(mb_substr($manualCity, 0, 100))
                    ->setRegion($manualGeography['region'])
                    ->setRegionCode($manualGeography['regionCode'])
                    ->setDepartement($manualGeography['departement'])
                    ->setDepartementCode($manualGeography['departementCode'])
                    ->setArrondissement($manualGeography['arrondissement'])
                    ->setArrondissementCode($manualGeography['arrondissementCode'])
                    ->setLatitude($latitude === null ? null : (float) $latitude)
                    ->setLongitude($longitude === null ? null : (float) $longitude)
                    ->setTelephone($user->getTelephone())
                    ->setHoraires('Horaires à confirmer auprès de l’établissement')
                    ->setSpecialites([])
                    ->setServices([])
                    ->setStatut('prive')
                    ->setVerificationStatut('EN_COURS')
                    ->setSource('manuel')
                    ->setEstActif(true)
                    ->setUrgences24h(false);
                $user->setEtablissementNom($centre->getNom());

                // Logo détouré côté navigateur : le PNG transparent est validé
                // puis stocké comme média de la plateforme, exactement comme un
                // logo ajouté plus tard depuis l'espace établissement.
                $logoDataUrl = trim((string) ($manual['logoDataUrl'] ?? ''));
                if ($logoDataUrl !== '') {
                    if (strlen($logoDataUrl) > 3_500_000
                        || !preg_match('#^data:image/(png|webp|jpeg);base64,([A-Za-z0-9+/]+={0,2})$#', $logoDataUrl, $matches)) {
                        return new JsonResponse([
                            'error' => 'Le logo transmis est invalide. Utilisez un PNG, un JPEG ou un WebP.',
                        ], Response::HTTP_UNPROCESSABLE_ENTITY);
                    }

                    $binary = base64_decode($matches[2], true);
                    if ($binary === false || $binary === '' || strlen($binary) > 3 * 1024 * 1024) {
                        return new JsonResponse([
                            'error' => 'Le logo doit peser moins de 3 Mo.',
                        ], Response::HTTP_UNPROCESSABLE_ENTITY);
                    }

                    $imageInfo = @getimagesizefromstring($binary);
                    $detectedMimeType = $imageInfo === false
                        ? ''
                        : image_type_to_mime_type((int) $imageInfo[2]);
                    $expectedMimeType = $matches[1] === 'jpeg' ? 'image/jpeg' : 'image/'.$matches[1];

                    if ($imageInfo === false
                        || $detectedMimeType !== $expectedMimeType
                        || !in_array($detectedMimeType, ['image/png', 'image/webp', 'image/jpeg'], true)) {
                        return new JsonResponse([
                            'error' => 'Le contenu du logo ne correspond pas à son format.',
                        ], Response::HTTP_UNPROCESSABLE_ENTITY);
                    }

                    [$logoWidth, $logoHeight] = $imageInfo;
                    if ($logoWidth < 1
                        || $logoHeight < 1
                        || $logoWidth > 2000
                        || $logoHeight > 2000
                        || ($logoWidth * $logoHeight) > 4_000_000) {
                        return new JsonResponse([
                            'error' => 'Le logo dépasse la limite de 2000 px ou 4 mégapixels.',
                        ], Response::HTTP_UNPROCESSABLE_ENTITY);
                    }

                    $logoExtension = match ($detectedMimeType) {
                        'image/png' => 'png',
                        'image/webp' => 'webp',
                        default => 'jpg',
                    };
                    $logoMedia = (new MediaObject())
                        ->setFilePath(bin2hex(random_bytes(20)).'.'.$logoExtension)
                        ->setOriginalName('logo-etablissement.'.$logoExtension)
                        ->setMimeType($detectedMimeType)
                        ->setSize(strlen($binary))
                        ->setData($binary)
                        ->setUploadedBy($user)
                        ->setIsPublic(true)
                        ->setPurpose(MediaObject::PURPOSE_GENERAL);
                }
            } else {
                return new JsonResponse([
                    'error' => 'Sélectionnez un établissement existant ou ajoutez-le manuellement.',
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }
        }

        $connection = $entityManager->getConnection();
        $connection->beginTransaction();
        try {
            $entityManager->persist($user);
            if ($logoMedia instanceof MediaObject) {
                $entityManager->persist($logoMedia);
            }
            if ($centre instanceof CentreDeSante) {
                $entityManager->persist($centre);

                $membership = (new EtablissementEquipe())
                    ->setEtablissement($centre)
                    ->setUser($user)
                    ->setRole('DIRECTEUR')
                    // Une revendication d'un centre existant reste en attente :
                    // seul l'administration (ou un directeur en place) peut l'activer.
                    ->setStatut($claimExistingCentre ? 'INVITE' : 'ACTIF')
                    ->setInvitePar($user)
                    ->setUpdatedAt(new \DateTimeImmutable());
                $entityManager->persist($membership);
            }
            if ($user instanceof Medecin && $affiliationRequest instanceof CentreDeSante) {
                $entityManager->persist(
                    (new AffiliationMedecin())
                        ->setMedecin($user)
                        ->setEtablissement($affiliationRequest)
                        ->setFonction($user->getSpecialite())
                        ->setStatut('EN_ATTENTE')
                        ->setCreatedBy($user)
                        ->setUpdatedAt(new \DateTimeImmutable())
                );
            }
            $entityManager->flush();
            if ($logoMedia instanceof MediaObject && $centre instanceof CentreDeSante) {
                $centre->setLogoUrl($logoMedia->getContentUrl());
                $entityManager->flush();
            }
            $connection->commit();
        } catch (\Throwable) {
            if ($connection->isTransactionActive()) {
                $connection->rollBack();
            }

            return new JsonResponse([
                'error' => 'Impossible de finaliser l’inscription pour le moment.',
            ], Response::HTTP_SERVICE_UNAVAILABLE);
        }

        // Envoyer l'email de vérification (non bloquant si le mailer est indisponible ;
        // bypass automatique - compte marqué vérifié - si le service email est désactivé)
        try {
            $emailVerificationService->sendVerificationEmail($user);
        } catch (\Throwable) {
            // L'email ne bloque pas l'inscription - sera renvoyé sur demande
        }
        if ($user instanceof Medecin) {
            try {
                $emailVerificationService->notifyAdminsPendingValidationEmail('medecin', trim(($user->getPrenom() ?? '') . ' ' . ($user->getNom() ?? '')), (string) $user->getEmail());
            } catch (\Throwable) {
                // L'email ne bloque pas l'inscription.
            }
        }
        if ($user instanceof Medecin && $affiliationRequest instanceof CentreDeSante) {
            try {
                $managers = $entityManager->getRepository(EtablissementEquipe::class)->createQueryBuilder('e')
                    ->join('e.user', 'u')
                    ->addSelect('u')
                    ->where('e.etablissement = :centre')
                    ->setParameter('centre', $affiliationRequest)
                    ->andWhere('e.statut = :statut')
                    ->setParameter('statut', 'ACTIF')
                    ->andWhere('e.role IN (:roles)')
                    ->setParameter('roles', ['DIRECTEUR', 'GESTIONNAIRE'])
                    ->setMaxResults(20)
                    ->getQuery()
                    ->getResult();
                $fullName = trim(($user->getPrenom() ?? '') . ' ' . ($user->getNom() ?? ''));
                $specialite = trim((string) ($user->getSpecialite() ?? 'Médecine générale'));
                foreach ($managers as $membership) {
                    $manager = $membership->getUser();
                    if ($manager instanceof User) {
                        $emailVerificationService->notifyAffiliationRequestEmail($manager, $fullName !== '' ? $fullName : 'Un médecin', $specialite, (string) $affiliationRequest->getNom(), $affiliationRequest);
                    }
                }
            } catch (\Throwable) {
                // L'email ne bloque pas l'inscription.
            }
        }
        $entityManager->flush();
        try {
            $passwordHistory->record($user, (string) $user->getPassword());
        } catch (\Throwable) {
            // L'historique ne doit jamais faire échouer une inscription
        }

        $verified = $user->isEmailVerified();

        return new JsonResponse([
            'message'       => $verified
                ? 'Compte créé avec succès. Vous pouvez vous connecter.'
                : 'Compte créé avec succès. Un email de confirmation vous a été envoyé.',
            'user'          => $this->userSerializer->serialize($user),
            'emailVerified' => $verified,
        ], Response::HTTP_CREATED);
    }

    /**
     * @return array{
     *   region: string, regionCode: string, departement: string, departementCode: string,
     *   arrondissement: string, arrondissementCode: string, latitude: ?float, longitude: ?float
     * }|null
     */
    private function validateCameroonGeography(array $data): ?array
    {
        $path = dirname(__DIR__) . '/Data/cameroon-administrative-divisions.json';
        $reference = json_decode((string) @file_get_contents($path), true);
        if (!is_array($reference)) {
            return null;
        }

        $regionCode = trim((string) ($data['regionCode'] ?? ''));
        $departementCode = trim((string) ($data['departementCode'] ?? ''));
        $arrondissementCode = trim((string) ($data['arrondissementCode'] ?? ''));
        $regions = array_column($reference['regions'] ?? [], null, 'id');
        $departments = array_column($reference['departments'] ?? [], null, 'id');
        $arrondissements = array_column($reference['arrondissements'] ?? [], null, 'id');
        $region = $regions[$regionCode] ?? null;
        $department = $departments[$departementCode] ?? null;
        $arrondissement = $arrondissements[$arrondissementCode] ?? null;

        if (!is_array($region)
            || !is_array($department)
            || !is_array($arrondissement)
            || ($department['regionId'] ?? null) !== $regionCode
            || ($arrondissement['regionId'] ?? null) !== $regionCode
            || ($arrondissement['departmentId'] ?? null) !== $departementCode) {
            return null;
        }

        $latitude = $data['latitude'] ?? null;
        $longitude = $data['longitude'] ?? null;
        if ($latitude === '' && $longitude === '') {
            $latitude = null;
            $longitude = null;
        }
        if ($latitude !== null || $longitude !== null) {
            if (!is_numeric($latitude) || !is_numeric($longitude)
                || !is_finite((float) $latitude) || !is_finite((float) $longitude)
                || (float) $latitude < 1.5 || (float) $latitude > 13.5
                || (float) $longitude < 8.0 || (float) $longitude > 16.5) {
                return null;
            }
        }

        return [
            'region' => (string) $region['nameLocal'],
            'regionCode' => $regionCode,
            'departement' => (string) $department['nameLocal'],
            'departementCode' => $departementCode,
            'arrondissement' => (string) $arrondissement['nameLocal'],
            'arrondissementCode' => $arrondissementCode,
            'latitude' => $latitude === null ? null : (float) $latitude,
            'longitude' => $longitude === null ? null : (float) $longitude,
        ];
    }

    /**
     * Vérification de l'email via le token reçu par email.
     * GET /api/auth/verify-email?token=xxxxx
     */
    
    #[Route('/api/auth/verify-email', name: 'api_auth_verify_email', methods: ['GET'])]
    public function verifyEmail(
        Request $request,
        EntityManagerInterface $entityManager,
        JWTTokenManagerInterface $jwtManager
    ): JsonResponse {
        $token = $request->query->get('token');

        if (!$token || !is_string($token)) {
            return new JsonResponse(['error' => 'Token manquant.'], Response::HTTP_BAD_REQUEST);
        }

        $user = $entityManager->getRepository(User::class)->findOneBy([
            'emailVerificationToken' => hash('sha256', $token),
        ]);

        if (
            !$user
            || !$user->getEmailVerificationTokenExpiresAt()
            || $user->getEmailVerificationTokenExpiresAt() <= new \DateTimeImmutable()
        ) {
            return new JsonResponse(['error' => 'Token invalide ou expiré.'], Response::HTTP_NOT_FOUND);
        }

        $user->setEmailVerified(true);
        $user->setEmailVerificationToken(null);
        $user->setEmailVerificationTokenExpiresAt(null);
        $entityManager->flush();

        return new JsonResponse([
            'message' => 'Email vérifié avec succès.',
            'user'    => $this->userSerializer->serialize($user),
        ]);
    }

    /**
     * Demande de réinitialisation du mot de passe.
     * POST /api/auth/forgot-password
     * Body: { "email": "..." }
     * Rate limit : 3 demandes / heure / IP.
     */
    #[Route('/api/auth/forgot-password', name: 'api_auth_forgot_password', methods: ['POST'])]
    public function forgotPassword(
        Request $request,
        EntityManagerInterface $entityManager,
        EmailVerificationService $emailVerificationService,
        #[Autowire(service: 'limiter.password_reset')] RateLimiterFactory $resetLimiter
    ): JsonResponse {
        $limiter = $resetLimiter->create($request->getClientIp());
        if (!$limiter->consume(1)->isAccepted()) {
            return new JsonResponse(
                ['error' => 'Trop de demandes. Réessayez dans une heure.'],
                Response::HTTP_TOO_MANY_REQUESTS
            );
        }

        $data = json_decode($request->getContent(), true);

        if (!is_array($data) || !isset($data['email'])) {
            return new JsonResponse(['error' => 'Email obligatoire.'], Response::HTTP_BAD_REQUEST);
        }

        $user = $entityManager->getRepository(User::class)->findOneBy([
            'email' => strtolower(trim($data['email'])),
        ]);

        // Réponse identique que l'email existe ou non (anti-énumération)
        if ($user) {
            try {
                $emailVerificationService->sendPasswordResetEmail($user);
                $entityManager->flush();
            } catch (\Throwable) {
                // Silencieux - log géré dans le service
            }
        }

        return new JsonResponse([
            'message' => 'Si cet email existe, un lien de réinitialisation vous a été envoyé.',
        ]);
    }

    #[Route('/api/auth/resend-verification', name: 'api_auth_resend_verification', methods: ['POST'])]
    public function resendVerification(
        Request $request,
        EntityManagerInterface $entityManager,
        EmailVerificationService $emailVerificationService,
        #[Autowire(service: 'limiter.password_reset')] RateLimiterFactory $resetLimiter
    ): JsonResponse {
        if (!$resetLimiter->create($request->getClientIp())->consume(1)->isAccepted()) {
            return new JsonResponse(
                ['error' => 'Trop de demandes. Réessayez dans une heure.'],
                Response::HTTP_TOO_MANY_REQUESTS
            );
        }

        $data = json_decode($request->getContent(), true);
        $email = is_array($data) ? strtolower(trim((string) ($data['email'] ?? ''))) : '';
        if ($email !== '') {
            $user = $entityManager->getRepository(User::class)->findOneBy(['email' => $email]);
            if ($user instanceof User && !$user->isEmailVerified()) {
                try {
                    $emailVerificationService->sendVerificationEmail($user);
                    $entityManager->flush();
                } catch (\Throwable) {
                    // Réponse volontairement identique afin de ne pas révéler l'existence du compte.
                }
            }
        }

        return new JsonResponse([
            'message' => 'Si ce compte existe et nécessite une confirmation, un nouvel email a été envoyé.',
        ]);
    }

    /**
     * Réinitialisation effective du mot de passe via token.
     * POST /api/auth/reset-password
     * Body: { "token": "...", "password": "..." }
     */
    #[Route('/api/auth/reset-password', name: 'api_auth_reset_password', methods: ['POST'])]
    public function resetPassword(
        Request $request,
        EntityManagerInterface $entityManager,
        UserPasswordHasherInterface $passwordHasher,
        SessionService $sessionService,
        PasswordHistoryService $passwordHistory
    ): JsonResponse {
        $data = json_decode($request->getContent(), true);

        if (!is_array($data) || !isset($data['token'], $data['password'])) {
            return new JsonResponse(['error' => 'Token et nouveau mot de passe obligatoires.'], Response::HTTP_BAD_REQUEST);
        }

        $user = $entityManager->getRepository(User::class)->findOneBy([
            'passwordResetToken' => hash('sha256', (string) $data['token']),
        ]);

        if (!$user) {
            return new JsonResponse(['error' => 'Token invalide.'], Response::HTTP_NOT_FOUND);
        }

        // Vérifier l'expiration (1h)
        if (
            !$user->getPasswordResetTokenExpiresAt()
            || $user->getPasswordResetTokenExpiresAt() < new \DateTimeImmutable()
        ) {
            return new JsonResponse(['error' => 'Ce lien de réinitialisation a expiré. Faites une nouvelle demande.'], Response::HTTP_GONE);
        }

        $newPassword = (string) $data['password'];
        if (!preg_match('/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,}$/', $newPassword)) {
            return new JsonResponse([
                'error' => 'Le mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule, un chiffre et un caractère spécial.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if ($passwordHistory->isReused($user, $newPassword)) {
            return new JsonResponse([
                'error' => 'Vous avez récemment utilisé ce mot de passe. Choisissez-en un autre.',
                'code' => 'password_reused',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $user->setPassword($passwordHasher->hashPassword($user, $newPassword));
        $passwordHistory->record($user, (string) $user->getPassword());
        $user->setPasswordResetToken(null);
        $user->setPasswordResetTokenExpiresAt(null);
        $sessionService->revokeUserSessions($user);
        $this->securityAudit->log($user, 'password_reset_completed', $request);
        $entityManager->flush();

        return new JsonResponse(['message' => 'Mot de passe réinitialisé avec succès.']);
    }

    #[Route('/api/auth/change-password', name: 'api_auth_change_password', methods: ['POST'])]
    public function changePassword(
        Request $request,
        EntityManagerInterface $entityManager,
        UserPasswordHasherInterface $passwordHasher,
        SessionService $sessionService,
        MfaVerificationService $mfaVerification,
        PasswordHistoryService $passwordHistory,
        #[Autowire(service: 'limiter.account_sensitive')] RateLimiterFactory $sensitiveLimiter
    ): JsonResponse {
        if (!$sensitiveLimiter->create($request->getClientIp())->consume(1)->isAccepted()) {
            return new JsonResponse(['error' => 'Trop de tentatives. Réessayez plus tard.'], Response::HTTP_TOO_MANY_REQUESTS);
        }

        $user = $this->getUser();
        if (!$user instanceof User) {
            return new JsonResponse(['error' => 'Authentification requise.'], Response::HTTP_UNAUTHORIZED);
        }

        $data = json_decode($request->getContent(), true);
        if (!is_array($data) || !isset($data['currentPassword'], $data['newPassword'])) {
            return new JsonResponse([
                'error' => 'Mot de passe actuel et nouveau mot de passe obligatoires.',
            ], Response::HTTP_BAD_REQUEST);
        }
        if (!$passwordHasher->isPasswordValid($user, (string) $data['currentPassword'])) {
            $this->securityAudit->log($user, 'password_change_failed', $request);
            return new JsonResponse(['error' => 'Mot de passe actuel incorrect.'], Response::HTTP_UNAUTHORIZED);
        }

        // Double authentification exigée pour cette action sensible si le compte l'impose.
        $mfaError = $this->requireStepUp($user, is_array($data) ? ($data['mfaCode'] ?? null) : null, $request, $mfaVerification);
        if ($mfaError !== null) {
            return $mfaError;
        }

        $newPassword = (string) $data['newPassword'];
        if (!preg_match('/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,}$/', $newPassword)) {
            return new JsonResponse([
                'error' => 'Le nouveau mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule, un chiffre et un caractère spécial.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }
        if ($passwordHasher->isPasswordValid($user, $newPassword)) {
            return new JsonResponse([
                'error' => 'Le nouveau mot de passe doit être différent du mot de passe actuel.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }
        if ($passwordHistory->isReused($user, $newPassword)) {
            return new JsonResponse([
                'error' => 'Vous avez récemment utilisé ce mot de passe. Choisissez-en un autre.',
                'code' => 'password_reused',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $user->setPassword($passwordHasher->hashPassword($user, $newPassword));
        $passwordHistory->record($user, (string) $user->getPassword());
        $sessionService->revokeUserSessions($user);
        $this->securityAudit->log($user, 'password_changed', $request);
        try {
            $this->securityMailer->notifyPasswordChanged($user);
        } catch (\Throwable) {
            // L'alerte ne doit jamais bloquer la réponse.
        }
        $entityManager->flush();

        $response = new JsonResponse(['message' => 'Mot de passe modifié. Reconnectez-vous.']);
        foreach ($sessionService->clearCookies() as $cookie) {
            $response->headers->setCookie($cookie);
        }

        return $response;
    }

    #[Route('/api/auth/change-email', name: 'api_auth_change_email', methods: ['POST'])]
    public function changeEmail(
        Request $request,
        EntityManagerInterface $entityManager,
        UserPasswordHasherInterface $passwordHasher,
        EmailVerificationService $emailVerificationService,
        SessionService $sessionService,
        MfaVerificationService $mfaVerification,
        #[Autowire(service: 'limiter.account_sensitive')] RateLimiterFactory $sensitiveLimiter
    ): JsonResponse {
        if (!$sensitiveLimiter->create($request->getClientIp())->consume(1)->isAccepted()) {
            return new JsonResponse(['error' => 'Trop de tentatives. Réessayez plus tard.'], Response::HTTP_TOO_MANY_REQUESTS);
        }

        $user = $this->getUser();
        if (!$user instanceof User) {
            return new JsonResponse(['error' => 'Authentification requise.'], Response::HTTP_UNAUTHORIZED);
        }

        $data = json_decode($request->getContent(), true);
        if (!is_array($data) || !isset($data['currentPassword'], $data['email'])) {
            return new JsonResponse([
                'error' => 'Mot de passe actuel et nouvelle adresse email obligatoires.',
            ], Response::HTTP_BAD_REQUEST);
        }
        if (!$passwordHasher->isPasswordValid($user, (string) $data['currentPassword'])) {
            $this->securityAudit->log($user, 'email_change_failed', $request);
            return new JsonResponse(['error' => 'Mot de passe actuel incorrect.'], Response::HTTP_UNAUTHORIZED);
        }

        // Double authentification exigée pour cette action sensible si le compte l'impose.
        $mfaError = $this->requireStepUp($user, $data['mfaCode'] ?? null, $request, $mfaVerification);
        if ($mfaError !== null) {
            return $mfaError;
        }

        $email = strtolower(trim((string) $data['email']));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            return new JsonResponse(['error' => 'Adresse email invalide.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }
        $existing = $entityManager->getRepository(User::class)->findOneBy(['email' => $email]);
        if ($existing && $existing !== $user) {
            return new JsonResponse(['error' => 'Cette adresse email est déjà utilisée.'], Response::HTTP_CONFLICT);
        }
        if ($email === $user->getEmail()) {
            return new JsonResponse(['error' => 'Cette adresse est déjà celle de votre compte.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $this->securityAudit->log($user, 'email_changed', $request, ['previousEmail' => $user->getEmail()]);
        $user->setEmail($email);
        $user->setEmailVerified(false);
        try {
            $emailVerificationService->sendVerificationEmail($user);
        } catch (\Throwable) {
            // Le jeton reste enregistré afin qu'un renvoi puisse être effectué.
        }
        $sessionService->revokeUserSessions($user);
        $entityManager->flush();

        $response = new JsonResponse([
            'message' => 'Adresse email modifiée. Confirmez la nouvelle adresse avant de vous reconnecter.',
        ]);
        foreach ($sessionService->clearCookies() as $cookie) {
            $response->headers->setCookie($cookie);
        }

        return $response;
    }

    /**
     * Applique l'exigence de double authentification pour les actions sensibles.
     * Retourne une réponse d'erreur si la vérification échoue, null sinon.
     */
    private function requireStepUp(User $user, mixed $mfaCode, Request $request, MfaVerificationService $mfaVerification): ?JsonResponse
    {
        $settings = $mfaVerification->settingsFor($user);
        $mfaActive = $mfaVerification->isEnabled($user);
        $code = is_string($mfaCode) ? trim($mfaCode) : '';

        // Pas de second facteur configuré : l'action reste possible (rien à vérifier).
        if (!$mfaActive) {
            return null;
        }

        if (!$settings->isRequireMfaForSensitive() && $code === '') {
            return null; // MFA facultatif pour cette action : rien d'exigé
        }

        if ($code === '') {
            return new JsonResponse([
                'error' => 'Entrez le code de double authentification pour confirmer cette action.',
                'code' => 'mfa_required',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $totp = $mfaVerification->verifyTotp($user, $code);
        if ($totp['ok']) {
            $this->securityAudit->log($user, 'step_up_totp', $request);

            return null;
        }
        if ($mfaVerification->verifyRecoveryCode($user, $code)) {
            $this->securityAudit->log($user, 'step_up_recovery_code', $request);

            return null;
        }

        $this->securityAudit->log($user, 'step_up_failed', $request);

        return new JsonResponse([
            'error' => 'Code de double authentification incorrect ou déjà utilisé.',
            'code' => 'mfa_failed',
        ], Response::HTTP_UNPROCESSABLE_ENTITY);
    }
}
