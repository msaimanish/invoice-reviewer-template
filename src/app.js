import { icon } from './icons.js';
import { demoInvoice, demoOrder, demoReceipts } from './lib/sample.js';
import { parseInvoiceText, textPages } from './lib/pdf-rows.js';
import {
  checks, compatible, exportReview, invoiceItem, loadOrder, makeReview,
  MAX_CSV_BYTES, MAX_PDF_BYTES, priceText, quantityText, summarize
} from './lib/review.js';

const workspace = document.querySelector('#workspace');
const dialog = document.querySelector('#dialog');
const dialogBody = document.querySelector('#dialog-body');
const toast = document.querySelector('#toast');
const documentTypes = [
  { id: 'invoice', name: 'Invoice', kind: 'PDF', icon: 'file', sample: 'invoice.pdf' },
  { id: 'order', name: 'Purchase order', kind: 'CSV', icon: 'table', sample: 'purchase-order.csv' },
  { id: 'receipt', name: 'Goods receipt', kind: 'CSV', icon: 'layers', sample: 'goods-receipt.csv' }
];
const tabs = [
  { id: 'all', label: 'All items' },
  { id: 'flagged', label: 'Discrepancies' },
  { id: 'pending', label: 'Needs review' }
];
const state = { review: null, files: {}, filter: 'all', method: 'browser', access: '', busy: false, error: '' };
let toastTimer;
let dialogReturn;

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);

function notify(message) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.add('visible');
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 3300);
}

function loadDemo(announce = false) {
  const order = loadOrder(demoOrder, demoReceipts);
  state.review = {
    title: 'INV-2026-0042', subtitle: 'Aster Industrial Supply', method: 'Sample review',
    sample: true, order, lines: makeReview(demoInvoice.map(invoiceItem), order)
  };
  state.filter = 'all';
  state.error = '';
  render();
  if (announce) notify('Sample review loaded.');
}

function render() {
  document.querySelector('.top-new').disabled = state.busy;
  workspace.innerHTML = state.review ? reviewView(state.review) : uploadView();
  if (!state.review) bindUpload();
}

function stat(label, value, name, color, detail, filter) {
  const content = '<span class="metric-top"><span class="metric-icon ' + color + '">' + icon(name, 17) +
    '</span><span>' + label + '</span></span><strong>' + value + '</strong><span class="metric-detail">' + detail + '</span>';
  return filter ? '<button class="metric" data-action="filter" data-filter="' + filter + '">' + content + '</button>'
    : '<div class="metric">' + content + '</div>';
}

