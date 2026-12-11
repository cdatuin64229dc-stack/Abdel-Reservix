(() => {
    const video = document.getElementById('howVideo');
    const chapters = [...document.querySelectorAll('[data-video-time]')];
    const message = document.getElementById('howVideoMessage');
    function updateChapter() {
        let current = 0;
        chapters.forEach((chapter, i) => { if (video.currentTime >= Number(chapter.dataset.videoTime)) current = i; });
        chapters.forEach((chapter, i) => {
            if (i === current) chapter.setAttribute('aria-current', 'step');
            else chapter.removeAttribute('aria-current');
        });
    }
    chapters.forEach(chapter => chapter.addEventListener('click', () => {
        const start = () => {
            video.currentTime = Number(chapter.dataset.videoTime);
            updateChapter();
            video.play().catch(() => {
                message.textContent = 'Select Play on the video to continue, or read the steps below.';
                message.hidden = false;
            });
        };
        if (video.readyState >= 1) start();
        else video.addEventListener('loadedmetadata', start, { once: true });
    }));
    video.addEventListener('timeupdate', updateChapter);
    video.addEventListener('seeked', updateChapter);
    video.addEventListener('play', () => { message.hidden = true; });
    video.addEventListener('error', () => {
        message.textContent = 'Video unavailable in this browser. Follow the four steps below.';
        message.hidden = false;
    });
    video.querySelector('source').addEventListener('error', () => {
        message.textContent = 'Video unavailable in this browser. Follow the four steps below.';
        message.hidden = false;
    });
    updateChapter();
})();
