<?php

declare(strict_types=1);

namespace App\State;

use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProcessorInterface;
use App\Entity\DemandeIntegrationEtablissement;
use App\Entity\User;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Enregistre une demande d'intégration d'établissement au nom du médecin
 * connecté et la place en attente de vérification. L'auteur et le statut ne
 * sont jamais acceptés du client.
 */
class DemandeIntegrationProcessor implements ProcessorInterface
{
    public function __construct(
        #[Autowire(service: 'api_platform.doctrine.orm.state.persist_processor')]
        private readonly ProcessorInterface $persistProcessor,
        private readonly Security $security
    ) {
    }

    public function process(mixed $data, Operation $operation, array $uriVariables = [], array $context = []): mixed
    {
        if ($data instanceof DemandeIntegrationEtablissement) {
            $user = $this->security->getUser();
            if ($user instanceof User) {
                $data->setMedecin($user);
            }
            $data->setStatut('EN_ATTENTE');
            $data->setUpdatedAt(new \DateTimeImmutable());
        }

        return $this->persistProcessor->process($data, $operation, $uriVariables, $context);
    }
}
