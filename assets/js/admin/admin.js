const reservationTimestamp = new Intl.DateTimeFormat('en-PH', {
    timeZone:'Asia/Manila', dateStyle:'medium', timeStyle:'medium'
});
function reservationSubmittedAt(value) {
    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) ? reservationTimestamp.format(timestamp) : 'Unavailable';
}
const adminState = { tab: 'overview', reservations: [], inquiries: [], userId: null, search: '', filter: 'All', loading: false };
const adminTabs = {
    settings: ['Settings', 'Manage the pickup period for all products.'],
    customers: ['Customer Management', 'Review reservation activity and customer penalties.'],
    overview: ['Store overview', 'A clear view of your store’s next steps.'],
    reservations: ['Reservations', 'Review requests, confirm pickups, and keep customers updated.'],
    inventory: ['Inventory', 'Manage stock, prices, and availability across your catalog.'],
    reports: ['Reports', 'Review reservation activity and current inventory.'],
    inquiries: ['Messages', 'Answer questions and help customers choose with confidence.']
};
const adminElement = id => document.getElementById(id);
const isStoreAdmin = () => accountState.user?.role === 'owner' && accountState.user?.verified === true;
const adminDate = value => {
    if (!value) return 'Not recorded';
    const date = new Date(value.length === 10 ? value + 'T00:00:00' : value);
    return Number.isNaN(date.getTime()) ? 'Not recorded' : date.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
};
const adminEmpty = (title, description) => `<div class="admin-empty"><strong>${escapeHTML(title)}</strong><p>${escapeHTML(description)}</p></div>`;
const adminStatus = value => `<span class="admin-status ${['Pending', 'Approved', 'Rejected', 'Cancelled', 'Collected'].includes(value) ? value.toLowerCase() : ''}">${escapeHTML(value)}</span>`;
const adminProductName = id => {
    const product = items.find(item => Number(item.id) === Number(id));
    const name = product?.name || adminState.reservations.find(row => Number(row.item) === Number(id) && row.productName)?.productName || 'Unknown product';
    const color = productVariant(product);
    return color ? name + ' · Color: ' + color : name;
};

function adminGate(message = '') {
    if (dialog.open) dialog.close();
    adminState.reservations = [];
    adminState.inquiries = [];
    adminState.userId = null;
    window.AbdelInquiryInbox?.close(adminElement('adminContent'));
    adminElement('adminContent').replaceChildren();
    adminElement('adminUserName').textContent = '';
    adminElement('adminShell').hidden = true;
    adminElement('adminGate').hidden = false;
    const signedIn = !!accountState.user;
    adminElement('gateTitle').textContent = signedIn ? 'Admin access only' : 'Welcome back, admin';
    adminElement('gateDescription').textContent = message || (signedIn ? 'This account does not have verified store administrator access. Return to the store or sign in with an admin account.' : 'Sign in with your verified store administrator account to manage the store.');
    adminElement('adminLoginForm').hidden = signedIn;
    adminElement('adminGateActions').hidden = !signedIn;
    adminElement('adminForgotPassword').hidden = signedIn;
}

function adminFeedback(message, error = false) {
    const notice = adminElement('adminMessage');
    notice.textContent = message;
    notice.hidden = !message;
    notice.classList.toggle('is-error', error);
}

async function loadAdminDashboard() {
    if (adminState.loading) return false;
    adminState.loading = true;
    adminElement('adminRefresh').disabled = true;
    adminElement('adminCheckAccess').disabled = true;
    try {
        await api();
        if (!isStoreAdmin()) { adminGate(); return false; }
        const userId = accountState.user.id;
        const [reservations, inquiries] = await Promise.all([api('reservations&admin=1'), api('inquiries&admin=1')]);
        if (!isStoreAdmin() || accountState.user.id !== userId) { adminGate(); return false; }
        adminState.reservations = reservations.rows || [];
        adminState.inquiries = inquiries.rows || [];
        adminState.userId = userId;
        adminElement('adminUserName').textContent = accountState.user.name || accountState.user.email;
        adminElement('adminInitial').textContent = (accountState.user.name || 'A').slice(0, 1).toUpperCase();
        adminElement('adminGate').hidden = true;
        adminElement('adminShell').hidden = false;
        adminElement('adminUpdated').textContent = 'Last refreshed ' + new Date().toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' });
        renderAdmin();
        return true;
    } catch (error) {
        adminGate(error.message + ' Use Check access again or sign in to retry.');
        return false;
    } finally {
        adminState.loading = false;
        adminElement('adminRefresh').disabled = false;
        adminElement('adminCheckAccess').disabled = false;
    }
}

