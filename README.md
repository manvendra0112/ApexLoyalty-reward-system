# 🏭 ApexLoyalty™: Customer Loyalty Rewards System for Factory-Packaged Goods

> A production-grade customer loyalty rewards platform engineered for physical product manufacturers. Bridges physical boxed products and digital customer retention using cryptographic tamper-evident box tokens, atomic anti-fraud defense, multi-tier gamification, and a real-time Factory Owner Command Center.

---

## 🌟 Key Features

### 1. 📱 Frictionless Customer Loyalty Portal (`/customer.html`)
- **Dual-Token Unboxing Verification**: Customers prove purchase by entering or camera-scanning the secret 16-character alphanumeric claim code concealed beneath the tamper-evident scratch seal inside the product carton.
- **Progressive Zero-Friction Onboarding**: Web-first mobile experience with zero mandatory app downloads. Identifies customers via their mobile phone number with instant auto-provisioning.
- **Deep-Link QR Integration**: Scanning the inner box QR code automatically pre-fills the claim form (`?code=...&serial=...`).
- **Interactive Gamification & Multipliers**:
  - Four loyalty tiers: **Bronze** ($1.0\times$), **Silver** ($1.10\times$), **Gold** ($1.25\times$), and **Platinum VIP** ($1.50\times$).
  - Earn accelerating bonus points on repeat box purchases.
  - Live progress bar showing points needed for the next tier.
- **Celebratory Feedback**: Web Audio API sound chimes, floating confetti particle canvas, and instantaneous points calculation.
- **Digital Rewards Store**: Browse and redeem points for official merchandise, store discounts, 1-year extended factory warranties, e-gift cards, and cashback wires.
- **Digital Voucher Wallet**: Instant voucher generation with copy-to-clipboard functionality and redemption history.
- **Box Ledger & Digital Authenticity Certificates**: Full chronological history of every physical product box registered by the customer, with 1-click printable **Digital Authenticity & Warranty Certificates** verifying genuine factory purchase and unique serial numbers.

### 2. 🛡️ Defense-in-Depth Anti-Fraud Engine
- **Role-Based Access Control (RBAC) Clearance Gate**: Protects factory leadership controls from retail customers. Unauthorized visitors are intercepted by an Executive Clearance Shield with 1-click evaluator clearance and console lock.
- **Cryptographic Hashing at Rest**: Secret codes are never stored in plaintext. Verified against salted HMAC-SHA256 digests (`HMAC_SECRET`).
- **Unambiguous Character Set**: Codes are generated from a 32-character set (`23456789ABCDEFGHJKMNPQRSTUVWXYZ`) that eliminates ambiguous characters (`0`, `O`, `1`, `I`, `L`), preventing scratch sticker reading errors.
- **$1.2 \times 10^{24}$ Search Space**: 16 alphanumeric characters provide $\sim 80$ bits of cryptographic entropy, rendering brute-force guessing mathematically impossible.
- **Double-Spend & Race Condition Guard**: Powered by SQLite `BEGIN IMMEDIATE TRANSACTION` and atomic state updates (`UPDATE codes SET status='REDEEMED' WHERE status='ACTIVE'`). Parallel claims on the same code are rejected with HTTP `409 Conflict`.
- **Anti-Brute-Force Sliding Window Rate Limiter**: Tracks failed attempts per IP address. Exceeding 10 failed attempts within 15 minutes triggers an automatic cooldown and permanent blacklist entry in `blocked_ips`.
- **Velocity Protection**: Caps customer claims at 5 boxes per 24 hours to prevent warehouse employee theft.
- **Pallet Transit Recall**: One-click revocation of compromised production batches instantly quarantines all unredeemed box codes in that batch.

### 3. 📊 Factory Owner Command Center (`/owner.html`)
- **Executive Operations KPI Dashboard**: Real-time counts of Total Boxes Manufactured, Redeemed Boxes, Overall Claim Rate %, Points Distributed, and Points Liability Outstanding.
- **Real-Time WebSocket Telemetry**: Powered by **Socket.IO**. Displays a live activity stream of customer claims, tier advancements, and security blocks with zero page refresh.
- **Batch Operations & Code Generator**:
  - Create new manufacturing production runs specifying Product Name, SKU, Box Quantity, Points per Box, Expiry Date, and Assembly Line Notes.
  - Automatically generates cryptographic tokens and sequential box serial numbers (`BOX-SKU-XXXX-YYYY`).
  - Batch state controls: **Active**, **Pause**, **Recall/Revoke**.