function reviewView(review) {
  const totals = summarize(review.lines, review.order);
  const counts = { all: review.lines.length, ...totals };
  const lines = review.lines.filter(line => state.filter === 'all' || checks(line, review.order).status === state.filter);
  const documentBar = documentTypes.map(file => '<div class="document"><span class="doc-icon">' +
    icon(file.icon, 19) + '</span><div><strong>' + file.name + '</strong><small>' +
    escape(review.sample ? file.sample : review.files[file.id]) + '</small></div><span class="file-type">' + file.kind + '</span></div>').join('');
  const tabBar = tabs.map(tab => '<button class="tab' + (tab.id === state.filter ? ' selected' : '') +
    '" aria-pressed="' + (tab.id === state.filter) + '" data-action="filter" data-filter="' + tab.id + '">' +
    tab.label + '<span>' + counts[tab.id] + '</span></button>').join('');

  return `
    <section class="review-banner" aria-label="Current review">
      <span class="invoice-icon">${icon('receipt', 24)}</span>
      <div class="invoice-title"><div><h2>${escape(review.title)}</h2>${review.sample ? '<span class="sample-badge">Sample data</span>' : ''}</div>
      <p>${escape(review.subtitle)}</p></div>
      <button type="button" class="button outline export" data-action="export">${icon('download', 17)}<span>Export CSV</span></button>
    </section>
    <div class="document-strip" aria-label="Source documents">${documentBar}</div>
    <section class="metrics" aria-label="Review summary">
      ${stat('Invoice lines', review.lines.length, 'layers', 'teal', 'Across this invoice', 'all')}
      ${stat('Discrepancies', totals.flagged, 'alert', 'coral', totals.flags + ' price or quantity ' + (totals.flags === 1 ? 'flag' : 'flags'), 'flagged')}
      ${stat('Needs review', totals.pending, 'clock', 'amber', 'Awaiting match confirmation', 'pending')}
      ${stat('Passed checks', totals.clear, 'checkCircle', 'green', 'Price and quantity agree', 'clear')}
    </section>
    <section class="table-panel" aria-labelledby="line-heading">
      <div class="table-heading"><div><h2 id="line-heading">Line item review</h2><p>Confirm matches and inspect differences.</p></div><span class="method">${icon(review.method === 'AI extraction' ? 'spark' : 'checkCircle', 15)}${escape(review.method)}</span></div>
      <div class="tabs" aria-label="Filter line items">${tabBar}</div>
      <div class="table-scroll" tabindex="0" aria-label="Invoice line table"><table>
        <thead><tr><th scope="col">Invoice item</th><th scope="col">Invoice</th><th scope="col">Purchase order</th><th scope="col">Received</th><th scope="col">Status</th><th scope="col"><span class="sr">Action</span></th></tr></thead>
        <tbody>${lines.length ? lines.map(line => rowView(line, review.order)).join('') : '<tr><td colspan="6"><div class="empty-state">' + icon('inbox', 22) + '<p>No items in this view.</p><button class="text-button" data-action="filter" data-filter="all">View all items</button></div></td></tr>'}</tbody>
      </table></div>
      <footer class="table-foot"><span>Showing ${lines.length} of ${review.lines.length} line items</span><span>${icon('info', 15)} Checks run on confirmed matches</span></footer>
    </section>`;
}

function rowView(line, order) {
  const { status, item, flags } = checks(line, order);
  const suggestion = order.find(candidate => candidate.id === line.suggestion);
  const price = priceText(line.price, line.currency);
  const rowNote = item ? item.id + ' · ' + (line.confirmedBy === 'human' ? 'Confirmed' : 'Exact match') :
    suggestion ? 'Suggested ' + suggestion.id : 'No suggested match';
  const flagLabel = flags.map(flag => flag === 'price' ? 'Unit price' : 'Delivered qty').join(' · ');
  const statusInfo = status === 'pending' ? ['clock', 'Needs review'] : status === 'flagged' ? ['alert', 'Discrepancy'] : ['check', 'Passed'];
  return '<tr class="line-row"><td><strong>' + escape(line.description) + '</strong><small>' + escape(rowNote) + '</small></td>' +
    '<td data-label="Invoice" class="' + (flags.includes('price') ? 'value-flag' : '') + '"><strong>' + escape(price) +
    '</strong><small>' + quantityText(line.quantity) + ' ' + escape(line.unit) + ' invoiced</small></td>' +
    '<td data-label="Order">' + (item ? '<strong>' + escape(priceText(item.price, item.currency)) + '</strong><small>' +
      quantityText(item.ordered) + ' ' + escape(item.unit) + ' ordered</small>' : '<span class="muted">—</span>') + '</td>' +
    '<td data-label="Received" class="' + (flags.includes('quantity') ? 'value-flag' : '') + '">' +
    (item ? '<strong>' + quantityText(item.received) + ' ' + escape(item.unit) + '</strong>' : '<span class="muted">—</span>') + '</td>' +
    '<td><span class="status ' + status + '">' + icon(statusInfo[0], 14) + statusInfo[1] + '</span>' +
    (flagLabel ? '<small>' + flagLabel + '</small>' : '') + '</td><td><button class="row-action' +
    (status === 'pending' ? ' review-action' : '') + '" data-action="line" data-key="' + line.key +
    '" aria-label="' + (status === 'pending' ? 'Review ' : 'View ') + escape(line.description) + '">' +
    (status === 'pending' ? 'Review ' : '') + icon('chevron', 16) + '</button></td></tr>';
}