function adminReservationTable(rows, compact = false) {
    if (!rows.length) return adminEmpty('No reservations here', 'New customer requests will appear here when they arrive.');
    return `<div class="admin-table-scroll"><table class="admin-table"><thead><tr><th>Reservation</th><th>Customer</th><th>Pickup</th>${compact ? '' : '<th>Total</th><th>Status</th>'}<th>Actions</th></tr></thead><tbody>${rows.map(row => `<tr><td><strong>${escapeHTML(adminProductName(row.item))}</strong><small>${escapeHTML(row.quantity)} unit${row.quantity === 1 ? '' : 's'}</small><small class="admin-reference" title="${escapeHTML(row.id)}">Ref ${escapeHTML(items.find(product => Number(product.id) === Number(row.item))?.sku || adminProductName(row.item))} | ${escapeHTML(String(row.id).slice(-8))}</small><small>Submitted: ${escapeHTML(reservationSubmittedAt(row.created_at))}</small></td><td class="admin-customer"><strong>${escapeHTML(row.customer)}</strong><small>${escapeHTML(row.email)}</small><small>Phone: ${escapeHTML(row.phone || 'Unavailable')}</small></td><td>${escapeHTML(adminDate(row.pickup))}${row.cancellation_reason ? "<small>Cancellation reason: " + escapeHTML(row.cancellation_reason) + "</small>" : ""}${["Pending", "Approved"].includes(row.status) && row.pickup ? "<small>Auto-cancels the next day if uncollected</small>" : ""}</td>${compact ? '' : `<td>${peso(row.unitPrice * row.quantity)}</td><td>${adminStatus(row.status)}</td>`}<td><div class="table-actions">${row.status === 'Pending' ? `<button data-reservation-id="${escapeHTML(row.id)}" data-next-status="Approved">Approve</button><button class="secondary" data-reservation-id="${escapeHTML(row.id)}" data-next-status="Rejected">Reject</button>` : ''}${row.status === 'Approved' ? `<button data-reservation-id="${escapeHTML(row.id)}" data-next-status="Collected">Mark as picked up</button>` : ''}${!compact && ['Pending', 'Approved'].includes(row.status) ? `<button class="secondary" data-reservation-id="${escapeHTML(row.id)}" data-next-status="Cancelled">Cancel</button>` : ''}${!['Pending', 'Approved'].includes(row.status) ? '<small>Complete</small>' : ''}</div></td></tr>`).join('')}</tbody></table></div>`;
}

function adminProductThumbnail(product, size) {
    const image = productImageUrl(product);
    return image ? `<img src="${escapeHTML(image)}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async">` : '';
}

function adminOverview() {
    const pending = adminState.reservations.filter(row => row.status === 'Pending');
    const approved = adminState.reservations.filter(row => row.status === 'Approved');
    const unanswered = adminState.inquiries.filter(row => !row.reply?.trim());
    const units = items.reduce((sum, product) => sum + (product.available ? product.remaining : 0), 0);
    const attention = items.filter(product => !product.available || product.remaining <= 3);
    const stats = [['Pending requests', pending.length, 'Waiting for your review'], ['Ready for pickup', approved.length, 'Approved reservations'], ['Available units', units, 'Across products accepting reservations'], ['Unanswered inquiries', unanswered.length, 'Customers waiting for a reply']];
    return `<div class="admin-stats">${stats.map(([label, value, description]) => `<article class="admin-stat"><span class="admin-stat-label">${label}</span><strong>${value}</strong><small>${description}</small></article>`).join('')}</div><div class="admin-panels"><section class="admin-panel"><div class="admin-panel-heading"><div><h2>Requests to review</h2><p>Approve a request to confirm the reservation.</p></div><button class="secondary" data-open-tab="reservations">View all</button></div>${adminReservationTable(pending.slice(0, 5), true)}</section><section class="admin-panel"><div class="admin-panel-heading"><div><h2>Ready for pickup</h2><p>Mark the reservation as picked up once the customer collects the item.</p></div><button class="secondary" data-open-tab="reservations">View all</button></div>${adminReservationTable(approved.slice(0, 5), true)}</section><section class="admin-panel"><div class="admin-panel-heading"><div><h2>Stock attention</h2><p>Low stock or reservations switched off.</p></div><button class="secondary" data-open-tab="inventory">Manage</button></div>${attention.length ? attention.map(product => `<div class="admin-stock-row">${adminProductThumbnail(product, 44)}<div><strong>${escapeHTML(product.name)}</strong><small>${product.remaining} remaining</small></div><span class="admin-status">${product.available ? 'Low stock' : 'Paused'}</span></div>`).join('') : adminEmpty('Stock looks good', 'All products are available with more than 3 units remaining.')}</section></div>`;
}

function adminToolbar(placeholder, options) {
    return `<div class="admin-toolbar"><input id="adminSearch" type="search" aria-label="Search ${adminState.tab}" placeholder="${placeholder}" value="${escapeHTML(adminState.search)}"><select id="adminFilter" aria-label="Filter ${adminState.tab}">${options.map(option => `<option ${option === adminState.filter ? 'selected' : ''}>${option}</option>`).join('')}</select></div><div id="adminResults"></div>`;
}

