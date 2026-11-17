const fs = require('fs');
const path = require('path');

const fr = {
  title: 'Protection des données de santé',
  intro: 'La santé est une donnée sensible. Cette charte explique le cadre juridique qui protège vos données de santé sur MediSecours : quels textes, quels droits, quelles garanties, pour le Cameroun.',
  sections: {
    cadre: [
      'La présente charte définit le cadre juridique dans lequel MediSecours, plateforme numérique de santé conçue pour le Cameroun, collecte, traite, conserve et protège les données de santé des personnes qui utilisent ses services.',
      'MediSecours est soumis aux textes suivants : la Loi n° 2024/017 du 23 décembre 2024 relative à la protection des données à caractère personnel au Cameroun ; la Loi n° 2010/012 du 21 décembre 2010 relative à la cybersécurité et à la cybercriminalité au Cameroun ; la Loi n° 2010/021 du 21 décembre 2010 relative au commerce électronique au Cameroun ; la Loi n° 96/03 du 4 janvier 1996 portant loi-cadre dans le domaine de la santé au Cameroun ; la Loi n° 90/035 du 10 août 1990 relative à l’exercice et à l’organisation de la médecine au Cameroun ; la Loi n° 64/LF/23 du 13 novembre 1964 portant protection de la santé publique ; la Charte africaine des droits de l’homme et des peuples, notamment son article 16 ; la Convention de l’Union africaine sur la cybersécurité et la protection des données personnelles (Malabo, 2014), entrée en vigueur en juin 2023 ; ainsi que le Plan stratégique national de santé numérique (PSNSN 2020-2024, puis 2026-2030) publié par le Ministère de la Santé Publique.',
      'La Loi n° 2024/017 du 23 décembre 2024 fait des données de santé des données à caractère personnel sensibles. Leur traitement obéit à des formalités préalables et à un contrôle renforcé de l’Autorité de protection des données à caractère personnel (APDP).',
    ],
    donnees: [
      'Données d’identité et de contact : nom, prénom, date et lieu de naissance, sexe, adresse, quartier, ville, région, numéros de téléphone, adresse électronique, photographie de profil.',
      'Données de santé au sens de la Loi n° 2024/017 : groupe sanguin, allergies connues, antécédents médicaux et chirurgicaux, traitements en cours, constantes vitales (tension artérielle, température, pouls, saturation en oxygène, glycémie), consultations et motifs, prescriptions et délivrances, résultats d’analyses et d’imagerie, données de grossesse et de vaccination de l’enfant, suivis post-nataux.',
      'Données générées par l’usage : journaux de connexion, historique des actions tracées au dossier médical (accès, création, modification, échec), notifications envoyées, échanges de messagerie sécurisée avec les professionnels, avis publiés sur les établissements.',
      'Données techniques et de navigation : type d’appareil, navigateur, adresses IP, préférences de langue et de thème, cookies strictement nécessaires au fonctionnement du service.',
    ],
    bases: [
      'L’exécution du contrat de soins qui unit la personne à l’établissement de santé ou au professionnel qui la prend en charge constitue la base principale du traitement : sans elle, aucun acte de soins ne peut être coordonné.',
      'Le consentement explicite et révocable de la personne, recueilli lors de la création du compte ou avant un acte spécifique, par exemple le déclenchement d’une alerte SOS ou le partage d’un document médical.',
      'La sauvegarde des intérêts vitaux de la personne lorsque celle-ci n’est pas en mesure de donner son consentement (urgence médicale, perte de connaissance, mineur en danger).',
      'Le respect d’une obligation légale à laquelle le responsable de traitement est soumis (déclaration des naissances, veille sanitaire, surveillance épidémiologique, statistiques de santé nationales transmises sous forme agrégée et anonymisée).',
      'L’intérêt public pour les données agrégées et anonymisées transmises au Ministère de la Santé Publique dans le cadre du Système d’Information Sanitaire National (DHIS2).',
    ],
    principes: [
      'Finalité déterminée, explicite et légitime : chaque donnée collectée répond à un objectif déclaré (coordination des soins, continuité des soins, sécurité du patient, conformité légale). Aucune donnée n’est traitée pour une finalité incompatible avec la raison de sa collecte.',
      'Minimisation : seules les données strictement nécessaires au service rendu sont demandées. Les champs non obligatoires sont identifiés comme facultatifs et jamais utilisés pour du profilage commercial.',
      'Exactitude et mise à jour : les données sont vérifiées à chaque interaction ; la personne peut rectifier elle-même la plupart d’entre elles depuis son profil.',
      'Transparence : cette charte, la politique de confidentialité et les mentions légales sont accessibles sans compte, dans un langage clair et compréhensible.',
      'Durée de conservation limitée : les dossiers de santé sont conservés pendant vingt (20) ans à compter de la clôture, puis archivés selon les modalités prévues par la loi avant destruction sécurisée. Les données de compte sont supprimées dans les douze (12) mois suivant la clôture définitive du compte sur demande.',
      'Intégrité et confidentialité : accès restreint, chiffrement, journalisation des accès et procédures d’élimination documentées.',
    ],
    secret: [
      'Le secret médical est un droit fondamental de la personne et un devoir du professionnel. Il est protégé par le Code pénal camerounais (violation du secret professionnel) et par le Code de déontologie médicale. La plateforme le reprend intégralement à son compte.',
      'Seuls les professionnels de santé habilités, validés par leur établissement et affectés à la prise en charge de la personne, peuvent accéder à son dossier. Chaque accès est horodaté et journalisé ; la personne peut consulter ce journal dans la mesure permise par la loi.',
      'Les établissements n’accèdent qu’aux dossiers des patients qu’ils prennent en charge, dans le cadre de leur relation de soins. Aucun établissement, aucun manager et aucune autorité administrative n’accède aux données d’une personne hors ce cadre.',
      'Le personnel administratif, les pharmaciens et les archivistes n’accèdent qu’aux seuls champs nécessaires à l’exécution de leurs tâches (délivrance, accueil, archivage), jamais à l’intégralité du dossier clinique hors cas dûment justifiés.',
      'Aucune donnée de santé n’est cédée, vendue, louée ou communiquée à des tiers commerciaux. Toute pression, requête ou décision administrative visant à obtenir un dossier en dehors du cadre légal est refusée et signalée à l’Autorité de protection des données.',
    ],
    droits: [
      'Droit à l’information : vous êtes informé des traitements, de leurs finalités, des destinataires et de la durée de conservation avant tout recueil.',
      'Droit d’accès : vous pouvez consulter l’intégralité de votre dossier depuis votre espace patient, sans frais ni justification.',
      'Droit de rectification : vous pouvez corriger vos données d’identité et compléter votre dossier médical à tout moment auprès de l’établissement qui vous suit.',
      'Droit à l’effacement : vous pouvez demander la suppression de votre compte. Les données strictement nécessaires à la conservation légale du dossier médical sont conservées jusqu’au terme de leur durée légale, puis éliminées.',
      'Droit à la limitation du traitement et droit d’opposition : vous pouvez demander la suspension d’un traitement déterminé, sauf obligation légale impérieuse ou intérêt vital.',
      'Droit à la portabilité : sur demande écrite, vos données vous sont restituées dans un format structuré, couramment utilisé et interopérable.',
      'Droit de réclamation : vous pouvez saisir l’Autorité de protection des données à caractère personnel (APDP) créée par la Loi n° 2024/017, ainsi que le Ministère de la Santé Publique pour tout manquement constaté.',
    ],
    securite: [
      'Hébergement : les données sont hébergées sur des serveurs situés au Cameroun, dans le respect des obligations nationales de protection des données de santé. Aucune donnée de santé n’est transférée hors du pays sans base légale ni autorisation expresse.',
      'Chiffrement : les échanges entre votre appareil et la plateforme sont chiffrés (TLS). Les mots de passe ne sont jamais stockés en clair : ils sont hachés avec des algorithmes résistants. Les sauvegardes sont elles-mêmes chiffrées.',
      'Journal d’accès : chaque consultation, création, modification ou export du dossier est enregistré (identité, horodatage, motif). Ce journal est inviolable et conservé conformément à la loi.',
      'Sécurité physique et organisationnelle : accès restreint aux locaux, procédures de sauvegarde quotidienne, tests de restauration, politique de mots de passe robustes, double authentification pour les comptes sensibles.',
      'Notification des incidents : tout incident susceptible d’affecter vos données est notifié à l’Autorité de protection des données et aux personnes concernées dans les délais prévus par la Loi n° 2024/017.',
    ],
    destinataires: [
      'Les professionnels de santé habilités de votre établissement de prise en charge, dans le cadre strict de votre relation de soins.',
      'Les établissements où vous avez ouvert un dossier, chacun pour les seuls patients qu’il suit.',
      'Le Ministère de la Santé Publique, uniquement sous forme agrégée et anonymisée, dans le cadre du Système d’Information Sanitaire National (DHIS2) et de la Planification Stratégique de la Couverture Santé Universelle.',
      'Les services d’état civil (BUNEC), pour la déclaration unique des naissances enregistrées dans la plateforme, conformément aux textes en vigueur.',
      'Les autorités judiciaires et administratives uniquement sur réquisition légale écrite, motivée et proportionnée, et jamais de manière préventive ou exploratoire.',
      'Aucun tiers commercial, régie publicitaire, plateforme d’analyse comportementale ou fournisseur de services marketing n’est destinataire de données de santé.',
    ],
    limites: [
      'MediSecours est une plateforme de coordination des soins, pas un dispositif médical. Elle ne pose aucun diagnostic et ne délivre aucun certificat d’aptitude physique. Les actes de soins sont accomplis sous la responsabilité exclusive des professionnels habilités qui vous prennent en charge.',
      'En cas de doute clinique, de symptôme inquiétant ou d’urgence vitale, contactez immédiatement le 119 ou rendez-vous au service d’urgence le plus proche. La plateforme ne remplace pas l’accueil ni la prise en charge hospitalière.',
      'La plateforme ne peut être tenue responsable des informations inexactes que vous avez vous-même saisies ; elle vous invite à les vérifier régulièrement.',
      'Les avis et contenus publiés par les utilisateurs n’engagent que leurs auteurs ; ils sont modérés et peuvent être retirés sur signalement fondé.',
    ],
    contact: [
      'Pour toute question relative à cette charte, à vos données de santé ou à l’exercice de vos droits : contact@medisecours.batirlepays.com, ou le formulaire de contact de la plateforme. Réponse sous vingt-quatre (24) heures ouvrées.',
      'L’Autorité de protection des données à caractère personnel (APDP), créée par la Loi n° 2024/017 du 23 décembre 2024, est compétente pour toute réclamation relative à un traitement de vos données à caractère personnel.',
      'Le Ministère de la Santé Publique (MINSANTE) est compétent pour tout manquement portant sur la qualité et la sécurité des soins.',
    ],
  },
};

