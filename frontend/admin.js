const API = '/api';
const TOKEN_KEY = 'medicare_token';

let currentAdmin = null;
let salesChartInstance = null;
let topSellingChartInstance = null;
let allCategories = [];

const $ = id => document.getElementById(id);

function escapeHTML(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

function showToast(message, type = 'info') {
  const container = $('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `<span>${escapeHTML(message)}</span>`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    setTimeout(() => toast.remove(), 300);
  }, 3200);
}

function getAuthHeaders() {
  const token = localStorage.getItem(TOKEN_KEY);
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  };
}

// ---------------------------------------------------------------------------
// Admin Auth Verification
// ---------------------------------------------------------------------------
async function verifyAdminAuth() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) {
    showToast('Access restricted: Please login with an administrator account.', 'warning');
    setTimeout(() => { window.location.href = 'index.html'; }, 1000);
    return false;
  }

  try {
    const res = await fetch(`${API}/auth/me`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });

    if (!res.ok) throw new Error('Unauthorized');
    const data = await res.json();

    if (data.user.role !== 'admin') {
      showToast('Forbidden: You must be a pharmacist or administrator to view this portal.', 'warning');
      setTimeout(() => { window.location.href = 'index.html'; }, 1000);
      return false;
    }

    currentAdmin = data.user;
    $('admin-user-name').textContent = currentAdmin.name;
    return true;
  } catch (err) {
    localStorage.removeItem(TOKEN_KEY);
    showToast('Session expired or unauthorized. Please login again.', 'warning');
    setTimeout(() => { window.location.href = 'index.html'; }, 1000);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Navigation Tabs
// ---------------------------------------------------------------------------
function switchAdminTab(tabName) {
  // Update sidebar active classes
  const navBtns = document.querySelectorAll('.nav-item');
  navBtns.forEach(btn => btn.classList.remove('active'));

  // Update panes
  const panes = document.querySelectorAll('.tab-pane');
  panes.forEach(pane => {
    pane.classList.remove('active');
    pane.style.display = 'none';
  });

  const activePane = $(`tab-content-${tabName}`);
  if (activePane) {
    activePane.classList.add('active');
    activePane.style.display = 'block';
  }

  // Trigger relevant loader
  if (tabName === 'overview') loadOverview();
  if (tabName === 'medicines') loadAdminMedicines();
  if (tabName === 'orders') loadAdminOrders();
  if (tabName === 'prescriptions') loadAdminPrescriptions();

  // Highlight button
  const matchingBtn = Array.from(navBtns).find(b => b.textContent.toLowerCase().includes(tabName.slice(0, 4)));
  if (matchingBtn) matchingBtn.classList.add('active');
}

// ---------------------------------------------------------------------------
// 1. Overview & Charts (Chart.js from CDN)
// ---------------------------------------------------------------------------
async function loadOverview() {
  try {
    const res = await fetch(`${API}/admin/overview`, {
      headers: getAuthHeaders()
    });
    if (!res.ok) throw new Error('Failed to load dashboard data.');
    const data = await res.json();

    // 1. Fill KPI Cards
    $('kpi-sales').innerHTML = `&#8377;${Number(data.cards.totalSales).toFixed(2)}`;
    $('kpi-orders-today').textContent = data.cards.ordersToday;
    $('kpi-meds').textContent = data.cards.totalMedicines;
    $('kpi-low-stock').textContent = data.cards.lowStockCount;
    $('kpi-pending-rx').textContent = data.cards.pendingPrescriptions;

    // 2. Render Sales Chart (Last 7 Days)
    const salesCtx = $('salesChart').getContext('2d');
    if (salesChartInstance) salesChartInstance.destroy();

    salesChartInstance = new Chart(salesCtx, {
      type: 'line',
      data: {
        labels: data.salesTrend.map(d => d.label),
        datasets: [{
          label: 'Daily Revenue (₹)',
          data: data.salesTrend.map(d => d.sales),
          borderColor: '#0f766e',
          backgroundColor: 'rgba(15, 118, 110, 0.12)',
          fill: true,
          tension: 0.35,
          borderWidth: 3,
          pointBackgroundColor: '#0f766e',
          pointRadius: 4
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false }
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: {
              callback: value => '₹' + value
            }
          }
        }
      }
    });

    // 3. Render Top Selling Chart
    const topCtx = $('topSellingChart').getContext('2d');
    if (topSellingChartInstance) topSellingChartInstance.destroy();

    const topLabels = data.topSelling.length > 0 ? data.topSelling.map(m => m.name) : ['No orders yet'];
    const topValues = data.topSelling.length > 0 ? data.topSelling.map(m => m.total_qty) : [0];

    topSellingChartInstance = new Chart(topCtx, {
      type: 'bar',
      data: {
        labels: topLabels,
        datasets: [{
          label: 'Units Sold',
          data: topValues,
          backgroundColor: ['#0f766e', '#14b8a6', '#06b6d4', '#3b82f6', '#6366f1'],
          borderRadius: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false }
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: { stepSize: 1 }
          }
        }
      }
    });

    // 4. Fill Low Stock Table
    const lowStockTbody = $('low-stock-tbody');
    if (data.lowStockMedicines.length === 0) {
      lowStockTbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding: 24px; color:#15803d;"><strong>✓ All medicines are adequately stocked (10+ units).</strong></td></tr>';
    } else {
      lowStockTbody.innerHTML = data.lowStockMedicines.map(m => `
        <tr>
          <td><strong>${escapeHTML(m.name)}</strong></td>
          <td><span class="tag">${escapeHTML(m.category)}</span></td>
          <td>${escapeHTML(m.dosage_form || '')}</td>
          <td><strong style="color: #b91c1c;">${m.stock} units</strong></td>
          <td>&#8377;${Number(m.price).toFixed(2)}</td>
          <td>
            <button class="btn-table-action btn-edit" onclick="quickRestock(${m.id}, '${escapeHTML(m.name)}', ${m.stock})">Quick Restock</button>
          </td>
        </tr>
      `).join('');
    }
  } catch (err) {
    console.error('Overview error:', err);
    showToast('Failed to load dashboard metrics.', 'warning');
  }
}

