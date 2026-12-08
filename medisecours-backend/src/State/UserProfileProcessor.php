<?php

declare(strict_types=1);

namespace App\State;

use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProcessorInterface;
use App\Entity\Medecin;
use App\Entity\PersonnelSante;
use App\Entity\User;
use App\Service\SystemMessageService;
use App\Service\WebSocketNotifier;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\RequestStack;
use Symfony\Component\HttpKernel\Exception\UnprocessableEntityHttpException;

class UserProfileProcessor implements ProcessorInterface
{
    public function __construct(
        #[Autowire(service: 'api_platform.doctrine.orm.state.persist_processor')]
        private readonly ProcessorInterface $persistProcessor,
        private readonly WebSocketNotifier $wsNotifier,
        private readonly EntityManagerInterface $em,
        private readonly RequestStack $requestStack,
        private readonly SystemMessageService $systemMessages,
    ) {
    }

    public function process(mixed $data, Operation $operation, array $uriVariables = [], array $context = []): mixed
    {
        $oldPhoto = null;
        $oldPhone = null;
        if ($data instanceof User) {
            $original = $this->em->getUnitOfWork()->getOriginalEntityData($data);
            $oldPhoto = $original['photoProfil'] ?? $data->getPhotoProfil();
            $oldPhone = $original['telephone'] ?? null;
            $requestData = json_decode($this->requestStack->getCurrentRequest()?->getContent() ?? '', true);

            if (is_array($requestData) && array_key_exists('password', $requestData)) {
                throw new UnprocessableEntityHttpException(
                    'Utilisez la route sécurisée de changement de mot de passe.'
                );
            }

            if (
                is_array($requestData)
                && array_key_exists('email', $requestData)
                && isset($original['email'])
                && strtolower(trim((string) $requestData['email'])) !== $original['email']
            ) {
                throw new UnprocessableEntityHttpException(
                    'Utilisez la route sécurisée de changement d’adresse email.'
                );
            }

            if (
                $data instanceof Medecin
                && is_array($requestData)
                && array_key_exists('disponibilites', $requestData)
            ) {
                $data->setDisponibilites($this->normalizeDisponibilites($requestData['disponibilites']));
            }

            // Un changement de métier réinitialise la validation : les pièces
            // fournies pour l'ancien type ne couvrent pas le nouveau.
            if (
                $data instanceof PersonnelSante
                && is_array($requestData)
                && array_key_exists('typePersonnel', $requestData)
                && ($original['typePersonnel'] ?? null) !== $data->getTypePersonnel()
            ) {
                $data->setStatutValidation(PersonnelSante::VALIDATION_EN_ATTENTE)
                    ->setValidationMotif(null)
                    ->setValidatedBy(null)
                    ->setValidatedAt(null)
                    ->setVerificationOrdreStatut(PersonnelSante::ORDRE_NON_VERIFIE)
                    ->setVerificationOrdreReference(null)
                    ->setVerificationOrdrePar(null)
                    ->setVerificationOrdreAt(null);
            }

            if (is_array($requestData) && (
                array_key_exists('regionCode', $requestData)
                || array_key_exists('departementCode', $requestData)
                || array_key_exists('arrondissementCode', $requestData)
                || array_key_exists('latitude', $requestData)
                || array_key_exists('longitude', $requestData)
            )) {
                $regionCode = trim((string) ($requestData['regionCode'] ?? ''));
                $departementCode = trim((string) ($requestData['departementCode'] ?? ''));
                $arrondissementCode = trim((string) ($requestData['arrondissementCode'] ?? ''));
                $codesFournis = count(array_filter([$regionCode, $departementCode, $arrondissementCode], static fn (string $code): bool => $code !== ''));

                // Coordonnées : validées indépendamment des codes.
                [$latitude, $longitude] = $this->validateCameroonCoordinates($requestData);

                if ($codesFournis === 3) {
                    // Trio complet : il doit être cohérent avec le référentiel.
                    [$geography, $geographyError] = $this->resolveCameroonGeography($requestData, $latitude, $longitude);
                    if ($geography === null) {
                        throw new UnprocessableEntityHttpException(
                            $geographyError ?? 'La région, le département et l’arrondissement doivent être cohérents.'
                        );
                    }
                    $data
                        ->setRegion($geography['region'])
                        ->setRegionCode($geography['regionCode'])
                        ->setDepartement($geography['departement'])
                        ->setDepartementCode($geography['departementCode'])
                        ->setArrondissement($geography['arrondissement'])
                        ->setArrondissementCode($geography['arrondissementCode'])
                        ->setLatitude($geography['latitude'])
                        ->setLongitude($geography['longitude']);
                } elseif ($latitude !== null && $longitude !== null) {
                    // Trio incomplet ou absent : ne JAMAIS bloquer la
                    // sauvegarde du profil - on conserve les codes stockés
                    // et on applique seulement des coordonnées valides.
                    $data->setLatitude($latitude)->setLongitude($longitude);
                }
            }
        }

        $result = $this->persistProcessor->process($data, $operation, $uriVariables, $context);

        // Changement de numéro : bulle système dans les groupes et discussions
        // directes de l'utilisateur, comme sur WhatsApp.
        if ($result instanceof User) {
            $newPhone = trim((string) ($result->getTelephone() ?? ''));
            if ($newPhone !== '' && $newPhone !== trim((string) ($oldPhone ?? ''))) {
                try {
                    $this->systemMessages->notifyPhoneChanged($result, $newPhone);
                } catch (\Throwable) {
                }
            }
        }

        if ($result instanceof User && $oldPhoto !== $result->getPhotoProfil()) {
            $this->wsNotifier->broadcast([
                'event' => 'profile_photo_changed',
                'payload' => [
                    'userId' => (string) $result->getId(),
                    'photoProfil' => $result->getPhotoProfil(),
                ],
            ]);
        }

        return $result;
    }

