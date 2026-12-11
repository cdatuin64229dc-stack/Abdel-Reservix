let emailVerificationBusy = false;

function requireAccount(action, verified = true) {
    if (!accountState.user) {
        pendingAccountAction = action;
        accountPanel('login', 'Sign in or create a personal account to continue.'); return false;
    }
    if (verified && !accountState.user.verified) {
        pendingAccountAction = action; accountPanel('account', 'Verify your email to continue.'); return false;
    }
    return true;
}

function accountPanel(mode = 'login', notice = '') {
    const user = accountState.user;
    if (user) {
        openDialog('My account', `${notice ? `<p class="info">${escapeHTML(notice)}</p>` : ''}
            <div class="account-summary"><span class="account-avatar" aria-hidden="true">${escapeHTML(user.name.charAt(0).toUpperCase())}</span><div><strong>${escapeHTML(user.name)}</strong><p>${escapeHTML(user.email)}</p><span class="account-status ${user.verified ? 'is-verified' : ''}">${user.verified ? '✓ Email verified' : 'Email verification needed'}</span></div></div>
            <p>Mobile: ${escapeHTML(user.phone)}</p>
            ${!user.verified ? '<p class="info">Check your inbox and Spam folder for the verification code. Enter the code to verify your email.</p><div class="account-actions"><button onclick="showVerificationInbox()">Enter verification code</button><button class="secondary" onclick="resendVerification()">Resend code</button></div>' : '<p class="info">Your reservations and inquiries are private to your account and the store owner.</p>'}
            <p id="accountMessage" role="status" hidden></p>
            <div class="account-actions"><button class="secondary" onclick="showReservations()">My reservations</button><button class="secondary" onclick="showInquiries()">My inquiries</button>${user.role === 'owner' ? '<button onclick="owner()">Owner dashboard</button>' : ''}<button class="secondary" onclick="logoutAccount()">Sign out</button></div>`);
        return;
    }
    if (mode === 'forgot') {
        openDialog('Reset your password', `<p>Enter your account email to request a password-reset code.</p><form id="authForm"><label for="authEmail">Email address</label><input id="authEmail" name="email" type="email" maxlength="254" autocomplete="email" value="${escapeHTML(lastEmail)}" required><button type="submit">Send reset code</button></form><button class="account-text-button" onclick="accountPanel()">Back to sign in</button>`);
        document.getElementById('authForm').onsubmit = e => { e.preventDefault(); formAction(e.target, async () => {
            const email = new FormData(e.target).get('email').trim();
            const result = await api('forgot', { email });
            lastEmail = email;
            showRecoveryCode(email, result.message);
        }); };
        return;
    }
    const register = mode === 'register';
    openDialog(register ? 'Create your personal account' : 'Welcome back', `
        <div class="account-tabs"><button type="button" class="${register ? 'secondary' : ''}" onclick="accountPanel('login')" aria-pressed="${!register}">Sign in</button><button type="button" class="${register ? '' : 'secondary'}" onclick="accountPanel('register')" aria-pressed="${register}">Create account</button></div>
        ${notice ? `<p class="info">${escapeHTML(notice)}</p>` : ''}
        <p class="account-intro">${register ? 'Create an account, enter the code from your email, then reserve your items. Gmail addresses are welcome.' : 'Access your reservations and messages with your personal account.'}</p>
        <form id="authForm">
        ${register ? '<label for="authName">Full name</label><input id="authName" name="name" minlength="2" maxlength="80" autocomplete="name" required><label for="authPhone">Mobile number</label><input id="authPhone" name="phone" type="tel" minlength="7" maxlength="20" autocomplete="tel" required>' : ''}
        <label for="authEmail">Email address</label><input id="authEmail" name="email" type="email" maxlength="254" autocomplete="email" value="${escapeHTML(lastEmail)}" required>
        <label for="authPassword">Password</label><input id="authPassword" name="password" type="password" ${register ? 'minlength="8"' : ''} maxlength="72" autocomplete="${register ? 'new-password' : 'current-password'}" required>
        ${register ? '<p class="field-hint">Use a unique password with at least 8 characters.</p><label for="authConfirm">Confirm password</label><input id="authConfirm" name="confirm" type="password" minlength="8" maxlength="72" autocomplete="new-password" required><p class="field-hint">We save your name, email, and mobile number to manage your account and reservations. Only you and the store owner can view your records.</p>' : ''}
        <button type="submit">${register ? 'Create account & send code' : 'Sign in'}</button></form>
        ${!register ? '<button class="account-text-button" onclick="accountPanel(\'forgot\')">Forgot your password?</button><button class="account-text-button" onclick="showVerificationInbox()">Enter verification code</button><button class="account-text-button" onclick="resendVerification()">Resend code</button><p id="accountMessage" role="status" hidden></p>' : ''}`);
    document.getElementById('authForm').onsubmit = e => {
        e.preventDefault(); const data = Object.fromEntries(new FormData(e.target));
        formAction(e.target, async () => {
            if (register && data.password !== data.confirm) throw new Error('The passwords do not match.');
            lastEmail = data.email;
            const result = await api(register ? 'register' : 'login', data);
            if (register) showVerificationInbox(result.message);
            else if (accountState.user.verified && pendingAccountAction) { const next = pendingAccountAction; pendingAccountAction = null; await next(); }
            else accountPanel();
        });
    };
}

