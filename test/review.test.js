import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { parseInvoiceText, textPages } from '../lib/pdf-rows.js';
import { checks, exportReview, invoiceItem, loadOrder, makeReview, parseCsv, summarize } from '../lib/review.js';
import { demoInvoice, demoOrder, demoReceipts } from '../lib/sample.js';

test('reads the actual sample PDF and finds the two independent discrepancies', async () => {
  const task = getDocument({
    data: new Uint8Array(await readFile('fixtures/demo/invoice.pdf')),
    standardFontDataUrl: 'node_modules/pdfjs-dist/standard_fonts/'
  });
  try {
    const extracted = parseInvoiceText(await textPages(await task.promise));
    assert.deepEqual(extracted, demoInvoice);
    const order = loadOrder(demoOrder, demoReceipts);
    const lines = makeReview(extracted.map(invoiceItem), order);
    assert.deepEqual(summarize(lines, order), { flagged: 1, flags: 2, clear: 2, pending: 1 });
    assert.deepEqual(checks(lines[0], order).flags, ['price', 'quantity']);
    assert.equal(lines[2].suggestion, 'PO-003');
    assert.deepEqual(checks(lines[2], order), { status: 'pending', item: null, flags: [] });
    lines[2].match = 'PO-003';
    assert.equal(checks(lines[2], order).status, 'clear');
  } finally { await task.destroy(); }
});

test('joins partial receipts and checks decimal quantities exactly', () => {
  const order = loadOrder('line_id,description,ordered_qty,unit_price,unit,currency\nA,Valve,1.1,2.1234,ea,INR',
    'line_id,received_qty\nA,0.1\nA,1');
  const [line] = makeReview([invoiceItem({ description: 'Valve', quantity: '1.100', unitPrice: '2.1234', unit: 'pieces', currency: 'inr' })], order);
  assert.equal(checks(line, order).status, 'clear');
  assert.throws(() => loadOrder(demoOrder, 'line_id,received_qty\nOTHER,5'), /missing from the purchase order/);
});

test('leaves duplicate exact claims and incompatible AI suggestions pending', () => {
  const order = loadOrder(demoOrder, demoReceipts);
  const extracted = [demoInvoice[0], demoInvoice[0], { ...demoInvoice[1], currency: 'EUR', suggestedId: 'PO-002' }];
  const lines = makeReview(extracted.map(invoiceItem), order);
  assert.deepEqual(lines.map(line => line.match), [null, null, null]);
  assert.equal(lines[2].suggestion, null);
});

test('parses quoted CSV fields and keeps exported descriptions inert', () => {
  assert.deepEqual(parseCsv('a,b\r\n"x,y","She said ""yes"""\r\n'), [['a', 'b'], ['x,y', 'She said "yes"']]);
  assert.throws(() => parseCsv('a,b\n"bad,b'), /unclosed/);
  const order = loadOrder(demoOrder, demoReceipts);
  const [line] = makeReview([invoiceItem({ ...demoInvoice[0], description: '=1+1' })], order);
  assert.match(exportReview([line], order), /"'=1\+1"/);
});

test('does not run a rule against a suggested match until the reviewer confirms it', () => {
  const order = loadOrder(demoOrder, demoReceipts);
  const [line] = makeReview([invoiceItem({ ...demoInvoice[0], description: 'SS Flange', suggestedId: 'PO-001' })], order);
  assert.equal(line.aiSuggestion, true);
  assert.equal(checks(line, order).status, 'pending');
  assert.deepEqual(checks({ ...line, match: line.suggestion, confirmedBy: 'human' }, order).flags, ['price', 'quantity']);
});