function renderAdminResults() {
    const result = adminElement('adminResults');
    if (!result) return;
    const term = adminState.search.toLowerCase().trim();
    if (adminState.tab === 'reservations') {
        const rows = adminState.reservations.filter(row => (adminState.filter === 'All' || row.status === adminState.filter) && [row.id, row.customer, row.email, row.phone, adminProductName(row.item)].join(' ').toLowerCase().includes(term));
        result.className = 'admin-panel';
        const count = adminElement('reservationResultCount');
        if (count) count.textContent = rows.length + ' of ' + adminState.reservations.length + ' reservations';
        result.innerHTML = adminReservationTable(rows);
    } else {
        const rows = adminState.inquiries.filter(row => (adminState.filter === 'All' || (adminState.filter === 'Replied' ? !!row.reply?.trim() : !row.reply?.trim())) && [row.subject, row.question, row.name, row.email].join(' ').toLowerCase().includes(term));
        result.className = rows.length ? 'admin-inquiry-list' : 'admin-panel';
        result.innerHTML = rows.length ? rows.map(row => `<article class="admin-panel admin-inquiry"><div class="admin-inquiry-heading"><div><h2>${escapeHTML(row.subject)}</h2><p class="admin-sender">${escapeHTML(row.name)} · ${escapeHTML(row.email)}</p><p class="admin-sender">${escapeHTML(row.contact || '')} · ${escapeHTML(adminDate(row.created_at))}</p></div><span class="admin-status ${row.reply?.trim() ? 'approved' : 'pending'}">${row.reply?.trim() ? 'Replied' : 'Awaiting reply'}</span></div><p class="message-text">${escapeHTML(row.question)}</p>${row.reply?.trim() ? `<div class="admin-reply"><strong>Your reply</strong><br>${escapeHTML(row.reply)}</div>` : ''}<button data-reply-id="${escapeHTML(row.id)}">${row.reply?.trim() ? 'Edit reply' : 'Write a reply'}</button></article>`).join('') : adminEmpty('No inquiries here', 'Customer questions will appear here when they arrive.');
    }
}

