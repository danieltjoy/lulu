import html2canvas from "html2canvas-pro";
import { jsPDF } from "jspdf";
import { calculatePdfPageCount } from "./sleepValidation";

export async function generatePDF(element: HTMLElement, filename: string) {
  if (!element || element.scrollHeight === 0 || element.scrollWidth === 0) {
    throw new Error("Report content is not ready for PDF export.");
  }

  try {
    // Cap scale so tall reports do not exceed mobile Safari/Chrome max canvas height (~4096-16384px)
    const maxSafeCanvasHeight = 8000;
    const desiredScale = element.scrollHeight * 2 > maxSafeCanvasHeight ? 1.25 : 2;

    const canvas = await html2canvas(element, {
      scale: desiredScale,
      useCORS: true,
      windowWidth: Math.max(element.scrollWidth, 720),
      windowHeight: element.scrollHeight
    });

    if (canvas.width === 0 || canvas.height === 0) {
      throw new Error("Rendered PDF canvas was empty.");
    }

    const imgData = canvas.toDataURL('image/jpeg', 0.96);

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4'
    });

    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
    const pageHeight = pdf.internal.pageSize.getHeight();
    const totalPages = calculatePdfPageCount(pdfHeight, pageHeight);

    for (let pageIndex = 0; pageIndex < totalPages; pageIndex++) {
      if (pageIndex > 0) {
        pdf.addPage();
      }
      const position = -(pageIndex * pageHeight);
      pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, pdfHeight);
    }

    const safeFilename = (filename || 'Sleep_Plan.pdf').replace(/[^a-zA-Z0-9._\-]/g, '_');
    pdf.save(safeFilename);
  } catch (error) {
    console.error("PDF generation failed", error);
    throw error;
  }
}
