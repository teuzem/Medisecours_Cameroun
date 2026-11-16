const fs = require('fs');
let s = fs.readFileSync('medisecours-backend/src/Service/ConsultationEmailService.php', 'utf8');

const oldBlock = `        $logo = (string) ($centre?->getLogoUrl() ?? '');
        $logoIsDataUri = str_starts_with($logo, 'data:image/');

        $data = [
            'patientPrenom' => $patient?->getPrenom() ?? '',
            'patientNom' => $patient?->getNom() ?? '',
            'patientAge' => null,
            'patientAdresse' => $patient?->getQuartier() ?? '-',
            'medecinPrenom' => $medecin?->getPrenom() ?? '',
            'medecinNom' => $medecin?->getNom() ?? '',
            'medecinId' => $medecin?->getId() ?? 0,
            'specialite' => $medecin?->getSpecialite() ?? 'Spécialiste en Médecine',
            'telephone' => $medecin?->getTelephone() ?? '-',
            'telephoneUrgences' => $medecin?->getTelephone() ?? '-',
            'email' => $medecin?->getEmail() ?? 'doctor@medisecours.com',
            'hopital' => $centre?->getNom() ?? 'MediSecours Clinic',
            'quartier' => $centre?->getQuartier() ?? ($medecin?->getQuartier() ?? 'Cameroun'),
            'diagnostic' => $prescription->getDiagnostic() ?? '',
            'medicaments' => $medicaments,
            'recommandations' => $prescription->getRecommandations() ?? '',
            'date' => (new \\DateTimeImmutable())->format('d/m/Y'),
            // Sceaux officiels (data URIs - Dompdf n'autorise pas le remote).
            'etablissementNom' => $centre?->getNom() ?? '',
            'etablissementVille' => $centre?->getVille() ?? '',
            'logoDataUri' => $logoIsDataUri ? $logo : null,
            'cachetDataUri' => $centre?->getCachetUrl(),
            'signatureMedecinDataUri' => $medecinSignature?->getImageData(),
            'signatureHash' => $medecinSignature ? substr($medecinSignature->getHashSha256(), 0, 12) : null,
        ];`;

const newBlock = `        $logo = (string) ($centre?->getLogoUrl() ?? '');

        $data = [
            'patientPrenom' => $patient?->getPrenom() ?? '',
            'patientNom' => $patient?->getNom() ?? '',
            'patientAge' => null,
            'patientAdresse' => $patient?->getQuartier() ?? '-',
            'medecinPrenom' => $medecin?->getPrenom() ?? '',
            'medecinNom' => $medecin?->getNom() ?? '',
            'medecinId' => $medecin?->getId() ?? 0,
            'specialite' => $medecin?->getSpecialite() ?? 'Médecine générale',
            'telephone' => $medecin?->getTelephone() ?? '',
            'telephoneUrgences' => $medecin?->getTelephone() ?? '',
            'email' => $medecin?->getEmail() ?? '',
            'hopital' => $centre?->getNom() ?? 'MediSecours',
            'quartier' => $centre?->getQuartier() ?? ($medecin?->getQuartier() ?? ''),
            'diagnostic' => $prescription->getDiagnostic() ?? '',
            'medicaments' => $medicaments,
            'recommandations' => $prescription->getRecommandations() ?? '',
            'date' => (new \\DateTimeImmutable())->format('d/m/Y'),
            'reference' => $prescription->getReference(),
            // Sceaux officiels (les images distantes sont embarquées en data-URI par le générateur).
            'etablissementNom' => $centre?->getNom() ?? '',
            'etablissementId' => $centre?->getId(),
            'etablissementType' => $centre?->getType(),
            'etablissementVille' => $centre?->getVille() ?? '',
            'etablissementRegion' => $centre?->getRegion(),
            'etablissementAdresse' => $centre?->getAdresse(),
            'etablissementQuartier' => $centre?->getQuartier(),
            'etablissementTelephone' => $centre?->getTelephone(),
            'etablissementEmail' => $centre?->getEmail(),
            'etablissementSiteWeb' => $centre?->getSiteWeb(),
            'dirigeantNom' => $centre?->getDirigeantNom(),
            'dirigeantGrade' => $centre?->getDirigeantGrade(),
            'logoDataUri' => $logo !== '' ? $logo : null,
            'cachetDataUri' => $centre?->getCachetUrl(),
            'signatureMedecinDataUri' => $medecinSignature?->getImageData(),
            'signatureDirigeantDataUri' => $dirigeantSignature?->getImageData(),
            'signatureHash' => $medecinSignature ? substr($medecinSignature->getHashSha256(), 0, 12) : null,
        ];`;

if (!s.includes(oldBlock)) {
  console.error('OLD BLOCK NOT FOUND');
  process.exit(1);
}
s = s.replace(oldBlock, newBlock);
fs.writeFileSync('medisecours-backend/src/Service/ConsultationEmailService.php', s);
console.log('ok');
