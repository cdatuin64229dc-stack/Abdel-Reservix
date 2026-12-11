const pageActions = {
    'notifications': () => window.showNotifications(),
    'my-reservations': () => window.showReservations(),
    'ask-question': () => window.inquiry(),
    'owner-dashboard': () => window.owner(),
    'my-inquiries': () => window.showInquiries(),
    'close-dialog': button => button.closest('dialog')?.close()
};

document.addEventListener('click', event => {
    const button = event.target.closest('button[data-page-action]');
    if (button) pageActions[button.dataset.pageAction]?.(button);
});