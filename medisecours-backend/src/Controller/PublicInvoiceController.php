<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\PaymentTransaction;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Annotation\Route;

/** Vérification publique d'une facture via le QR code. */
class PublicInvoiceController extends AbstractController
{
    #[Route('/api/factures/verifier', name: 'api_facture_verifier', methods: ['GET'])]
    public function verify(Request $request, EntityManagerInterface $em): JsonResponse
    {
        $numero = trim((string) $request->query->get('numero', ''));
        $token = (string) $request->query->get('token', '');
        $secret = (string) (getenv('APP_SECRET') ?: ($_ENV['APP_SECRET'] ?? ''));
        $expected = hash_hmac('sha256', $numero, $secret !== '' ? $secret : 'medisecours-invoice');
        if ($numero === '' || $token === '' || !hash_equals($expected, $token)) {
            throw new AccessDeniedHttpException('Signature de facture invalide.');
        }

        $transaction = $em->getRepository(PaymentTransaction::class)->findOneBy(['numeroFacture' => $numero]);
        if (!$transaction instanceof PaymentTransaction) {
            throw new NotFoundHttpException('Facture introuvable.');
        }
        $consultation = $transaction->getConsultation();
        $patient = $transaction->getPayeur();

        return $this->json([
            'numero' => $transaction->getNumeroFacture(),
            'date' => $transaction->getFactureGenereeAt()?->format(DATE_ATOM),
            'montant' => $transaction->getMontant(),
            'devise' => $transaction->getDevise(),
            'statut' => $transaction->getStatut(),
            'reference' => $transaction->getReference(),
            'etablissement' => $consultation?->getEtablissement()?->getNom(),
            'patient' => $patient !== null
                ? trim(($patient->getPrenom() ?? '') . ' ' . ($patient->getNom() ?? '')) : null,
            'valide' => $transaction->getStatut() === PaymentTransaction::STATUT_SUCCES,
        ]);
    }
}
