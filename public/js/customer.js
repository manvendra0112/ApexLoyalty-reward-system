// ==============================================================================
// ApexLoyalty™ — Customer Portal Client Logic (Light Ops UI)
// ==============================================================================

const state = {
  customer: {
    id: 'cust-rohan-001',
    phone: '+919876543210',
    name: 'Rohan Mehta',
    current_points: 1650,
    lifetime_points: 2100,
    tier: 'GOLD',
    tierMultiplier: 1.25,
    progressPercent: 41,
    pointsToNextTier: 2350,
    nextTier: 'Platinum'
  },
  rewards: [],
  rewardCategory: 'ALL',
  affordableOnly: false,
  lastClaim: null,
  mediaStream: null,
  scanTimer: null
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message, type = 'info') {
  const stack = document.getElementById('toast-container');
  if (!stack) return;

  const item = document.createElement('div');
  item.className = `toast-item ${type}`;
  const label = type === 'success' ? 'Success' : type === 'error' ? 'Error' : type === 'warning' ? 'Notice' : 'Info';
  item.innerHTML = `<strong>${label}:</strong> <span>${escapeHtml(message)}</span>`;
  stack.appendChild(item);

  setTimeout(() => {
    item.style.opacity = '0';
    item.style.transform = 'translateY(8px)';
    setTimeout(() => item.remove(), 260);
  }, 4200);
}

function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
  } else {
    fallbackCopy(text);
  }
}

function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.left = '-9999px';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); } catch (_) {}
  document.body.removeChild(ta);
}

function playFeedbackTone(kind) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (kind === 'success') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.09);
      osc.frequency.setValueAtTime(783.99, ctx.currentTime + 0.18);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.6);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(170, ctx.currentTime);
      osc.frequency.linearRampToValueAtTime(110, ctx.currentTime + 0.25);
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
    }
  } catch (_) {}
}

function launchConfetti() {
  const canvas = document.getElementById('confetti-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  const colors = ['#2563eb', '#059669', '#d97706', '#7c3aed', '#0ea5e9'];
  const particles = Array.from({ length: 70 }, () => ({
    x: canvas.width / 2,
    y: canvas.height / 2,
    vx: (Math.random() - 0.5) * 15,
    vy: (Math.random() - 0.72) * 15,
    size: Math.random() * 7 + 4,
    color: colors[Math.floor(Math.random() * colors.length)],
    alpha: 1,
    angle: Math.random() * 360,
    spin: (Math.random() - 0.5) * 10
  }));

  function tick() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let active = false;
    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.34;
      p.alpha -= 0.016;
      p.angle += p.spin;
      if (p.alpha > 0) {
        active = true;
        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate((p.angle * Math.PI) / 180);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        ctx.restore();
      }
    }
    if (active) requestAnimationFrame(tick);
    else ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  tick();
}

// ==============================================================================
// Native <dialog> Light-Dismiss Fallback & Close Wiring
// ==============================================================================
function setupDialogs() {
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const isOutside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    document.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
      let downOutside = false;
      dialog.addEventListener('pointerdown', (e) => { downOutside = isOutside(e, dialog); });
      dialog.addEventListener('pointerup', (e) => { if (downOutside && isOutside(e, dialog)) dialog.close(); });
    });
  }

  document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.getAttribute('data-close-dialog'));
      if (target && target.open) target.close();
    });
  });
}

// ==============================================================================
// Accessible Tabs (aria-selected + hidden="until-found" + beforematch)
// ==============================================================================
function activateTab(tabBtn) {
  const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
  const panels = Array.from(document.querySelectorAll('[role="tabpanel"]'));

  tabs.forEach((t) => {
    const selected = t === tabBtn;
    t.setAttribute('aria-selected', String(selected));
    t.tabIndex = selected ? 0 : -1;
  });

  const targetPanelId = tabBtn.getAttribute('data-panel');
  panels.forEach((p) => {
    if (p.id === targetPanelId) {
      p.removeAttribute('hidden');
      p.tabIndex = 0;
    } else {
      p.setAttribute('hidden', 'until-found');
      p.removeAttribute('tabindex');
    }
  });

  tabBtn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function setupTabs() {
  const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
  tabs.forEach((tab, idx) => {
    tab.addEventListener('click', () => activateTab(tab));
    tab.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        const next = tabs[(idx + 1) % tabs.length];
        next.focus();
        activateTab(next);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const prev = tabs[(idx - 1 + tabs.length) % tabs.length];
        prev.focus();
        activateTab(prev);
      }
    });
  });

  document.querySelectorAll('[role="tabpanel"]').forEach((panel) => {
    panel.addEventListener('beforematch', () => {
      const ownerTab = document.querySelector(`[data-panel="${panel.id}"]`);
      if (ownerTab) activateTab(ownerTab);
    });
  });
}

