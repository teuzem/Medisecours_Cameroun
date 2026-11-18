<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Entity\CentreDeSante;
use App\Entity\SignatureNumerique;
use App\Repository\CentreDeSanteRepository;
use App\Repository\SignatureNumeriqueRepository;
use Psr\Log\LoggerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Annotation\Route;

/**
 * Actifs publics liés aux emails officiels : cachet de l'établissement et
 * signature de son représentant.
 *
 * Ces images apparaissent sur les emails que la plateforme envoie aux
 * utilisateurs (les cachets et signatures sont déjà visibles sur les
 * documents que les établissements remettent aux patients). Pour ne pas
 * exposer toutes les signatures de la plateforme, chaque URL exige un
 * jeton HMAC-SHA256 déterministe lié à l'identifiant de l'actif : public
 * et stable dans les anciens emails, impossible à deviner en masse.
 *
 *  - GET /api/public/assets/cachet/{id}.png?token=...    : cachet PNG/JPEG/WebP
 *  - GET /api/public/assets/signature/{hash}.png?token=... : signature du représentant
 */
#[Route('/api/public/assets', name: 'api_public_assets_')]
class PublicAssetController extends AbstractController
{
    private const TOKEN_TTL_DAYS = 365;

    public function __construct(
        private readonly CentreDeSanteRepository $centres,
        private readonly SignatureNumeriqueRepository $signatures,
        private readonly string $appSecret,
        private readonly LoggerInterface $logger,
    ) {
    }

    #[Route('/cachet/{id}.png', name: 'cachet', methods: ['GET'], requirements: ['id' => '[0-9]+'])]
    public function cachet(int $id, Request $request): Response
    {
        $token = (string) $request->query->get('token', '');
        if (!$this->validToken('cachet:' . $id, $token)) {
            throw new NotFoundHttpException();
        }

        $centre = $this->centres->find($id);
        if (!$centre instanceof CentreDeSante) {
            throw new NotFoundHttpException();
        }

        return $this->serveImage((string) $centre->getCachetUrl(), 'Cachet officiel');
    }

    #[Route('/signature/{hash}.png', name: 'signature', methods: ['GET'], requirements: ['hash' => '[a-f0-9]{64}'])]
    public function signature(string $hash, Request $request): Response
    {
        $token = (string) $request->query->get('token', '');
        if (!$this->validToken('signature:' . $hash, $token)) {
            throw new NotFoundHttpException();
        }

        $signature = $this->signatures->findOneBy(['hashSha256' => $hash]);
        if (!$signature instanceof SignatureNumerique) {
            throw new NotFoundHttpException();
        }

        return $this->serveImage((string) $signature->getImageData(), 'Signature officielle');
    }

    private function validToken(string $scope, string $token): bool
    {
        if ($token === '' || strlen($token) !== 64) {
            return false;
        }

        return hash_equals(hash_hmac('sha256', $scope, $this->appSecret), $token);
    }

    private function serveImage(?string $dataUri, string $label): Response
    {
        if ($dataUri === null || $dataUri === '') {
            throw new NotFoundHttpException();
        }
        if (!preg_match('#^data:image/(png|jpe?g|webp);base64,([A-Za-z0-9+/=]+)$#', $dataUri, $m)) {
            $this->logger->warning('Actif public illisible : le schéma data:image est attendu.', ['label' => $label]);

            throw new NotFoundHttpException();
        }
        $mime = strtolower($m[1]) === 'jpg' ? 'image/jpeg' : ($m[1] === 'jpeg' ? 'image/jpeg' : 'image/' . $m[1]);
        $binary = base64_decode($m[2], true);
        if ($binary === false) {
            throw new NotFoundHttpException();
        }

        $response = new Response($binary, Response::HTTP_OK, [
            'Content-Type' => $mime,
            'Content-Length' => (string) strlen($binary),
            'Cache-Control' => 'public, max-age=2592000, immutable',
            'X-Content-Type-Options' => 'nosniff',
        ]);
        $response->headers->set('Content-Disposition', 'inline; filename="' . strtolower(str_replace(' ', '-', $label)) . '.png"');

        return $response;
    }
}
