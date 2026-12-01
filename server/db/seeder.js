const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { getDatabase, initSchema, runAsync } = require('./database');
const { generateClaimCode, hashClaimCode, formatCode } = require('../services/cryptoService');

const DEMO_CODES_FILE = path.join(__dirname, '../../DEMO_CODES.json');

async function seedDatabase(customPath) {
  console.log('[Seeder] Initializing database schema...');
  const db = await initSchema(customPath);

  // Clear existing records to ensure clean idempotent seed
  console.log('[Seeder] Cleaning existing tables...');
  await runAsync(db, 'DELETE FROM claims');
  await runAsync(db, 'DELETE FROM redemptions');
  await runAsync(db, 'DELETE FROM codes');
  await runAsync(db, 'DELETE FROM batches');
  await runAsync(db, 'DELETE FROM customers');
  await runAsync(db, 'DELETE FROM rewards');
  await runAsync(db, 'DELETE FROM fraud_logs');
  await runAsync(db, 'DELETE FROM blocked_ips');
  await runAsync(db, 'DELETE FROM audit_logs');

  console.log('[Seeder] Inserting Factory Manufacturing Batches...');
  const batches = [
    {
      id: 'batch-apx-2026-001',
      batch_code: 'BATCH-2026-APX01',
      product_name: 'Apex Pro Cordless Drill Kit (20V Brushless)',
      sku: 'SKU-APX-20V-MAX',
      box_count: 25,
      points_per_box: 150,
      status: 'ACTIVE',
      mfg_date: '2026-10-15',
      expiry_date: '2028-10-15',
      notes: 'Assembly Line A - Q4 Production Run for North American Retailers'
    },
    {
      id: 'batch-pag-2026-002',
      batch_code: 'BATCH-2026-PAG02',
      product_name: 'Precision Heavy-Duty Angle Grinder 850W',
      sku: 'SKU-PAG-850-PRO',
      box_count: 20,
      points_per_box: 100,
      status: 'ACTIVE',
      mfg_date: '2026-11-01',
      expiry_date: '2028-11-01',
      notes: 'Assembly Line B - Packaged with dual abrasive grinding wheels'
    },
    {
      id: 'batch-slb-2026-003',
      batch_code: 'BATCH-2026-SLB03',
      product_name: 'Smart Lithium-Ion Battery Pack 4.0Ah with Thermal Shield',
      sku: 'SKU-SLB-40-LION',
      box_count: 30,
      points_per_box: 80,
      status: 'ACTIVE',
      mfg_date: '2026-11-10',
      expiry_date: '2028-11-10',
      notes: 'Assembly Line C - Packaged in anti-static tamper-evident blister box'
    },
    {
      id: 'batch-qnt-2026-004',
      batch_code: 'BATCH-2026-QNT04',
      product_name: 'Industrial Circular Saw 1200W (Warehouse Quarantine Test)',
      sku: 'SKU-ICS-1200-W',
      box_count: 10,
      points_per_box: 120,
      status: 'REVOKED', // Intentionally revoked batch to demonstrate anti-fraud enforcement!
      mfg_date: '2026-10-20',
      expiry_date: '2028-10-20',
      notes: 'Recalled pallet due to carton packaging seal defect during freight transit'
    },
    {
      id: 'batch-rhd-2026-005',
      batch_code: 'BATCH-2026-RHD05',
      product_name: 'Heavy-Duty SDS Rotary Hammer Drill 1100W',
      sku: 'SKU-RHD-1100-PRO',
      box_count: 20,
      points_per_box: 180,
      status: 'ACTIVE',
      mfg_date: '2026-11-12',
      expiry_date: '2028-11-12',
      notes: 'Assembly Line D - High impact commercial grade hammer drills'
    },
    {
      id: 'batch-wld-2026-006',
      batch_code: 'BATCH-2026-WLD06',
      product_name: 'Digital Inverter Arc Welder 200A (IGBT Technology)',
      sku: 'SKU-WLD-200-IGBT',
      box_count: 15,
      points_per_box: 250,
      status: 'ACTIVE',
      mfg_date: '2026-11-14',
      expiry_date: '2028-11-14',
      notes: 'Assembly Line E - Precision fabrication welding units with smart display'
    },
    {
      id: 'batch-cmp-2026-007',
      batch_code: 'BATCH-2026-CMP07',
      product_name: 'Silent Oil-Free Workshop Air Compressor 50L',
      sku: 'SKU-CMP-50L-SLNT',
      box_count: 12,
      points_per_box: 200,
      status: 'ACTIVE',
      mfg_date: '2026-11-16',
      expiry_date: '2028-11-16',
      notes: 'Assembly Line F - Ultra-quiet dual cylinder air compressor units'
    }
  ];

  for (const b of batches) {
    await runAsync(
      db,
      `INSERT INTO batches (id, batch_code, product_name, sku, box_count, points_per_box, status, mfg_date, expiry_date, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [b.id, b.batch_code, b.product_name, b.sku, b.box_count, b.points_per_box, b.status, b.mfg_date, b.expiry_date, b.notes]
    );
  }

  console.log('[Seeder] Inserting Customers...');
  const customers = [
    {
      id: 'cust-rohan-001',
      phone: '+919876543210',
      email: 'rohan.mehta@example.com',
      name: 'Rohan Mehta',
      current_points: 1650,
      lifetime_points: 2100,
      tier: 'GOLD',
      is_blocked: 0
    },
    {
      id: 'cust-priya-002',
      phone: '+919876543211',
      email: 'priya.sharma@example.com',
      name: 'Priya Sharma',
      current_points: 620,
      lifetime_points: 620,
      tier: 'SILVER',
      is_blocked: 0
    },
    {
      id: 'cust-amit-003',
      phone: '+919876543212',
      email: 'amit.patel@example.com',
      name: 'Amit Patel',
      current_points: 150,
      lifetime_points: 150,
      tier: 'BRONZE',
      is_blocked: 0
    },
    {
      id: 'cust-sneha-004',
      phone: '+919876543213',
      email: 'sneha.joshi@example.com',
      name: 'Sneha Joshi',
      current_points: 4200,
      lifetime_points: 4800,
      tier: 'PLATINUM',
      is_blocked: 0
    },
    {
      id: 'cust-fraud-005',
      phone: '+919876500000',
      email: 'bad.actor@tempmail.com',
      name: 'Flagged Suspect User',
      current_points: 0,
      lifetime_points: 0,
      tier: 'BRONZE',
      is_blocked: 1,
      blocked_reason: 'Automated script velocity abuse detected on 2026-11-18'
    },
    {
      id: 'cust-vikram-006',
      phone: '+919876543214',
      email: 'vikram.malhotra@example.com',
      name: 'Vikram Malhotra',
      current_points: 1950,
      lifetime_points: 2400,
      tier: 'GOLD',
      is_blocked: 0
    },
    {
      id: 'cust-ananya-007',
      phone: '+919876543215',
      email: 'ananya.deshmukh@example.com',
      name: 'Ananya Deshmukh',
      current_points: 840,
      lifetime_points: 1100,
      tier: 'SILVER',
      is_blocked: 0
    },
    {
      id: 'cust-rajesh-008',
      phone: '+919876543216',
      email: 'rajesh.verma@example.com',
      name: 'Rajesh Verma',
      current_points: 300,
      lifetime_points: 300,
      tier: 'BRONZE',
      is_blocked: 0
    }
  ];

  for (const c of customers) {
    await runAsync(
      db,
      `INSERT INTO customers (id, phone, email, name, current_points, lifetime_points, tier, is_blocked, blocked_reason)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [c.id, c.phone, c.email, c.name, c.current_points, c.lifetime_points, c.tier, c.is_blocked, c.blocked_reason || null]
    );
  }

  console.log('[Seeder] Generating Box Claim Codes...');
  const demoCodes = [];

  // Deterministic Demo Codes for Easy Testing by Evaluators:
  const presetCodes = [
    {
      rawCode: 'APEX-8822-9911-3344',
      batchId: 'batch-apx-2026-001',
      serial: 'BOX-APX-0001',
      points: 150,
      status: 'ACTIVE',
      description: 'Active Box Code (150 pts) - Apex Pro Cordless Drill Kit'
    },
    {
      rawCode: 'APEX-7733-4455-6677',
      batchId: 'batch-apx-2026-001',
      serial: 'BOX-APX-0002',
      points: 150,
      status: 'ACTIVE',
      description: 'Active Box Code (150 pts) - Apex Pro Cordless Drill Kit'
    },
    {
      rawCode: 'GRND-5544-3322-1100',
      batchId: 'batch-pag-2026-002',
      serial: 'BOX-PAG-0001',
      points: 100,
      status: 'ACTIVE',
      description: 'Active Box Code (100 pts) - Precision Angle Grinder'
    },
    {
      rawCode: 'BATT-9988-7766-5544',
      batchId: 'batch-slb-2026-003',
      serial: 'BOX-SLB-0001',
      points: 80,
      status: 'ACTIVE',
      description: 'Active Box Code (80 pts) - Smart Lithium Battery'
    },
    {
      rawCode: 'USED-1122-3344-5566',
      batchId: 'batch-apx-2026-001',
      serial: 'BOX-APX-0003',
      points: 150,
      status: 'REDEEMED',
      redeemedBy: 'cust-rohan-001',
      redeemedAt: '2026-11-18 14:32:00',
      description: 'Already Redeemed Code (For testing duplicate rejection)'
    },
    {
      rawCode: 'REVK-9900-1122-3344',
      batchId: 'batch-qnt-2026-004',
      serial: 'BOX-ICS-0001',
      points: 120,
      status: 'REVOKED',
      description: 'Revoked Batch Code (For testing pallet recall security)'
    },
    {
      rawCode: 'ROTR-8899-1122-3344',
      batchId: 'batch-rhd-2026-005',
      serial: 'BOX-RHD-0001',
      points: 180,
      status: 'ACTIVE',
      description: 'Active Box Code (180 pts) - Rotary Hammer Drill'
    },
    {
      rawCode: 'WELD-4455-6677-8899',
      batchId: 'batch-wld-2026-006',
      serial: 'BOX-WLD-0001',
      points: 250,
      status: 'ACTIVE',
      description: 'Active Box Code (250 pts) - Inverter Arc Welder'
    },
    {
      rawCode: 'COMP-1122-3344-5566',
      batchId: 'batch-cmp-2026-007',
      serial: 'BOX-CMP-0001',
      points: 200,
      status: 'ACTIVE',
      description: 'Active Box Code (200 pts) - Silent Air Compressor'
    },
    {
      rawCode: 'PAG2-8833-2211-4455',
      batchId: 'batch-pag-2026-002',
      serial: 'BOX-PAG-0002',
      points: 100,
      status: 'REDEEMED',
      redeemedBy: 'cust-priya-002',
      redeemedAt: '2026-11-19 11:20:00',
      description: 'Historical Claim - Priya Sharma (Angle Grinder)'
    },
    {
      rawCode: 'RHD2-9911-3344-5566',
      batchId: 'batch-rhd-2026-005',
      serial: 'BOX-RHD-0002',
      points: 180,
      status: 'REDEEMED',
      redeemedBy: 'cust-sneha-004',
      redeemedAt: '2026-11-20 15:45:00',
      description: 'Historical Claim - Sneha Joshi (Rotary Hammer)'
    }
  ];

  for (const preset of presetCodes) {
    const codeId = `code-${preset.serial.toLowerCase()}`;
    const codeHash = hashClaimCode(preset.rawCode);
    const prefix = preset.rawCode.replace(/[\s\-_]/g, '').slice(0, 4);

    await runAsync(
      db,
      `INSERT INTO codes (id, batch_id, serial_number, code_hash, code_prefix, points, status, redeemed_by_customer_id, redeemed_at, redeemed_ip, redeemed_user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        codeId,
        preset.batchId,
        preset.serial,
        codeHash,
        prefix,
        preset.points,
        preset.status,
        preset.redeemedBy || null,
        preset.redeemedAt || null,
        preset.redeemedBy ? '192.168.1.105' : null,
        preset.redeemedBy ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' : null
      ]
    );

    if (preset.status === 'REDEEMED') {
      // Record in claims table
      await runAsync(
        db,
        `INSERT INTO claims (id, customer_id, code_id, batch_id, base_points, tier_multiplier, points_awarded, ip_address, user_agent, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          `claim-${codeId}`,
          preset.redeemedBy,
          codeId,
          preset.batchId,
          preset.points,
          1.25, // Rohan was Gold tier (1.25x multiplier)
          Math.round(preset.points * 1.25),
          '192.168.1.105',
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
          preset.redeemedAt
        ]
      );
    }

    demoCodes.push({
      claimCode: preset.rawCode,
      serialNumber: preset.serial,
      points: preset.points,
      status: preset.status,
      description: preset.description
    });
  }

  // Generate 15 additional random active codes for Batch 1 & 2
  for (let i = 4; i <= 15; i++) {
    const raw = generateClaimCode();
    const formatted = formatCode(raw);
    const serial = `BOX-APX-${String(i).padStart(4, '0')}`;
    const codeId = `code-apx-${i}`;
    const hash = hashClaimCode(raw);

    await runAsync(
      db,
      `INSERT INTO codes (id, batch_id, serial_number, code_hash, code_prefix, points, status)
       VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')`,
      [codeId, 'batch-apx-2026-001', serial, hash, raw.slice(0, 4), 150]
    );

    if (i <= 6) {
      demoCodes.push({
        claimCode: formatted,
        serialNumber: serial,
        points: 150,
        status: 'ACTIVE',
        description: `Fresh Unclaimed Box #${i} - Apex Pro Drill Kit`
      });
    }
  }

  console.log('[Seeder] Inserting Rewards Catalog...');
  const rewards = [
    {
      id: 'rew-disc-20',
      title: '20% Off Official Accessories Store',
      description: 'Get 20% discount on all spare parts, drill bits, and safety gear at our official factory store.',
      category: 'DISCOUNT',
      points_cost: 200,
      min_tier: 'BRONZE',
      inventory_count: 500,
      voucher_prefix: 'SAVE20-'
    },
    {
      id: 'rew-gift-25',
      title: '$25 Amazon / Home Depot E-Gift Card',
      description: 'Instant $25 digital gift voucher delivered directly to your registered email and SMS.',
      category: 'GIFT_CARD',
      points_cost: 600,
      min_tier: 'SILVER',
      inventory_count: 50,
      voucher_prefix: 'GIFT25-'
    },
    {
      id: 'rew-warr-1yr',
      title: '1-Year Factory Extended Warranty',
      description: 'Full accidental damage and mechanical breakdown coverage backed directly by factory technicians.',
      category: 'WARRANTY',
      points_cost: 350,
      min_tier: 'BRONZE',
      inventory_count: 1000,
      voucher_prefix: 'WARR1Y-'
    },
    {
      id: 'rew-merch-bag',
      title: 'Heavy-Duty Reinforced Workshop Duffel Bag',
      description: 'Water-resistant, industrial ballistic nylon tool bag with padded strap and steel reinforced base.',
      category: 'PRODUCT',
      points_cost: 1000,
      min_tier: 'SILVER',
      inventory_count: 25,
      voucher_prefix: 'BAG100-'
    },
    {
      id: 'rew-cash-50',
      title: '$50 Direct Cashback Deposit',
      description: 'Direct wire transfer of $50 cashback into your verified UPI or bank account within 24 hours.',
      category: 'CASHBACK',
      points_cost: 1200,
      min_tier: 'GOLD',
      inventory_count: 40,
      voucher_prefix: 'CASH50-'
    },
    {
      id: 'rew-vip-tour',
      title: 'VIP Factory Floor Tour & Masterclass Experience',
      description: 'Exclusive 1-day all-access guided tour with our Chief Engineer, private testing lab session, and gourmet lunch.',
      category: 'EXPERIENCE',
      points_cost: 3500,
      min_tier: 'PLATINUM',
      inventory_count: 5,
      voucher_prefix: 'VIPEXP-'
    },
    {
      id: 'rew-warr-2yr',
      title: '2-Year Direct Factory Extended Warranty',
      description: 'Comprehensive 24-month replacement guarantee covering all mechanical and electronic faults.',
      category: 'WARRANTY',
      points_cost: 550,
      min_tier: 'SILVER',
      inventory_count: 500,
      voucher_prefix: 'WARR2Y-'
    },
    {
      id: 'rew-charg-dual',
      title: 'Rapid Dual-Bay 6A Smart Battery Charger',
      description: 'Charges two 20V lithium batteries simultaneously in under 35 minutes with dynamic LED health monitor.',
      category: 'PRODUCT',
      points_cost: 750,
      min_tier: 'SILVER',
      inventory_count: 30,
      voucher_prefix: 'CHRG6A-'
    },
    {
      id: 'rew-merch-gloves',
      title: 'Pro Mechanic Shock-Resistant Safety Gloves',
      description: 'Impact-absorbing Kevlar-reinforced gloves designed for high-vibration power tool usage.',
      category: 'PRODUCT',
      points_cost: 150,
      min_tier: 'BRONZE',
      inventory_count: 200,
      voucher_prefix: 'GLOVES-'
    },
    {
      id: 'rew-cash-100',
      title: '$100 VIP Cash Wire Transfer',
      description: 'Instant direct bank deposit of $100 for verified Platinum VIP tier partners.',
      category: 'CASHBACK',
      points_cost: 2200,
      min_tier: 'PLATINUM',
      inventory_count: 20,
      voucher_prefix: 'CASH100-'
    }
  ];

  for (const r of rewards) {
    await runAsync(
      db,
      `INSERT INTO rewards (id, title, description, category, points_cost, min_tier, inventory_count, voucher_prefix)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [r.id, r.title, r.description, r.category, r.points_cost, r.min_tier, r.inventory_count, r.voucher_prefix]
    );
  }

  console.log('[Seeder] Inserting Pre-Seeded Vouchers & Redemptions...');
  const sampleRedemptions = [
    {
      id: 'rdm-001',
      customer_id: 'cust-rohan-001',
      reward_id: 'rew-disc-20',
      voucher_code: 'SAVE20-8B92-F1C4',
      points_spent: 200,
      created_at: '2026-11-19 16:30:00'
    },
    {
      id: 'rdm-002',
      customer_id: 'cust-sneha-004',
      reward_id: 'rew-gift-25',
      voucher_code: 'GIFT25-4K7A-92D1',
      points_spent: 600,
      created_at: '2026-11-21 11:15:00'
    },
    {
      id: 'rdm-003',
      customer_id: 'cust-sneha-004',
      reward_id: 'rew-warr-1yr',
      voucher_code: 'WARR1Y-2F8B-3C9E',
      points_spent: 350,
      created_at: '2026-11-22 14:05:00'
    }
  ];

  for (const r of sampleRedemptions) {
    await runAsync(
      db,
      `INSERT INTO redemptions (id, customer_id, reward_id, voucher_code, points_spent, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?)`,
      [r.id, r.customer_id, r.reward_id, r.voucher_code, r.points_spent, r.created_at]
    );
  }

  console.log('[Seeder] Inserting Sample Security & Fraud Logs...');
  await runAsync(
    db,
    `INSERT INTO fraud_logs (id, ip_address, customer_id, attempted_code, reason, severity, ip_hash, user_agent, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now', '-2 hours'))`,
    [
      'fraud-001',
      '203.0.113.45',
      null,
      'APEX-0000-0000-9999',
      'INVALID_CODE_BRUTE_FORCE',
      'WARNING',
      'hash_203_0_113_45',
      'Python-requests/2.31.0'
    ]
  );

  await runAsync(
    db,
    `INSERT INTO fraud_logs (id, ip_address, customer_id, attempted_code, reason, severity, ip_hash, user_agent, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now', '-1 hours'))`,
    [
      'fraud-002',
      '198.51.100.89',
      'cust-amit-003',
      'USED-1122-3344-5566',
      'ALREADY_REDEEMED',
      'INFO',
      'hash_198_51_100_89',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
    ]
  );

  await runAsync(
    db,
    `INSERT INTO blocked_ips (id, ip_address, reason, blocked_by)
     VALUES (?, ?, ?, ?)`,
    ['blk-001', '198.51.100.254', 'Exceeded velocity limit (>30 failed attempts in 5 minutes)', 'AUTOMATED_DEFENSE_RULE']
  );

  console.log('[Seeder] Inserting Factory Owner Audit Logs...');
  await runAsync(
    db,
    `INSERT INTO audit_logs (id, action, actor, details, ip_address)
     VALUES (?, ?, ?, ?, ?)`,
    [
      'audit-001',
      'BATCH_DISPATCH_ACTIVATED',
      'FACTORY_OWNER',
      'Activated Batch BATCH-2026-APX01 (25 boxes) for shipment to Ace Hardware distribution centers.',
      '127.0.0.1'
    ]
  );

  await runAsync(
    db,
    `INSERT INTO audit_logs (id, action, actor, details, ip_address)
     VALUES (?, ?, ?, ?, ?)`,
    [
      'audit-002',
      'BATCH_RECALL_REVOKED',
      'FACTORY_OWNER',
      'Revoked Batch BATCH-2026-QNT04 due to packaging seal transit issue.',
      '127.0.0.1'
    ]
  );

  // Write DEMO_CODES.json for immediate testing access
  fs.writeFileSync(DEMO_CODES_FILE, JSON.stringify(demoCodes, null, 2), 'utf8');
  console.log(`[Seeder] Seed complete! Demo codes exported to ${DEMO_CODES_FILE}`);
  return { demoCodes };
}

if (require.main === module) {
  seedDatabase()
    .then(() => {
      console.log('✅ Database seeded successfully!');
      process.exit(0);
    })
    .catch((err) => {
      console.error('❌ Seeding failed:', err);
      process.exit(1);
    });
}

module.exports = { seedDatabase };
