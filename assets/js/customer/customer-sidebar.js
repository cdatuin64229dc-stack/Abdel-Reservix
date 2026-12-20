(() => {
    const help = document.querySelector('.store-help');
    if (help) {
        document.addEventListener('click', event => {
            if (!help.contains(event.target) || event.target.closest('a')) help.open = false;
        });
        document.addEventListener('focusin', event => {
            if (!help.contains(event.target)) help.open = false;
        });
        help.addEventListener('keydown', event => {
            if (event.key === 'Escape' && help.open) {
                help.open = false;
                help.querySelector('summary').focus();
            }
        });
    }

    const sidebar=document.querySelector('.customer-sidebar');
    const toggle=document.getElementById('customerMenuToggle');
    const links=[...sidebar.querySelectorAll('.customer-nav button,.customer-nav a')];
    const closeMenu=()=>{sidebar.classList.remove('menu-open');toggle.setAttribute('aria-expanded','false');};
    toggle.onclick=()=>{const open=sidebar.classList.toggle('menu-open');toggle.setAttribute('aria-expanded',String(open));};
    function activate(link){links.forEach(item=>{item.classList.toggle('active',item===link);if(item===link)item.setAttribute('aria-current','page');else item.removeAttribute('aria-current');});}
    sidebar.addEventListener('click',event=>{
        const link=event.target.closest('.customer-nav button,.customer-nav a');if(!link)return;
        activate(link);closeMenu();
        if(link.dataset.category){selected=link.dataset.category;render();document.getElementById('catalog').scrollIntoView({block:'start'});}
        else if(link.dataset.customerAction){const actions={reservations:()=>showReservations(),inquiries:()=>showInquiries(),notifications:()=>showNotifications(),account:()=>accountPanel()};actions[link.dataset.customerAction]?.();}
    });
    document.getElementById('filters').addEventListener('click',event=>{if(event.target.closest('button')){const active=links.find(link=>link.dataset.category===selected);if(active)activate(active);}});
    const accountButton=document.getElementById('storeAccountButton');
    const accountLabel=document.getElementById('customerAccountLabel');
    if (!accountButton || !accountLabel) return;
    const syncAccount=()=>accountLabel.textContent=accountButton.textContent==='My account'?'My account':'Sign in / Create account';
    new MutationObserver(syncAccount).observe(accountButton,{childList:true,characterData:true,subtree:true});syncAccount();
})();
