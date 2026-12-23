import { readFileSync } from 'node:fs';

// Legacy tests isolate named function ranges, not browser script execution.
// Restore the original source ordering for those static test fixtures only.
export function readAlicerceSource() {
  let source = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const [marker, asset] of [
    ['GASTOS_PAGE', 'alicerce-gastos-page.js'],
    ['FINANCIAL_VISION', 'alicerce-financial-vision.js']
  ]) {
    const placeholder = '/* ALICERCE_MODULE:' + marker + ' */';
    if (!source.includes(placeholder)) throw new Error('Missing source fixture: ' + marker);
    source = source.replace(placeholder, () => readFileSync(new URL('../assets/' + asset, import.meta.url), 'utf8'));
  }
  return source;
}
