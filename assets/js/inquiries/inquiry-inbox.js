+(() => {
    const bucket = 'abdel-enquiry-photos';
    const node = (tag, text, className) => {
        const element = document.createElement(tag);
        if (text != null) element.textContent = text;
        if (className) element.className = className;
        return element;
    };
    const button = (text, action, label = text) => {
        const control = node('button', text);
        control.type = 'button';
        control.setAttribute('aria-label', label);
        control.onclick = action;
        return control;
    };
    const relative = value => {
        const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 60000));
        if (!minutes) return 'Now';
        if (minutes < 60) return minutes + 'm';
        if (minutes < 1440) return Math.floor(minutes / 60) + 'h';
        return Math.floor(minutes / 1440) + 'd';
    };
    const messageTime = new Intl.DateTimeFormat('en-PH', {timeStyle:'short', timeZone:'Asia/Manila'});
    const messageDay = new Intl.DateTimeFormat('en-PH', {dateStyle:'medium', timeZone:'Asia/Manila'});
    const mounted = new WeakMap();

    window.AbdelInquiryInbox = {
        close(host) { mounted.get(host)?.close(); },
        mount(host, {client, user, admin = false, subject = ''}) {
            const existing = mounted.get(host);
            if (existing?.userId === user.id && host.contains(existing.root)) {
                existing.reload();
                return;
            }
            existing?.close();
            const root = node('section', null, 'inbox');
            const list = node('div', null, 'inbox-list');
            const listRows = node('div', null, 'inbox-rows');
            const chat = node('div', null, 'inbox-chat');
            const header = node('div', null, 'inbox-header');
            const messages = node('div', null, 'inbox-messages');
            const typing = node('div', null, 'inbox-typing');
            const feedback = node('p', null, 'inbox-feedback');
            feedback.setAttribute('role','status');
            typing.setAttribute('role','status');
            messages.setAttribute('aria-label','Messages');
            messages.tabIndex = 0;
            const search = node('input');
            search.type = 'search';
            search.placeholder = 'Search conversations';
            search.setAttribute('aria-label','Search conversations');
            const archive = node('select');
            archive.setAttribute('aria-label','Conversations');
            for (const value of ['Active','Archived','All']) archive.append(node('option',value));
            const subjectInput = node('select');
            subjectInput.setAttribute('aria-label','Inquiry subject');
            const form = node('form', null, 'inbox-composer');
            const input = node('textarea');
            input.rows = 1;
            input.maxLength = 1000;
            input.placeholder = 'Aa';
            input.setAttribute('aria-label','Message');
            const send = node('button','➤','inbox-send');
            send.type = 'submit';
            send.setAttribute('aria-label','Send message');
            const preview = node('div', null, 'inbox-preview');
            preview.hidden = true;
            const viewer = node('dialog', null, 'inbox-viewer');
            viewer.append(button('Close image', () => viewer.close()));
            const fullImage = node('img');
            fullImage.alt = 'Inquiry attachment';
            viewer.append(fullImage);
            const fileInputs = [];
            let threads = [], states = [], products = [], selected = null, composing = false;
            let selectedPhoto = null, previewUrl = '', closed = false, sending = false, optionsOpen = false;
            let pendingThread = null;
            let loading = false, reloadAgain = false, refreshTimer, lastTyping = 0;
            let messageSignature = '', pendingAck = null, lastAck = '';
            const signed = new Map();
            const oppositeRole = admin ? 'customer' : 'owner';
            const myRole = admin ? 'owner' : 'customer';
            const rpc = async (name, args = {}) => {
                const result = await client.rpc(name,args);
                if (result.error) throw new Error(result.error.message);
                return result.data;
            };
            function describe(error) { feedback.textContent = error?.message || 'Something went wrong. Please try again.'; }
            const participant = thread => admin ? thread.name || 'Customer' : 'Abdel store';
            const threadMessages = thread => [{
                id: 'original',sender_role:'customer',body:thread.question,photo:thread.photo,
                attachment_path:thread.attachment_path,deleted_at:thread.deleted_at,can_delete:thread.can_delete,created_at:thread.created_at
            }, ...(thread.messages || [])];
            const receipts = (threadId, role) => states.filter(state => state.inquiry_id === threadId && state.sender_role === role);
            const online = threadId => receipts(threadId,oppositeRole).some(state => Date.parse(state.active_at) > Date.now()-25000);
            const later = (a,b) => Date.parse(a) > Date.parse(b || '1970-01-01');
            const unread = thread => {
                const seen = states.find(state => state.inquiry_id === thread.id && state.user_id === user.id)?.seen_at;
                return threadMessages(thread).filter(message => message.sender_role !== myRole && later(message.created_at,seen)).length;
            };
            const photoOnly = message => (message.photo || message.attachment_path) && message.body === 'Photo attached';

            function avatar(name, connected) {
                const icon = node('span', name.trim().charAt(0).toUpperCase() || 'A', 'inbox-avatar');
                icon.setAttribute('aria-hidden','true');
                if (connected) icon.classList.add('inbox-online');
                return icon;
            }

            function drawList() {
                const scroll = listRows.scrollTop;
                const term = search.value.trim().toLowerCase();
                const visible = threads.filter(thread =>
                    (!admin || archive.value === 'All' || (archive.value === 'Archived') === Boolean(thread.archived_at)) &&
                    [participant(thread),thread.subject,threadMessages(thread).at(-1).body].join(' ').toLowerCase().includes(term)
                ).sort((a,b) => Date.parse(b.last_activity_at || b.created_at) - Date.parse(a.last_activity_at || a.created_at));
                listRows.replaceChildren();
                if (!visible.length) listRows.append(node('p',term ? 'No matching conversations.' : 'No inquiries here yet.'));
                for (const thread of visible) {
                    const latest = threadMessages(thread).at(-1);
                    const count = unread(thread);
                    const row = button('', () => openThread(thread.id));
                    row.className = 'inbox-row';
                    row.setAttribute('aria-label',participant(thread) + ', ' + thread.subject + (count ? ', ' + count + ' unread' : ''));
                    if (count) row.classList.add('is-unread');
                    if (thread.id === selected) row.setAttribute('aria-current','true');
                    const copy = node('span',null,'inbox-row-copy');
                    copy.append(node('strong',participant(thread)),node('span',thread.subject,'inbox-subject'),
                        node('span',(latest.sender_role === myRole ? 'You: ' : '') + (photoOnly(latest) ? 'Sent a photo' : latest.body),'inbox-snippet'));
                    const meta = node('span',null,'inbox-row-meta');
                    meta.append(node('small',relative(latest.created_at)));
                    if (count) meta.append(node('strong',count,'inbox-unread'));
                    row.append(avatar(participant(thread),online(thread.id)),copy,meta);
                    listRows.append(row);
                }
                listRows.scrollTop = scroll;
            }

            async function openImage(message, image) {
                if (message.photo && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(message.photo)) {
                    image.src = message.photo;
                    return;
                }
                const path = message.attachment_path;
                if (!path) return;
                try {
                    let cached = signed.get(path);
                    if (!cached || cached.expires < Date.now()) {
                        const {data,error} = await client.storage.from(bucket).createSignedUrl(path,60);
                        if (error) throw error;
                        cached = {url:data.signedUrl,expires:Date.now()+50000};
                        signed.set(path,cached);
                    }
                    if (!closed) image.src = cached.url;
                } catch { image.alt = 'Photo unavailable'; }
            }

            function drawMessages(thread, force = false) {
                const rows = thread ? threadMessages(thread) : [];
                const other = thread ? receipts(thread.id,oppositeRole) : [];
                const signature = JSON.stringify([selected,rows.map(m => [m.id,m.body,m.attachment_path,m.deleted_at,m.can_delete]),other.map(r=>[r.delivered_at,r.seen_at])]);
                if (!force && messageSignature === signature) return;
                messageSignature = signature;
                const previousScroll = messages.scrollTop;
                const atBottom = messages.scrollHeight - previousScroll - messages.clientHeight < 80;
                messages.replaceChildren();
                if (!rows.length) messages.append(node('p','Send a message to start the conversation.'));
                let previousDay = '';
                for (const message of rows) {
                    const time = Date.parse(message.created_at);
                    const date = Number.isFinite(time) ? new Date(time) : null;
                    const day = date ? messageDay.format(date) : '';
                    if (day && day !== previousDay) messages.append(node('time', day, 'inbox-time'));
                    previousDay = day;
                    const sent = message.sender_role === myRole;
                    const bubble = node('div', null, 'inbox-bubble ' + (sent ? 'is-sent' : 'is-received'));
                    if (!photoOnly(message)) bubble.append(node('div',message.body));
                    if (message.photo || message.attachment_path) {
                        const image = node('img');
                        image.alt = 'Inquiry attachment';
                        const view = button('', async () => {
                            fullImage.removeAttribute('src');
                            await openImage(message,fullImage);
                            if (!closed && !viewer.open && fullImage.getAttribute('src')) viewer.showModal();
                        }, 'View photo full screen');
                        view.className = 'inbox-photo-button';
                        view.append(image);
                        bubble.append(view);
                        openImage(message,image);
                    }
                    if (message.deleted_at) bubble.classList.add('is-deleted');
                    if (message.can_delete && !message.deleted_at) {
                        const remove = button('Delete', async () => {
                            if (!window.confirm('Delete this message for everyone in the conversation?')) return;
                            remove.disabled = true;
                            try {
                                await rpc('abdel_chat_delete',{p_inquiry:thread.id,p_message:message.id === 'original' ? null : message.id});
                                if (!closed) await reload();
                            } catch (error) {
                                if (!closed) describe(error);
                            } finally { remove.disabled = false; }
                        }, 'Delete message');
                        remove.className = 'inbox-delete';
                        bubble.append(remove);
                    }
                    if (date) {
                        const sentAt = node('time', messageTime.format(date), 'message-time');
                        sentAt.dateTime = date.toISOString();
                        bubble.append(sentAt);
                    }
                    messages.append(bubble);
                }
                const latest = rows.at(-1);
                if (latest?.sender_role === myRole) {
                    const acknowledged = field => other.some(receipt => receipt[field] && Date.parse(receipt[field]) >= Date.parse(latest.created_at));
                    messages.append(node('small',acknowledged('seen_at') ? 'Seen' : acknowledged('delivered_at') ? 'Delivered' : 'Sent','inbox-receipt'));
                }
                messages.scrollTop = force || atBottom ? messages.scrollHeight : previousScroll;
            }

            function drawHeader() {
                const thread = threads.find(row => row.id === selected);
                const name = thread ? participant(thread) : 'Abdel store';
                const connected = thread && online(thread.id);
                const title = node('div',null,'inbox-chat-name');
                title.append(node('strong',name),node('small',thread ? (connected ? 'Online · ' : 'Offline · ') + thread.subject : 'New inquiry'));
                header.replaceChildren(button('←',back,'Back to conversations'),avatar(name,connected),title);
                if (admin && thread) {
                    const options = button('⋯',() => { optionsOpen = !optionsOpen; drawHeader(); },'Conversation options');
                    options.setAttribute('aria-expanded',String(optionsOpen));
                    header.append(options);
                    if (optionsOpen) {
                        const menu = node('div',null,'inbox-options');
                        menu.append(button(thread.archived_at ? 'Unarchive' : 'Archive', async () => {
                            try { await rpc('abdel_archive_inquiry',{p_id:thread.id,p_archived:!thread.archived_at}); back(); await reload(); }
                            catch (error) { describe(error); }
                        }),button(thread.replies_paused ? 'Allow customer replies' : 'Pause customer replies', async () => {
                            try { await rpc('abdel_chat_pause',{p_id:thread.id,p_pause:!thread.replies_paused}); optionsOpen=false; await reload(); }
                            catch (error) { describe(error); }
                        }));
                        header.append(menu);
                    }
                }
                const paused = thread?.replies_paused && !admin;
                input.disabled = Boolean(paused);
                send.disabled = sending || Boolean(paused);
                fileInputs.forEach(field => field.disabled = sending || Boolean(paused));
                const isTyping = selected && receipts(selected,oppositeRole).some(state => Date.parse(state.typing_until)>Date.now());
                typing.textContent = paused ? 'The store has paused replies in this conversation.' : isTyping ? name + ' is typing…' : '';
            }

            function removePhoto() {
                selectedPhoto = null;
                if (previewUrl) URL.revokeObjectURL(previewUrl);
                previewUrl = '';
                fileInputs.forEach(field => field.value = '');
                preview.replaceChildren();
                preview.hidden = true;
            }
            function attach(label, symbol, capture) {
                const control = node('label',symbol,'inbox-attach');
                const file = node('input');
                file.type = 'file';
                file.accept = 'image/jpeg,image/png,image/webp';
                file.setAttribute('aria-label',label);
                if (capture) file.setAttribute('capture','environment');
                file.onchange = () => {
                    const chosen = file.files[0];
                    if (!chosen) return;
                    if (!['image/jpeg','image/png','image/webp'].includes(chosen.type) || chosen.size > 5242880) {
                        file.value = '';
                        feedback.textContent = 'Choose a JPG, PNG, or WebP photo up to 5 MB.';
                        return;
                    }
                    removePhoto();
                    selectedPhoto = chosen;
                    previewUrl = URL.createObjectURL(chosen);
                    const image = node('img');
                    image.alt = 'Selected photo preview';
                    image.src = previewUrl;
                    preview.append(image,button('Remove photo', removePhoto));
                    preview.hidden = false;
                    feedback.textContent = '';
                };
                control.append(file);
                fileInputs.push(file);
                return control;
            }

            function acknowledge(id, seen, active, isTyping = false) {
                return rpc('abdel_chat_ack',{p_id:id,p_seen:seen,p_typing:isTyping,p_active:active});
            }
            function readSelected() {
                if (!selected || !threads.some(row => row.id === selected) || document.hidden || chat.hidden ||
                    messages.scrollHeight - messages.scrollTop - messages.clientHeight > 80) return;
                const id = selected;
                const key = id + ':' + threadMessages(threads.find(row => row.id === id)).at(-1).created_at;
                if (key === lastAck || key === pendingAck) return;
                pendingAck = key;
                acknowledge(id,true,false).then(() => {
                    lastAck = key;
                    queueReload();
                }).catch(()=>{}).finally(() => { if (pendingAck === key) pendingAck = null; });
            }
            messages.addEventListener('scroll', () => { if (!closed) readSelected(); });

            function openThread(id) {
                if (sending) return;
                const thread = threads.find(row => row.id === id);
                if (!thread) return;
                selected = id;
                lastTyping = 0;
                composing = false;
                optionsOpen = false;
                input.value = '';
                removePhoto();
                feedback.textContent = '';
                subjectInput.hidden = true;
                root.classList.add('has-chat');
                chat.hidden = false;
                drawHeader();
                drawMessages(thread,true);
                drawList();
                acknowledge(id,false,true).catch(()=>{});
                readSelected();
                input.focus({preventScroll:true});
            }

            function back() {
                if (sending) return;
                selected = null;
                composing = false;
                optionsOpen = false;
                input.value = '';
                removePhoto();
                chat.hidden = true;
                root.classList.remove('has-chat');
                drawList();
                search.focus({preventScroll:true});
            }

            function chooseSubject(preferred) {
                const previous = preferred || subjectInput.value;
                const subjects = ['General question / phone repair',...new Set(products.map(p=>p.name))];
                subjectInput.replaceChildren(...subjects.map(value => {
                    const label = value === 'General question / phone repair' ? 'Other / general questions' : value;
                    const option = node('option',label);
                    option.value = value;
                    return option;
                }));
                if (subjects.includes(previous)) subjectInput.value = previous;
            }
            function newThread(preferred = '') {
                if (sending) return;
                selected = null;
                composing = true;
                input.value = '';
                removePhoto();
                feedback.textContent = '';
                chooseSubject(preferred);
                subjectInput.hidden = false;
                chat.hidden = false;
                root.classList.add('has-chat');
                drawHeader();
                drawMessages(null,true);
                input.focus({preventScroll:true});
            }

            async function reload() {
                if (closed) return;
                if (!host.isConnected || !host.contains(root)) { close(); return; }
                if (loading) { reloadAgain = true; return; }
                loading = true;
                try {
                    const [rows,state,profile] = await Promise.all([
                        rpc('abdel_inquiries',{p_admin:admin}),
                        client.from('abdel_chat_state').select('inquiry_id,user_id,sender_role,delivered_at,seen_at,active_at,typing_until'),
                        !admin && !products.length ? rpc('abdel_bootstrap') : null
                    ]);
                    if (state.error) throw state.error;
                    if (closed) return;
                    threads = Array.isArray(rows) ? rows : [];
                    states = state.data || [];
                    if (pendingThread && threads.some(row => row.id === pendingThread)) {
                        openThread(pendingThread);
                        pendingThread = null;
                    }
                    if (profile) { products = profile.products || []; if (composing) chooseSubject(subject); }
                    drawList();
                    const thread = threads.find(row => row.id === selected);
                    if (selected && !thread && !sending) back();
                    if (thread) { drawHeader(); drawMessages(thread); readSelected(); }
                    if (!document.hidden && (!host.closest('dialog') || host.closest('dialog').open)) {
                        for (const row of threads) {
                            const received = threadMessages(row).filter(message=>message.sender_role!==myRole).at(-1);
                            const own = states.find(state=>state.inquiry_id===row.id && state.user_id===user.id);
                            if (received && later(received.created_at,own?.delivered_at)) acknowledge(row.id,false,false).catch(()=>{});
                        }
                    }
                } catch(error) { if (!closed) describe(error); }
                finally {
                    loading = false;
                    if (reloadAgain) { reloadAgain = false; queueReload(); }
                }
            }

            function queueReload() {
                if (closed) return;
                clearTimeout(refreshTimer);
                refreshTimer = setTimeout(reload,140);
            }

            async function upload(file) {
                const bitmap = await createImageBitmap(file);
                let blob;
                try {
                    const canvas = document.createElement('canvas');
                    const scale = Math.min(1,1400/Math.max(bitmap.width,bitmap.height));
                    canvas.width = Math.max(1,Math.round(bitmap.width*scale));
                    canvas.height = Math.max(1,Math.round(bitmap.height*scale));
                    const context = canvas.getContext('2d');
                    context.fillStyle = '#fff';
                    context.fillRect(0,0,canvas.width,canvas.height);
                    context.drawImage(bitmap,0,0,canvas.width,canvas.height);
                    blob = await new Promise(resolve => canvas.toBlob(resolve,'image/jpeg',.8));
                } finally { bitmap.close(); }
                if (!blob || blob.size > 5242880) throw new Error('This image could not be prepared. Choose a smaller photo.');
                if (closed) throw new Error('Conversation closed.');
                const bytes = crypto.getRandomValues(new Uint8Array(18));
                const filename = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
                const path = user.id + '/' + filename + '.jpg';
                const {error} = await client.storage.from(bucket).upload(path,blob,{contentType:'image/jpeg',upsert:false});
                if (error) throw error;
                return path;
            }

            form.onsubmit = async event => {
                event.preventDefault();
                if (sending || input.disabled || (!selected && !composing)) return;
                const body = input.value.trim();
                if (!body && !selectedPhoto) { feedback.textContent = 'Type a message or attach a photo.'; return; }
                sending = true;
                drawHeader();
                feedback.textContent = 'Sending…';
                const threadId = selected;
                try {
                    const attachment = selectedPhoto ? await upload(selectedPhoto) : null;
                    if (closed) return;
                    const id = await rpc('abdel_chat_send',{p_id:threadId,p_subject:threadId ? null : subjectInput.value,p_body:body,p_attachment:attachment});
                    if (closed) return;
                    input.value = '';
                    removePhoto();
                    feedback.textContent = '';
                    sending = false;
                    if (!threadId) pendingThread = id;
                    await reload();
                    if (closed) return;
                    if (!threadId) return;
                    else if (threadId && selected === threadId) messages.scrollTop = messages.scrollHeight;
                } catch(error) { if (!closed) describe(error); }
                finally { sending = false; if (!closed) drawHeader(); }
            };
            input.addEventListener('input', () => {
                if (selected && input.value.trim() && Date.now()-lastTyping > 1200) {
                    lastTyping = Date.now();
                    acknowledge(selected,true,true,true).catch(()=>{});
                }
            });

            const tools = node('div', null, 'inbox-tools');
            tools.append(search);
            if (admin) tools.append(archive);
            else tools.append(button('New inquiry', () => newThread()));
            search.oninput = archive.onchange = drawList;
            list.append(node('h2','Conversations'),tools,listRows);
            form.append(attach('Take photo','📷',true),attach('Choose from gallery','▧',false),input,send);
            chat.append(header,subjectInput,messages,typing,preview,form);
            chat.hidden = true;
            root.append(list,chat,feedback,viewer);
            host.replaceChildren(root);

            const channel = client.channel('abdel-inquiry-' + Math.random().toString(36).slice(2));
            for (const table of ['abdel_inquiries','abdel_inquiry_messages','abdel_chat_state']) {
                channel.on('postgres_changes',{event:'*',schema:'public',table},queueReload);
            }
            channel.subscribe(queueReload);
            const timer = setInterval(() => {
                if (!host.isConnected || !host.contains(root) || (host.closest('dialog') && !host.closest('dialog').open)) { close(); return; }
                if (document.hidden) return;
                if (selected) acknowledge(selected,false,true,Date.now()-lastTyping<5000).catch(()=>{});
                reload();
            },10000);
            const clock = setInterval(() => {
                if (!closed && selected && !optionsOpen && !header.contains(document.activeElement)) drawHeader();
            },1000);
            function close() {
                if (closed) return;
                closed = true;
                clearInterval(timer);
                clearInterval(clock);
                clearTimeout(refreshTimer);
                removePhoto();
                signed.clear();
                client.removeChannel(channel);
                root.remove();
                mounted.delete(host);
            }
            mounted.set(host,{root,userId:user.id,reload,close});
            if (subject && !admin) newThread(subject);
            reload();
        }
    };
})();
