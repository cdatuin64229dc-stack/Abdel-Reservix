// The tutorial is self-contained and never creates real reservation records.
        (() => {
            const video = document.getElementById('howVideo');
            const chapters = [...document.querySelectorAll('[data-video-time]')];
            const message = document.getElementById('howVideoMessage');
            const cues = [
                ['00:00.000', '00:04.000', 'Search the catalog for your item. Check the price and availability.'],
                ['00:04.000', '00:08.000', 'Select View product to review the item, then choose Reserve this item.'],
                ['00:08.000', '00:12.000', 'Enter your name, mobile number, quantity, and preferred pickup date.'],
                ['00:12.000', '00:18.000', 'Check the quantity and total, then select Save reservation request.'],
                ['00:18.000', '00:22.000', 'Your request is Pending. Find your reference in My reservations.'],
                ['00:22.000', '00:25.000', 'The owner reviews the request. Owner demo lets you practice approval.'],
                ['00:25.000', '00:28.000', 'Check My reservations for Approved before you travel.'],
                ['00:28.000', '00:32.000', 'Visit on your pickup date. Inspect your item and pay in store.'],
                ['00:32.000', '00:36.000', 'After pickup, the owner marks your reservation Collected.']
            ];
            const captions = 'WEBVTT\n\n' + cues.map((cue, i) => `${i + 1}\n${cue[0]} --> ${cue[1]}\n${cue[2]}\n`).join('\n');
            const captionURL = URL.createObjectURL(new Blob([captions], { type: 'text/vtt' }));
            document.getElementById('howCaptions').src = captionURL;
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
                    video.play().catch(() => {
                        message.textContent = 'Select Play on the video to continue, or read the steps below.';
                        message.hidden = false;
                    });
                };
                if (video.readyState >= 1) start();
                else video.addEventListener('loadedmetadata', start, { once: true });
            }));
            video.addEventListener('timeupdate', updateChapter);
            video.addEventListener('play', () => { message.hidden = true; });
            video.addEventListener('error', () => {
                message.textContent = 'Video unavailable in this browser. Follow the four steps or read the transcript.';
                message.hidden = false;
            });
            video.querySelector('source').addEventListener('error', () => {
                message.textContent = 'Video unavailable in this browser. Follow the four steps or read the transcript.';
                message.hidden = false;
            });
            updateChapter();
        })();