// ==============================================================================
// Code Formatter (XXXX-XXXX-XXXX-XXXX)
// ==============================================================================
function formatCodeString(raw) {
  const clean = String(raw || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 16);
  const chunks = [];
  for (let i = 0; i < clean.length; i += 4) chunks.push(clean.slice(i, i + 4));
  return chunks.join('-');
}

function setupCodeInput() {
  const input = document.getElementById('claim-code-input');
  if (!input) return;

  input.addEventListener('input', () => {
    input.value = formatCodeString(input.value);
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Backspace') {
      const pos = input.selectionStart;
      if (pos > 0 && input.value[pos - 1] === '-') {
        e.preventDefault();
        input.value = formatCodeString(input.value.slice(0, pos - 2) + input.value.slice(pos));
      }
    }
  });

  input.addEventListener('paste', (e) => {
    e.preventDefault();
    const text = (e.clipboardData || window.clipboardData).getData('text') || '';
    input.value = formatCodeString(text);
  });
}

// ==============================================================================
// Profile & Data Loaders
// ==============================================================================
async function refreshCustomerProfile(phone = state.customer.phone) {
  if (!phone) return;
  try {
    const res = await fetch(`/api/customer/lookup?phone=${encodeURIComponent(phone)}`);
    const data = await res.json();

    if (data.success) {
      state.customer = data.data;
    } else {
      state.customer = {
        id: null,
        phone,
        name: 'New Customer',
        current_points: 0,
        lifetime_points: 0,
        tier: 'BRONZE',
        tierMultiplier: 1.0,
        progressPercent: 0,
        pointsToNextTier: 500,
        nextTier: 'Silver'
      };
    }

    localStorage.setItem('apex_customer_light', JSON.stringify(state.customer));
    renderProfile();
    await Promise.all([loadRewards(), loadVouchers(), loadClaimHistory()]);
  } catch (err) {
    console.warn('Profile refresh failed:', err);
  }
}

function renderProfile() {
  const c = state.customer;
  document.getElementById('profile-avatar').textContent = (c.name || 'C').charAt(0).toUpperCase();
  document.getElementById('profile-name').textContent = c.name || 'Customer';
  document.getElementById('profile-phone').textContent = c.phone || '';
  document.getElementById('profile-points').textContent = (c.current_points || 0).toLocaleString();

  const tierBadge = document.getElementById('profile-tier-badge');
  const mult = c.tierMultiplier || 1.0;
  tierBadge.className = `tier-badge tier-${c.tier || 'BRONZE'}`;
  tierBadge.textContent = `${c.tier || 'BRONZE'} (${mult}x)`;

  const progBar = document.getElementById('tier-progress-bar');
  const progText = document.getElementById('tier-progress-text');
  const progLeft = document.getElementById('tier-progress-pts-left');

  if (c.nextTier) {
    progText.textContent = `Next: ${c.nextTier}`;
    progLeft.textContent = `${(c.pointsToNextTier || 0).toLocaleString()} pts left`;
    progBar.style.width = `${Math.min(100, Math.max(0, c.progressPercent || 0))}%`;
  } else {
    progText.textContent = 'Top Tier Unlocked';
    progLeft.textContent = '1.5x Max Multiplier';
    progBar.style.width = '100%';
  }

  const phoneInput = document.getElementById('customer-phone-input');
  const nameInput = document.getElementById('customer-name-input');
  if (phoneInput && c.phone) phoneInput.value = c.phone;
  if (nameInput && c.name && c.name !== 'New Customer') nameInput.value = c.name;
}

async function loadRewards() {
  const grid = document.getElementById('rewards-grid');
  if (!grid) return;

  try {
    const query = state.customer.id ? `?customerId=${encodeURIComponent(state.customer.id)}` : '';
    const res = await fetch(`/api/rewards${query}`);
    const result = await res.json();
    if (!result.success) return;

    state.rewards = result.data || [];
    renderRewards();
  } catch (err) {
    grid.innerHTML = `<div style="color: var(--danger);">Failed to load rewards catalog.</div>`;
  }
}

