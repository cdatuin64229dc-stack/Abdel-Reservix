async function owner() {
    if (!requireAccount(owner)) return;
    await runAction(async () => {
        const result = await api('reservations&admin=1');
        if (result.user?.role !== 'owner' || !result.user.verified) throw new Error('Verified admin access is required.');
        window.location.assign(new URL('admin.html', window.location.href).href);
    });
}

async function update(id, status) { await runAction(async () => { await api('reservation-status', { id, status }); await owner(); }); }

async function manageInventory() {
    if (!requireAccount(manageInventory)) return;
    await runAction(async () => {
        await api('reservations&admin=1');
        openDialog('Manage inventory', `<p class="info">Total supplied includes reserved and collected units. Cancelled and rejected requests release stock.</p><form id="inventoryForm">${items.map(p => `<div class="record"><strong>${escapeHTML(p.name)}</strong><p>${remaining(p.id)} available · ${usedStock(p.id)} reserved or collected</p><label for="stock-${p.id}">Total supplied</label><input id="stock-${p.id}" name="stock-${p.id}" type="number" min="${usedStock(p.id)}" max="1000000" step="1" value="${p.stock}" required><label for="price-${p.id}">Price (PHP)</label><input id="price-${p.id}" name="price-${p.id}" type="number" min="0.01" max="1000000" step="0.01" value="${p.price}" required><label><input name="available-${p.id}" type="checkbox" style="width:auto" ${p.available ? 'checked' : ''}> Accept reservations</label></div>`).join('')}<button type="submit">Save inventory</button></form><button class="secondary" onclick="owner()">Back to owner dashboard</button>`);
        document.getElementById('inventoryForm').onsubmit = e => { e.preventDefault(); formAction(e.target, async () => {
            const data = new FormData(e.target);
            await api('inventory', { products: items.map(p => ({ id: p.id, stock: Number(data.get('stock-' + p.id)), price: Number(data.get('price-' + p.id)), available: data.has('available-' + p.id) })) }); await owner();
        }); };
    });
}
