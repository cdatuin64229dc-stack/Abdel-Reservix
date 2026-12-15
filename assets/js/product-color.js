// Explicit labels distinguish custom shades from size and storage variants.
function productVariant(product) {
    const label = product?.variant_label?.trim() || product?.sku_variant?.trim() || '';
    if (/^color:/i.test(label)) return label.slice(6).trim();
    // Older stock used plain color names or short SKU codes.
    const codes = {BLK:'Black', WHT:'White', BLU:'Blue', GRN:'Green', PNK:'Pink', GRY:'Gray'};
    return codes[label.toUpperCase()] ||
        (/^(?:(?:light|dark|navy|smoke|rose|sky|matte) )?(?:black|white|red|blue|green|yellow|orange|purple|pink|gr[ae]y|silver|gold|brown|beige|clear|violet|transparent)$/i.test(label) ? label : '');
}
