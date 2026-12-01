// ==============================================================================
// ApexLoyalty™ — Factory Owner Command Center Client Logic (Light Ops UI)
// ==============================================================================

const socket = io();

const authState = {
  authenticated: sessionStorage.getItem('apex_admin_auth') !== 'false',
  apiKey: sessionStorage.getItem('apex_admin_auth') !== 'false'
    ? (sessionStorage.getItem('apex_admin_key') || 'factory-owner-dev-key-2026')
    : ''
};

let streamFilter = 'ALL';

function adminHeaders() {
  return {
    'Content-Type': 'application/json',
    'x-api-key': authState.apiKey,
    'x-admin-role': 'factory_owner'
  };
}

function setAdminAuth(key) {
  authState.apiKey = key;
  authState.authenticated = true;
  sessionStorage.setItem('apex_admin_key', key);
  sessionStorage.setItem('apex_admin_auth', 'true');
  const badge = document.getElementById('operator-badge');
  if (badge) badge.hidden = false;
}

function lockAdminConsole() {
  authState.apiKey = '';
  authState.authenticated = false;
  sessionStorage.setItem('apex_admin_key', '');
  sessionStorage.setItem('apex_admin_auth', 'false');
  const badge = document.getElementById('operator-badge');
  if (badge) badge.hidden = true;
  const dialog = document.getElementById('admin-auth-dialog');
  if (dialog && !dialog.open) dialog.showModal();
}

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

function playTelemetryTone(isAlert = false) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isAlert ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(isAlert ? 220 : 880, ctx.currentTime);
    if (!isAlert) osc.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch (_) {}
}

// ==============================================================================
// Native <dialog> & Accessible Sidebar Tabs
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

  // Prevent Esc from closing the auth shield when locked
  const authDialog = document.getElementById('admin-auth-dialog');
  authDialog?.addEventListener('cancel', (e) => {
    if (!authState.authenticated) e.preventDefault();
  });

  document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.getAttribute('data-close-dialog'));
      if (target && target.open) target.close();
    });
  });
}

function activateTab(tabBtn) {
  const tabs = Array.from(document.querySelectorAll('.sidebar-nav [role="tab"]'));
  const panels = Array.from(document.querySelectorAll('[role="tabpanel"]'));

  tabs.forEach((t) => {
    const selected = t === tabBtn;
    t.setAttribute('aria-selected', String(selected));
    t.tabIndex = selected ? 0 : -1;
  });

  const panelId = tabBtn.getAttribute('data-panel');
  panels.forEach((p) => {
    if (p.id === panelId) {
      p.removeAttribute('hidden');
      p.tabIndex = 0;
    } else {
      p.setAttribute('hidden', 'until-found');
      p.removeAttribute('tabindex');
    }
  });
}

