export function createCleanupHandler({url, serviceKey, secret, request = fetch}) {
    const headers = {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json'
    };

    async function call(path, method, body) {
        const response = await request(url + path, {
            method, headers, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000)
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response;
    }

    return async req => {
        if (req.method !== 'POST') return new Response(null, {status: 405});
        if (!url || !serviceKey || !secret) return new Response('Cleanup is not configured.', {status: 503});
        if (req.headers.get('x-product-image-cleanup-secret') !== secret) {
            return new Response(null, {status: 401});
        }

        let claims;
        try {
            claims = await (await call('/rest/v1/rpc/abdel_claim_product_image_cleanup', 'POST', {})).json();
        } catch (error) {
            console.error('Unable to claim product image cleanup jobs.', error);
            return new Response(null, {status: 503});
        }

        const results = await Promise.all(claims.map(async ({image_path, claim_token}) => {
            let failure = null;
            try {
                await call('/storage/v1/object/abdel-product-images', 'DELETE', {prefixes: [image_path]});
            } catch (error) {
                failure = error.message;
                console.error('Product image removal will retry.', error);
            }
            try {
                await call('/rest/v1/rpc/abdel_finish_product_image_cleanup', 'POST', {
                    p_path: image_path, p_claim: claim_token, p_error: failure
                });
            } catch (error) {
                console.error('Product image cleanup acknowledgement will retry after the lease expires.', error);
                return false;
            }
            return failure === null;
        }));
        const failed = results.filter(result => !result).length;
        return Response.json({claimed: claims.length, failed}, {status: failed ? 503 : 200});
    };
}
