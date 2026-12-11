function applyAccountState(result) {
    if ('user' in result) accountState.user = result.user;
    if ('bookingCount' in result) accountState.bookingCount = result.bookingCount;
    if (result.products) {
        const previous = new Map(items.map(product => [product.id, product]));
        const catalog = result.products.filter(product => !product.archived)
            .map(product => ({ ...previous.get(product.id), ...product }));
        items.splice(0, items.length, ...catalog);
    }
    const accountButton = document.getElementById('accountButton');
    const ownerButton = document.getElementById('ownerButton');
    if (accountButton) accountButton.textContent = accountState.user ? 'My account' : 'Sign in';
    if (ownerButton) ownerButton.hidden = accountState.user?.role !== 'owner' || !accountState.user?.verified;
    if (document.getElementById('products')) { count(); render(); }
    document.dispatchEvent?.(new CustomEvent('abdel:state'));
}

async function api(action = 'bootstrap', data = null) {
    const client = getStoreSupabase();
    const result = {};
    const check = response => { if (response.error) throw supabaseFailure(response.error); return response.data; };
    const baseAction = action.split('&')[0];
    const admin = action.includes('admin=1');
    switch (baseAction) {
        case 'bootstrap': break;
        case 'register': {
            if (!accountState.ready) await storeRpc('abdel_bootstrap');
            if (typeof data.name !== 'string' || data.name.trim().length < 2 || data.name.trim().length > 80) throw new Error('Enter your full name.');
            if (!/^\+?[0-9() -]{7,20}$/.test(data.phone || '') || (data.phone.match(/\d/g) || []).length < 7) throw new Error('Enter a valid mobile number.');
            if (typeof data.password !== 'string' || [...data.password].length < 8) throw new Error('Use a password with at least 8 characters.');
            const registration = check(await client.auth.signUp({
                email: data.email.trim(), password: data.password,
                options: { emailRedirectTo: authRedirect(), data: { name: data.name.trim(), phone: data.phone.trim() } }
            }));
            if (registration.session) {
                await client.auth.signOut();
                throw new Error('Email confirmation is disabled. The owner must enable Confirm email in Supabase before accepting registrations.');
            }
            return { message: 'Check your inbox and Spam folder for your verification code. Existing customers can sign in or request a fresh code.' };
        }
        case 'verify-email': {
            const email = String(data.email || '').trim();
            const token = String(data.token || '').trim();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter your account email address.');
            if (!/^[0-9]{6}$/.test(token)) throw new Error('Enter the 6-digit code from your email.');
            const verified = check(await client.auth.verifyOtp({ email, token, type: 'email' }));
            if (!verified.user?.email_confirmed_at || !verified.session) throw new Error('Email could not be verified. Request a fresh code and try again.');
            break;
        }
        case 'login':
            check(await client.auth.signInWithPassword({ email: data.email.trim(), password: data.password }));
            break;
        case 'logout':
            check(await client.auth.signOut({ scope: 'local' }));
            recoveryMode = false;
            applyAccountState({ user: null, bookingCount: 0 });
            break;
        case 'resend':
            check(await client.auth.resend({ type: 'signup', email: data.email, options: { emailRedirectTo: authRedirect() } }));
            return { message: 'If this account needs verification, a fresh code will arrive shortly. Check your inbox and Spam folder.' };
        case 'forgot': {
            const email = String(data.email || '').trim();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter your account email address.');
            check(await client.auth.resetPasswordForEmail(email, { redirectTo: authRedirect(true) }));
            recoveryMode = false;
            return { message: 'If this account exists, a password-reset code has been requested. Check your inbox and Spam folder.' };
        }
        case 'verify-recovery': {
            const email = String(data.email || '').trim();
            const token = String(data.token || '').trim();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter your account email address.');
            if (!/^[0-9]{6}$/.test(token)) throw new Error('Enter the 6-digit reset code from your email.');
            const verified = check(await client.auth.verifyOtp({ email, token, type: 'recovery' }));
            if (!verified.session || !verified.user?.email_confirmed_at) throw new Error('Recovery could not be verified. Request a fresh reset code.');
            recoveryMode = true;
            pendingAccountAction = null;
            return { verified: true };
        }
        case 'reset-password':
            if (!recoveryMode) throw new Error('Verify your reset code or open the password-reset link from your email first.');
            if (typeof data.password !== 'string' || [...data.password].length < 8) throw new Error('Use at least 8 characters.');
            check(await client.auth.updateUser({ password: data.password }));
            check(await client.auth.signOut({ scope: 'global' }));
            recoveryMode = false;
            applyAccountState({ user: null, bookingCount: 0 });
            return { message: 'Password updated. Sign in with your new password.' };
        case 'reservations': result.rows = await storeRpc('abdel_reservations', { p_admin: admin }); break;
        case 'reserve':
            await storeRpc('abdel_reserve', { p_item: data.item, p_quantity: Number(data.quantity), p_pickup: data.pickup, p_quoted_price: Number(data.quotedPrice) }); break;
        case 'reservation-status':
            await storeRpc('abdel_change_reservation', { p_id: data.id, p_status: data.status }); break;
        case 'inventory': await storeRpc('abdel_save_inventory', { p_products: data.products }); break;
        case 'inquiry': await storeRpc('abdel_create_inquiry', { p_subject: data.subject, p_question: data.question }); break;
        case 'inquiries': result.rows = await storeRpc('abdel_inquiries', { p_admin: admin }); break;
        case 'reply': await storeRpc('abdel_reply', { p_id: data.id, p_reply: data.reply }); break;
        default: throw new Error('Unknown store request.');
    }
    const state = await storeRpc('abdel_bootstrap');
    applyAccountState(state);
    accountState.ready = true;
    const notice = document.getElementById('appNotice');
    if (notice) { notice.textContent = 'Verified accounts for reservations | Payment and pickup in store'; notice.hidden = false; }
    return { ...state, ...result };
}