function renderRewards() {
  const grid = document.getElementById('rewards-grid');
  if (!grid) return;

  const tierOrder = { BRONZE: 1, SILVER: 2, GOLD: 3, PLATINUM: 4 };
  const custRank = tierOrder[state.customer.tier] || 1;

  const filtered = state.rewards.filter((r) => {
    if (state.rewardCategory !== 'ALL' && r.category !== state.rewardCategory) return false;
    if (state.affordableOnly) {
      const canAfford = (state.customer.current_points || 0) >= r.points_cost;
      const tierOk = custRank >= (tierOrder[r.min_tier] || 1);
      if (!canAfford || !tierOk) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    grid.innerHTML = `<div style="grid-column: 1 / -1; text-align: center; padding: 28px; color: var(--ink-muted);">No rewards match your current filter.</div>`;
    return;
  }

  grid.innerHTML = filtered.map((r) => {
    const canAfford = (state.customer.current_points || 0) >= r.points_cost;
    const tierOk = custRank >= (tierOrder[r.min_tier] || 1);
    const inStock = r.inventory_count === -1 || r.inventory_count > 0;
    const eligible = Boolean(state.customer.id) && canAfford && tierOk && inStock;

    let btnText = 'Redeem Reward';
    if (!state.customer.id) btnText = 'Claim a box first';
    else if (!inStock) btnText = 'Out of Stock';
    else if (!tierOk) btnText = `Requires ${r.min_tier}`;
    else if (!canAfford) btnText = `Need ${(r.points_cost - (state.customer.current_points || 0)).toLocaleString()} more pts`;

    return `
      <article class="reward-card">
        <div>
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 10px;">
            <span class="pill pill-neutral">${escapeHtml(r.category)}</span>
            <span class="tier-badge tier-${escapeHtml(r.min_tier)}">${escapeHtml(r.min_tier)}+</span>
          </div>
          <h3 style="font-size: 1rem; font-weight: 700; margin-bottom: 6px;">${escapeHtml(r.title)}</h3>
          <p style="font-size: 0.84rem; color: var(--ink-muted);">${escapeHtml(r.description)}</p>
        </div>
        <div>
          <div style="display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 10px;">
            <strong class="tabular" style="font-size: 1.1rem; color: var(--accent);">${Number(r.points_cost).toLocaleString()} pts</strong>
            <span style="font-size: 0.76rem; color: var(--ink-muted);">
              ${r.inventory_count === -1 ? 'Unlimited' : `${r.inventory_count} left`}
            </span>
          </div>
          <button
            type="button"
            class="btn ${eligible ? 'btn-primary' : 'btn-secondary'} btn-block redeem-reward-btn"
            data-reward-id="${escapeHtml(r.id)}"
            ${eligible ? '' : 'disabled'}
          >${escapeHtml(btnText)}</button>
        </div>
      </article>
    `;
  }).join('');

  grid.querySelectorAll('.redeem-reward-btn').forEach((btn) => {
    btn.addEventListener('click', () => handleRedeemReward(btn.getAttribute('data-reward-id')));
  });
}

async function handleRedeemReward(rewardId) {
  if (!state.customer.id) {
    showToast('Please claim at least one box to activate your account.', 'warning');
    return;
  }

  try {
    const res = await fetch('/api/rewards/redeem', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ customerId: state.customer.id, rewardId })
    });
    const result = await res.json();

    if (!result.success) {
      playFeedbackTone('error');
      showToast(result.error || 'Redemption failed.', 'error');
      return;
    }

    playFeedbackTone('success');
    showToast(`Voucher issued: ${result.data.voucherCode}`, 'success');
    await refreshCustomerProfile(state.customer.phone);
    activateTab(document.getElementById('tab-btn-vouchers'));
  } catch (err) {
    showToast('Network error while redeeming reward.', 'error');
  }
}

