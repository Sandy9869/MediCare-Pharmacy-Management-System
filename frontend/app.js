const API = '/api';
const CART_STORAGE_KEY = 'medicare_cart';
const TOKEN_STORAGE_KEY = 'medicare_token';
const THEME_STORAGE_KEY = 'medicare_theme';

// App state
const state = {
  q: '',
  category: '',
  min_price: '',
  max_price: '',
  in_stock: false,
  rx: false,
  sort: 'name',
  page: 1,
  wishlist: []
};

// Auth state (Phase 2, 3 & 4)
const auth = {
  token: localStorage.getItem(TOKEN_STORAGE_KEY) || null,
  user: null
};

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

// Toast notification helper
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
  }, 3400);
}

// ---------------------------------------------------------------------------
// Authentication & User State (Phase 2)
// ---------------------------------------------------------------------------
function getAuthHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  if (auth.token) {
    headers['Authorization'] = `Bearer ${auth.token}`;
  }
  return headers;
}

async function initAuth() {
  if (!auth.token) {
    updateAuthUI();
    return;
  }

  try {
    const res = await fetch(`${API}/auth/me`, {
      headers: { 'Authorization': `Bearer ${auth.token}` }
    });

    if (res.ok) {
      const data = await res.json();
      auth.user = data.user;
      if (Array.isArray(data.cart) && data.cart.length > 0) {
        saveCart(data.cart, false);
      }
      loadWishlist();
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      auth.token = null;
      auth.user = null;
    }
  } catch (err) {
    console.error('Failed to verify token:', err);
    auth.token = null;
    auth.user = null;
  }

  updateAuthUI();
}

function updateAuthUI() {
  const openAuthBtn = $('open-auth-btn');
  const userProfileMenu = $('user-profile-menu');
  const userNameDisplay = $('user-name-display');
  const adminBadge = $('admin-badge');

  if (auth.user) {
    if (openAuthBtn) openAuthBtn.style.display = 'none';
    if (userProfileMenu) userProfileMenu.style.display = 'flex';
    if (userNameDisplay) userNameDisplay.textContent = auth.user.name;
    if (adminBadge) adminBadge.style.display = auth.user.role === 'admin' ? 'inline-block' : 'none';
  } else {
    if (openAuthBtn) openAuthBtn.style.display = 'flex';
    if (userProfileMenu) userProfileMenu.style.display = 'none';
  }
}

function openAuthModal(tab = 'login') {
  switchAuthTab(tab);
  const modal = $('auth-modal');
  if (typeof modal.showModal === 'function') {
    modal.showModal();
  } else {
    modal.setAttribute('open', '');
  }
}

function closeAuthModal() {
  const modal = $('auth-modal');
  if (typeof modal.close === 'function') {
    modal.close();
  } else {
    modal.removeAttribute('open');
  }
}

function switchAuthTab(tab) {
  const tabLogin = $('tab-login');
  const tabRegister = $('tab-register');
  const loginForm = $('login-form');
  const registerForm = $('register-form');

  if (tab === 'login') {
    tabLogin.classList.add('active');
    tabRegister.classList.remove('active');
    loginForm.style.display = 'flex';
    registerForm.style.display = 'none';
    $('login-email').focus();
  } else {
    tabLogin.classList.remove('active');
    tabRegister.classList.add('active');
    loginForm.style.display = 'none';
    registerForm.style.display = 'flex';
    $('reg-name').focus();
  }
}

async function handleLoginSubmit(event) {
  event.preventDefault();
  const email = $('login-email').value.trim();
  const password = $('login-password').value;
  const btn = $('login-submit-btn');

  btn.disabled = true;
  btn.textContent = 'Signing in...';

  try {
    const guestCart = getCart();
    const res = await fetch(`${API}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, guestCart })
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Login failed.');
    }

    auth.token = data.token;
    auth.user = data.user;
    localStorage.setItem(TOKEN_STORAGE_KEY, data.token);

    if (Array.isArray(data.cart)) {
      saveCart(data.cart, false);
    }

    updateAuthUI();
    loadWishlist();
    closeAuthModal();
    $('login-form').reset();
    showToast(`Welcome back, ${data.user.name}!`, 'success');
  } catch (err) {
    showToast(err.message, 'warning');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Sign In';
  }
}

async function handleRegisterSubmit(event) {
  event.preventDefault();
  const name = $('reg-name').value.trim();
  const email = $('reg-email').value.trim();
  const password = $('reg-password').value;
  const btn = $('register-submit-btn');

  btn.disabled = true;
  btn.textContent = 'Creating account...';

  try {
    const guestCart = getCart();
    const res = await fetch(`${API}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password, guestCart })
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Registration failed.');
    }

    auth.token = data.token;
    auth.user = data.user;
    localStorage.setItem(TOKEN_STORAGE_KEY, data.token);

    if (Array.isArray(data.cart)) {
      saveCart(data.cart, false);
    }

    updateAuthUI();
    loadWishlist();
    closeAuthModal();
    $('register-form').reset();
    showToast(`Account created! Welcome, ${data.user.name}.`, 'success');
  } catch (err) {
    showToast(err.message, 'warning');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Create Account';
  }
}

function handleLogout() {
  auth.token = null;
  auth.user = null;
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  state.wishlist = [];
  updateAuthUI();
  updateWishlistBadge();
  loadMedicines();
  showToast('You have been logged out.', 'info');
}

// ---------------------------------------------------------------------------
// Shopping Cart Operations (Phase 1, 2, 3 & 4)
// ---------------------------------------------------------------------------
function getCart() {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.error('Failed reading cart from localStorage', err);
    return [];
  }
}

