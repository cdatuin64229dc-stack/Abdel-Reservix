function setPasswordVisibility(input, button, visible) {
    input.type = visible ? 'text' : 'password';
    button.setAttribute('aria-pressed', String(visible));
    button.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
    button.title = visible ? 'Hide password' : 'Show password';
}

function enhancePasswordFields(root = document) {
    root.querySelectorAll('input[type="password"]').forEach(input => {
        if (input.closest('.password-field')) return;
        const wrapper = document.createElement('span');
        wrapper.className = 'password-field';
        input.spellcheck = false;
        input.setAttribute('autocapitalize', 'off');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'password-toggle';
        if (input.id) button.setAttribute('aria-controls', input.id);
        button.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/><path class="password-eye-slash" d="m3 3 18 18"/></svg>';
        setPasswordVisibility(input, button, false);
        button.addEventListener('click', () => setPasswordVisibility(input, button, input.type === 'password'));
        input.before(wrapper);
        wrapper.append(input, button);
    });
}

function hidePasswordFields(root) {
    root.querySelectorAll('.password-field').forEach(wrapper => {
        setPasswordVisibility(wrapper.querySelector('input'), wrapper.querySelector('.password-toggle'), false);
    });
}

document.addEventListener('reset', event => hidePasswordFields(event.target), true);
document.addEventListener('submit', event => hidePasswordFields(event.target), true);
document.addEventListener('close', event => { if (event.target instanceof HTMLDialogElement) hidePasswordFields(event.target); }, true);
enhancePasswordFields();