async function loadVouchers() {
  const container = document.getElementById('vouchers-container');
  const badge = document.getElementById('voucher-count-badge');
  if (!container) return;

  if (!state.customer.id) {
    if (badge) badge.textContent = '0';
    container.innerHTML = `<div style="text-align: center; padding: 28px; color: var(--ink-muted);">Claim a box or switch to an existing profile to view vouchers.</div>`;
    return;
  }

  try {
    const res = await fetch(`/api/rewards/my-vouchers/${encodeURIComponent(state.customer.id)}`);
    const result = await res.json();
    const vouchers = result.data || [];
    if (badge) badge.textContent = String(vouchers.length);

    if (vouchers.length === 0) {
      container.innerHTML = `<div style="text-align: center; padding: 28px; color: var(--ink-muted);">No vouchers redeemed yet.</div>`;
      return;
    }

    container.innerHTML = vouchers.map((v) => `
      <div class="voucher-card">
        <div>
          <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px;">
            <strong>${escapeHtml(v.reward_title)}</strong>
            <span class="pill pill-active">${escapeHtml(v.status)}</span>
          </div>
          <div style="font-size: 0.8rem; color: var(--ink-muted);">
            Spent ${Number(v.points_spent).toLocaleString()} pts • ${new Date(v.created_at).toLocaleDateString()}
          </div>
        </div>
        <div style="display: flex; align-items: center; gap: 8px;">
          <code style="background: var(--bg-surface); border: 1px solid var(--border-strong); padding: 6px 10px; border-radius: var(--radius-sm); font-weight: 700;">${escapeHtml(v.voucher_code)}</code>
          <button type="button" class="btn btn-sm btn-secondary copy-voucher-btn" data-code="${escapeHtml(v.voucher_code)}">Copy</button>
        </div>
      </div>
    `).join('');

    container.querySelectorAll('.copy-voucher-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        copyText(btn.getAttribute('data-code'));
        showToast('Voucher code copied to clipboard.', 'success');
      });
    });
  } catch (err) {
    container.innerHTML = `<div style="color: var(--danger);">Failed to load vouchers.</div>`;
  }
}

async function loadClaimHistory() {
  const tbody = document.getElementById('claimed-boxes-tbody');
  if (!tbody) return;

  if (!state.customer.id) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: var(--ink-muted);">No claimed boxes yet.</td></tr>`;
    return;
  }

  try {
    const res = await fetch(`/api/claim/history/${encodeURIComponent(state.customer.id)}`);
    const result = await res.json();
    const rows = result.data || [];

    if (rows.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: var(--ink-muted);">No boxes registered yet.</td></tr>`;
      return;
    }

    tbody.innerHTML = rows.map((row, i) => `
      <tr>
        <td><strong>${escapeHtml(row.product_name)}</strong></td>
        <td><code>${escapeHtml(row.sku)}</code></td>
        <td><code>${escapeHtml(row.serial_number)}</code></td>
        <td class="tabular">${row.base_points}</td>
        <td class="tabular">${row.tier_multiplier}x</td>
        <td class="tabular" style="font-weight: 700; color: var(--success);">+${row.points_awarded}</td>
        <td>${new Date(row.created_at).toLocaleDateString()}</td>
        <td><button type="button" class="btn btn-sm btn-secondary view-cert-btn" data-idx="${i}">Certificate</button></td>
      </tr>
    `).join('');

    tbody.querySelectorAll('.view-cert-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const row = rows[Number(btn.getAttribute('data-idx'))];
        openCertificateDialog({
          productName: row.product_name,
          sku: row.sku,
          serialNumber: row.serial_number,
          customerName: state.customer.name,
          date: row.created_at,
          warrantyId: `WAR-${String(row.serial_number || 'BOX').slice(-6)}`
        });
      });
    });
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: var(--danger);">Error loading box history.</td></tr>`;
  }
}

async function loadTiers() {
  const grid = document.getElementById('tiers-cards-grid');
  if (!grid) return;

  try {
    const res = await fetch('/api/customer/tiers');
    const result = await res.json();
    if (!result.success) return;

    const tiers = Object.entries(result.data || {});
    grid.innerHTML = tiers.map(([key, t]) => `
      <div class="panel" style="padding: 18px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
          <span class="tier-badge tier-${escapeHtml(key)}">${escapeHtml(t.name)}</span>
          <strong class="tabular" style="color: var(--accent);">${t.multiplier}x Points</strong>
        </div>
        <div style="font-size: 0.82rem; color: var(--ink-muted); margin-bottom: 10px;">
          Minimum Lifetime Points: <strong class="tabular">${Number(t.minPoints).toLocaleString()}</strong>
        </div>
        <ul style="padding-left: 18px; font-size: 0.84rem; color: var(--ink-secondary);">
          ${(t.perks || []).map((p) => `<li>${escapeHtml(p)}</li>`).join('')}
        </ul>
      </div>
    `).join('');
  } catch (err) {
    grid.innerHTML = `<div style="color: var(--danger);">Failed to load tier rules.</div>`;
  }
}

