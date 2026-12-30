(function (global) {
    'use strict';

    var SPEEDS = [1, 1.25, 1.5, 1.75, 2];
    var OSD_HIDE_MS = 3500;
    var HUD_HIDE_MS = 1100;

    function createPlayer(callbacks) {
        var Api = global.CCCApi;

        var overlay = document.getElementById('player-overlay');
        var videoEl = document.getElementById('video-el');
        var avEl = document.getElementById('av-player');
        var osdEl = document.getElementById('player-osd');

        var subContainer = document.getElementById('player-subtitles');
        var subTextEl = document.getElementById('player-subtitles-text');

        var centerHud = document.getElementById('player-center-hud');
        var centerIcon = document.getElementById('player-center-icon');
        var centerLabel = document.getElementById('player-center-label');

        var spinnerEl = document.getElementById('player-spinner');
        var spinnerText = document.getElementById('player-spinner-text');
        var errorEl = document.getElementById('player-error');
        var errorMsgEl = document.getElementById('player-error-msg');
        var errRetryBtn = document.getElementById('p-err-retry');
        var errBackBtn = document.getElementById('p-err-back');

        var titleEl = document.getElementById('player-title');
        var metaEl = document.getElementById('player-meta');
        var livePill = document.getElementById('player-live-pill');
        var clockEl = document.getElementById('player-clock');

        var progressSection = document.getElementById('player-progress-section');
        var timeCurEl = document.getElementById('player-time-cur');
        var timeRightEl = document.getElementById('player-time-right');
        var seekbarEl = document.getElementById('player-seekbar');
        var bufferedEl = document.getElementById('player-buffered');
        var playedEl = document.getElementById('player-played');
        var thumbEl = document.getElementById('player-thumb');

        var btnPlay = document.getElementById('p-play');
        var btnSubs = document.getElementById('p-subs');
        var btnAudio = document.getElementById('p-audio');
        var btnQuality = document.getElementById('p-quality');
        var btnSpeed = document.getElementById('p-speed');
        var btnRestart = document.getElementById('p-restart');
        var hintEl = document.getElementById('player-hint');

        var state = {
            open: false,
            mode: 'html5', // 'html5' or 'avplay'
            isLive: false,
            eventObj: null,

            // VOD streams
            recordings: [],
            audioOptions: [],
            audioIndex: 0,
            qualityOptions: [],
            qualityIndex: 0,

            // Live streams
            liveTracks: [],
            liveTrackIndex: 0,

            // Subtitles
            subtitles: [],
            subtitleIndex: -1, // -1 = off
            activeCues: [],
            subLoadSeq: 0,
            lastRenderedSub: '',

            startTime: 0,
            speed: Api.Storage.getPrefs().speed || 1,
            paused: false,
            osdVisible: true,
            osdTimer: null,
            hudTimer: null,
            saveTimer: null,
            clockTimer: null,
            avCurrentSec: 0,
            avDurationSec: 0,

            // Seek acceleration tracking
            lastSeekDir: 0,
            lastSeekAt: 0,
            seekStreak: 0
        };

        function updateClock() {
            var now = new Date();
            var h = now.getHours();
            var m = now.getMinutes();
            clockEl.textContent = (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
        }

        function flashHud(icon, label) {
            centerIcon.textContent = icon;
            centerLabel.textContent = label || '';
            centerLabel.classList.toggle('hidden', !label);
            centerHud.classList.remove('hidden');
            clearTimeout(state.hudTimer);
            state.hudTimer = setTimeout(function () {
                centerHud.classList.add('hidden');
            }, HUD_HIDE_MS);
        }

        function setSpinner(visible, text) {
            if (text) spinnerText.textContent = text;
            spinnerEl.classList.toggle('hidden', !visible);
        }

        function showError(msg) {
            setSpinner(false);
            errorMsgEl.textContent = msg;
            errorEl.classList.remove('hidden');
            showOsd(true);
            if (callbacks && callbacks.onFocusElement) {
                callbacks.onFocusElement(errRetryBtn);
            }
        }

        function hideError() {
            errorEl.classList.add('hidden');
        }

        function showOsd(keepOpen) {
            state.osdVisible = true;
            osdEl.classList.remove('osd-hidden');
            overlay.classList.add('osd-visible');
            clearTimeout(state.osdTimer);
            if (!keepOpen && !state.paused && errorEl.classList.contains('hidden')) {
                state.osdTimer = setTimeout(function () {
                    hideOsd();
                }, OSD_HIDE_MS);
            }
        }

        function hideOsd(force) {
            if (!force && (state.paused || !errorEl.classList.contains('hidden'))) return;
            state.osdVisible = false;
            osdEl.classList.add('osd-hidden');
            overlay.classList.remove('osd-visible');
            clearTimeout(state.osdTimer);
        }

        function updatePlayBtn() {
            btnPlay.textContent = state.paused ? '▶ Play' : '⏸ Pause';
        }

        function currentVodRecording() {
            var audioOpt = state.audioOptions[state.audioIndex];
            var qualOpt = state.qualityOptions[state.qualityIndex];
            var audioCode = audioOpt ? audioOpt.code : '';
            var qualKey = qualOpt ? qualOpt.key : 'hd';
            var origLang = state.eventObj ? state.eventObj.original_language : '';
            return Api.pickBestRecording(state.recordings, audioCode, qualKey, origLang);
        }

        function updateOptionButtons() {
            if (state.isLive) {
                btnSubs.classList.add('hidden');
                btnQuality.classList.add('hidden');
                btnSpeed.classList.add('hidden');
                btnRestart.classList.add('hidden');
                if (state.liveTracks.length > 1) {
                    var lt = state.liveTracks[state.liveTrackIndex];
                    btnAudio.textContent = 'Stream: ' + (lt.shortLabel || lt.label || 'HLS');
                    btnAudio.classList.remove('hidden');
                } else {
                    btnAudio.classList.add('hidden');
                }
                hintEl.textContent = 'OK Play/Pause · ▲▼ Controls · BACK Hide';
                return;
            }

            btnSpeed.classList.remove('hidden');
            btnRestart.classList.remove('hidden');
            btnSpeed.textContent = state.speed + '×';
            hintEl.textContent = '◄► Seek · OK Play/Pause · ▲▼ Controls · BACK Hide';

            // Subtitles button
            btnSubs.classList.remove('hidden');
            if (!state.subtitles.length) {
                btnSubs.textContent = 'CC: None';
                btnSubs.classList.remove('active-accent');
                btnSubs.classList.add('dimmed');
            } else if (state.subtitleIndex < 0) {
                btnSubs.textContent = 'CC: Off';
                btnSubs.classList.remove('active-accent', 'dimmed');
            } else {
                var sub = state.subtitles[state.subtitleIndex];
                btnSubs.textContent = 'CC: ' + sub.label;
                btnSubs.classList.add('active-accent');
                btnSubs.classList.remove('dimmed');
            }

            // Audio button (only show when more than 1 language)
            if (state.audioOptions.length > 1) {
                var aOpt = state.audioOptions[state.audioIndex];
                btnAudio.textContent = 'Audio: ' + (aOpt ? aOpt.shortLabel : 'Orig');
                btnAudio.classList.remove('hidden');
            } else {
                btnAudio.classList.add('hidden');
            }

            // Quality button (only show when both HD & SD exist)
            if (state.qualityOptions.length > 1) {
                var qOpt = state.qualityOptions[state.qualityIndex];
                btnQuality.textContent = qOpt ? qOpt.label : 'HD';
                btnQuality.classList.remove('hidden');
            } else {
                btnQuality.classList.add('hidden');
            }
        }

        function updateMetaLine() {
            var parts = [];
            if (state.eventObj && state.eventObj.conference_title) {
                parts.push(state.eventObj.conference_title);
            }
            if (state.eventObj && state.eventObj.persons && state.eventObj.persons.length) {
                parts.push(state.eventObj.persons.join(', '));
            }
            if (!state.isLive) {
                var rec = currentVodRecording();
                if (rec && rec.shortLabel) parts.push(rec.shortLabel);
            }
            metaEl.textContent = parts.join(' · ');
        }

        function updateTimeUi(cur, dur) {
            var c = Math.max(0, Number(cur) || 0);
            var d = Math.max(0, Number(dur) || 0);
            timeCurEl.textContent = Api.formatDuration(c);
            if (d > 0) {
                var rem = Math.max(0, d - c);
                timeRightEl.textContent = '-' + Api.formatDuration(rem) + '  /  ' + Api.formatDuration(d);
            } else {
                timeRightEl.textContent = '--:--';
            }
            var pct = d > 0 ? Math.min(100, Math.max(0, (c / d) * 100)) : 0;
            playedEl.style.width = pct + '%';
            thumbEl.style.left = pct + '%';

            if (state.mode === 'html5' && d > 0 && videoEl.buffered && videoEl.buffered.length > 0) {
                var end = videoEl.buffered.end(videoEl.buffered.length - 1);
                bufferedEl.style.width = Math.min(100, (end / d) * 100) + '%';
            }
        }

        function renderSubtitlesAt(timeSec) {
            if (!state.open || state.isLive || state.subtitleIndex < 0 || !state.activeCues.length) {
                if (state.lastRenderedSub !== '') {
                    state.lastRenderedSub = '';
                    subTextEl.textContent = '';
                    subContainer.classList.add('hidden');
                }
                return;
            }

            var cues = state.activeCues;
            var activeLines = [];
            // Binary search for first cue that could overlap timeSec
            var lo = 0;
            var hi = cues.length - 1;
            var idx = cues.length;
            while (lo <= hi) {
                var mid = (lo + hi) >> 1;
                if (cues[mid].start <= timeSec) {
                    lo = mid + 1;
                } else {
                    idx = mid;
                    hi = mid - 1;
                }
            }
            // Scan backwards a handful of cues (handles multi-cue overlaps cleanly)
            var scanStart = Math.max(0, idx - 6);
            for (var i = scanStart; i < idx; i++) {
                if (cues[i].start <= timeSec && timeSec <= cues[i].end) {
                    activeLines.push(cues[i].text);
                }
            }

            var joined = activeLines.join('\n');
            if (joined !== state.lastRenderedSub) {
                state.lastRenderedSub = joined;
                if (joined) {
                    subTextEl.textContent = joined;
                    subContainer.classList.remove('hidden');
                } else {
                    subTextEl.textContent = '';
                    subContainer.classList.add('hidden');
                }
            }
        }

        function loadActiveSubtitle() {
            var seq = ++state.subLoadSeq;
            state.activeCues = [];
            state.lastRenderedSub = '';
            subTextEl.textContent = '';
            subContainer.classList.add('hidden');

            if (state.isLive || state.subtitleIndex < 0 || !state.subtitles[state.subtitleIndex]) {
                return;
            }
            var sub = state.subtitles[state.subtitleIndex];
            Api.fetchSubtitleCues(sub).then(function (cues) {
                if (seq !== state.subLoadSeq || !state.open) return;
                state.activeCues = cues || [];
                renderSubtitlesAt(getCurrentTime());
            }).catch(function () {
                if (seq !== state.subLoadSeq || !state.open) return;
                if (callbacks && callbacks.onToast) {
                    callbacks.onToast('Could not load ' + sub.label + ' subtitles');
                }
            });
        }

        function getCurrentTime() {
            if (state.mode === 'avplay') return state.avCurrentSec;
            return videoEl.currentTime || 0;
        }

        function getDuration() {
            if (state.mode === 'avplay') return state.avDurationSec;
            return (isFinite(videoEl.duration) && videoEl.duration > 0)
                ? videoEl.duration
                : ((state.eventObj && (state.eventObj.duration || state.eventObj.length)) || 0);
        }

        function persistProgress() {
            if (state.isLive || !state.eventObj || !state.eventObj.guid) return;
            Api.Storage.saveProgress(state.eventObj, getCurrentTime(), getDuration());
        }

        function stopAvPlay() {
            try {
                if (global.webapis && global.webapis.avplay) {
                    var st = global.webapis.avplay.getState();
                    if (st !== 'NONE' && st !== 'IDLE') {
                        global.webapis.avplay.stop();
                    }
                    global.webapis.avplay.close();
                }
            } catch (e) { /* ignore */ }
            avEl.style.display = 'none';
        }

        function stopHtml5() {
            try {
                videoEl.pause();
                videoEl.removeAttribute('src');
                videoEl.load();
            } catch (e) { /* ignore */ }
            videoEl.style.display = 'none';
        }

        function canUseAvPlay() {
            return !!(global.webapis && global.webapis.avplay);
        }

        function getActiveMediaUrlAndMime() {
            if (state.isLive) {
                var lt = state.liveTracks[state.liveTrackIndex];
                return lt ? { url: lt.url, mime: lt.mimeType || 'application/vnd.apple.mpegurl' } : null;
            }
            var rec = currentVodRecording();
            return rec ? { url: rec.url, mime: rec.mimeType || 'video/mp4' } : null;
        }

        function startCurrentStream(seekSeconds) {
            var media = getActiveMediaUrlAndMime();
            if (!media || !media.url) {
                showError('No playable stream URL available for this item.');
                return;
            }
            hideError();
            updateOptionButtons();
            updateMetaLine();
            setSpinner(true, state.isLive ? 'Connecting to live stream…' : 'Loading video…');

            var url = media.url;
            var isHls = /\.m3u8(\?|$)/i.test(url) || media.mime.indexOf('mpegurl') !== -1;
            var nativeHls = !!videoEl.canPlayType('application/vnd.apple.mpegurl');

            stopAvPlay();
            stopHtml5();

            if (isHls && !nativeHls && canUseAvPlay()) {
                startAvPlay(url, seekSeconds || 0);
            } else {
                startHtml5(url, seekSeconds || 0, isHls && !nativeHls);
            }
        }

        function startHtml5(url, seekSeconds, mayFailHls) {
            state.mode = 'html5';
            videoEl.style.display = 'block';
            videoEl.src = url;
            videoEl.playbackRate = state.isLive ? 1 : state.speed;
            state.startTime = seekSeconds || 0;
            state.paused = false;
            updatePlayBtn();

            var p = videoEl.play();
            if (p && typeof p.catch === 'function') {
                p.catch(function (err) {
                    if (mayFailHls) {
                        showError('Live HLS (.m3u8) needs a Samsung TV or Safari. Stream URL: ' + url);
                    } else if (err && err.name !== 'AbortError') {
                        showError('Could not start playback: ' + (err.message || err.name));
                    }
                });
            }
        }

        function startAvPlay(url, seekSeconds) {
            state.mode = 'avplay';
            avEl.style.display = 'block';
            state.paused = false;
            state.avCurrentSec = seekSeconds || 0;
            state.avDurationSec = 0;
            updatePlayBtn();

            try {
                var av = global.webapis.avplay;
                av.open(url);
                av.setDisplayRect(0, 0, global.innerWidth || 1920, global.innerHeight || 1080);
                av.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX');
                av.setListener({
                    onbufferingstart: function () { setSpinner(true, 'Buffering…'); },
                    onbufferingcomplete: function () { setSpinner(false); },
                    oncurrentplaytime: function (ms) {
                        state.avCurrentSec = ms / 1000;
                        if (!state.isLive) {
                            updateTimeUi(state.avCurrentSec, state.avDurationSec);
                            renderSubtitlesAt(state.avCurrentSec);
                        }
                    },
                    onstreamcompleted: function () {
                        if (!state.isLive) {
                            persistProgress();
                            close();
                        }
                    },
                    onerror: function (errType) {
                        showError('Samsung AVPlay error: ' + errType);
                    }
                });
                av.prepareAsync(function () {
                    setSpinner(false);
                    try {
                        state.avDurationSec = (av.getDuration() || 0) / 1000;
                        if (!state.isLive && seekSeconds > 2) {
                            av.seekTo(Math.floor(seekSeconds * 1000));
                        }
                        av.play();
                    } catch (e) {
                        showError('AVPlay start failed: ' + e.message);
                    }
                }, function (err) {
                    showError('AVPlay prepare failed: ' + (err && err.message ? err.message : String(err)));
                });
            } catch (err) {
                showError('AVPlay init failed: ' + err.message);
            }
        }

        function open(options) {
            state.open = true;
            state.isLive = !!options.isLive;
            state.eventObj = options.eventObj || null;

            state.recordings = options.recordings || [];
            state.audioOptions = options.audioOptions || [];
            state.audioIndex = Math.max(0, Math.min(options.audioIndex || 0, Math.max(0, state.audioOptions.length - 1)));
            state.qualityOptions = options.qualityOptions || [];
            state.qualityIndex = Math.max(0, Math.min(options.qualityIndex || 0, Math.max(0, state.qualityOptions.length - 1)));

            state.liveTracks = options.liveTracks || [];
            state.liveTrackIndex = Math.max(0, Math.min(options.liveTrackIndex || 0, Math.max(0, state.liveTracks.length - 1)));

            state.subtitles = options.subtitles || [];
            state.subtitleIndex = (typeof options.subtitleIndex === 'number') ? options.subtitleIndex : -1;
            if (state.subtitleIndex >= state.subtitles.length) state.subtitleIndex = -1;

            state.paused = false;
            state.seekStreak = 0;
            state.lastSeekDir = 0;

            titleEl.textContent = options.title || (state.eventObj && state.eventObj.title) || 'Playing';
            livePill.classList.toggle('hidden', !state.isLive);
            progressSection.classList.toggle('hidden', state.isLive);

            updateClock();
            clearInterval(state.clockTimer);
            state.clockTimer = setInterval(updateClock, 15000);

            overlay.classList.remove('hidden');
            showOsd(false);
            updateTimeUi(options.startTime || 0, (state.eventObj && (state.eventObj.duration || state.eventObj.length)) || 0);

            clearInterval(state.saveTimer);
            state.saveTimer = setInterval(persistProgress, 5000);

            loadActiveSubtitle();
            startCurrentStream(options.startTime || 0);

            if (callbacks && callbacks.onFocusElement) {
                callbacks.onFocusElement(state.isLive ? btnPlay : seekbarEl);
            }
        }

        function close() {
            if (!state.open) return;
            persistProgress();
            clearTimeout(state.osdTimer);
            clearTimeout(state.hudTimer);
            clearInterval(state.saveTimer);
            clearInterval(state.clockTimer);
            stopAvPlay();
            stopHtml5();
            hideError();
            setSpinner(false);
            centerHud.classList.add('hidden');
            subContainer.classList.add('hidden');
            subTextEl.textContent = '';
            state.lastRenderedSub = '';
            state.open = false;
            overlay.classList.add('hidden');
            if (callbacks && callbacks.onClose) {
                callbacks.onClose({
                    audioIndex: state.audioIndex,
                    qualityIndex: state.qualityIndex,
                    subtitleIndex: state.subtitleIndex
                });
            }
        }

        function togglePlay() {
            if (!state.open) return;
            if (state.mode === 'avplay') {
                try {
                    if (state.paused) {
                        global.webapis.avplay.play();
                        state.paused = false;
                        flashHud('▶', 'Play');
                        showOsd(false);
                    } else {
                        global.webapis.avplay.pause();
                        state.paused = true;
                        flashHud('⏸', 'Paused');
                        showOsd(true);
                    }
                } catch (e) { /* ignore */ }
            } else {
                if (videoEl.paused) {
                    videoEl.play();
                    state.paused = false;
                    flashHud('▶', 'Play');
                    showOsd(false);
                } else {
                    videoEl.pause();
                    state.paused = true;
                    persistProgress();
                    flashHud('⏸', 'Paused');
                    showOsd(true);
                }
            }
            updatePlayBtn();
        }

        function pause() {
            if (!state.open || state.paused) return;
            togglePlay();
        }

        function play() {
            if (!state.open || !state.paused) return;
            togglePlay();
        }

        function seekWithAccel(dir) {
            var now = Date.now();
            if (dir === state.lastSeekDir && (now - state.lastSeekAt) < 700) {
                state.seekStreak++;
            } else {
                state.seekStreak = 1;
            }
            state.lastSeekDir = dir;
            state.lastSeekAt = now;

            var step = 15;
            if (state.seekStreak >= 6) step = 60;
            else if (state.seekStreak >= 3) step = 30;
            seekBy(dir * step);
        }

        function seekBy(deltaSec) {
            if (!state.open || state.isLive) return;
            showOsd(false);
            var dur = getDuration();
            var target = Math.max(0, getCurrentTime() + deltaSec);
            if (dur > 0) target = Math.min(dur - 1, target);

            if (state.mode === 'avplay') {
                try {
                    global.webapis.avplay.seekTo(Math.floor(target * 1000));
                    state.avCurrentSec = target;
                } catch (e) { /* ignore */ }
            } else {
                videoEl.currentTime = target;
            }
            updateTimeUi(target, dur);
            renderSubtitlesAt(target);

            var absDelta = Math.abs(Math.round(deltaSec));
            var deltaLabel = absDelta >= 60 && absDelta % 60 === 0 ? ((absDelta / 60) + 'm') : (absDelta + 's');
            flashHud(deltaSec > 0 ? ('+' + deltaLabel + ' »') : ('« -' + deltaLabel), Api.formatDuration(target));
        }

        function restart() {
            if (!state.open || state.isLive) return;
            seekBy(-getCurrentTime());
            if (state.paused) play();
        }

        function cycleSpeed() {
            if (!state.open || state.isLive) return;
            var idx = SPEEDS.indexOf(state.speed);
            state.speed = SPEEDS[(idx + 1) % SPEEDS.length];
            btnSpeed.textContent = state.speed + '×';
            Api.Storage.savePrefs({ speed: state.speed });
            if (state.mode === 'html5') {
                videoEl.playbackRate = state.speed;
            }
            showOsd(false);
            flashHud(state.speed + '×', 'Speed');
        }

        function cycleSubtitles() {
            if (!state.open || state.isLive) return;
            if (!state.subtitles.length) {
                flashHud('CC', 'No subtitles available');
                return;
            }
            state.subtitleIndex++;
            if (state.subtitleIndex >= state.subtitles.length) {
                state.subtitleIndex = -1;
            }
            var chosen = state.subtitleIndex >= 0 ? state.subtitles[state.subtitleIndex] : null;
            Api.Storage.savePrefs({ subLang: chosen ? chosen.lang : 'off' });
            updateOptionButtons();
            loadActiveSubtitle();
            showOsd(false);
            flashHud('CC', chosen ? chosen.label : 'Off');
        }

        function cycleAudio() {
            if (!state.open) return;
            if (state.isLive) {
                if (state.liveTracks.length <= 1) return;
                state.liveTrackIndex = (state.liveTrackIndex + 1) % state.liveTracks.length;
                var lt = state.liveTracks[state.liveTrackIndex];
                flashHud('LIVE', lt.shortLabel || lt.label);
                startCurrentStream(0);
                return;
            }
            if (state.audioOptions.length <= 1) return;
            var pos = getCurrentTime();
            state.audioIndex = (state.audioIndex + 1) % state.audioOptions.length;
            var aOpt = state.audioOptions[state.audioIndex];
            Api.Storage.savePrefs({ lang: aOpt.isOriginal ? 'original' : aOpt.code });
            flashHud('🔊', aOpt.label);
            startCurrentStream(pos);
        }

        function cycleQuality() {
            if (!state.open || state.isLive || state.qualityOptions.length <= 1) return;
            var pos = getCurrentTime();
            state.qualityIndex = (state.qualityIndex + 1) % state.qualityOptions.length;
            var qOpt = state.qualityOptions[state.qualityIndex];
            Api.Storage.savePrefs({ quality: qOpt.key });
            flashHud(qOpt.key.toUpperCase(), qOpt.label);
            startCurrentStream(pos);
        }

        // HTML5 video events
        videoEl.addEventListener('loadedmetadata', function () {
            if (state.startTime > 2 && !state.isLive && isFinite(videoEl.duration)) {
                var t = Math.min(state.startTime, Math.max(0, videoEl.duration - 5));
                videoEl.currentTime = t;
                flashHud('▶', 'Resumed ' + Api.formatDuration(t));
            }
            state.startTime = 0;
            videoEl.playbackRate = state.isLive ? 1 : state.speed;
            updateTimeUi(videoEl.currentTime, videoEl.duration);
            renderSubtitlesAt(videoEl.currentTime);
        });

        videoEl.addEventListener('playing', function () {
            setSpinner(false);
            state.paused = false;
            updatePlayBtn();
            showOsd(false);
        });

        videoEl.addEventListener('waiting', function () {
            if (state.open) setSpinner(true, 'Buffering…');
        });

        videoEl.addEventListener('canplay', function () {
            setSpinner(false);
        });

        videoEl.addEventListener('pause', function () {
            if (!state.open) return;
            state.paused = true;
            updatePlayBtn();
            showOsd(true);
        });

        videoEl.addEventListener('timeupdate', function () {
            if (!state.open || state.isLive) return;
            updateTimeUi(videoEl.currentTime, videoEl.duration);
            renderSubtitlesAt(videoEl.currentTime);
        });

        videoEl.addEventListener('ended', function () {
            if (!state.open || state.isLive) return;
            persistProgress();
            if (callbacks && callbacks.onToast) callbacks.onToast('Talk finished');
            close();
        });

        videoEl.addEventListener('error', function () {
            if (!state.open) return;
            var media = getActiveMediaUrlAndMime();
            var isHls = media && /\.m3u8(\?|$)/i.test(media.url);
            if (isHls) {
                showError('Browser cannot natively play HLS (.m3u8). Open on Samsung TV or Safari. URL: ' + media.url);
            } else {
                showError('Video playback failed. Try switching quality or audio track.');
            }
        });

        // Click / pointer handlers
        btnPlay.addEventListener('click', togglePlay);
        btnSubs.addEventListener('click', cycleSubtitles);
        btnAudio.addEventListener('click', cycleAudio);
        btnQuality.addEventListener('click', cycleQuality);
        btnSpeed.addEventListener('click', cycleSpeed);
        btnRestart.addEventListener('click', restart);
        errRetryBtn.addEventListener('click', function () {
            startCurrentStream(state.isLive ? 0 : getCurrentTime());
        });
        errBackBtn.addEventListener('click', close);

        seekbarEl.addEventListener('click', function (e) {
            if (state.isLive) return;
            var rect = seekbarEl.getBoundingClientRect();
            var ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            var dur = getDuration();
            if (dur > 0) {
                seekBy(ratio * dur - getCurrentTime());
            }
        });

        videoEl.addEventListener('click', function () {
            if (state.open) togglePlay();
        });

        overlay.addEventListener('mousemove', function () {
            if (state.open) showOsd(false);
        });

        function visibleControlButtons() {
            var all = [btnPlay, btnSubs, btnAudio, btnQuality, btnSpeed, btnRestart];
            return all.filter(function (el) {
                return !el.classList.contains('hidden');
            });
        }

        function handleKeyDown(e) {
            if (!state.open) return false;
            var code = e.keyCode || e.which;
            var key = e.key || '';

            // Error dialog active
            if (!errorEl.classList.contains('hidden')) {
                if (code === 10009 || key === 'Escape' || key === 'Backspace' || code === 413) {
                    close();
                    return true;
                }
                if (key === 'ArrowLeft' || key === 'ArrowRight') {
                    var target = (document.activeElement === errRetryBtn) ? errBackBtn : errRetryBtn;
                    callbacks.onFocusElement(target);
                    return true;
                }
                if (key === 'Enter') {
                    if (document.activeElement && document.activeElement.click) {
                        document.activeElement.click();
                    }
                    return true;
                }
                return true;
            }

            // MediaStop always exits immediately
            if (code === 413 || key === 'MediaStop') {
                close();
                return true;
            }

            // Back hides the OSD first when visible; exits video only when OSD is hidden
            if (code === 10009 || key === 'Escape' || key === 'Backspace') {
                if (state.osdVisible) {
                    hideOsd(true);
                } else {
                    close();
                }
                return true;
            }

            // Dedicated TV Media Keys & Subtitle shortcut (Yellow key or 'c')
            if (code === 415 || key === 'MediaPlay') { play(); return true; }
            if (code === 19 || key === 'MediaPause') { pause(); return true; }
            if (code === 10252 || key === 'MediaPlayPause' || key === ' ') { togglePlay(); return true; }
            if (code === 412 || key === 'MediaRewind') { seekBy(-60); return true; }
            if (code === 417 || key === 'MediaFastForward') { seekBy(60); return true; }
            if (code === 405 || key === 'c' || key === 'C') { cycleSubtitles(); return true; }

            var btns = visibleControlButtons();

            // When OSD is hidden: intuitive zero-friction TV controls
            if (!state.osdVisible) {
                if (key === 'ArrowLeft') {
                    seekWithAccel(-1);
                    if (!state.isLive) callbacks.onFocusElement(seekbarEl);
                    return true;
                }
                if (key === 'ArrowRight') {
                    seekWithAccel(1);
                    if (!state.isLive) callbacks.onFocusElement(seekbarEl);
                    return true;
                }
                if (key === 'Enter') {
                    togglePlay();
                    return true;
                }
                if (key === 'ArrowUp') {
                    showOsd(false);
                    callbacks.onFocusElement(state.isLive ? (btns[0] || btnPlay) : seekbarEl);
                    return true;
                }
                if (key === 'ArrowDown') {
                    showOsd(false);
                    callbacks.onFocusElement(btns[0] || btnPlay);
                    return true;
                }
                return true;
            }

            // OSD is visible
            showOsd(false);
            var active = document.activeElement;
            var idx = btns.indexOf(active);

            if (active === seekbarEl) {
                if (key === 'ArrowLeft') { seekWithAccel(-1); return true; }
                if (key === 'ArrowRight') { seekWithAccel(1); return true; }
                if (key === 'ArrowDown') {
                    callbacks.onFocusElement(btns[0] || btnPlay);
                    return true;
                }
                if (key === 'ArrowUp') {
                    hideOsd(true);
                    return true;
                }
                if (key === 'Enter') {
                    togglePlay();
                    return true;
                }
                return true;
            }

            if (key === 'ArrowUp') {
                if (!state.isLive) {
                    callbacks.onFocusElement(seekbarEl);
                } else {
                    hideOsd(true);
                }
                return true;
            }
            if (key === 'ArrowLeft') {
                var prev = idx > 0 ? btns[idx - 1] : btns[btns.length - 1];
                callbacks.onFocusElement(prev);
                return true;
            }
            if (key === 'ArrowRight') {
                var next = (idx >= 0 && idx < btns.length - 1) ? btns[idx + 1] : btns[0];
                callbacks.onFocusElement(next);
                return true;
            }
            if (key === 'Enter') {
                if (active && active.click && idx !== -1) {
                    active.click();
                } else {
                    togglePlay();
                }
                return true;
            }
            return true;
        }

        return {
            open: open,
            close: close,
            isOpen: function () { return state.open; },
            handleKeyDown: handleKeyDown
        };
    }

    global.CCCPlayer = {
        create: createPlayer
    };
})(window);