const en = {
  title: 'Health data protection',
  intro: 'Health data is sensitive. This charter explains the legal framework protecting your health data on MediSecours: which instruments, which rights, which safeguards, for Cameroon.',
  sections: {
    cadre: [
      'This charter sets out the legal framework under which MediSecours, a digital health platform built for Cameroon, collects, processes, stores and protects the health data of people who use its services.',
      'MediSecours is subject to the following instruments: Law No. 2024/017 of 23 December 2024 on the protection of personal data in Cameroon; Law No. 2010/012 of 21 December 2010 on cybersecurity and cybercrime in Cameroon; Law No. 2010/021 of 21 December 2010 on electronic commerce in Cameroon; Law No. 96/03 of 4 January 1996, the health sector framework law of Cameroon; Law No. 90/035 of 10 August 1990 on the practice and organisation of medicine in Cameroon; Law No. 64/LF/23 of 13 November 1964 on the protection of public health; the African Charter on Human and Peoples’ Rights, in particular Article 16; the African Union Convention on Cyber Security and Personal Data Protection (Malabo, 2014), which entered into force in June 2023; as well as the National Digital Health Strategic Plan (PSNSN 2020-2024, then 2026-2030) published by the Ministry of Public Health.',
      'Law No. 2024/017 of 23 December 2024 treats health data as sensitive personal data. Its processing is subject to prior formalities and to strengthened oversight by the Personal Data Protection Authority (APDP).',
    ],
    donnees: [
      'Identity and contact data: surname, first name, date and place of birth, sex, address, neighbourhood, city, region, phone numbers, email address, profile photograph.',
      'Health data within the meaning of Law No. 2024/017: blood type, known allergies, medical and surgical history, ongoing treatments, vital signs (blood pressure, temperature, pulse, oxygen saturation, blood sugar), visits and reasons, prescriptions and dispensing, laboratory and imaging results, pregnancy and child vaccination data, postnatal follow-up.',
      'Usage-generated data: connection logs, history of actions recorded in the medical record (access, creation, modification, failure), notifications sent, secure messaging exchanges with professionals, reviews published on facilities.',
      'Technical and browsing data: device type, browser, IP addresses, language and theme preferences, cookies strictly necessary for the service to function.',
    ],
    bases: [
      'The performance of the care contract that binds the person to the health facility or professional looking after them constitutes the primary basis of processing: without it, no act of care can be coordinated.',
      'The person’s explicit and revocable consent, collected when the account is created or before a specific act, for example triggering a SOS alert or sharing a medical document.',
      'The vital interests of the person when they are unable to give consent (medical emergency, unconsciousness, a child at risk).',
      'Compliance with a legal obligation to which the controller is subject (birth registration, health surveillance, epidemiological monitoring, national health statistics transmitted in aggregated and anonymised form).',
      'Public interest for aggregated and anonymised data transmitted to the Ministry of Public Health under the National Health Information System (DHIS2).',
    ],
    principes: [
      'Specified, explicit and legitimate purpose: every item collected serves a declared objective (care coordination, continuity of care, patient safety, legal compliance). No data is processed for a purpose incompatible with the reason it was collected.',
      'Data minimisation: only the data strictly necessary for the service is requested. Optional fields are identified as optional and never used for commercial profiling.',
      'Accuracy and currency: data is verified at every interaction; the person can correct most of it themselves from their profile.',
      'Transparency: this charter, the privacy policy and the legal notices are accessible without an account, in clear and understandable language.',
      'Limited retention: health records are kept for twenty (20) years from closure, then archived as provided by law before secure destruction. Account data is deleted within twelve (12) months of definitive account closure upon request.',
      'Integrity and confidentiality: restricted access, encryption, access journaling and documented disposal procedures.',
    ],
    secret: [
      'Medical secrecy is a fundamental right of the person and a duty of the professional. It is protected by the Cameroonian Penal Code (breach of professional secrecy) and by the Medical Code of Ethics. The platform fully adopts it.',
      'Only qualified health professionals validated by their facility and assigned to the person’s care can access their record. Every access is timestamped and logged; the person may consult this log to the extent permitted by law.',
      'Facilities can only access the records of patients they look after, within the care relationship. No facility, no manager and no administrative authority accesses a person’s data outside this framework.',
      'Administrative staff, pharmacists and archivists access only the fields necessary for their tasks (dispensing, reception, archiving), never the full clinical record outside duly justified cases.',
      'No health data is ever sold, leased or communicated to commercial third parties. Any pressure, request or administrative decision aimed at obtaining a record outside this legal framework is refused and reported to the Personal Data Protection Authority.',
    ],
    droits: [
      'Right to information: you are informed of the processing, purposes, recipients and retention period before any collection.',
      'Right of access: you can view your complete record from your patient area, at no cost and without justification.',
      'Right to rectification: you can correct your identity data and complete your medical record at any time with the facility that follows you.',
      'Right to erasure: you can request deletion of your account. Data strictly necessary for the legal retention of the medical record is kept until the end of its legal period, then destroyed.',
      'Right to restriction of processing and right to object: you can request suspension of a given processing, unless a compelling legal obligation or a vital interest applies.',
      'Right to portability: upon written request, your data is returned to you in a structured, commonly used and interoperable format.',
      'Right to lodge a complaint: you can refer the matter to the Personal Data Protection Authority (APDP) created by Law No. 2024/017, as well as to the Ministry of Public Health for any observed breach.',
    ],
    securite: [
      'Hosting: data is hosted on servers located in Cameroon, in line with national health data protection obligations. No health data is transferred outside the country without a legal basis or express authorisation.',
      'Encryption: exchanges between your device and the platform are encrypted (TLS). Passwords are never stored in clear text: they are hashed with resistant algorithms. Backups are themselves encrypted.',
      'Access journal: every access, creation, modification or export of the record is recorded (identity, timestamp, reason). This journal cannot be altered and is retained as required by law.',
      'Physical and organisational security: restricted access to premises, daily backup procedures, restore testing, strong password policy, two-factor authentication for sensitive accounts.',
      'Incident notification: any incident likely to affect your data is notified to the Personal Data Protection Authority and to the persons concerned within the timeframes provided by Law No. 2024/017.',
    ],
    destinataires: [
      'The qualified health professionals at your facility, strictly within your care relationship.',
      'The facilities where you have opened a record, each only for the patients they follow.',
      'The Ministry of Public Health, only in aggregated and anonymised form, under the National Health Information System (DHIS2) and the Strategic Planning of Universal Health Coverage.',
      'Civil status services (BUNEC), for the single declaration of births registered on the platform, as provided by the applicable texts.',
      'Judicial and administrative authorities only upon a written, reasoned and proportionate legal requisition, and never on a preventive or exploratory basis.',
      'No commercial third party, advertising network, behavioural analytics platform or marketing service provider ever receives health data.',
    ],
    limites: [
      'MediSecours is a care coordination platform, not a medical device. It makes no diagnosis and issues no fitness certificate. Care acts are carried out under the sole responsibility of the qualified professionals looking after you.',
      'In case of clinical doubt, worrying symptom or vital emergency, contact 119 immediately or go to the nearest emergency service. The platform does not replace hospital reception or care.',
      'The platform cannot be held liable for inaccurate information you entered yourself; it invites you to review it regularly.',
      'Opinions and content published by users are the sole responsibility of their authors; they are moderated and can be removed upon substantiated report.',
    ],
    contact: [
      'For any question about this charter, your health data or the exercise of your rights: contact@medisecours.batirlepays.com, or the platform’s contact form. We reply within one (1) business day.',
      'The Personal Data Protection Authority (APDP), created by Law No. 2024/017 of 23 December 2024, is competent for any complaint relating to processing of your personal data.',
      'The Ministry of Public Health (MINSANTE) is competent for any breach relating to the quality and safety of care.',
    ],
  },
};

