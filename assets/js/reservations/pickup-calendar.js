(() => {
    const manilaDate = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'});
    const monthName = new Intl.DateTimeFormat('en-PH', {month:'long',year:'numeric',timeZone:'UTC'});
    const fullDate = new Intl.DateTimeFormat('en-PH', {dateStyle:'full',timeZone:'UTC'});
    let selected = manilaDate.format(new Date());
    let month = selected.slice(0, 7);

    function element(tag, value, className) {
        const node = document.createElement(tag);
        if (value !== undefined) node.textContent = value;
        if (className) node.className = className;
        return node;
    }

    window.renderPickupCalendar = (container, rows, productName) => {
        let panel = container.querySelector('.pickup-calendar');
        if (!panel) {
            panel = element('section', undefined, 'pickup-calendar');
            container.prepend(panel);
        }
        const byDate = new Map();
        const totals = new Map();
        for (const row of rows) {
            if (!row.pickup) continue;
            totals.set(row.pickup, (totals.get(row.pickup) || 0) + 1);
            if (!['Approved','Pending'].includes(row.status)) continue;
            if (!byDate.has(row.pickup)) byDate.set(row.pickup, []);
            byDate.get(row.pickup).push(row);
        }
        const dayKey = date => date.toISOString().slice(0, 10);

        function render(focusDate) {
            const today = manilaDate.format(new Date());
            const firstDay = new Date(month + '-01T00:00:00Z');
            const calendarHeader = element('div', undefined, 'pickup-calendar-header');
            const previous = element('button', 'Previous');
            const next = element('button', 'Next');
            previous.type = next.type = 'button';
            function move(offset) {
                firstDay.setUTCMonth(firstDay.getUTCMonth() + offset);
                selected = dayKey(firstDay);
                month = selected.slice(0, 7);
                render(true);
            }
            previous.onclick = () => move(-1);
            next.onclick = () => move(1);
            calendarHeader.append(previous, element('strong', monthName.format(firstDay)), next);

            const grid = element('div', undefined, 'pickup-calendar-grid');
            for (const name of ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']) grid.append(element('span', name));
            for (let blank = 0; blank < firstDay.getUTCDay(); blank++) grid.append(element('span'));
            let activeButton;
            for (const date = new Date(firstDay); dayKey(date).startsWith(month); date.setUTCDate(date.getUTCDate() + 1)) {
                const key = dayKey(date);
                const bookings = byDate.get(key) || [];
                const approved = bookings.filter(row => row.status === 'Approved').length;
                const pending = bookings.length - approved;
                const button = element('button', String(date.getUTCDate()));
                button.type = 'button';
                button.setAttribute('aria-pressed', String(key === selected));
                button.setAttribute('aria-label', fullDate.format(date) + ', ' + approved + ' approved, ' + pending + ' pending');
                if (key === today) {
                    button.setAttribute('aria-current', 'date');
                    button.append(element('small', 'Today'));
                }
                for (const [count, status] of [[approved, 'approved'], [pending, 'pending']]) {
                    if (!count) continue;
                    const label = element('small', count + ' ', 'pickup-count');
                    label.append(element('span', status), element('abbr', status[0].toUpperCase()));
                    button.append(label);
                }
                button.onclick = () => { selected = key; render(true); };
                grid.append(button);
                if (key === selected) activeButton = button;
            }

            grid.append(element('span', 'A = Approved · P = Pending', 'pickup-count-key'));
            const details = element('div', undefined, 'pickup-calendar-details');
            const selectedRows = byDate.get(selected) || [];
            details.append(element('h3', fullDate.format(new Date(selected + 'T00:00:00Z'))));
            details.append(element('p', (totals.get(selected) || 0) + ' reservations on this date, including cancellations.'));
            if (!selectedRows.length) details.append(element('p', 'No scheduled pickups.'));
            for (const row of selectedRows.slice().sort((a,b) => Number(b.status === 'Approved') - Number(a.status === 'Approved'))) {
                const entry = element('div', undefined, 'pickup-calendar-entry');
                const heading = element('div', undefined, 'pickup-entry-heading');
                heading.append(
                    element('strong', row.customer || 'Customer'),
                    element('span', row.status, 'pickup-entry-status ' + (row.status === 'Approved' ? 'is-approved' : 'is-pending'))
                );
                const facts = element('dl', undefined, 'pickup-entry-facts');
                for (const [label, value] of [
                    ['Product', row.productName || productName(row.item)],
                    ['Quantity', String(row.quantity)],
                    ['Reference', row.id]
                ]) {
                    const field = element('div');
                    field.append(element('dt', label), element('dd', value));
                    facts.append(field);
                }
                entry.append(heading, facts);
                if (row.status === 'Approved') {
                    const actions = element('div', undefined, 'pickup-entry-actions');
                    for (const [label, status] of [['Mark as picked up', 'Collected'], ['Cancel reservation', 'Cancelled']]) {
                        const button = element('button', label, status === 'Collected' ? 'pickup-entry-primary' : '');
                        button.type = 'button';
                        button.dataset.reservationId = button.dataset.id = row.id;
                        button.dataset.nextStatus = button.dataset.status = status;
                        actions.append(button);
                    }
                    entry.append(actions);
                }
                details.append(entry);
            }
            panel.replaceChildren(element('h2', 'Pickup calendar'),
                element('p', 'Today in the Philippines: ' + fullDate.format(new Date(today + 'T00:00:00Z'))),
                element('p', 'Approved pickups are expected. Pending requests still need approval.'),
                calendarHeader, grid, details);
            if (focusDate) activeButton?.focus({preventScroll:true});
        }
        render(false);
    };
})();