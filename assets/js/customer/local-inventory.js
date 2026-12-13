// Local inventory and reservation workflow. No requests are sent to a server.
        const storedInventory = get('abdelInventory');
        items.forEach(p => {
            p.stock = p.available ? 10 : 0;
            const saved = storedInventory.find(s => s.id === p.id);
            if (saved && Number.isInteger(saved.stock) && saved.stock >= 0 && Number.isFinite(saved.price) && saved.price > 0) {
                Object.assign(p, { stock: saved.stock, price: saved.price, available: !!saved.available });
            }
        });
        function localDate() {
            const d = new Date();
            return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
        }
        function usedStock(id) {
            return get('abdelBookings').filter(r => r.item === id && ['Pending', 'Approved', 'Collected'].includes(r.status))
                .reduce((sum, r) => sum + (Number(r.quantity) || 0), 0);
        }
        function remaining(id) {
            const p = items.find(p => p.id === id);
            return p ? Math.max(0, p.stock - usedStock(id)) : 0;
        }
        const baseRender = render;
        render = function () {
            baseRender();
            document.querySelectorAll('#products .card').forEach(card => {
                const id = Number(card.querySelector('button').getAttribute('onclick').match(/\d+/)[0]);
                const p = items.find(p => p.id === id);
                const available = p.available && remaining(id);
                card.classList.toggle('is-unavailable', !available);
                card.querySelector('.badge').textContent = available ? `${remaining(id)} available` : 'Unavailable';
            });
        };
        const baseDetails = details;
        details = function (id) {
            if (!items.some(p => p.id === id)) return;
            baseDetails(id);
            if (!remaining(id)) {
                const button = content.querySelector('[data-reserve-product]');
                button.disabled = true;
                button.textContent = 'Currently unavailable';
            }
        };
        const baseReserve = reserve;
        reserve = function (id) {
            const p = items.find(p => p.id === id);
            if (!p || !p.available || !remaining(id)) { alert('This item is unavailable.'); return; }
            baseReserve(id);
            const form = document.getElementById('reservationForm');
            form.elements.quantity.max = Math.min(10, remaining(id));
            const total = document.createElement('p');
            total.className = 'info'; total.setAttribute('aria-live', 'polite');
            form.elements.quantity.after(total);
            const refreshTotal = () => { total.textContent = `Total: ${peso(p.price * Number(form.elements.quantity.value))} · ${remaining(id)} units available`; };
            form.elements.quantity.addEventListener('input', refreshTotal); refreshTotal();
            form.onsubmit = e => {
                e.preventDefault();
                const data = Object.fromEntries(new FormData(form));
                const quantity = Number(data.quantity);
                if (!form.reportValidity() || !data.customer.trim() || !p.available || !Number.isInteger(quantity) || quantity < 1 || quantity > 10 || quantity > remaining(id) || data.pickup < localDate()) {
                    alert('Enter your name, a valid pickup date, and a quantity within the available stock.'); return;
                }
                const record = {
                    ...data, customer: data.customer.trim(), quantity, item: id, unitPrice: p.price,
                    id: 'AD-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 7).toUpperCase(), status: 'Pending'
                };
                if (save('abdelBookings', [record, ...get('abdelBookings')])) { count(); render(); showReservations(); }
            };
        };
        bookingHTML = function (r, admin = false) {
            const p = items.find(p => p.id === r.item);
            if (!p) return '';
            // Serialize identifiers as JS strings and escape them for HTML attributes.
            const key = escapeHTML(JSON.stringify(String(r.id)));
            return `<div class="record"><strong>${escapeHTML(p.name)}</strong> <span class="status" data-reservation-status="${escapeHTML(r.status)}">${escapeHTML(r.status)}</span>
    <p>Reference: ${escapeHTML(r.id)}</p><p>${escapeHTML(r.customer)} · Quantity: ${escapeHTML(r.quantity)}</p>
    <p>Pickup: ${escapeHTML(r.pickup)} · Total: ${peso((r.unitPrice ?? p.price) * Number(r.quantity))}</p>
    ${admin ? `<p>Contact: ${escapeHTML(r.phone)}</p>` : ''}
    ${admin && r.status === 'Pending' ? `<button onclick="update(${key},'Approved')">Approve</button><button class="secondary" onclick="update(${key},'Rejected')">Reject</button>` : ''}
    ${admin && r.status === 'Approved' ? `<button onclick="update(${key},'Collected')">Mark collected</button>` : ''}
    ${['Pending', 'Approved'].includes(r.status) ? `<button class="secondary" onclick="cancelReservation(${key},${admin})">Cancel reservation</button>` : ''}</div>`;
        };
        update = function (id, status) {
            const rows = get('abdelBookings'), r = rows.find(r => r.id === id);
            if (!r || !((r.status === 'Pending' && ['Approved', 'Rejected'].includes(status)) || (r.status === 'Approved' && status === 'Collected'))) return;
            r.status = status;
            if (save('abdelBookings', rows)) { render(); count(); owner(); }
        };
        function cancelReservation(id, admin) {
            const rows = get('abdelBookings'), r = rows.find(r => r.id === id);
            if (!r || !['Pending', 'Approved'].includes(r.status)) return;
            r.status = 'Cancelled';
            if (save('abdelBookings', rows)) { render(); count(); admin ? owner() : showReservations(); }
        }
        const baseOwner = owner;
        owner = function () {
            baseOwner();
            const button = document.createElement('button'); button.className = 'secondary'; button.textContent = 'Manage inventory';
            button.onclick = manageInventory; content.querySelector('button').after(button);
        };
        function manageInventory() {
            openDialog('Manage inventory', `<p class="info">Total supplied includes reserved and collected units. Cancelled and rejected requests release stock. All changes stay in this browser.</p>
    <form id="inventoryForm">${items.map(p => `<div class="record"><strong>${escapeHTML(p.name)}</strong><p>${remaining(p.id)} available · ${usedStock(p.id)} reserved or collected</p>
      <label for="stock-${p.id}">Total supplied</label><input id="stock-${p.id}" name="stock-${p.id}" type="number" min="${usedStock(p.id)}" max="1000000" step="1" value="${p.stock}" required>
      <label for="price-${p.id}">Price (PHP)</label><input id="price-${p.id}" name="price-${p.id}" type="number" min="0.01" max="1000000" step="0.01" value="${p.price}" required>
      <label><input name="available-${p.id}" type="checkbox" style="width:auto" ${p.available ? 'checked' : ''}> Accept reservations</label></div>`).join('')}
      <button>Save inventory</button></form><button class="secondary" onclick="owner()">Back to owner demo</button>`);
            document.getElementById('inventoryForm').onsubmit = e => {
                e.preventDefault(); const data = new FormData(e.target);
                const next = items.map(p => ({ id: p.id, stock: Number(data.get('stock-' + p.id)), price: Number(data.get('price-' + p.id)), available: data.has('available-' + p.id) }));
                if (next.some(p => !Number.isInteger(p.stock) || p.stock < usedStock(p.id) || p.stock > 1000000 || !Number.isFinite(p.price) || p.price <= 0 || p.price > 1000000)) { alert('Enter valid prices and stock totals that cover existing reservations.'); return; }
                if (save('abdelInventory', next)) { next.forEach(p => Object.assign(items.find(i => i.id === p.id), p)); render(); owner(); }
            };
        }
        const baseInquiry = inquiry;
        inquiry = function (id) {
            baseInquiry(id);
            const form = document.getElementById('inquiryForm'), submit = form.onsubmit;
            form.onsubmit = e => {
                if (!form.elements.name.value.trim() || !form.elements.question.value.trim()) { e.preventDefault(); alert('Enter your name and question.'); return; }
                submit(e);
            };
        };
        reply = function (e, id) {
            e.preventDefault(); const rows = get('abdelQuestions'), row = rows.find(r => r.id === id);
            const message = String(new FormData(e.target).get('reply') || '').trim();
            if (!row || !message) { alert('Enter a reply.'); return; }
            row.reply = message;
            if (save('abdelQuestions', rows)) showInquiries(true);
        };
        window.addEventListener('storage', e => {
            if (e.key === 'abdelInventory') get('abdelInventory').forEach(s => {
                const p = items.find(p => p.id === s.id);
                if (p && Number.isInteger(s.stock) && s.stock >= 0 & Number.isFinite(s.price) && s.price > 0) Object.assign(p, { stock: s.stock, price: s.price, available: !!s.available });
            });
            count(); render();
        });
        render();
