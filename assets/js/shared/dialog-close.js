(() => {
    const selector = '.dialog-head > button.close, .management-dialog-header > button, .sku-dialog-header > button, .inbox-viewer > button:first-child';
    const observed = new Set();
    const resize = new ResizeObserver(position);
    function position() {
        for (const dialog of observed) {
            const close = dialog.querySelector(selector);
            if (!close) continue;
            const bounds = dialog.getBoundingClientRect();
            const right = Math.min(window.innerWidth - 8, bounds.right + 8);
            const top = Math.max(8, bounds.top - 48);
            close.style.setProperty('--dialog-close-left', right - 44 + 'px');
            close.style.setProperty('--dialog-close-top', top + 'px');
            close.classList.add('dialog-corner-close');
        }
    }
    function sync() {
        for (const dialog of observed) {
            if (dialog.open && dialog.isConnected) continue;
            resize.unobserve(dialog);
            observed.delete(dialog);
        }
        for (const dialog of document.querySelectorAll('dialog[open]')) {
            if (observed.has(dialog) || !dialog.querySelector(selector)) continue;
            observed.add(dialog);
            resize.observe(dialog);
        }
        position();
    }
    new MutationObserver(sync).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open']});
    window.addEventListener('resize',position);
    sync();
})();