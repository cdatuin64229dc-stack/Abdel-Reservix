window.netReportMovements = function (movements) {
    if (!Array.isArray(movements)) return movements;
    const latest = new Map();
    for (const row of movements) {
        if (row.adjustment_of == null) continue;
        const previous = latest.get(row.adjustment_of);
        if (!previous || row.id > previous.id) latest.set(row.adjustment_of,row);
    }
    return movements.filter(row => row.adjustment_of == null)
        .map(row => latest.has(row.id) ? {...row,quantity:-latest.get(row.id).effective_quantity} : row)
        .filter(row => Number(row.quantity) !== 0);
};

window.drawReportGraphs = function (host, reservations, movements) {
    const groups = new Map();
    const byDay = new Map();
    const day = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Manila'});
    for (const row of reservations) {
        const created = Date.parse(row.created_at);
        if (!Number.isFinite(created)) continue;
        const date = day.format(created);
        byDay.set(date, (byDay.get(date) || 0) + 1);
    }
    for (const row of reservations) {
        const name = row.productName || 'Product #' + row.item;
        groups.set(name, (groups.get(name) || 0) + 1);
    }
    const sum = rows => rows.reduce((total,row) => total + Math.abs(Number(row.quantity) || 0),0);
    const charts = [
        ['Total reservations (' + reservations.length + ')',[...byDay].sort(([a],[b]) => a.localeCompare(b))],
        ['Reservation statuses',['Pending','Approved','Rejected','Cancelled','Collected'].map(status => [status,reservations.filter(row => row.status === status).length])],
        ['Frequently reserved products',[...groups].sort((a,b) => b[1]-a[1]).slice(0,8)]
    ];
    if (Array.isArray(movements)) {
        const purchases = movements.filter(row => row.kind === 'Stock out' && row.reason === 'Physical Purchase');
        charts.push(['Stock movements (units)',['Stock in','Stock out'].map(kind => [kind,sum(movements.filter(row => row.kind === kind))])],
            ['Physical purchases', [['Transactions',new Set(purchases.map(row => row.transaction_reference || row.id)).size],['Units sold',sum(purchases)]]]);
    }
    host.replaceChildren();
    for (const [title,values] of charts) {
        const card = document.createElement('section');
        card.className = 'report-chart';
        const heading = document.createElement('h3');
        heading.textContent = title;
        card.append(heading);
        const peak = values.reduce((max,[,value]) => Math.max(max,value),0);
        if (values.length) {
            const step = Math.max(1,Math.ceil(peak/5));
            const max = step * Math.max(1,Math.ceil(peak/step));
            const chart = document.createElement('div');
            chart.className = 'report-columns';
            chart.tabIndex = 0;
            chart.setAttribute('role','region');
            chart.setAttribute('aria-label',title);
            const axis = document.createElement('div');
            axis.className = 'report-axis';
            axis.setAttribute('aria-hidden','true');
            const plot = document.createElement('div');
            plot.className = 'report-plot';
            const grid = document.createElement('div');
            grid.className = 'report-gridlines';
            grid.setAttribute('aria-hidden','true');
            for (let tick = max; tick >= 0; tick -= step) {
                const mark = document.createElement('span');
                mark.textContent = tick;
                mark.style.top = (1-tick/max)*100 + '%';
                axis.append(mark);
                const line = document.createElement('span');
                line.style.top = mark.style.top;
                grid.append(line);
            }
            plot.append(grid);
            for (const [label,value] of values) {
                const column = document.createElement('div');
                column.className = 'report-column';
                const area = document.createElement('div');
                area.className = 'report-column-area';
                const bar = document.createElement('div');
                bar.className = 'report-column-bar';
                bar.style.height = value/max*100 + '%';
                const number = document.createElement('span');
                number.textContent = value;
                bar.append(number);
                area.append(bar);
                const caption = document.createElement('span');
                caption.className = 'report-column-label';
                caption.textContent = label;
                column.append(area,caption);
                plot.append(column);
            }
            chart.append(axis,plot);
            card.append(chart);
        }
        if (!values.length) card.append('No reservations in this period.');
        host.append(card);
    }
    if (!Array.isArray(movements)) host.append('Stock movement data is unavailable.');
};
window.setupReportRanges = function (from,to) {
    if (!from || !to) return;
    const day = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Manila'});
    const label = document.createElement('label');
    label.textContent = 'Date range';
    const range = document.createElement('select');
    for (const name of ['Daily','Weekly','Monthly','Custom']) range.add(new Option(name,name));
    range.value = 'Custom';
    label.append(range);
    from.closest('label').before(label);
    range.addEventListener('change', () => {
        if (range.value === 'Custom') {
            from.focus();
            return;
        }
        const today = day.format(new Date());
        const start = new Date(today + 'T00:00:00Z');
        if (range.value === 'Weekly') start.setUTCDate(start.getUTCDate() - 6);
        if (range.value === 'Monthly') start.setUTCDate(1);
        from.value = start.toISOString().slice(0,10);
        to.value = today;
        range.dispatchEvent(new Event('report-range-updated'));
    });
    for (const field of [from,to]) field.addEventListener('change', () => { range.value = 'Custom'; });
    return range;
};
