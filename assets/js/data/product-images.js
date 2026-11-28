const productImages = {
    "1":  "assets/images/products/bluetooth-speaker.jpg",
    "2":  "assets/images/products/solar-light-bulb.jpg",
    "3":  "assets/images/products/rechargeable-flashlight.jpg",
    "4":  "assets/images/products/phone-accessories.jpg",
    "5":  "assets/images/products/mobile-phone.jpg",
    "6":  "assets/images/products/am-fm-radio.jpg",
    "7":  "assets/images/products/rechargeable-headlight.jpg",
    "8":  "assets/images/products/diving-light.jpg",
    "9": "assets/images/products/usb-charging-cable.jpg",
    "10": "assets/images/products/usb-wall-charger.jpg",
    "11": "assets/images/products/wired-earphones.jpg",
    "12": "assets/images/products/power-bank.jpg",
    "13": "assets/images/products/protective-phone-case.jpg",
    "14": "assets/images/products/tempered-glass-screen-protector.jpg",
    "15": "assets/images/products/rechargeable-led-lantern.jpg",
    "16": "assets/images/products/wireless-earbuds.jpg",
    "17": "assets/images/products/usb-charging-cable.jpg",
    "18": "assets/images/products/usb-wall-charger.jpg",
    "19": "assets/images/products/protective-phone-case.jpg",
    "20": "assets/images/products/tempered-glass-screen-protector.jpg",
    "21": "assets/images/products/wireless-mouse.jpg",
    "22": "assets/images/products/usb-keyboard.jpg",
    "23": "assets/images/products/adjustable-phone-stand.jpg",
    "24": "assets/images/products/portable-mini-fan.jpg"
};

function productImageUrl(product) {
    const path = product.image_path || '';
    if (typeof SUPABASE_CONFIG !== 'undefined' && /^[a-f0-9-]{36}\/[a-f0-9-]{36}\.(jpg|png|webp)$/.test(path)) {
        return SUPABASE_CONFIG.url + '/storage/v1/object/public/abdel-product-images/' + path;
    }
    return productImages[product.id];
}

function productVisual(product, loading = 'lazy') {
    const image = productImageUrl(product);
    return image
        ? `<img class="product-photo" src="${escapeHTML(image)}" alt="${escapeHTML(product.name)} (product reference photo)" width="640" height="640" loading="${loading}" decoding="async">`
        : `<span aria-hidden="true">${escapeHTML(product.icon || '')}</span>`;
}
