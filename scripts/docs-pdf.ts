/**
 * Render one or more Markdown files into a single print-quality PDF.
 *
 *   bun scripts/docs-pdf.ts <out.pdf> <part1.md> [part2.md …]
 *
 * Markdown → HTML via `marked`, HTML → PDF via Playwright's headless Chromium.
 * Each extra input file starts on a new page.
 */
import { chromium } from '@playwright/test';
import { marked } from 'marked';

const [out, ...inputs] = process.argv.slice(2);
if (!out || inputs.length === 0) {
  console.error('usage: bun scripts/docs-pdf.ts <out.pdf> <file.md> [more.md …]');
  process.exit(2);
}

const sections: string[] = [];
for (const [i, file] of inputs.entries()) {
  const html = await marked.parse(await Bun.file(file).text(), { gfm: true });
  sections.push(`<section class="${i > 0 ? 'new-part' : ''}">${html}</section>`);
}

const css = /* css */ `
  @page { size: A4; margin: 16mm 14mm 18mm 14mm; }
  * { box-sizing: border-box; }
  body { font: 10.5pt/1.5 -apple-system, "Segoe UI", Helvetica, Arial, sans-serif; color: #1f2328; }
  h1 { font-size: 20pt; margin: 0 0 10px; padding-bottom: 6px; border-bottom: 2px solid #da552f; color: #111; }
  h1:not(:first-child) { break-before: page; }
  h2 { font-size: 14pt; margin: 22px 0 8px; color: #da552f; break-after: avoid; }
  h3 { font-size: 11.5pt; margin: 16px 0 6px; break-after: avoid; }
  p, li { orphans: 3; widows: 3; }
  blockquote { margin: 8px 0; padding: 6px 12px; border-left: 4px solid #da552f; background: #fff6f3; color: #444; }
  code { font: 9pt/1.4 "SF Mono", Menlo, Consolas, monospace; background: #f3f4f6; padding: 1px 4px; border-radius: 3px; }
  pre { background: #0f172a; color: #e2e8f0; padding: 10px 12px; border-radius: 6px; white-space: pre-wrap; word-break: break-word; break-inside: avoid; }
  pre code { background: none; color: inherit; padding: 0; }
  table { width: 100%; border-collapse: collapse; margin: 8px 0 14px; font-size: 8.8pt; }
  th, td { border: 1px solid #d0d7de; padding: 4px 6px; vertical-align: top; text-align: left; }
  th { background: #f6f8fa; }
  tr { break-inside: avoid; }
  hr { border: 0; border-top: 1px solid #e5e7eb; margin: 16px 0; }
  .new-part { break-before: page; }
  a { color: #0969da; text-decoration: none; }
`;

const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${sections.join('\n')}</body></html>`;
// Keep the intermediate HTML beside the PDF: handy for reading in a browser and for visual QA.
await Bun.write(out.replace(/\.pdf$/i, '.html'), html);

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: 'load' });
  await page.pdf({
    path: out,
    format: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    footerTemplate:
      '<div style="width:100%;font-size:8px;color:#888;text-align:center;">Product Hunt QA · page <span class="pageNumber"></span> / <span class="totalPages"></span></div>',
    margin: { top: '16mm', bottom: '18mm', left: '14mm', right: '14mm' },
  });
} finally {
  await browser.close();
}
console.log(`PDF written: ${out}`);
