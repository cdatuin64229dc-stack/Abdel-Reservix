(() => {
    const format = new Intl.DateTimeFormat('en-PH',{timeZone:'Asia/Manila',dateStyle:'medium',timeStyle:'short'});
    const date = value => value ? format.format(new Date(value)) : '—';
    function node(tag,text) {
        const element = document.createElement(tag);
        if (text != null) element.textContent = text;
        return element;
    }
    function button(label,action) {
        const control = node('button',label);
        control.type = 'button';
        control.onclick = action;
        return control;
    }

    window.renderCustomerPenalties = async function (host,rpc) {
        const panel = node('section');
        panel.className = 'admin-panel panel customer-penalties';
        const search = node('input');
        search.type = 'search';
        search.placeholder = 'Search name, email, or mobile';
        search.setAttribute('aria-label','Search customers');
        const feedback = node('p','Loading customers…');
        feedback.setAttribute('role','status');
        const results = node('div');
        const detail = node('section');
        detail.className = 'customer-penalty-detail';
        results.className = 'admin-table-scroll';
        panel.append(node('h2','Customer Management'),search,feedback,results);
        const detailRow = node('tr');
        detailRow.className = 'customer-history-row';
        const detailCell = detailRow.insertCell();
        detailCell.append(detail);
        let expandedButton;

        function setExpanded(control, expanded) {
            control.setAttribute('aria-expanded',String(expanded));
            control.textContent = expanded ? 'Hide history and actions' : 'View history and actions';
        }

        function expand(row, control) {
            if (expandedButton) setExpanded(expandedButton,false);
            expandedButton = control;
            setExpanded(control,true);
            detailCell.colSpan = row.cells.length;
            row.after(detailRow);
        }
        host.replaceChildren(panel);
        let customers = [];
        let current;
        let historyVersion = 0;

        function render() {
            const table = node('table');
            table.className = 'admin-table';
            const header = table.createTHead().insertRow();
            for (const label of ['Customer','Reservations','Collected','Cancelled','No-shows','Status','Restriction ends','Actions']) {
                const th = node('th',label);
                th.scope = 'col';
                header.append(th);
            }
            const term = search.value.trim().toLowerCase();
            const rows = customers.filter(customer => [customer.name,customer.email,customer.phone]
                .some(value => String(value || '').toLowerCase().includes(term)));
            const body = table.createTBody();
            for (const customer of rows) {
                const row = body.insertRow();
                row.insertCell().append(node('strong',customer.name),node('small',customer.email),node('small',customer.phone));
                for (const value of [customer.total,customer.collected,customer.cancelled,customer.penalty.violations]) {
                    row.insertCell().textContent = value ?? 0;
                }
                const status = row.insertCell();
                status.append(node('strong',customer.penalty.status));
                if (customer.penalty.review) status.append(node('small','Needs administrator review'));
                row.insertCell().textContent = date(customer.penalty.expires_at);
                const toggle = button('View history and actions',() => {
                    if (current?.id === customer.id) {
                        historyVersion++;
                        current = null;
                        detailRow.remove();
                        setExpanded(toggle,false);
                        expandedButton = null;
                        return;
                    }
                    expand(row,toggle);
                    open(customer);
                });
                toggle.setAttribute('aria-expanded','false');
                row.insertCell().append(toggle);
                if (current?.id === customer.id) expand(row,toggle);
            }
            results.replaceChildren(rows.length ? table : node('p','No matching customers.'));
        }

        async function load() {
            customers = await rpc('abdel_customer_penalties');
            render();
        }
        search.oninput = render;

        function customerIdentity(customer) {
            const header = node('header');
            header.append(node('h3',customer.name),node('p',[customer.email,customer.phone].filter(Boolean).join(' · ')),
                node('strong','Reservation status: ' + customer.penalty.status));
            return header;
        }

        async function open(customer) {
            current = customer;
            const version = ++historyVersion;
            detail.replaceChildren(customerIdentity(customer),node('p','Loading reservation history…'));
            try {
                const history = await rpc('abdel_customer_penalty_history',{p_customer:customer.id});
                if (historyVersion !== version) return;
                const actions = node('div');
                actions.className = 'table-actions';
                const status = customer.penalty.status;
                const choices = [['Issue warning','Warning'],['Restrict reservations','Restriction'],['Suspend reservation privileges','Suspension']];
                if (status === 'Temporarily Restricted') choices.push(['Remove restriction','Restriction removed']);
                if (status === 'Suspended') choices.push(['Reinstate customer','Reinstatement']);
                for (const [label,action] of choices) actions.append(button(label,() => edit(label,action)));
                const reservationList = node('ul');
                for (const row of history.reservations) {
                    const entry = node('li');
                    const reference = node('small','Ref ' + row.id);
                    entry.append(node('strong',row.product),
                        node('span',[row.status,'Qty ' + row.quantity,'Pickup ' + row.pickup].join(' · ')),
                        reference);
                    if (row.reason) entry.append(node('span',row.reason));
                    reservationList.append(entry);
                }
                const events = node('ul');
                for (const event of history.events) {
                    const item = node('li',[event.action,event.status,event.corrected ? 'Corrected' : '',
                        event.reservation_id,event.reason,date(event.created_at),event.expires_at ? 'Ends ' + date(event.expires_at) : '',
                        event.actor_id || 'Automated system'].filter(Boolean).join(' · '));
                    if (event.action === 'No-show' && !event.corrected) {
                        item.append(button('Correct invalid violation',() => edit('Correct invalid violation','Violation corrected',event.id)));
                    }
                    events.append(item);
                }
                detail.replaceChildren(customerIdentity(customer),...(customer.penalty.reason ? [node('p',customer.penalty.reason)] : []),node('h4','Reservation privileges'),actions,
                    node('h4','Reservation history (' + reservationList.childElementCount + ')'),reservationList.childElementCount ? reservationList : node('p','No reservations.'),
                    node('h4','Penalty audit trail (' + events.childElementCount + ')'),events.childElementCount ? events : node('p','No penalty events.'));
            } catch (error) {
                if (historyVersion === version) detail.replaceChildren(node('p',error.message));
            }
        }

        function edit(label,action,violation = null) {
            const customer = current;
            const dialog = node('dialog');
            const form = node('form');
            const heading = node('h2',label);
            const reasonLabel = node('label','Reason');
            const reason = node('textarea');
            Object.assign(reason,{required:true,maxLength:500,rows:3});
            reasonLabel.append(reason);
            form.append(heading,customerIdentity(customer),reasonLabel);
            const days = node('input');
            if (action === 'Restriction') {
                const daysLabel = node('label','Days');
                Object.assign(days,{type:'number',min:'1',max:'365',value:'3',required:true});
                daysLabel.append(days);
                form.append(daysLabel);
            }
            const submit = node('button','Confirm ' + label.toLowerCase());
            submit.type = 'submit';
            const cancel = button('Cancel',() => dialog.close());
            const message = node('p');
            message.setAttribute('role','status');
            form.append(submit,cancel,message);
            dialog.append(form);
            panel.append(dialog);
            dialog.addEventListener('close',() => dialog.remove(),{once:true});
            dialog.addEventListener('cancel',event => {if (submit.disabled) event.preventDefault();});
            form.onsubmit = async event => {
                event.preventDefault();
                if (submit.disabled) return;
                submit.disabled = cancel.disabled = true;
                try {
                    await rpc('abdel_manage_customer_penalty',{p_customer:customer.id,p_action:action,
                        p_reason:reason.value,p_days:action === 'Restriction' ? days.valueAsNumber : null,p_violation:violation});
                } catch (error) {
                    message.textContent = error.message;
                    submit.disabled = cancel.disabled = false;
                    return;
                }
                dialog.close();
                feedback.textContent = 'Customer penalty updated.';
                try {
                    await load();
                    if (current?.id === customer.id) await open(customers.find(entry => entry.id === customer.id) || customer);
                } catch (error) {
                    feedback.textContent = 'Penalty saved. ' + error.message;
                }
            };
            dialog.showModal();
        }
        try { await load(); feedback.textContent = ''; }
        catch (error) { feedback.textContent = error.message; }
    };

    window.renderStoreSettings = function (host,rpc) {
        const panel = node('section');
        panel.className = 'admin-panel store-settings';
        const settings = node('form');
        const daysLabel = node('label','Maximum advance pickup days');
        const daysInput = node('input');
        Object.assign(daysInput,{type:'number',min:'0',max:'90',step:'1',required:true});
        daysLabel.append(daysInput);
        const save = node('button','Save pickup limit');
        save.type = 'submit';
        save.disabled = true;
        const settingsStatus = node('p');
        settingsStatus.setAttribute('role','status');
        settings.append(daysLabel,save,settingsStatus);
        panel.append(node('h2','Pickup scheduling'), node('p','Choose how many calendar days ahead customers can schedule pickup. Enter 0 for same-day pickup only.'), settings);
        rpc('abdel_pickup_window').then(window => {
            daysInput.value = window.days;
            save.disabled = false;
        }).catch(error => {settingsStatus.textContent = error.message;});
        settings.onsubmit = async event => {
            event.preventDefault();
            if (save.disabled) return;
            save.disabled = true;
            try {
                await rpc('abdel_set_pickup_window',{p_days:daysInput.valueAsNumber});
                settingsStatus.textContent = 'Pickup limit saved.';
            } catch (error) {
                settingsStatus.textContent = error.message;
            } finally {
                save.disabled = false;
            }
        };
        host.replaceChildren(panel);
    };
})();