async function quickRestock(id, name, currentStock) {
  const input = prompt(`Enter new stock units for ${name}:`, currentStock + 50);
  if (input === null) return;
  const newStock = parseInt(input);
  if (isNaN(newStock) || newStock < 0) {
    showToast('Please enter a valid non-negative number.', 'warning');
    return;
  }

  try {
    const res = await fetch(`${API}/medicines/${id}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify({ stock: newStock })
    });
    if (!res.ok) throw new Error('Update failed');
    showToast(`Stock updated to ${newStock} for ${name}`, 'success');
    loadOverview();
  } catch (err) {
    showToast(err.message, 'warning');
  }
}

// ---------------------------------------------------------------------------
// 2. Medicines Management
// ---------------------------------------------------------------------------
async function loadCategories() {
  try {
    const res = await fetch(`${API}/categories`);
    allCategories = await res.json();

    const catSelectFilter = $('med-table-cat');
    const catModalSelect = $('med-cat');

    catSelectFilter.innerHTML = '<option value="">All Categories</option>' +
      allCategories.map(c => `<option value="${c.id}">${escapeHTML(c.name)}</option>`).join('');

    catModalSelect.innerHTML = allCategories.map(c => `<option value="${c.id}">${escapeHTML(c.name)}</option>`).join('');
  } catch (err) {
    console.error('Category load error:', err);
  }
}

async function loadAdminMedicines() {
  const q = $('med-table-search').value.trim();
  const cat = $('med-table-cat').value;

  const p = new URLSearchParams({ limit: 50 });
  if (q) p.set('q', q);
  if (cat) p.set('category', cat);

  try {
    const res = await fetch(`${API}/medicines?${p}`);
    const data = await res.json();

    const tbody = $('medicines-tbody');
    if (!data.items || data.items.length === 0) {
      tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; padding: 24px;">No medicines found matching criteria.</td></tr>';
      return;
    }

    tbody.innerHTML = data.items.map(m => `
      <tr>
        <td>#${m.id}</td>
        <td>
          <img src="${escapeHTML(m.image_url || '/images/medicine-placeholder.svg')}"
               class="table-img"
               alt="${escapeHTML(m.name)}"
               onerror="this.src='/images/medicine-placeholder.svg'">
        </td>
        <td><strong>${escapeHTML(m.name)}</strong></td>
        <td>${escapeHTML(m.generic_name || '-')}</td>
        <td><span class="tag">${escapeHTML(m.category)}</span></td>
        <td>&#8377;${Number(m.price).toFixed(2)}</td>
        <td><strong style="color: ${m.stock < 10 ? '#b91c1c' : '#15803d'}">${m.stock}</strong></td>
        <td>${m.requires_prescription ? '<span class="badge rx">Rx</span>' : '<span class="badge in">OTC</span>'}</td>
        <td class="action-btns-cell">
          <button class="btn-table-action btn-edit" onclick="openMedicineModal(${JSON.stringify(m).replace(/"/g, '&quot;')})">Edit</button>
          <button class="btn-table-action btn-delete" onclick="deleteMedicine(${m.id}, '${escapeHTML(m.name)}')">Delete</button>
        </td>
      </tr>
    `).join('');
  } catch (err) {
    console.error('Medicines fetch error:', err);
    showToast('Failed to load medicines.', 'warning');
  }
}

function openMedicineModal(med = null) {
  const modal = $('med-modal');
  $('med-form').reset();

  if (med) {
    $('med-modal-title').textContent = 'Edit Medicine';
    $('med-id').value = med.id;
    $('med-name').value = med.name;
    $('med-generic').value = med.generic_name || '';
    $('med-cat').value = med.category_id || (allCategories.find(c => c.name === med.category)?.id || 1);
    $('med-manufacturer').value = med.manufacturer || '';
    $('med-price').value = med.price;
    $('med-stock').value = med.stock;
    $('med-dosage').value = med.dosage_form || '';
    $('med-image').value = med.image_url || '';
    $('med-desc').value = med.description || '';
    $('med-rx').checked = Boolean(med.requires_prescription);
  } else {
    $('med-modal-title').textContent = 'Add New Medicine';
    $('med-id').value = '';
    $('med-image').value = '/images/medicine-placeholder.svg';
  }

  if (typeof modal.showModal === 'function') {
    modal.showModal();
  } else {
    modal.setAttribute('open', '');
  }
}

$('med-modal-close').addEventListener('click', () => $('med-modal').close());

async function handleMedicineSubmit(e) {
  e.preventDefault();
  const id = $('med-id').value;
  const isEdit = Boolean(id);

  const payload = {
    name: $('med-name').value.trim(),
    generic_name: $('med-generic').value.trim(),
    category_id: parseInt($('med-cat').value),
    manufacturer: $('med-manufacturer').value.trim(),
    price: parseFloat($('med-price').value),
    stock: parseInt($('med-stock').value),
    dosage_form: $('med-dosage').value.trim(),
    image_url: $('med-image').value.trim() || '/images/medicine-placeholder.svg',
    description: $('med-desc').value.trim(),
    requires_prescription: $('med-rx').checked ? 1 : 0
  };

  const btn = $('med-submit-btn');
  btn.disabled = true;

  try {
    const url = isEdit ? `${API}/medicines/${id}` : `${API}/medicines`;
    const method = isEdit ? 'PUT' : 'POST';

    const res = await fetch(url, {
      method,
      headers: getAuthHeaders(),
      body: JSON.stringify(payload)
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to save medicine');

    showToast(isEdit ? 'Medicine updated successfully.' : 'Medicine created successfully.', 'success');
    $('med-modal').close();
    loadAdminMedicines();
  } catch (err) {
    showToast(err.message, 'warning');
  } finally {
    btn.disabled = false;
  }
}

async function deleteMedicine(id, name) {
  if (!confirm(`Are you sure you want to permanently delete "${name}"?`)) {
    return;
  }

  try {
    const res = await fetch(`${API}/medicines/${id}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to delete');

    showToast(`Deleted "${name}".`, 'info');
    loadAdminMedicines();
  } catch (err) {
    showToast(err.message, 'warning');
  }
}

