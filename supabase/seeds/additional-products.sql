insert into public.abdel_products(id,name,category,description,price,stock,available) values
 (9,'USB Charging Cable','Accessories','Charging cable for compatible devices. Confirm connector type with the store. Starter listing; price and stock need store confirmation.',120,0,false),
 (10,'USB Wall Charger','Accessories','Wall charger for compatible devices. Confirm output and compatibility with the store. Starter listing; price and stock need store confirmation.',250,0,false),
 (11,'Wired Earphones','Audio','Wired earphones for calls and music. Confirm connector compatibility before reserving. Starter listing; price and stock need store confirmation.',180,0,false),
 (12,'Power Bank','Accessories','Portable backup power for compatible devices. Confirm capacity and charging specifications. Starter listing; price and stock need store confirmation.',650,0,false),
 (13,'Protective Phone Case','Accessories','Protective phone case. Confirm the model, size, and available colors with the store. Starter listing; price and stock need store confirmation.',150,0,false),
 (14,'Tempered Glass Screen Protector','Accessories','Screen protection for compatible phones. Confirm phone model and fit with the store. Starter listing; price and stock need store confirmation.',100,0,false),
 (16,'Wireless Earbuds','Audio','Compact wireless earbuds with a charging case. Confirm features and compatibility in store. Starter listing; price and stock need store confirmation.',550,0,false)
on conflict(id) do nothing;
