# ARCHITECTURE.md: System Architecture, Data Model & Security Design

---

## 1. Architectural Overview & Design Philosophy

The **Customer Loyalty Rewards System** is designed for physical goods manufacturers who distribute packaged products in boxes across multi-tier retail and wholesale supply chains. 

The architecture bridges the gap between **physical packaged inventory** and a **digital customer loyalty ecosystem** by solving three fundamental problems:
1. **Proof of Physical Purchase**: How an end consumer proves they bought the product without scanning paper store receipts.
2. **Cryptographic Anti-Fraud & Single-Use Enforcement**: Guaranteeing codes cannot be guessed, duplicated, shared, or stolen in transit.
3. **Executive Factory Command**: Providing factory owners with real-time operational oversight across production batches, supply chain recall capabilities, fraud triage, and financial loyalty liability.

```mermaid
flowchart TD
    subgraph PhysicalWorld["Physical Manufacturing & Retail"]
        A["Factory Assembly Line"] -->|Generates Batch| B["Box Packaging with Inner Scratch Seal"]
        B -->|Freight Transit| C["Distributor / Retail Store"]
        C -->|Unboxing| D["End Customer (Scratch Code / QR)"]
    end

    subgraph PresentationLayer["Presentation Layer (Zero-Build Frontend)"]
        D -->|Mobile Camera / Browser| E["Customer Portal (/customer.html)"]
        F["Factory Owner / Operator"] -->|Desktop Browser| G["Command Center (/owner.html)"]
    end

    subgraph ApplicationLayer["Application Layer (Node.js & Express)"]
        E -->|REST API| H["Claim & Auth Endpoints"]
        G -->|REST API + x-api-key| I["Batch, Rewards & Fraud Endpoints"]
        
        H --> J["Anti-Fraud & Rate Limit Middleware"]
        I --> K["Admin Authentication Middleware"]
        
        J --> L["Claim Execution Service"]
        K --> M["Batch Operations Service"]
        K --> N["Reward Redemption Service"]
        K --> O["Analytics & Audit Service"]
        
        L -->|Real-Time Broadcast| P["Socket.IO Telemetry Engine"]
        P -.->|Live Telemetry Events| G
    end

    subgraph DataLayer["Persistence Layer (SQLite3 WAL Mode)"]
        L -->|Atomic Transactions| Q[("SQLite Database\n(WAL Enabled)")]
        M -->|Code Generation & Hashes| Q
        N -->|Voucher Issuance| Q
        O -->|Aggregated Reporting| Q
    end
```

---

## 2. Technology Stack Selection & Rationale

| Layer | Technology | Version | Rationale & Trade-offs |
| :--- | :--- | :--- | :--- |
| **Runtime** | Node.js | v18+ | Event-driven, asynchronous I/O enables high-throughput code validation and WebSocket multiplexing with minimal memory footprint. |
| **Server Framework** | Express.js | 5.3.0 | Minimalist, stable HTTP routing engine. Serves both JSON REST endpoints and static light-theme frontend files directly. |
| **Database** | SQLite3 | 6.0.1 | Embedded, zero-configuration SQL engine. Configured with **Write-Ahead Logging (`PRAGMA journal_mode = WAL;`)** to enable concurrent non-blocking reads and serialized immediate writes. Eliminates the need for external database daemons (Postgres/MySQL) while delivering sub-millisecond query performance. |
| **Real-Time Telemetry** | Socket.IO | 4.8.4 | Provides bidirectional WebSocket connections between the factory server and the Owner Command Center. Pushes real-time claim alerts, level-ups, and fraud notifications instantaneously without page polling. |
| **Cryptography** | Node.js Built-in `crypto` | Native | Uses native OS entropy (`crypto.randomBytes`) and hardware-accelerated HMAC-SHA256 hashing. Eliminates third-party cryptographic dependencies and guarantees zero plaintext secret code persistence. |
| **QR Code Engine** | `qrcode` | 1.5.4 | Generates base64 data URLs for printable factory box labels and packaging machine feeds. |
| **Frontend Clients** | Vanilla HTML5, Modern CSS3, ES6 JS | Native | Zero compilation, bundling, or Babel transpilation overhead. Runs smoothly on mobile browsers and factory terminal screens without npm build steps. |
| **Audio Synthesizer** | Web Audio API | Browser Native | Produces programmatic audio chimes and failure buzzes natively in JavaScript without loading heavy external MP3 audio files. |
| **Testing Suite** | Jest | 30.5.2 | Fast, idempotent test runner with zero open-handle leaks and deterministic SQLite teardown isolation. |

