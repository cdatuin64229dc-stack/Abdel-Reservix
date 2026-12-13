(() => {
    const image=p=>/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.(jpg|png|webp)$/.test(p?.image_path||'')?SUPABASE_CONFIG.url+'/storage/v1/object/public/abdel-product-images/'+p.image_path:'';
    function applyPhoto(container,p){const url=image(p);if(!container||!url)return;container.querySelectorAll('img.product-photo').forEach(node=>node.remove());[...container.childNodes].filter(n=>n.nodeType===Node.TEXT_NODE).forEach(n=>n.remove());const photo=document.createElement('img');photo.className='product-photo';photo.src=url;photo.alt=p.name;photo.loading='lazy';container.append(photo);}
    const priorRender=window.render;window.render=function(){priorRender();document.querySelectorAll('#products .card').forEach(card=>{const id=Number(card.querySelector('button')?.getAttribute('onclick')?.match(/\d+/)?.[0]);applyPhoto(card.querySelector('.image'),items.find(p=>p.id===id));});};
    const priorDetails=window.details;window.details=function(id){priorDetails(id);applyPhoto(content.querySelector('.image'),items.find(p=>p.id===id));};
})();
