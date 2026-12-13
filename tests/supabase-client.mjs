// Isolated SDK-adapter checks. Never signs up users or sends real email.
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
let checks = 0;
const check = (condition, message) => { if (!condition) throw new Error(message); checks++; };
const calls = [];
const scheduled = [];
const nodes = new Map();
let listener, schemaMissing = false, confirmationDisabled = false, signInError = null, verificationError = null, incompleteVerification = false;
const fixture = { id: 'customer-id', name: 'Customer', phone: '09000000000', email: 'customer@example.test', role: 'customer', verified: true };
let user = null;
const client = {
    auth: {
        onAuthStateChange(callback) { listener = callback; return { data: { subscription: { unsubscribe() {} } } }; },
        async signUp(payload) { calls.push(['signUp', payload]); return { data: { session: confirmationDisabled ? {} : null }, error: null }; },
        async signInWithPassword(payload) { calls.push(['signIn', payload]); if (signInError) return { error: signInError }; user = fixture; return { data: { user }, error: null }; },
        async signOut(payload) { calls.push(['signOut', payload]); user = null; return { error: null }; },
        async resend(payload) { calls.push(['resend', payload]); return { error: null }; },
        async verifyOtp(payload) {
            calls.push(['verifyOtp', payload]);
            if (verificationError) return { error: verificationError };
            if (incompleteVerification) return { data: { user: null, session: null }, error: null };
            user = fixture;
            return { data: { user: { ...fixture, email_confirmed_at: '2026-11-17T00:00:00Z' }, session: { access_token: 'test-only' } }, error: null };
        },
        async resetPasswordForEmail(email, options) { calls.push(['forgot', { email, options }]); return { error: null }; },
        async updateUser(payload) { calls.push(['updateUser', payload]); return { data: { user }, error: null }; }
    },
    async rpc(name, params) {
        calls.push([name, params]);
        if (schemaMissing) return { error: { code: 'PGRST202', message: 'Missing function in schema cache' } };
        if (name === 'abdel_bootstrap') return { data: { user, products: [{ id: 1, price: 850, stock: 10, remaining: 10, used: 0 }], bookingCount: user ? 1 : 0 } };
        if (name === 'abdel_reservations' || name === 'abdel_inquiries') return { data: [] };
        return { data: null };
    }
};
const context = vm.createContext({
    URL, console,
    location: { protocol: 'http:', href: 'http://127.0.0.1:5500/inventory.html' },
    setTimeout(callback) { scheduled.push(callback); },
    window: { supabase: { createClient(url, key, options) { calls.push(['createClient', { url, key, options }]); return client; } } },
    document: { getElementById(id) { if (!nodes.has(id)) nodes.set(id, { textContent: '', hidden: false }); return nodes.get(id); } },
    count() {}, render() {}, showPasswordReset() { calls.push(['showPasswordReset']); }
});
vm.runInContext('const items=[{id:1}];const accountState={user:null,ready:false,bookingCount:0};', context);
for (const filename of ['supabase-config.js', 'supabase-client.js', 'api.js']) vm.runInContext(await readFile(new URL('../assets/js/supabase/' + filename, import.meta.url), 'utf8'), context, { filename });
const run = code => vm.runInContext(code, context);
async function rejected(code, pattern) {
    try { await run(code); } catch (error) { check(pattern.test(error.message), error.message); return; }
    throw new Error('Expected rejection: ' + code);
}
const registration = { name: 'Customer', phone: '09000000000', email: 'customer@example.test', password: 'Abcd123!', role: 'owner', verified: true };
schemaMissing = true;
await rejected('api()', /SQL Editor/);
await rejected('api("register",' + JSON.stringify(registration) + ')', /SQL Editor/);
check(!calls.some(call => call[0] === 'signUp'), 'Signup created an orphan account before migration.');
schemaMissing = false;
await run('api()');
check(run('accountState.ready'), 'Bootstrap did not mark connection ready.');
check(nodes.get('ownerButton').hidden, 'Anonymous owner control visible.');
check(calls.filter(call => call[0] === 'createClient').length === 1, 'Multiple SDK clients were created.');
await run('api("register",' + JSON.stringify(registration) + ')');
const signup = calls.find(call => call[0] === 'signUp')[1];
check(signup.password === registration.password && signup.password.length === 8, 'Signup must accept an eight-character password.');
check(signup.options.data.name === 'Customer' && signup.options.data.phone === '09000000000', 'Profile metadata missing.');
check(!('role' in signup.options.data) && !('verified' in signup.options.data), 'Privileged signup metadata leaked.');
check(signup.options.emailRedirectTo === 'http://127.0.0.1:5500/inventory.html', 'Confirmation redirect is incorrect.');
confirmationDisabled = true;
await rejected('api("register",' + JSON.stringify(registration) + ')', /Confirm email/);
check(calls.some(call => call[0] === 'signOut'), 'Autoconfirm configuration error did not sign out.');
confirmationDisabled = false;
const signupCalls = calls.filter(call => call[0] === 'signUp').length;
await rejected('api("register",' + JSON.stringify({ ...registration, password: 'Abcd12!' }) + ')', /8 characters/);
check(calls.filter(call => call[0] === 'signUp').length === signupCalls, 'Short passwords must not reach signup.');
signInError = { code: 'email_not_confirmed', message: 'Email not confirmed' };
await rejected('api("login",{email:"customer@example.test",password:"Correct-Horse-12345"})', /code from your email/);
signInError = null;
await rejected('api("verify-email",{email:"customer@example.test",token:"12345"})', /6-digit/);
await rejected('api("verify-email",{email:"customer@example.test",token:"abc123"})', /6-digit/);
await rejected('api("verify-email",{email:"invalid",token:"012345"})', /email address/);
check(!calls.some(call => call[0] === 'verifyOtp'), 'Malformed codes should not call the verification service.');
verificationError = { code: 'otp_expired', message: 'Token has expired or is invalid' };
await rejected('api("verify-email",{email:"customer@example.test",token:"000000"})', /incorrect, expired, or already used/);
check(run('accountState.user') === null, 'A rejected code signed in the customer.');
verificationError = null;
incompleteVerification = true;
await rejected('api("verify-email",{email:"customer@example.test",token:"012345"})', /could not be verified/);
incompleteVerification = false;
await run('api("verify-email",{email:"customer@example.test",token:" 012345 "})');
const verification = calls.filter(call => call[0] === 'verifyOtp').at(-1)[1];
check(verification.token === '012345' && verification.type === 'email' && verification.email === 'customer@example.test', 'Verification must preserve leading zeroes and use Supabase email OTP.');
check(run('accountState.user.verified'), 'Code verification did not load the server-verified profile.');
await run('api("logout",{})');
await run('api("login",{email:"customer@example.test",password:"Correct-Horse-12345"})');
check(run('accountState.user.verified'), 'Signed-in state did not come from the database.');
check(nodes.get('ownerButton').hidden, 'Customer owner control visible.');
await run('api("resend",{email:"customer@example.test"})');
check(calls.find(call => call[0] === 'resend')[1].type === 'signup', 'Resend uses the wrong email type.');
await run('api("forgot",{email:"customer@example.test"})');
check(calls.find(call => call[0] === 'forgot')[1].options.redirectTo.endsWith('?mode=recovery'), 'Recovery redirect missing.');
await run('api("reserve",{item:1,quantity:"2",pickup:"2026-12-01",quotedPrice:850,customer:"Fake name"})');
const reservation = calls.find(call => call[0] === 'abdel_reserve')[1];
check(reservation.p_quantity === 2 && reservation.p_quoted_price === 850 && !('customer' in reservation), 'Reservation adapter trusts client identity.');
await run('api("reservations&admin=1")');
check(calls.find(call => call[0] === 'abdel_reservations')[1].p_admin === true, 'Owner flag not forwarded for database enforcement.');
await run('api("inventory",{products:[]})');
check(calls.some(call => call[0] === 'abdel_save_inventory'), 'Inventory RPC missing.');
await run('api("reservation-status",{id:"AD-1",status:"Cancelled"})');
check(calls.some(call => call[0] === 'abdel_change_reservation'), 'Status RPC missing.');
await run('api("inquiry",{subject:"Bluetooth Speaker",question:"Question"})');
await run('api("inquiries")');
await run('api("reply",{id:"IQ-1",reply:"Reply"})');
check(calls.some(call => call[0] === 'abdel_create_inquiry') && calls.some(call => call[0] === 'abdel_reply'), 'Inquiry adapter missing.');
await rejected('api("reset-password",{password:"New-Correct-Password-123"})', /reset link/);
await rejected('api("verify-recovery",{email:"customer@example.test",token:"12345"})', /6-digit/);
await rejected('api("verify-recovery",{email:"invalid",token:"012345"})', /email address/);
verificationError = { code: 'otp_expired', message: 'Invalid token' };
await rejected('api("verify-recovery",{email:"customer@example.test",token:"000000"})', /incorrect, expired, or already used/);
verificationError = null;
check(!run('recoveryMode'), 'A rejected recovery code authorized a password change.');
incompleteVerification = true;
await rejected('api("verify-recovery",{email:"customer@example.test",token:"012345"})', /Recovery could not be verified/);
incompleteVerification = false;
await run('api("verify-recovery",{email:"customer@example.test",token:" 012345 "})');
check(run('recoveryMode'), 'A valid recovery code did not authorize password reset.');
check(calls.filter(call => call[0] === 'verifyOtp').at(-1)[1].type === 'recovery', 'Reset verification must use the recovery token type.');
check(listener('PASSWORD_RECOVERY', { user: fixture }) === undefined, 'Auth callback must be synchronous.');
check(run('recoveryMode') === true, 'Recovery event was lost.');
scheduled.splice(0).forEach(callback => callback());
check(calls.some(call => call[0] === 'showPasswordReset'), 'Password recovery form not triggered.');
await rejected('api("reset-password",{password:"Abcd12!"})', /8 characters/);
check(!calls.some(call => call[0] === 'updateUser'), 'Short passwords must not reach password update.');
await run('api("reset-password",{password:"Abcd123!"})');
check(calls.some(call => call[0] === 'updateUser' && call[1].password === 'Abcd123!'), 'An eight-character reset password must reach Supabase.');
check(calls.some(call => call[0] === 'signOut' && call[1]?.scope === 'global'), 'Password reset must request global sign-out.');
check(run('accountState.user') === null && !run('recoveryMode'), 'Reset state not cleared.');
await run('api("logout",{})');
check(calls.some(call => call[0] === 'signOut' && call[1]?.scope === 'local'), 'Regular sign-out should be local.');
context.location.protocol = 'file:';
await rejected('api()', /web server/);
console.log('Passed ' + checks + ' Supabase client checks: setup gating, signup, verification, redirects, role stripping, RPC mapping, Auth events, and password recovery.');
