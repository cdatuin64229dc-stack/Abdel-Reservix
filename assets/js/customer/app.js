const pageActions = {
    reservations: showReservations,
    account: accountPanel,
    inquiry,
    owner,
    inquiries: showInquiries,
    close: () => dialog.close()
};
document.addEventListener('click', event => {
    const button = event.target.closest('[data-action]');
    if (button && pageActions[button.dataset.action]) pageActions[button.dataset.action]();
});
renderProductHero();
document.getElementById('filters').innerHTML = ['All', 'Phones', 'Accessories', 'Audio', 'Lighting'].map(c => `<button onclick="selected=this.textContent;render()">${c}</button>`).join('');
document.getElementById('search').addEventListener('input', render);
render(); count();
api().catch(showConnectionStatus);
document.addEventListener('visibilitychange', () => { if (!document.hidden && accountState.ready) api().catch(() => {}); });
