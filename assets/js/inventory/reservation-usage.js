(() => {
    const localDay = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'});
    const timestamp = new Intl.DateTimeFormat('en-PH', {timeZone:'Asia/Manila',dateStyle:'medium',timeStyle:'short'});
    const automaticReason = 'Automatically cancelled because the pickup date passed.';

    window.renderReservationUsage = (host, reservations, productName) => {
        let panel = host.querySelector('.reservation-review');
        if (!panel) {
            panel = document.createElement('details');
            panel.className = 'reservation-review';
            host.prepend(panel);
        }
        const expanded = new Set([...panel.querySelectorAll('details[open]')].map(section => section.dataset.customer));
        const summary = document.createElement('summary');
        summary.textContent = 'Daily usage and cancellation history';
        panel.replaceChildren(summary);
        const groups = new Map();
        const today = localDay.format(new Date());
        for (const row of reservations) {
            const id = row.customerId || row.email;
            if (!id) continue;
            if (!groups.has(id)) groups.set(id, {id, name:row.customer, email:row.email, rows:[], used:0, manual:0});
            const group = groups.get(id);
            group.rows.push(row);
            if (row.created_at && localDay.format(new Date(row.created_at)) === today) group.used++;
            if (row.status === 'Cancelled' && row.cancellation_reason && row.cancellation_reason !== automaticReason) group.manual++;
        }
        const caption = document.createElement('p');
        caption.textContent = 'Manila time. Accounts with no reservation history have used 0 of 5 today. Three or more recorded manual cancellations are flagged for review.';
        panel.append(caption);
        for (const group of [...groups.values()].sort((a,b) => (b.manual >= 3) - (a.manual >= 3) || b.used - a.used || String(a.name).localeCompare(String(b.name)))) {
            const section = document.createElement('details');
            section.dataset.customer = group.id;
            section.open = expanded.has(group.id);
            const title = document.createElement('summary');
            title.textContent = (group.name || group.email) + ' · ' + group.used + ' of 5 today' + (group.manual >= 3 ? ' · Review cancellations (' + group.manual + ')' : '');
            const list = document.createElement('ul');
            for (const row of group.rows) {
                const item = document.createElement('li');
                const submitted = row.created_at ? timestamp.format(new Date(row.created_at)) : 'Submission date unavailable';
                item.textContent = [submitted, productName(row), row.status, row.id, row.cancellation_reason].filter(Boolean).join(' · ');
                list.append(item);
            }
            section.append(title,list);
            panel.append(section);
        }
    };
})();