---

## 3. Relational Data Model (Entity-Relationship Diagram)

The data model is structured around strict relational integrity, foreign key cascading, and cryptographic hashing at rest.

```mermaid
erDiagram
    BATCHES ||--o{ CODES : contains
    BATCHES ||--o{ CLAIMS : tracks
    CUSTOMERS ||--o{ CLAIMS : earns
    CUSTOMERS ||--o{ REDEMPTIONS : claims
    CODES ||--o| CLAIMS : fulfills
    REWARDS ||--o{ REDEMPTIONS : issues
    CUSTOMERS ||--o{ FRAUD_LOGS : flags

    BATCHES {
        text id PK
        text batch_code UK
        text product_name
        text sku
        int box_count
        int points_per_box
        text status
        text mfg_date
        text expiry_date
        text notes
        text created_at
    }

    CODES {
        text id PK
        text batch_id FK
        text serial_number UK
        text code_hash UK
        text code_prefix
        int points
        text status
        text redeemed_by_customer_id FK
        text redeemed_at
        text redeemed_ip
        text created_at
    }

    CUSTOMERS {
        text id PK
        text phone UK
        text email
        text name
        int current_points
        int lifetime_points
        text tier
        int is_blocked
        text blocked_reason
        text created_at
    }

    CLAIMS {
        text id PK
        text customer_id FK
        text code_id FK
        text batch_id FK
        int base_points
        real tier_multiplier
        int points_awarded
        text ip_address
        text user_agent
        text created_at
    }

    REWARDS {
        text id PK
        text title
        text description
        text category
        int points_cost
        text min_tier
        int inventory_count
        int is_active
        text voucher_prefix
        text created_at
    }

    REDEMPTIONS {
        text id PK
        text customer_id FK
        text reward_id FK
        int points_spent
        text voucher_code UK
        text status
        text created_at
    }

    FRAUD_LOGS {
        text id PK
        text ip_address
        text customer_id FK
        text attempted_code
        text reason
        text severity
        text ip_hash
        text created_at
    }

    BLOCKED_IPS {
        text id PK
        text ip_address UK
        text reason
        text blocked_by
        text created_at
    }

    AUDIT_LOGS {
        text id PK
        text action
        text actor
        text details
        text ip_address
        text created_at
    }
```

---

## 4. System Sequence & Anti-Fraud Execution Flow

The sequence below illustrates the complete defense-in-depth pipeline executed when a customer scans or enters a box claim code:

