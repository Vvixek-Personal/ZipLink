import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyDocumentTextCoverage,
  classifyPdfPageText,
  estimateExportImageBytes,
  extractPageTextFromItems,
  formatExtractedPages,
  formatPageExportFilename,
  hasPdfMagicHeader,
  isPdfFilename,
  parsePageRange,
  PDF_IMAGE_EXPORT_LIMITS,
  resolveExportScale,
  sanitizePdfExportBaseName,
  searchPdfPagesText,
  validateAndComputeRenderDimensions,
} from '../src/shared/pdfUtils.ts';

test('PDF filename and magic header helpers identify valid PDFs and sanitize export filenames', () => {
  assert.equal(isPdfFilename('docs/Report.PDF'), true);
  assert.equal(isPdfFilename('src/index.ts'), false);

  assert.equal(hasPdfMagicHeader(new TextEncoder().encode('%PDF-1.7\n...')), true);
  assert.equal(hasPdfMagicHeader(new TextEncoder().encode('   \n%PDF-1.4\n')), true);
  assert.equal(hasPdfMagicHeader(new TextEncoder().encode('<html>not pdf</html>')), false);
  assert.equal(hasPdfMagicHeader(new Uint8Array([0x25, 0x50, 0x44])), false);

  assert.equal(sanitizePdfExportBaseName('folder/My Document (v2).pdf'), 'My-Document-v2');
  assert.equal(
    formatPageExportFilename('document.pdf', 1, 'png'),
    'document-page-0001.png',
  );
  assert.equal(
    formatPageExportFilename('quarterly report.pdf', 12, 'jpeg'),
    'quarterly-report-page-0012.jpg',
  );
});

test('parsePageRange validates ranges, deduplicates, and rejects out-of-bounds inputs', () => {
  assert.deepEqual(parsePageRange('1-3, 5, 2', 6), {
    pages: [1, 2, 3, 5],
    error: null,
  });
  assert.equal(parsePageRange('', 5).pages.length, 0);
  assert.match(parsePageRange('5-2', 5).error ?? '', /start page greater/i);
  assert.match(parsePageRange('1-10', 5).error ?? '', /exceeds/i);
  assert.match(parsePageRange('abc', 5).error ?? '', /could not parse/i);
});

test('extractPageTextFromItems, classification, and search work across text, scanned, and hybrid pages', () => {
  const page1Text = extractPageTextFromItems([
    { str: 'ZipLink Architecture Guide', hasEOL: true },
    { str: 'First page overview token-alpha', hasEOL: true },
  ]);
  const page2Text = extractPageTextFromItems([{ str: '', hasEOL: false }]);
  const page3Text = extractPageTextFromItems([
    { str: 'Third page appendix', hasEOL: true },
    { str: 'Final summary token-alpha', hasEOL: true },
  ]);

  assert.equal(classifyPdfPageText(page1Text).kind, 'text');
  assert.equal(classifyPdfPageText(page2Text).kind, 'scanned');
  assert.equal(classifyPdfPageText(page3Text).kind, 'text');

  const coverage = classifyDocumentTextCoverage(['text', 'scanned', 'text'], 3);
  assert.equal(coverage.kind, 'hybrid');
  assert.equal(coverage.textPageCount, 2);
  assert.equal(coverage.scannedPageCount, 1);

  assert.equal(classifyDocumentTextCoverage(['scanned', 'scanned'], 2).kind, 'scanned');
  assert.equal(classifyDocumentTextCoverage(['text', 'text'], 2).kind, 'text');
  assert.equal(classifyDocumentTextCoverage([], 0).kind, 'unknown');

  const matches = searchPdfPagesText({ 1: page1Text, 2: page2Text, 3: page3Text }, 'token-alpha', 3);
  assert.equal(matches.length, 2);
  assert.equal(matches[0].pageNumber, 1);
  assert.equal(matches[1].pageNumber, 3);
});

test('formatExtractedPages preserves page number headings in .txt and .md exports', () => {
  const txt = formatExtractedPages({
    filename: 'brief.pdf',
    format: 'txt',
    pages: [
      { pageNumber: 1, text: 'Alpha section' },
      { pageNumber: 3, text: 'Gamma section' },
    ],
  });
  assert.match(txt, /^## Page 1\nAlpha section\n\n## Page 3\nGamma section\n$/);

  const md = formatExtractedPages({
    filename: 'brief.pdf',
    format: 'md',
    pages: [{ pageNumber: 2, text: 'OCR recognized line', source: 'ocr' }],
  });
  assert.match(md, /# Extracted text: brief\.pdf/);
  assert.match(md, /## Page 2 \(OCR\)\nOCR recognized line/);
});

test('Image export dimension limits and size estimates protect memory on oversized pages', () => {
  assert.equal(resolveExportScale('standard'), PDF_IMAGE_EXPORT_LIMITS.STANDARD_SCALE);
  assert.equal(resolveExportScale('high'), PDF_IMAGE_EXPORT_LIMITS.HIGH_SCALE);

  const normal = validateAndComputeRenderDimensions(
    612,
    792,
    PDF_IMAGE_EXPORT_LIMITS.STANDARD_SCALE,
  );
  assert.equal(normal.ok, true);
  if (normal.ok) {
    assert.equal(normal.widthPx, 918);
    assert.equal(normal.heightPx, 1188);
    const est = estimateExportImageBytes({
      widthPx: normal.widthPx,
      heightPx: normal.heightPx,
      format: 'png',
      pageCount: 3,
    });
    assert.ok(est.perPageBytes > 16 * 1024);
    assert.equal(est.totalEstimatedBytes, est.perPageBytes * 3);
  }

  const tooBig = validateAndComputeRenderDimensions(
    12000,
    12000,
    PDF_IMAGE_EXPORT_LIMITS.HIGH_SCALE,
  );
  assert.equal(tooBig.ok, false);
  if (!tooBig.ok) {
    assert.match(tooBig.reason, /exceeding/i);
  }
});
