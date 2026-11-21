# Gestion des hospitalisations

Ce document fixe les règles métier du module. Il s'appuie sur les pratiques réelles
des hôpitaux francophones, sur les événements ADT HL7 v2 et sur la réglementation
camerounaise, notamment les directives du ministère de la Santé sur l'accueil des
patients.

## Principe directeur

Deux parcours distincts sont suivis en parallèle :

1. le parcours clinique, qui commence dès l'arrivée du patient, y compris en urgence ;
2. le parcours administratif, qui est régularisé dès que possible.

Un patient pris en charge pour une urgence vitale ne doit jamais attendre un
paiement. La décision médicale de sortie et l'autorisation de quitter l'établissement
sont donc deux états séparés. La sortie clinique peut être signée même si le solde
est encore ouvert, et une décharge sociale peut lever le blocage de la porte.

## Parcours d'un séjour

1. **Enregistrement** : le patient est inscrit au bureau des entrées. Les modes
   d'entrée sont : programmé, consultation, urgence, transfert interne, transfert
   d'un autre établissement et naissance dans l'établissement.
2. **Admission clinique** : le service, la chambre et le lit sont attribués. Le
   médecin traitant et le diagnostic d'entrée sont renseignés. Un lit peut rester
   non attribué en cas de surcharge, conformément à la pratique réelle.
3. **Séjour** : les changements de service, de chambre ou de lit sont tracés. Le
   garde-malade est enregistré avec son lien de parenté, son type de présence et,
   si le service l'autorise, son couchage. La caution, les acompte et les prestations
   sont suivis séparément.
4. **Sortie** : le médecin prononce la sortie. Les motifs retenus sont : guérison,
   amélioration, état stationnaire, transfert, décès, sortie contre avis médical,
   départ à la demande et retour à domicile avec accompagnement. La destination et
   le moyen de transport sont renseignés.
5. **Signature** : le bulletin de sortie porte le cachet officiel de l'établissement,
   les dates d'entrée et de sortie, le service, le lit, le médecin référent et le
   médecin traitant. Il est envoyé au patient par email et une notification push
   l'accompagne.
6. **Archivage** : le dossier passe du service au bureau des archives. La cote, la
   date de transfert, la conservation et les prêts sont suivis.

## États d'un séjour

`EN_ATTENTE`, `ADMIS`, `HOSPITALISE`, `TRANSFERE`, `SORTIE_PREVUE`, `SORTI`, `DECES`,
`CONTRE_AVIS`, `ANNULE`.

Les états d'un lit suivent la table HL7 0116 : `LIBRE`, `OCCUPE`, `NETTOYAGE`,
`RESERVE`, `ISOLEMENT`, `HORS_SERVICE`. La sortie déclenche automatiquement le passage
en nettoyage, puis le lit redevient libre après validation par le personnel.

## Configuration par établissement

Chaque établissement possède sa propre configuration :

- services et unités, avec code, type, ordre d'affichage et responsable ;
- chambres, rattachées à un service, avec catégorie de confort et tarif de nuit ;
- lits, rattachés à une chambre, avec état et type ;
- options de confort, avec libellé et tarif ;
- règles : préfixe du numéro de séjour, devise, caution par défaut, durée de
  conservation des archives, présence des gardes-malades, liste des services où le
  couchage est autorisé.

Cette configuration permet à un centre de santé de n'utiliser qu'un service et deux
lits, et à un hôpital général de décrire tous ses services, ses blocs et ses chambres
VIP.

## Recherche

La recherche porte sur le numéro de séjour, le nom, le prénom, le téléphone, le
diagnostic, le service, la chambre et le lit. Les noms sont enregistrés dans une
colonne normalisée sans accents et en minuscules, indexée, pour retrouver un patient
dès les premières lettres, même sur une base volumineuse. Les filtres combinent service, état,
motif d'entrée, motif de sortie, présence du garde-malade, plage de dates, solde
ouvert et archivage.

## Sources

- Directives du ministère de la Santé du Cameroun sur l'accueil des patients.
- CHRACERH Yaoundé, procédures d'admission et de sortie et règlement des gardes-malades.
- Hôpital Général de Douala, tarifs d'hospitalisation.
- HL7 v2.9, chapitre 3, événements ADT et segments PID, PV1, PV2, NK1, DG1.
- Table HL7 0116, états des lits.
- HAS, contenu du document de sortie, 2014.
- Arrêté 003/1250 du 15 septembre 2017, dossier physique du malade.
- OpenMRS, vue service et gestion des lits.
