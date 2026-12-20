const reservationTimestamp = new Intl.DateTimeFormat('en-PH', {
    timeZone:'Asia/Manila', dateStyle:'medium', timeStyle:'medium'
});
function reservationSubmittedAt(value) {
    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) ? reservationTimestamp.format(timestamp) : 'Unavailable';
}
(() => {
    const client=window.supabase.createClient(SUPABASE_CONFIG.url,SUPABASE_CONFIG.publishableKey);
    let user=null,ready=false,pending=null,email='',recovery=false;
    const inquiryDrafts=new Map();
    let inquiryDraftOwner=null,inquiryReplyBusy=false;
    const canOpenAdmin = () => user?.verified === true && user.role === 'owner';
    const accountButton=document.getElementById('storeAccountButton');
    const notice=document.getElementById('storeAccountNotice');
    const safe=escapeHTML;
    const fail=error=>{throw new Error(error?.code==='email_not_confirmed'?'Verify your email with the code from signup before signing in.':error?.message||'The request could not be completed.');};
    async function auth(method, ...args) {
        const result = await client.auth[method](...args);
        const duplicateError = ['user_already_exists', 'email_exists'].includes(result.error?.code);
        const identities = result.data?.user?.identities;
        const maskedDuplicate = !result.error && !result.data?.session
            && Array.isArray(identities) && identities.length === 0;
        if (method === 'signUp' && (duplicateError || maskedDuplicate)) {
            throw new Error('This email address is already in use. Sign in or select Forgot password?');
        }
        if (result.error) fail(result.error);
        return result.data;
    }
    async function rpc(name,args={}){const result=await client.rpc(name,args);if(result.error)fail(result.error);return result.data;}
    const redirect=()=>new URL('Abdel.html',location.href).href;
    function show(title,html){openDialog(title,html);content.querySelectorAll('input[type=password]').forEach(input=>{
        const wrapper=document.createElement('span');wrapper.className='auth-password';input.before(wrapper);wrapper.append(input);
        const eye=document.createElement('button');eye.type='button';eye.setAttribute('aria-label','Show password');eye.setAttribute('aria-pressed','false');eye.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/><path class="eye-slash" d="m3 3 18 18"/></svg>';
        eye.onclick=()=>{const visible=input.type==='password';input.type=visible?'text':'password';eye.setAttribute('aria-pressed',String(visible));eye.setAttribute('aria-label',visible?'Hide password':'Show password');};wrapper.append(eye);
    });}
    function bind(operation){const form=content.querySelector('form');let busy=false;form.onsubmit=async event=>{
        event.preventDefault();if(busy)return;busy=true;const buttons=[...content.querySelectorAll('button:not(:disabled)')];buttons.forEach(b=>b.disabled=true);
        const values=Object.fromEntries(new FormData(form));form.querySelectorAll('.auth-password input').forEach(i=>i.type='password');
        let error=form.querySelector('.auth-error');if(!error){error=document.createElement('p');error.className='auth-error';error.setAttribute('role','alert');form.append(error);}error.hidden=true;
        try{await operation(values);}catch(e){error.textContent=e.message;error.hidden=false;}finally{busy=false;buttons.forEach(b=>b.disabled=false);}
    };}
    const isPreviousCatalog = catalog => catalog.length > 0 && catalog.every(product => product.id <= 44);
    async function refresh(){
        const state=await rpc('abdel_bootstrap');user=state.user;ready=true;
        if(inquiryDraftOwner!==user?.id){inquiryDrafts.clear();inquiryDraftOwner=user?.id||null;}
        const catalog = state.products || [];
        const visibleProducts = isPreviousCatalog(catalog) ? photographedCatalog.map(product => ({ ...product })) : catalog;
        items.splice(0, items.length, ...visibleProducts.filter(product => !product.archived));
        accountButton.textContent=user?'My account':'Sign in';
        let viewed = 0;
        if (user) {
            try { viewed = Number(localStorage.getItem('abdel:reservations-viewed:' + user.id)) || 0; } catch {}
        }
        const unseen = user ? Math.max(0, Number(state.bookingCount || 0) - viewed) : 0;
        document.getElementById('count').textContent = unseen ? '(' + unseen + ')' : '';
        window.AbdelCustomerFeatures?.setState(user,client);render();notice.textContent='Personal accounts for reservations | Payment and pickup in store';
    }
    const guard=action=>{if(!user){pending=action;accountPanel();return false;}if(!user.verified){pending=action;verify('signup',user.email);return false;}return true;};
    async function signedIn(){await refresh();if(pending){const next=pending;pending=null;await next();}else accountPanel();}
    function editProfile() {
        if (!user) return accountPanel();
        const accountId = user.id;
        show('Edit profile', `<form>
            <label for="profileName">Full name</label><input id="profileName" name="name" autocomplete="name" minlength="2" maxlength="80" required value="${safe(user.name || '')}">
            <label for="profilePhone">Mobile number</label><input id="profilePhone" name="phone" type="tel" inputmode="numeric" autocomplete="tel" pattern="[0-9]{11}" maxlength="11" required value="${safe(user.phone || '')}">
            <div class="profile-edit-actions">
                <button type="submit">Save changes</button>
                <button type="button" class="secondary" id="cancelProfileEdit">Cancel</button>
            </div>
        </form>`);
        document.getElementById('profilePhone').oninput = event => {
            event.target.value = event.target.value.replace(/\D/g,'');
        };
        document.getElementById('cancelProfileEdit').onclick = () => accountPanel();
        bind(async ({name,phone}) => {
            await rpc('abdel_update_profile', {p_name:name.trim(),p_phone:phone});
            if (user?.id !== accountId) return;
            user = {...user,name:name.trim(),phone};
            if (dialog.open && document.getElementById('profileName')) accountPanel();
        });
    }
    window.accountPanel=(mode='login',message='')=>{
        if(mode==='forgot'){show('Reset your password',`<p>Receive a reset code in your email inbox.</p><form><label for="storeEmail">Email address</label><input id="storeEmail" name="email" type="email" autocomplete="email" value="${safe(email)}" required><button type="submit">Send reset code</button></form><button class="auth-text" onclick="accountPanel()">Back to sign in</button>`);bind(async data=>{email=data.email.trim();await auth('resetPasswordForEmail',email,{redirectTo:redirect()});verify('recovery',email,'',true);});return;}
        if (user) {
            show('My account', `
                <div class="profile-panel">
                    <div class="personal-info-header"><span class="personal-avatar" aria-hidden="true">${safe((user.name||'C').trim().charAt(0).toUpperCase())}</span><div><h3>${safe(user.name)}</h3><p class="auth-status">${user.verified?'Signed in':'Email verification needed'}</p></div></div>
                    <section class="personal-info" aria-labelledby="personalInfoTitle"><div class="personal-info-title"><h3 id="personalInfoTitle">Personal information</h3><button type="button" class="secondary" id="editProfileButton" aria-label="Edit personal information">Edit profile</button></div><dl>
                        <div><dt>Full name</dt><dd>${safe(user.name||'Not provided')}</dd></div>
                        <div><dt>Email address</dt><dd>${safe(user.email||'Not provided')}</dd></div>
                        <div><dt>Mobile number</dt><dd>${safe(user.phone||'Not provided')}</dd></div>
                        <div><dt>Account type</dt><dd>${user.role==='owner'?'Store administrator':'Customer'}</dd></div></dl></section>
                    <div class="auth-actions" role="group" aria-label="Account shortcuts">
                        <button onclick="showReservations()">My reservations</button>
                        <button onclick="showInquiries()">Messages</button>
                        ${canOpenAdmin() ? '<button type="button" class="secondary" data-page-action="owner-dashboard">Admin dashboard</button>' : ''}
                    </div>
                    <button type="button" class="secondary" id="storeLogout">Sign out</button>
                </div>`);
            document.getElementById('editProfileButton').onclick=editProfile;
            document.getElementById('storeLogout').onclick=()=>run(async()=>{await auth('signOut',{scope:'local'});user=null;pending=null;await refresh();accountPanel();});
            return;
        }
        const signup=mode==='register';
        show(signup?'Create account':'Welcome back',`<div class="auth-tabs"><button onclick="accountPanel()">Sign in</button><button class="secondary" onclick="accountPanel('register')">Create account</button></div><p>${safe(message||'Use your personal account to manage reservations and inquiries.')}</p><form id="storeAuthForm">${signup?'<label for="storeName">Full name</label><input id="storeName" name="name" minlength="2" maxlength="80" autocomplete="name" required><label for="storePhone">Mobile number</label><input id="storePhone" name="phone" type="tel" autocomplete="tel" inputmode="numeric" minlength="11" maxlength="11" pattern="[0-9]{11}" title="Enter exactly 11 digits" required>':''}<label for="storeEmail">Email address</label><input id="storeEmail" name="email" type="email" maxlength="254" autocomplete="email" value="${safe(email)}" required><label for="storePassword">Password</label><input id="storePassword" name="password" type="password" ${signup?'minlength="8"':''} maxlength="72" autocomplete="${signup?'new-password':'current-password'}" required>${signup?'<p>Use a unique password with at least 8 characters.</p><label for="storeConfirm">Confirm password</label><input id="storeConfirm" name="confirm" type="password" minlength="8" maxlength="72" autocomplete="new-password" required>':''}<button type="submit">${signup?'Create account':'Sign in'}</button></form><div class="auth-actions"><button class="auth-text" onclick="accountPanel('forgot')">Forgot password?</button></div>`);
        const mobileField = document.getElementById('storePhone');
        mobileField?.addEventListener('input', () => {
            mobileField.value = mobileField.value.replace(/[^0-9]/g, '').slice(0, 11);
        });
        bind(async data=>{
            email=data.email.trim();
            if(signup){if(data.name.trim().length<2)throw Error('Enter your full name.');if(!/^[0-9]{11}$/.test(data.phone))throw Error('Enter exactly 11 digits for your mobile number.');if(data.password!==data.confirm)throw Error('The passwords do not match.');if([...data.password].length<8)throw Error('Use at least 8 characters.');await rpc('abdel_bootstrap');const registration=await auth('signUp',{email,password:data.password,options:{emailRedirectTo:redirect(),data:{name:data.name.trim(),phone:data.phone.trim()}}});if(registration.session){await signedIn();return;}verify('signup',email,'Check your inbox or Spam for a verification code. If you already have an account, go back to sign in or reset your password.',true);}
            else{await auth('signInWithPassword',{email,password:data.password});await signedIn();}
        });
    };
    function verify(kind,address,message='',codeRequested=false){
        const reset=kind==='recovery';show(reset?'Verify password reset':'Verify your email',`<p>${safe(message||'Enter the latest 6-digit code from your email. Check Spam too.')}</p><form id="storeCodeForm"><label for="storeCodeEmail">Email address</label><input id="storeCodeEmail" name="email" type="email" autocomplete="email" value="${safe(address)}" required><label for="storeCode">${reset?'Reset':'Verification'} code</label><input id="storeCode" name="token" class="auth-code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" minlength="6" maxlength="6" required><button type="submit">Verify code</button></form><button id="storeResend" class="secondary">${codeRequested ? "Resend code" : "Send code"}</button><button class="auth-text" onclick="accountPanel()">Back to sign in</button>`);
        bind(async data=>{const result=await auth('verifyOtp',{email:data.email.trim(),token:data.token.trim(),type:reset?'recovery':'email'});if(!result.session||!result.user?.email_confirmed_at)throw Error('Verification is incomplete. Request a fresh code.');if(reset){recovery=true;resetPassword();}else await signedIn();});
        document.getElementById('storeResend').onclick=event=>run(async()=>{const button=event.currentTarget;button.disabled=true;try{const address=document.getElementById('storeCodeEmail').value.trim();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address))throw Error('Enter a valid email address.');if(reset)await auth('resetPasswordForEmail',address,{redirectTo:redirect()});else await auth('resend',{type:'signup',email:address,options:{emailRedirectTo:redirect()}});verify(kind,address,'If the account needs this code, a new email will arrive shortly.',true);}finally{button.disabled=false;}});
    }
    function resetPassword(){if(!recovery)return;show('Choose a new password','<form><label for="storeNewPassword">New password</label><input id="storeNewPassword" name="password" type="password" minlength="8" maxlength="72" autocomplete="new-password" required><label for="storeNewConfirm">Confirm password</label><input id="storeNewConfirm" name="confirm" type="password" minlength="8" maxlength="72" autocomplete="new-password" required><button type="submit">Update password</button></form>');bind(async data=>{if(data.password!==data.confirm)throw Error('The passwords do not match.');if([...data.password].length<8)throw Error('Use at least 8 characters.');await auth('updateUser',{password:data.password});await auth('signOut',{scope:'global'});recovery=false;user=null;await refresh();accountPanel('login','Password updated. Sign in with your new password.');});}
    async function run(operation){try{await operation();}catch(e){show('Request could not be completed','<p role="alert">'+safe(e.message)+'</p>');}}
    window.remaining=id=>ready?(items.find(p=>p.id===id)?.remaining||0):0;
    window.usedStock=id=>items.find(p=>p.id===id)?.used||0;
    window.count=()=>{};
    const dailyLimitMessage = 'You have reached your daily reservation limit of 5 units. You may reserve again tomorrow.';
    function allowanceCard(allowance) {
        const reset = new Intl.DateTimeFormat('en-PH', {timeZone:'Asia/Manila', dateStyle:'medium', timeStyle:'short'}).format(new Date(allowance.reset_at));
        return '<section class="record account-record daily-allowance" aria-label="Daily reservation allowance"><strong>Daily reservation allowance: <span>' + safe(allowance.used) + '/' + safe(allowance.limit) + ' units used.</span></strong>' +
            '<p>' + safe(allowance.remaining) + (allowance.remaining === 1 ? ' unit' : ' units') + ' remaining</p>' +
            '<progress aria-label="Daily reservation units used" value="' + safe(allowance.used) + '" max="' + safe(allowance.limit) + '"></progress>' +
            '<p class="allowance-reset">Resets ' + safe(reset) + ' (Asia/Manila)</p>' +
            (allowance.remaining === 0 ? '<p role="status">' + dailyLimitMessage + '</p>' : '') + '</section>';
    }
    function reservationPenaltyCard(penalty) {
        if (!penalty || penalty.status === 'Active') return '';
        const ends = penalty.expires_at ? new Intl.DateTimeFormat('en-PH',{
            timeZone:'Asia/Manila',dateStyle:'medium',timeStyle:'short'
        }).format(new Date(penalty.expires_at)) : '';
        return '<section class="record account-record" role="status"><strong>Reservation status: '
            + safe(penalty.status) + '</strong><p>' + safe(penalty.reason || '')
            + '</p>' + (ends ? '<p>Restriction ends ' + safe(ends) + ' (Philippine time)</p>' : '') + '</section>';
    }
    window.reserve = async id => {
        if (!guard(() => reserve(id))) return;
        const product = items.find(item => item.id === id);
        const limit = Math.min(10, remaining(id));
        if (!ready || !product?.available || limit < 1) {
            show('Unavailable', '<p>This product is currently unavailable for reservations.</p>');
            return;
        }

        const accountId = user.id;
        let allowance, penalty, pickupWindow;
        try { [allowance, penalty, pickupWindow] = await Promise.all([rpc('abdel_reservation_allowance'),rpc('abdel_my_reservation_penalty'),rpc('abdel_pickup_window')]); }
        catch (error) { if (user?.id === accountId) show('Reserve ' + product.name, '<p role="alert">' + safe(error.message) + '</p>'); return; }
        if (user?.id !== accountId) return;

        if (['Temporarily Restricted','Suspended'].includes(penalty.status)) {
            show('Reservation unavailable',reservationPenaltyCard(penalty));
            return;
        }
        const {today,latest:latestDate,days} = pickupWindow;
        const latestLabel = new Intl.DateTimeFormat('en-PH',{dateStyle:'long',timeZone:'Asia/Manila'})
            .format(new Date(latestDate + 'T00:00:00+08:00'));
        const period = days === 3 ? 'three days' : days === 1 ? 'one day' : days + ' days';
        const warning = days === 0 ? 'Please note: You can only schedule your pickup for today.'
            : 'Please note: You can only schedule your pickup within ' + period +
              ' from today. Reservations beyond this period are not allowed.';
        const pickupNotice = '<p id="pickupWindowNotice"><strong>' + safe(warning) +
            '</strong><br>Latest pickup date: ' + safe(latestLabel) + ' (Philippine time)</p>';
        show('Reserve ' + product.name, allowanceCard(allowance) + reservationPenaltyCard(penalty) + '<p>Reserving as ' + safe(user.name) +
            '. Wait for approval before visiting the store. You can reserve up to five units per day across all products. Cancelled and rejected reservations still count. Uncollected reservations are automatically cancelled the next day.</p><form>' + variantOptions(product) + '<label for="reservationQuantity">Quantity</label><div class="reservation-quantity"><button type="button" class="secondary" data-quantity-step="-1" aria-label="Decrease quantity">−</button><input id="reservationQuantity" name="quantity" type="number" min="1" max="' +
            Math.min(limit, allowance.remaining) + '" value="1" required><button type="button" class="secondary" data-quantity-step="1" aria-label="Increase quantity">+</button></div>' + pickupNotice + '<label>Pickup date<input name="pickup" aria-describedby="pickupWindowNotice" type="date" min="' +
            today + '" max="' + latestDate + '" value="' + today +
            '" required></label><button type="submit"' + (allowance.remaining === 0 ? ' disabled' : '') + '>Submit reservation</button></form>');

        let selectedProduct = product;
        const form = content.querySelector('form');
        const quantity = form.elements.quantity;
        const steps = form.querySelectorAll('[data-quantity-step]');
        if (allowance.remaining === 0) {
            quantity.value = '';
            quantity.disabled = true;
            steps.forEach(button => button.disabled = true);
        }
        steps.forEach(button => button.addEventListener('click', () => {
            const value = quantity.valueAsNumber || 1;
            quantity.value = Math.max(1, Math.min(Number(quantity.max), value + Number(button.dataset.quantityStep)));
            quantity.dispatchEvent(new Event('input'));
        }));
        const colors = form.querySelectorAll('[data-variant-id]');
        const price = document.createElement('p');
        price.setAttribute('aria-live','polite');
        form.querySelector('button[type=submit]').before(price);
        function updatePrice() {
            if (!selectedProduct) {
                price.textContent = 'Select a color to see the price and available stock.';
                return;
            }
            const unitPrice = Number(selectedProduct.price);
            price.textContent = peso(unitPrice) + ' per unit · Total ' + peso(unitPrice * (quantity.valueAsNumber || 0));
        }
        quantity.addEventListener('input', () => {
            if (quantity.valueAsNumber > Number(quantity.max)) quantity.value = quantity.max;
            updatePrice();
        });
        function syncColor() {
            const options = reservationColors(product);
            selectedProduct = null;
            for (const radio of colors) {
                const option = options.find(item => Number(item.id) === Number(radio.value));
                const stock = option?.available ? remaining(option.id) : 0;
                radio.disabled = stock <= 0;
                if (radio.disabled) radio.checked = false;
                if (radio.checked) selectedProduct = option;
                const choice = radio.nextElementSibling;
                choice.querySelector('small').textContent = stock > 0 ? stock + ' available' : 'Unavailable';
                choice.querySelector('.color-sample').style.backgroundColor = swatchColor(productVariant(option));
            }
            const maximum = Math.min(allowance.remaining, selectedProduct ? remaining(selectedProduct.id) : 10);
            quantity.max = maximum;
            if (quantity.valueAsNumber > maximum) quantity.value = maximum;
            updatePrice();
        }
        if (colors.length) {
            colors.forEach(radio => radio.addEventListener('change',syncColor));
            form.addEventListener('stockchange',syncColor);
            syncColor();
        } else updatePrice();
        bind(async data => {
            if (!allowance.remaining) throw new Error(dailyLimitMessage);
            if (Number(data.quantity) > allowance.remaining) throw new Error('Quantity exceeds your remaining daily allowance.');
            if (colors.length) {
                const chosen = reservationColors(product).find(option => String(option.id) === data.colorSku);
                if (!chosen || chosen !== selectedProduct || !chosen.available ||
                    !Number.isInteger(Number(data.quantity)) || Number(data.quantity) < 1 ||
                    Number(data.quantity) > Math.min(10, remaining(chosen.id))) {
                    throw new Error('Choose an available color and a quantity within its stock.');
                }
            }
            if (!data.pickup || data.pickup < today || data.pickup > latestDate) throw new Error(warning);
            try { await rpc('abdel_reserve', {
                p_item: selectedProduct.id,
                p_quantity: Number(data.quantity),
                p_pickup: data.pickup,
                p_quoted_price: Number(selectedProduct.price)
            }); } catch (error) {
                const current = await rpc('abdel_reservation_allowance').catch(() => null);
                if (current && current.remaining !== allowance.remaining && user?.id === accountId && form.isConnected) {
                    await reserve(id);
                    return;
                }
                throw error;
            }
            await refresh();
            await showReservations();
        });
        refreshAtReset(allowance, form, accountId, () => reserve(id));
    };
    function refreshAtReset(allowance, view, accountId, reload) {
        const delay = new Date(allowance.reset_at).getTime() - Date.now();
        if (delay > 0 && delay < 86460000) {
            const timer = setTimeout(() => {
                if (dialog.open && view.isConnected && user?.id === accountId) reload();
            }, delay + 1000);
            dialog.addEventListener('close', () => clearTimeout(timer), {once:true});
        }
    }
    function reservationRows(rows, admin = false) {
        return rows.map(r => {
            const product = items.find(p => Number(p.id) === Number(r.item));
            const variant = productVariant(product);
            const active = ['Pending', 'Approved'].includes(r.status);
            return `<article class="record account-record">
                <div class="account-record-heading">
                    <strong>${safe(product?.name || r.productName || 'Product')}</strong>
                    <span class="status" data-reservation-status="${safe(r.status)}">${safe(r.status === 'Collected' ? 'Received' : r.status)}</span>
                </div>
                <p class="account-reference">Reference <span title="${safe(r.id)}">${safe(product?.sku || r.productName || 'Product')} | ${safe(String(r.id).slice(-8))}</span></p>
                <dl class="account-record-facts">
                    <div><dt>Pickup date</dt><dd>${safe(r.pickup)}</dd></div>
                    <div><dt>Quantity</dt><dd>${safe(r.quantity)}</dd></div>
                    ${variant ? `<div><dt>Color</dt><dd>${safe(variant)}</dd></div>` : ''}
                    <div class="submitted-at"><dt>Submitted</dt><dd>${safe(reservationSubmittedAt(r.created_at))}</dd></div>
                </dl>
                ${active && r.pickup ? '<p class="pickup-reminder">Collect on your pickup date. Uncollected reservations are automatically cancelled the next day.</p>' : ''}
                ${admin&&r.status==='Pending'?`<button data-reservation="${safe(r.id)}" data-status="Approved">Approve</button><button class="secondary" data-reservation="${safe(r.id)}" data-status="Rejected">Reject</button>`:''}
                ${admin&&r.status==='Approved'?`<button data-reservation="${safe(r.id)}" data-status="Collected">Mark collected</button>`:''}
                ${['Pending','Approved'].includes(r.status)?`<button class="secondary" data-reservation="${safe(r.id)}" data-status="Cancelled">Cancel reservation</button>`:''}
            </article>`;
        }).join('') || '<p>No reservations yet.</p>';
    }
    function reservationButtons(admin) {
        content.querySelectorAll('[data-reservation]').forEach(button => {
            button.onclick = () => {
                const id = button.dataset.reservation;
                const status = button.dataset.status;
                if (!admin && status === 'Cancelled') {
                    show('Cancel reservation', '<form><label for="cancelReason">Reason for cancelling</label><textarea id="cancelReason" name="reason" maxlength="500" rows="4" required></textarea><button type="submit">Confirm cancellation</button></form><button type="button" class="secondary" onclick="showReservations()">Keep reservation</button>');
                    bind(async data => {
                        const reason = data.reason.trim();
                        if (!reason) throw new Error('Please enter a cancellation reason.');
                        await rpc('abdel_cancel_reservation', { p_id: id, p_reason: reason });
                        await refresh();
                        await showReservations();
                    });
                    return;
                }
                return run(async () => {
                    await rpc('abdel_change_reservation', { p_id: id, p_status: status });
                    await refresh();
                    await (admin ? owner() : showReservations());
                });
            };
        });
    }
    window.showReservations = async () => {
        if (!guard(showReservations)) return;
        await run(async () => {
            const accountId = user.id;
            const [rows, allowance, penalty] = await Promise.all([
                rpc('abdel_reservations', {p_admin:false}),
                rpc('abdel_reservation_allowance'), rpc('abdel_my_reservation_penalty')
            ]);
            if (user?.id !== accountId) return;
            try { localStorage.setItem('abdel:reservations-viewed:' + accountId, String(rows.length)); } catch {}
            document.getElementById('count').textContent = '';
            show('My reservations', '<div id="reservationList">' + reservationPenaltyCard(penalty) + allowanceCard(allowance) +
                '<div class="reservation-views" role="group" aria-label="Reservation status">' +
                ['All', 'Pending', 'Approved', 'Received', 'Cancelled'].map(status =>
                    '<button type="button" class="secondary" data-reservation-view="' + status + '">' + status + '</button>'
                ).join('') + '</div><div id="customerReservationRows" aria-live="polite"></div></div>');
            const list = document.getElementById('customerReservationRows');
            refreshAtReset(allowance, list, accountId, showReservations);
            const buttons = content.querySelectorAll('[data-reservation-view]');
            function select(status) {
                buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.reservationView === status)));
                const filtered = status === 'All' ? rows : rows.filter(row => row.status === (status === 'Received' ? 'Collected' : status));
                list.innerHTML = filtered.length || status === 'All' ? reservationRows(filtered) :
                    '<p>No ' + status.toLowerCase() + ' reservations.</p>';
                reservationButtons(false);
            }
            buttons.forEach(button => button.onclick = () => select(button.dataset.reservationView));
            select('All');
        });
    };
    window.owner=async()=>{if(!canOpenAdmin())return;await run(async()=>{await rpc('abdel_reservations',{p_admin:true});location.href='admin.html#reservationSection';});};
    window.manageInventory=()=>owner();
    window.update=(id,status)=>run(async()=>{await rpc('abdel_change_reservation',{p_id:id,p_status:status});await refresh();await owner();});
    window.cancelReservation=id=>update(id,'Cancelled');
    function openInquiryInbox(subject = '') {
        show('Messages', '<div id="customerInquiryInbox"></div>');
        const host = document.getElementById('customerInquiryInbox');
        window.AbdelInquiryInbox.mount(host, {client, user, subject});
        dialog.addEventListener('close', () => window.AbdelInquiryInbox.close(host), {once:true});
    }
    window.inquiry=id=>{if(!guard(()=>inquiry(id)))return;const p=items.find(p=>p.id===id);if(window.AbdelInquiryInbox){openInquiryInbox(p?.name||'General question / phone repair');return;}show('Send an inquiry',`<form><label>Subject<input name="subject" value="${safe(p?.name||'General question / phone repair')}" maxlength="120" required></label><label>Question<textarea name="question" maxlength="1000"></textarea></label>${window.AbdelInquiryConversation.photoPicker}<button type="submit">Send inquiry</button></form>`);bind(async data=>{const photo=await window.AbdelInquiryConversation.photoData({get:name=>data[name]});if(!data.question.trim()&&!photo)throw Error('Enter a question or attach a photo.');await rpc('abdel_create_inquiry',{p_subject:data.subject,p_question:data.question,...(photo?{p_photo:photo}:{})});await showInquiries();});};
    window.showInquiries=async(message='')=>{
        if(!guard(showInquiries))return;if(window.AbdelInquiryInbox){openInquiryInbox();return;}const accountId=user.id;
        await run(async()=>{
            const rows=await rpc('abdel_inquiries',{p_admin:false});if(user?.id!==accountId)return;
            show('Messages',`${message?'<p class="auth-status" role="status">'+safe(message)+'</p>':''}<button id="refreshCustomerInquiries" class="secondary" type="button">Refresh conversation</button>${rows.map((q,index)=>`<article class="customer-enquiry account-record"><h3>${safe(q.subject)}</h3><p class="account-reference">Reference <span>${safe(q.id)}</span></p>${window.AbdelInquiryConversation.render(q)}<p class="customer-enquiry-status">${window.AbdelInquiryConversation.needsReply(q)?'Waiting for the store to reply.':'The store has replied. You can send a follow-up below.'}</p><form class="enquiry-composer" data-customer-inquiry="${safe(q.id)}"><label class="enquiry-sr-only" for="customerInquiryReply-${index}">Your reply</label><textarea id="customerInquiryReply-${index}" name="message" rows="3" maxlength="1000" placeholder="Type your follow-up question or reply…">${safe(inquiryDrafts.get(String(q.id))||'')}</textarea>${window.AbdelInquiryConversation.photoPicker}<p class="auth-error" role="alert" hidden></p><button type="submit">Send reply</button></form></article>`).join('')||'<p>No inquiries yet.</p>'}`);
            document.getElementById('refreshCustomerInquiries').onclick=()=>showInquiries();
            content.querySelectorAll('form[data-customer-inquiry]').forEach(form=>{
                const id=form.dataset.customerInquiry;
                form.elements.message.oninput=()=>inquiryDrafts.set(id,form.elements.message.value);
                form.onsubmit=async event=>{
                    event.preventDefault();if(inquiryReplyBusy)return;const body=form.elements.message.value.trim();const error=form.querySelector('.auth-error');error.hidden=true;
                    const attachments = new FormData(form);
                    inquiryReplyBusy=true;const buttons=[...content.querySelectorAll('button:not(:disabled)')];buttons.forEach(button=>button.disabled=true);inquiryDrafts.set(id,form.elements.message.value);
                    try{const photo=await window.AbdelInquiryConversation.photoData(attachments);if(!body&&!photo)throw Error('Enter a reply or attach a photo.');if(user?.id!==accountId)return;await rpc('abdel_customer_reply',{p_id:id,p_message:body,...(photo?{p_photo:photo}:{})});if(user?.id!==accountId)return;inquiryDrafts.delete(id);await showInquiries('Your reply was sent.');const updated=[...content.querySelectorAll('form[data-customer-inquiry]')].find(item=>item.dataset.customerInquiry===id);updated?.closest('article')?.scrollIntoView({block:'nearest'});}
                    catch(failure){if(user?.id===accountId){error.textContent=failure.message;error.hidden=false;}}
                    finally{inquiryReplyBusy=false;buttons.forEach(button=>button.disabled=false);}
                };
            });
        });
    };
    accountButton.onclick=()=>accountPanel();
    client.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'){user=null;inquiryDrafts.clear();inquiryDraftOwner=null;window.AbdelCustomerFeatures?.setState(null,client);accountButton.textContent='Sign in';if(dialog.open)dialog.close();}if(event==='PASSWORD_RECOVERY'){recovery=true;setTimeout(resetPassword,0);}else if(event!=='INITIAL_SESSION')setTimeout(()=>refresh().catch(e=>notice.textContent=e.message),0);});
    let catalogCheckPending = false;
    async function checkCatalogStock() {
        if (!ready || document.hidden || catalogCheckPending) return;
        catalogCheckPending = true;
        try {
            const catalog = await rpc('abdel_catalog');
            const stock = new Map(catalog.map(item => [item.id,item]));
            if (!isPreviousCatalog(catalog) && items.some(item => !stock.has(item.id))) {
                await refresh();
                return;
            }
            let changed = false;
            for (const item of items) {
                const current = stock.get(item.id);
                if (!current || (item.remaining === current.remaining && item.available === current.available)) continue;
                item.available = current.available;
                item.remaining = current.remaining;
                changed = true;
            }
            if (changed) {
                render();
                content.querySelector('.reservation-colors')?.form.dispatchEvent(new Event('stockchange'));
            }
        } catch {
            // The next visible-page check can retry a failed request.
        } finally {
            catalogCheckPending = false;
        }
    }
    document.addEventListener('visibilitychange',checkCatalogStock);
    setInterval(checkCatalogStock,15000);
    refresh().catch(e=>notice.textContent=e.message);
})();
