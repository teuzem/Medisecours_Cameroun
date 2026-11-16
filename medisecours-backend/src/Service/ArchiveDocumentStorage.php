<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\CentreDeSante;
use App\Entity\MediaObject;
use App\Entity\User;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\HttpKernel\Exception\UnprocessableEntityHttpException;

/**
 * Conservation privée des scans d'archives (dossiers clôturés numérisés).
 *
 * Le document est stocké en base avec les autres médias de la plateforme et
 * n'est jamais exposé publiquement : seuls les membres de l'établissement
 * propriétaire peuvent le consulter (contrôle par MediaDownloadController).
 */
final class ArchiveDocumentStorage
{
    private const MAX_FILE_SIZE = 12 * 1024 * 1024;
    private const MAX_DIMENSION = 6000;
    private const MAX_PIXELS = 24_000_000;
    private const IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
    private const ALLOWED_MIME_TYPES = [
        'application/pdf',
        'image/jpeg',
        'image/png',
        'image/webp',
    ];

    public function createArchiveDocument(UploadedFile $file, User $owner, ?CentreDeSante $centre): MediaObject
    {
        if (!$file->isValid()) {
            throw new UnprocessableEntityHttpException('Le document transmis est invalide.');
        }
        if ((int) $file->getSize() > self::MAX_FILE_SIZE) {
            throw new UnprocessableEntityHttpException('Le document doit peser au maximum 12 Mo.');
        }

        $mimeType = $file->getMimeType();
        if (!is_string($mimeType) || !in_array($mimeType, self::ALLOWED_MIME_TYPES, true)) {
            throw new UnprocessableEntityHttpException('Le document doit être un PDF, un JPEG, un PNG ou un WebP.');
        }

        if ($mimeType === 'application/pdf') {
            $this->validatePdf($file);
        } else {
            $this->validateImage($file, $mimeType);
        }

        $contents = @file_get_contents($file->getPathname());
        if ($contents === false || $contents === '') {
            throw new UnprocessableEntityHttpException('Le document ne peut pas être lu.');
        }

        $extension = match ($mimeType) {
            'application/pdf' => 'pdf',
            'image/jpeg' => 'jpg',
            'image/png' => 'png',
            'image/webp' => 'webp',
            default => throw new \LogicException('Format de document non pris en charge.'),
        };

        $originalName = mb_substr(basename(trim($file->getClientOriginalName())), 0, 240);
        if ($originalName === '' || $originalName === '.' || $originalName === '..') {
            $originalName = 'scan-archive.'.$extension;
        }

        return (new MediaObject())
            ->setFilePath(bin2hex(random_bytes(20)).'.'.$extension)
            ->setOriginalName($originalName)
            ->setMimeType($mimeType)
            ->setSize(strlen($contents))
            ->setData($contents)
            ->setUploadedBy($owner)
            ->setCentre($centre)
            ->setIsPublic(false)
            ->setPurpose(MediaObject::PURPOSE_ARCHIVE_DOCUMENT);
    }

    private function validatePdf(UploadedFile $file): void
    {
        $handle = @fopen($file->getPathname(), 'rb');
        if ($handle === false) {
            throw new UnprocessableEntityHttpException('Le document ne peut pas être lu.');
        }
        $signature = fread($handle, 5);
        fclose($handle);

        if ($signature !== '%PDF-') {
            throw new UnprocessableEntityHttpException('Le fichier ne contient pas un PDF valide.');
        }
    }

    private function validateImage(UploadedFile $file, string $mimeType): void
    {
        $imageInfo = @getimagesize($file->getPathname());
        if ($imageInfo === false) {
            throw new UnprocessableEntityHttpException('Le fichier ne contient pas une image valide.');
        }

        [$width, $height] = $imageInfo;
        if (
            $width < 1
            || $height < 1
            || $width > self::MAX_DIMENSION
            || $height > self::MAX_DIMENSION
            || ($width * $height) > self::MAX_PIXELS
        ) {
            throw new UnprocessableEntityHttpException(
                'Les dimensions du document dépassent la limite de 6000 px ou 24 mégapixels.'
            );
        }

        $detectedMimeType = image_type_to_mime_type((int) $imageInfo[2]);
        if ($detectedMimeType !== $mimeType || !in_array($detectedMimeType, self::IMAGE_MIME_TYPES, true)) {
            throw new UnprocessableEntityHttpException(
                'Le contenu de l\'image ne correspond pas à son format.'
            );
        }
    }
}
