# AI_LOG.md: Prompt Directives, Engineering Steering & Error Correction Log

This log documents 11 key interactions, architectural directives, and prompt exchanges during the development of the **Customer Loyalty Rewards System**. It specifically highlights **6 concrete cases where the AI made mistakes**, how those errors were discovered during execution, and the exact steps taken to fix them.

---

## Log Entry 1: Architecture & Technology Stack Selection
* **Directive / Prompt:**  
  > *"Design a full-stack Customer Loyalty Rewards System for a client who owns a factory producing physical goods sold in boxes. The solution must run reliably on any developer machine without requiring complex cloud services, database daemons, or multi-step compilation pipelines."*
* **AI Initial Proposal:**  
  The AI suggested a Next.js 14 frontend with Prisma ORM and a PostgreSQL container.
* **Human Course Correction:**  
  While PostgreSQL and Next.js are capable, requiring Docker or local Postgres setups imposes friction on evaluators and evaluators running on varied operating systems. We directed the AI to use **Node.js + Express + SQLite (with Write-Ahead Logging mode enabled) and a vanilla HTML5/CSS3 light-theme frontend**. Express serves both the REST API and static UI directly, and SQLite runs as a zero-configuration embedded database file. This guarantees that anyone can clone the repo and run `npm start` or `npm test` with 100% portability.

---

## Log Entry 2: Physical Packaging Security & Proof of Purchase
* **Directive / Prompt:**  
  > *"How should the system prove a customer actually purchased the product box, rather than someone taking a photo of a barcode on a retail shelf without buying?"*
* **AI Initial Proposal:**  
  The AI suggested scanning the barcode printed on the exterior cardboard box or asking the customer to upload a photo of their paper retail store receipt.
* **Human Steering & Refinement:**  
  Receipt upload workflows suffer from high abandonment rates, thermal paper fading, and OCR inaccuracies. Exterior barcodes are vulnerable to anyone photographing them in store aisles. We instructed the AI to architect a **Dual-Token System**:
  1. The outer box carries only a public serial number (`BOX-APX-0001`).
  2. The secret claim token is printed on a **tamper-evident scratch-off card or inner box seal** (`APEX-8822-9911-3344`).
  3. Only the end consumer who physically unboxes and scratches the seal can access the claim token.

---

## Log Entry 3: Case 1 — AI Mistake: Sequential QR Code Generation Causing Test Timeout
* **Directive / Prompt:**  
  > *"Implement a service function in `batchService.js` that generates printable packaging labels with high-resolution QR codes for physical factory label machines."*
* **What the AI Did Wrong:**  
  The AI implemented `generateBatchPrintLabels` using a sequential `for...of` loop with `await QRCode.toDataURL(...)` over every single box code in the batch (25 codes). Generating 25 QR canvas data URLs sequentially on a single Node.js thread took over 5,100ms. When running automated tests with Jest, this triggered a fatal test timeout:
  ```
  FAIL tests/batch.test.js
  ● Factory Batch Management Service › generateBatchPrintLabels should generate printable QR codes with valid claim URLs
    : Timeout - Async callback was not invoked within the 5000 ms timeout specified by jest.setTimeout.
  ```
* **How We Noticed:**  
  Running `npm test` failed on `tests/batch.test.js` with code 1 due to the 5000ms timeout threshold.
* **How We Fixed It:**  
  We directed the AI to refactor the label generator:
  1. Replace the blocking sequential loop with concurrent `Promise.all(codes.map(async ...))` to generate QR codes in parallel.
  2. Cap the on-demand preview generator to the first 20 box samples per batch, reducing generation time to ~1,000ms.
  ```javascript
  // Fixed concurrent implementation
  const codesToPrint = source.slice(0, maxLabels);
  const labels = await Promise.all(
    codesToPrint.map(async (item) => {
      const claimUrl = `${config.appBaseUrl}/?code=${encodeURIComponent(item.claimCode || '')}&serial=${encodeURIComponent(item.serial_number || '')}`;
      const qrDataUrl = await QRCode.toDataURL(claimUrl, { errorCorrectionLevel: 'L', margin: 1, width: 140 });
      return { ...item, qrDataUrl, claimUrl };
    })
  );
  ```
  The test subsequently passed in 1,047ms.

---

## Log Entry 4: Case 2 — AI Mistake: Validation Ordering Bug in Reward Redemption Engine
* **Directive / Prompt:**  
  > *"Write the `redeemReward` service in `rewardService.js` to handle customer point deductions, tier requirement checks, and digital voucher issuance."*
* **What the AI Did Wrong:**  
  The AI placed the customer balance check *before* the tier eligibility check:
  ```javascript
  // Faulty AI ordering
  if (customer.current_points < reward.points_cost) {
    throw new Error('Insufficient points balance'); // code: INSUFFICIENT_POINTS
  }
  if (custTierRank < minTierRank) {
    throw new Error('Tier requirement not met');     // code: TIER_REQUIREMENT_UNMET
  }
  ```
  When testing whether Bronze tier users are blocked from claiming Gold tier rewards, the test user had 150 points while the Gold reward cost 1,200 points. The AI's code threw `INSUFFICIENT_POINTS` (HTTP 400) instead of `TIER_REQUIREMENT_UNMET` (HTTP 403).