// ==============================================================================
// Claim Box Submission & Modals
// ==============================================================================
async function handleClaimSubmit(e) {
  e.preventDefault();
  const codeInput = document.getElementById('claim-code-input');
  const phoneInput = document.getElementById('customer-phone-input');
  const nameInput = document.getElementById('customer-name-input');
  const btn = document.getElementById('submit-claim-btn');

  const claimCode = codeInput.value.trim();
  const phone = phoneInput.value.trim();
  const name = nameInput.value.trim();

  if (!claimCode || !phone) {
    showToast('Please enter both a box claim code and your phone number.', 'warning');
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Verifying...';

  try {
    const res = await fetch('/api/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: claimCode, phone, name })
    });
    const result = await res.json();

    if (!res.ok || !result.success) {
      playFeedbackTone('error');
      showToast(result.error || 'Claim rejected.', 'error');
      return;
    }

    playFeedbackTone('success');
    launchConfetti();
    state.lastClaim = result.data;
    codeInput.value = '';

    await refreshCustomerProfile(phone);
    openClaimSuccessDialog(result.data);
  } catch (err) {
    playFeedbackTone('error');
    showToast('Network error submitting claim.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Claim Loyalty Points';
  }
}

function openClaimSuccessDialog(data) {
  const tierName = data.customer?.tierName || data.customer?.tier || state.customer.tier;
  document.getElementById('success-product-title').textContent = `${data.productName} (${data.serialNumber})`;
  document.getElementById('success-points-awarded').textContent = `+${data.pointsAwarded}`;
  document.getElementById('success-multiplier-bonus').textContent =
    data.tierMultiplier > 1
      ? `Includes ${Math.round((data.tierMultiplier - 1) * 100)}% ${tierName} tier bonus!`
      : `Base ${data.basePoints} points credited`;

  const banner = document.getElementById('tier-upgrade-banner');
  if (data.tierUpgrade?.isUpgraded) {
    banner.hidden = false;
    banner.textContent = `Tier Upgraded! You reached ${data.tierUpgrade.newTierName} Tier (${data.tierUpgrade.multiplier}x multiplier).`;
  } else {
    banner.hidden = true;
  }

  document.getElementById('claim-success-dialog').showModal();
}

function openCertificateDialog(info) {
  document.getElementById('cert-product-name').textContent = info.productName || '-';
  document.getElementById('cert-serial').textContent = info.serialNumber || '-';
  document.getElementById('cert-sku').textContent = info.sku || 'GENUINE-BOX';
  document.getElementById('cert-customer').textContent = info.customerName || 'Customer';
  document.getElementById('cert-date').textContent = new Date(info.date || Date.now()).toLocaleDateString();
  document.getElementById('cert-warranty-id').textContent = info.warrantyId || 'WAR-VERIFIED';
  document.getElementById('certificate-dialog').showModal();
}

// ==============================================================================
// QR Scanner (Webcam + Image + Demo Simulator)
// ==============================================================================
function stopWebcam() {
  if (state.scanTimer) {
    clearInterval(state.scanTimer);
    state.scanTimer = null;
  }
  if (state.mediaStream) {
    state.mediaStream.getTracks().forEach((t) => t.stop());
    state.mediaStream = null;
  }
  const video = document.getElementById('scanner-video');
  const placeholder = document.getElementById('scanner-placeholder');
  if (video) {
    video.srcObject = null;
    video.style.display = 'none';
  }
  if (placeholder) placeholder.style.display = 'block';
}

function applyDecodedQrText(rawText) {
  let code = rawText;
  try {
    const url = new URL(rawText);
    const paramCode = url.searchParams.get('code');
    if (paramCode) code = paramCode;
  } catch (_) {}

  document.getElementById('claim-code-input').value = formatCodeString(code);
  stopWebcam();
  document.getElementById('scanner-drawer').hidden = true;
  showToast('QR code scanned and populated.', 'success');
}

function setupScanner() {
  const drawer = document.getElementById('scanner-drawer');
  const toggleBtn = document.getElementById('toggle-scanner-btn');
  const closeBtn = document.getElementById('close-scanner-btn');
  const startCamBtn = document.getElementById('start-webcam-btn');
  const fileInput = document.getElementById('qr-file-input');
  const scanDemoBtn = document.getElementById('scan-selected-box-btn');

  toggleBtn?.addEventListener('click', () => {
    drawer.hidden = !drawer.hidden;
    if (drawer.hidden) stopWebcam();
  });

  closeBtn?.addEventListener('click', () => {
    drawer.hidden = true;
    stopWebcam();
  });

  startCamBtn?.addEventListener('click', async () => {
    const statusText = document.getElementById('camera-status-text');
    const video = document.getElementById('scanner-video');
    const placeholder = document.getElementById('scanner-placeholder');

    if (!navigator.mediaDevices?.getUserMedia) {
      showToast('Camera API unavailable in this browser.', 'warning');
      return;
    }

    try {
      state.mediaStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      video.srcObject = state.mediaStream;
      await video.play();
      video.style.display = 'block';
      placeholder.style.display = 'none';

      if ('BarcodeDetector' in window) {
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        state.scanTimer = setInterval(async () => {
          try {
            const codes = await detector.detect(video);
            if (codes.length > 0) applyDecodedQrText(codes[0].rawValue);
          } catch (_) {}
        }, 400);
      } else if (statusText) {
        statusText.textContent = 'Camera active (use demo selector if BarcodeDetector unsupported)';
      }
    } catch (err) {
      showToast('Camera permission denied or unavailable.', 'warning');
    }
  });

  fileInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!('BarcodeDetector' in window)) {
      showToast('QR image decoding requires BarcodeDetector; use the demo box selector below.', 'info');
      return;
    }
    try {
      const bitmap = await createImageBitmap(file);
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      const codes = await detector.detect(bitmap);
      if (codes.length > 0) applyDecodedQrText(codes[0].rawValue);
      else showToast('No QR code detected in that image.', 'warning');
    } catch (_) {
      showToast('Could not decode QR image.', 'error');
    }
  });

  scanDemoBtn?.addEventListener('click', () => {
    const selected = document.getElementById('demo-box-selector').value;
    applyDecodedQrText(selected);
  });
}

