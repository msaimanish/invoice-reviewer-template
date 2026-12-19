# Invoice Discrepancy Reviewer

Compare a supplier invoice with the purchase order and goods receipts. The app flags unit-price differences and quantities that disagree with what arrived. It sends uncertain item matches to you for confirmation.

**[Try the live app](https://invoice-reviewer-rose.vercel.app/)** · **[Make your own copy](https://github.com/msaimanish/invoice-reviewer-template)**

## Try it in a minute

1. Open the live app, choose **New review**, then choose **Use sample files**. The three documents are filled in for you.
2. Choose **AI extraction** and select **Run review**. The live demo supplies AI access. You don't need an account, key, or access code. **Browser text extraction** is also available for text PDFs.
3. Open **Discrepancies** to see the flagged flange. The invoice bills 50 at ₹120, the order lists 50 at ₹100, and 40 arrived. The checks flag the ₹20 unit-price difference and the 10 units billed beyond what arrived.
4. Open **Needs review**, then **Review** the washer. Verify the invoice fields, select PO-003, and choose **Confirm and check**. Download the finished table with **Export CSV**.

## Prepare your files

Use synthetic documents on the public demo. Choose **Sample files** to download the example PDF and CSVs.

| Upload | Format and contents |
| --- | --- |
| Invoice | One PDF up to 2.5 MB and 60 line items. Use AI extraction for a scan. Browser extraction reads embedded text in supported layouts, up to 15 pages. |
| Purchase order | One CSV up to 150 KB. Header row `line_id,description,ordered_qty,unit_price,unit,currency`. You may add a `sku` column. Use one unique `line_id` per order line. |
| Goods receipt | One CSV up to 150 KB. Header row `line_id,received_qty`. Use the order's line IDs. Include all receipts for the order. The app adds repeated receipt rows and treats an order line missing from the receipts as zero delivered. |

Use a decimal point for quantities and prices, without a currency symbol or thousands separator. Use a three-letter currency code such as `INR` and a unit such as `ea` or `kg`. The app matches one invoice line to one order line in the same unit and currency. Suggested matches stay pending until confirmed.

### Where the files go

Browser extraction reads the files on your device. AI extraction sends the invoice PDF and purchase-order candidate IDs, descriptions, SKUs, units, and currencies to Google Gemini. Goods-receipt contents are used by the app and aren't forwarded to Gemini. The app holds the review in memory. Export it before reloading or starting a new review.

## Make your own version

1. On the [public repository](https://github.com/msaimanish/invoice-reviewer-template), choose **Use this template** or **Fork**.
2. Install [Node.js 24](https://nodejs.org/) and run these commands in your copy.

   ```sh
   npm ci
   npm run dev
   ```

3. Open [http://localhost:3000](http://localhost:3000). The sample and browser extraction work immediately. To enable AI, copy `.env.example` to `.env.local`, set `GOOGLE_GENERATIVE_AI_API_KEY` to your own [Gemini API key](https://aistudio.google.com/apikey), and restart the app. Use one of the following settings.

   | Who can use AI? | Setting |
   | --- | --- |
   | Anyone who can open your instance | Set `PUBLIC_AI_ENABLED=1`. Visitors use your server's Gemini quota. |
   | People you give a code to | Keep `PUBLIC_AI_ENABLED=0`, set a private `REVIEW_ACCESS_CODE`, and enter it under the access-code option in the app. |

4. To host your copy, import your repository into [Vercel](https://vercel.com/new) and deploy. The repository supplies the build and output settings. Add your chosen variables in **Settings → Environment Variables**, mark the Gemini key **Sensitive**, select **Production**, and redeploy. Keep the key in the server's environment.
5. For a public copy, add a [Vercel Firewall rate limit](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting) on POST requests to `/api/review`. The demo allows six submissions per IP per minute in each region. Configure your own [Gemini usage limits](https://ai.google.dev/gemini-api/docs/rate-limits) separately.

## Development and evaluation

- Run `npm test` for the review-engine and API tests, `npm run build` to create `dist/`, or `npm run fixtures` to regenerate the synthetic invoices.
- Run `npm run evaluate` on macOS with the Swift command-line tools for the OCR-plus-exact-matching baseline. Set `EVALUATION_URL` to an AI-enabled instance to compare AI results before and after simulated match confirmation. Add `REVIEW_ACCESS_CODE` only for a private instance.
- On the included two-layout benchmark, the OCR baseline and AI before confirmation each found one of four known flags. AI after simulated confirmation found all four. Use a larger labeled set to evaluate other layouts.

Released under the [MIT License](LICENSE).
