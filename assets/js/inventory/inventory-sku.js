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
    async function abandonPhoto(rpc,path) {
        try {
            await rpc('abdel_abandon_product_image',{p_path:path});
        } catch (error) {
            // The upload registration still expires if the immediate cleanup request fails.
            console.warn('Product photo cleanup will retry after upload registration expires.',error);
        }
    }

    window.uploadSkuPhoto = async function (file,client,userId,rpc) {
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
        await rpc('abdel_register_product_image',{p_path:path});
        try {
            const {error} = await client.storage.from('abdel-product-images').upload(path,blob,{contentType:'image/jpeg',upsert:false});
            if (error) throw error;
        } catch (error) {
            await abandonPhoto(rpc,path);
            throw error;
        }
        return path;
    };

    async function saveProductWithPhoto(rpc,payload,uploadedPhoto) {
        try {
            return await rpc('abdel_sku_product_save',{p_product:payload});
        } catch (error) {
            if (uploadedPhoto) await abandonPhoto(rpc,uploadedPhoto);
            throw error;
        }
    }

    window.mountInventorySku = (host, {products, reservations = [], rpc, refresh, photo, uploadPhoto}) => {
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
            ['SKU','sku'],['Product Name','name'],['Category'],
            ['Unit Price','price'],['Available Stock','remaining'],['Stock Status'],['Accept reservations'],['Actions']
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
        const availabilityChanges = new Map();
        const availabilityHeader = headers.cells[columns.length - 2];
        availabilityHeader.replaceChildren();
        const selectAll = field(availabilityHeader,'Accept reservations for all shown','all-availability','checkbox');
        selectAll.className = 'sku-availability-checkbox';
        let availabilityRows = [];
        let savingAvailability = false;
        const acceptsReservations = product => availabilityChanges.get(product.id) ?? Boolean(product.available);

        function setAvailability(product, available) {
            if (available === Boolean(product.available)) availabilityChanges.delete(product.id);
            else availabilityChanges.set(product.id,available);
        }

        function updateAvailabilityControls() {
            let checked = 0;
            for (const {product, checkbox} of availabilityRows) {
                checkbox.checked = acceptsReservations(product);
                checkbox.disabled = savingAvailability;
                if (checkbox.checked) checked++;
            }
            selectAll.checked = availabilityRows.length > 0 && checked === availabilityRows.length;
            selectAll.indeterminate = checked > 0 && checked < availabilityRows.length;
            selectAll.disabled = savingAvailability || !availabilityRows.length;
            saveAvailability.disabled = savingAvailability || !availabilityChanges.size;
            saveAvailability.textContent = availabilityChanges.size
                ? `Save reservation settings (${availabilityChanges.size})` : 'Save reservation settings';
        }

        selectAll.onchange = () => {
            for (const {product} of availabilityRows) setAvailability(product,selectAll.checked);
            updateAvailabilityControls();
        };

        const saveAvailability = button('Save reservation settings',async () => {
            const edits = active.filter(product => availabilityChanges.has(product.id)).map(product => ({
                id:product.id, stock:Number(product.stock), price:Number(product.price),
                available:acceptsReservations(product), previousStock:Number(product.stock),
                previousPrice:Number(product.price), previousAvailable:Boolean(product.available)
            }));
            if (savingAvailability || !edits.length) return;
            savingAvailability = true;
            status.textContent = '';
            updateAvailabilityControls();
            try {
                await rpc('abdel_save_inventory',{p_products:edits});
                for (const product of active) product.available = acceptsReservations(product);
                availabilityChanges.clear();
                status.textContent = 'Reservation settings saved.';
            } catch (error) {
                status.textContent = error.message;
            } finally {
                savingAvailability = false;
                updateAvailabilityControls();
            }
        });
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
            field(form,'Model','sku_model','text',product?.sku_model);
            const currentColor = productVariant(product);
            if (currentColor || !(product?.variant_label || product?.sku_variant)) {
                const color = field(form,'Color (optional)','color','text',currentColor);
                color.placeholder = 'Use the same model for each color';
                color.maxLength = 32;
            }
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
                // Preserve legacy SKU identifiers when editing existing stock.
                payload.sku_variant = product?.sku_variant || '';
                payload.variant_label = product?.variant_label || '';
                const shade = payload.color?.trim() || '';
                delete payload.color;
                if (shade !== currentColor) {
                    const code = shade.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,12);
                    if (shade && !code) throw new Error('Enter a color name using letters or numbers.');
                    payload.sku_variant = code;
                    payload.variant_label = shade ? 'Color: ' + shade : '';
                }
                const uploadedPhoto = file?.size ? await uploadPhoto(file) : '';
                const image = uploadedPhoto || product?.image_path || '';
                Object.assign(payload,{id:product?.id ?? null, price:Number(payload.price), stock:Number(payload.stock || 0),
                    available:available.checked,image_path:image,low_stock_threshold:product?.low_stock_threshold ?? 5});
                await saveProductWithPhoto(rpc,payload,uploadedPhoto);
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
                let edited = false;
                editor.addEventListener('input', () => { edited = true; });
                const stockOut = button('Quick Stock Out', () => {
                    if (editor.querySelector('button[type=submit]:disabled')) return;
                    if (edited && !window.confirm('Discard unsaved edits and open Quick Stock Out?')) return;
                    quickOut(product);
                });
                stockOut.disabled = stockStatus(product)[0] === 'out';
                stockOut.dataset.editorStockOut = '';
                editor.prepend(stockOut);
            }
            show(product ? 'Edit SKU and product' : 'Add product',editor);
        }

        function deleteProduct(product) {
            const form = make('form');
            form.append(make('p', `Remove ${product.name} (${product.sku}) from Inventory and the storefront? Existing reservations remain in reservation history.`));
            formAction(form, async () => {
                await rpc('abdel_archive_product', {p_id:product.id});
                dialog.close();
                await refresh();
            }, 'Delete product');
            form.append(button('Keep product', () => dialog.close()));
            show('Delete product', form);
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

        function quickOut(initialProduct = null, initialMessage = '') {
            const content = make('div');
            content.className = 'cashier-workspace';
            const form = make('form');
            const picker = field(form,'Search or encode SKU','search','search');
            picker.autocomplete = 'off';
            const results = make('div');
            results.className = 'cashier-options';
            const info = make('div');
            info.className = 'cashier-product';
            const reason = make('select');
            reason.setAttribute('aria-label','Stock out reason');
            options(reason,reasons.map(value => [value,value]));
            const controls = make('div');
            controls.className = 'cashier-quantity';
            const quantity = field(controls,'Quantity to deduct','quantity','number','1');
            Object.assign(quantity,{min:'1',step:'1',required:true});
            const feedback = make('p',initialMessage);
            feedback.setAttribute('role','status');
            let product = null;
            let matches = [];
            let highlighted = -1;
            let busy = false;

            function updateQuantity() {
                const count = quantity.valueAsNumber;
                submit.disabled = busy || !product || !Number.isInteger(count)
                    || count < 1 || count > Number(product.remaining);
            }

            function selectProduct(item) {
                if (busy) return;
                product = item;
                picker.value = item.sku;
                results.hidden = true;
                quantity.value = '1';
                quantity.max = item.remaining;
                info.replaceChildren();
                const image = photo?.(item);
                if (image) {
                    const thumbnail = make('img');
                    thumbnail.src = image;
                    thumbnail.alt = item.name;
                    info.append(thumbnail);
                }
                info.append(make('h3',item.name),make('p',
                    [item.sku,productVariant(item),money.format(item.price)].filter(Boolean).join(' · ')));
                const collected = reservations.filter(row => Number(row.item) === Number(item.id) && row.status === 'Collected')
                    .reduce((total,row) => total + Number(row.quantity),0);
                const physical = Number(item.stock) - collected;
                const reserved = Math.max(0,physical - Number(item.remaining));
                info.append(make('p','Physical stock: ' + physical
                    + ' · Reserved: ' + reserved + ' · Available: ' + item.remaining));
                feedback.textContent = Number(item.remaining) > 0 ? '' : 'This product is out of stock.';
                picker.focus();
                updateQuantity();
            }

            function showMatches(term) {
                matches = active.filter(item => [item.sku,item.name,categoryOf(item),productVariant(item)]
                    .some(value => String(value || '').toLowerCase().includes(term)));
                highlighted = -1;
                results.hidden = false;
                results.replaceChildren(...matches.map(item => button(
                    [item.sku,item.name,productVariant(item),money.format(item.price),
                        Number(item.remaining) > 0 ? item.remaining + ' available' : 'Out of stock']
                        .filter(Boolean).join(' · '),() => selectProduct(item))));
                if (!matches.length) results.append(make('p','No matching products.'));
            }

            picker.onfocus = () => { if (!product && !busy) showMatches(picker.value.trim().toLowerCase()); };
            picker.onclick = () => { if (!busy) showMatches(picker.value === product?.sku ? '' : picker.value.trim().toLowerCase()); };
            picker.oninput = () => {
                product = null;
                info.replaceChildren();
                showMatches(picker.value.trim().toLowerCase());
                updateQuantity();
            };
            picker.onkeydown = event => {
                if (busy) return;
                if (event.key === 'Escape' && !results.hidden) {
                    event.preventDefault();
                    results.hidden = true;
                }
                if (['ArrowDown','ArrowUp'].includes(event.key)) {
                    event.preventDefault();
                    if (results.hidden) showMatches(product ? '' : picker.value.trim().toLowerCase());
                    if (!matches.length) return;
                    highlighted = highlighted < 0 ? (event.key === 'ArrowDown' ? 0 : matches.length - 1)
                        : (highlighted + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
                    for (const [index, option] of [...results.children].entries()) {
                        option.classList.toggle('active',index === highlighted);
                    }
                    results.children[highlighted].scrollIntoView({block:'nearest'});
                }
                if (event.key === 'Enter' && (!results.hidden || !product)) {
                    event.preventDefault();
                    const match = (!results.hidden && matches[highlighted])
                        || active.find(item => item.sku.toLowerCase() === picker.value.trim().toLowerCase());
                    if (match) selectProduct(match);
                    else feedback.textContent = 'Select a matching product or enter its exact SKU.';
                }
            };
            quantity.oninput = updateQuantity;
            const minus = button('−',() => { if (!busy && quantity.valueAsNumber > 1) quantity.stepDown(); updateQuantity(); });
            const plus = button('+',() => { if (!busy && product && quantity.valueAsNumber < Number(product.remaining)) quantity.stepUp(); updateQuantity(); });
            minus.setAttribute('aria-label','Decrease quantity');
            plus.setAttribute('aria-label','Increase quantity');
            controls.prepend(minus);
            controls.append(plus);

            const submit = make('button','Deduct Stock · Enter');
            submit.type = 'submit';
            form.onsubmit = async event => {
                event.preventDefault();
                if (busy || submit.disabled) return;
                const items = [{id:product.id,quantity:quantity.valueAsNumber}];
                const key = JSON.stringify([items,reason.value]);
                if (lastAttempt?.key !== key) lastAttempt = {key,reference:reference()};
                busy = picker.disabled = quantity.disabled = reason.disabled = true;
                updateQuantity();
                try {
                    const id = await rpc('abdel_quick_stock_out',{
                        p_reference:lastAttempt.reference,p_items:items,p_reason:reason.value
                    });
                    lastAttempt = null;
                    await refreshCashier('Stock out recorded. Transaction ' + id);
                } catch (error) {
                    feedback.textContent = error.message;
                } finally {
                    busy = picker.disabled = quantity.disabled = reason.disabled = false;
                    updateQuantity();
                }
            };
            const actions = make('div');
            actions.className = 'cashier-controls';
            const reasonLabel = make('label','Stock out reason');
            reasonLabel.append(reason);
            actions.append(controls,reasonLabel,submit);
            form.append(results,info,actions,feedback);
            content.append(form,make('h3','Recent Stock Out Activity'),activity());
            show('Abdel Dry Goods Online Reservation | Quick Stock Out',content);
            if (initialProduct) selectProduct(initialProduct);
            else showMatches('');
            updateQuantity();
            picker.focus();
        }

        async function refreshCashier(message) {
            try {
                await refresh();
                const refreshedPanel = host.querySelector('.sku-inventory');
                if (refreshedPanel && !panel.isConnected) {
                    refreshedPanel.dispatchEvent(new CustomEvent('reopen-stock-out', { detail: message }));
                    return;
                }
            } catch (error) {
                message += ' Refresh inventory to see the updated quantities.';
            } finally {
                if (!panel.isConnected && dialog.open) dialog.close();
            }
            quickOut(null,message);
        }

        function activity() {
            const section = make('section');
            const filters = make('div');
            filters.className = 'sku-filters';
            const search = field(filters,'Search transactions','activity-search','search');
            const from = field(filters,'From','activity-from','date');
            const to = field(filters,'To','activity-to','date');
            const layout = make('div');
            layout.className = 'cashier-activity';
            const message = make('p','Loading activity…');
            message.setAttribute('role','status');
            section.append(filters,message,layout);
            const day = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Manila'});
            const dateTime = new Intl.DateTimeFormat('en-PH',{timeZone:'Asia/Manila',dateStyle:'medium',timeStyle:'short'});
            let page = 0;
            const pageSize = 10;
            rpc('abdel_admin_data').then(data => {
                const adjustments = new Map();
                for (const row of data.movements) {
                    if (row.adjustment_of == null) continue;
                    const chain = adjustments.get(row.adjustment_of) || [];
                    chain.push(row);
                    adjustments.set(row.adjustment_of,chain);
                }
                const transactions = data.movements.filter(row => row.transaction_reference && row.adjustment_of == null);
                function render() {
                    const term = search.value.trim().toLowerCase();
                    const rows = transactions.filter(row => {
                        const date = day.format(new Date(row.created_at));
                        return (!from.value || date >= from.value) && (!to.value || date <= to.value)
                            && [row.transaction_reference,row.sku,row.product_name,row.actorName]
                                .some(value => String(value || '').toLowerCase().includes(term));
                    });
                    layout.replaceChildren();
                    for (const row of rows.slice(page * pageSize,(page + 1) * pageSize)) {
                        const chain = adjustments.get(row.id) || [];
                        const count = chain[0]?.effective_quantity ?? Math.abs(row.quantity);
                        const state = count === 0 ? 'Reversed' : chain.length ? 'Corrected' : 'Completed';
                        const card = make('article');
                        card.className = 'cashier-transaction';
                        const main = make('div');
                        main.append(make('strong',row.product_name),
                            make('p',[row.sku,dateTime.format(new Date(row.created_at))].filter(Boolean).join(' · ')),
                            make('p','Remaining stock: ' + (chain[0]?.updated_stock ?? row.updated_stock)));
                        const result = make('div');
                        result.className = 'cashier-result';
                        result.append(make('strong',count ? '−' + count : '0'),make('span',state));
                        const actions = make('div');
                        actions.className = 'cashier-transaction-actions';
                        const referenceDetails = make('details');
                        referenceDetails.append(make('summary','Transaction details'),
                            make('p','Reference: ' + row.transaction_reference),
                            make('p','Staff: ' + row.actorName),make('p','Previous stock: ' + row.previous_stock));
                        card.append(main,result,actions,referenceDetails);
                        layout.append(card);
                        if (count > 0) actions.append(button('Correct Quantity',() => adjust(row,count,false)),
                            button('Undo',() => adjust(row,count,true)));
                        if (chain.length) {
                            const details = make('details');
                            details.append(make('summary','Adjustment history'));
                            for (const change of chain) details.append(make('p',
                                change.previous_effective_quantity + ' → ' + change.effective_quantity + ' · '
                                + change.actorName + ' · ' + dateTime.format(new Date(change.created_at)) + ' · ' + change.reason));
                            actions.append(details);
                        }
                    }

                    const pages = Math.max(1,Math.ceil(rows.length / pageSize));
                    message.textContent = rows.length ? 'Page ' + (page + 1) + ' of ' + pages : 'No matching stock outs.';
                    const previous = button('Previous',() => {page--;render();});
                    const next = button('Next',() => {page++;render();});
                    previous.disabled = page === 0;
                    next.disabled = page + 1 >= pages;
                    layout.append(previous,next);
                }
                for (const input of [search,from,to]) input.oninput = () => {page = 0;render();};
                render();
            }).catch(error => { message.textContent = error.message; });
            return section;
        }

        function adjust(row,effective,undo) {
            const form = make('form');
            const item = products.find(item => item.id === row.product_id);
            const available = Number(item?.remaining ?? 0);
            const summary = make('p');
            const corrected = undo ? null : field(form,'Corrected quantity','corrected','number',String(effective));
            if (corrected) Object.assign(corrected,{min:'1',max:'1000000',step:'1',required:true});
            form.prepend(summary);
            const reason = field(form,'Reason','reason');
            Object.assign(reason,{required:true,maxLength:250});
            form.append(button('Back to Quick Stock Out',() => quickOut()));
            let attempt;
            const update = () => {
                const target = undo ? 0 : corrected.valueAsNumber;
                const delta = effective - target;
                summary.textContent = 'Original quantity: ' + Math.abs(row.quantity) + ' · Current quantity: ' + effective
                    + ' · Corrected quantity: ' + (Number.isInteger(target) ? target : '—')
                    + ' · ' + (delta >= 0 ? 'Restore: ' : 'Deduct additionally: ') + (Math.abs(delta) || 0)
                    + ' · Available now: ' + available + ' · Estimated available after: '
                    + (Number.isInteger(target) ? available + delta : '—');
            };
            if (corrected) corrected.oninput = update;
            formAction(form,async () => {
                const target = undo ? 0 : corrected.valueAsNumber;
                const key = JSON.stringify([target,reason.value.trim()]);
                if (attempt?.key !== key) attempt = {key,reference:reference()};
                await rpc('abdel_correct_stock_out',{p_movement:row.id,p_expected:effective,p_quantity:target,
                    p_reason:reason.value,p_reference:attempt.reference});
                await refreshCashier(undo ? 'Stock out reversed.' : 'Stock out quantity corrected.');
            },undo ? 'Confirm reversal' : 'Confirm correction');
            update();
            show(undo ? 'Undo stock out' : 'Correct stock out quantity',form);
        }

        const toolbar = make('div');
        toolbar.className = 'sku-actions';
        const run = operation => () => Promise.resolve(operation()).catch(error => { status.textContent = error.message; });
        panel.addEventListener('reopen-stock-out', event => quickOut(null, event.detail));
        toolbar.append(button('Add product',run(() => editProduct())),
            button('Manage prefixes',run(editCategories)));
        const availabilityBar = make('div');
        availabilityBar.className = 'sku-availability-bar';
        const availabilityInfo = make('div');
        availabilityInfo.append(count,make('small','Check products to accept reservations, then save your changes.'));
        availabilityBar.append(availabilityInfo,saveAvailability);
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
            availabilityRows = [];
            for (const product of visible) {
                const [level,statusLabel] = stockStatus(product);
                const row = rows.insertRow();
                const sku = make('th',product.sku);
                sku.scope = 'row';
                row.append(sku);
                const displayName = [product.name,productVariant(product)].filter(Boolean).join(' · ');
                for (const value of [displayName,categoryOf(product),money.format(product.price),number.format(product.remaining)]) {
                    row.insertCell().textContent = value;
                }
                const badge = make('span',statusLabel);
                badge.className = 'sku-badge sku-badge-' + level;
                row.insertCell().append(badge);
                const checkbox = make('input');
                checkbox.type = 'checkbox';
                checkbox.className = 'sku-availability-checkbox';
                checkbox.setAttribute('aria-label','Accept reservations for ' + product.name + ' (' + product.sku + ')');
                checkbox.onchange = () => {
                    setAvailability(product,checkbox.checked);
                    updateAvailabilityControls();
                };
                row.insertCell().append(checkbox);
                availabilityRows.push({product,checkbox});
                const actions = make('div');
                actions.className = 'sku-row-actions';
                actions.append(
                    actionIcon('Stock Out','M3 7h18v13H3zM3 7l2-4h14l2 4M9 13h6',product,() => quickOut(product),level==='out'),
                    actionIcon('Edit SKU','m15 5 4 4M4 20l4-1L20 7l-4-4L4 15z',product,run(() => editProduct(product))),
                    actionIcon('Delete product','M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7',product,() => deleteProduct(product))
                );
                row.insertCell().append(actions);
            }
            if (!visible.length) {
                const cell = rows.insertRow().insertCell();
                cell.colSpan = columns.length;
                cell.textContent = 'No products match your filters.';
            }
            updateAvailabilityControls();
            count.textContent = visible.length + ' of ' + active.length + ' products';
            found.scrollTop = 0;
        }
        search.oninput = categoryFilter.onchange = stockFilter.onchange = updateTable;
        panel.prepend(heading,toolbar,status);
        panel.append(filters,availabilityBar,found,dialog);
        host.prepend(panel);
        updateTable();
    };
})();
