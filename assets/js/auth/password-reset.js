let recoveryCodeBusy = false;

function showRecoveryCode(email = lastEmail, message = '') {
    openDialog('Verify password reset', `<p>Enter the 6-digit password-reset code sent to your email.</p><p class="info" role="status">${escapeHTML(message || 'Use the latest password-reset code. Signup codes cannot reset a password.')}</p><form id="recoveryCodeForm"><label for="recoveryEmail">Account email</label><input id="recoveryEmail" name="email" type="email" autocomplete="email" maxlength="254" value="${escapeHTML(email)}" required><label for="recoveryCode">Reset code</label><input id="recoveryCode" name="token" type="text" class="verification-code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" minlength="6" maxlength="6" required><button type="submit">Verify reset code</button></form><button id="resendRecoveryCode" type="button" class="secondary">Resend reset code</button><button type="button" class="account-text-button" onclick="accountPanel('forgot')">Back</button>`);
    const form = document.getElementById('recoveryCodeForm');
    const resend = document.getElementById('resendRecoveryCode');
    form.elements.token.addEventListener('input', () => { form.elements.token.value = form.elements.token.value.replace(/\D/g, '').slice(0, 6); });
    const perform = async operation => {
        if (recoveryCodeBusy) return;
        recoveryCodeBusy = true;
        resend.disabled = true;
        try { await formAction(form, operation); }
        finally { recoveryCodeBusy = false; resend.disabled = false; }
    };
    form.onsubmit = event => {
        event.preventDefault();
        perform(async () => {
            await api('verify-recovery', Object.fromEntries(new FormData(form)));
            showPasswordReset();
        });
    };
    resend.onclick = () => perform(async () => {
        const address = form.elements.email.value.trim();
        const result = await api('forgot', { email: address });
        lastEmail = address;
        showRecoveryCode(address, result.message);
    });
    form.elements.token.focus();
}

function showPasswordReset() {
    if (!recoveryMode || document.getElementById('resetPasswordForm')) return;
    openDialog('Choose a new password', `<p>Your email recovery has been verified. Choose a unique password with at least 8 characters.</p>
        <form id="resetPasswordForm"><label for="newPassword">New password</label><input id="newPassword" name="password" type="password" minlength="8" maxlength="72" autocomplete="new-password" required>
        <label for="confirmPassword">Confirm password</label><input id="confirmPassword" name="confirm" type="password" minlength="8" maxlength="72" autocomplete="new-password" required>
        <button type="submit">Update password</button></form>`);
    document.getElementById('resetPasswordForm').onsubmit = event => {
        event.preventDefault();
        formAction(event.target, async () => {
            const values = Object.fromEntries(new FormData(event.target));
            if (values.password !== values.confirm) throw new Error('The passwords do not match.');
            const result = await api('reset-password', { password: values.password });
            history.replaceState(null, '', location.pathname);
            openDialog('Password updated', `<p role="status">${escapeHTML(result.message)}</p><button onclick="accountPanel()">Sign in</button>`);
        });
    };
}