// ---------------------------------------------------------------------------
// 3. Orders Management
// ---------------------------------------------------------------------------
async function loadAdminOrders() {
  const status = $('order-status-filter').value;
  const p = new URLSearchParams();
  if (status) p.set('status', status);

  try {
    const res = await fetch(`${API}/admin/orders?${p}`, {
      headers: getAuthHeaders()
    });
    if (!res.ok) throw new Error('Failed to load orders.');
    const orders = await res.json();

    const tbody = $('orders-tbody');
    if (orders.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding: 24px;">No customer orders found.</td></tr>';
      return;
    }

    tbody.innerHTML = orders.map(ord => {
      const dateStr = new Date(ord.created_at).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric'
      });

      const itemsSummary = (ord.items || []).map(i => `${escapeHTML(i.name)} (${i.quantity})`).join(', ');

      return `
        <tr>
          <td><strong>#ORD-${ord.id}</strong></td>
          <td>
            <div><strong>${escapeHTML(ord.customer_name)}</strong></div>
            <span class="muted" style="font-size:0.78rem;">${escapeHTML(ord.customer_email)}</span>
          </td>
          <td>${dateStr}</td>
          <td>
            <div style="max-width: 260px; font-size: 0.84rem;">${itemsSummary || 'No items'}</div>
            <span class="muted" style="font-size: 0.76rem;">${escapeHTML(ord.address.city || '')}, PIN: ${escapeHTML(ord.address.postal_code || '')}</span>
          </td>
          <td><strong>&#8377;${Number(ord.total).toFixed(2)}</strong></td>
          <td>${escapeHTML(ord.payment_method)}</td>
          <td><span class="order-status-badge ${ord.status}">${ord.status}</span></td>
          <td>
            <select class="admin-select" style="padding: 4px 8px; font-size: 0.82rem;" onchange="updateOrderStatus(${ord.id}, this.value)">
              <option value="Placed" ${ord.status === 'Placed' ? 'selected' : ''}>Placed</option>
              <option value="Packed" ${ord.status === 'Packed' ? 'selected' : ''}>Packed</option>
              <option value="Shipped" ${ord.status === 'Shipped' ? 'selected' : ''}>Shipped</option>
              <option value="Delivered" ${ord.status === 'Delivered' ? 'selected' : ''}>Delivered</option>
              <option value="Cancelled" ${ord.status === 'Cancelled' ? 'selected' : ''}>Cancelled</option>
            </select>
          </td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    console.error('Orders error:', err);
    showToast('Failed to load customer orders.', 'warning');
  }
}

async function updateOrderStatus(orderId, newStatus) {
  try {
    const res = await fetch(`${API}/admin/orders/${orderId}/status`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify({ status: newStatus })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update order status');

    showToast(`Order #ORD-${orderId} updated to ${newStatus}`, 'success');
    loadAdminOrders();
  } catch (err) {
    showToast(err.message, 'warning');
    loadAdminOrders(); // revert select
  }
}

