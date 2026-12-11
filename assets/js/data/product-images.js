const productImages = {
    1001: "assets/images/products/catalog/iphone-cases.jpg",
    1002: "assets/images/products/catalog/iphone-cases.jpg",
    1003: "assets/images/products/catalog/sun-star-headlamp.jpg",
    1004: "assets/images/products/catalog/huastar-floodlight.jpg",
    1005: "assets/images/products/catalog/msm-rotating-charger.jpg",
    1006: "assets/images/products/catalog/battnet-chargers.jpg",
    1007: "assets/images/products/catalog/battnet-chargers.jpg",
    1008: "assets/images/products/catalog/charging-cables.jpg",
    1009: "assets/images/products/catalog/charging-cables.jpg",
    1010: "assets/images/products/catalog/v-power-earphones.jpg",
    1011: "assets/images/products/catalog/v-power-earphones.jpg",
    1012: "assets/images/products/catalog/brodu-compact.jpg",
    1013: "assets/images/products/catalog/brodu-tower.jpg",
    1014: "assets/images/products/catalog/handheld-fan.jpg",
    1015: "assets/images/products/catalog/crowmstar-radio.jpg",
    1016: "assets/images/products/catalog/infinix-smart-20.jpg",
    1017: "assets/images/products/catalog/ecolum-bulb.jpg",
    1018: "assets/images/products/catalog/sun-star-flashlights.jpg",
    1019: "assets/images/products/catalog/sun-star-flashlights.jpg",
    1020: "assets/images/products/catalog/itel-a100cs.jpg",
    1021: "assets/images/products/catalog/redmi-a7-pro.jpg",
    1022: "assets/images/products/catalog/realme-note-80.jpg",
    1023: "assets/images/products/catalog/tecno-spark-go3.jpg",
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

// Insets from the top, right, bottom, and left of each original photo.
const productPhotoInsets = {
    1001: "18.31% 47.92% 10.16% 4.88%",
    1002: "19.24% 0% 10.99% 58.01%",
    1003: "7.62% 60.5% 45.64% 0%",
    1004: "24.09% 49.71% 15.1% 0%",
    1005: "11.78% 36.52% 5.6% 35.25%",
    1006: "18.36% 50.88% 0% 3.66%",
    1007: "4.17% 8.59% 21.22% 57.32%",
    1008: "3.52% 58.74% 0% 9.67%",
    1009: "3.91% 16.11% 1.24% 50.29%",
    1010: "7.23% 63.13% 6.25% 6.25%",
    1011: "13.54% 5.13% 11.2% 67.04%",
    1012: "7.91% 4.04% 10.06% 4.36%",
    1013: "4.69% 14.52% 0% 16.93%",
    1014: "36.13% 13.87% 0% 0%",
    1015: "2.47% 39.45% 30.86% 0%",
    1016: "8.25% 19.92% 4.54% 18.95%",
    1017: "28.76% 25.72% 13.92% 27.8%",
    1018: "5.86% 10.01% 41.15% 0.68%",
    1019: "58.98% 18.55% 0% 5.42%",
    1020: "7.23% 26.24% 13.92% 15.95%",
    1021: "7.96% 26.56% 11.33% 15.89%",
    1022: "2.05% 26.43% 8.06% 5.53%",
    1023: "9.81% 25.78% 10.35% 15.43%",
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
    const inset = image === productImages[product.id] && productPhotoInsets[product.id];
    const crop = inset ? ` style="object-view-box: inset(${inset})"` : '';
    return image
        ? `<img class="product-photo" src="${escapeHTML(image)}" alt="${escapeHTML(product.name)}" width="640" height="640" loading="${loading}" decoding="async"${crop}>`
        : `<span aria-hidden="true">${escapeHTML(product.icon || '')}</span>`;
}