function showVerificationInbox(message = '', email = '') {
    email = email || accountState.user?.email || document.getElementById('authEmail')?.value.trim() || lastEmail;
    lastEmail = email;
    openDialog('Verify your email', `<p>Check your Gmail inbox or email app, including Spam, for your 6-digit verification code.</p>
        ${message ? `<p class="info" role="status">${escapeHTML(message)}</p>` : ''}
        <form id="verificationForm">
        <label for="verificationEmail">Account email</label><input id="verificationEmail" name="email" type="email" autocomplete="email" maxlength="254" value="${escapeHTML(email)}" required>
        <label for="verificationCode">Verification code</label><input id="verificationCode" class="verification-code" name="token" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" minlength="6" maxlength="6" placeholder="000000" aria-describedby="verificationHelp" required>
        <p id="verificationHelp" class="field-hint">Use the latest code sent to this email. Expired or used codes will not work.</p>
        <button type="submit">Verify email</button></form>
        <div class="account-actions"><button type="button" class="secondary" onclick="resendVerification()">Resend code</button><button type="button" class="secondary" onclick="accountPanel()">Back to sign in</button></div>
        <p id="accountMessage" role="status" hidden></p>`);
    const form = document.getElementById('verificationForm');
    form.elements.token.addEventListener('input', () => { form.elements.token.value = form.elements.token.value.replace(/\D/g, '').slice(0, 6); });
    form.onsubmit = async event => {
        event.preventDefault();
        if (emailVerificationBusy) return;
        emailVerificationBusy = true;
        try {
            await formAction(form, async () => {
                const values = Object.fromEntries(new FormData(form));
                lastEmail = values.email.trim();
                await api('verify-email', values);
                if (!accountState.user?.verified) throw new Error('Verification is not complete. Request a fresh code and try again.');
                if (pendingAccountAction) { const next = pendingAccountAction; pendingAccountAction = null; await next(); }
                else accountPanel('account', 'Your email is verified. You can now reserve items and send inquiries.');
            });
        } finally { emailVerificationBusy = false; }
    };
    form.elements.token.focus();
}

async function resendVerification() {
    let box = document.getElementById('accountMessage');
    if (!box) { box = document.createElement('p'); box.id = 'accountMessage'; box.setAttribute('role', 'status'); content.append(box); }
    if (emailVerificationBusy) { box.textContent = 'Please wait for the current request to finish.'; box.hidden = false; return; }
    const email = document.getElementById('verificationEmail')?.value.trim() || accountState.user?.email || document.getElementById('authEmail')?.value.trim() || lastEmail;
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { box.textContent = 'Enter your account email first.'; box.hidden = false; return; }
    const buttons = content.querySelectorAll('button'); buttons.forEach(button => button.disabled = true);
    emailVerificationBusy = true;
    try { const result = await api('resend', { email }); showVerificationInbox(result.message, email); }
    catch (error) { box.textContent = error.message; box.hidden = false; }
    finally { emailVerificationBusy = false; buttons.forEach(button => button.disabled = false); }
}

async function checkVerification() {
    await runAction(async () => {
        await api();
        if (accountState.user?.verified && pendingAccountAction) { const next = pendingAccountAction; pendingAccountAction = null; await next(); }
        else accountPanel('account', accountState.user?.verified ? 'Your email is verified.' : 'Your email is not verified yet. Enter the code from your inbox to continue.');
    });
}

async function logoutAccount() {
    await runAction(async () => { await api('logout', {}); pendingAccountAction = null; openDialog('Signed out', '<p>You have been signed out. Your reservations remain saved in your account.</p><button onclick="accountPanel()">Sign in again</button>'); });
}
