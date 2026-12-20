window.renderAdminReports = function (host, reservations, products) {
    const day = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Manila'});
    const money = new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'});
    const statuses = ['Pending','Approved','Collected','Rejected','Cancelled'];
    host.innerHTML = `
        <section class="admin-panel" aria-labelledby="reportChartsTitle">
            <h2 id="reportChartsTitle">Reports and graphs</h2>
            <div class="admin-toolbar">
                <label>From <input type="date" id="reportFrom"></label>
                <label>To <input type="date" id="reportTo"></label>
            </div>
            <p class="report-scope">Dates use Philippine time and apply to reservation submissions and stock movements. Inventory shows current stock.</p>
            <p id="reportMessage" role="status"></p>
            <div class="admin-stats" id="reportTotals"></div>
            <div id="reportGraphs"></div>
            <section class="report-breakdown">
                <h3>Reservation status</h3>
                <div class="admin-table-scroll">
                    <table class="admin-table">
                        <thead><tr><th scope="col">Status</th><th scope="col">Reservations</th></tr></thead>
                        <tbody id="reportStatuses"></tbody>
                    </table>
                </div>
            </section>
        </section>`;
    const graphs = host.querySelector('#reportGraphs');
    let movements = null;
    storeRpc('abdel_admin_data').then(data => {
        movements = window.netReportMovements(data.movements);
        update();
    }).catch(() => {});
    const from = host.querySelector('#reportFrom');
    const to = host.querySelector('#reportTo');
    to.value = day.format(new Date());
    const message = host.querySelector('#reportMessage');
    const totals = host.querySelector('#reportTotals');
    const breakdown = host.querySelector('#reportStatuses');
    function update() {
        const invalid = from.value && to.value && from.value > to.value;
        message.textContent = invalid ? 'Choose an end date on or after the start date.' : '';
        totals.hidden = breakdown.closest('.report-breakdown').hidden = Boolean(invalid);
        graphs.hidden = Boolean(invalid);
        if (invalid) return;
        const rows = reservations.filter(row => {
            if (!from.value && !to.value) return true;
            const created = new Date(row.created_at);
            if (!row.created_at || Number.isNaN(created.getTime())) return false;
            const date = day.format(created);
            return (!from.value || date >= from.value) && (!to.value || date <= to.value);
        });
        const stockRows = movements?.filter(row => {
            if (!row.created_at || Number.isNaN(Date.parse(row.created_at))) return false;
            const date = day.format(new Date(row.created_at));
            return (!from.value || date >= from.value) && (!to.value || date <= to.value);
        });
        window.drawReportGraphs(graphs,rows,stockRows);
        const active = products.filter(product => !product.archived);
        const collected = rows.filter(row => row.status === 'Collected');
        const metrics = [
            ['Reservations', rows.length],
            ['Collected reservation value', money.format(collected.reduce((sum,row) => sum + Number(row.unitPrice || 0)*Number(row.quantity || 0),0))],
            ['Available units', active.reduce((sum,product) => sum + Number(product.remaining || 0),0)],
            ['Low-stock products', active.filter(product => Number(product.remaining) <= Number(product.low_stock_threshold ?? 5)).length]
        ];
        totals.innerHTML = metrics.map(([label,value],index) => '<article class="admin-stat"><span class="admin-stat-label">' + label +
            '</span><strong>' + value + '</strong><small>' + ['Selected period','At reservation prices','Current stock','Current stock'][index] + '</small></article>').join('');
        breakdown.innerHTML = statuses.map(status => '<tr><th scope="row">' + status + '</th><td>' +
            rows.filter(row => row.status === status).length + '</td></tr>').join('');
    }
    window.setupReportRanges(from,to).addEventListener('report-range-updated',update);
    from.addEventListener('change',update);
    to.addEventListener('change',update);
    update();
};