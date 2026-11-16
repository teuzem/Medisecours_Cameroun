<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Controller\JWTController;
use App\Service\AuthSessionFactory;
use App\Service\DeviceParser;
use App\Service\MfaVerificationService;
use App\Service\SecurityAuditService;
use App\Service\SecurityChallengeService;
use App\Service\SecurityCryptoService;
use App\Service\SecurityMailerService;
use App\Service\SessionService;
use App\Service\TotpService;
use App\Service\UserSerializer;
use Doctrine\ORM\EntityManagerInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mime\RawMessage;
use Psr\Log\NullLogger;

final class JWTControllerRefreshTest extends TestCase
{
    public function testRefreshWithoutSessionCookieIsAnAnonymousNoOp(): void
    {
        $entityManager = $this->createMock(EntityManagerInterface::class);
        $entityManager->expects(self::never())->method('getRepository');
        $entityManager->expects(self::never())->method('flush');

        $deviceParser = new DeviceParser();
        $audit = new SecurityAuditService($entityManager, $deviceParser);
        $challenges = new SecurityChallengeService($entityManager);
        $mailer = $this->createMock(MailerInterface::class);
        $mailer->expects(self::never())->method('send')->with(self::isInstanceOf(RawMessage::class));
        $securityMailer = new SecurityMailerService($mailer, new NullLogger(), 'test@medisecours.local', 'MediSecours+', '0', '');
        $mfaVerification = new MfaVerificationService($entityManager, new TotpService(), new SecurityCryptoService());
        $sessionFactory = new AuthSessionFactory(
            $this->createMock(JWTTokenManagerInterface::class),
            new SessionService($entityManager, 'test'),
            new UserSerializer(),
            $mfaVerification,
            $challenges,
            $audit,
            $securityMailer,
            $deviceParser,
            $entityManager,
        );

        $controller = new JWTController(new UserSerializer(), $sessionFactory, $audit, $securityMailer);
        $response = $controller->refresh(
            new Request(),
            $this->createMock(JWTTokenManagerInterface::class),
            $entityManager,
            new SessionService($entityManager, 'test'),
            $audit,
        );

        self::assertSame(Response::HTTP_NO_CONTENT, $response->getStatusCode());
        self::assertCount(2, $response->headers->getCookies());
    }
}