function uploadView() {
  return `<section class="upload-panel" aria-labelledby="upload-heading">
    <div class="upload-heading"><span class="invoice-icon">${icon('upload', 23)}</span><div><h2 id="upload-heading">Add your documents</h2>
    <p>Upload one invoice PDF and its two matching CSVs. Use synthetic files only.</p></div></div>
    <div class="upload-grid">${documentTypes.map(file => `<label class="upload-tile${state.files[file.id] ? ' has-file' : ''}" data-drop="${file.id}">
      <input type="file" name="${file.id}" accept=".${file.kind.toLowerCase()}" ${state.busy ? 'disabled' : ''}>
      <span class="doc-icon">${icon(file.icon, 21)}</span><strong>${file.name}</strong>
      <span class="tile-name">${escape(state.files[file.id]?.name || 'Choose or drop a ' + file.kind + ' file')}</span>
      <span class="file-type">${file.kind}</span></label>`).join('')}</div>
    <fieldset class="extract-options" ${state.busy ? 'disabled' : ''}><legend>Extraction method</legend>
      <label><input type="radio" name="method" value="browser" ${state.method === 'browser' ? 'checked' : ''}>Browser text extraction</label>
      <label><input type="radio" name="method" value="ai" ${state.method === 'ai' ? 'checked' : ''}>AI extraction</label>
      ${state.method === 'ai' ? `<p>Works with scanned invoices. Sends the invoice and purchase-order item details to Google Gemini.</p>
        <details class="access-options" ${state.access ? 'open' : ''}><summary>Enter an access code if your instance requires one</summary><div class="access-field"><label for="access">AI access code</label><input type="password" id="access" autocomplete="off" maxlength="150"></div></details>` : '<p>Reads text PDFs in this browser. Use AI extraction for scanned invoices.</p>'}
    </fieldset>
    <div id="upload-error" class="form-error" role="alert" ${state.error ? '' : 'hidden'}>${escape(state.error)}</div>
    <div class="upload-foot"><button class="button outline" data-action="use-samples" ${state.busy ? 'disabled' : ''}>Use sample files</button>
    <button type="button" class="button primary" data-action="run" ${state.busy || documentTypes.some(doc => !state.files[doc.id]) ? 'disabled' : ''}>${state.busy ? 'Reading documents…' : 'Run review ' + icon('arrow', 17)}</button></div>
  </section>`;
}

function selectFile(id, file) {
  if (!file || state.busy) return;
  const type = documentTypes.find(doc => doc.id === id);
  const limit = id === 'invoice' ? MAX_PDF_BYTES : MAX_CSV_BYTES;
  if (!file.name.toLowerCase().endsWith('.' + type.kind.toLowerCase()) || file.size > limit || file.size === 0) {
    state.error = type.name + ' needs a nonempty ' + type.kind + ' file no larger than ' + (id === 'invoice' ? '2.5 MB.' : '150 KB.');
  } else {
    state.files[id] = file;
    state.error = '';
  }
  render();
  workspace.querySelector('input[name="' + id + '"]').focus();
}

function bindUpload() {
  workspace.querySelectorAll('input[type=file]').forEach(input => input.addEventListener('change', () => selectFile(input.name, input.files[0])));
  workspace.querySelectorAll('[data-drop]').forEach(tile => {
    tile.addEventListener('dragover', event => { event.preventDefault(); tile.classList.add('dragging'); });
    tile.addEventListener('dragleave', () => tile.classList.remove('dragging'));
    tile.addEventListener('drop', event => { event.preventDefault(); tile.classList.remove('dragging'); selectFile(tile.dataset.drop, event.dataTransfer.files[0]); });
  });
  workspace.querySelectorAll('input[name=method]').forEach(input => input.addEventListener('change', () => {
    state.method = input.value;
    state.error = '';
    render();
    workspace.querySelector('input[name=method]:checked').focus();
  }));
  const access = workspace.querySelector('#access');
  if (access) {
    access.value = state.access;
    access.addEventListener('input', event => { state.access = event.target.value; });
  }
}