function setupTabs() {
  const tabs = Array.from(document.querySelectorAll('.sidebar-nav [role="tab"]'));
  tabs.forEach((tab, idx) => {
    tab.addEventListener('click', () => activateTab(tab));
    tab.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        e.preventDefault();
        const next = tabs[(idx + 1) % tabs.length];
        next.focus();
        activateTab(next);
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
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
// Socket.IO Live Telemetry
// ==============================================================================
function appendFeedRow(html, type = 'CLAIM') {
  const stream = document.getElementById('live-activity-stream');
  if (!stream) return;

  if (stream.children.length === 1 && stream.children[0].textContent.includes('Waiting')) {
    stream.innerHTML = '';
  }

  const row = document.createElement('div');
  row.className = `feed-row ${type === 'FRAUD' ? 'fraud' : ''}`;
  row.setAttribute('data-type', type);
  row.innerHTML = html;

  if (streamFilter !== 'ALL' && type !== streamFilter) {
    row.style.display = 'none';
  }

  stream.prepend(row);
  while (stream.children.length > 30) {
    stream.removeChild(stream.lastElementChild);
  }
}

function setupSocketTelemetry() {
  document.querySelectorAll('.stream-filter').forEach((btn) => {
    btn.addEventListener('click', () => {
      streamFilter = btn.getAttribute('data-filter');
      document.querySelectorAll('.stream-filter').forEach((b) => {
        b.classList.toggle('btn-primary', b === btn);
        b.classList.toggle('btn-secondary', b !== btn);
      });
      document.querySelectorAll('#live-activity-stream .feed-row').forEach((row) => {
        const rowType = row.getAttribute('data-type') || 'CLAIM';
        row.style.display = streamFilter === 'ALL' || rowType === streamFilter ? 'flex' : 'none';
      });
    });
  });

  socket.on('claim:created', (data) => {
    playTelemetryTone(false);
    appendFeedRow(`
      <div>
        <strong>Box Claimed:</strong> ${escapeHtml(data.productName)} (<code>${escapeHtml(data.serialNumber)}</code>) by ${escapeHtml(data.customerName)}
        <div style="font-size: 0.74rem; color: var(--ink-muted);">${new Date(data.redeemedAt).toLocaleTimeString()}</div>
      </div>
      <span class="pill pill-active tabular">+${data.pointsAwarded} pts</span>
    `, 'CLAIM');
    loadDashboardAnalytics();
  });

  socket.on('tier:upgraded', (data) => {
    playTelemetryTone(false);
    appendFeedRow(`
      <div>
        <strong>Tier Upgrade:</strong> ${escapeHtml(data.customerName)} reached <strong>${escapeHtml(data.newTier)}</strong> (${data.multiplier}x)
      </div>
      <span class="pill pill-info">LEVEL UP</span>
    `, 'CLAIM');
  });

  socket.on('fraud:alert', (data) => {
    playTelemetryTone(true);
    appendFeedRow(`
      <div>
        <strong>Security Block:</strong> ${escapeHtml(data.reason)}
        <div style="font-size: 0.74rem; color: var(--ink-muted);">IP: ${escapeHtml(data.ipAddress)} • ${new Date(data.timestamp).toLocaleTimeString()}</div>
      </div>
      <span class="pill pill-danger">BLOCKED</span>
    `, 'FRAUD');
    loadFraudData();
    loadDashboardAnalytics();
  });

  socket.on('reward:redeemed', (data) => {
    appendFeedRow(`
      <div>
        <strong>Reward Redeemed:</strong> ${escapeHtml(data.rewardTitle)} (<code>${escapeHtml(data.voucherCode)}</code>)
      </div>
      <span class="pill pill-neutral tabular">-${data.pointsSpent} pts</span>
    `, 'CLAIM');
    loadDashboardAnalytics();
  });

  socket.on('batch:created', (data) => {
    appendFeedRow(`
      <div>
        <strong>Batch Created:</strong> <code>${escapeHtml(data.batchCode)}</code> (${data.boxCount} boxes)
      </div>
      <span class="pill pill-info">NEW BATCH</span>
    `, 'CLAIM');
    loadBatches();
    loadDashboardAnalytics();
  });
}

// ==============================================================================
// API Data Loaders
// ==============================================================================
async function loadDashboardAnalytics() {
  if (!authState.authenticated) return;
  try {
    const res = await fetch('/api/analytics/dashboard', { headers: adminHeaders() });
    if (res.status === 401 || res.status === 403) {
      lockAdminConsole();
      return;
    }
    const result = await res.json();
    if (!result.success) return;

    const { kpis, tierDistribution, topProducts } = result.data;

    document.getElementById('kpi-total-boxes').textContent = (kpis.totalBoxes || 0).toLocaleString();
    document.getElementById('kpi-batches-sub').textContent = `Across ${kpis.totalBatches} Manufacturing Batches`;
    document.getElementById('kpi-redeemed-boxes').textContent = (kpis.redeemedBoxes || 0).toLocaleString();
    document.getElementById('kpi-claim-rate-sub').textContent = `${kpis.claimRatePct}% Redemption Rate`;
    document.getElementById('kpi-points-liability').textContent = (kpis.pointsLiabilityOutstanding || 0).toLocaleString();
    document.getElementById('kpi-points-awarded-sub').textContent = `${(kpis.totalPointsAwarded || 0).toLocaleString()} Pts Distributed`;
    document.getElementById('kpi-fraud-blocked').textContent = (kpis.fraudIncidentsBlocked || 0).toLocaleString();
    document.getElementById('kpi-duplicate-sub').textContent = `${kpis.duplicateCodesBlocked} Code Reuses Prevented`;

    const topTbody = document.getElementById('top-products-tbody');
    if (!topProducts || topProducts.length === 0) {
      topTbody.innerHTML = `<tr><td colspan="4" style="text-align: center; color: var(--ink-muted);">No claims recorded yet.</td></tr>`;
    } else {
      topTbody.innerHTML = topProducts.map((p) => `
        <tr>
          <td><strong>${escapeHtml(p.product_name)}</strong></td>
          <td><code>${escapeHtml(p.sku)}</code></td>
          <td class="tabular" style="font-weight: 700; color: var(--accent);">${p.claim_count}</td>
          <td class="tabular">${Number(p.total_points).toLocaleString()} pts</td>
        </tr>
      `).join('');
    }

    const tierRow = document.getElementById('tier-pills-row');
    tierRow.innerHTML = (tierDistribution || []).map((t) => `
      <span class="tier-badge tier-${escapeHtml(t.tier)}">${escapeHtml(t.tier)}: ${t.count}</span>
    `).join('');
  } catch (err) {
    console.error('Dashboard load failed:', err);
  }
}

async function loadBatches() {
  if (!authState.authenticated) return;
  const tbody = document.getElementById('batches-tbody');
  try {
    const res = await fetch('/api/batches', { headers: adminHeaders() });
    const result = await res.json();
    const batches = result.data || [];

    if (batches.length === 0) {
      tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; color: var(--ink-muted);">No manufacturing batches created.</td></tr>`;
      return;
    }

    tbody.innerHTML = batches.map((b) => {
      const rate = b.box_count > 0 ? Math.round(((b.redeemed_count || 0) / b.box_count) * 100) : 0;
      const pillClass = b.status === 'ACTIVE' ? 'pill-active' : b.status === 'PAUSED' ? 'pill-paused' : 'pill-revoked';
      return `
        <tr>
          <td><code>${escapeHtml(b.batch_code)}</code></td>
          <td><strong>${escapeHtml(b.product_name)}</strong></td>
          <td><code>${escapeHtml(b.sku)}</code></td>
          <td class="tabular">${b.box_count}</td>
          <td class="tabular">${b.redeemed_count || 0}</td>
          <td class="tabular">${rate}%</td>
          <td class="tabular">${b.points_per_box}</td>
          <td><span class="pill ${pillClass}">${escapeHtml(b.status)}</span></td>
          <td>
            <div style="display: flex; gap: 6px; flex-wrap: wrap;">
              <button type="button" class="btn btn-sm btn-secondary print-labels-btn" data-id="${escapeHtml(b.id)}" data-name="${escapeHtml(b.product_name)}">QR Labels</button>
              ${b.status === 'ACTIVE'
                ? `<button type="button" class="btn btn-sm btn-ghost-warning batch-status-btn" data-id="${escapeHtml(b.id)}" data-status="PAUSED">Pause</button>`
                : b.status === 'PAUSED'
                  ? `<button type="button" class="btn btn-sm btn-secondary batch-status-btn" data-id="${escapeHtml(b.id)}" data-status="ACTIVE">Activate</button>`
                  : ''}
              ${b.status !== 'REVOKED'
                ? `<button type="button" class="btn btn-sm btn-ghost-danger batch-status-btn" data-id="${escapeHtml(b.id)}" data-status="REVOKED">Recall</button>`
                : ''}
            </div>
          </td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.batch-status-btn').forEach((btn) => {
      btn.addEventListener('click', () => updateBatchStatus(btn.getAttribute('data-id'), btn.getAttribute('data-status')));
    });

    tbody.querySelectorAll('.print-labels-btn').forEach((btn) => {
      btn.addEventListener('click', () => openPrintLabels(btn.getAttribute('data-id'), btn.getAttribute('data-name')));
    });
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; color: var(--danger);">Error loading batches.</td></tr>`;
  }
}

async function updateBatchStatus(batchId, status) {
  try {
    const res = await fetch(`/api/batches/${encodeURIComponent(batchId)}/status`, {
      method: 'PATCH',
      headers: adminHeaders(),
      body: JSON.stringify({ status })
    });
    const result = await res.json();
    if (!result.success) {
      showToast(result.error || 'Failed to update batch status.', 'error');
      return;
    }
    showToast(`Batch updated to ${status}.`, status === 'REVOKED' ? 'warning' : 'success');
    loadBatches();
    loadDashboardAnalytics();
  } catch (_) {
    showToast('Network error updating batch.', 'error');
  }
}

async function openPrintLabels(batchId, productName) {
  const area = document.getElementById('printable-labels-area');
  document.getElementById('print-batch-title').textContent = `QR Box Labels — ${productName}`;
  area.innerHTML = `<div style="grid-column: 1 / -1; text-align: center; padding: 24px;">Generating QR codes...</div>`;
  document.getElementById('print-labels-dialog').showModal();

  try {
    const res = await fetch(`/api/batches/${encodeURIComponent(batchId)}/labels`, { headers: adminHeaders() });
    const result = await res.json();
    const labels = result.data || [];

    if (labels.length === 0) {
      area.innerHTML = `<div style="grid-column: 1 / -1; text-align: center; padding: 24px;">No labels available.</div>`;
      return;
    }

    area.innerHTML = labels.map((l) => `
      <div class="label-card">
        <img src="${l.qrDataUrl}" alt="QR for ${escapeHtml(l.serial_number)}">
        <div style="font-size: 0.78rem; line-height: 1.4;">
          <strong>${escapeHtml(l.product_name || productName)}</strong><br>
          <span>Serial: <code>${escapeHtml(l.serial_number)}</code></span><br>
          <span>Prefix: <code>${escapeHtml(l.code_prefix)}</code> • ${l.points} pts</span>
        </div>
      </div>
    `).join('');
  } catch (_) {
    area.innerHTML = `<div style="grid-column: 1 / -1; color: var(--danger);">Failed to generate QR labels.</div>`;
  }
}

async function loadFraudData() {
  if (!authState.authenticated) return;
  try {
    const res = await fetch('/api/fraud/kpis', { headers: adminHeaders() });
    const result = await res.json();
    if (!result.success) return;

    const { recentEvents, blockedList } = result.data;
    const logsTbody = document.getElementById('fraud-logs-tbody');
    if (!recentEvents || recentEvents.length === 0) {
      logsTbody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--ink-muted);">No security incidents logged.</td></tr>`;
    } else {
      logsTbody.innerHTML = recentEvents.map((log) => {
        const sevClass = log.severity === 'CRITICAL' ? 'pill-danger' : log.severity === 'WARNING' ? 'pill-warning' : 'pill-info';
        return `
          <tr>
            <td>${new Date(log.created_at).toLocaleTimeString()}</td>
            <td><strong>${escapeHtml(log.reason)}</strong></td>
            <td><span class="pill ${sevClass}">${escapeHtml(log.severity)}</span></td>
            <td><code>${escapeHtml(log.ip_hash || log.ip_address)}</code></td>
            <td><code>${escapeHtml(log.attempted_code || '-')}</code></td>
          </tr>
        `;
      }).join('');
    }

    const ipsTbody = document.getElementById('blocked-ips-tbody');
    if (!blockedList || blockedList.length === 0) {
      ipsTbody.innerHTML = `<tr><td colspan="4" style="text-align: center; color: var(--ink-muted);">No blacklisted IPs.</td></tr>`;
    } else {
      ipsTbody.innerHTML = blockedList.map((ip) => `
        <tr>
          <td><code>${escapeHtml(ip.ip_address)}</code></td>
          <td>${escapeHtml(ip.reason)}</td>
          <td><span class="pill pill-neutral">${escapeHtml(ip.blocked_by)}</span></td>
          <td><button type="button" class="btn btn-sm btn-secondary unblock-ip-btn" data-ip="${escapeHtml(ip.ip_address)}">Unblock</button></td>
        </tr>
      `).join('');

      ipsTbody.querySelectorAll('.unblock-ip-btn').forEach((btn) => {
        btn.addEventListener('click', () => unblockIp(btn.getAttribute('data-ip')));
      });
    }
  } catch (err) {
    console.error('Fraud load failed:', err);
  }
}

async function unblockIp(ipAddress) {
  try {
    const res = await fetch('/api/fraud/unblock-ip', {
      method: 'POST',
      headers: adminHeaders(),
      body: JSON.stringify({ ipAddress })
    });
    const result = await res.json();
    if (result.success) {
      showToast(`Unblocked IP ${ipAddress}`, 'success');
      loadFraudData();
    }
  } catch (_) {
    showToast('Failed to unblock IP.', 'error');
  }
}

async function loadOwnerRewards() {
  if (!authState.authenticated) return;
  const grid = document.getElementById('owner-rewards-grid');
  try {
    const res = await fetch('/api/rewards?includeInactive=true', { headers: adminHeaders() });
    const result = await res.json();
    const rewards = result.data || [];

    if (rewards.length === 0) {
      grid.innerHTML = `<div style="color: var(--ink-muted);">No rewards in catalog.</div>`;
      return;
    }

    grid.innerHTML = rewards.map((r) => `
      <div class="panel" style="padding: 16px; margin-top: 0;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
          <span class="pill ${r.is_active ? 'pill-active' : 'pill-neutral'}">${r.is_active ? 'Active' : 'Disabled'}</span>
          <span class="tier-badge tier-${escapeHtml(r.min_tier)}">${escapeHtml(r.min_tier)}+</span>
        </div>
        <h3 style="font-size: 0.96rem; margin-bottom: 4px;">${escapeHtml(r.title)}</h3>
        <p style="font-size: 0.8rem; color: var(--ink-muted); margin-bottom: 12px;">${escapeHtml(r.description)}</p>
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <strong class="tabular" style="color: var(--accent);">${Number(r.points_cost).toLocaleString()} pts</strong>
          <button type="button" class="btn btn-sm btn-secondary toggle-reward-btn" data-id="${escapeHtml(r.id)}" data-active="${r.is_active ? 1 : 0}">
            ${r.is_active ? 'Disable' : 'Enable'}
          </button>
        </div>
      </div>
    `).join('');

    grid.querySelectorAll('.toggle-reward-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-id');
        const nextActive = btn.getAttribute('data-active') !== '1';
        await fetch(`/api/rewards/${encodeURIComponent(id)}/toggle`, {
          method: 'PATCH',
          headers: adminHeaders(),
          body: JSON.stringify({ isActive: nextActive })
        });
        loadOwnerRewards();
      });
    });
  } catch (_) {
    grid.innerHTML = `<div style="color: var(--danger);">Error loading rewards.</div>`;
  }
}