```mermaid
sequenceDiagram
    autonumber
    actor Customer as 📱 Customer
    participant API as 🌐 Express Gateway
    participant AntiFraud as 🛡️ Anti-Fraud Service
    participant Crypto as 🔐 Crypto Service
    participant DB as 🗄️ SQLite Database (WAL)
    participant Socket as ⚡ Socket.IO
    actor Owner as 📊 Factory Owner

    Customer->>API: POST /api/claim (code, phone, name)
    API->>AntiFraud: Check IP Blacklist & Rate Limit
    alt IP Blacklisted or Rate Limit Exceeded
        AntiFraud-->>API: 403 Forbidden / 429 Too Many Requests
        API-->>Customer: Error (Blocked / Cooldown)
    else Passed Firewall
        API->>Crypto: normalizeCode(rawCode) & hashClaimCode(clean)
        Crypto-->>API: codeHash (HMAC-SHA256)
        API->>DB: Query customer by phone & code by codeHash
        alt Code Not Found
            API->>AntiFraud: recordFailedAttempt(IP, 'CODE_NOT_FOUND')
            API-->>Customer: 404 Code Not Found
        else Code Already Redeemed
            API->>AntiFraud: recordFailedAttempt(IP, 'ALREADY_REDEEMED')
            API->>Socket: emit('fraud:alert', { reason, ip })
            Socket-->>Owner: 🚨 Live Alert (Duplicate Reuse Blocked)
            API-->>Customer: 409 Conflict (Already Redeemed on Date)
        else Valid Active Code
            API->>DB: BEGIN IMMEDIATE TRANSACTION
            DB->>DB: UPDATE codes SET status='REDEEMED' WHERE id=? AND status='ACTIVE'
            alt Concurrency Collision (changes == 0)
                DB->>DB: ROLLBACK
                API-->>Customer: 409 Conflict (Double-Spend Blocked)
            else Atomic Lock Acquired
                DB->>DB: INSERT INTO claims (base_pts, multiplier, awarded_pts)
                DB->>DB: UPDATE customers SET current_points, tier
                DB->>DB: COMMIT TRANSACTION
                API->>Socket: emit('claim:created', { customer, points, product })
                Socket-->>Owner: 🔔 Live Telemetry Update (+Points, +Claim)
                API-->>Customer: 200 OK (Points Credited, Tier Progress)
            end
        end
    end
```

---

## 5. Box Code Lifecycle State Machine

Each physical box code moves through a deterministic lifecycle state machine:

```mermaid
stateDiagram-v2
    [*] --> GENERATED: Factory Batch Creation
    GENERATED --> PACKAGED: Box Inner Seal Printed
    PACKAGED --> ACTIVE: Pallet Dispatched to Retail
    ACTIVE --> REDEEMED: Verified Customer Unboxing & Claim
    ACTIVE --> PAUSED: Quality Inspection Pause
    PAUSED --> ACTIVE: Quality Inspection Passed
    ACTIVE --> REVOKED: Pallet Recall / Transit Theft
    PACKAGED --> REVOKED: Assembly Line Defect
    REDEEMED --> [*]: Single-Use Completed (Immutable)
    REVOKED --> [*]: Blacklisted & Quarantined
```

---

## 6. Defense-in-Depth Security Architecture

1. **Zero Plaintext Token Storage**:
   * Scratch codes are never written to disk or database tables in plaintext.
   * Codes are verified exclusively through salted HMAC-SHA256 digests (`crypto.createHmac('sha256', HMAC_SECRET)`).
2. **Entropy Barrier**:
   * 16 alphanumeric characters chosen from a custom 32-character alphabet excluding ambiguous glyphs (`0`, `O`, `1`, `I`, `L`).
   * Total search space: $32^{16} \approx 1.2 \times 10^{24}$ possibilities ($\sim 80$ bits of entropy). Brute-force scanning is mathematically impossible.
3. **Sliding-Window Rate Limiter & Velocity Quotas**:
   * Enforces a sliding time window (15 minutes) tracking failed redemption attempts per IP address.
   * If 10 failed attempts occur within 15 minutes, the IP is automatically blacklisted in `blocked_ips` with an automated firewall rule.
   * Per-customer velocity limit: maximum 5 box claims per 24 hours.
4. **Immediate Transaction Isolation**:
   * SQLite `BEGIN IMMEDIATE TRANSACTION` ensures write locks are acquired up front, eliminating time-of-check to time-of-use (TOCTOU) race conditions.
   * Conditional atomic updates (`WHERE status = 'ACTIVE'`) strictly prevent double spending.
5. **Cascading Pallet Revocation**:
   * Changing a manufacturing batch to `REVOKED` automatically transitions every unredeemed code in that batch to `REVOKED` within an atomic transaction.