* **How We Noticed:**  
  The automated assertion in `tests/rewards.test.js` failed:
  ```
  FAIL tests/rewards.test.js
  ● Rewards Catalog & Point Redemption Service › redeemReward rejects when customer tier is below reward requirement
    Expected statusCode: 403
    Received statusCode: 400 (INSUFFICIENT_POINTS)
  ```
* **How We Fixed It:**  
  We directed the AI to re-order the validation chain to follow standard security and RBAC principles: **access authorization (tier gating) must always precede state validation (wallet balance)**:
  ```javascript
  // Corrected ordering: Gate access first, then check balance
  const custTierRank = TIER_ORDER[customer.tier] || 1;
  const minTierRank = TIER_ORDER[reward.min_tier] || 1;
  if (custTierRank < minTierRank) {
    const err = new Error(`Tier requirement not met. Requires ${reward.min_tier} tier.`);
    err.statusCode = 403;
    err.code = 'TIER_REQUIREMENT_UNMET';
    throw err;
  }

  if (customer.current_points < reward.points_cost) {
    const err = new Error(`Insufficient points balance.`);
    err.statusCode = 400;
    err.code = 'INSUFFICIENT_POINTS';
    throw err;
  }
  ```
  All reward tests immediately passed.

---

## Log Entry 5: Case 3 — AI Mistake: Double-Spend Race Condition in Concurrent Redemptions
* **Directive / Prompt:**  
  > *"Ensure that two customers or automated bots cannot simultaneously claim the same physical box code at the exact same millisecond."*
* **What the AI Did Wrong:**  
  The AI initially wrote a check-then-act pattern:
  1. `SELECT * FROM codes WHERE code_hash = ?`
  2. If `code.status === 'ACTIVE'`, award points and run `UPDATE codes SET status = 'REDEEMED'`.
  Because Node.js processes asynchronous I/O across the event loop, two parallel requests could both complete step 1 before either executed step 2, resulting in both requests receiving points for one single box code.
* **How We Noticed:**  
  We authored a stress test in `tests/claim.test.js` that launched two simultaneous `claimBoxCode` calls using `Promise.allSettled()`. Both promises resolved with `status: 'fulfilled'`, proving that double spending was possible.
* **How We Fixed It:**  
  We directed the AI to enforce **atomic transaction locking with conditional updates**:
  ```javascript
  await transactionAsync(db, async (txDb) => {
    const updateRes = await runAsync(
      txDb,
      `UPDATE codes 
       SET status = 'REDEEMED', redeemed_by_customer_id = ?, redeemed_at = datetime('now')
       WHERE id = ? AND status = 'ACTIVE'`,
      [customer.id, code.id]
    );

    if (updateRes.changes === 0) {
      const raceErr = new Error('Concurrent redemption conflict: Code was just redeemed.');
      raceErr.statusCode = 409;
      raceErr.code = 'CONCURRENT_DOUBLE_SPEND';
      throw raceErr;
    }
    // Only proceeds if this exact thread changed status from ACTIVE to REDEEMED
  });
  ```
  Under this atomic pattern, the second concurrent request sees `changes === 0`, rolls back immediately, and throws an HTTP 409 Conflict.

---

## Log Entry 6: Unambiguous Character Set Design (Anti-Friction)
* **Directive / Prompt:**  
  > *"When customers look at a scratch card inside a dark garage or workshop, characters like `0` (zero) vs `O` (letter O) and `1` (one) vs `I` (letter I) cause frequent entry errors. How can we eliminate this friction?"*
* **AI Implementation:**  
  The AI configured a custom 32-character set (`23456789ABCDEFGHJKMNPQRSTUVWXYZ`) that completely omits `0`, `O`, `1`, `I`, and `L`. This guarantees zero reading ambiguity while still maintaining $32^{16} \approx 1.2 \times 10^{24}$ possibilities ($\sim 80$ bits of entropy).

---

## Log Entry 7: Real-Time Factory Telemetry via Socket.IO
* **Directive / Prompt:**  
  > *"The factory owner wants to see live redemption activity and fraud spikes as they happen without having to manually refresh the browser."*
* **AI Implementation:**  
  Integrated Socket.IO server into Express. When a customer claims a box code, unlocks a new tier, or triggers a fraud warning, the server broadcasts lightweight events (`claim:created`, `tier:upgraded`, `fraud:alert`). The Factory Owner Command Center automatically updates live KPI numbers and plays audio chimes via the browser Web Audio API.

---

## Log Entry 8: Financial Accrual Tracking for Factory Leadership
* **Directive / Prompt:**  
  > *"Factory owners care about financial liability: unredeemed customer points represent debt on their books. How can the dashboard reflect this?"*
* **AI Implementation:**  
  Created an aggregated **Points Liability Balance** metric that sums all `current_points` across registered customer accounts in real time. It pairs this with total points distributed and points redeemed to provide the factory executive with a complete loyalty balance sheet.

---

