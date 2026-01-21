import fs from 'fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

async function extractText(pdfPath) {
  const dataBuffer = new Uint8Array(fs.readFileSync(pdfPath));
  const loadingTask = getDocument({ data: dataBuffer });
  const pdfDocument = await loadingTask.promise;

  let fullText = '';
  const numPages = pdfDocument.numPages;

  for (let i = 1; i <= numPages; i++) {
    const page = await pdfDocument.getPage(i);
    const textContent = await page.getTextContent();
    const pageText = textContent.items.map(item => item.str).join(' ');
    fullText += pageText + '\n';
  }

  return { text: fullText, numPages };
}

extractText('./2026-01/滴滴电子发票A (1).pdf').then(result => {
  console.log('=== PDF 文本内容 ===');
  console.log(result.text);
  console.log('\n=== 总页数:', result.numPages);
}).catch(err => {
  console.error('Error:', err);
});
