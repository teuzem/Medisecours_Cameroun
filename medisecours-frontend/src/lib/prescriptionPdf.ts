/**
 * Génération PDF d'une ordonnance - partagée entre PrescriptionDetailModal
 * (aperçu, téléchargement) et PrescriptionPreview.
 *
 * Le template A4 (#prescription-pdf-content) est cloné hors écran, capturé via
 * html2canvas puis converti en PDF A4 multipages via jsPDF (le canvas est
 * découpé en tranches de hauteur A4 pour les ordonnances longues).
 */
import html2canvas from 'html2canvas'
import jsPDF from 'jspdf'

async function buildPrescriptionPdfBlob(element: HTMLElement): Promise<Blob> {
  const clone = element.cloneNode(true) as HTMLElement
  clone.style.position = 'fixed'
  clone.style.top = '0'
  clone.style.left = '0'
  clone.style.zIndex = '-9999'
  clone.style.transform = 'none'
  document.body.appendChild(clone)

  let canvas: HTMLCanvasElement
  try {
    canvas = await html2canvas(clone, {
      scale: 2,
      useCORS: true,
      logging: false,
      backgroundColor: '#ffffff',
    })
  } finally {
    document.body.removeChild(clone)
  }

  const pdf = new jsPDF('p', 'mm', 'a4')
  const pageWidth = pdf.internal.pageSize.getWidth() // 210 mm
  const pageHeight = pdf.internal.pageSize.getHeight() // 297 mm
  const pxPerMm = canvas.width / pageWidth
  const pageHeightPx = Math.floor(pageHeight * pxPerMm)

  let offset = 0
  let pageIndex = 0
  while (offset < canvas.height) {
    const sliceHeight = Math.min(pageHeightPx, canvas.height - offset)
    const pageCanvas = document.createElement('canvas')
    pageCanvas.width = canvas.width
    pageCanvas.height = sliceHeight
    const ctx = pageCanvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D context unavailable')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height)
    // drawImage(canvas, sx, sy, sWidth, sHeight, dx, dy, dWidth, dHeight)
    ctx.drawImage(canvas, 0, offset, canvas.width, sliceHeight, 0, 0, canvas.width, sliceHeight)

    if (pageIndex > 0) pdf.addPage()
    pdf.addImage(pageCanvas.toDataURL('image/png'), 'PNG', 0, 0, pageWidth, sliceHeight / pxPerMm)

    offset += sliceHeight
    pageIndex += 1
  }

  return pdf.output('blob')
}

/** Construit le PDF comme Blob (aperçu temps réel dans le dashboard). */
export async function buildPrescriptionPdf(element: HTMLElement): Promise<Blob> {
  return buildPrescriptionPdfBlob(element)
}

export async function downloadPrescriptionPDF(element: HTMLElement, fileName: string): Promise<void> {
  const blob = await buildPrescriptionPdfBlob(element)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  URL.revokeObjectURL(url)
}
