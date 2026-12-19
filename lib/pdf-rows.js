import { MAX_LINES } from './review.js';

const amount = '[0-9]+(?:,[0-9]{3})*(?:\\.[0-9]+)?';
const number = '(' + amount + ')';
const unit = '([A-Za-z][A-Za-z0-9./-]{0,15})';
const currencyPrefix = '(?:(?:INR|USD|EUR|GBP|Rs\\.?|₹|\\$|€|£)\\s*)?';
const rowPattern = new RegExp('^(.*?)\\s+' + number + '\\s+' + unit +
  '\\s+' + currencyPrefix + number + '(?:\\s+' + currencyPrefix + amount + ')?$', 'i');
const alternate = new RegExp('^' + number + '\\s+' + unit + '\\s+(.*?)\\s+' +
  currencyPrefix + number + '(?:\\s+' + currencyPrefix + amount + ')?$', 'i');

export function parseInvoiceText(pages) {
  const allText = pages.flatMap(page => page.rows).join('\n');
  const currency = allText.match(/\b(?:currency\s*:?\s*|amounts in\s+)([A-Z]{3})\b/i)?.[1]?.toUpperCase()
    ?? allText.match(/\b(INR|USD|GBP|EUR)\b/)?.[1];
  if (!currency) throw new Error('The PDF needs a currency code such as INR. Use AI extraction for other layouts.');
  const items = [];
  for (const page of pages) {
    for (const text of page.rows) {
      let match = text.match(rowPattern);
      let description, quantity, unit, unitPrice;
      if (match) [, description, quantity, unit, unitPrice] = match;
      if (!match && (match = text.match(alternate))) [, quantity, unit, description, unitPrice] = match;
      if (!match) continue;
      description = description.replace(/^\d{1,3}[.)]?\s+/, '').trim();
      if (!description || /^(?:description|item\s+description|subtotal|total|tax|balance|amount due)\b/i.test(description)) continue;
      items.push({ description, quantity: quantity.replaceAll(',', ''), unitPrice: unitPrice.replaceAll(',', ''), unit, currency, page: page.page });
    }
  }
  if (!items.length) throw new Error('No supported line items were found. Try AI extraction for scans and other layouts.');
  if (items.length > MAX_LINES) throw new Error('An invoice can contain up to ' + MAX_LINES + ' line items.');
  return items;
}

export async function textPages(pdf) {
  if (pdf.numPages > 15) throw new Error('Upload an invoice with 15 pages or fewer.');
  const pages = [];
  for (let page = 1; page <= pdf.numPages; page++) {
    const { items } = await (await pdf.getPage(page)).getTextContent();
    const rows = [];
    for (const item of items) {
      if (!item.str?.trim()) continue;
      const y = item.transform[5];
      const row = rows.find(row => Math.abs(row.y - y) < 3);
      const word = { x: item.transform[4], text: item.str.trim() };
      if (row) row.words.push(word);
      else rows.push({ y, words: [word] });
    }
    pages.push({ page, rows: rows.sort((a, b) => b.y - a.y).map(row =>
      row.words.sort((a, b) => a.x - b.x).map(word => word.text).join(' ')) });
  }
  return pages;
}
