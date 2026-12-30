import type { jsPDF } from 'jspdf';

export const PDF_FONT_FAMILY = 'Roboto';

let fontDataPromise: Promise<{ regular: string; bold: string }> | null = null;

function loadRobotoFontData(): Promise<{ regular: string; bold: string }> {
  if (!fontDataPromise) {
    fontDataPromise = Promise.all([
      import('./fonts/robotoRegularBase64'),
      import('./fonts/robotoBoldBase64'),
    ]).then(([regularMod, boldMod]) => ({
      regular: regularMod.ROBOTO_REGULAR_BASE64,
      bold: boldMod.ROBOTO_BOLD_BASE64,
    }));
  }
  return fontDataPromise;
}

export async function registerVietnameseFonts(doc: jsPDF): Promise<void> {
  const { regular, bold } = await loadRobotoFontData();

  doc.addFileToVFS('Roboto-Regular.ttf', regular);
  doc.addFont('Roboto-Regular.ttf', PDF_FONT_FAMILY, 'normal');

  doc.addFileToVFS('Roboto-Bold.ttf', bold);
  doc.addFont('Roboto-Bold.ttf', PDF_FONT_FAMILY, 'bold');

  doc.setFont(PDF_FONT_FAMILY, 'normal');
}
