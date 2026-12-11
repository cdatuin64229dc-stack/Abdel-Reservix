-- Apply to the hosted database with the storefront release containing the matching photos.
begin;

lock table public.abdel_products in share row exclusive mode;

with inserted as (
insert into public.abdel_products
  (id, name, category, price, description, stock, available, sku_category, sku_model)
values
  (1001, 'Glitter Case for iPhone 14 Pro', 'Accessories', 0.01, 'Purple case with a circular ring on the back.', 0, false, 'Phone Cases', 'IP14PRO'),
  (1002, 'Glitter Case for iPhone 15 Pro', 'Accessories', 0.01, 'Smoke gray case with a circular ring on the back.', 0, false, 'Phone Cases', 'IP15PRO'),
  (1003, 'Sun Star S-8882 Headlamp', 'Lighting', 450, 'Rechargeable 10W LED headlamp.', 0, false, 'Headlights', 'S8882'),
  (1004, 'Huastar LED Floodlight', 'Lighting', 500, 'Rectangular LED floodlight with a black frame.', 0, false, 'Lighting', 'HUASTAR'),
  (1005, 'MSM-HK PC618 Rotating Plug Charger', 'Accessories', 250, 'Wall charger with a 90-degree rotating plug and 2.1A output.', 0, false, 'Chargers', 'PC618'),
  (1006, 'Battnet OY+ 20W Micro USB Charger', 'Accessories', 480, 'Wall charger for Micro USB devices.', 0, false, 'Chargers', 'OY20W'),
  (1007, 'Battnet 25W USB-C Charger', 'Accessories', 500, 'Wall charger for USB-C devices.', 0, false, 'Chargers', 'BAT25W'),
  (1008, 'Alibaba Ali-L157 USB-C to Lightning Cable', 'Accessories', 180, '1 m charging cable rated up to 27W on the packaging.', 0, false, 'Accessories', 'ALIL157'),
  (1009, 'Bavin CB-211 90° Gaming Cable', 'Accessories', 230, '1 m data and charging cable with right-angle connectors.', 0, false, 'Accessories', 'CB211'),
  (1010, 'V-Power VP-H057 Stereo Earphones', 'Audio', 180, 'Half-in-ear wired earphones with an inline microphone.', 0, false, 'Earphones', 'VPH057'),
  (1011, 'V-Power VP-H009 3.5 mm Earphones', 'Audio', 150, 'Wired earphones with a 3.5 mm plug and inline microphone.', 0, false, 'Earphones', 'VPH009'),
  (1012, 'Brodu Compact Speaker', 'Audio', 0.01, 'Black speaker with a rounded cabinet and perforated grille.', 0, false, 'Speakers', 'BRODUCOMPACT'),
  (1013, 'Brodu Tower Speaker', 'Audio', 0.01, 'Tall speaker with Bluetooth and microphone volume controls.', 0, false, 'Speakers', 'BRODUTOWER'),
  (1014, 'High-Speed Handheld Fan', 'Accessories', 680, 'Portable fan with a speed display.', 0, false, 'Mini Fans', 'HIFAN'),
  (1015, 'Crowmstar HG-098UBT-B Solar Radio', 'Audio', 0.01, 'AM, FM and shortwave radio with USB and TF music playback.', 0, false, 'Radios', 'HG098UBTB'),
  (1016, 'Infinix SMART 20 64 GB', 'Phones', 6999, 'Smartphone with a 6.78-inch 120 Hz display and a 5,200 mAh battery.', 0, false, 'Mobile Phones', 'SMART20'),
  (1017, 'EcoLum 19W Daylight LED Bulb', 'Lighting', 190, 'Non-dimmable daylight bulb with an E27 screw base.', 0, false, 'Lighting', 'ECOLUM19W'),
  (1018, 'Sun Star S-2035 LED Flashlight', 'Lighting', 0.01, 'White flashlight with a 2W LED.', 0, false, 'Flashlights', 'S2035'),
  (1019, 'Sun Star S-2039 LED Flashlight', 'Lighting', 150, 'Black and yellow flashlight with a textured grip.', 0, false, 'Flashlights', 'S2039'),
  (1020, 'itel A100C S 64 GB', 'Phones', 5499, 'Smartphone with a 6.6-inch 90 Hz display and IR control.', 0, false, 'Mobile Phones', 'A100CS'),
  (1021, 'Redmi A7 Pro 128 GB', 'Phones', 9399, 'Smartphone with a 6.9-inch display and a 6,000 mAh battery.', 0, false, 'Mobile Phones', 'A7PRO'),
  (1022, 'realme Note 80 128 GB', 'Phones', 0.01, 'Smartphone with 128 GB storage and ArmorShell protection.', 0, false, 'Mobile Phones', 'NOTE80'),
  (1023, 'TECNO SPARK Go 3 64 GB', 'Phones', 6999, 'Smartphone with 15W charging and infrared remote control.', 0, false, 'Mobile Phones', 'SPARKGO3')
on conflict (id) do nothing
returning id
)

-- Preserve rows referenced by reservation history and let existing pickups finish.
update public.abdel_products
set archived = true, available = false
where exists (select 1 from inserted)
  and not archived
  and id not between 1001 and 1023;

select setval('public.abdel_product_id_seq',
  greatest((select last_value from public.abdel_product_id_seq), (select max(id) from public.abdel_products)));

commit;
