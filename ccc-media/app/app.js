(function (global) {
    'use strict';

    var Api = global.CCCApi;

    // DOM references
    var navCongresses = document.getElementById('nav-congresses');
    var liveBadge = document.getElementById('live-badge');
    var continueBadge = document.getElementById('continue-badge');

    var viewTitle = document.getElementById('view-title');
    var viewSubtitle = document.getElementById('view-subtitle');
    var searchBox = document.getElementById('search-box');
    var searchInput = document.getElementById('search-input');
    var searchGoBtn = document.getElementById('search-go');
    var searchClearBtn = document.getElementById('search-clear');
    var filterBar = document.getElementById('filter-bar');
    var contentScroll = document.getElementById('content-scroll');
    var statusBox = document.getElementById('status-box');
    var gridEl = document.getElementById('grid');

    // Compact Detail Modal DOM
    var detailModal = document.getElementById('detail-modal');
    var detailPoster = document.getElementById('detail-poster');
    var detailDuration = document.getElementById('detail-duration');
    var detailLangBadge = document.getElementById('detail-lang-badge');
    var detailConf = document.getElementById('detail-conf');
    var detailTitle = document.getElementById('detail-title');
    var detailSubtitle = document.getElementById('detail-subtitle');
    var detailMeta = document.getElementById('detail-meta');
    var btnPlayPrimary = document.getElementById('btn-play-primary');
    var btnPlayRestart = document.getElementById('btn-play-restart');
    var btnDetailClose = document.getElementById('btn-detail-close');
    var optAudioBtn = document.getElementById('opt-audio');
    var optQualityBtn = document.getElementById('opt-quality');
    var optSubsBtn = document.getElementById('opt-subs');
    var optLoadingEl = document.getElementById('opt-loading');
    var detailDesc = document.getElementById('detail-desc');
    var toastEl = document.getElementById('toast');

    var SORTS = [
        { id: 'newest', label: 'Sort: Newest' },
        { id: 'popular', label: 'Sort: Popular' },
        { id: 'oldest', label: 'Sort: Oldest' },
        { id: 'title', label: 'Sort: A–Z' },
        { id: 'duration', label: 'Sort: Longest' }
    ];

    var state = {
        mode: 'conference', // 'conference' | 'live' | 'recent' | 'continue' | 'search' | 'all-conferences'
        acronym: '40c3',
        conferenceObj: null,
        conferencesData: null,
        rawEvents: [],
        filteredEvents: [],
        liveRooms: [],
        sort: 'newest',
        langFilter: 'all',
        dayFilter: 'all',
        localFilter: '',
        searchQuery: '',
        requestSeq: 0,

        // Detail modal state
        detailOpen: false,
        detailEvent: null,
        detailRecordings: [],
        detailAudioOptions: [],
        detailAudioIdx: 0,
        detailQualityOptions: [],
        detailQualityIdx: 0,
        detailSubtitles: [],
        detailSubIdx: -1, // -1 = Off

        lastFocusedBeforeDetail: null,
        focusedEl: null,
        toastTimer: null
    };

    var player = global.CCCPlayer.create({
        onToast: showToast,
        onFocusElement: setFocus,
        onClose: function (finalTrackState) {
            updateContinueBadge();
            if (state.mode === 'continue') {
                loadContinueWatching(false);
            } else {
                refreshVisibleCardProgress();
            }
            if (state.detailOpen && state.detailEvent) {
                if (finalTrackState) {
                    if (typeof finalTrackState.audioIndex === 'number') state.detailAudioIdx = finalTrackState.audioIndex;
                    if (typeof finalTrackState.qualityIndex === 'number') state.detailQualityIdx = finalTrackState.qualityIndex;
                    if (typeof finalTrackState.subtitleIndex === 'number') state.detailSubIdx = finalTrackState.subtitleIndex;
                    renderDetailOptionPills();
                }
                refreshDetailResumeButtons();
                setFocus(btnPlayPrimary);
            } else if (state.lastFocusedBeforeDetail) {
                setFocus(state.lastFocusedBeforeDetail);
            }
        }
    });

    function showToast(msg) {
        toastEl.textContent = msg;
        toastEl.classList.remove('hidden');
        clearTimeout(state.toastTimer);
        state.toastTimer = setTimeout(function () {
            toastEl.classList.add('hidden');
        }, 2800);
    }

    function setFocus(el) {
        if (!el || el.classList.contains('hidden')) return;
        if (state.focusedEl && state.focusedEl !== el) {
            state.focusedEl.classList.remove('focused');
        }
        state.focusedEl = el;
        el.classList.add('focused');
        try {
            el.focus({ preventScroll: true });
        } catch (e) {
            try { el.focus(); } catch (e2) { /* ignore */ }
        }
        if (typeof el.scrollIntoView === 'function') {
            try {
                el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
            } catch (e) {
                el.scrollIntoView(false);
            }
        }
    }

    function registerTizenKeys() {
        try {
            if (global.tizen && global.tizen.tvinputdevice) {
                var keys = [
                    'MediaPlay', 'MediaPause', 'MediaPlayPause', 'MediaStop',
                    'MediaFastForward', 'MediaRewind',
                    'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue'
                ];
                if (typeof global.tizen.tvinputdevice.registerKeyBatch === 'function') {
                    global.tizen.tvinputdevice.registerKeyBatch(keys);
                } else {
                    for (var i = 0; i < keys.length; i++) {
                        global.tizen.tvinputdevice.registerKey(keys[i]);
                    }
                }
            }
        } catch (e) {
            // Non-Tizen environment
        }
    }

    function exitApp() {
        try {
            if (global.tizen && global.tizen.application) {
                global.tizen.application.getCurrentApplication().exit();
            }
        } catch (e) { /* ignore */ }
    }

    function setActiveNav(selector) {
        var all = document.querySelectorAll('#sidebar .nav-item');
        for (var i = 0; i < all.length; i++) {
            all[i].classList.remove('active');
        }
        var target = document.querySelector(selector);
        if (target) target.classList.add('active');
    }

    function showStatus(html, withSpinner) {
        gridEl.innerHTML = '';
        statusBox.innerHTML = (withSpinner ? '<div class="spinner"></div>' : '') + '<div>' + html + '</div>';
        statusBox.classList.remove('hidden');
    }

    function hideStatus() {
        statusBox.classList.add('hidden');
        statusBox.innerHTML = '';
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function updateContinueBadge() {
        var items = Api.Storage.getContinueWatching();
        if (items.length > 0) {
            continueBadge.textContent = String(items.length);
            continueBadge.classList.remove('hidden');
        } else {
            continueBadge.classList.add('hidden');
        }
    }

    function buildCongressSidebar(confsData) {
        navCongresses.innerHTML = '';
        var list = confsData.congresses || [];
        if (!list.length) {
            navCongresses.innerHTML = '<div class="nav-placeholder">No congresses found</div>';
            return;
        }
        var frag = document.createDocumentFragment();
        for (var i = 0; i < list.length; i++) {
            var c = list[i];
            if ((c.acronym || '').toLowerCase() === '40c3') continue;
            var btn = document.createElement('button');
            btn.className = 'nav-item focusable';
            btn.setAttribute('data-nav', 'conference');
            btn.setAttribute('data-acronym', c.acronym);
            var shortName = (c.acronym || '').toUpperCase();
            if (shortName === 'RC3') shortName = 'rC3';
            else if (shortName === 'RC3-2021') shortName = 'rC3 2021';
            btn.innerHTML =
                '<span class="nav-label">' + escapeHtml(shortName + (c.title && c.title.indexOf(':') !== -1 ? ' · ' + c.title.split(':').slice(1).join(':').trim() : '')) + '</span>' +
                '<span class="nav-year">' + escapeHtml(c._year || '') + '</span>';
            if (state.mode === 'conference' && state.acronym.toLowerCase() === (c.acronym || '').toLowerCase()) {
                btn.classList.add('active');
            }
            frag.appendChild(btn);
        }
        navCongresses.appendChild(frag);
    }

    function extractDays(events) {
        var set = {};
        for (var i = 0; i < events.length; i++) {
            var tags = events[i].tags || [];
            for (var t = 0; t < tags.length; t++) {
                if (/^Day\s+\d+$/i.test(tags[t])) {
                    set[tags[t]] = true;
                }
            }
        }
        return Object.keys(set).sort(function (a, b) {
            var na = parseInt(a.replace(/\D+/g, ''), 10) || 0;
            var nb = parseInt(b.replace(/\D+/g, ''), 10) || 0;
            return na - nb;
        });
    }

    function extractLanguages(events) {
        var counts = {};
        for (var i = 0; i < events.length; i++) {
            var lang = (events[i].original_language || '').toLowerCase().split('-')[0];
            if (lang) counts[lang] = (counts[lang] || 0) + 1;
        }
        return Object.keys(counts).sort(function (a, b) {
            return counts[b] - counts[a];
        });
    }

    function renderFilterBar() {
        if (state.mode !== 'conference' && state.mode !== 'recent') {
            filterBar.classList.add('hidden');
            filterBar.innerHTML = '';
            return;
        }

        var langs = extractLanguages(state.rawEvents);
        var days = state.mode === 'conference' ? extractDays(state.rawEvents) : [];
        var frag = document.createDocumentFragment();

        var sortObj = SORTS[0];
        for (var s = 0; s < SORTS.length; s++) {
            if (SORTS[s].id === state.sort) sortObj = SORTS[s];
        }
        var sortBtn = document.createElement('button');
        sortBtn.className = 'pill-btn focusable';
        sortBtn.setAttribute('data-action', 'cycle-sort');
        sortBtn.textContent = sortObj.label;
        frag.appendChild(sortBtn);

        if (langs.length > 1) {
            var sep1 = document.createElement('div');
            sep1.className = 'filter-sep';
            frag.appendChild(sep1);

            var allLangBtn = document.createElement('button');
            allLangBtn.className = 'pill-btn focusable' + (state.langFilter === 'all' ? ' active' : '');
            allLangBtn.setAttribute('data-action', 'lang');
            allLangBtn.setAttribute('data-val', 'all');
            allLangBtn.textContent = 'All Languages';
            frag.appendChild(allLangBtn);

            for (var l = 0; l < Math.min(langs.length, 4); l++) {
                var code = langs[l];
                var lbtn = document.createElement('button');
                lbtn.className = 'pill-btn focusable' + (state.langFilter === code ? ' active' : '');
                lbtn.setAttribute('data-action', 'lang');
                lbtn.setAttribute('data-val', code);
                lbtn.textContent = Api.langName(code);
                frag.appendChild(lbtn);
            }
        }

        if (days.length > 1) {
            var sep2 = document.createElement('div');
            sep2.className = 'filter-sep';
            frag.appendChild(sep2);

            var allDayBtn = document.createElement('button');
            allDayBtn.className = 'pill-btn focusable' + (state.dayFilter === 'all' ? ' active' : '');
            allDayBtn.setAttribute('data-action', 'day');
            allDayBtn.setAttribute('data-val', 'all');
            allDayBtn.textContent = 'All Days';
            frag.appendChild(allDayBtn);

            for (var d = 0; d < days.length; d++) {
                var day = days[d];
                var dbtn = document.createElement('button');
                dbtn.className = 'pill-btn focusable' + (state.dayFilter === day ? ' active' : '');
                dbtn.setAttribute('data-action', 'day');
                dbtn.setAttribute('data-val', day);
                dbtn.textContent = day;
                frag.appendChild(dbtn);
            }
        }

        filterBar.innerHTML = '';
        filterBar.appendChild(frag);
        filterBar.classList.remove('hidden');
    }

    function applyEventFiltersAndRender(focusGrid) {
        var list = state.rawEvents.slice();

        if (state.langFilter !== 'all') {
            list = list.filter(function (ev) {
                var l = (ev.original_language || '').toLowerCase();
                return l === state.langFilter || l.indexOf(state.langFilter + '-') === 0;
            });
        }

        if (state.dayFilter !== 'all') {
            list = list.filter(function (ev) {
                return Array.isArray(ev.tags) && ev.tags.indexOf(state.dayFilter) !== -1;
            });
        }

        if (state.localFilter) {
            var q = state.localFilter.toLowerCase();
            list = list.filter(function (ev) {
                var hay = [
                    ev.title || '',
                    ev.subtitle || '',
                    (ev.persons || []).join(' '),
                    (ev.tags || []).join(' ')
                ].join(' ').toLowerCase();
                return hay.indexOf(q) !== -1;
            });
        }

        if (state.sort === 'newest') {
            list.sort(function (a, b) {
                return (b.date || b.release_date || '').localeCompare(a.date || a.release_date || '');
            });
        } else if (state.sort === 'oldest') {
            list.sort(function (a, b) {
                return (a.date || a.release_date || '').localeCompare(b.date || b.release_date || '');
            });
        } else if (state.sort === 'popular') {
            list.sort(function (a, b) {
                return (b.view_count || 0) - (a.view_count || 0);
            });
        } else if (state.sort === 'title') {
            list.sort(function (a, b) {
                return (a.title || '').localeCompare(b.title || '');
            });
        } else if (state.sort === 'duration') {
            list.sort(function (a, b) {
                return (b.duration || b.length || 0) - (a.duration || a.length || 0);
            });
        }

        state.filteredEvents = list;
        if (state.mode === 'conference' && state.conferenceObj) {
            var total = state.rawEvents.length;
            var shown = list.length;
            var countLabel = shown === total ? (total + ' talks') : (shown + ' of ' + total + ' talks');
            var yr = state.conferenceObj._year || (state.conferenceObj.slug || '').match(/(19|20)\d{2}/);
            viewSubtitle.textContent = countLabel + (yr ? (' · ' + (Array.isArray(yr) ? yr[0] : yr)) : '');
        }
        renderTalkCards(list, focusGrid);
    }

    function renderTalkCards(events, focusFirst) {
        if (!events || !events.length) {
            showStatus('No talks match the current filter.', false);
            return;
        }
        hideStatus();
        gridEl.innerHTML = '';
        var allProgress = Api.Storage.getAllProgress();
        var frag = document.createDocumentFragment();

        for (var i = 0; i < events.length; i++) {
            var ev = events[i];
            var card = document.createElement('button');
            card.className = 'card focusable';
            card.setAttribute('data-card-type', 'talk');
            card.setAttribute('data-index', String(i));
            card.setAttribute('data-guid', ev.guid || '');

            var dur = ev.duration || ev.length || 0;
            var lang = Api.langBadge(ev.original_language);
            var prog = ev.guid ? allProgress[ev.guid] : null;
            var pct = 0;
            if (prog && prog.duration > 0) {
                pct = Math.min(100, Math.round((prog.position / prog.duration) * 100));
            }
            var speakers = (ev.persons && ev.persons.length) ? ev.persons.join(', ') : (ev.conference_title || '');
            var views = Api.formatViews(ev.view_count);
            var dateStr = Api.formatDate(ev.date || ev.release_date);

            card.innerHTML =
                '<div class="thumb-wrap">' +
                    (ev.thumb_url ? '<img loading="lazy" src="' + escapeHtml(ev.thumb_url) + '" alt="">' : '') +
                    (lang ? '<span class="thumb-lang">' + escapeHtml(lang) + '</span>' : '') +
                    (prog && prog.completed ? '<span class="thumb-watched">WATCHED</span>' : '') +
                    (dur ? '<span class="thumb-duration">' + escapeHtml(Api.formatDuration(dur)) + '</span>' : '') +
                    (pct > 2 ? '<div class="card-progress"><div class="card-progress-fill" style="width:' + pct + '%"></div></div>' : '') +
                '</div>' +
                '<div class="card-body">' +
                    '<div class="card-title">' + escapeHtml(ev.title) + '</div>' +
                    '<div class="card-meta">' + escapeHtml(speakers || 'CCC') + '</div>' +
                    '<div class="card-submeta">' +
                        '<span>' + escapeHtml(dateStr) + '</span>' +
                        '<span>' + escapeHtml(views) + '</span>' +
                    '</div>' +
                '</div>';

            frag.appendChild(card);
        }

        gridEl.appendChild(frag);
        contentScroll.scrollTop = 0;

        if (focusFirst && gridEl.firstElementChild) {
            setFocus(gridEl.firstElementChild);
        }
    }

    function refreshVisibleCardProgress() {
        var allProgress = Api.Storage.getAllProgress();
        var cards = gridEl.querySelectorAll('.card[data-guid]');
        for (var i = 0; i < cards.length; i++) {
            var c = cards[i];
            var guid = c.getAttribute('data-guid');
            var prog = allProgress[guid];
            if (!prog) continue;
            var wrap = c.querySelector('.thumb-wrap');
            if (!wrap) continue;
            var existingBar = wrap.querySelector('.card-progress');
            if (existingBar) existingBar.parentNode.removeChild(existingBar);
            var existingBadge = wrap.querySelector('.thumb-watched');
            if (existingBadge) existingBadge.parentNode.removeChild(existingBadge);
            if (prog.completed) {
                var b = document.createElement('span');
                b.className = 'thumb-watched';
                b.textContent = 'WATCHED';
                wrap.appendChild(b);
            }
            if (prog.duration > 0) {
                var pct = Math.min(100, Math.round((prog.position / prog.duration) * 100));
                if (pct > 2) {
                    var bar = document.createElement('div');
                    bar.className = 'card-progress';
                    bar.innerHTML = '<div class="card-progress-fill" style="width:' + pct + '%"></div>';
                    wrap.appendChild(bar);
                }
            }
        }
    }

    function renderConferenceCards(confs, focusFirst) {
        if (!confs || !confs.length) {
            showStatus('No conferences match "' + escapeHtml(state.searchQuery) + '".', false);
            return;
        }
        hideStatus();
        gridEl.innerHTML = '';
        var frag = document.createDocumentFragment();
        var cap = Math.min(confs.length, 160);

        for (var i = 0; i < cap; i++) {
            var c = confs[i];
            var card = document.createElement('button');
            card.className = 'card focusable';
            card.setAttribute('data-card-type', 'conference');
            card.setAttribute('data-acronym', c.acronym);

            card.innerHTML =
                '<div class="thumb-wrap conf-thumb">' +
                    (c.logo_url ? '<img loading="lazy" src="' + escapeHtml(c.logo_url) + '" alt="">' : '') +
                    (c._year ? '<span class="thumb-lang">' + escapeHtml(c._year) + '</span>' : '') +
                '</div>' +
                '<div class="card-body">' +
                    '<div class="card-title">' + escapeHtml(c.title || c.acronym) + '</div>' +
                    '<div class="card-meta">' + escapeHtml(c.acronym) + '</div>' +
                    '<div class="card-submeta">' +
                        '<span>' + escapeHtml(c.slug || '') + '</span>' +
                    '</div>' +
                '</div>';
            frag.appendChild(card);
        }

        gridEl.appendChild(frag);
        contentScroll.scrollTop = 0;
        if (focusFirst && gridEl.firstElementChild) {
            setFocus(gridEl.firstElementChild);
        }
    }

    function renderLiveCards(rooms, focusFirst) {
        if (!rooms || !rooms.length) {
            showStatus('No live CCC streams are currently broadcasting.', false);
            return;
        }
        hideStatus();
        gridEl.innerHTML = '';
        var frag = document.createDocumentFragment();

        for (var i = 0; i < rooms.length; i++) {
            var r = rooms[i];
            var card = document.createElement('button');
            card.className = 'card focusable';
            card.setAttribute('data-card-type', 'live');
            card.setAttribute('data-index', String(i));

            var nowStr = 'Live room';
            if (r.currentTalk) {
                if (r.currentTalk.special === 'gap') {
                    nowStr = 'Break / Pause';
                } else if (r.currentTalk.title) {
                    nowStr = 'Now: ' + r.currentTalk.title;
                }
            }

            card.innerHTML =
                '<div class="thumb-wrap">' +
                    (r.thumb_url ? '<img loading="lazy" src="' + escapeHtml(r.thumb_url) + '" alt="">' : '') +
                    '<span class="thumb-live">● LIVE</span>' +
                '</div>' +
                '<div class="card-body">' +
                    '<div class="card-title">' + escapeHtml(r.room) + '</div>' +
                    '<div class="card-meta">' + escapeHtml(nowStr) + '</div>' +
                    '<div class="card-submeta">' +
                        '<span>' + escapeHtml(r.conference) + '</span>' +
                        '<span>' + escapeHtml(r.group) + '</span>' +
                    '</div>' +
                '</div>';
            frag.appendChild(card);
        }

        gridEl.appendChild(frag);
        contentScroll.scrollTop = 0;
        if (focusFirst && gridEl.firstElementChild) {
            setFocus(gridEl.firstElementChild);
        }
    }

    // View Loaders
    function loadConference(acronym, focusGrid) {
        var seq = ++state.requestSeq;
        state.mode = 'conference';
        state.acronym = acronym;
        state.langFilter = 'all';
        state.dayFilter = 'all';
        state.localFilter = '';
        state.sort = 'newest';

        setActiveNav('#sidebar .nav-item[data-acronym="' + acronym + '"]');
        searchBox.classList.remove('hidden');
        searchInput.value = '';
        searchInput.placeholder = 'Filter talks in ' + acronym.toUpperCase() + '…';
        searchGoBtn.textContent = 'Filter';
        searchClearBtn.classList.add('hidden');
        filterBar.classList.add('hidden');

        viewTitle.textContent = acronym.toUpperCase();
        viewSubtitle.textContent = 'Loading talks…';
        showStatus('Loading ' + escapeHtml(acronym.toUpperCase()) + '…', true);

        Api.fetchConference(acronym).then(function (conf) {
            if (seq !== state.requestSeq) return;
            state.conferenceObj = conf;
            state.rawEvents = conf.events || [];
            viewTitle.textContent = conf.title || acronym.toUpperCase();
            renderFilterBar();
            applyEventFiltersAndRender(focusGrid);
        }).catch(function (err) {
            if (seq !== state.requestSeq) return;
            viewSubtitle.textContent = 'Failed to load';
            showStatus('Could not load ' + escapeHtml(acronym) + ': ' + escapeHtml(err.message), false);
        });
    }

    function loadLive(focusGrid) {
        var seq = ++state.requestSeq;
        state.mode = 'live';
        setActiveNav('#sidebar .nav-item[data-nav="live"]');
        searchBox.classList.add('hidden');
        filterBar.classList.add('hidden');
        viewTitle.textContent = 'Live Streams';
        viewSubtitle.textContent = 'streaming.media.ccc.de';
        showStatus('Checking live streams…', true);

        Api.fetchLiveStreams().then(function (rooms) {
            if (seq !== state.requestSeq) return;
            state.liveRooms = rooms;
            if (rooms.length > 0) {
                liveBadge.classList.remove('hidden');
                viewSubtitle.textContent = rooms[0].conference + ' · ' + rooms.length + ' live rooms';
            } else {
                liveBadge.classList.add('hidden');
                viewSubtitle.textContent = 'No active broadcasts';
            }
            renderLiveCards(rooms, focusGrid);
        }).catch(function (err) {
            if (seq !== state.requestSeq) return;
            showStatus('Could not load live streams: ' + escapeHtml(err.message), false);
        });
    }

    function loadRecent(focusGrid) {
        var seq = ++state.requestSeq;
        state.mode = 'recent';
        state.langFilter = 'all';
        state.dayFilter = 'all';
        state.localFilter = '';
        state.sort = 'newest';
        setActiveNav('#sidebar .nav-item[data-nav="recent"]');
        searchBox.classList.add('hidden');
        viewTitle.textContent = 'Recent Uploads';
        viewSubtitle.textContent = 'Latest talks published on media.ccc.de';
        showStatus('Loading recent uploads…', true);

        Api.fetchRecentEvents().then(function (events) {
            if (seq !== state.requestSeq) return;
            state.rawEvents = events || [];
            viewSubtitle.textContent = state.rawEvents.length + ' latest talks across all conferences';
            renderFilterBar();
            applyEventFiltersAndRender(focusGrid);
        }).catch(function (err) {
            if (seq !== state.requestSeq) return;
            showStatus('Could not load recent uploads: ' + escapeHtml(err.message), false);
        });
    }

    function loadContinueWatching(focusGrid) {
        state.requestSeq++;
        state.mode = 'continue';
        setActiveNav('#sidebar .nav-item[data-nav="continue"]');
        searchBox.classList.add('hidden');
        filterBar.classList.add('hidden');

        var items = Api.Storage.getWatchHistory();
        state.filteredEvents = items;
        viewTitle.textContent = 'Continue Watching';
        viewSubtitle.textContent = items.length ? (items.length + ' recently played talks') : 'Your watch history is empty';
        if (!items.length) {
            showStatus('Start watching a talk and it will appear here to resume anytime.', false);
        } else {
            renderTalkCards(items, focusGrid);
        }
    }

    function loadSearchView(focusInput) {
        state.requestSeq++;
        state.mode = 'search';
        setActiveNav('#sidebar .nav-item[data-nav="search"]');
        filterBar.classList.add('hidden');
        searchBox.classList.remove('hidden');
        searchInput.placeholder = 'Search all years (e.g. Security Nightmares, Rust, AI)…';
        searchGoBtn.textContent = 'Search';
        searchInput.value = state.searchQuery || '';
        searchClearBtn.classList.toggle('hidden', !state.searchQuery);

        viewTitle.textContent = 'Search All Years';
        viewSubtitle.textContent = 'Search the entire media.ccc.de archive';
        if (state.searchQuery) {
            runGlobalSearch(state.searchQuery, false);
        } else {
            showStatus('Type a query above and press Search to find talks from any year.', false);
        }
        if (focusInput) {
            setFocus(searchInput);
        }
    }

    function runGlobalSearch(query, focusGrid) {
        var q = String(query || '').trim();
        state.searchQuery = q;
        searchClearBtn.classList.toggle('hidden', !q);
        if (!q) {
            showStatus('Type a query above and press Search to find talks from any year.', false);
            return;
        }
        var seq = ++state.requestSeq;
        viewSubtitle.textContent = 'Searching for "' + q + '"…';
        showStatus('Searching media.ccc.de for "' + escapeHtml(q) + '"…', true);

        Api.searchEvents(q).then(function (events) {
            if (seq !== state.requestSeq) return;
            state.filteredEvents = events || [];
            viewSubtitle.textContent = state.filteredEvents.length + ' results for "' + q + '"';
            renderTalkCards(state.filteredEvents, focusGrid);
        }).catch(function (err) {
            if (seq !== state.requestSeq) return;
            showStatus('Search failed: ' + escapeHtml(err.message), false);
        });
    }

    function loadAllConferences(focusGrid) {
        var seq = ++state.requestSeq;
        state.mode = 'all-conferences';
        setActiveNav('#sidebar .nav-item[data-nav="all-conferences"]');
        filterBar.classList.add('hidden');
        searchBox.classList.remove('hidden');
        searchInput.value = '';
        searchInput.placeholder = 'Filter conferences (e.g. camp, gpn, fosdem, 36c3)…';
        searchGoBtn.textContent = 'Filter';
        searchClearBtn.classList.add('hidden');

        viewTitle.textContent = 'All Conferences';
        viewSubtitle.textContent = 'Loading conference catalog…';
        showStatus('Loading all CCC conferences…', true);

        Api.fetchConferences().then(function (data) {
            if (seq !== state.requestSeq) return;
            state.conferencesData = data;
            viewSubtitle.textContent = data.all.length + ' conferences (newest first)';
            renderConferenceCards(data.all, focusGrid);
        }).catch(function (err) {
            if (seq !== state.requestSeq) return;
            showStatus('Could not load conferences: ' + escapeHtml(err.message), false);
        });
    }

    // Compact Talk Detail Modal
    function openTalkDetail(summaryEvent, triggerEl) {
        state.lastFocusedBeforeDetail = triggerEl || state.focusedEl;
        state.detailOpen = true;
        state.detailEvent = summaryEvent;
        state.detailRecordings = [];
        state.detailAudioOptions = [];
        state.detailAudioIdx = 0;
        state.detailQualityOptions = [];
        state.detailQualityIdx = 0;
        state.detailSubtitles = [];
        state.detailSubIdx = -1;

        detailPoster.src = summaryEvent.poster_url || summaryEvent.thumb_url || '';
        detailDuration.textContent = Api.formatDuration(summaryEvent.duration || summaryEvent.length || 0);
        detailLangBadge.textContent = Api.langBadge(summaryEvent.original_language);
        detailLangBadge.classList.toggle('hidden', !summaryEvent.original_language);
        detailConf.textContent = summaryEvent.conference_title || state.acronym.toUpperCase();
        detailTitle.textContent = summaryEvent.title || '';
        detailSubtitle.textContent = summaryEvent.subtitle || '';
        detailSubtitle.classList.toggle('hidden', !summaryEvent.subtitle);

        var metaParts = [];
        if (summaryEvent.persons && summaryEvent.persons.length) metaParts.push(summaryEvent.persons.join(', '));
        if (summaryEvent.date || summaryEvent.release_date) metaParts.push(Api.formatDate(summaryEvent.date || summaryEvent.release_date));
        if (summaryEvent.view_count) metaParts.push(Api.formatViews(summaryEvent.view_count));
        detailMeta.textContent = metaParts.join(' · ');

        detailDesc.textContent = summaryEvent.description || 'Loading details…';
        detailDesc.scrollTop = 0;

        optAudioBtn.classList.add('hidden');
        optQualityBtn.classList.add('hidden');
        optSubsBtn.classList.add('hidden');
        optLoadingEl.textContent = 'Loading streams…';
        optLoadingEl.classList.remove('hidden');

        refreshDetailResumeButtons();
        detailModal.classList.remove('hidden');
        setFocus(btnPlayPrimary);

        var target = summaryEvent.url || summaryEvent.guid;
        Api.fetchEvent(target).then(function (full) {
            if (!state.detailOpen || !state.detailEvent || state.detailEvent.guid !== summaryEvent.guid) return;
            state.detailEvent = full;
            if (full.poster_url || full.thumb_url) {
                detailPoster.src = full.poster_url || full.thumb_url;
            }
            detailDesc.textContent = full.description || 'No description provided.';

            var prefs = Api.Storage.getPrefs();
            var recs = Api.extractVideoRecordings(full);
            var audioOpts = Api.extractAudioOptions(recs, full.original_language);
            var qualOpts = Api.extractQualityOptions(recs);
            var subs = Api.extractSubtitles(full);

            state.detailRecordings = recs;
            state.detailAudioOptions = audioOpts;
            state.detailQualityOptions = qualOpts;
            state.detailSubtitles = subs;

            // Choose default audio index
            state.detailAudioIdx = 0;
            if (prefs.lang && prefs.lang !== 'original') {
                for (var a = 0; a < audioOpts.length; a++) {
                    if (audioOpts[a].code === prefs.lang) {
                        state.detailAudioIdx = a;
                        break;
                    }
                }
            }

            // Choose default quality index
            state.detailQualityIdx = 0;
            for (var q = 0; q < qualOpts.length; q++) {
                if (qualOpts[q].key === prefs.quality) {
                    state.detailQualityIdx = q;
                    break;
                }
            }

            // Choose default subtitle index
            var chosenAudioCode = audioOpts[state.detailAudioIdx] ? audioOpts[state.detailAudioIdx].code : full.original_language;
            var defSub = Api.pickDefaultSubtitle(subs, chosenAudioCode, prefs);
            state.detailSubIdx = defSub ? subs.indexOf(defSub) : -1;

            optLoadingEl.classList.add('hidden');
            if (!recs.length) {
                optLoadingEl.textContent = 'No playable video streams available.';
                optLoadingEl.classList.remove('hidden');
            }
            renderDetailOptionPills();
        }).catch(function (err) {
            if (!state.detailOpen) return;
            optLoadingEl.textContent = 'Failed to load streams: ' + err.message;
            optLoadingEl.classList.remove('hidden');
        });
    }

    function refreshDetailResumeButtons() {
        var ev = state.detailEvent;
        var prog = (ev && ev.guid) ? Api.Storage.getProgress(ev.guid) : null;
        if (prog && !prog.completed && prog.position >= 15) {
            btnPlayPrimary.textContent = '▶ Resume ' + Api.formatDuration(prog.position);
            btnPlayRestart.classList.remove('hidden');
        } else {
            btnPlayPrimary.textContent = '▶ Play';
            btnPlayRestart.classList.add('hidden');
        }
    }

    function renderDetailOptionPills() {
        if (!state.detailRecordings.length) {
            optAudioBtn.classList.add('hidden');
            optQualityBtn.classList.add('hidden');
            optSubsBtn.classList.add('hidden');
            return;
        }

        // Audio pill: show only if multiple audio languages exist (or show single compact indicator)
        if (state.detailAudioOptions.length > 1) {
            var aOpt = state.detailAudioOptions[state.detailAudioIdx];
            optAudioBtn.textContent = 'Audio: ' + (aOpt ? aOpt.label : 'Original') + ' ▾';
            optAudioBtn.classList.remove('hidden');
        } else {
            optAudioBtn.classList.add('hidden');
        }

        // Quality pill: show only if both HD & SD exist
        if (state.detailQualityOptions.length > 1) {
            var qOpt = state.detailQualityOptions[state.detailQualityIdx];
            optQualityBtn.textContent = (qOpt ? qOpt.label : 'HD') + ' ▾';
            optQualityBtn.classList.remove('hidden');
        } else {
            optQualityBtn.classList.add('hidden');
        }

        // Subtitles pill: always visible so user sees whether CC is available
        optSubsBtn.classList.remove('hidden');
        if (!state.detailSubtitles.length) {
            optSubsBtn.textContent = 'CC: Unavailable';
            optSubsBtn.classList.remove('active-accent');
            optSubsBtn.classList.add('dimmed');
        } else if (state.detailSubIdx < 0) {
            optSubsBtn.textContent = 'CC: Off ▾';
            optSubsBtn.classList.remove('active-accent', 'dimmed');
        } else {
            var sub = state.detailSubtitles[state.detailSubIdx];
            optSubsBtn.textContent = 'CC: ' + sub.label + ' ▾';
            optSubsBtn.classList.add('active-accent');
            optSubsBtn.classList.remove('dimmed');
        }
    }

    function closeTalkDetail() {
        if (!state.detailOpen) return;
        state.detailOpen = false;
        detailModal.classList.add('hidden');
        if (state.lastFocusedBeforeDetail && document.body.contains(state.lastFocusedBeforeDetail)) {
            setFocus(state.lastFocusedBeforeDetail);
        } else if (gridEl.firstElementChild) {
            setFocus(gridEl.firstElementChild);
        }
    }

    function launchTalkPlayback(fromBeginning) {
        if (!state.detailRecordings.length) {
            showToast('Streams are still loading…');
            return;
        }
        var ev = state.detailEvent;
        var prog = (!fromBeginning && ev && ev.guid) ? Api.Storage.getProgress(ev.guid) : null;
        var startTime = (prog && !prog.completed && prog.position >= 15) ? prog.position : 0;

        var chosenAudio = state.detailAudioOptions[state.detailAudioIdx];
        var chosenQual = state.detailQualityOptions[state.detailQualityIdx];
        var chosenSub = state.detailSubIdx >= 0 ? state.detailSubtitles[state.detailSubIdx] : null;
        Api.Storage.savePrefs({
            lang: chosenAudio ? (chosenAudio.isOriginal ? 'original' : chosenAudio.code) : 'original',
            quality: chosenQual ? chosenQual.key : 'hd',
            subLang: state.detailSubtitles.length ? (chosenSub ? chosenSub.lang : 'off') : Api.Storage.getPrefs().subLang
        });

        player.open({
            isLive: false,
            eventObj: ev,
            title: ev.title,
            recordings: state.detailRecordings,
            audioOptions: state.detailAudioOptions,
            audioIndex: state.detailAudioIdx,
            qualityOptions: state.detailQualityOptions,
            qualityIndex: state.detailQualityIdx,
            subtitles: state.detailSubtitles,
            subtitleIndex: state.detailSubIdx,
            startTime: startTime
        });
    }

    function launchLiveRoom(room, triggerEl) {
        state.lastFocusedBeforeDetail = triggerEl || state.focusedEl;
        var tracks = (room.streams || []).map(function (st) {
            return {
                url: st.url,
                mimeType: 'application/vnd.apple.mpegurl',
                shortLabel: st.label || 'HLS',
                label: st.label + ' (' + st.tech + ')'
            };
        });
        player.open({
            isLive: true,
            eventObj: { conference_title: room.conference, persons: [room.group || 'Live'] },
            title: room.room + (room.currentTalk && room.currentTalk.title ? (' — ' + room.currentTalk.title) : ''),
            liveTracks: tracks,
            liveTrackIndex: 0,
            startTime: 0
        });
    }

    // Spatial / Directional Navigation Helpers
    function getGridColumns() {
        var cards = gridEl.children;
        if (cards.length < 2) return 1;
        var top0 = cards[0].getBoundingClientRect().top;
        var cols = 1;
        for (var i = 1; i < cards.length; i++) {
            if (Math.abs(cards[i].getBoundingClientRect().top - top0) < 10) {
                cols++;
            } else {
                break;
            }
        }
        return cols;
    }

    function visibleElements(list) {
        var res = [];
        for (var i = 0; i < list.length; i++) {
            var el = list[i];
            if (!el.classList.contains('hidden') && el.offsetParent !== null) {
                res.push(el);
            }
        }
        return res;
    }

    function handleDetailKeyDown(e) {
        var code = e.keyCode || e.which;
        var key = e.key || '';

        if (code === 10009 || key === 'Escape' || key === 'Backspace') {
            closeTalkDetail();
            return true;
        }
        if (code === 415 || code === 10252 || key === 'MediaPlay' || key === 'MediaPlayPause') {
            launchTalkPlayback(false);
            return true;
        }

        var actions = visibleElements([btnPlayPrimary, btnPlayRestart]);
        var opts = visibleElements([optAudioBtn, optQualityBtn, optSubsBtn]);
        var active = state.focusedEl || document.activeElement;

        var aIdx = actions.indexOf(active);
        var oIdx = opts.indexOf(active);

        if (key === 'Enter') {
            if (active && active.click) active.click();
            return true;
        }

        if (aIdx !== -1) {
            if (key === 'ArrowLeft' && aIdx > 0) { setFocus(actions[aIdx - 1]); return true; }
            if (key === 'ArrowRight' && aIdx < actions.length - 1) { setFocus(actions[aIdx + 1]); return true; }
            if (key === 'ArrowDown') {
                if (opts.length) setFocus(opts[0]);
                else setFocus(detailDesc);
                return true;
            }
            return true;
        }

        if (oIdx !== -1) {
            if (key === 'ArrowLeft' && oIdx > 0) { setFocus(opts[oIdx - 1]); return true; }
            if (key === 'ArrowRight' && oIdx < opts.length - 1) { setFocus(opts[oIdx + 1]); return true; }
            if (key === 'ArrowUp') { setFocus(actions[0]); return true; }
            if (key === 'ArrowDown') { setFocus(detailDesc); return true; }
            return true;
        }

        if (active === detailDesc) {
            if (key === 'ArrowUp') {
                if (detailDesc.scrollTop > 0) {
                    detailDesc.scrollTop = Math.max(0, detailDesc.scrollTop - 80);
                } else if (opts.length) {
                    setFocus(opts[0]);
                } else {
                    setFocus(actions[0]);
                }
                return true;
            }
            if (key === 'ArrowDown') {
                detailDesc.scrollTop += 80;
                return true;
            }
            return true;
        }

        setFocus(actions[0]);
        return true;
    }

    function handleMainKeyDown(e) {
        var code = e.keyCode || e.which;
        var key = e.key || '';
        var active = state.focusedEl || document.activeElement;

        if (document.activeElement === searchInput) {
            if (key === 'Enter' || code === 65376) {
                e.preventDefault();
                searchInput.blur();
                triggerSearchOrFilter(true);
                return;
            }
            if (key === 'Escape' || code === 10009 || code === 65385) {
                e.preventDefault();
                searchInput.blur();
                focusMainOrSidebar();
                return;
            }
            if (key === 'ArrowDown') {
                e.preventDefault();
                searchInput.blur();
                var filters = visibleElements(filterBar.querySelectorAll('.pill-btn'));
                if (filters.length) setFocus(filters[0]);
                else if (gridEl.firstElementChild) setFocus(gridEl.firstElementChild);
                return;
            }
            if (key === 'ArrowLeft' && searchInput.selectionStart === 0 && searchInput.selectionEnd === 0) {
                e.preventDefault();
                searchInput.blur();
                focusActiveSidebarItem();
                return;
            }
            return;
        }

        if (code === 10009 || key === 'Escape' || key === 'Backspace') {
            e.preventDefault();
            if (active && active.closest && active.closest('#sidebar')) {
                exitApp();
            } else {
                focusActiveSidebarItem();
            }
            return;
        }

        if (key === 'Enter') {
            if (active && active.click) {
                e.preventDefault();
                active.click();
            }
            return;
        }

        if (key !== 'ArrowUp' && key !== 'ArrowDown' && key !== 'ArrowLeft' && key !== 'ArrowRight') {
            return;
        }
        e.preventDefault();

        var sidebarItems = visibleElements(document.querySelectorAll('#sidebar .nav-item'));
        var searchItems = visibleElements([searchInput, searchGoBtn, searchClearBtn]);
        var filterItems = visibleElements(filterBar.querySelectorAll('.pill-btn'));
        var cards = visibleElements(gridEl.querySelectorAll('.card'));

        var sIdx = sidebarItems.indexOf(active);
        if (sIdx !== -1) {
            if (key === 'ArrowUp' && sIdx > 0) {
                setFocus(sidebarItems[sIdx - 1]);
            } else if (key === 'ArrowDown' && sIdx < sidebarItems.length - 1) {
                setFocus(sidebarItems[sIdx + 1]);
            } else if (key === 'ArrowRight') {
                if (cards.length) setFocus(cards[0]);
                else if (filterItems.length) setFocus(filterItems[0]);
                else if (searchItems.length) setFocus(searchItems[0]);
            }
            return;
        }

        var qIdx = searchItems.indexOf(active);
        if (qIdx !== -1) {
            if (key === 'ArrowLeft') {
                if (qIdx > 0) setFocus(searchItems[qIdx - 1]);
                else focusActiveSidebarItem();
            } else if (key === 'ArrowRight' && qIdx < searchItems.length - 1) {
                setFocus(searchItems[qIdx + 1]);
            } else if (key === 'ArrowDown') {
                if (filterItems.length) setFocus(filterItems[0]);
                else if (cards.length) setFocus(cards[0]);
            }
            return;
        }

        var fIdx = filterItems.indexOf(active);
        if (fIdx !== -1) {
            if (key === 'ArrowLeft') {
                if (fIdx > 0) setFocus(filterItems[fIdx - 1]);
                else focusActiveSidebarItem();
            } else if (key === 'ArrowRight' && fIdx < filterItems.length - 1) {
                setFocus(filterItems[fIdx + 1]);
            } else if (key === 'ArrowUp' && searchItems.length) {
                setFocus(searchItems[0]);
            } else if (key === 'ArrowDown' && cards.length) {
                setFocus(cards[0]);
            }
            return;
        }

        var cIdx = cards.indexOf(active);
        if (cIdx !== -1) {
            var cols = getGridColumns();
            if (key === 'ArrowLeft') {
                if (cIdx % cols === 0) {
                    focusActiveSidebarItem();
                } else {
                    setFocus(cards[cIdx - 1]);
                }
            } else if (key === 'ArrowRight') {
                if (cIdx < cards.length - 1) setFocus(cards[cIdx + 1]);
            } else if (key === 'ArrowUp') {
                if (cIdx - cols >= 0) {
                    setFocus(cards[cIdx - cols]);
                } else if (filterItems.length) {
                    setFocus(filterItems[0]);
                } else if (searchItems.length) {
                    setFocus(searchItems[0]);
                }
            } else if (key === 'ArrowDown') {
                if (cIdx + cols < cards.length) {
                    setFocus(cards[cIdx + cols]);
                } else if (cIdx < cards.length - 1) {
                    setFocus(cards[cards.length - 1]);
                }
            }
            return;
        }

        focusMainOrSidebar();
    }

    function focusActiveSidebarItem() {
        var active = document.querySelector('#sidebar .nav-item.active') || document.querySelector('#sidebar .nav-item');
        if (active) setFocus(active);
    }

    function focusMainOrSidebar() {
        if (gridEl.firstElementChild) setFocus(gridEl.firstElementChild);
        else focusActiveSidebarItem();
    }

    function triggerSearchOrFilter(focusGrid) {
        var q = searchInput.value.trim();
        searchClearBtn.classList.toggle('hidden', !q);
        if (state.mode === 'search') {
            runGlobalSearch(q, focusGrid);
        } else if (state.mode === 'conference') {
            state.localFilter = q;
            applyEventFiltersAndRender(focusGrid);
        } else if (state.mode === 'all-conferences' && state.conferencesData) {
            state.searchQuery = q;
            var all = state.conferencesData.all;
            var ql = q.toLowerCase();
            var filtered = q ? all.filter(function (c) {
                return ((c.title || '') + ' ' + (c.acronym || '') + ' ' + (c.slug || '')).toLowerCase().indexOf(ql) !== -1;
            }) : all;
            viewSubtitle.textContent = filtered.length + ' of ' + all.length + ' conferences';
            renderConferenceCards(filtered, focusGrid);
        }
    }

    // Event Listeners
    document.addEventListener('keydown', function (e) {
        if (player.isOpen()) {
            e.preventDefault();
            player.handleKeyDown(e);
            return;
        }
        if (state.detailOpen) {
            e.preventDefault();
            handleDetailKeyDown(e);
            return;
        }
        handleMainKeyDown(e);
    });

    document.getElementById('sidebar').addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('.nav-item') : null;
        if (!btn) return;
        setFocus(btn);
        var nav = btn.getAttribute('data-nav');
        if (nav === 'conference') {
            loadConference(btn.getAttribute('data-acronym'), true);
        } else if (nav === 'live') {
            loadLive(true);
        } else if (nav === 'recent') {
            loadRecent(true);
        } else if (nav === 'continue') {
            loadContinueWatching(true);
        } else if (nav === 'search') {
            loadSearchView(true);
        } else if (nav === 'all-conferences') {
            loadAllConferences(true);
        }
    });

    filterBar.addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('.pill-btn') : null;
        if (!btn) return;
        var action = btn.getAttribute('data-action');
        if (action === 'cycle-sort') {
            var idx = 0;
            for (var i = 0; i < SORTS.length; i++) {
                if (SORTS[i].id === state.sort) { idx = i; break; }
            }
            state.sort = SORTS[(idx + 1) % SORTS.length].id;
            renderFilterBar();
            applyEventFiltersAndRender(false);
            var nextSortBtn = filterBar.querySelector('[data-action="cycle-sort"]');
            if (nextSortBtn) setFocus(nextSortBtn);
        } else if (action === 'lang') {
            state.langFilter = btn.getAttribute('data-val') || 'all';
            renderFilterBar();
            applyEventFiltersAndRender(false);
            var nextLangBtn = filterBar.querySelector('[data-action="lang"][data-val="' + state.langFilter + '"]');
            if (nextLangBtn) setFocus(nextLangBtn);
        } else if (action === 'day') {
            state.dayFilter = btn.getAttribute('data-val') || 'all';
            renderFilterBar();
            applyEventFiltersAndRender(false);
            var nextDayBtn = filterBar.querySelector('[data-action="day"][data-val="' + state.dayFilter + '"]');
            if (nextDayBtn) setFocus(nextDayBtn);
        }
    });

    searchGoBtn.addEventListener('click', function () { triggerSearchOrFilter(true); });
    searchClearBtn.addEventListener('click', function () {
        searchInput.value = '';
        triggerSearchOrFilter(false);
        setFocus(searchInput);
    });
    searchInput.addEventListener('input', function () {
        if (state.mode === 'conference' || state.mode === 'all-conferences') {
            triggerSearchOrFilter(false);
        } else {
            searchClearBtn.classList.toggle('hidden', !searchInput.value.trim());
        }
    });

    gridEl.addEventListener('click', function (e) {
        var card = e.target.closest ? e.target.closest('.card') : null;
        if (!card) return;
        setFocus(card);
        var type = card.getAttribute('data-card-type');
        if (type === 'talk') {
            var idx = parseInt(card.getAttribute('data-index'), 10);
            var ev = state.filteredEvents[idx];
            if (ev) openTalkDetail(ev, card);
        } else if (type === 'conference') {
            var acr = card.getAttribute('data-acronym');
            if (acr) loadConference(acr, true);
        } else if (type === 'live') {
            var rIdx = parseInt(card.getAttribute('data-index'), 10);
            var room = state.liveRooms[rIdx];
            if (room) launchLiveRoom(room, card);
        }
    });

    // Detail Modal interactions
    btnPlayPrimary.addEventListener('click', function () { launchTalkPlayback(false); });
    btnPlayRestart.addEventListener('click', function () { launchTalkPlayback(true); });
    btnDetailClose.addEventListener('click', closeTalkDetail);
    detailModal.querySelector('.detail-backdrop').addEventListener('click', closeTalkDetail);

    optAudioBtn.addEventListener('click', function () {
        if (state.detailAudioOptions.length <= 1) return;
        state.detailAudioIdx = (state.detailAudioIdx + 1) % state.detailAudioOptions.length;
        renderDetailOptionPills();
        setFocus(optAudioBtn);
    });

    optQualityBtn.addEventListener('click', function () {
        if (state.detailQualityOptions.length <= 1) return;
        state.detailQualityIdx = (state.detailQualityIdx + 1) % state.detailQualityOptions.length;
        renderDetailOptionPills();
        setFocus(optQualityBtn);
    });

    optSubsBtn.addEventListener('click', function () {
        if (!state.detailSubtitles.length) {
            showToast('No subtitles uploaded for this talk yet');
            return;
        }
        state.detailSubIdx++;
        if (state.detailSubIdx >= state.detailSubtitles.length) {
            state.detailSubIdx = -1;
        }
        var chosen = state.detailSubIdx >= 0 ? state.detailSubtitles[state.detailSubIdx] : null;
        Api.Storage.savePrefs({ subLang: chosen ? chosen.lang : 'off' });
        renderDetailOptionPills();
        setFocus(optSubsBtn);
    });

    document.addEventListener('focusin', function (e) {
        if (e.target && e.target.classList && e.target.classList.contains('focusable')) {
            if (state.focusedEl && state.focusedEl !== e.target) {
                state.focusedEl.classList.remove('focused');
            }
            state.focusedEl = e.target;
            e.target.classList.add('focused');
        }
    });

    function init() {
        registerTizenKeys();
        updateContinueBadge();

        loadConference('40c3', true);

        Api.fetchConferences().then(function (data) {
            state.conferencesData = data;
            buildCongressSidebar(data);
        }).catch(function () {
            navCongresses.innerHTML = '<div class="nav-placeholder">Archive unavailable</div>';
        });

        Api.fetchLiveStreams().then(function (rooms) {
            state.liveRooms = rooms;
            if (rooms && rooms.length > 0) {
                liveBadge.classList.remove('hidden');
            }
        }).catch(function () { /* ignore */ });
    }

    init();
})(window);
