import { mkdir, writeFile } from 'node:fs/promises';
import { demoInvoice, demoOrder, demoReceipts } from '../lib/sample.js';

function pdf(content) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
    '<< /Length ' + Buffer.byteLength(content) + ' >>\nstream\n' + content + '\nendstream'
  ];
  let file = '%PDF-1.4\n';
  const offsets = ['0000000000 65535 f '];
  objects.forEach((object, i) => {
    offsets.push(String(Buffer.byteLength(file)).padStart(10, '0') + ' 00000 n ');
    file += (i + 1) + ' 0 obj\n' + object + '\nendobj\n';
  });
  return file + 'xref\n0 7\n' + offsets.join('\n') + '\ntrailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n' + Buffer.byteLength(file) + '\n%%EOF\n';
}

function createInvoice(id, lines, layout = 'standard') {
  const alternate = layout === 'quantity-first';
  const compact = layout === 'no-total';
  const operations = ['0.10 0.14 0.22 rg'];
  const text = (x, y, value, size = 12, font = 'F1') => {
    const safe = String(value).replace(/[\\()]/g, char => '\\' + char);
    operations.push(`BT /${font} ${size} Tf ${x} ${y} Td (${safe}) Tj ET`);
  };
  const rule = y => operations.push('0.77 0.82 0.88 RG 0.8 w 45 ' + y + ' m 565 ' + y + ' l S');
  text(45, 740, alternate ? 'Meridian Works' : compact ? 'Pine Industrial Trading' : 'Aster Industrial Supply', 22, 'F2');
  text(alternate ? 45 : 425, alternate ? 695 : 740, 'INVOICE', 17, 'F2');
  text(45, 665, id, 13, 'F2');
  text(45, 644, 'Synthetic sample document');
  text(compact ? 425 : 45, 625, compact ? 'Amounts in INR' : 'Currency: INR');
  rule(597);
  const headers = alternate ? ['Qty', 'Unit', 'Description', 'Unit price', 'Amount'] : ['Description', 'Qty', 'Unit', 'Unit price', 'Amount'];
  if (compact) headers.pop();
  const coordinates = alternate ? [45, 105, 155, 420, 500] : compact ? [90, 340, 405, 478] : [45, 300, 350, 420, 500];
  headers.forEach((value, i) => text(coordinates[i], 575, value, 11, 'F2'));
  lines.forEach((line, index) => {
    const { description, quantity, unit, unitPrice } = line;
    const fields = alternate ? [quantity, unit, description, unitPrice] : [description, quantity, unit, unitPrice];
    if (!compact) fields.push((Number(quantity) * Number(unitPrice)).toFixed(2));
    fields.forEach((value, i) => text(coordinates[i], 545 - (compact ? 36 : 29) * index, value));
  });
  rule(553 - (compact ? 36 : 29) * lines.length);
  text(45, 490 - 29 * lines.length, 'For evaluation only');
  return pdf(operations.join('\n'));
}

const heldOut = [
  { id: 'held-out-a', layout: 'quantity-first', lines: [
    { ...demoInvoice[0], description: 'SS Flange', expectedId: 'PO-001', flags: ['price', 'quantity'] },
    { ...demoInvoice[1], expectedId: 'PO-002', flags: [] }
  ] },
  { id: 'held-out-b', layout: 'no-total', lines: [
    { ...demoInvoice[1], description: 'Nitrile gloves', unitPrice: '13', expectedId: 'PO-002', flags: ['price'] },
    { ...demoInvoice[2], expectedId: 'PO-003', flags: [] },
    { ...demoInvoice[3], description: 'CLR packing tape', quantity: '26', expectedId: 'PO-004', flags: ['quantity'] }
  ] }
];

for (const folder of ['fixtures/demo', 'fixtures/evaluation']) await mkdir(folder, { recursive: true });
await Promise.all([
  writeFile('fixtures/demo/invoice.pdf', createInvoice('INV-2026-0042', demoInvoice)),
  writeFile('fixtures/demo/purchase-order.csv', demoOrder),
  writeFile('fixtures/demo/goods-receipt.csv', demoReceipts),
  writeFile('fixtures/evaluation/expected.json', JSON.stringify(heldOut.map(({ id, lines }) => ({ id, lines })), null, 2) + '\n'),
  ...heldOut.map(({ id, lines, layout }) => writeFile('fixtures/evaluation/' + id + '.pdf', createInvoice('EVAL-' + id.slice(-1).toUpperCase(), lines, layout)))
]);