async function extractFiles(files) {
  if (!(await files.invoice.slice(0, 5).text()).startsWith('%PDF-')) throw new Error('Upload a valid invoice PDF.');
  if (state.method === 'ai') {
    const form = new FormData();
    for (const type of documentTypes) form.set(type.id, files[type.id]);
    const headers = state.access.trim() ? { 'X-Review-Code': state.access.trim() } : {};
    const response = await fetch('/api/review', { method: 'POST', headers, body: form, signal: AbortSignal.timeout(58_000) });
    const body = await response.json().catch(() => ({}));
    if (response.status === 429) throw new Error(body.error || 'Too many AI reviews right now. Try again in a few minutes.');
    if (!response.ok) throw new Error(body.error || 'AI extraction is temporarily unavailable.');
    return body.lines;
  }
  const pdfjs = await import('/vendor/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.mjs';
  const task = pdfjs.getDocument({
    data: new Uint8Array(await files.invoice.arrayBuffer()), isEvalSupported: false,
    cMapUrl: '/vendor/cmaps/', cMapPacked: true, standardFontDataUrl: '/vendor/standard_fonts/'
  });
  try { return parseInvoiceText(await textPages(await task.promise)); }
  finally { await task.destroy(); }
}

async function runReview() {
  if (state.busy || documentTypes.some(doc => !state.files[doc.id])) return;
  state.error = '';
  state.busy = true;
  render();
  try {
    const files = { ...state.files };
    const order = loadOrder(await files.order.text(), await files.receipt.text());
    const extracted = await extractFiles(files);
    state.review = {
      title: files.invoice.name.replace(/\.pdf$/i, ''), subtitle: 'Uploaded synthetic documents',
      method: state.method === 'ai' ? 'AI extraction' : 'Browser text extraction', files: Object.fromEntries(
        documentTypes.map(doc => [doc.id, files[doc.id].name])
      ),
      order, lines: makeReview(extracted.map(invoiceItem), order)
    };
    state.filter = 'all';
    state.files = {};
    state.access = '';
    notify('Review ready.');
  } catch (error) {
    state.error = error.name === 'TimeoutError' ? 'Extraction timed out. Try again with a smaller PDF.' : error.message || 'The review could not be completed.';
  } finally {
    state.busy = false;
    render();
    if (state.review) document.querySelector('#main').focus();
  }
}

function openDialog(title, content, footer = '') {
  dialogReturn = document.activeElement;
  dialogBody.innerHTML = '<header class="dialog-head"><h2 id="dialog-title">' + title +
    '</h2><button type="button" class="row-action" data-action="close" aria-label="Close">' +
    icon('close', 21) + '</button></header>' + content + footer;
  if (!dialog.open) dialog.showModal();
}

function openSamples() {
  openDialog('Sample files', '<div class="dialog-content"><p>Download the synthetic invoice and matching CSVs to try the upload flow.</p><ul class="sample-list">' +
    documentTypes.map(file => '<li><a href="/samples/' + file.sample + '" download><span class="doc-icon">' +
      icon(file.icon) + '</span><span><strong>' + file.name + '</strong><small>' + file.sample +
      '</small></span>' + icon('download') + '</a></li>').join('') +
    '</ul></div>', '<footer class="dialog-foot"><button class="button outline" data-action="demo">View sample review</button><button class="button primary" data-action="use-samples">Use sample files</button></footer>');
}

async function useSamples() {
  if (state.busy) return;
  if (dialog.open) dialog.close();
  state.review = null;
  state.error = '';
  state.busy = true;
  render();
  try {
    const entries = await Promise.all(documentTypes.map(async doc => {
      const response = await fetch('/samples/' + doc.sample);
      if (!response.ok) throw new Error('Sample files could not be loaded. Try again.');
      return [doc.id, new File([await response.blob()], doc.sample)];
    }));
    state.files = Object.fromEntries(entries);
    notify('Sample files added. Choose a method and run the review.');
  } catch (error) {
    state.error = error.message || 'Sample files could not be loaded. Try again.';
  } finally {
    state.busy = false;
    render();
    workspace.querySelector('[data-action=run]:not(:disabled)')?.focus();
  }
}

function openHelp() {
  openDialog('How it works', `<div class="dialog-content"><ol class="help-list">
    <li><strong>Upload three synthetic documents.</strong> Add one invoice PDF, one purchase-order CSV, and a goods-receipt CSV containing all receipts for that order.</li>
    <li><strong>Extract and match.</strong> Browser extraction reads text PDFs. AI extraction also handles scanned layouts and proposes matches. Confirm suggested matches in the review queue.</li>
    <li><strong>Inspect the checks.</strong> The app compares invoice unit price with the purchase order and invoice quantity with receipts. You can correct extracted values before confirming a match.</li>
  </ol><details><summary>CSV columns</summary><p>Purchase order <code>line_id, description, ordered_qty, unit_price, unit, currency</code> and optional <code>sku</code>.</p>
  <p>Goods receipt <code>line_id, received_qty</code>. Receipt rows for a line are added together. An order line without a receipt row is treated as zero received.</p></details></div>`);
}

function openLine(key) {
  const { order, lines } = state.review;
  const line = lines.find(item => item.key === key);
  const { flags, item } = checks(line, order);
  const suggestion = order.find(candidate => candidate.id === line.suggestion);
  const assigned = new Set(lines.filter(other => other.key !== key && other.match).map(other => other.match));
  const candidates = order.filter(candidate => !assigned.has(candidate.id));
  const selected = line.match || line.suggestion;
  const difference = item && flags.length ? '<div class="delta-box">' + flags.map(flag => {
    if (flag === 'price') return '<span><strong>Unit price</strong> ' + escape(priceText(Math.abs(line.price - item.price), line.currency)) +
      (line.price > item.price ? ' above' : ' below') + ' the order</span>';
    return '<span><strong>Delivered quantity</strong> ' + quantityText(Math.abs(line.quantity - item.received)) + ' ' +
      escape(line.unit) + (line.quantity > item.received ? ' billed beyond' : ' billed below') + ' what arrived</span>';
  }).join('') + '</div>' : '';
  openDialog(line.match ? 'Line item details' : 'Confirm a match',
    `<form id="line-form" data-key="${key}"><div class="dialog-content">
      <p>${line.page ? 'Invoice page ' + line.page + '. ' : ''}Verify the extracted values and select the corresponding order line.</p>
      ${difference}
      <div class="field-grid">
        <label class="wide">Invoice description<input name="description" required maxlength="200" value="${escape(line.description)}"></label>
        <label>Quantity<input name="quantity" required inputmode="decimal" value="${line.quantity / 1000}"></label>
        <label>Unit price<input name="unitPrice" required inputmode="decimal" value="${line.price / 10000}"></label>
        <label>Unit<input name="unit" required maxlength="20" value="${escape(line.unit)}"></label>
        <label>Currency<input name="currency" required maxlength="3" value="${escape(line.currency)}"></label>
      </div>
      <label class="match-field">Purchase-order line<select name="match" required><option value="">Select a line</option>
        ${candidates.map(candidate => '<option value="' + escape(candidate.id) + '"' + (selected === candidate.id ? ' selected' : '') +
          '>' + escape(candidate.id + ' · ' + candidate.description) + '</option>').join('')}
      </select></label>
      ${!line.match && suggestion ? '<small class="suggestion">' + (line.aiSuggestion ? 'AI suggestion' : 'Suggested match') + ' · ' + escape(suggestion.id + ' ' + suggestion.description) + '</small>' : ''}
      <div id="match-preview" class="match-preview"></div>
      <div id="line-error" class="form-error" role="alert" hidden></div>
    </div><footer class="dialog-foot spread"><button type="button" class="button outline" data-action="pending" data-key="${key}">Leave pending</button>
    <button class="button primary" type="submit">${line.match ? 'Save and recheck' : 'Confirm and check'}</button></footer></form>`);
  const select = dialog.querySelector('select');
  const updateCandidate = () => {
    const candidate = order.find(item => item.id === select.value);
    dialog.querySelector('#match-preview').textContent = candidate ?
      [priceText(candidate.price, candidate.currency) + ' per ' + candidate.unit, quantityText(candidate.ordered) + ' ordered',
        quantityText(candidate.received) + ' received'].join(' · ') : '';
  };
  select.addEventListener('change', updateCandidate);
  updateCandidate();
}

function saveLine(key, pending) {
  const review = state.review;
  const index = review.lines.findIndex(line => line.key === key);
  const line = review.lines[index];
  const fields = Object.fromEntries(new FormData(dialog.querySelector('#line-form')));
  try {
    const corrected = invoiceItem({ ...fields, sku: fields.description.trim() === line.description ? line.sku : '', page: line.page, suggestedId: line.suggestedId });
    const candidate = review.order.find(item => item.id === fields.match);
    if (!pending && (!candidate || !compatible(corrected, candidate))) throw new Error('Select an order line with the same currency and unit.');
    if (!pending && review.lines.some(other => other.key !== key && other.match === candidate.id)) throw new Error('This order line already matches another invoice line.');
    review.lines[index] = { ...line, ...corrected, match: pending ? null : candidate.id, confirmedBy: pending ? null : 'human' };
    dialog.close();
    render();
    workspace.querySelector('[data-key="' + key + '"]')?.focus();
    notify(pending ? 'Line left pending.' : 'Match saved and checks updated.');
  } catch (error) {
    const target = dialog.querySelector('#line-error');
    target.textContent = error.message;
    target.hidden = false;
  }
}

document.addEventListener('submit', event => {
  if (event.target.id !== 'line-form') return;
  event.preventDefault();
  saveLine(Number(event.target.dataset.key), false);
});

document.addEventListener('click', event => {
  const control = event.target.closest('[data-action]');
  if (!control) return;
  const { action, key, filter } = control.dataset;
  switch (action) {
    case 'new':
      state.review = null;
      state.error = '';
      state.files = {};
      render();
      workspace.querySelector('input[type=file]').focus();
      break;
    case 'home': document.querySelector('#main').focus(); break;
    case 'demo': if (dialog.open) dialog.close(); loadDemo(true); document.querySelector('#main').focus(); break;
    case 'samples': openSamples(); break;
    case 'use-samples': void useSamples(); break;
    case 'help': openHelp(); break;
    case 'close': dialog.close(); break;
    case 'filter':
      state.filter = filter;
      render();
      workspace.querySelector('.tab[data-filter="' + filter + '"]')?.focus();
      break;
    case 'line': openLine(Number(key)); break;
    case 'pending': saveLine(Number(key), true); break;
    case 'run': void runReview(); break;
    case 'export': {
      const blob = new Blob(['\uFEFF' + exportReview(state.review.lines, state.review.order)], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = Object.assign(document.createElement('a'), { href: url, download: 'invoice-review.csv' });
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 500);
      notify('Review CSV exported.');
      break;
    }
  }
});
dialog.addEventListener('close', () => { if (dialogReturn?.isConnected && document.activeElement === document.body) dialogReturn.focus(); });
document.querySelectorAll('[data-icon]').forEach(element => { element.innerHTML = icon(element.dataset.icon); });
loadDemo();
