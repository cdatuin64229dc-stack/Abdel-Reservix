insert into public.abdel_products (id,name,category,description,price,stock,available) values
(17,'USB-C Charging Cable','Accessories','USB-A to USB-C cable for compatible devices. Confirm length and charging support with the store. Starter listing; price and stock need store confirmation.',150,0,false),
(18,'Spare USB Wall Charger','Accessories','Spare USB wall charger for compatible charging cables. Confirm plug type and output with the store. Starter listing; price and stock need store confirmation.',280,0,false),
(19,'Clear Phone Case','Accessories','Clear protective phone case. Confirm your exact phone model and available sizes with the store. Starter listing; price and stock need store confirmation.',180,0,false),
(20,'Replacement Screen Protector','Accessories','Replacement glass screen protector for compatible phones. Confirm model and fit before purchase. Starter listing; price and stock need store confirmation.',120,0,false)
on conflict (id) do nothing;
