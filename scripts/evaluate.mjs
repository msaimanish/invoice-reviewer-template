import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { checks, compatible, invoiceItem, loadOrder, makeReview, normalize } from '../lib/review.js';
import { parseInvoiceText } from '../lib/pdf-rows.js';
import { demoOrder, demoReceipts } from '../lib/sample.js';

const evaluationUrl = process.env.EVALUATION_URL;
const access = process.env.REVIEW_ACCESS_CODE;
const order = loadOrder(demoOrder, demoReceipts);
const cases = JSON.parse(await readFile('fixtures/evaluation/expected.json', 'utf8'));
const methods = new Map();
const kinds = ['price', 'quantity'];

function collect(mode, expected, actual) {
  const stats = methods.get(mode) ?? {
    lines: 0, extracted: 0, pending: 0, falseFlags: 0,
    price: { actual: 0, missed: 0 }, quantity: { actual: 0, missed: 0 }
  };
  const available = [...actual];
  for (const truth of expected) {
    stats.lines++;
    const index = available.findIndex(line => normalize(line.description) === normalize(truth.description));
    const [line] = index < 0 ? [] : available.splice(index, 1);
    if (line) stats.extracted++;
    if (line && !line.match) stats.pending++;
    const flags = line ? checks(line, order).flags : [];
    for (const flag of kinds) {
      if (truth.flags.includes(flag)) {
        stats[flag].actual++;
        if (line?.match !== truth.expectedId || !flags.includes(flag)) stats[flag].missed++;
      }
      if (flags.includes(flag) && (!truth.flags.includes(flag) || line.match !== truth.expectedId)) stats.falseFlags++;
    }
  }
  for (const line of available) stats.falseFlags += checks(line, order).flags.length;
  methods.set(mode, stats);
}

for (const testCase of cases) {
  const path = 'fixtures/evaluation/' + testCase.id + '.pdf';
  const ocr = JSON.parse(execFileSync('swift', ['scripts/ocr.swift', path], { encoding: 'utf8' }));
  let baseline = [];
  try {
    baseline = parseInvoiceText(ocr).map(invoiceItem).map(line => {
      const matches = order.filter(item => compatible(line, item) && normalize(line.description) === normalize(item.description));
      return { ...line, match: matches.length === 1 ? matches[0].id : null };
    });
  } catch (error) { console.error(testCase.id + ' OCR parsing: ' + error.message); }
  collect('OCR + exact matching', testCase.lines, baseline);

  if (evaluationUrl) {
    const form = new FormData();
    form.set('invoice', new Blob([await readFile(path)], { type: 'application/pdf' }), testCase.id + '.pdf');
    form.set('order', new Blob([demoOrder]), 'purchase-order.csv');
    form.set('receipt', new Blob([demoReceipts]), 'goods-receipt.csv');
    const response = await fetch(new URL('/api/review', evaluationUrl), {
      method: 'POST', headers: access ? { 'X-Review-Code': access } : {}, body: form, signal: AbortSignal.timeout(58_000)
    });
    const body = await response.json();
    if (!response.ok) throw new Error(testCase.id + ' AI request failed (' + response.status + '): ' + body.error);
    const lines = makeReview(body.lines.map(invoiceItem), order);
    collect('AI before review', testCase.lines, lines);
    collect('AI after simulated confirmation', testCase.lines, lines.map(line => {
      const truth = testCase.lines.find(truth => normalize(truth.description) === normalize(line.description));
      const item = order.find(candidate => candidate.id === truth?.expectedId && compatible(line, candidate));
      return !line.match && item ? { ...line, match: item.id } : line;
    }));
  }
}
console.table([...methods].map(([method, stats]) => ({
  method, 'Extracted lines': stats.extracted + '/' + stats.lines, 'Pending matches': stats.pending,
  'Missed price': stats.price.missed + '/' + stats.price.actual,
  'Missed quantity': stats.quantity.missed + '/' + stats.quantity.actual, 'False flags': stats.falseFlags
})));
if (!evaluationUrl) console.log('Set EVALUATION_URL to include live AI. Add REVIEW_ACCESS_CODE for a private instance.');
