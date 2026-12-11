function inquiry(id) {
    if (!requireAccount(() => inquiry(id))) return;
    openDialog('Send an inquiry', `<p class="info">Sending as ${escapeHTML(accountState.user.name)} (${escapeHTML(accountState.user.email)}).</p><form id="inquiryForm"><label for="subject">Product or service</label><select id="subject" name="subject"><option>General question / phone repair</option>${items.map(p => `<option ${p.id === id ? 'selected' : ''}>${escapeHTML(p.name)}</option>`).join('')}</select><label for="question">Your question</label><textarea id="question" name="question" rows="4" maxlength="1000" required></textarea><button type="submit">Send inquiry</button></form>`);
    document.getElementById('inquiryForm').onsubmit = e => { e.preventDefault(); formAction(e.target, async () => { await api('inquiry', Object.fromEntries(new FormData(e.target))); await showInquiries(); }); };
}

async function showInquiries(admin = false) {
    if (!requireAccount(() => showInquiries(admin), false)) return;
    await runAction(async () => {
        const result = await api('inquiries' + (admin ? '&admin=1' : ''));
        openDialog(admin ? 'Owner inquiries' : 'My inquiries', `<p class="info">${admin ? 'Customer messages and your replies.' : 'Only you and the store owner can view your messages.'}</p><button class="secondary" onclick="showInquiries(${admin})">Refresh messages</button>${result.rows.length ? result.rows.map(r => `<div class="record"><strong>${escapeHTML(r.subject)}</strong><p>${escapeHTML(r.name)}${admin ? ' · ' + escapeHTML(r.email) + ' · ' + escapeHTML(r.contact) : ''}</p><p class="message-text">${escapeHTML(r.question)}</p>${r.reply ? `<p class="message-text"><strong>Owner reply:</strong> ${escapeHTML(r.reply)}</p>` : '<p>Awaiting a reply.</p>'}${admin ? `<form onsubmit="saveOwnerReply(event,${escapeHTML(JSON.stringify(r.id))})"><label>Owner reply<textarea name="reply" rows="3" maxlength="1000" required>${escapeHTML(r.reply)}</textarea></label><button type="submit">Save reply</button></form>` : ''}</div>`).join('') : '<p>No inquiries yet.</p>'}`);
    });
}

async function saveOwnerReply(e, id) { e.preventDefault(); await formAction(e.target, async () => { await api('reply', { id, reply: new FormData(e.target).get('reply') }); await showInquiries(true); }); }
