(() => {
    const form = document.getElementById('trip-form');
    const start = document.getElementById('trip-start');
    const locate = document.getElementById('trip-locate');
    const result = document.getElementById('trip-result');
    const radians = degrees => degrees * Math.PI / 180;
    const shopLatitude = 6.5553875;
    const shopLongitude = 125.471578125;

    function showDistance(latitude, longitude) {
        const a = Math.sin(radians(shopLatitude - latitude) / 2) ** 2 +
            Math.cos(radians(latitude)) * Math.cos(radians(shopLatitude)) *
            Math.sin(radians(shopLongitude - longitude) / 2) ** 2;
        const distance = 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, a)));
        result.textContent = 'Straight-line distance to the shop: ' + distance.toFixed(1) + ' km.';
    }

    form.addEventListener('submit', event => {
        event.preventDefault();
        const parts = start.value.split(',').map(part => part.trim());
        const [latitude, longitude] = parts.map(Number);
        if (parts.length !== 2 || parts.some(part => !part) ||
            !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
            Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
            result.textContent = 'Enter coordinates as latitude, longitude.';
            return;
        }
        showDistance(latitude, longitude);
    });

    locate.addEventListener('click', () => {
        if (!window.isSecureContext || !navigator.geolocation) {
            result.textContent = 'Location access needs HTTPS or localhost. You can enter coordinates instead.';
            return;
        }
        locate.disabled = true;
        result.textContent = 'Waiting for location permission…';
        navigator.geolocation.getCurrentPosition(
            ({ coords }) => {
                showDistance(coords.latitude, coords.longitude);
                locate.disabled = false;
            },
            () => {
                result.textContent = 'Location unavailable. You can enter coordinates instead.';
                locate.disabled = false;
            },
            { timeout: 10000 }
        );
    });
})();