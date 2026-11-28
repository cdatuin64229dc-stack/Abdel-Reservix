(() => {
    const safe=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const stamp=value=>{if(!value)return '';const date=new Date(value);return Number.isNaN(date.getTime())?'':date.toLocaleString('en-PH',{dateStyle:'medium',timeStyle:'short'});};
    const needsReply=q=>typeof q.needs_reply==='boolean'?q.needs_reply:Array.isArray(q.messages)&&q.messages.length?q.messages.at(-1).sender_role==='customer':!q.reply;
    const photoPicker = '<fieldset class="enquiry-photo-picker"><legend class="enquiry-sr-only">Attach one photo</legend><label><span aria-hidden="true">&#128247;</span><span class="enquiry-sr-only">Take photo</span><input type="file" name="cameraPhoto" accept="image/*" capture="environment"></label><label><span aria-hidden="true">&#128444;</span><span class="enquiry-sr-only">Choose from gallery</span><input type="file" name="galleryPhoto" accept="image/*"></label><output class="enquiry-file-name" aria-live="polite"></output></fieldset>';

    document.addEventListener('change', event => {
        const input = event.target;
        const picker = input.closest?.('.enquiry-photo-picker');
        if (!picker || input.type !== 'file') return;
        if (input.files.length) {
            for (const other of picker.querySelectorAll('input[type=file]')) {
                if (other !== input) other.value = '';
            }
        }
        const photo = [...picker.querySelectorAll('input[type=file]')].find(field => field.files.length)?.files[0];
        picker.querySelector('output').textContent = photo ? 'Attached: ' + photo.name : '';
    });

    async function photoData(formData) {
        const files = ['cameraPhoto', 'galleryPhoto'].map(name => formData.get(name)).filter(file => file?.size);
        if (!files.length) return null;
        if (files.length > 1) throw Error('Choose one photo using either Camera or Gallery.');
        const file = files[0];
        if (!file.type.startsWith('image/') || file.size > 15 * 1024 * 1024) {
            throw Error('Choose an image smaller than 15 MB.');
        }
        let bitmap;
        try { bitmap = await createImageBitmap(file); }
        catch { throw Error('This image could not be opened. Try a JPEG or PNG photo.'); }
        try {
            const canvas = document.createElement('canvas');
            const scale = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height));
            canvas.width = Math.max(1, Math.round(bitmap.width * scale));
            canvas.height = Math.max(1, Math.round(bitmap.height * scale));
            const context = canvas.getContext('2d');
            context.fillStyle = '#fff';
            context.fillRect(0, 0, canvas.width, canvas.height);
            context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            const image = canvas.toDataURL('image/jpeg', .7);
            if (image.length > 350000) throw Error('Choose a smaller photo.');
            return image;
        } finally { bitmap.close(); }
    }

    function renderPhoto(photo) {
        return typeof photo === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(photo)
            ? '<img src="' + photo + '" alt="Enquiry attachment" loading="lazy" style="display:block;max-width:100%;max-height:340px;object-fit:contain;border-radius:8px;margin-top:8px">'
            : '';
    }

    function render(q,audience='customer'){
        const customer=audience==='admin'?q.name||'Customer':'You';
        const messages=Array.isArray(q.messages)?q.messages:q.reply?[{body:q.reply,sender_role:'owner',legacy:true}]:[];
        const bubble=(label,body,time,store=false,photo=null)=>`<div class="conversation-message ${store?'from-store':'from-customer'}"><div class="conversation-meta"><strong>${safe(label)}</strong><small>${safe(time)}</small></div><p>${safe(body)}</p>${renderPhoto(photo)}</div>`;
        return '<div class="inquiry-conversation" aria-label="Enquiry conversation">'+bubble(customer,q.question,stamp(q.created_at),false,q.photo)+messages.map(m=>bubble(m.sender_role==='owner'?'Store':customer,m.body,m.legacy?'Previous store reply':stamp(m.created_at),m.sender_role==='owner',m.photo)).join('')+'</div>';
    }
    window.AbdelInquiryConversation={render,needsReply,photoPicker,photoData};
})();