async function loadCustomers(search = '') {
  if (!authState.authenticated) return;
  const tbody = document.getElementById('customers-tbody');
  try {
    const query = search ? `?search=${encodeURIComponent(search)}` : '';
    const res = await fetch(`/api/customers${query}`, { headers: adminHeaders() });
    const result = await res.json();
    const customers = result.data || [];

    if (customers.length === 0) {
      tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; color: var(--ink-muted);">No matching customers.</td></tr>`;
      return;
    }

    tbody.innerHTML = customers.map((c) => `
      <tr>
        <td><strong>${escapeHtml(c.name)}</strong></td>
        <td><code>${escapeHtml(c.phone)}</code></td>
        <td><span class="tier-badge tier-${escapeHtml(c.tier)}">${escapeHtml(c.tier)}</span></td>
        <td class="tabular">${Number(c.current_points).toLocaleString()}</td>
        <td class="tabular">${Number(c.lifetime_points).toLocaleString()}</td>
        <td class="tabular">${c.total_claims || 0}</td>
        <td class="tabular">${c.total_redemptions || 0}</td>
        <td><span class="pill ${c.is_blocked ? 'pill-danger' : 'pill-active'}">${c.is_blocked ? 'Suspended' : 'Active'}</span></td>
        <td>
          <button type="button" class="btn btn-sm ${c.is_blocked ? 'btn-secondary' : 'btn-ghost-danger'} toggle-cust-btn" data-id="${escapeHtml(c.id)}" data-blocked="${c.is_blocked ? 1 : 0}">
            ${c.is_blocked ? 'Reactivate' : 'Suspend'}
          </button>
        </td>
      </tr>
    `).join('');

    tbody.querySelectorAll('.toggle-cust-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-id');
        const currentlyBlocked = btn.getAttribute('data-blocked') === '1';
        await fetch(`/api/customers/${encodeURIComponent(id)}/block`, {
          method: 'POST',
          headers: adminHeaders(),
          body: JSON.stringify({
            isBlocked: !currentlyBlocked,
            reason: !currentlyBlocked ? 'Suspended by Factory Owner' : 'Reinstated by Factory Owner'
          })
        });
        showToast(!currentlyBlocked ? 'Customer suspended.' : 'Customer reactivated.', 'info');
        loadCustomers(document.getElementById('search-customer-input').value.trim());
      });
    });
  } catch (_) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; color: var(--danger);">Error loading customers.</td></tr>`;
  }
}