// ---------------------------------------------------------------------------
// 4. Prescription Verification Queue
// ---------------------------------------------------------------------------
async function loadAdminPrescriptions() {
  const status = $('rx-status-filter').value;
  const p = new URLSearchParams();
  if (status) p.set('status', status);

  try {
    const res = await fetch(`${API}/admin/prescriptions?${p}`, {
      headers: getAuthHeaders()
    });
    if (!res.ok) throw new Error('Failed to load prescriptions.');
    const list = await res.json();

    const tbody = $('prescriptions-tbody');
    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding: 24px;">No prescriptions in this queue.</td></tr>';
      return;
    }

    tbody.innerHTML = list.map(rx => {
      const dateStr = new Date(rx.created_at).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric'
      });

      const isPending = rx.status === 'pending';

      return `
        <tr>
          <td><strong>#RX-${rx.id}</strong></td>
          <td>
            <div><strong>${escapeHTML(rx.user_name)}</strong></div>
            <span class="muted" style="font-size:0.78rem;">${escapeHTML(rx.user_email)}</span>
          </td>
          <td>${dateStr}</td>
          <td>
            <button class="btn-table-action btn-edit" onclick="viewPrescriptionDocument(${rx.id})">View File ↗</button>
          </td>
          <td>
            <div style="max-width: 220px; font-size: 0.84rem;">${escapeHTML(rx.note || 'None provided')}</div>
          </td>
          <td><span class="rx-status-badge ${rx.status}">${rx.status.toUpperCase()}</span></td>
          <td class="action-btns-cell">
            ${isPending ? `
              <button class="btn-table-action btn-approve" onclick="reviewPrescription(${rx.id}, 'approved')">Approve ✓</button>
              <button class="btn-table-action btn-reject" onclick="reviewPrescription(${rx.id}, 'rejected')">Reject ✕</button>
            ` : `
              <button class="btn-table-action btn-edit" onclick="reviewPrescription(${rx.id}, '${rx.status === 'approved' ? 'rejected' : 'approved'}')">Change Status</button>
            `}
          </td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    console.error('Prescriptions error:', err);
    showToast('Failed to load prescriptions queue.', 'warning');
  }
}

async function viewPrescriptionDocument(rxId) {
  try {
    const res = await fetch(`${API}/prescriptions/${rxId}/file`, {
      headers: getAuthHeaders()
    });
    if (!res.ok) throw new Error('Cannot view document');

    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    window.open(url, '_blank');
  } catch (err) {
    showToast(err.message, 'warning');
  }
}

async function reviewPrescription(rxId, status) {
  const promptMsg = status === 'approved'
    ? 'Enter pharmacist approval notes / remarks (e.g. Valid dosage verified):'
    : 'Enter clinical reason for rejection (e.g. Prescription expired / illegible):';

  const note = prompt(promptMsg, status === 'approved' ? 'Approved by licensed pharmacist.' : 'Prescription illegible or incomplete.');
  if (note === null) return;

  try {
    const res = await fetch(`${API}/prescriptions/${rxId}/status`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify({ status, note })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update prescription');

    showToast(`Prescription #RX-${rxId} marked as ${status}.`, 'success');
    loadAdminPrescriptions();
  } catch (err) {
    showToast(err.message, 'warning');
  }
}

// Search debounce for medicine inventory table
let searchTimer;
$('med-table-search').addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(loadAdminMedicines, 300);
});

$('med-table-cat').addEventListener('change', loadAdminMedicines);

$('admin-logout-btn').addEventListener('click', () => {
  localStorage.removeItem(TOKEN_KEY);
  showToast('You have logged out from the Admin Portal.', 'info');
  setTimeout(() => { window.location.href = 'index.html'; }, 500);
});

// ---------------------------------------------------------------------------
// Initialization
// ---------------------------------------------------------------------------
(async function initAdminDashboard() {
  const isAuth = await verifyAdminAuth();
  if (isAuth) {
    await loadCategories();
    switchAdminTab('overview');
  }
})();