const LOCALES = path.join(__dirname, '..', 'src', 'i18n', 'locales');

const sectionLabelsFr = {
  cadre: 'Cadre juridique applicable',
  donnees: 'Nature des données traitées',
  bases: 'Base légale et finalités',
  principes: 'Principes du traitement',
  secret: 'Secret médical et accès professionnel',
  droits: 'Vos droits',
  securite: 'Hébergement et sécurité',
  destinataires: 'Destinataires des données',
  limites: 'Limites et responsabilités',
  contact: 'Autorités de contrôle et contact',
};
const sectionLabelsEn = {
  cadre: 'Applicable legal framework',
  donnees: 'Data we process',
  bases: 'Legal basis and purposes',
  principes: 'Processing principles',
  secret: 'Medical secrecy and professional access',
  droits: 'Your rights',
  securite: 'Hosting and security',
  destinataires: 'Recipients of data',
  limites: 'Limitations and responsibilities',
  contact: 'Supervisory authorities and contact',
};

for (const [lang, block] of [['fr', { data: fr, labels: sectionLabelsFr }], ['en', { data: en, labels: sectionLabelsEn }]]) {
  const f = path.join(LOCALES, lang, 'visitor.json');
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  j.visitor.legal.healthData = {
    title: block.data.title,
    intro: block.data.intro,
    sections: block.data.sections,
  };
  for (const [id, label] of Object.entries(block.labels)) {
    j.visitor.legal[`healthData${id.charAt(0).toUpperCase()}${id.slice(1)}`] = label;
  }
  fs.writeFileSync(f, JSON.stringify(j, null, 2) + '\n');
  console.log(lang, 'legal.healthData sections:', Object.keys(block.data.sections).length);
}
