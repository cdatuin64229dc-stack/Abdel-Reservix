const reservationTimestamp = new Intl.DateTimeFormat('en-PH', {
    timeZone:'Asia/Manila', dateStyle:'medium', timeStyle:'medium'
});
function reservationSubmittedAt(value) {
    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) ? reservationTimestamp.format(timestamp) : 'Unavailable';
}
(() => {
    const el=id=>document.getElementById(id);
    const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const money=value=>new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'}).format(Number(value)||0);
    const pickup=value=>{if(!value)return 'Not set';const d=new Date(value+'T00:00:00');return Number.isNaN(d.getTime())?String(value):d.toLocaleDateString('en-PH',{month:'short',day:'numeric',year:'numeric'});};
    let client,user=null,reservations=[],inquiries=[],products=[],generation=0,changing=false,draftOwner=null,activeInquiry=null;
    const drafts=new Map();
    let initialSection=location.hash;
    function clearPrivate(keepDrafts=false){if(!keepDrafts)window.AbdelInquiryInbox?.close(el('inquiryRows'));el('reservationSection').querySelector('.reservation-review')?.remove();el('reservationSection').querySelector('.pickup-calendar')?.remove();window.AbdelAdminFeatures?.clear(keepDrafts);el('dashboardShell').hidden=true;el('reservationRows').replaceChildren();el('reservationNames').replaceChildren();el('inquiryNames').replaceChildren();el('inquiryArchiveView').querySelector('option[value=Archived]').textContent='Archived';if(!keepDrafts||!window.AbdelInquiryInbox)el('inquiryRows').replaceChildren();el('inquirySummary').textContent='';el('inquiryCount').textContent='';el('dashboardIdentity').textContent='';el('dashboardUpdated').textContent='';reservations=[];inquiries=[];products=[];if(!keepDrafts){drafts.clear();draftOwner=null;activeInquiry=null;}['statPending','statApproved','statCollected','statTotal'].forEach(id=>el(id).textContent='0');}
    function gate(message='',signedIn=false){clearPrivate();el('dashboardLoading').hidden=true;el('dashboardRetry').hidden=true;el('adminGate').hidden=false;el('gateMessage').textContent=message;el('gateMessage').hidden=!message;el('gateSignOut').hidden=!signedIn;el('dashboardLogin').hidden=signedIn;el('gateTitle').textContent=signedIn?'Admin access only':'Welcome back, admin.';}
    async function rpc(name,args={}){
        let request=client.rpc(name,args),timer;
        const readOnly=['abdel_bootstrap','abdel_reservations','abdel_inquiries','abdel_admin_data','abdel_notifications'].includes(name);
        try{
            if(readOnly){const controller=new AbortController();if(typeof request.abortSignal==='function')request=request.abortSignal(controller.signal);request=Promise.race([request,new Promise((resolve,reject)=>{timer=setTimeout(()=>{reject(new Error('The connection is taking too long. Check your internet connection, then try loading again. Your saved login has not been removed.'));controller.abort();},15000);})]);}
            const {data,error}=await request;if(error)throw new Error((error.message||'The request failed.').replace(/^[A-Z_]+:\s*/,''));return data;
        }finally{if(timer)clearTimeout(timer);}
    }
    function suggestNames(listId,names,term){
        const unique=new Map();
        if(term)for(const value of names){const name=String(value||'').trim(),key=name.toLowerCase();if(key.startsWith(term)&&!unique.has(key))unique.set(key,name);}
        el(listId).replaceChildren(...[...unique.values()].sort((a,b)=>a.localeCompare(b)).slice(0,10).map(name=>{const option=document.createElement('option');option.value=name;return option;}));
    }
    function render(){
        const term=el('reservationSearch').value.trim().toLowerCase(),status=el('reservationFilter').value;
        suggestNames('reservationNames',reservations.filter(r=>status==='All'||r.status===status).map(r=>r.customer),term);
        const productName=r=>products.find(p=>Number(p.id)===Number(r.item))?.name||r.productName||'Unknown product';
        const filtered=reservations.filter(r=>(status==='All'||r.status===status)&&[r.id,r.customer,r.email,r.phone,productName(r)].join(' ').toLowerCase().includes(term));
        for(const [id,status] of [['statPending','Pending'],['statApproved','Approved'],['statCollected','Collected']])el(id).textContent=reservations.filter(r=>r.status===status).length;
        el('statTotal').textContent=reservations.length;el('reservationCount').textContent=filtered.length+' of '+reservations.length+' reservations';
        el('reservationEmpty').hidden=filtered.length>0;el('reservationEmpty').querySelector('strong').textContent=reservations.length?'No matching reservations':'No reservations yet';
        el('reservationRows').innerHTML=filtered.map(r=>{
            const button=(label,status,secondary=false)=>`<button ${secondary?'class="secondary" ':''}data-id="${escape(r.id)}" data-status="${status}" ${changing?'disabled':''}>${label}</button>`;
            const actions=r.status==='Pending'?button('Approve','Approved')+button('Reject','Rejected',true):r.status==='Approved'?button('Collected','Collected')+button('Cancel','Cancelled',true):'<small>No action needed</small>';
            const statusClass=['Pending','Approved','Collected','Rejected','Cancelled'].includes(r.status)?r.status.toLowerCase():'';
            return `<tr><td><strong>${escape(r.customer||'Customer')}</strong><small>${escape(r.email)}</small><small>Phone: ${escape(r.phone || 'Unavailable')}</small></td><td><strong>${escape(productName(r))}</strong><small>Quantity: ${escape(r.quantity)}</small><small title="${escape(r.id)}">Ref ${escape(products.find(p=>Number(p.id)===Number(r.item))?.sku || productName(r))} | ${escape(String(r.id).slice(-8))}</small><small>Submitted: ${escape(reservationSubmittedAt(r.created_at))}</small></td><td>${escape(pickup(r.pickup))}${r.cancellation_reason ? "<small>Cancellation reason: " + escape(r.cancellation_reason) + "</small>" : ""}${["Pending", "Approved"].includes(r.status) && r.pickup ? "<small>Auto-cancels the next day if uncollected</small>" : ""}</td><td><strong>${escape(money(Number(r.unitPrice)*Number(r.quantity)))}</strong><small>Payment in store</small></td><td><span class="status ${statusClass}">${escape(r.status)}</span></td><td><div class="row-actions">${actions}</div></td></tr>`;
        }).join('');
    }
    function renderInquiries(){
        if (window.AbdelInquiryInbox && user?.role === 'owner') {
            el('enquirySection').classList.add('uses-inquiry-inbox');
            window.AbdelInquiryInbox.mount(el('inquiryRows'), {client, user, admin:true});
            return;
        }
        const needsReply=window.AbdelInquiryConversation.needsReply;
        const term=el('inquirySearch').value.trim().toLowerCase(),status=el('inquiryFilter').value,view=el('inquiryArchiveView').value;
        const lastActivity=q=>{const value=new Date(q.last_activity_at||q.messages?.at(-1)?.created_at||q.created_at||0).getTime();return Number.isFinite(value)?value:0;};
        const scope=inquiries.filter(q=>view==='All'||(view==='Archived'?!!q.archived_at:!q.archived_at)).sort((a,b)=>lastActivity(b)-lastActivity(a));
        el('inquiryArchiveView').querySelector('option[value=Archived]').textContent='Archived ('+inquiries.filter(q=>q.archived_at).length+')';
        suggestNames('inquiryNames',scope.filter(q=>status==='All'||(status==='Answered'?!needsReply(q):needsReply(q))).map(q=>q.name),term);
        const filtered=scope.filter(q=>(status==='All'||(status==='Answered'?!needsReply(q):needsReply(q)))&&[q.id,q.name,q.email,q.contact,q.subject,q.question,...(q.messages||[]).map(m=>m.body)].join(' ').toLowerCase().includes(term));
        el('inquirySummary').textContent=inquiries.filter(q=>!q.archived_at&&needsReply(q)).length+' awaiting reply';el('inquiryCount').textContent=filtered.length+' of '+scope.length+' '+(view==='All'?'':view.toLowerCase()+' ')+'enquiries';
        el('inquiryEmpty').hidden=filtered.length>0;el('inquiryEmpty').querySelector('strong').textContent=scope.length?'No matching enquiries':view==='Archived'?'No archived enquiries':'No active enquiries';
        el('inquiryRows').innerHTML=filtered.map((q,index)=>{
            const open=activeInquiry===String(q.id),preview=q.messages?.length?q.messages.at(-1).body:q.reply||q.question;
            return `<article class="inquiry-card inquiry-inbox-row ${open?'chat-open':''}"><div class="inquiry-row-heading"><div class="inquiry-customer"><strong>${escape(q.name||'Customer')}</strong><small>${escape(q.email)}</small><small>${escape(q.contact)}</small></div><div class="inquiry-subject"><strong>${escape(q.subject)}</strong><small class="inquiry-preview">${escape(preview)}</small>${lastActivity(q)?'<small>Last message: '+escape(new Date(lastActivity(q)).toLocaleString('en-PH',{dateStyle:'medium',timeStyle:'short'}))+'</small>':''}<small>Ref: ${escape(q.id)}</small></div><span class="status ${q.archived_at?'':needsReply(q)?'pending':'approved'}">${q.archived_at?'Archived':needsReply(q)?'Awaiting reply':'Answered'}</span><div class="inquiry-row-actions"><button class="${open?'secondary':''}" type="button" data-open-inquiry="${escape(q.id)}" aria-expanded="${open}" aria-controls="inquiryChat-${index}" ${changing?'disabled':''}>${open?'Close chat':'Open chat'}</button><button class="secondary" type="button" data-archive-inquiry="${escape(q.id)}" data-archive="${!q.archived_at}" aria-label="${q.archived_at?'Unarchive':'Archive'} enquiry from ${escape(q.name||'customer')}" ${changing?'disabled':''}>${q.archived_at?'Unarchive':'Archive'}</button></div></div><div id="inquiryChat-${index}" class="inquiry-chat-body" ${open?'':'hidden'}>${open?`<button class="secondary inquiry-refresh" type="button" data-refresh-inquiry ${changing?'disabled':''}>Refresh chat</button>${window.AbdelInquiryConversation.render(q,'admin')}<form data-inquiry="${escape(q.id)}"><label for="inquiryReply-${index}">Reply to ${escape(q.name||'customer')}</label><textarea id="inquiryReply-${index}" name="reply" maxlength="1000" rows="3" required ${changing?'disabled':''}>${escape(drafts.get(String(q.id))??'')}</textarea><div class="reply-footer"><small>Messages stay in this conversation.</small><button type="submit" ${changing?'disabled':''}>Send reply</button></div></form>`:''}</div></article>`;
        }).join('');
        el('inquiryRows').querySelectorAll('.inquiry-chat-body .inquiry-conversation').forEach(thread=>thread.scrollTop=thread.scrollHeight);
    }
    async function load(success='',feedback='reservation'){
        const current=++generation;clearPrivate(true);el('adminGate').hidden=true;el('dashboardLoading').hidden=false;el('dashboardRetry').hidden=true;
        try{
            const state=await rpc('abdel_bootstrap');if(current!==generation)return;user=state.user;
            if(!user||!user.verified||user.role!=='owner'){gate(user?'This account does not have verified store-owner access.':'Sign in with your store-owner account.',!!user);return;}
            if(draftOwner!==user.id){drafts.clear();draftOwner=user.id;}
            const [rows,questions,extra,alerts]=await Promise.all([rpc('abdel_reservations',{p_admin:true}),rpc('abdel_inquiries',{p_admin:true}),window.AbdelAdminFeatures?rpc('abdel_admin_data'):null,window.AbdelAdminFeatures?rpc('abdel_notifications',{p_admin:true}):null]);if(current!==generation)return;
            reservations=Array.isArray(rows)?rows:[];inquiries=Array.isArray(questions)?questions:[];products=state.products||[];el('dashboardIdentity').textContent='Signed in as '+user.name+' · '+user.email;
            el('dashboardUpdated').textContent='Updated '+new Date().toLocaleTimeString('en-PH',{hour:'2-digit',minute:'2-digit'});
            el('dashboardMessage').textContent=feedback==='reservation'?success:'';el('dashboardMessage').hidden=!success||feedback!=='reservation';el('inquiryMessage').textContent=feedback==='inquiry'?success:'';el('inquiryMessage').hidden=!success||feedback!=='inquiry';render();renderInquiries();window.AbdelAdminFeatures?.render(extra,alerts,{user,client,rpc,refresh:load,reservations,inquiries,products});el('dashboardLoading').hidden=true;el('adminGate').hidden=true;el('dashboardShell').hidden=false;
            window.renderPickupCalendar?.(el('reservationSection'), reservations, id => products.find(product => Number(product.id) === Number(id))?.name || 'Product');
            if(initialSection){
                const section=el(initialSection.slice(1));
                initialSection='';
                if(section&&el('dashboardShell').contains(section))section.scrollIntoView();
            }
        }catch(error){if(current===generation){gate(error.message,!!user);el('gateTitle').textContent='Unable to load dashboard';el('dashboardRetry').hidden=false;}}
    }
    el('dashboardEye').onclick=()=>{const input=el('dashboardPassword');const visible=input.type==='password';input.type=visible?'text':'password';el('dashboardEye').setAttribute('aria-pressed',String(visible));el('dashboardEye').setAttribute('aria-label',visible?'Hide password':'Show password');};
    el('dashboardLogin').onsubmit=async event=>{
        event.preventDefault();el('dashboardSubmit').disabled=true;el('dashboardPassword').type='password';el('dashboardEye').setAttribute('aria-pressed','false');el('dashboardEye').setAttribute('aria-label','Show password');
        try{const {error}=await client.auth.signInWithPassword({email:el('dashboardEmail').value.trim(),password:el('dashboardPassword').value});if(error)throw error;el('dashboardPassword').value='';await load();}
        catch(error){gate(error.message||'Sign-in failed.');}finally{el('dashboardSubmit').disabled=false;}
    };
    async function signOut(){++generation;gate('Signing out…');try{const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;user=null;el('dashboardPassword').value='';gate('You have signed out.');}catch(error){gate(error.message,!!user);}}
    el('dashboardSignOut').onclick=signOut;el('gateSignOut').onclick=signOut;el('dashboardRefresh').onclick=()=>load();
    el('dashboardRetry').onclick=()=>load();
    el('reservationSearch').addEventListener('input',render);el('reservationFilter').addEventListener('change',render);
    el('inquirySearch').addEventListener('input',renderInquiries);el('inquiryFilter').addEventListener('change',renderInquiries);
    el('inquiryArchiveView').addEventListener('change',renderInquiries);
    el('inquiryRows').addEventListener('input',event=>{const form=event.target.closest('form[data-inquiry]');if(form)drafts.set(form.dataset.inquiry,event.target.value);});
    el('inquiryRows').addEventListener('click',event=>{const button=event.target.closest('[data-open-inquiry]');if(!button)return;const id=button.dataset.openInquiry;activeInquiry=activeInquiry===id?null:id;renderInquiries();const current=[...el('inquiryRows').querySelectorAll('[data-open-inquiry]')].find(item=>item.dataset.openInquiry===id);if(activeInquiry)current?.closest('article')?.querySelector('textarea')?.focus({preventScroll:true});else current?.focus({preventScroll:true});});
    async function refreshInquiryList(){if(!user||user.role!=='owner'||changing)return;const current=generation,account=user.id;try{const rows=await rpc('abdel_inquiries',{p_admin:true});if(current!==generation||user?.id!==account)return;inquiries=Array.isArray(rows)?rows:[];renderInquiries();}catch{if(current===generation)await load();}}
    el('inquiryRows').addEventListener('click',async event=>{
        if(event.target.closest('[data-refresh-inquiry]')){await refreshInquiryList();return;}
        const button=event.target.closest('[data-archive-inquiry]');if(!button||changing)return;
        const id=button.dataset.archiveInquiry,archived=button.dataset.archive==='true';changing=true;render();renderInquiries();
        try{await rpc('abdel_archive_inquiry',{p_id:id,p_archived:archived});if(activeInquiry===id)activeInquiry=null;await load(archived?'Chat archived. Choose Archived to find it again.':'Chat moved back to Active.','inquiry');}
        catch(error){await load('Could not update archive: '+error.message,'inquiry');}finally{changing=false;if(!el('dashboardShell').hidden){render();renderInquiries();}}
    });
    el('inquiryRows').addEventListener('submit',async event=>{
        const form=event.target.closest('form[data-inquiry]');if(!form)return;event.preventDefault();if(changing)return;
        const reply=form.elements.reply.value.trim();if(!reply){el('inquiryMessage').textContent='Enter a reply before sending.';el('inquiryMessage').hidden=false;return;}
        const id=form.dataset.inquiry;drafts.set(id,form.elements.reply.value);changing=true;render();renderInquiries();
        try{await rpc('abdel_reply',{p_id:id,p_reply:reply});drafts.delete(id);await load('Your reply was saved. The customer can view it in My inquiries.','inquiry');}
        catch(error){await load('Could not save reply: '+error.message,'inquiry');}finally{changing=false;if(!el('dashboardShell').hidden){render();renderInquiries();}}
    });
    el('reservationSection').onclick=async event=>{
        const button=event.target.closest('button[data-id]');if(!button||changing)return;
        if(['Rejected','Cancelled'].includes(button.dataset.status)&&!confirm('Confirm '+button.dataset.status.toLowerCase()+' for this reservation?'))return;
        changing=true;render();
        try{await rpc('abdel_change_reservation',{p_id:button.dataset.id,p_status:button.dataset.status});await load('Reservation updated to '+button.dataset.status+'.');}
        catch(error){await load('Could not update: '+error.message);}finally{changing=false;if(!el('dashboardShell').hidden)render();}
    };
    const navigation=[...document.querySelectorAll('.dashboard-nav a')];
    const selectCategory=link=>navigation.forEach(item=>{item.classList.toggle('active',item===link);if(item===link)item.setAttribute('aria-current','location');else item.removeAttribute('aria-current');});
    navigation.forEach(link=>link.addEventListener('click',()=>selectCategory(link)));
    if('IntersectionObserver' in window){const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){const link=navigation.find(item=>item.hash==='#'+entry.target.id);if(link)selectCategory(link);}},{rootMargin:'-10% 0px -65% 0px'});navigation.forEach(link=>observer.observe(document.querySelector(link.hash)));}
    if(!window.supabase?.createClient){gate('The account library could not load. Refresh this page.');return;}
    client=window.supabase.createClient(SUPABASE_CONFIG.url,SUPABASE_CONFIG.publishableKey);
    client.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT'){++generation;user=null;gate('You have signed out.');}else if(event!=='INITIAL_SESSION')setTimeout(()=>load(),0);});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!changing)load();});
    setInterval(()=>{if(!window.AbdelInquiryInbox&&!document.hidden&&!activeInquiry&&!changing&&!el('dashboardShell').hidden)refreshInquiryList();},30000);
    load();
})();
