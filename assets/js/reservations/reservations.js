function reserve(id) {
    if (!requireAccount(() => reserve(id))) return;
    const p = items.find(p => p.id === id); if (!p || !p.available || !remaining(id)) { openDialog('Unavailable', '<p>This item is currently unavailable.</p>'); return; }
    const user = accountState.user;
    openDialog('Reserve your item', `<p><strong>${escapeHTML(p.name)}</strong> · ${peso(p.price)} per unit</p><form id="reservationForm"><label for="customer">Account name</label><input id="customer" value="${escapeHTML(user.name)}" readonly><label for="phone">Account mobile number</label><input id="phone" value="${escapeHTML(user.phone)}" readonly><label for="quantity">Quantity</label><input id="quantity" name="quantity" type="number" min="1" max="${Math.min(10, remaining(id))}" value="1" required><p class="info" id="reservationTotal" aria-live="polite"></p><label for="pickup">Preferred pickup date</label><input id="pickup" name="pickup" type="date" min="${localDate()}" max="${localDate(90)}" required><p class="info">This request is linked to ${escapeHTML(user.email)}. Wait for approval before traveling. Pay and collect in store.</p><button type="submit">Save reservation request</button></form>`);
    const form = document.getElementById('reservationForm');
    const total = () => { document.getElementById('reservationTotal').textContent = 'Total: ' + peso(p.price * Number(form.elements.quantity.value)); };
    form.elements.quantity.addEventListener('input', total); total();
    form.onsubmit = e => { e.preventDefault(); formAction(form, async () => { await api('reserve', { ...Object.fromEntries(new FormData(form)), item: id, quotedPrice: p.price }); await showReservations(); }); };
}

function bookingHTML(r, admin = false) {
    const p = items.find(p => p.id === r.item); if (!p) return '';
    const key = escapeHTML(JSON.stringify(r.id));
    return `<div class="record"><strong>${escapeHTML(p.name)}</strong> <span class="status">${escapeHTML(r.status)}</span><p>Reference: ${escapeHTML(r.id)}</p><p>${escapeHTML(r.customer)} · Quantity: ${escapeHTML(r.quantity)}</p><p>Pickup: ${escapeHTML(r.pickup)} · Total: ${peso(r.unitPrice * Number(r.quantity))}</p>${admin ? `<p>Email: ${escapeHTML(r.email)} · Mobile: ${escapeHTML(r.phone)}</p>` : ''}${admin && r.status === 'Pending' ? `<button onclick="update(${key},'Approved')">Approve</button><button class="secondary" onclick="update(${key},'Rejected')">Reject</button>` : ''}${admin && r.status === 'Approved' ? `<button onclick="update(${key},'Collected')">Mark collected</button>` : ''}${['Pending', 'Approved'].includes(r.status) ? `<button class="secondary" onclick="cancelReservation(${key},${admin})">Cancel reservation</button>` : ''}</div>`;
}

async function showReservations() {
    if (!requireAccount(showReservations, false)) return;
    await runAction(async () => {
        openDialog('My reservations', '<p role="status">Loading your reservations…</p>');
        const result = await api('reservations');
        openDialog('My reservations', `<p class="info">Showing reservations for ${escapeHTML(accountState.user.email)}. Wait for Approved before traveling.</p><button class="secondary" onclick="showReservations()">Refresh status</button>${result.rows.length ? result.rows.map(r => bookingHTML(r)).join('') : '<p>No reservations yet. Browse the catalog to make a request.</p>'}`);
    });
}

async function cancelReservation(id, admin = false) { await runAction(async () => { await api('reservation-status', { id, status: 'Cancelled' }); await (admin ? owner() : showReservations()); }); }
