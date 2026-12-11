function renderProductHero() {
    if (!Object.keys(productImages).length) return;
    document.querySelector('.hero-art').innerHTML = [5, 1, 3, 2].map(id => {
        const product = items.find(p => p.id === id);
        return `<figure class="hero-product">${productVisual(product, 'eager')}<figcaption>${escapeHTML(product.category === 'Lighting' ? 'Lights' : product.category)}</figcaption></figure>`;
    }).join('');
}

function remaining(id) { return items.find(p => p.id === id)?.remaining || 0; }

function usedStock(id) { return items.find(p => p.id === id)?.used || 0; }

function count() {
    document.getElementById('count').textContent = accountState.user && accountState.bookingCount ? `(${accountState.bookingCount})` : '';
}

function render() {
    const term = document.getElementById('search').value.trim().toLowerCase();
    const filtered = items.filter(p => (selected === 'All' || p.category === selected) && (p.name + ' ' + p.description).toLowerCase().includes(term));
    document.getElementById('products').innerHTML = filtered.map(p => `<article class="card"><div class="image"><span class="badge">${p.available && remaining(p.id) ? `${remaining(p.id)} available` : 'Unavailable'}</span>${productVisual(p)}</div><div class="card-body"><span class="category">${escapeHTML(p.category === 'Lighting' ? 'Lights' : p.category)}</span><h3>${escapeHTML(p.name)}</h3><p>${escapeHTML(p.description)}</p><div class="price">${peso(p.price)}</div><button onclick="details(${p.id})">View product ↗</button></div></article>`).join('') || '<p class="empty">No matching products found.</p>';
    document.querySelectorAll('.filters button').forEach(b => { const active = b.textContent === selected; b.classList.toggle('active', active); b.setAttribute('aria-pressed', String(active)); });
}

function details(id) {
    const p = items.find(p => p.id === id); if (!p) return;
    const available = p.available && remaining(id) > 0;
    openDialog(p.name, `<div class="image product-detail-image">${productVisual(p, 'eager')}</div><p>${escapeHTML(p.description)}</p><h3>${peso(p.price)}</h3><p class="info">Illustrative product image. Confirm the model and specifications with the store. A verified email account is required to reserve.</p><button ${available ? '' : 'disabled'} onclick="reserve(${id})">${available ? 'Reserve this item' : 'Currently unavailable'}</button><button class="secondary" onclick="inquiry(${id})">Ask a question</button>`);
}