function renderAdmin() {
    if (!isStoreAdmin() || adminState.userId !== accountState.user.id) { adminGate(); return; }
    const [title, description] = adminTabs[adminState.tab];
    adminElement('adminPageTitle').textContent = title;
    adminElement('adminPageDescription').textContent = description;
    adminElement('adminBreadcrumb').textContent = 'Store management / ' + (adminState.tab === 'overview' ? 'Overview' : title);
    adminElement('navPending').textContent = adminState.reservations.filter(row => row.status === 'Pending').length;
    adminElement('navQuestions').textContent = adminState.inquiries.filter(row => !row.reply?.trim()).length;
    document.querySelectorAll('[data-admin-tab]').forEach(button => { if (button.dataset.adminTab === adminState.tab) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current'); });
    if (adminState.tab === 'inquiries' && window.AbdelInquiryInbox) {
        window.AbdelInquiryInbox.mount(adminElement('adminContent'), {
            client: getStoreSupabase(), user: accountState.user, admin:true
        });
        return;
    }
    window.AbdelInquiryInbox?.close(adminElement('adminContent'));
    if (adminState.tab === 'settings') {
        window.renderStoreSettings(adminElement('adminContent'),storeRpc);
        return;
    }
    if (adminState.tab === 'customers') {
        window.renderCustomerPenalties(adminElement('adminContent'),storeRpc);
        return;
    }
    if (adminState.tab === 'reports') {
        window.renderAdminReports(adminElement('adminContent'), adminState.reservations, items);
        return;
    }
    adminElement('adminContent').innerHTML = adminState.tab === 'overview' ? adminOverview() : adminState.tab === 'inventory' ? '' : adminState.tab === 'reservations' ? adminToolbar('Search customer, product, or reference…', ['All', 'Pending', 'Approved', 'Collected', 'Rejected', 'Cancelled']) : adminToolbar('Search customer or question…', ['All', 'Awaiting reply', 'Replied']);
    if (adminState.tab === 'inventory') window.mountInventorySku?.(adminElement('adminContent'), {
        products: items, reservations: adminState.reservations, rpc: storeRpc, refresh: loadAdminDashboard,
        uploadPhoto: file => window.uploadSkuPhoto(file, getStoreSupabase(), accountState.user.id, storeRpc),
        photo: product => {
            const holder = document.createElement('div');
            holder.innerHTML = adminProductThumbnail(product, 64);
            return holder.querySelector('img')?.src;
        }
    });
    if (adminState.tab === 'reservations') {
        const content = adminElement('adminContent');
        window.renderPickupCalendar?.(content, adminState.reservations, adminProductName);
        const toolbar = content.querySelector('.admin-toolbar');
        toolbar.insertAdjacentHTML('beforebegin',
            '<div class="reservation-list-heading"><h2>Reservation list</h2><span id="reservationResultCount" role="status"></span></div>');
        toolbar.classList.add('reservation-filters');
        for (const [id, caption] of [['adminSearch', 'Search reservations'], ['adminFilter', 'Reservation status']]) {
            const control = adminElement(id);
            const label = document.createElement('label');
            label.htmlFor = id;
            label.textContent = caption;
            control.removeAttribute('aria-label');
            control.before(label);
            label.append(control);
        }
    }
    renderAdminResults();
}

function openAdminTab(tab) {
    if (!Object.hasOwn(adminTabs, tab)) return;
    adminState.tab = tab;
    adminState.search = '';
    adminState.filter = 'All';
    adminFeedback('');
    renderAdmin();
}

async function adminChangeReservation(button) {
    if (button.closest('.pickup-entry-actions') && button.dataset.nextStatus === 'Cancelled' && !confirm('Cancel this reservation?')) return;
    button.disabled = true;
    try {
        await api('reservation-status', { id: button.dataset.reservationId, status: button.dataset.nextStatus });
        if (await loadAdminDashboard()) adminFeedback(button.dataset.nextStatus === 'Collected' ? 'Pickup recorded. Reservation marked as collected.' : 'Reservation updated to ' + button.dataset.nextStatus + '.');
    } catch (error) {
        if (await loadAdminDashboard()) adminFeedback(error.message, true);
    }
    finally { button.disabled = false; }
}

function adminReply(id) {
    const row = adminState.inquiries.find(inquiry => inquiry.id === id);
    if (!row || !isStoreAdmin()) return;
    openDialog('Reply to ' + row.name, `<p><strong>${escapeHTML(row.subject)}</strong></p>${window.AbdelInquiryConversation.render(row,"admin")}<form id="adminReplyForm"><label for="adminReplyText">Your reply</label><textarea id="adminReplyText" name="reply" rows="5" maxlength="1000" required>${escapeHTML(row.reply || '')}</textarea><button type="submit">Send reply</button><p class="info">The customer can read your reply in their account’s inquiries.</p></form>`);
    adminElement('adminReplyForm').onsubmit = event => {
        event.preventDefault();
        formAction(event.target, async () => {
            const reply = new FormData(event.target).get('reply').trim();
            if (!reply) throw new Error('Enter a reply.');
            await api('reply', { id, reply });
            dialog.close();
            if (await loadAdminDashboard()) adminFeedback('Reply saved. The customer can now read it in their account.');
        });
    };
}

adminElement('adminLoginForm').onsubmit = event => {
    event.preventDefault();
    formAction(event.target, async () => {
        const data = Object.fromEntries(new FormData(event.target));
        await api('login', data);
        event.target.reset();
        await loadAdminDashboard();
    });
};
async function adminSignOut() {
    try { await api('logout', {}); adminGate(); if (dialog.open) dialog.close(); }
    catch (error) { adminGate(error.message); }
}
adminElement('adminSignOut').onclick = adminSignOut;
adminElement('adminMobileSignOut').onclick = adminSignOut;
adminElement('adminSwitchAccount').onclick = adminSignOut;
adminElement('adminRefresh').onclick = async () => { adminFeedback(''); await loadAdminDashboard(); };
adminElement('adminCheckAccess').onclick = loadAdminDashboard;
adminElement('adminForgotPassword').onclick = () => accountPanel('forgot');
document.querySelector('.admin-navigation').addEventListener('click', event => {
    const button = event.target.closest('[data-admin-tab]');
    if (button) openAdminTab(button.dataset.adminTab);
});
adminElement('adminContent').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.openTab) openAdminTab(button.dataset.openTab);
    if (button.dataset.reservationId) adminChangeReservation(button);
    if (button.dataset.replyId) adminReply(button.dataset.replyId);
});
adminElement('adminContent').addEventListener('input', event => {
    if (event.target.id === 'adminSearch') { adminState.search = event.target.value; renderAdminResults(); }
});
adminElement('adminContent').addEventListener('change', event => {
    if (event.target.id === 'adminFilter') { adminState.filter = event.target.value; renderAdminResults(); }
});
document.addEventListener('abdel:state', () => {
    if (!isStoreAdmin() || (adminState.userId && adminState.userId !== accountState.user.id)) {
        if (dialog.open) dialog.close();
        adminGate();
    }
});
document.addEventListener('abdel:connection-error', event => adminGate(event.detail?.message || 'Connection unavailable. Please check access again.'));
document.addEventListener('visibilitychange', () => { if (!document.hidden) api().catch(showConnectionStatus); });
loadAdminDashboard();