function saveCart(cart, syncServer = true) {
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
  } catch (err) {
    console.error('Failed saving cart to localStorage', err);
  }
  updateCartBadge();
  renderCartDrawer();

  if (syncServer && auth.token && auth.user) {
    fetch(`${API}/auth/cart/sync`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ cart })
    }).catch(e => console.error('Background cart sync failed:', e));
  }
}

function updateCartBadge() {
  const cart = getCart();
  const count = cart.reduce((sum, item) => sum + item.quantity, 0);
  const badge = $('cart-badge');
  if (badge) {
    badge.textContent = count;
  }
}

function addToCart(medicine, qtyToAdd = 1) {
  if (medicine.stock <= 0) {
    showToast(`${medicine.name} is currently out of stock.`, 'warning');
    return false;
  }

  const cart = getCart();
  const existingIndex = cart.findIndex(item => item.id === medicine.id);

  if (existingIndex > -1) {
    const currentQty = cart[existingIndex].quantity;
    if (currentQty + qtyToAdd > medicine.stock) {
      showToast(`Cannot add more. Only ${medicine.stock} units available in stock.`, 'warning');
      return false;
    }
    cart[existingIndex].quantity += qtyToAdd;
  } else {
    if (qtyToAdd > medicine.stock) {
      showToast(`Cannot add ${qtyToAdd}. Only ${medicine.stock} units available.`, 'warning');
      return false;
    }
    cart.push({
      id: medicine.id,
      name: medicine.name,
      generic_name: medicine.generic_name || '',
      price: Number(medicine.price),
      stock: medicine.stock,
      dosage_form: medicine.dosage_form || '',
      requires_prescription: medicine.requires_prescription || 0,
      image_url: medicine.image_url || '/images/medicine-placeholder.svg',
      quantity: qtyToAdd
    });
  }

  saveCart(cart);
  showToast(`Added ${medicine.name} to cart.`, 'success');
  return true;
}

function updateCartQuantity(id, delta) {
  const cart = getCart();
  const index = cart.findIndex(item => item.id === id);
  if (index === -1) return;

  const item = cart[index];
  const newQty = item.quantity + delta;

  if (newQty <= 0) {
    removeFromCart(id);
    return;
  }

  if (newQty > item.stock) {
    showToast(`Maximum stock limit of ${item.stock} reached for ${item.name}.`, 'warning');
    return;
  }

  item.quantity = newQty;
  saveCart(cart);
}

function removeFromCart(id) {
  let cart = getCart();
  const item = cart.find(i => i.id === id);
  cart = cart.filter(i => i.id !== id);
  saveCart(cart);
  if (item) {
    showToast(`Removed ${item.name} from cart.`, 'info');
  }
}

function clearCart() {
  saveCart([]);
  showToast('Cart cleared.', 'info');
}

function openCartDrawer() {
  $('cart-drawer').classList.add('open');
  $('cart-backdrop').classList.add('open');
  $('cart-drawer').setAttribute('aria-hidden', 'false');
  $('cart-backdrop').setAttribute('aria-hidden', 'false');
  renderCartDrawer();
}

function closeCartDrawer() {
  $('cart-drawer').classList.remove('open');
  $('cart-backdrop').classList.remove('open');
  $('cart-drawer').setAttribute('aria-hidden', 'true');
  $('cart-backdrop').setAttribute('aria-hidden', 'true');
}

function renderCartDrawer() {
  const cart = getCart();
  const container = $('cart-items');
  const subtotalEl = $('cart-subtotal');
  const rxBanner = $('cart-rx-warning');
  if (!container || !subtotalEl) return;

  // Rx presence check
  const hasRx = cart.some(i => i.requires_prescription === 1);
  if (rxBanner) {
    rxBanner.style.display = hasRx ? 'flex' : 'none';
  }

  if (cart.length === 0) {
    container.innerHTML = `
      <div class="cart-empty-message">
        <div style="font-size: 2.4rem; margin-bottom: 8px;">🛒</div>
        <p><strong>Your cart is empty</strong></p>
        <p style="font-size: 0.85rem;">Browse medicines and add items to your cart.</p>
      </div>
    `;
    subtotalEl.innerHTML = '&#8377;0.00';
    return;
  }

  let subtotal = 0;
  container.innerHTML = cart.map(item => {
    const itemTotal = item.price * item.quantity;
    subtotal += itemTotal;
    const isMax = item.quantity >= item.stock;

    return `
      <div class="cart-item">
        <img src="${escapeHTML(item.image_url)}" alt="${escapeHTML(item.name)}" class="cart-item-img" onerror="this.src='/images/medicine-placeholder.svg'">
        <div class="cart-item-details">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <h4 class="cart-item-title">${escapeHTML(item.name)}</h4>
            ${item.requires_prescription ? '<span class="badge rx" style="font-size:0.65rem;">Rx</span>' : ''}
          </div>
          <span class="muted">${escapeHTML(item.dosage_form)}</span>
          <span class="cart-item-price">&#8377;${Number(item.price).toFixed(2)}</span>
          <div class="cart-item-controls">
            <button class="qty-btn" onclick="updateCartQuantity(${item.id}, -1)" aria-label="Decrease quantity">&minus;</button>
            <span class="qty-val">${item.quantity}</span>
            <button class="qty-btn" onclick="updateCartQuantity(${item.id}, 1)" ${isMax ? 'disabled title="Max stock reached"' : ''} aria-label="Increase quantity">&plus;</button>
            <button class="remove-item-btn" onclick="removeFromCart(${item.id})" title="Remove item" aria-label="Remove item">&times;</button>
          </div>
        </div>
      </div>
    `;
  }).join('');

  subtotalEl.innerHTML = `&#8377;${subtotal.toFixed(2)}`;
}

