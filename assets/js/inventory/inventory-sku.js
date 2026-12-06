(() => {
    const reasons = ['Physical Purchase', 'Damaged Product', 'Lost Product', 'Inventory Correction'];
    const money = new Intl.NumberFormat('en-PH', {style:'currency', currency:'PHP'});
    const make = (tag, text) => Object.assign(document.createElement(tag), text == null ? {} : {textContent:text});
    function button(text, fn) {
        const control = make('button',text);
        control.type = 'button';
        control.onclick = fn;
        return control;
    }
    function field(form, caption, name, type = 'text', value = '') {
        const label = make('label',caption);
        const input = make('input');
        Object.assign(input,{type,name,value});
        label.append(input);
        form.append(label);
        return input;
    }
    function options(select, values) {
        select.replaceChildren(...values.map(([value,label]) => new Option(label,value)));
        return select;
    }
    function reference() {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        bytes[6] = (bytes[6] & 15) | 64;
        bytes[8] = (bytes[8] & 63) | 128;
        return Array.from(bytes,(byte,index) => ([4,6,8,10].includes(index) ? '-' : '') + byte.toString(16).padStart(2,'0')).join('');
    }
    window.uploadSkuPhoto = async function (file,client,userId) {
        if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 10*1024*1024) {
            throw new Error('Choose a JPG, PNG, or WebP photo up to 10 MB.');
        }
        const bitmap = await createImageBitmap(file);
        const canvas = document.createElement('canvas');
        try {
            const scale = Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
            canvas.width = Math.max(1,Math.round(bitmap.width*scale));
            canvas.height = Math.max(1,Math.round(bitmap.height*scale));
            const context = canvas.getContext('2d');
            context.fillStyle = '#fff';
            context.fillRect(0,0,canvas.width,canvas.height);
            context.drawImage(bitmap,0,0,canvas.width,canvas.height);
        } finally { bitmap.close(); }
        const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/jpeg',.85));
        if (!blob || blob.size > 3*1024*1024) throw new Error('Choose a smaller photo.');
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        const hex = Array.from(bytes,value => value.toString(16).padStart(2,'0')).join('');
        const name = [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
        const path = userId + '/' + name + '.jpg';
        const {error} = await client.storage.from('abdel-product-images').upload(path,blob,{contentType:'image/jpeg',upsert:false});
        if (error) throw error;
        return path;
    };

    window.mountInventorySku = (host, {products, rpc, refresh, photo, uploadPhoto}) => {
        if (!host || !products.some(product => product.sku)) return;
        host.querySelector('.sku-inventory')?.remove();
        const panel = make('section');
        panel.className = 'sku-inventory';
        const heading = make('h3','Inventory SKUs');
        const status = make('p');
        status.setAttribute('role','status');
        const dialog = make('dialog');
        const filters = make('div');
        filters.className = 'sku-filters';
        const search = field(filters,'Search SKU or product name','sku-search','search');
        function filter(label, values) {
            const wrapper = make('label',label);
            const select = options(make('select'),values);
            wrapper.append(select);
            filters.append(wrapper);
            return select;
        }
        const categoryOf = product => { const category = product.sku_category || product.category; return category === 'Lighting' ? 'Lights' : category || 'Uncategorized'; };
        const categories = [...new Set(products.filter(p => !p.archived && p.sku).map(categoryOf))].sort();
        const categoryFilter = filter('Category',[['','All categories'],...categories.map(value => [value,value])]);
        const stockFilter = filter('Available stock',[['','All stock levels'],['in','In Stock'],['low','Low Stock'],['out','Out of Stock']]);
        const found = make('div');
        found.className = 'sku-results';
        found.tabIndex = 0;
        found.setAttribute('role','region');
        found.setAttribute('aria-label','Scrollable SKU inventory');
        const table = make('table');
        table.className = 'sku-table';
        const headers = table.createTHead().insertRow();
        const rows = table.createTBody();
        found.append(table);
        const count = make('p');
        count.className = 'sku-count';
        count.setAttribute('aria-live','polite');
        const number = new Intl.NumberFormat('en-PH');
        const collator = new Intl.Collator('en-PH',{numeric:true,sensitivity:'base'});
        let sortKey = 'sku';
        let ascending = true;
        const columns = [
            ['SKU','sku'],['Product Name','name'],['Category'],['Variant'],
            ['Unit Price','price'],['Available Stock','remaining'],['Stock Status'],['Actions']
        ];
        for (const [label,key] of columns) {
            const header = make('th');
            header.scope = 'col';
            if (key) {
                header.dataset.sort = key;
                header.append(button(label,() => {
                    ascending = key === sortKey ? !ascending : true;
                    sortKey = key;
                    updateTable();
                }));
            } else header.textContent = label;
            headers.append(header);
        }
        const active = products.filter(p => !p.archived && p.sku);
        let selected = active[0];
        let lastAttempt = null;

        function show(title, content) {
            const heading = make('div');
            heading.className = 'sku-dialog-header';
            const close = button('×',() => dialog.close());
            close.setAttribute('aria-label','Close');
            heading.append(make('h2',title),close);
            dialog.replaceChildren(heading,content);
            if (!dialog.open) dialog.showModal();
        }

        function formAction(form, action, label) {
            const submit = make('button',label);
            submit.type = 'submit';
            const feedback = make('p');
            feedback.setAttribute('role','status');
            form.append(submit,feedback);
            form.onsubmit = async event => {
                event.preventDefault();
                if (submit.disabled) return;
                submit.disabled = true;
                feedback.textContent = '';
                try { await action(new FormData(form)); }
                catch (error) { feedback.textContent = error.message; }
                finally { submit.disabled = false; }
            };
            return submit;
        }

        function history() {
            const body = make('div');
            show('Stock out history',body);
            rpc('abdel_admin_data').then(data => {
                for (const m of data.movements.filter(row => row.transaction_reference)) {
                    const entry = make('article');
                    entry.append(make('strong',m.product_name + ' · ' + m.sku),
                        make('p',[m.variant,m.reason,Math.abs(m.quantity) + ' units',m.previous_stock + ' → ' + m.updated_stock + ' on hand',m.actorName,new Date(m.created_at).toLocaleString('en-PH',{timeZone:'Asia/Manila'})].filter(Boolean).join(' · ')),
                        make('code',m.transaction_reference));
                    body.append(entry);
                }
                if (!body.childElementCount) body.append(make('p','No quick stock outs recorded.'));
            }).catch(error => body.append(make('p',error.message)));
        }

        async function editProduct(product) {
            const categories = await rpc('abdel_inventory_categories');
            const form = make('form');
            field(form,'Product name','name','text',product?.name).required = true;
            const listing = make('select');
            listing.name = 'category';
            options(listing,['Phones','Accessories','Audio','Lighting'].map(v => [v,v === 'Lighting' ? 'Lights' : v]));
            listing.value = product?.category || 'Accessories';
            const listingLabel = make('label','Storefront category');
            listingLabel.append(listing);
            form.append(listingLabel);
            const label = make('label','SKU category');
            const category = make('select');
            category.name = 'sku_category';
            options(category,categories.map(c => [c.name,(c.name === 'Lighting' ? 'Lights' : c.name) + ' (' + c.prefix + ')']));
            if (product) category.value = product.sku_category;
            label.append(category);
            form.append(label);
            field(form,'Model (use the same model name for every variant)','sku_model','text',product?.sku_model);
            field(form,'Variant code (optional, e.g. S or BLK)','sku_variant','text',product?.sku_variant).pattern = '[A-Za-z0-9]{0,12}';
            field(form,'Variant details (size, color, storage)','variant_label','text',product?.variant_label);
            const price = field(form,'Price (PHP)','price','number',product?.price);
            Object.assign(price,{min:'0.01',step:'0.01',required:true});
            if (!product) Object.assign(field(form,'Opening stock','stock','number','0'),{min:'0',step:'1',required:true});
            field(form,'Description','description','text',product?.description);
            const available = field(form,'Accept reservations','available','checkbox');
            available.checked = product?.available ?? true;
            if (uploadPhoto) {
                const picker = field(form,'Product photo','photo','file');
                picker.accept = 'image/jpeg,image/png,image/webp';
                const preview = make('img');
                preview.alt = 'Product photo preview';
                const existing = product && photo?.(product);
                if (existing) preview.src = existing;
                preview.hidden = !existing;
                form.append(preview);
                let url;
                picker.onchange = () => {
                    if (url) URL.revokeObjectURL(url);
                    url = picker.files[0] ? URL.createObjectURL(picker.files[0]) : null;
                    preview.hidden = !(url || existing);
                    if (!preview.hidden) preview.src = url || existing;
                };
                dialog.addEventListener('close', () => { if (url) URL.revokeObjectURL(url); }, {once:true});
            }

            formAction(form,async values => {
                const payload = Object.fromEntries(values);
                const file = values.get('photo');
                delete payload.photo;
                const image = file?.size ? await uploadPhoto(file) : product?.image_path || '';
                Object.assign(payload,{id:product?.id ?? null, price:Number(payload.price), stock:Number(payload.stock || 0),
                    available:available.checked,image_path:image,low_stock_threshold:product?.low_stock_threshold ?? 5});
                await rpc('abdel_sku_product_save',{p_product:payload});
                dialog.close();
                await refresh();
            },'Save product');
            const editor = make('div');
            editor.append(form);
            if (product) {
                const stockForm = make('form');
                stockForm.append(make('h3','Inventory quantity'));
                const total = field(stockForm,'Total supplied','stock','number',product.stock);
                Object.assign(total,{min:String(product.used ?? 0),max:'1000000',step:'1',required:true});
                formAction(stockForm,async () => {
                    await rpc('abdel_save_inventory',{p_products:[{
                        id:product.id, stock:Number(total.value), price:Number(product.price), available:Boolean(product.available),
                        previousStock:Number(product.stock), previousPrice:Number(product.price), previousAvailable:Boolean(product.available)
                    }]});
                    dialog.close();
                    await refresh();
                },'Save stock quantity');
                editor.append(stockForm);
            }
            show(product ? 'Edit SKU and product' : 'Add product or variant',editor);
        }

        async function editCategories() {
            const categories = await rpc('abdel_inventory_categories');
            const form = make('form');
            const existing = make('select');
            options(existing,[['','Add category'],...categories.map(c => [c.name,(c.name === 'Lighting' ? 'Lights' : c.name) + ' (' + c.prefix + ')'])]);
            form.append(existing);
            const name = field(form,'SKU category name','name');
            const prefix = field(form,'Prefix (2–5 letters)','prefix');
            name.required = prefix.required = true;
            prefix.pattern = '[A-Za-z]{2,5}';
            existing.onchange = () => {
                name.value = existing.value === 'Lighting' ? 'Lights' : existing.value;
                prefix.value = categories.find(c => c.name === existing.value)?.prefix || '';
                name.readOnly = Boolean(existing.value);
            };
            form.append(make('p','Existing product labels keep their SKU when you update a prefix.'));
            formAction(form,async values => {
                await rpc('abdel_inventory_category_save',{p_name:existing.value || values.get('name'),p_prefix:values.get('prefix')});
                dialog.close();
                status.textContent = 'Category prefix saved.';
            },'Save category');
            show('SKU category prefixes',form);
        }

        function quickOut() {
            const form = make('form');
            const picker = field(form,'Find SKU or product name','search','search');
            const select = make('select');
            const quantity = field(form,'Quantity purchased or removed','quantity','number','1');
            Object.assign(quantity,{min:'1',step:'1'});
            const info = make('div');
            const preview = make('ul');
            const cart = new Map();
            const reason = make('select');
            reason.setAttribute('aria-label','Stock out reason');
            options(reason,reasons.map(v => [v,v]));
            function describe() {
                const p = active.find(p => String(p.id) === select.value);
                info.replaceChildren();
                if (!p) return;
                const visual = photo?.(p);
                if (visual) {
                    const img = make('img');
                    img.src = visual;
                    img.alt = p.name;
                    info.append(img);
                }
                info.append(make('p',[p.name,p.variant_label,money.format(p.price),p.remaining + ' available'].filter(Boolean).join(' · ')));
            }
            function match() {
                const term = picker.value.trim().toLowerCase();
                const matches = active.filter(p => (p.sku + ' ' + p.name).toLowerCase().includes(term));
                options(select,matches.map(p => [p.id,p.sku + ' · ' + p.name]));
                if (!term && selected) select.value = selected.id;
                describe();
            }
            function drawCart() {
                preview.replaceChildren(...[...cart.values()].map(({product,quantity}) => {
                    const line = make('li',product.sku + ' · ' + quantity + ' units · ' + (product.remaining - quantity) + ' available after');
                    line.append(button('Remove',() => { cart.delete(product.id); drawCart(); }));
                    return line;
                }));
            }
            picker.oninput = match;
            select.onchange = describe;
            select.setAttribute('aria-label','Matching product');
            quantity.after(select);
            const add = button('Add product',() => {
                const p = active.find(p => String(p.id) === select.value);
                const count = Number(quantity.value);
                const total = count + (cart.get(p?.id)?.quantity || 0);
                if (!p || !Number.isInteger(count) || count < 1 || total > Number(p.remaining)) {
                    info.append(make('p','Enter a quantity within available stock.'));
                    return;
                }
                cart.set(p.id,{product:p,quantity:total});
                drawCart();
                describe();
            });
            form.append(info,add,preview,reason);
            formAction(form,async () => {
                if (!cart.size) throw new Error('Add at least one product.');
                const items = [...cart.values()].map(({product,quantity}) => ({id:product.id,quantity})).sort((a,b) => a.id-b.id);
                const key = JSON.stringify([items,reason.value]);
                if (lastAttempt?.key !== key) lastAttempt = {key,reference:reference()};
                const id = await rpc('abdel_quick_stock_out',{p_reference:lastAttempt.reference,p_items:items,p_reason:reason.value});
                cart.clear();
                lastAttempt = null;
                const message = 'Stock out recorded. Reference ' + id;
                dialog.close();
                try { await refresh(); } finally {
                    const currentStatus = host.querySelector('.sku-inventory [role=status]');
                    if (currentStatus) currentStatus.textContent = message;
                    else {
                        const output = make('p',message);
                        output.setAttribute('role','status');
                        host.prepend(output);
                    }
                }
            },'Confirm stock out');
            show('Quick Stock Out',form);
            match();
        }

        const toolbar = make('div');
        toolbar.className = 'sku-actions';
        const run = operation => () => Promise.resolve(operation()).catch(error => { status.textContent = error.message; });
        toolbar.append(button('Quick Stock Out',quickOut),button('Add product or variant',run(() => editProduct())),
            button('Manage prefixes',run(editCategories)),button('Stock out history',history));
        function stockStatus(product) {
            if (Number(product.remaining) <= 0) return ['out','Out of Stock'];
            if (Number(product.remaining) <= Number(product.low_stock_threshold ?? 5)) return ['low','Low Stock'];
            return ['in','In Stock'];
        }

        function actionIcon(label, path, product, callback, disabled = false) {
            const action = button('',callback,label);
            action.className = 'sku-icon';
            action.title = disabled ? label + ' unavailable: out of stock' : label;
            action.setAttribute('aria-label',label + ' for ' + product.sku);
            action.disabled = disabled;
            const icon = document.createElementNS('http://www.w3.org/2000/svg','svg');
            icon.setAttribute('viewBox','0 0 24 24');
            icon.setAttribute('aria-hidden','true');
            const shape = document.createElementNS(icon.namespaceURI,'path');
            shape.setAttribute('d',path);
            icon.append(shape);
            action.append(icon);
            return action;
        }

        function updateTable() {
            const term = search.value.trim().toLowerCase();
            const visible = active.filter(product =>
                (product.sku + ' ' + product.name).toLowerCase().includes(term) &&
                (!categoryFilter.value || categoryOf(product) === categoryFilter.value) &&
                (!stockFilter.value || stockStatus(product)[0] === stockFilter.value)
            ).sort((a,b) => {
                const order = sortKey === 'price' || sortKey === 'remaining'
                    ? Number(a[sortKey]) - Number(b[sortKey])
                    : collator.compare(a[sortKey],b[sortKey]);
                return (ascending ? order : -order) || collator.compare(a.sku,b.sku);
            });
            for (const header of headers.querySelectorAll('[data-sort]')) {
                if (header.dataset.sort === sortKey) header.setAttribute('aria-sort',ascending ? 'ascending' : 'descending');
                else header.removeAttribute('aria-sort');
            }
            rows.replaceChildren();
            for (const product of visible) {
                const [level,statusLabel] = stockStatus(product);
                const row = rows.insertRow();
                const sku = make('th',product.sku);
                sku.scope = 'row';
                row.append(sku);
                for (const value of [product.name,categoryOf(product),product.variant_label || product.sku_variant || '—',money.format(product.price),number.format(product.remaining)]) {
                    row.insertCell().textContent = value;
                }
                const badge = make('span',statusLabel);
                badge.className = 'sku-badge sku-badge-' + level;
                row.insertCell().append(badge);
                const actions = make('div');
                actions.className = 'sku-row-actions';
                actions.append(
                    actionIcon('Stock Out','M3 7h18v13H3zM3 7l2-4h14l2 4M9 13h6',product,() => {selected=product; quickOut();},level==='out'),
                    actionIcon('Edit SKU','m15 5 4 4M4 20l4-1L20 7l-4-4L4 15z',product,run(() => editProduct(product)))
                );
                row.insertCell().append(actions);
            }
            if (!visible.length) {
                const cell = rows.insertRow().insertCell();
                cell.colSpan = columns.length;
                cell.textContent = 'No products match your filters.';
            }
            count.textContent = visible.length + ' of ' + active.length + ' products';
            found.scrollTop = 0;
        }
        search.oninput = categoryFilter.onchange = stockFilter.onchange = updateTable;
        panel.prepend(heading,toolbar,status);
        panel.append(filters,count,found,dialog);
        host.prepend(panel);
        updateTable();
    };
})();