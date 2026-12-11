const photographedCatalog = [
    {"id":1001,"name":"Glitter Case for iPhone 14 Pro","category":"Accessories","price":0.01,"description":"Purple case with a circular ring on the back.","stock":0,"remaining":0,"used":0,"available":false},
    {"id":1002,"name":"Glitter Case for iPhone 15 Pro","category":"Accessories","price":0.01,"description":"Smoke gray case with a circular ring on the back.","stock":0,"remaining":0,"used":0,"available":false},
    {"id":1003,"name":"Sun Star S-8882 Headlamp","category":"Lighting","price":450,"description":"Rechargeable 10W LED headlamp.","stock":0,"remaining":0,"used":0,"available":false},
    {"id":1004,"name":"Huastar LED Floodlight","category":"Lighting","price":500,"description":"Rectangular LED floodlight with a black frame.","stock":0,"remaining":0,"used":0,"available":false},
    {"id":1005,"name":"MSM-HK PC618 Rotating Plug Charger","category":"Accessories","price":250,"description":"Wall charger with a 90-degree rotating plug and 2.1A output.","stock":0,"remaining":0,"used":0,"available":false},
    {"id":1006,"name":"Battnet OY+ 20W Micro USB Charger","category":"Accessories","price":480,"description":"Wall charger for Micro USB devices.","stock":0,"remaining":0,"used":0,"available":false},
    {"id":1007,"name":"Battnet 25W USB-C Charger","category":"Accessories","price":500,"description":"Wall charger for USB-C devices.","stock":0,"remaining":0,"used":0,"available":false},
    {"id":1008,"name":"Alibaba Ali-L157 USB-C to Lightning Cable","category":"Accessories","price":180,"description":"1 m charging cable rated up to 27W on the packaging.","stock":0,"remaining":0,"used":0,"available":false},
    {"id":1009,"name":"Bavin CB-211 90° Gaming Cable","category":"Accessories","price":230,"description":"1 m data and charging cable with right-angle connectors.","stock":0,"remaining":0,"used":0,"available":false},
    {"id":1010,"name":"V-Power VP-H057 Stereo Earphones","category":"Audio","price":180,"description":"Half-in-ear wired earphones with an inline microphone.","stock":0,"remaining":0,"used":0,"available":false},
    {"id":1011,"name":"V-Power VP-H009 3.5 mm Earphones","category":"Audio","price":150,"description":"Wired earphones with a 3.5 mm plug and inline microphone.","stock":0,"remaining":0,"used":0,"available":false},
    {"id":1012,"name":"Brodu Compact Speaker","category":"Audio","price":0.01,"description":"Black speaker with a rounded cabinet and perforated grille.","stock":0,"remaining":0,"used":0,"available":false},
    {"id":1013,"name":"Brodu Tower Speaker","category":"Audio","price":0.01,"description":"Tall speaker with Bluetooth and microphone volume controls.","stock":0,"remaining":0,"used":0,"available":false},
    {"id":1014,"name":"High-Speed Handheld Fan","category":"Accessories","price":680,"description":"Portable fan with a speed display.","stock":0,"remaining":0,"used":0,"available":false},
    {"id":1015,"name":"Crowmstar HG-098UBT-B Solar Radio","category":"Audio","price":0.01,"description":"AM, FM and shortwave radio with USB and TF music playback.","stock":0,"remaining":0,"used":0,"available":false},
    {"id":1016,"name":"Infinix SMART 20 64 GB","category":"Phones","price":6999,"description":"Smartphone with a 6.78-inch 120 Hz display and a 5,200 mAh battery.","stock":0,"remaining":0,"used":0,"available":false},
    {"id":1017,"name":"EcoLum 19W Daylight LED Bulb","category":"Lighting","price":190,"description":"Non-dimmable daylight bulb with an E27 screw base.","stock":0,"remaining":0,"used":0,"available":false},
    {"id":1018,"name":"Sun Star S-2035 LED Flashlight","category":"Lighting","price":0.01,"description":"White flashlight with a 2W LED.","stock":0,"remaining":0,"used":0,"available":false},
    {"id":1019,"name":"Sun Star S-2039 LED Flashlight","category":"Lighting","price":150,"description":"Black and yellow flashlight with a textured grip.","stock":0,"remaining":0,"used":0,"available":false},
    {"id":1020,"name":"itel A100C S 64 GB","category":"Phones","price":5499,"description":"Smartphone with a 6.6-inch 90 Hz display and IR control.","stock":0,"remaining":0,"used":0,"available":false},
    {"id":1021,"name":"Redmi A7 Pro 128 GB","category":"Phones","price":9399,"description":"Smartphone with a 6.9-inch display and a 6,000 mAh battery.","stock":0,"remaining":0,"used":0,"available":false},
    {"id":1022,"name":"realme Note 80 128 GB","category":"Phones","price":0.01,"description":"Smartphone with 128 GB storage and ArmorShell protection.","stock":0,"remaining":0,"used":0,"available":false},
    {"id":1023,"name":"TECNO SPARK Go 3 64 GB","category":"Phones","price":6999,"description":"Smartphone with 15W charging and infrared remote control.","stock":0,"remaining":0,"used":0,"available":false}
];

// The database requires positive prices. These entries start at its minimum until priced in inventory.
const items = [];
const unpricedCatalogIds = new Set([1001, 1002, 1012, 1013, 1015, 1018, 1022]);

function catalogPrice(product) {
    return Number(product.price) === 0.01 && unpricedCatalogIds.has(product.id)
        ? 'Ask for price'
        : peso(product.price);
}