    /**
     * @return array<array{jour: string, debut: string, fin: string}>
     */
    private function normalizeDisponibilites(mixed $value): array
    {
        if (!is_array($value)) {
            throw new UnprocessableEntityHttpException('Les disponibilités doivent être une liste de créneaux.');
        }

        $allowedDays = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
        $normalized = [];
        $seenDays = [];

        foreach ($value as $slot) {
            if (!is_array($slot)) {
                throw new UnprocessableEntityHttpException('Chaque disponibilité doit être un créneau valide.');
            }

            $day = mb_strtolower(trim((string) ($slot['jour'] ?? '')));
            $start = trim((string) ($slot['debut'] ?? ''));
            $end = trim((string) ($slot['fin'] ?? ''));

            if (!in_array($day, $allowedDays, true)) {
                throw new UnprocessableEntityHttpException(sprintf('Jour de disponibilité invalide : %s.', $day));
            }
            if (
                preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/', $start) !== 1
                || preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/', $end) !== 1
            ) {
                throw new UnprocessableEntityHttpException(
                    sprintf('Les horaires du %s doivent utiliser le format HH:MM.', $day)
                );
            }
            if ($start >= $end) {
                throw new UnprocessableEntityHttpException(
                    sprintf('L’heure de fin du %s doit suivre l’heure de début.', $day)
                );
            }

            // Un médecin peut déclarer deux plages séparées dans la même
            // journée. Le miroir historique du profil n'accepte qu'une plage
            // par jour : on fusionne en conservant les bornes extremes.
            if (isset($seenDays[$day])) {
                $index = $seenDays[$day];
                if ($start < $normalized[$index]['debut']) {
                    $normalized[$index]['debut'] = $start;
                }
                if ($end > $normalized[$index]['fin']) {
                    $normalized[$index]['fin'] = $end;
                }

                continue;
            }

            $seenDays[$day] = count($normalized);
            $normalized[] = [
                'jour' => $day,
                'debut' => $start,
                'fin' => $end,
            ];
        }

        return $normalized;
    }

    /**
     * Coordonnées GPS Cameroun : [latitude, longitude] ou [null, null] si
     * absentes. Lève une exception 422 explicite si la paire est
     * incohérente ou hors des bornes du pays.
     *
     * @param array<string, mixed> $requestData
     * @return array{0: float|null, 1: float|null}
     */
    private function validateCameroonCoordinates(array $requestData): array
    {
        $isEmpty = static fn (mixed $value): bool => $value === null || trim((string) $value) === '';
        $latitude = $requestData['latitude'] ?? null;
        $longitude = $requestData['longitude'] ?? null;

        if ($isEmpty($latitude) && $isEmpty($longitude)) {
            return [null, null];
        }
        if ($isEmpty($latitude) !== $isEmpty($longitude)) {
            throw new UnprocessableEntityHttpException('La latitude et la longitude doivent être renseignées ensemble.');
        }
        if (!is_numeric($latitude) || !is_numeric($longitude)) {
            throw new UnprocessableEntityHttpException('Les coordonnées GPS ne sont pas valides (valeurs numériques attendues).');
        }

        $latitude = (float) $latitude;
        $longitude = (float) $longitude;
        if ($latitude < 1.5 || $latitude > 13.5 || $longitude < 8.0 || $longitude > 16.5) {
            throw new UnprocessableEntityHttpException('Les coordonnées sont hors du Cameroun (latitude 1.5 à 13.5, longitude 8.0 à 16.5).');
        }

        return [$latitude, $longitude];
    }

    /**
     * Résout la géographie administrative à partir des codes du référentiel
     * OCHA (région → département → arrondissement). Coordonnées validées en
     * amont via validateCameroonCoordinates.
     *
     * @param array<string, mixed> $requestData
     * @return array{0: array{region: string, regionCode: string, departement: string, departementCode: string, arrondissement: string, arrondissementCode: string, latitude: float|null, longitude: float|null}|null, 1: string|null}
     */
    private function resolveCameroonGeography(array $requestData, ?float $latitude, ?float $longitude): array
    {
        $reference = json_decode(
            (string) @file_get_contents(dirname(__DIR__) . '/Data/cameroon-administrative-divisions.json'),
            true
        );
        if (!is_array($reference)) {
            return [null, 'Le référentiel géographique est indisponible. Réessayez plus tard.'];
        }
        $regionCode = trim((string) ($requestData['regionCode'] ?? ''));
        $departementCode = trim((string) ($requestData['departementCode'] ?? ''));
        $arrondissementCode = trim((string) ($requestData['arrondissementCode'] ?? ''));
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
}
