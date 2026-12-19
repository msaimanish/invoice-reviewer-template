import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { POST } from '../api/review.js';
import { demoInvoice, demoOrder, demoReceipts } from '../lib/sample.js';

test('supports protected and public AI review while keeping the Gemini key on the server', async t => {
  const names = ['REVIEW_ACCESS_CODE', 'GOOGLE_GENERATIVE_AI_API_KEY', 'PUBLIC_AI_ENABLED'];
  const previous = names.map(name => [name, process.env[name]]);
  process.env.REVIEW_ACCESS_CODE = 'synthetic-test-code';
  process.env.GOOGLE_GENERATIVE_AI_API_KEY = 'mock-provider-key';
  process.env.PUBLIC_AI_ENABLED = '0';
  t.after(() => {
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  const files = new FormData();
  files.set('invoice', new Blob([await readFile('fixtures/demo/invoice.pdf')], { type: 'application/pdf' }), 'invoice.pdf');
  files.set('order', new Blob([demoOrder]), 'purchase-order.csv');
  files.set('receipt', new Blob([demoReceipts]), 'goods-receipt.csv');
  const request = headers => new Request('https://review.test/api/review', {
    method: 'POST', headers, body: files
  });
  const line = { ...demoInvoice[0], sku: '', suggestedId: 'PO-001' };
  const upstream = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.match(String(url), /^https:\/\/generativelanguage\.googleapis\.com\//);
    assert.equal(new Headers(init.headers).get('x-goog-api-key'), 'mock-provider-key');
    const body = JSON.parse(init.body);
    const [text, file] = body.contents[0].parts;
    assert.match(text.text, /PO-001/);
    assert.doesNotMatch(text.text, /ordered_qty|unit_price|received_qty/);
    assert.equal(file.inlineData.mimeType, 'application/pdf');
    return Response.json({ candidates: [{ content: { role: 'model', parts: [{
      text: JSON.stringify({ complete: true, lines: [line] })
    }] }, finishReason: 'STOP' }] });
  });
  assert.equal((await POST(request())).status, 401);
  assert.equal((await POST(request({ 'X-Review-Code': 'invalid' }))).status, 401);
  assert.equal(upstream.mock.callCount(), 0);
  const response = await POST(request({ 'X-Review-Code': 'synthetic-test-code' }));
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.deepEqual(body.lines, [line]);
  assert.equal(upstream.mock.callCount(), 1);

  process.env.PUBLIC_AI_ENABLED = '1';
  assert.equal((await POST(request({ 'Sec-Fetch-Site': 'cross-site' }))).status, 403);
  const publicResponse = await POST(request());
  assert.equal(publicResponse.status, 200);
  const publicBody = await publicResponse.text();
  assert.deepEqual(JSON.parse(publicBody).lines, [line]);
  assert.doesNotMatch(publicBody, /mock-provider-key|synthetic-test-code/);
  assert.equal(upstream.mock.callCount(), 2);
  delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  assert.equal((await POST(request())).status, 401);
});
