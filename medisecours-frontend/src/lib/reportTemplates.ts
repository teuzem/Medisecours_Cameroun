/**
 * Modèles de compte rendu d'imagerie (clichés courants en cabinet et en
 * hôpital de district). Le texte inséré est modifiable avant signature.
 */
export type ReportTemplate = {
  /** Clé i18n du libellé : personnel.imagerie.rapport.<labelKey> */
  labelKey: string
  body: string
}

const FR: ReportTemplate[] = [
  {
    labelKey: 'thoraxNormal',
    body: [
      'Thorax de face en inspiration :',
      '- Parenchyme pulmonaire sans foyer ni épanchement pleural',
      '- Silhouette cardio-médiastinale de taille et de conformation normales',
      '- Hiles et culs-de-sac pleuraux libres',
      '- Coupoles diaphragmatiques d’aspect normal',
      '- Aucune anomalie des parties osseuses et des parties molles',
      '',
      'Conclusion : examen thoracique sans anomalie décelable.',
    ].join('\n'),
  },
  {
    labelKey: 'abdomenNormal',
    body: [
      'Abdomen sans préparation, de face debout :',
      '- Aérocolie diffuse non significative',
      '- Pas de niveau hydro-aérique ni de pneumopéritoine',
      '- Pas d’opacité calcique suspecte',
      '- Cadre osseux sans particularité',
      '',
      'Conclusion : ASP sans anomalie décelable.',
    ].join('\n'),
  },
  {
    labelKey: 'rachisNormal',
    body: [
      'Rachis lombaire de face et de profil :',
      '- Alignement des corps vertébraux conservé',
      '- Pas de fracture ni de tassement vertébral',
      '- Pas d’ostéophytose significative',
      '- Interlignes discales conservées',
      '- Pas d’anomalie des éléments postérieurs',
      '',
      'Conclusion : rachis lombaire sans lésion décelable.',
    ].join('\n'),
  },
  {
    labelKey: 'membreNormal',
    body: [
      'Membre de face et de profil :',
      '- Pas de fracture ni de luxation',
      '- Interlignes articulaires conservées',
      '- Structuration osseuse normale',
      '- Parties molles sans particularité',
      '',
      'Conclusion : pas de lésion traumatique décelable.',
    ].join('\n'),
  },
  {
    labelKey: 'echoObstetricale',
    body: [
      'Échographie obstétricale systématique :',
      '- Biométries : DBP … ; PC … ; PA … ; longueur fémorale … (SA …)',
      '- Activité cardiaque régulière, mouvements actifs présents',
      '- Quantité de liquide amniotique normale',
      '- Placenta : aspect et topographie normaux',
      '- Terme estimé : … SA',
      '',
      'Conclusion : échographie obstétricale normale pour le terme.',
    ].join('\n'),
  },
]

const EN: ReportTemplate[] = [
  {
    labelKey: 'thoraxNormal',
    body: [
      'Frontal chest radiograph, inspiratory effort :',
      '- Lung fields clear of focal consolidation or pleural effusion',
      '- Cardiomediastinal silhouette normal in size and shape',
      '- Hila and costophrenic angles free',
      '- Diaphragmatic contours normal',
      '- No abnormality of the bony structures or soft tissues',
      '',
      'Conclusion : chest radiograph shows no detectable abnormality.',
    ].join('\n'),
  },
  {
    labelKey: 'abdomenNormal',
    body: [
      'Erect frontal abdominal radiograph :',
      '- Non-significant diffuse colonic gas',
      '- No air-fluid level or pneumoperitoneum',
      '- No suspicious calcific opacity',
      '- Bony framework unremarkable',
      '',
      'Conclusion : abdominal radiograph is unremarkable.',
    ].join('\n'),
  },
  {
    labelKey: 'rachisNormal',
    body: [
      'Lumbar spine, frontal and lateral views :',
      '- Preserved vertebral alignment',
      '- No fracture or vertebral compression',
      '- No significant osteophytosis',
      '- Preserved disc spaces',
      '- No abnormality of the posterior elements',
      '',
      'Conclusion : lumbar spine shows no lesion.',
    ].join('\n'),
  },
  {
    labelKey: 'membreNormal',
    body: [
      'Limb radiograph, frontal and lateral views :',
      '- No fracture or dislocation',
      '- Preserved joint spaces',
      '- Normal bone structure',
      '- Soft tissues unremarkable',
      '',
      'Conclusion : no traumatic lesion detected.',
    ].join('\n'),
  },
  {
    labelKey: 'echoObstetricale',
    body: [
      'Routine obstetric ultrasound :',
      '- Biometry : BPD … ; HC … ; AC … ; femur length … (GA …)',
      '- Regular cardiac activity, active fetal movements',
      '- Normal amniotic fluid volume',
      '- Placenta : normal appearance and location',
      '- Estimated gestational age : … weeks',
      '',
      'Conclusion : obstetric ultrasound normal for gestational age.',
    ].join('\n'),
  },
]

export function reportTemplates(locale: string): ReportTemplate[] {
  return locale.toLowerCase().startsWith('fr') ? FR : EN
}