- **Printable Box QR Label Engine**: Generates printable packaging sheets with high-resolution QR codes formatted for laser packaging machines.
- **Anti-Fraud & Firewall Management**: Live security incident feed, blacklisted IP table, manual IP blocking/unblocking, and severity tracking.
- **Rewards Catalog Management**: Create new reward items, set point costs, configure tier gates, manage stock inventory, and toggle active status.
- **Customer Loyalty Roster**: Searchable customer ledger with real-time balance tracking, lifetime metrics, and 1-click administrative account suspension.
- **Immutable Audit Trail & CSV Reports**: Complete administrative activity logs and 1-click CSV report exports (`claims.csv`, `customers.csv`, `batches.csv`).

---

## 🛠️ Technology Stack

| Layer | Technology | Description |
| :--- | :--- | :--- |
| **Backend Runtime** | Node.js (v18+) | Non-blocking event-driven execution environment |
| **Server Framework** | Express.js 5 | REST API endpoints and static client asset delivery |
| **Database** | SQLite3 (WAL Mode) | High-concurrency SQL database with zero server daemon overhead |
| **Real-Time Telemetry** | Socket.IO | Bidirectional WebSocket stream for factory monitoring |
| **Cryptography** | Node.js Native `crypto` | HMAC-SHA256 token hashing and cryptographically secure random entropy |
| **QR Code Engine** | `qrcode` | Packaging label QR code generation |
| **Frontend UI** | HTML5, CSS3, ES6 JavaScript | Light-theme design system with native `<dialog>` & ARIA tabs (zero build step) |
| **Audio Synthesizer** | Web Audio API | Pure browser audio synthesis (zero external MP3 dependencies) |
| **Automated Testing** | Jest | 39 automated tests across 7 comprehensive test suites |

---

## 🚀 Setup & Run Instructions