// ---------------------------------------------------------------------------
// Prescription Upload & Verification (Phase 4)
// ---------------------------------------------------------------------------
function openRxModal() {
  if (!auth.token || !auth.user) {
    showToast('Please sign in or register to manage prescriptions.', 'info');
    openAuthModal('login');
    return;
  }

  const modal = $('rx-modal');
  if (typeof modal.showModal === 'function') {
    modal.showModal();
  } else {
    modal.setAttribute('open', '');
  }
  loadPrescriptions();
}

async function loadPrescriptions() {
  const container = $('rx-list-container');
  if (!container) return;

  container.innerHTML = '<p class="muted">Loading your prescriptions...</p>';

  try {
    const res = await fetch(`${API}/prescriptions`, {
      headers: { 'Authorization': `Bearer ${auth.token}` }
    });

    if (!res.ok) throw new Error('Failed to load prescriptions.');
    const list = await res.json();

    if (list.length === 0) {
      container.innerHTML = '<p class="muted" style="text-align:center; padding: 16px;">No prescriptions uploaded yet. Use the form above to upload your doctor\'s prescription.</p>';
      return;
    }

    container.innerHTML = list.map(rx => {
      const dateStr = new Date(rx.created_at).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric'
      });

      return `
        <div class="rx-item-card">
          <div class="rx-item-header">
            <strong>Prescription #RX-${rx.id}</strong>
            <span class="rx-status-badge ${rx.status}">${rx.status.toUpperCase()}</span>
          </div>
          <div class="rx-meta-row">
            <span>Uploaded: ${dateStr}</span>
            <a href="javascript:void(0)" onclick="viewPrescriptionFile(${rx.id})" style="color:var(--primary); font-weight:600; font-size:0.85rem; text-decoration:underline;">View Document ↗</a>
          </div>
          ${rx.note ? `<div class="rx-note-box"><strong>Note:</strong> ${escapeHTML(rx.note)}</div>` : ''}
        </div>
      `;
    }).join('');
  } catch (err) {
    console.error('Failed loading prescriptions:', err);
    container.innerHTML = '<p class="muted">Error loading prescriptions.</p>';
  }
}

async function handlePrescriptionUpload(event) {
  event.preventDefault();
  const fileInput = $('rx-file');
  const noteInput = $('rx-note');
  const btn = $('rx-upload-btn');

  if (!fileInput.files || fileInput.files.length === 0) {
    showToast('Please choose a file to upload.', 'warning');
    return;
  }

  const file = fileInput.files[0];
  if (file.size > 5 * 1024 * 1024) {
    showToast('File size cannot exceed 5 MB.', 'warning');
    return;
  }

  const formData = new FormData();
  formData.append('prescription', file);
  formData.append('note', noteInput.value.trim());

  btn.disabled = true;
  btn.textContent = 'Uploading file...';

  try {
    const res = await fetch(`${API}/prescriptions/upload`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${auth.token}` },
      body: formData
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Upload failed.');

    showToast('Prescription uploaded successfully! It is pending pharmacist approval.', 'success');
    $('rx-upload-form').reset();
    loadPrescriptions();
  } catch (err) {
    showToast(err.message, 'warning');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Upload for Pharmacist Approval';
  }
}

async function viewPrescriptionFile(rxId) {
  try {
    const res = await fetch(`${API}/prescriptions/${rxId}/file`, {
      headers: { 'Authorization': `Bearer ${auth.token}` }
    });
    if (!res.ok) throw new Error('Could not access prescription document.');

    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    window.open(url, '_blank');
  } catch (err) {
    showToast(err.message, 'warning');
  }
}

// ---------------------------------------------------------------------------
// Checkout Flow (Phase 3 & 4 Rx Gate)
// ---------------------------------------------------------------------------
async function proceedToCheckout() {
  const cart = getCart();
  if (cart.length === 0) {
    showToast('Your shopping cart is currently empty.', 'warning');
    return;
  }

  // Auth gate
  if (!auth.token || !auth.user) {
    showToast('Please sign in or create an account to proceed to checkout.', 'info');
    closeCartDrawer();
    openAuthModal('login');
    return;
  }

  // Phase 4: Prescription requirement check for Rx medicines
  const hasRx = cart.some(i => i.requires_prescription === 1);
  if (hasRx) {
    try {
      const res = await fetch(`${API}/prescriptions`, {
        headers: { 'Authorization': `Bearer ${auth.token}` }
      });
      const list = await res.json();
      const hasApproved = Array.isArray(list) && list.some(p => p.status === 'approved');

      if (!hasApproved) {
        showToast('Prescription Required: Your cart contains Rx medicines. You must have an approved prescription before checkout.', 'warning');
        closeCartDrawer();
        openRxModal();
        return;
      }
    } catch (err) {
      console.error('Rx check failed:', err);
    }
  }

  // Pre-fill recipient name if empty
  if (!$('ship-name').value && auth.user) {
    $('ship-name').value = auth.user.name;
  }

  // Populate checkout summary
  let subtotal = 0;
  $('checkout-summary-items').innerHTML = cart.map(item => {
    const lineTotal = item.price * item.quantity;
    subtotal += lineTotal;
    return `
      <div class="checkout-item-row">
        <span class="checkout-item-name">${escapeHTML(item.name)} &times; ${item.quantity}</span>
        <span>&#8377;${lineTotal.toFixed(2)}</span>
      </div>
    `;
  }).join('');

  $('checkout-subtotal').innerHTML = `&#8377;${subtotal.toFixed(2)}`;
  $('checkout-grand-total').innerHTML = `&#8377;${subtotal.toFixed(2)}`;

  closeCartDrawer();
  const modal = $('checkout-modal');
  if (typeof modal.showModal === 'function') {
    modal.showModal();
  } else {
    modal.setAttribute('open', '');
  }
}

async function handlePlaceOrder(event) {
  event.preventDefault();
  const cart = getCart();
  if (cart.length === 0) {
    showToast('Cannot place order with an empty cart.', 'warning');
    return;
  }

  const btn = $('place-order-btn');
  btn.disabled = true;
  btn.textContent = 'Placing order...';

  const address = {
    full_name: $('ship-name').value.trim(),
    phone: $('ship-phone').value.trim(),
    address_line1: $('ship-addr1').value.trim(),
    address_line2: $('ship-addr2').value.trim(),
    city: $('ship-city').value.trim(),
    state: $('ship-state').value.trim(),
    postal_code: $('ship-zip').value.trim()
  };

  try {
    const res = await fetch(`${API}/orders`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        address,
        payment_method: 'Cash on Delivery',
        items: cart
      })
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Failed to place order.');
    }

    // Clear cart on success
    saveCart([], false);

    // Close checkout modal
    $('checkout-modal').close();
    $('checkout-form').reset();

    // Show confirmation modal
    $('confirm-order-id').textContent = `#ORD-${data.order.id}`;
    $('confirm-total').innerHTML = `&#8377;${Number(data.order.total).toFixed(2)}`;
    $('confirm-payment').textContent = data.order.payment_method;
    $('confirm-address').textContent = `${address.address_line1}, ${address.city}, ${address.state} - ${address.postal_code}`;

    const confirmModal = $('confirmation-modal');
    if (typeof confirmModal.showModal === 'function') {
      confirmModal.showModal();
    } else {
      confirmModal.setAttribute('open', '');
    }

    loadMedicines();
    showToast('Order placed successfully!', 'success');
  } catch (err) {
    showToast(err.message, 'warning');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Place Order (Cash on Delivery)';
  }
}

