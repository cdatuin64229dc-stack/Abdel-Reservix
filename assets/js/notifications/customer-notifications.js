(() => {
    let user=null,client=null,notifications=[],loading=false;
    const safe=escapeHTML;
    const badge=document.getElementById('customerNotificationCount');
    async function rpc(name,args={}){const {data,error}=await client.rpc(name,args);if(error)throw new Error(error.message||'Unable to load notifications.');return data;}
    const notificationTime = new Intl.DateTimeFormat('en-PH', {
        dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila'
    });
    function updateBadge() {
        const unread = notifications.filter(n => !n.read_at).length;
        badge.textContent = unread ? String(unread) : '';
        badge.setAttribute('aria-label', unread + ' unread notifications');
        badge.closest('button')?.setAttribute('aria-label', 'Notifications, ' + unread + ' unread');
    }
    async function refreshNotifications(){if(!user||!client||loading)return;const account=user.id;loading=true;try{const rows=await rpc('abdel_notifications',{p_admin:false});if(user?.id!==account)return;notifications=Array.isArray(rows)?rows:[];updateBadge();}finally{loading=false;}}
    async function storeInfo(){if(!client)return;try{const info=await rpc('abdel_store_info');if(!info)return;let box=document.getElementById('storeContactInfo');if(!box){box=document.createElement('div');box.id='storeContactInfo';document.getElementById('shop-location-title')?.after(box);}box.replaceChildren();for(const text of [info.address,info.phone?'Contact: '+info.phone:'',info.hours?'Hours: '+info.hours:''])if(text){const p=document.createElement('p');p.textContent=text;box.append(p);}}catch{}}
    function showNotifications() {
        const unread = notifications.filter(n => !n.read_at).length;
        const rows = notifications.map(n => {
            const date = new Date(n.created_at);
            return `<article class="record account-record" data-unread="${!n.read_at}">
                <div class="account-record-heading">
                    <strong>${safe(n.title)}</strong>
                    <span class="status">${n.read_at ? 'Read' : 'Unread'}</span>
                </div>
                <p>${safe(n.message)}</p>
                ${Number.isFinite(date.getTime()) ? `<time datetime="${date.toISOString()}">${safe(notificationTime.format(date))}</time>` : ''}
            </article>`;
        }).join('');
        openDialog('Notifications', `
            <div class="notification-actions">
                <p>${unread ? unread + ' unread' : 'All caught up'}</p>
                ${unread ? '<button id="markNotificationsRead" type="button">Mark all as read</button>' : ''}
            </div>
            <p id="notificationError" role="status" hidden></p>
            ${rows || '<p>No notifications yet. Reservation updates and store replies will appear here.</p>'}`);
        const button=document.getElementById('markNotificationsRead');if(button)button.onclick=async()=>{button.disabled=true;try{await rpc('abdel_read_notification',{p_id:null});await refreshNotifications();if(user)showNotifications();}catch(error){const box=document.getElementById('notificationError');if(box){box.hidden=false;box.textContent=error.message;}}finally{button.disabled=false;}};
    }
    window.showNotifications=async()=>{if(!user){accountPanel();return;}try{await refreshNotifications();if(user)showNotifications();}catch(error){openDialog('Notifications','<p role="alert">'+safe(error.message)+'</p>');}};
    window.AbdelCustomerFeatures={setState(account,sdk){const changed=user?.id!==account?.id;user=account;client=sdk;if(changed){notifications=[];updateBadge();}storeInfo();if(user)refreshNotifications().catch(()=>{});}};
    setInterval(()=>{if(document.visibilityState==='visible'&&user)refreshNotifications().catch(()=>{});},30000);
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&user)refreshNotifications().catch(()=>{});});
    render();
})();
