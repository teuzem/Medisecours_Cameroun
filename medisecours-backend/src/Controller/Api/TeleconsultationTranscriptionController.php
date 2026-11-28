<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Entity\Consultation;
use App\Entity\User;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Annotation\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/**
 * Transcription gratuite (Web Speech API navigateur) et notes de synthèse auto.
 * Aucun service tiers payant n'est utilisé.
 */
#[Route('/api/teleconsultation/reservations')]
#[IsGranted('ROLE_USER')]
class TeleconsultationTranscriptionController extends AbstractController
{
    public function __construct(private readonly EntityManagerInterface $em)
    {
    }

    private function consultation(int $id): Consultation
    {
        $consultation = $this->em->getRepository(Consultation::class)->find($id);
        if (!$consultation instanceof Consultation || $consultation->getMode() !== Consultation::MODE_TELECONSULTATION) {
            throw new NotFoundHttpException('Téléconsultation introuvable.');
        }
        $user = $this->getUser();
        if (!$user instanceof User
            || (!$user->isPlatformAdmin() && $user->getId() !== $consultation->getPatient()?->getId()
                && $user->getId() !== $consultation->getMedecin()?->getId())) {
            throw new AccessDeniedHttpException('Accès à cette transcription refusé.');
        }

        return $consultation;
    }

    #[Route('/{id}/transcription', name: 'api_tlc_transcription_get', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function get(int $id): JsonResponse
    {
        $consultation = $this->consultation($id);

        return $this->json([
            'segments' => $consultation->getTranscription() ?? [],
            'notesAuto' => $consultation->getNotesAuto(),
        ]);
    }

    #[Route('/{id}/transcription', name: 'api_tlc_transcription_add', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function add(int $id, Request $request): JsonResponse
    {
        $consultation = $this->consultation($id);
        $data = $request->toArray();
        $incoming = $data['segments'] ?? null;
        if (!is_array($incoming)) {
            throw new \Symfony\Component\HttpKernel\Exception\BadRequestHttpException('Segments invalides.');
        }

        $segments = $consultation->getTranscription() ?? [];
        foreach ($incoming as $segment) {
            if (!is_array($segment)) {
                continue;
            }
            $texte = trim((string) ($segment['texte'] ?? ''));
            if ($texte === '') {
                continue;
            }
            $segments[] = [
                'texte' => mb_substr($texte, 0, 1000),
                'locuteur' => mb_substr((string) ($segment['locuteur'] ?? 'Participant'), 0, 80),
                'offsetMs' => max(0, (int) ($segment['offsetMs'] ?? 0)),
                'at' => (new \DateTimeImmutable())->format(DATE_ATOM),
            ];
        }
        $segments = array_slice($segments, -2000);
        $consultation->setTranscription($segments);
        $consultation->setNotesAuto($this->summarize($segments));
        $this->em->flush();

        return $this->json([
            'count' => count($segments),
            'notesAuto' => $consultation->getNotesAuto(),
        ]);
    }

    /** @param list<array<string, mixed>> $segments */
    private function summarize(array $segments): string
    {
        if ($segments === []) {
            return '';
        }
        $keywords = [
            'douleur', 'fièvre', 'toux', 'essoufflement', 'saignement', 'mal de tête',
            'nausée', 'vomissement', 'diarrhée', 'traitement', 'médicament', 'ordonnance',
            'allergie', 'grossesse', 'urgence', 'hospitalisation', 'analyse', 'résultat',
            'pain', 'fever', 'cough', 'treatment', 'prescription', 'allergy',
        ];
        $points = [];
        foreach ($segments as $segment) {
            $texte = mb_strtolower((string) ($segment['texte'] ?? ''));
            foreach ($keywords as $keyword) {
                if (str_contains($texte, $keyword)) {
                    $points[$keyword] = ($points[$keyword] ?? 0) + 1;
                }
            }
        }
        arsort($points);
        $top = array_slice(array_keys($points), 0, 8);
        $lines = ['Synthèse automatique (gratuite, à valider par le médecin) :'];
        $lines[] = count($segments) . ' segments transcrits pendant la consultation.';
        if ($top !== []) {
            $lines[] = 'Sujets détectés : ' . implode(', ', $top) . '.';
        }
        $lines[] = 'Dernière intervention : ' . mb_substr((string) ($segments[array_key_last($segments)]['texte'] ?? ''), 0, 240);

        return implode("\n", $lines);
    }
}