async function loadAuditLogs() {
  if (!authState.authenticated) return;
  const tbody = document.getElementById('audit-tbody');
  try {
    const res = await fetch('/api/analytics/audit-logs', { headers: adminHeaders() });
    const result = await res.json();
    const logs = result.data || [];

    if (logs.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--ink-muted);">No audit entries yet.</td></tr>`;
      return;
    }

    tbody.innerHTML = logs.map((l) => `
      <tr>
        <td>${new Date(l.created_at).toLocaleString()}</td>
        <td><span class="pill pill-info">${escapeHtml(l.action)}</span></td>
        <td>${escapeHtml(l.actor)}</td>
        <td>${escapeHtml(l.details)}</td>
        <td><code>${escapeHtml(l.ip_address || '-')}</code></td>
      </tr>
    `).join('');
  } catch (_) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--danger);">Error loading audit logs.</td></tr>`;
  }
}

async function exportCsvReport(type) {
  try {
    const res = await fetch(`/api/analytics/export/${encodeURIComponent(type)}`, { headers: adminHeaders() });
    if (!res.ok) {
      showToast('CSV export failed (check clearance).', 'error');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `apexloyalty-${type}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch (_) {
    showToast('Network error exporting CSV.', 'error');
  }
}

function loadAllOwnerData() {
  loadDashboardAnalytics();
  loadBatches();
  loadFraudData();
  loadOwnerRewards();
  loadCustomers();
  loadAuditLogs();
}

// ==============================================================================
// Initialization
// ==============================================================================
document.addEventListener('DOMContentLoaded', () => {
  setupDialogs();
  setupTabs();
  setupSocketTelemetry();

  const authDialog = document.getElementById('admin-auth-dialog');
  const badge = document.getElementById('operator-badge');

  if (authState.authenticated) {
    if (badge) badge.hidden = false;
    loadAllOwnerData();
  } else {
    authDialog.showModal();
  }

  document.getElementById('admin-login-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const key = document.getElementById('admin-key-input').value.trim();
    if (!key) return;
    setAdminAuth(key);
    const res = await fetch('/api/analytics/dashboard', { headers: adminHeaders() });
    if (!res.ok) {
      lockAdminConsole();
      showToast('Invalid Admin API Key.', 'error');
      return;
    }
    authDialog.close();
    showToast('Factory Owner clearance verified.', 'success');
    loadAllOwnerData();
  });

  document.getElementById('evaluator-quick-unlock-btn')?.addEventListener('click', () => {
    setAdminAuth('factory-owner-dev-key-2026');
    authDialog.close();
    showToast('Evaluator Demo Mode unlocked.', 'success');
    loadAllOwnerData();
  });

  document.getElementById('lock-console-btn')?.addEventListener('click', () => {
    lockAdminConsole();
    showToast('Console locked.', 'info');
  });

  document.getElementById('refresh-dashboard-btn')?.addEventListener('click', () => {
    loadAllOwnerData();
    showToast('Dashboard refreshed.', 'info');
  });

  document.getElementById('reset-demo-btn')?.addEventListener('click', async () => {
    const res = await fetch('/api/analytics/reset-demo', { method: 'POST', headers: adminHeaders() });
    if (res.ok) {
      showToast('Demo database reset to initial state.', 'success');
      loadAllOwnerData();
    } else {
      showToast('Failed to reset demo data.', 'error');
    }
  });

  document.querySelectorAll('.batch-preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('batch-product-name').value = btn.getAttribute('data-name');
      document.getElementById('batch-sku').value = btn.getAttribute('data-sku');
      document.getElementById('batch-box-count').value = btn.getAttribute('data-count');
      document.getElementById('batch-points').value = btn.getAttribute('data-points');
      document.getElementById('batch-notes').value = btn.getAttribute('data-notes');
    });
  });

  document.getElementById('create-batch-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      productName: document.getElementById('batch-product-name').value.trim(),
      sku: document.getElementById('batch-sku').value.trim(),
      boxCount: Number(document.getElementById('batch-box-count').value),
      pointsPerBox: Number(document.getElementById('batch-points').value),
      expiryDate: document.getElementById('batch-expiry').value || null,
      notes: document.getElementById('batch-notes').value.trim()
    };

    const res = await fetch('/api/batches', {
      method: 'POST',
      headers: adminHeaders(),
      body: JSON.stringify(payload)
    });
    const result = await res.json();
    if (!result.success) {
      showToast(result.error || 'Failed to create batch.', 'error');
      return;
    }
    showToast(`Batch ${result.data.batch.batch_code} created (${payload.boxCount} boxes).`, 'success');
    e.target.reset();
    loadBatches();
    loadDashboardAnalytics();
  });

  document.getElementById('manual-block-ip-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ipAddress = document.getElementById('manual-ip-input').value.trim();
    const reason = document.getElementById('manual-reason-input').value.trim();
    const res = await fetch('/api/fraud/block-ip', {
      method: 'POST',
      headers: adminHeaders(),
      body: JSON.stringify({ ipAddress, reason })
    });
    const result = await res.json();
    if (result.success) {
      showToast(`IP ${ipAddress} blacklisted.`, 'warning');
      e.target.reset();
      loadFraudData();
    } else {
      showToast(result.error || 'Failed to block IP.', 'error');
    }
  });

  document.getElementById('create-reward-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      title: document.getElementById('reward-title').value.trim(),
      category: document.getElementById('reward-category').value,
      pointsCost: Number(document.getElementById('reward-points-cost').value),
      minTier: document.getElementById('reward-min-tier').value,
      inventoryCount: Number(document.getElementById('reward-inventory').value),
      voucherPrefix: document.getElementById('reward-prefix').value.trim() || 'REW-',
      description: document.getElementById('reward-description').value.trim()
    };

    const res = await fetch('/api/rewards', {
      method: 'POST',
      headers: adminHeaders(),
      body: JSON.stringify(payload)
    });
    const result = await res.json();
    if (result.success) {
      showToast('Reward added to catalog.', 'success');
      e.target.reset();
      loadOwnerRewards();
    } else {
      showToast(result.error || 'Failed to add reward.', 'error');
    }
  });

  document.getElementById('search-customer-input')?.addEventListener('input', (e) => {
    loadCustomers(e.target.value.trim());
  });

  document.querySelectorAll('.export-btn').forEach((btn) => {
    btn.addEventListener('click', () => exportCsvReport(btn.getAttribute('data-type')));
  });
});
