export const MAX_PDF_BYTES = 2_500_000;
export const MAX_CSV_BYTES = 150_000;
export const MAX_LINES = 60;

export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false, closed = false;
  const pushField = () => { row.push(field.trim()); field = ''; closed = false; };
  for (let i = 0; i <= text.length; i++) {
    const char = text[i];
    if (i === 0 && char === '\uFEFF') continue;
    if (quoted) {
      if (char === undefined) throw new Error('CSV contains an unclosed quoted field.');
      if (char === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') { quoted = false; closed = true; }
      else field += char;
    } else if (char === ',' || char === '\n' || char === '\r' || char === undefined) {
      pushField();
      if (char !== ',') {
        if (row.some(Boolean)) rows.push(row);
        row = [];
        if (char === '\r' && text[i + 1] === '\n') i++;
      }
    } else if (char === '"' && field === '' && !closed) {
      quoted = true;
    } else {
      if (char === '"' || (closed && char.trim())) throw new Error('CSV contains an invalid quoted field.');
      if (!closed) field += char;
    }
  }
  return rows;
}

function records(text, required, label, limit) {
  const [header, ...rows] = parseCsv(text);
  const names = header?.map(value => value.toLowerCase());
  if (!names || new Set(names).size !== names.length || required.some(name => !names.includes(name))) {
    throw new Error(label + ' CSV needs these columns: ' + required.join(', ') + '.');
  }
  if (rows.length > limit) throw new Error(label + ' CSV supports up to ' + limit + ' data rows.');
  return rows.map((row, index) => {
    if (row.length !== names.length) throw new Error(label + ' CSV row ' + (index + 2) + ' has the wrong number of columns.');
    return Object.fromEntries(names.map((name, i) => [name, row[i]]));
  });
}

export function decimal(value, places, label) {
  const text = String(value ?? '').trim();
  if (!/^\d{1,8}(?:\.\d+)?$/.test(text) || (text.split('.')[1]?.length || 0) > places) {
    throw new Error(label + ' must be a nonnegative number with at most ' + places + ' decimal places.');
  }
  const [whole, fraction = ''] = text.split('.');
  return Number(whole + fraction.padEnd(places, '0'));
}