function closeConfirmationAndOpenOrders() {
  $('confirmation-modal').close();
  openOrdersModal();
}

// ---------------------------------------------------------------------------
// My Orders History (Phase 3)
// ---------------------------------------------------------------------------
async function openOrdersModal() {
  if (!auth.token || !auth.user) {
    showToast('Please sign in to view your orders.', 'info');
    openAuthModal('login');
    return;
  }

  const container = $('orders-list-container');
  container.innerHTML = '<div style="text-align:center; padding: 32px;"><p class="muted">Loading your orders...</p></div>';

  const modal = $('orders-modal');
  if (typeof modal.showModal === 'function') {
    modal.showModal();
  } else {
    modal.setAttribute('open', '');
  }

  try {
    const res = await fetch(`${API}/orders`, {
      headers: getAuthHeaders()
    });

    if (!res.ok) throw new Error('Failed to load orders.');
    const orders = await res.json();

    if (orders.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div style="font-size: 2.2rem; margin-bottom: 8px;">📦</div>
          <h3>No orders yet</h3>
          <p>You haven't placed any medicine orders yet.</p>
          <button type="button" class="btn-sm" onclick="$('orders-modal').close()">Browse Medicines</button>
        </div>
      `;
      return;
    }

    container.innerHTML = orders.map(ord => {
      const dateStr = new Date(ord.created_at).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });

      const isPlaced = ord.status === 'Placed';

      return `
        <article class="order-card">
          <div class="order-card-header">
            <div class="order-title-wrap">
              <span class="order-id">Order #ORD-${ord.id}</span>
              <span class="order-date">Placed on ${dateStr}</span>
            </div>
            <span class="order-status-badge ${ord.status}">${ord.status}</span>
          </div>

          <div class="order-items-grid">
            ${(ord.items || []).map(item => `
              <div class="order-item-row">
                <img src="${escapeHTML(item.image_url || '/images/medicine-placeholder.svg')}"
                     alt="${escapeHTML(item.name)}"
                     class="order-item-thumb"
                     onerror="this.src='/images/medicine-placeholder.svg'">
                <div class="order-item-info">
                  <strong>${escapeHTML(item.name)}</strong>
                  <span class="muted">${escapeHTML(item.dosage_form || '')} &middot; Qty: ${item.quantity}</span>
                </div>
                <div style="font-weight: 700; color: var(--primary);">
                  &#8377;${(Number(item.price) * item.quantity).toFixed(2)}
                </div>
              </div>
            `).join('')}
          </div>

          <div class="order-card-footer">
            <div class="order-address-snippet">
              Deliver to: <strong>${escapeHTML(ord.address.full_name || '')}</strong> (${escapeHTML(ord.address.city || '')}, ${escapeHTML(ord.address.postal_code || '')}) &middot; ${escapeHTML(ord.payment_method)}
            </div>
            <div style="font-size: 1.15rem; font-weight: 700; color: var(--primary);">
              Total: &#8377;${Number(ord.total).toFixed(2)}
            </div>
            <div class="order-actions-row">
              ${isPlaced ? `
                <button type="button" class="btn-cancel-order" onclick="cancelOrder(${ord.id})">Cancel Order</button>
              ` : ''}
              <button type="button" class="btn-reorder" onclick="reorderOrder(${ord.id})">Reorder Items</button>
            </div>
          </div>
        </article>
      `;
    }).join('');
  } catch (err) {
    console.error('Failed to load orders:', err);
    container.innerHTML = '<div class="empty-state"><p>Error retrieving order history. Please try again.</p></div>';
  }
}

async function cancelOrder(orderId) {
  if (!confirm('Are you sure you want to cancel this order? All product quantities will be returned to stock.')) {
    return;
  }

  try {
    const res = await fetch(`${API}/orders/${orderId}/cancel`, {
      method: 'PUT',
      headers: getAuthHeaders()
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to cancel order.');

    showToast('Order has been cancelled and stock restored.', 'success');
    openOrdersModal();
    loadMedicines();
  } catch (err) {
    showToast(err.message, 'warning');
  }
}

async function reorderOrder(orderId) {
  try {
    const res = await fetch(`${API}/orders/${orderId}/reorder`, {
      method: 'POST',
      headers: getAuthHeaders()
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Reorder failed.');

    if (Array.isArray(data.cart)) {
      saveCart(data.cart, false);
    }

    $('orders-modal').close();
    openCartDrawer();
    showToast(data.message || 'Items added to your cart!', 'success');
  } catch (err) {
    showToast(err.message, 'warning');
  }
}

// ---------------------------------------------------------------------------
// Phase 6: Dark Mode, Wishlist, Symptom Search & Highlighting
// ---------------------------------------------------------------------------
function initTheme() {
  const saved = localStorage.getItem(THEME_STORAGE_KEY) || 'light';
  applyTheme(saved);
}

function applyTheme(theme) {
  if (theme === 'dark') {
    document.documentElement.setAttribute('data-theme', 'dark');
    document.body.classList.add('dark-theme');
    const icon = $('theme-icon');
    if (icon) icon.textContent = '☀️';
  } else {
    document.documentElement.removeAttribute('data-theme');
    document.body.classList.remove('dark-theme');
    const icon = $('theme-icon');
    if (icon) icon.textContent = '🌙';
  }
}

function toggleTheme() {
  const current = localStorage.getItem(THEME_STORAGE_KEY) || 'light';
  const next = current === 'dark' ? 'light' : 'dark';
  localStorage.setItem(THEME_STORAGE_KEY, next);
  applyTheme(next);
  showToast(next === 'dark' ? 'Dark mode enabled' : 'Light mode enabled', 'info');
}

function highlightMatch(text, query) {
  if (!text) return '';
  const escaped = escapeHTML(text);
  if (!query || !query.trim()) return escaped;
  const qClean = query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${qClean})`, 'gi');
  return escaped.replace(regex, '<mark class="highlight">$1</mark>');
}

function searchBySymptom(symptom) {
  const searchInput = $('search');
  if (searchInput) searchInput.value = symptom;
  state.q = symptom;
  state.page = 1;
  loadMedicines();
  const grid = $('grid');
  if (grid) {
    grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

async function loadWishlist() {
  if (!auth.token) {
    state.wishlist = [];
    updateWishlistBadge();
    return;
  }
  try {
    const res = await fetch(`${API}/wishlist`, {
      headers: getAuthHeaders()
    });
    if (res.ok) {
      const items = await res.json();
      state.wishlist = items.map(i => i.id);
      updateWishlistBadge();
    }
  } catch (e) {
    console.error('Failed to load wishlist:', e);
  }
}

function updateWishlistBadge() {
  const badge = $('wishlist-badge');
  if (badge) {
    badge.textContent = state.wishlist.length;
  }
}

async function toggleWishlist(medicineId, event) {
  if (event) {
    event.stopPropagation();
    event.preventDefault();
  }

  if (!auth.token || !auth.user) {
    showToast('Please sign in to save medicines to your wishlist.', 'info');
    openAuthModal('login');
    return;
  }

  try {
    const res = await fetch(`${API}/wishlist/${medicineId}`, {
      method: 'POST',
      headers: getAuthHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update wishlist.');

    if (data.inWishlist) {
      if (!state.wishlist.includes(medicineId)) state.wishlist.push(medicineId);
    } else {
      state.wishlist = state.wishlist.filter(id => id !== medicineId);
    }

    updateWishlistBadge();
    showToast(data.message, data.inWishlist ? 'success' : 'info');

    // Update heart icons on cards
    document.querySelectorAll(`.card-img-wrap[data-id="${medicineId}"] .btn-heart, .btn-heart[data-id="${medicineId}"]`).forEach(btn => {
      btn.className = `btn-heart ${data.inWishlist ? 'active' : ''}`;
      btn.textContent = data.inWishlist ? '❤️' : '🤍';
      btn.title = data.inWishlist ? 'Remove from wishlist' : 'Save to wishlist';
    });

    // If wishlist modal is open, refresh it
    const modal = $('wishlist-modal');
    if (modal && modal.open) {
      renderWishlistModal();
    }
  } catch (err) {
    showToast(err.message, 'warning');
  }
}

async function openWishlistModal() {
  if (!auth.token || !auth.user) {
    showToast('Please sign in to view your wishlist.', 'info');
    openAuthModal('login');
    return;
  }

  const modal = $('wishlist-modal');
  if (typeof modal.showModal === 'function') {
    modal.showModal();
  } else {
    modal.setAttribute('open', '');
  }

  renderWishlistModal();
}

async function renderWishlistModal() {
  const container = $('wishlist-list-container');
  if (!container) return;
  container.innerHTML = '<p class="muted" style="padding: 16px; text-align: center;">Loading saved medicines...</p>';

  try {
    const res = await fetch(`${API}/wishlist`, {
      headers: getAuthHeaders()
    });
    if (!res.ok) throw new Error('Could not retrieve wishlist.');
    const items = await res.json();

    if (items.length === 0) {
      container.innerHTML = `
        <div class="empty-state" style="padding: 24px; text-align: center;">
          <div style="font-size: 2.2rem; margin-bottom: 8px;">🤍</div>
          <h3>Your wishlist is empty</h3>
          <p>Click the heart icon on any medicine card to save it here for later.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = items.map(m => {
      const isOutOfStock = m.stock <= 0;
      return `
        <div class="wishlist-item">
          <img src="${escapeHTML(m.image_url || '/images/medicine-placeholder.svg')}"
               alt="${escapeHTML(m.name)}"
               class="wishlist-img"
               onerror="this.src='/images/medicine-placeholder.svg'">
          <div class="wishlist-details">
            <h4>${escapeHTML(m.name)}</h4>
            <span class="muted" style="font-size: 0.8rem;">${escapeHTML(m.category)} &middot; ${escapeHTML(m.dosage_form || '')}</span>
            <div class="price" style="font-size: 1rem; margin-top: 4px;">&#8377;${Number(m.price).toFixed(2)}</div>
            <span class="badge ${isOutOfStock ? 'out' : 'in'}" style="margin-top: 4px;">
              ${isOutOfStock ? 'Out of stock' : 'In stock'}
            </span>
          </div>
          <div class="wishlist-actions">
            <button type="button"
                    class="btn-sm btn-primary"
                    ${isOutOfStock ? 'disabled' : ''}
                    onclick="addToCart(${JSON.stringify(m).replace(/"/g, '&quot;')}, 1); showToast('Added ${escapeHTML(m.name)} to cart!', 'success');">
              Add to Cart
            </button>
            <button type="button"
                    class="btn-sm btn-secondary"
                    onclick="toggleWishlist(${m.id})">
              Remove
            </button>
          </div>
        </div>
      `;
    }).join('');
  } catch (err) {
    container.innerHTML = '<p class="muted">Error loading wishlist items.</p>';
  }
}

// ---------------------------------------------------------------------------
// Category Loading & Filtering
// ---------------------------------------------------------------------------
async function loadCategories() {
  try {
    const res = await fetch(`${API}/categories`);
    const cats = await res.json();
    const box = $('categories');
    box.innerHTML = '';

    [{ id: '', name: 'All Categories' }, ...cats].forEach(c => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (String(state.category) === String(c.id) ? ' active' : '');
      b.textContent = c.name;
      b.onclick = () => {
        state.category = c.id;
        state.page = 1;
        loadCategories();
        loadMedicines();
      };
      box.appendChild(b);
    });
  } catch (err) {
    console.error('Failed to load categories:', err);
  }
}

// ---------------------------------------------------------------------------
// Medicine Details Modal
// ---------------------------------------------------------------------------
async function openMedicineDetail(id) {
  try {
    const res = await fetch(`${API}/medicines/${id}`);
    if (!res.ok) throw new Error('Medicine not found');
    const m = await res.json();

    const cart = getCart();
    const cartItem = cart.find(i => i.id === m.id);
    const cartQty = cartItem ? cartItem.quantity : 0;
    const isOutOfStock = m.stock <= 0;
    const isAtMax = cartQty >= m.stock;

    const content = $('modal-content');
    content.innerHTML = `
      <div class="modal-top-grid">
        <div class="modal-img-wrap">
          <img src="${escapeHTML(m.image_url || '/images/medicine-placeholder.svg')}"
               alt="${escapeHTML(m.name)}"
               class="modal-img"
               onerror="this.src='/images/medicine-placeholder.svg'">
        </div>
        <div class="modal-header">
          <span class="tag">${escapeHTML(m.category)}</span>
          <h2 id="modal-title">${escapeHTML(m.name)}</h2>
          <div class="muted">${escapeHTML(m.generic_name)}</div>
          <div class="muted">Manufactured by <strong>${escapeHTML(m.manufacturer || 'Standard Labs')}</strong></div>
        </div>
      </div>

      <div class="modal-meta-grid">
        <div class="meta-item">
          <span class="meta-label">Dosage Form</span>
          <span class="meta-val">${escapeHTML(m.dosage_form || 'N/A')}</span>
        </div>
        <div class="meta-item">
          <span class="meta-label">Stock Status</span>
          <span class="meta-val badge ${m.stock > 0 ? 'in' : 'out'}">
            ${m.stock > 0 ? `In stock (${m.stock} units)` : 'Out of stock'}
          </span>
        </div>
      </div>

      <div>
        <span class="meta-label">Description</span>
        <p class="modal-desc">${escapeHTML(m.description || 'No description provided for this medicine.')}</p>
      </div>

      <div class="badge-row">
        ${m.requires_prescription
          ? '<div class="badge rx">⚠️ Prescription Required (Rx): Must be verified prior to dispatch.</div>'
          : '<div class="badge in">✓ Over the Counter (OTC): No prescription needed.</div>'}
      </div>

      <div class="modal-cart-bar">
        <div class="modal-price-wrap">
          <span class="meta-label">Price per unit</span>
          <span class="price">&#8377;${Number(m.price).toFixed(2)}</span>
        </div>
        <button type="button"
                id="modal-add-btn"
                class="modal-add-btn"
                ${isOutOfStock || isAtMax ? 'disabled' : ''}
                onclick="handleModalAddToCart(${m.id})">
          ${isOutOfStock ? 'Out of Stock' : (isAtMax ? 'Max in Cart' : 'Add to Cart')}
        </button>
      </div>

      <!-- Similar Medicines Section -->
      ${m.similar && m.similar.length > 0 ? `
        <div class="similar-section">
          <h3 class="similar-title">Similar Medicines</h3>
          <div class="similar-grid">
            ${m.similar.map(sim => `
              <div class="similar-card" onclick="openMedicineDetail(${sim.id})" role="button" tabindex="0">
                <span class="tag" style="font-size: 0.65rem;">${escapeHTML(sim.category)}</span>
                <h4>${escapeHTML(sim.name)}</h4>
                <span class="muted" style="font-size: 0.75rem;">${escapeHTML(sim.generic_name || '')}</span>
                <span class="sim-price">&#8377;${Number(sim.price).toFixed(2)}</span>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}
    `;

    window.currentModalMedicine = m;

    const modal = $('detail-modal');
    if (typeof modal.showModal === 'function') {
      modal.showModal();
    } else {
      modal.setAttribute('open', '');
    }
  } catch (err) {
    console.error('Failed to load medicine details:', err);
    showToast('Failed to load medicine details.', 'warning');
  }
}

function handleModalAddToCart(id) {
  if (window.currentModalMedicine && window.currentModalMedicine.id === id) {
    const success = addToCart(window.currentModalMedicine, 1);
    if (success) {
      openMedicineDetail(id);
    }
  }
}

$('modal-close').addEventListener('click', () => {
  const modal = $('detail-modal');
  if (typeof modal.close === 'function') {
    modal.close();
  } else {
    modal.removeAttribute('open');
  }
});

$('detail-modal').addEventListener('click', e => {
  const modal = $('detail-modal');
  const rect = modal.getBoundingClientRect();
  const isInDialog = (
    rect.top <= e.clientY &&
    e.clientY <= rect.top + rect.height &&
    rect.left <= e.clientX &&
    e.clientX <= rect.left + rect.width
  );
  if (!isInDialog) {
    modal.close();
  }
});

// Modal Close Listeners for Checkout, Confirmation, Auth, Orders, Rx, Wishlist
$('auth-modal-close').addEventListener('click', closeAuthModal);
$('checkout-close').addEventListener('click', () => $('checkout-modal').close());
$('orders-modal-close').addEventListener('click', () => $('orders-modal').close());
$('rx-modal-close').addEventListener('click', () => $('rx-modal').close());
if ($('wishlist-modal-close')) $('wishlist-modal-close').addEventListener('click', () => $('wishlist-modal').close());

// ---------------------------------------------------------------------------
// Catalogue Query & Rendering
// ---------------------------------------------------------------------------
async function loadMedicines() {
  const grid = $('grid');
  if (grid) {
    grid.innerHTML = Array.from({ length: 8 }).map(() => `
      <div class="skeleton-card" aria-hidden="true">
        <div class="skeleton-shimmer skeleton-img"></div>
        <div class="skeleton-shimmer skeleton-line lg" style="margin-top: 8px;"></div>
        <div class="skeleton-shimmer skeleton-line md"></div>
        <div class="skeleton-shimmer skeleton-line sm"></div>
        <div class="skeleton-shimmer skeleton-line" style="height: 34px; margin-top: 10px;"></div>
      </div>
    `).join('');
  }

  try {
    const p = new URLSearchParams({
      q: state.q,
      category: state.category,
      sort: state.sort,
      page: state.page,
      limit: 12
    });

    if (state.min_price !== '') p.set('min_price', state.min_price);
    if (state.max_price !== '') p.set('max_price', state.max_price);
    if (state.in_stock) p.set('in_stock', '1');
    if (state.rx) p.set('rx', '1');

    const res = await fetch(`${API}/medicines?${p}`);
    const data = await res.json();

    $('count').textContent = `${data.total} medicine(s) found`;

    if (!data.items || data.items.length === 0) {
      $('grid').innerHTML = `
        <div class="empty-state">
          <div style="font-size: 2.2rem; margin-bottom: 8px;">🔍</div>
          <h3>No medicines match your search.</h3>
          <p>Try searching by different brand, generic ingredient, or clearing filters.</p>
          <button type="button" class="btn-sm" onclick="resetAllFilters()">Reset All Filters</button>
        </div>
      `;
    } else {
      $('grid').innerHTML = data.items.map(m => {
        const isOutOfStock = m.stock <= 0;
        const inWishlist = state.wishlist.includes(m.id);
        const highlightedName = highlightMatch(m.name, state.q);
        const highlightedGeneric = highlightMatch(m.generic_name, state.q);
        const highlightedMfr = highlightMatch(m.manufacturer, state.q);

        // Check if search query matched a symptom keyword
        let symptomTag = '';
        if (state.q && m.keywords) {
          const qLower = state.q.trim().toLowerCase();
          const kws = m.keywords.split(',').map(k => k.trim());
          const matchKw = kws.find(k => k.toLowerCase().includes(qLower));
          if (matchKw) {
            symptomTag = `<div class="symptom-tag" title="Matched symptom: ${escapeHTML(matchKw)}">🎯 Matches: <strong>${escapeHTML(matchKw)}</strong></div>`;
          }
        }

        return `
          <article class="card">
            <div class="card-img-wrap" data-id="${m.id}">
              <button type="button"
                      class="btn-heart ${inWishlist ? 'active' : ''}"
                      data-id="${m.id}"
                      onclick="toggleWishlist(${m.id}, event)"
                      aria-label="${inWishlist ? 'Remove from wishlist' : 'Save to wishlist'}"
                      title="${inWishlist ? 'Remove from wishlist' : 'Save to wishlist'}">
                ${inWishlist ? '❤️' : '🤍'}
              </button>
              <img src="${escapeHTML(m.image_url || '/images/medicine-placeholder.svg')}"
                   alt="${escapeHTML(m.name)}"
                   class="card-img"
                   loading="lazy"
                   onclick="openMedicineDetail(${m.id})"
                   onerror="this.src='/images/medicine-placeholder.svg'">
            </div>
            <div class="card-body">
              <span class="tag">${escapeHTML(m.category)}</span>
              <h3 onclick="openMedicineDetail(${m.id})" style="cursor: pointer;">${highlightedName}</h3>
              <div class="muted">${highlightedGeneric} &middot; ${escapeHTML(m.dosage_form || '')}</div>
              <div class="muted">${highlightedMfr}</div>
              ${symptomTag}
              <div class="price">&#8377;${Number(m.price).toFixed(2)}</div>
              <div class="badge-row">
                <div class="badge ${isOutOfStock ? 'out' : 'in'}">${isOutOfStock ? 'Out of stock' : 'In stock'}</div>
                ${m.requires_prescription ? '<div class="badge rx">Rx</div>' : ''}
              </div>
            </div>
            <div class="card-actions">
              <button type="button" class="btn-details" onclick="openMedicineDetail(${m.id})">View Details</button>
              <button type="button"
                      class="btn-add-cart"
                      ${isOutOfStock ? 'disabled' : ''}
                      onclick="addToCart(${JSON.stringify(m).replace(/"/g, '&quot;')}, 1)">
                ${isOutOfStock ? 'Out of Stock' : 'Add to Cart'}
              </button>
            </div>
          </article>
        `;
      }).join('');
    }

    const pages = Math.ceil(data.total / data.limit);
    const pager = $('pager');
    pager.innerHTML = '';
    for (let i = 1; i <= pages; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = i;
      b.setAttribute('aria-label', `Page ${i}`);
      if (i === state.page) {
        b.className = 'active';
        b.setAttribute('aria-current', 'page');
      }
      b.onclick = () => {
        state.page = i;
        loadMedicines();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      };
      pager.appendChild(b);
    }
  } catch (err) {
    console.error('Failed to load medicines:', err);
    $('grid').innerHTML = '<div class="empty-state"><p>Error connecting to pharmacy server. Please ensure the backend is running.</p></div>';
  }
}

// ---------------------------------------------------------------------------
// Search & Suggestions
// ---------------------------------------------------------------------------
let timer;
$('search').addEventListener('input', e => {
  clearTimeout(timer);
  const v = e.target.value.trim();
  timer = setTimeout(async () => {
    state.q = v;
    state.page = 1;
    loadMedicines();

    const box = $('suggestions');
    if (!v) {
      box.innerHTML = '';
      return;
    }
    try {
      const res = await fetch(`${API}/suggest?q=${encodeURIComponent(v)}`);
      const list = await res.json();
      box.innerHTML = list.map(s => `<li tabindex="0" role="option">${escapeHTML(s.name)}</li>`).join('');
      [...box.children].forEach(li => {
        const selectSuggestion = () => {
          $('search').value = li.textContent;
          state.q = li.textContent;
          box.innerHTML = '';
          loadMedicines();
        };
        li.onclick = selectSuggestion;
        li.onkeydown = ev => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            selectSuggestion();
          }
        };
      });
    } catch (err) {
      console.error('Suggestions error:', err);
    }
  }, 300);
});

document.addEventListener('click', e => {
  if (!e.target.closest('.search-wrap')) {
    $('suggestions').innerHTML = '';
  }
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    $('suggestions').innerHTML = '';
    closeCartDrawer();
    closeAuthModal();
    if ($('checkout-modal')) $('checkout-modal').close();
    if ($('orders-modal')) $('orders-modal').close();
    if ($('confirmation-modal')) $('confirmation-modal').close();
    if ($('rx-modal')) $('rx-modal').close();
    if ($('wishlist-modal')) $('wishlist-modal').close();
  }
});

// ---------------------------------------------------------------------------
// Filter Controls & Reset
// ---------------------------------------------------------------------------
$('sort').addEventListener('change', e => {
  state.sort = e.target.value;
  state.page = 1;
  loadMedicines();
});

$('apply-price-btn').addEventListener('click', () => {
  state.min_price = $('min-price').value.trim();
  state.max_price = $('max-price').value.trim();
  state.page = 1;
  loadMedicines();
});

$('filter-stock').addEventListener('change', e => {
  state.in_stock = e.target.checked;
  state.page = 1;
  loadMedicines();
});

$('filter-rx').addEventListener('change', e => {
  state.rx = e.target.checked;
  state.page = 1;
  loadMedicines();
});

function resetAllFilters() {
  state.q = '';
  state.category = '';
  state.min_price = '';
  state.max_price = '';
  state.in_stock = false;
  state.rx = false;
  state.sort = 'name';
  state.page = 1;

  $('search').value = '';
  $('min-price').value = '';
  $('max-price').value = '';
  $('filter-stock').checked = false;
  $('filter-rx').checked = false;
  $('sort').value = 'name';

  loadCategories();
  loadMedicines();
}

$('reset-filters-btn').addEventListener('click', resetAllFilters);

// ---------------------------------------------------------------------------
// Header & Drawer Event Listeners
// ---------------------------------------------------------------------------
$('cart-btn').addEventListener('click', openCartDrawer);
$('cart-close').addEventListener('click', closeCartDrawer);
$('cart-backdrop').addEventListener('click', closeCartDrawer);
$('clear-cart-btn').addEventListener('click', clearCart);

if ($('theme-toggle-btn')) $('theme-toggle-btn').addEventListener('click', toggleTheme);
if ($('wishlist-btn')) $('wishlist-btn').addEventListener('click', openWishlistModal);

$('open-auth-btn').addEventListener('click', () => openAuthModal('login'));
$('logout-btn').addEventListener('click', handleLogout);
$('my-orders-btn').addEventListener('click', openOrdersModal);
$('my-rx-btn').addEventListener('click', openRxModal);

// ---------------------------------------------------------------------------
// App Initialization
// ---------------------------------------------------------------------------
initTheme();
initAuth();
updateCartBadge();
updateWishlistBadge();
loadCategories();
loadMedicines();