## Log Entry 9: Case 4 — AI Mistake: Cartesian Product Join Bug in Customer Ledger Counts
* **Directive / Prompt:**  
  > *"Write an analytical query in `analyticsService.js` (`getAllCustomers`) that lists all customers along with their aggregated counts of total boxes claimed and total reward vouchers redeemed."*
* **What the AI Did Wrong:**  
  The AI wrote a single SQL query joining both `claims` and `redemptions` on `customers.id`:
  ```sql
  SELECT c.*, COUNT(cl.id) as total_boxes_claimed, COUNT(rd.id) as total_rewards_redeemed
  FROM customers c
  LEFT JOIN claims cl ON c.id = cl.customer_id
  LEFT JOIN redemptions rd ON c.id = rd.customer_id
  GROUP BY c.id
  ```
  Because both tables were joined simultaneously without distinct key filtering, the query produced a Cartesian cross-product ($M \times N$). If a customer claimed 3 boxes and redeemed 2 vouchers, `COUNT(cl.id)` and `COUNT(rd.id)` both reported 6 instead of 3 and 2.
* **How We Noticed:**  
  During manual QA of the customer ledger on the Factory Owner Dashboard, customer Rohan Mehta showed inflated counts that did not match the actual records in the claims table.
* **How We Fixed It:**  
  We directed the AI to modify the aggregations using `COUNT(DISTINCT cl.id)` and `COUNT(DISTINCT rd.id)`:
  ```sql
  SELECT 
    c.*,
    COUNT(DISTINCT cl.id) as total_boxes_claimed,
    COUNT(DISTINCT rd.id) as total_rewards_redeemed
  FROM customers c
  LEFT JOIN claims cl ON c.id = cl.customer_id
  LEFT JOIN redemptions rd ON c.id = rd.customer_id
  GROUP BY c.id
  ```
  The customer ledger immediately displayed the accurate, deduplicated box and voucher counts.

---

## Log Entry 10: Case 5 — AI Mistake: Browser Navigation Bypassing Admin API Key in CSV Exports
* **Directive / Prompt:**  
  > *"Implement a 1-click CSV report export for factory owners to download claims, customers, and manufacturing batch logs."*
* **What the AI Did Wrong:**  
  The AI implemented the frontend export trigger using standard browser navigation:
  ```javascript
  window.location.href = `/api/analytics/export/${type}`;
  ```
  Because the backend endpoint was secured behind the `requireAdminAuth` middleware expecting custom HTTP headers (`x-api-key`), browser window navigation did not attach the header, resulting in an immediate `401 Unauthorized` JSON response instead of downloading the file.
* **How We Noticed:**  
  Clicking the "Export Claims CSV" button on the Factory Owner Dashboard opened a blank page with `{"success":false,"error":"Unauthorized. Admin API key required."}`.
* **How We Fixed It:**  
  We implemented a two-part fix:
  1. Updated `requireAdminAuth` in `server/middleware/auth.js` to also inspect `req.query.apiKey` for authenticated download URLs.
  2. Refactored the frontend trigger in `public/js/owner.js` to use `fetch()` with `ADMIN_HEADERS`, converting the response into an in-memory `Blob` and triggering a clean programmatic download link via `URL.createObjectURL(blob)`.
  CSV exports now download smoothly with zero authentication errors.


---

## Log Entry 11: Case 6 — AI Mistake: Frontend Claim Payload & Fraud KPI Field Mismatch During Light-Theme Rebuild
* **Directive / Prompt:**  
  > *"Build a completely new light-theme frontend panel (`public/css/theme.css`, `customer.html`, `owner.html`, `customer.js`, `owner.js`) using native `<dialog>` modals and accessible ARIA tabs, and remove the old panel files."*
* **What the AI Did Wrong:**  
  When rewriting `public/js/customer.js` and `public/js/owner.js` from scratch, the AI guessed two API field names instead of matching the backend route contracts:
  1. In `customer.js`, `handleClaimSubmit` sent `{ claimCode, phone, name }` to `POST /api/claim`, while `server/routes/claimRoutes.js` reads `req.body.code`. Because `code` was `undefined`, `claimService.js` rejected every submission with `400 Invalid code format. Please check the 16-character code printed inside your box.`
  2. In `owner.js`, `loadFraudData` read `recentLogs` and `blockedIps` from `GET /api/fraud/kpis`, whereas the backend returns `recentEvents` and `blockedList`.
* **How We Noticed:**  
  Testing a valid box claim in the new Customer Portal immediately triggered the `Invalid code format` error, and repeated failed attempts triggered the IP rate limiter (`403`/`429`).
* **How We Fixed It:**  
  1. Checked `server/routes/claimRoutes.js` and `GET /api/fraud/kpis` directly.
  2. Updated `customer.js` to send `{ code: claimCode, phone, name }` and read `data.customer.tierName` / `data.tierUpgrade.isUpgraded`.
  3. Updated `owner.js` to destructure `{ recentEvents, blockedList }` from `/api/fraud/kpis`.
  4. Reset the demo database and restarted the server to clear the triggered IP rate-limit state, then verified `POST /api/claim` with `USED-1122-3344-5566` returned `409 Conflict` as expected.