### Prerequisites
- [Node.js](https://nodejs.org/) (v18 or newer)
- `npm` (bundled with Node.js)

### 1. Clone the Repository
```bash
git clone https://github.com/KetanDabhi0827/customer-loyalty-rewards-system.git
cd customer-loyalty-rewards-system
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Copy the example template to create your local `.env` configuration:
```bash
cp .env.example .env
```
Default configuration values in `.env`:
```ini
PORT=4000
HOST=0.0.0.0
NODE_ENV=development
DB_PATH=./data/loyalty.db
HMAC_SECRET=factory-loyalty-dev-secret-key-change-in-prod-2026
ADMIN_API_KEY=factory-owner-dev-key-2026
APP_BASE_URL=http://localhost:4000
```

### 4. Seed the Database with Demo Data
Populate the database with sample manufacturing batches, demo box codes, customers, and reward items:
```bash
npm run seed
```

### 5. Start the Application Server
```bash
npm start
```
The server will start at:
- **Landing Switchboard**: [http://localhost:4000/](http://localhost:4000/)
- **Customer Loyalty Portal**: [http://localhost:4000/customer.html](http://localhost:4000/customer.html)
- **Factory Owner Command Center**: [http://localhost:4000/owner.html](http://localhost:4000/owner.html)

---

## ⚡ Quick Evaluator Demo Walkthrough

The project includes pre-seeded demo codes in `DEMO_CODES.json` designed for immediate evaluation of core requirements:

| Scenario / Goal | Pre-Seeded Code | Expected Result |
| :--- | :--- | :--- |
| **Valid Box Claim (Drill)** | `APEX-8822-9911-3344` | Verified! Awards 150 base pts + 25% Gold tier bonus (+188 pts). Updates customer balance, triggers sound chime, and displays confetti. |
| **Valid Box Claim (Hammer)** | `ROTR-8899-1122-3344` | Verified! Awards 180 base pts (SDS Rotary Hammer Drill). Unlocks certificate. |
| **Valid Box Claim (Welder)** | `WELD-4455-6677-8899` | Verified! Awards 250 base pts (Digital Inverter Arc Welder). |
| **Duplicate Reuse Prevention** | `USED-1122-3344-5566` | **Rejected with HTTP 409 Conflict**. Displays error: *"This box code has already been claimed... Each physical product code can only be used once."* Emits fraud alert to owner dashboard. |
| **Pallet Recall Security** | `REVK-9900-1122-3344` | **Rejected with HTTP 400 Bad Request**. Displays error: *"This product batch has been recalled or deactivated by the manufacturer."* |
| **Brute-Force Detection** | `BAD-CODE-0000-0001` | **Rejected with HTTP 404 Code Not Found**. Increments IP failed attempt counter. 10 rapid attempts triggers cooldown and firewall blacklist. |
| **Reward Redemption** | Select *"20% Off Store Voucher"* | Deducts 200 points atomically and generates unique digital voucher code (e.g. `SAVE20-8X9A-34F1`). |
| **Batch Generation & QR Print** | Go to Owner $\to$ Batches $\to$ Create Batch | Generates 25 new unique box codes with printable QR labels formatted for factory labeling machines. |

---

## 🧪 Automated Testing

The repository contains an exhaustive test suite covering unit, domain service, anti-fraud, and integration layers:

```bash
npm test
```

### Test Suite Summary:
- `tests/crypto.test.js`: Entropy, token formatting, unambiguous charset, HMAC-SHA256 hashing.
- `tests/loyaltyTier.test.js`: Tier threshold calculations, point multipliers ($1.0\times - 1.5\times$), tier promotions.
- `tests/batch.test.js`: Batch creation, box code generation, lifecycle status cascading, printable QR generation.
- `tests/claim.test.js`: Single-use verification, duplicate prevention, revoked batch rejection, concurrency race condition double-spend protection, customer history.
- `tests/antiFraud.test.js`: Sliding-window rate limiter, IP blacklist enforcement, account suspension, brute-force auto-ban.
- `tests/rewards.test.js`: Catalog eligibility, atomic points deduction, insufficient balance handling, tier access gating.
- `tests/analytics.test.js`: Executive KPI aggregation, customer search filtering, audit logging, CSV export verification.

**Results: 7 test suites, 39 tests passing (100% pass rate).**

---

## 📂 Repository Structure

```
customer-loyalty-rewards-system/
├── .env.example             # Placeholder environment template (zero secrets)
├── .gitignore               # Ignored files (node_modules, SQLite DBs, .env)
├── README.md                # Project documentation, setup, and walkthrough
├── ASSUMPTIONS.md           # Requirements gap analysis and design decisions
├── AI_LOG.md                # 10 interaction logs with 5 documented AI error corrections
├── ARCHITECTURE.md          # Architecture details, tech rationale, ERD & Mermaid diagrams
├── DEMO_CODES.json          # Pre-seeded test codes for quick evaluation
├── package.json             # Scripts and dependency specifications
├── data/                    # SQLite database storage (WAL mode)
├── public/                  # Frontend web client (Zero build step)
│   ├── css/
│   │   └── theme.css        # Light-theme design system & responsive styling
│   ├── js/
│   │   ├── customer.js      # Customer portal logic, QR scanner, audio & confetti
│   │   └── owner.js         # Owner command center, Socket.IO telemetry & batch manager
│   ├── customer.html        # Customer loyalty portal (code entry, QR scan, rewards store)
│   ├── index.html           # Landing hub and quick demo switchboard
│   └── owner.html           # Factory Owner Command Center
├── server/                  # Backend application layer
│   ├── config/
│   │   └── config.js        # Centralized configuration & loyalty tier rules
│   ├── db/
│   │   ├── database.js      # SQLite wrapper with WAL mode & atomic transactions
│   │   ├── schema.sql       # Relational schema definition (9 tables, indexes)
│   │   └── seeder.js        # Idempotent database seeder with demo scenarios
│   ├── middleware/
│   │   └── auth.js          # Admin API key authentication middleware
│   ├── routes/
│   │   ├── analyticsRoutes.js # Dashboard KPIs, audit logs & CSV export
│   │   ├── batchRoutes.js     # Batch generation & printable QR label endpoints
│   │   ├── claimRoutes.js     # Box code claim & redemption history
│   │   ├── customerRoutes.js  # Customer lookup & account administration
│   │   ├── fraudRoutes.js     # Security incident monitor & IP blacklist
│   │   └── rewardsRoutes.js   # Rewards catalog & voucher issuance
│   ├── services/
│   │   ├── analyticsService.js # KPI aggregation & CSV generation
│   │   ├── antiFraudService.js # Rate limiting, velocity checks & firewall rules
│   │   ├── batchService.js     # Production run generation & QR synthesis
│   │   ├── claimService.js     # Atomic claim engine & double-spend prevention
│   │   ├── cryptoService.js    # HMAC-SHA256 hashing & entropy algorithms
│   │   ├── loyaltyTierService.js # Gamification tiers & bonus multipliers
│   │   └── rewardService.js    # Points deduction & voucher management
│   └── server.js            # Express server initialization & Socket.IO telemetry
└── tests/                   # Automated Jest test suites
    ├── analytics.test.js
    ├── antiFraud.test.js
    ├── batch.test.js
    ├── claim.test.js
    ├── crypto.test.js
    ├── loyaltyTier.test.js
    └── rewards.test.js
```

---

## 🔒 Security & Anti-Fraud Highlights

1. **Zero Secret Persistence**: Codes are verified using salted HMAC-SHA256 digests. Raw tokens are never stored in the database.
2. **Double-Spend Immunity**: Immediate transaction isolation prevents race conditions when concurrent requests attempt to redeem identical codes.
3. **Supply Chain Defense**: Pallet-level batch revocation prevents stolen or defective inventory from being redeemed.
4. **Automated Firewall**: Sliding-window rate limiting automatically blacklists IP addresses exhibiting brute-force scanning behavior.
5. **GDPR Compliance**: Client IP addresses are stored as salted 16-character HMAC digests in audit logs.
