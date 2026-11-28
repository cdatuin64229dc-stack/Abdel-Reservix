let storeSupabase = null;
let recoveryMode = false;

function authRedirect(recovery = false) {
    const url = new URL('inventory.html', location.href);
    if (recovery) url.searchParams.set('mode', 'recovery');
    return url.href;
}

function getStoreSupabase() {
    if (location.protocol === 'file:') throw new Error('Open this project with a local web server, such as VS Code Live Server. See SETUP.md.');
    if (!storeSupabase) {
        if (!window.supabase?.createClient) throw new Error('The Supabase client could not load. Refresh this page.');
        storeSupabase = window.supabase.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.publishableKey, {
            auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
            global: { headers: { 'X-Client-Info': 'abdel-inventory-web' } }
        });
        storeSupabase.auth.onAuthStateChange((event, session) => {
            if (event === 'PASSWORD_RECOVERY') recoveryMode = true;
            if (event === 'SIGNED_OUT') applyAccountState({ user: null, bookingCount: 0 });
            setTimeout(() => {
                if (recoveryMode && session) showPasswordReset();
                if (event !== 'INITIAL_SESSION') api().catch(showConnectionStatus);
            }, 0);
        });
    }
    return storeSupabase;
}

function supabaseFailure(error) {
    const code = error?.code || '';
    let message = error?.message || 'Supabase could not complete this request.';
    if (code === 'PGRST202' || code === '42P01' || message.includes('schema cache')) {
        message = 'Supabase is connected, but the store database is not installed yet. Run supabase/migrations/001_abdel.sql in the Supabase SQL Editor.';
    } else if (code === 'email_not_confirmed') {
        message = 'Verify the code from your email before signing in. Use Enter verification code or Resend code below.';
    } else if (code === 'otp_expired') {
        message = 'That code is incorrect, expired, or already used. Check the code or request a new one.';
    } else if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' || error?.status === 429) {
        message = 'Too many attempts. Please wait before trying again.';
    } else if (message.includes('Failed to fetch') || message.includes('NetworkError')) {
        message = 'Cannot reach Supabase. Check your internet connection and project settings.';
    }
    const result = new Error(message.replace(/^[A-Z_]+:\s*/, ''));
    result.code = code;
    return result;
}

function showConnectionStatus(error) {
    const notice = document.getElementById('appNotice');
    if (notice) { notice.textContent = error.message || 'Supabase is unavailable. Check SETUP.md.'; notice.hidden = false; }
    document.dispatchEvent?.(new CustomEvent('abdel:connection-error', { detail: error }));
}

async function storeRpc(name, params = {}) {
    const { data, error } = await getStoreSupabase().rpc(name, params);
    if (error) throw supabaseFailure(error);
    return data;
}
