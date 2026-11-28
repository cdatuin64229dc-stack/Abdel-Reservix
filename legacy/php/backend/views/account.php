<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title><?= h($title) ?> | Abdel Dry Goods</title>
    <link rel="stylesheet" href="assets/css/account.css">
</head>
<body>
    <main>
        <small>ABDEL DRY GOODS</small>
        <h1><?= h($title) ?></h1>
        <p role="status"><?= h($message) ?></p>
        <?= $form ?>
        <a href="inventory.html">Return to the store and sign in →</a>
    </main>
</body>
</html>
