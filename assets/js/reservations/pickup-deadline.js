window.abdelPickupDeadline = function (submittedAt) {
    const date = new Date(submittedAt);
    if (!submittedAt || Number.isNaN(date.getTime())) return '';
    const parts = new Intl.DateTimeFormat('en', {
        timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(date);
    const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
    const deadline = new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day) + 3));
    return deadline.toISOString().slice(0, 10);
};