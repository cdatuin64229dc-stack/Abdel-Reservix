const productVariant = product => product?.variant_label || product?.sku_variant || '';
const items = [
            { id: 1, name: "Bluetooth Speaker", category: "Audio", price: 850, icon: "🔊", description: "Portable audio for everyday listening.", available: true },
            { id: 2, name: "Solar Light Bulb", category: "Lighting", price: 350, icon: "💡", description: "A lighting option for home and outdoor use.", available: true },
            { id: 3, name: "Rechargeable Flashlight", category: "Lighting", price: 280, icon: "🔦", description: "Portable lighting for work and travel.", available: true },
            { id: 4, name: "Phone Accessories", category: "Accessories", price: 150, icon: "🎧", description: "Explore accessories for your mobile phone.", available: true },
            { id: 5, name: "Mobile Phone", category: "Phones", price: 4500, icon: "📱", description: "Stay connected with an everyday phone.", available: true },
            { id: 6, name: "AM/FM Radio", category: "Audio", price: 650, icon: "📻", description: "Listen to music, local news, and updates.", available: true },
            { id: 7, name: "Rechargeable Headlight", category: "Lighting", price: 320, icon: "🔦", description: "Hands-free lighting for outdoor tasks.", available: false },
            { id: 8, name: "Diving Light", category: "Lighting", price: 780, icon: "🔦", description: "Explore lighting equipment for diving.", available: true }
        ];
        items.push(...[{ "id": 22, "name": "USB Keyboard", "category": "Accessories", "price": 350, "icon": "⌨️", "description": "Wired USB keyboard for compatible computers. Confirm layout and compatibility in store. Sample price; confirm price and stock with the store.", "available": false, "stock": 0, "remaining": 0, "used": 0 }, { "id": 23, "name": "Adjustable Phone Stand", "category": "Accessories", "price": 120, "icon": "📱", "description": "Desk stand for compatible mobile phones. Confirm size and adjustment options in store. Sample price; confirm price and stock with the store.", "available": false, "stock": 0, "remaining": 0, "used": 0 }, { "id": 24, "name": "Portable Mini Fan", "category": "Accessories", "price": 280, "icon": "🌀", "description": "Compact fan for everyday use. Confirm power source and available models in store. Sample price; confirm price and stock with the store.", "available": false, "stock": 0, "remaining": 0, "used": 0 }]);
        let selected = "All";
        const dialog = document.getElementById("dialog");
        const content = document.getElementById("dialogContent");
        const priceFormat = new Intl.NumberFormat('en-PH', {style:'currency', currency:'PHP', minimumFractionDigits:0, maximumFractionDigits:2});
        const peso = amount => priceFormat.format(Number(amount));
        const escapeHTML = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

        function get(key) {
            try { const value = JSON.parse(localStorage.getItem(key) || "[]"); return Array.isArray(value) ? value : [] }
            catch { return [] }
        }
        function save(key, data) {
            try { localStorage.setItem(key, JSON.stringify(data)); return true }
            catch { alert("Browser storage is unavailable. The request could not be saved."); return false }
        }
        function openDialog(title, html) {
            document.getElementById("dialogTitle").textContent = title;
            content.innerHTML = html;
            if (!dialog.open) dialog.showModal();
        }
        function count() {
            const n = get("abdelBookings").length;
            document.getElementById("count").textContent = n ? "(" + n + ")" : "";
        }
        function render() {
            const term = document.getElementById("search").value.toLowerCase();
            const filtered = items.filter(p => (selected === "All" || p.category === selected) && (p.name + " " + p.description).toLowerCase().includes(term));
            document.getElementById("products").innerHTML = filtered.map(p => `
<article class="card">
<div class="image"><span class="badge">${p.available ? "● Available" : "○ Unavailable"}</span>${productVisual(p)}</div>
<div class="card-body">
<span class="category">${p.category === "Lighting" ? "Lights" : p.category}</span>
<h3>${escapeHTML(p.name)}</h3>${productVariant(p) ? '<p class="product-color">Color: ' + escapeHTML(productVariant(p)) + '</p>' : ''}<p class="product-description">${escapeHTML(p.description)}</p>
<div class="price">${peso(p.price)}</div>
<button onclick="details(${p.id})">View product ↗</button>
</div></article>`).join("") || '<p class="empty">No matching products found.</p>';
            document.querySelectorAll(".filters button").forEach(b => {
                b.classList.toggle("active", b.dataset.category === selected);
                b.setAttribute("aria-pressed", b.dataset.category === selected);
            });
        }
        function variantOptions(product) {
            if (!product.sku_model || !product.sku_category) return '';
            const variants = items.filter(option =>
                option.sku_model?.toLowerCase() === product.sku_model.toLowerCase() &&
                option.sku_category === product.sku_category
            );
            if (variants.length < 2 && !productVariant(product)) return '';
            return '<div class="product-variants" role="group" aria-label="Color"><strong>Color</strong><div>' +
                variants.map(option => {
                    const disabled = !option.available || remaining(option.id) <= 0;
                    return '<button type="button" class="secondary" data-variant-id="' + Number(option.id) +
                        '" aria-pressed="' + (option.id === product.id) + '"' + (disabled ? ' disabled' : '') + '>' +
                        escapeHTML(productVariant(option) || option.name) + (disabled ? ' (Unavailable)' : '') + '</button>';
                }).join('') + '</div></div>';
        }

        function details(id) {
            const p = items.find(x => x.id === id);
            openDialog(p.name, `
<p>${escapeHTML(p.description)}</p>
<h3>${peso(p.price)}</h3>
<div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px"><button ${p.available ? "" : "disabled"} data-reserve-product onclick="reserve(${id})">${p.available ? "Reserve this item" : "Currently unavailable"}</button>
<button class="secondary" onclick="inquiry(${id})">Ask a question</button></div>
<div class="image" style="border-radius:10px">${productVisual(p)}</div>
<p class="info">Illustrative product photos and information. Actual specifications, prices, and availability require confirmation from the store.</p>
`);
        }
        function reserve(id) {
            const p = items.find(x => x.id === id);
            const d = new Date();
            const min = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
            openDialog("Reserve your item", `
<p><strong>${p.name}</strong> · ${peso(p.price)} per unit</p>
<form id="reservationForm">
<label for="customer">Your name</label>
<input id="customer" name="customer" maxlength="80" autocomplete="name" required>
<label for="phone">Mobile number</label>
<input id="phone" name="phone" type="tel" pattern="^[0-9+() -]{7,20}$" autocomplete="tel" required>
<label for="quantity">Quantity</label>
<input id="quantity" name="quantity" type="number" value="1" min="1" max="10" required>
<label for="pickup">Preferred pickup date</label>
<input id="pickup" name="pickup" type="date" min="${min}" required>
<p class="info">Demo only. Your request is saved in this browser and is not sent to the store.</p>
<button>Save reservation request</button>
</form>`);
            document.getElementById("reservationForm").onsubmit = e => {
                e.preventDefault();
                const data = Object.fromEntries(new FormData(e.target));
                const record = { ...data, item: id, id: "AD-" + Date.now().toString(36).toUpperCase(), status: "Pending" };
                if (save("abdelBookings", [record, ...get("abdelBookings")])) {
                    count();
                    showReservations();
                }
            };
        }
        function bookingHTML(r, admin = false) {
            const p = items.find(x => x.id === r.item);
            return `<div class="record">
<strong>${p.name}</strong> <span class="status" data-reservation-status="${escapeHTML(r.status)}">${escapeHTML(r.status)}</span>
<p>Reference: ${r.id}</p>
<p>${escapeHTML(r.customer)} · Quantity: ${r.quantity}</p>
<p>Pickup: ${escapeHTML(r.pickup)} · Sample total: ${peso(p.price * Number(r.quantity))}</p>
${admin ? `<p>Contact: ${escapeHTML(r.phone)}</p>
<button onclick="update('${r.id}','Approved')">Approve</button>
<button class="secondary" onclick="update('${r.id}','Rejected')">Reject</button>` : ""}
</div>`;
        }
        function showReservations() {
            const rows = get("abdelBookings");
            openDialog("My reservations", `
<p class="info">Local demo records. Owner approval can be simulated using the owner demo.</p>
${rows.length ? rows.map(r => bookingHTML(r)).join("") : "<p>No reservations yet. Browse the catalog to create one.</p>"}`);
        }
        function owner() {
            const rows = get("abdelBookings");
            openDialog("Owner demo", `
<p class="info">Public frontend simulation without authentication. Changes affect this browser only.</p>
<button class="secondary" onclick="showInquiries(true)">Manage inquiries</button>
${rows.length ? rows.map(r => bookingHTML(r, true)).join("") : "<p>No reservation requests yet.</p>"}`);
        }
        function update(id, status) {
            const rows = get("abdelBookings");
            rows.find(r => r.id === id).status = status;
            if (save("abdelBookings", rows)) owner();
        }
        function inquiry(id) {
            openDialog("Send an inquiry", `
<form id="inquiryForm">
<label for="iname">Your name</label>
<input id="iname" name="name" maxlength="80" required>
<label for="icontact">Contact number</label>
<input id="icontact" name="contact" type="tel" pattern="^[0-9+() -]{7,20}$" required>
<label for="subject">Product or service</label>
<select id="subject" name="subject">
<option>General question / phone repair</option>
${items.map(p => `<option ${p.id === id ? "selected" : ""}>${p.name}</option>`).join("")}
</select>
<label for="question">Your question</label>
<textarea id="question" name="question" rows="4" maxlength="1000" required></textarea>
<p class="info">Demo only. This message is saved locally and is not sent to Abdel Dry Goods.</p>
<button>Save demo inquiry</button>
</form>`);
            document.getElementById("inquiryForm").onsubmit = e => {
                e.preventDefault();
                const data = { ...Object.fromEntries(new FormData(e.target)), id: Date.now(), reply: "" };
                if (save("abdelQuestions", [data, ...get("abdelQuestions")])) showInquiries();
            };
        }
        function showInquiries(admin = false) {
            const rows = get("abdelQuestions");
            openDialog(admin ? "Owner inquiries" : "My inquiries", `
<p class="info">Messages and replies exist only in this browser.</p>
${rows.length ? rows.map(r => `
<div class="record">
<strong>${escapeHTML(r.subject)}</strong>
<p>${escapeHTML(r.name)}${admin ? " · " + escapeHTML(r.contact) : ""}</p>
<p>${escapeHTML(r.question)}</p>
${r.reply ? `<p><strong>Demo reply:</strong> ${escapeHTML(r.reply)}</p>` : ""}
${admin ? `<form onsubmit="reply(event,${r.id})">
<label>Owner reply<textarea name="reply" maxlength="1000" required>${escapeHTML(r.reply)}</textarea></label>
<button>Save reply</button></form>`: ""}
</div>`).join("") : "<p>No inquiries yet.</p>"}`);
        }
        function reply(e, id) {
            e.preventDefault();
            const rows = get("abdelQuestions");
            rows.find(r => r.id === id).reply = new FormData(e.target).get("reply");
            if (save("abdelQuestions", rows)) showInquiries(true);
        }
        document.getElementById("filters").innerHTML = ["All", "Phones", "Accessories", "Audio", "Lighting"].map(c => `<button onclick="selected=this.dataset.category;render()" data-category="${c}">${c === "Lighting" ? "Lights" : c}</button>`).join("");
        document.getElementById("search").addEventListener("input", render);
        render();
        count();