// ==============================================================================
// Initialization
// ==============================================================================
document.addEventListener('DOMContentLoaded', () => {
  setupDialogs();
  setupTabs();
  setupCodeInput();
  setupScanner();

  const saved = localStorage.getItem('apex_customer_light');
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (parsed?.phone) state.customer = parsed;
    } catch (_) {}
  }

  // Handle deep-linked ?code=...
  const params = new URLSearchParams(window.location.search);
  const urlCode = params.get('code');
  if (urlCode) {
    document.getElementById('claim-code-input').value = formatCodeString(urlCode);
  }

  document.getElementById('claim-form')?.addEventListener('submit', handleClaimSubmit);

  document.getElementById('open-account-modal-btn')?.addEventListener('click', () => {
    document.getElementById('login-phone-input').value = state.customer.phone || '';
    document.getElementById('account-dialog').showModal();
  });

  document.getElementById('account-login-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const phone = document.getElementById('login-phone-input').value.trim();
    if (!phone) return;
    await refreshCustomerProfile(phone);
    document.getElementById('account-dialog').close();
    showToast(`Loaded account for ${phone}`, 'success');
  });

  document.querySelectorAll('.switch-demo-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const phone = btn.getAttribute('data-phone');
      refreshCustomerProfile(phone);
      showToast(`Switched profile to ${btn.textContent.trim()}`, 'info');
    });
  });

  document.querySelectorAll('.demo-fill').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('claim-code-input').value = formatCodeString(btn.getAttribute('data-code'));
    });
  });

  document.querySelectorAll('.rew-filter').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.rew-filter').forEach((b) => b.classList.remove('active-chip'));
      btn.classList.add('active-chip');
      state.rewardCategory = btn.getAttribute('data-category');
      renderRewards();
    });
  });

  document.getElementById('filter-affordable-only')?.addEventListener('change', (e) => {
    state.affordableOnly = e.target.checked;
    renderRewards();
  });

  document.getElementById('continue-shopping-btn')?.addEventListener('click', () => {
    document.getElementById('claim-success-dialog').close();
    activateTab(document.getElementById('tab-btn-rewards'));
  });

  document.getElementById('claim-another-btn')?.addEventListener('click', () => {
    document.getElementById('claim-success-dialog').close();
    document.getElementById('claim-code-input').focus();
  });

  document.getElementById('view-success-cert-btn')?.addEventListener('click', () => {
    document.getElementById('claim-success-dialog').close();
    if (state.lastClaim) {
      openCertificateDialog({
        productName: state.lastClaim.productName,
        sku: state.lastClaim.sku || 'GENUINE-BOX',
        serialNumber: state.lastClaim.serialNumber,
        customerName: state.customer.name,
        date: state.lastClaim.redeemedAt,
        warrantyId: `WAR-${String(state.lastClaim.serialNumber || 'BOX').slice(-6)}`
      });
    }
  });

  refreshCustomerProfile(state.customer.phone);
  loadTiers();
});