export function currencyCode(value) {
  const currency = String(value ?? '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error('Currency must be a three-letter code such as INR.');
  return currency;
}

function unitCode(value) {
  const unit = String(value ?? '').trim().toLowerCase().replace(/\.$/, '');
  const aliases = { each: 'ea', units: 'ea', unit: 'ea', pcs: 'ea', pc: 'ea', pieces: 'ea', piece: 'ea', kilograms: 'kg' };
  return Object.hasOwn(aliases, unit) ? aliases[unit] : unit;
}

export function loadOrder(poCsv, receiptCsv) {
  const purchase = records(poCsv, ['line_id', 'description', 'ordered_qty', 'unit_price', 'unit', 'currency'], 'Purchase order', 100);
  const receipt = records(receiptCsv, ['line_id', 'received_qty'], 'Goods receipt', 300);
  if (!purchase.length) throw new Error('The purchase order has no line items.');
  const byId = new Map();
  for (const record of purchase) {
    const { line_id: id, description } = record;
    const unit = unitCode(record.unit);
    if (!id || id.length > 40 || !description || description.length > 200 || !unit || unit.length > 20) {
      throw new Error('Each purchase-order line needs a short ID, description, and unit.');
    }
    if (byId.has(id)) throw new Error('Duplicate purchase-order line ID: ' + id + '.');
    byId.set(id, {
      id, description, unit, currency: currencyCode(record.currency), sku: (record.sku || '').slice(0, 50),
      ordered: decimal(record.ordered_qty, 3, 'Ordered quantity'),
      price: decimal(record.unit_price, 4, 'Ordered unit price'),
      received: 0
    });
  }
  for (const record of receipt) {
    const item = byId.get(record.line_id);
    if (!item) throw new Error('Goods-receipt line ' + (record.line_id || '(blank)') + ' is missing from the purchase order.');
    item.received += decimal(record.received_qty, 3, 'Received quantity');
  }
  return [...byId.values()];
}

export function invoiceItem(data) {
  const description = typeof data.description === 'string' ? data.description.trim() : '';
  if (!description || description.length > 200) throw new Error('Enter an invoice description with up to 200 characters.');
  return {
    description, sku: typeof data.sku === 'string' ? data.sku.trim().slice(0, 50) : '',
    quantity: decimal(data.quantity, 3, 'Invoice quantity'),
    price: decimal(data.unitPrice, 4, 'Invoice unit price'),
    unit: unitCode(data.unit).slice(0, 20),
    currency: currencyCode(data.currency),
    page: Number.isInteger(data.page) && data.page > 0 ? data.page : null,
    suggestedId: typeof data.suggestedId === 'string' ? data.suggestedId.slice(0, 40) : null
  };
}

export function normalize(text) {
  return text.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function tokens(description) {
  const aliases = { ss: 'stainless', nitr: 'nitrile', gsk: 'gasket', assy: 'assembly', mtrl: 'material', clr: 'clear' };
  return new Set(normalize(description).split(' ').filter(Boolean).map(word => {
    if (Object.hasOwn(aliases, word)) return aliases[word];
    return word.length > 4 && word.endsWith('s') ? word.slice(0, -1) : word;
  }));
}

function similarity(first, second) {
  const a = tokens(first);
  const b = tokens(second);
  const shared = [...a].filter(word => b.has(word)).length;
  return shared / Math.max(1, new Set([...a, ...b]).size);
}

export function compatible(line, item) {
  return line.currency === item.currency && line.unit === item.unit;
}

export function makeReview(extracted, order) {
  const claims = new Map();
  const lines = extracted.map((line, index) => {
    const available = order.filter(item => compatible(line, item));
    const ranked = available.map(item => ({
      id: item.id, score: similarity(line.description, item.description)
    })).sort((a, b) => b.score - a.score);
    const knownSuggestion = available.find(item => item.id === line.suggestedId)?.id;
    const matches = available.filter(item => line.sku && item.sku ? normalize(line.sku) === normalize(item.sku) :
      normalize(item.description) === normalize(line.description));
    const match = matches.length === 1 ? matches[0].id : null;
    if (match) claims.set(match, (claims.get(match) || 0) + 1);
    return {
      ...line, key: index + 1, match, confirmedBy: match ? 'exact' : null,
      suggestion: match ?? knownSuggestion ?? ranked.find(item => item.score >= 0.2)?.id ?? null,
      aiSuggestion: Boolean(knownSuggestion) && !match
    };
  });
  return lines.map(line => claims.get(line.match) > 1 ? { ...line, match: null, confirmedBy: null } : line);
}

export function checks(line, order) {
  const item = order.find(row => row.id === line.match && compatible(line, row));
  if (!item) return { status: 'pending', item: null, flags: [] };
  const flags = [];
  if (line.price !== item.price) flags.push('price');
  if (line.quantity !== item.received) flags.push('quantity');
  return { status: flags.length ? 'flagged' : 'clear', item, flags };
}

export function summarize(lines, order) {
  return lines.reduce((summary, line) => {
    const { status, flags } = checks(line, order);
    summary[status]++;
    summary.flags += flags.length;
    return summary;
  }, { pending: 0, flagged: 0, clear: 0, flags: 0 });
}

export const quantityText = value => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 }).format(value / 1000);
export const priceText = (value, currency) => new Intl.NumberFormat('en-IN', {
  style: 'currency', currency, maximumFractionDigits: 4, minimumFractionDigits: 2
}).format(value / 10000);

function csvCell(value) {
  let text = String(value ?? '');
  if (typeof value === 'string' && /^[\s]*[=+\-@\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function exportReview(lines, order) {
  const headers = ['invoice_line', 'description', 'invoice_qty', 'invoice_unit_price', 'unit', 'currency', 'po_line_id', 'po_description', 'ordered_qty', 'ordered_unit_price', 'received_qty', 'status', 'flags'];
  const values = lines.map(line => {
    const { status, item, flags } = checks(line, order);
    return [line.key, line.description, line.quantity / 1000, line.price / 10000, line.unit, line.currency, item?.id,
      item?.description, item ? item.ordered / 1000 : '', item ? item.price / 10000 : '',
      item ? item.received / 1000 : '', status, flags.join('; ')];
  });
  return [headers, ...values].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
