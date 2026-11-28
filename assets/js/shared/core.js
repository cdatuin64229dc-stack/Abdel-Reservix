let selected = "All";
const dialog = document.getElementById("dialog");
const content = document.getElementById("dialogContent");
const peso = n => "₱" + n.toLocaleString("en-PH");
const escapeHTML = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const accountState = { user: null, ready: false, bookingCount: 0 };
let pendingAccountAction = null;
let lastEmail = '';
items.forEach(p => Object.assign(p, { stock: p.available ? 10 : 0, remaining: p.available ? 10 : 0, used: 0 }));

function openDialog(title, html) {
    document.getElementById('dialogTitle').textContent = title;
    dialog.setAttribute('aria-labelledby', 'dialogTitle');
    content.innerHTML = html;
    enhancePasswordFields(content);
    if (!dialog.open) dialog.showModal();
}

function localDate(offset = 0) {
    const d = new Date(); d.setDate(d.getDate() + offset);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

async function formAction(form, operation) {
    const button = form.querySelector('button[type="submit"],button:not([type])');
    const original = button?.textContent;
    let errorBox = form.querySelector('.form-error');
    if (!errorBox) { errorBox = document.createElement('p'); errorBox.className = 'form-error'; errorBox.setAttribute('role', 'alert'); form.append(errorBox); }
    errorBox.hidden = true;
    if (button) { button.disabled = true; button.textContent = 'Please wait…'; }
    try { await operation(); }
    catch (error) { errorBox.textContent = error.message; errorBox.hidden = false; }
    finally { if (button) { button.disabled = false; button.textContent = original; } }
}

async function runAction(operation) {
    try { await operation(); }
    catch (error) { openDialog('Request unavailable', `<p class="form-error" role="alert">${escapeHTML(error.message)}</p><button class="secondary" onclick="accountPanel()">My account</button>`); }
}
