/* global XMLHttpRequest, localStorage */
(function (global) {
    'use strict';

    var API_BASE = 'https://api.media.ccc.de/public';
    var STREAMS_URL = 'https://streaming.media.ccc.de/streams/v2.json';
    var STORAGE_PROGRESS_KEY = 'ccc_media_progress_v1';
    var STORAGE_PREFS_KEY = 'ccc_media_prefs_v1';
    var MAX_HISTORY_ITEMS = 40;

    var LANG_NAMES = {
        eng: 'English',
        deu: 'Deutsch',
        fra: 'Français',
        spa: 'Español',
        nld: 'Nederlands',
        rus: 'Русский',
        ita: 'Italiano',
        por: 'Português',
        pol: 'Polski',
        fin: 'Suomi',
        jpn: '日本語',
        zho: '中文',
        ori: 'Original',
        gsw: 'Schwiizerdütsch'
    };

    var cache = {
        conferences: null,
        conferenceDetail: {},
        eventDetail: {},
        subtitleCues: {},
        recent: null
    };

    function fetchText(url) {
        if (typeof global.fetch === 'function') {
            return global.fetch(url).then(function (res) {
                if (!res.ok) {
                    throw new Error('HTTP ' + res.status + ' loading ' + url);
                }
                return res.text();
            });
        }
        return new Promise(function (resolve, reject) {
            var xhr = new XMLHttpRequest();
            xhr.open('GET', url, true);
            xhr.onreadystatechange = function () {
                if (xhr.readyState !== 4) return;
                if (xhr.status >= 200 && xhr.status < 300) {
                    resolve(xhr.responseText);
                } else {
                    reject(new Error('HTTP ' + xhr.status + ' loading ' + url));
                }
            };
            xhr.onerror = function () {
                reject(new Error('Network error loading ' + url));
            };
            xhr.send();
        });
    }

    function fetchJson(url) {
        if (typeof global.fetch === 'function') {
            return global.fetch(url, { headers: { Accept: 'application/json' } }).then(function (res) {
                if (!res.ok) {
                    throw new Error('HTTP ' + res.status + ' loading ' + url);
                }
                return res.json();
            });
        }
        return fetchText(url).then(function (text) {
            return JSON.parse(text);
        });
    }

    function langName(code) {
        if (!code) return 'Unknown';
        var parts = String(code).toLowerCase().split('-');
        if (parts.length === 1) {
            return LANG_NAMES[parts[0]] || parts[0].toUpperCase();
        }
        return parts.map(function (p) {
            return LANG_NAMES[p] || p.toUpperCase();
        }).join(' / ');
    }

    function langBadge(code) {
        if (!code) return '';
        var first = String(code).toLowerCase().split('-')[0];
        var map = { eng: 'EN', deu: 'DE', fra: 'FR', spa: 'ES', nld: 'NL', rus: 'RU', ita: 'IT', fin: 'FI', gsw: 'DE' };
        return map[first] || first.toUpperCase().slice(0, 3);
    }

    function formatDuration(seconds) {
        var s = Math.max(0, Math.floor(Number(seconds) || 0));
        var h = Math.floor(s / 3600);
        var m = Math.floor((s % 3600) / 60);
        var sec = s % 60;
        var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
        if (h > 0) {
            return h + ':' + pad(m) + ':' + pad(sec);
        }
        return m + ':' + pad(sec);
    }

    function formatDate(iso) {
        if (!iso) return '';
        var d = new Date(iso);
        if (isNaN(d.getTime())) return String(iso).slice(0, 10);
        var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        return months[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
    }

    function formatViews(count) {
        var n = Number(count) || 0;
        if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M views';
        if (n >= 1000) return (n / 1000).toFixed(1) + 'k views';
        if (n > 0) return n + ' views';
        return '';
    }

    function congressSortKey(conf) {
        var acr = (conf.acronym || '').toLowerCase();
        var m = /^(\d{2})c3$/.exec(acr);
        if (m) {
            return 2000 + parseInt(m[1], 10) * 10;
        }
        if (acr === 'rc3') return 2000 + 365;
        if (acr === 'rc3-2021') return 2000 + 366;
        return 0;
    }

    function isMainCongress(conf) {
        var acr = (conf.acronym || '').toLowerCase();
        if (/^\d{2}c3$/.test(acr)) return true;
        if (acr === 'rc3' || acr === 'rc3-2021') return true;
        return false;
    }

    function extractConferenceYear(conf) {
        var slug = conf.slug || '';
        var m = /(19\d{2}|20\d{2})/.exec(slug);
        if (m) return m[1];
        var d = conf.event_last_released_at || conf.updated_at || conf.created_at || '';
        var y = /^(\d{4})/.exec(d);
        return y ? y[1] : '';
    }

    function fetchConferences() {
        if (cache.conferences) {
            return Promise.resolve(cache.conferences);
        }
        return fetchJson(API_BASE + '/conferences').then(function (data) {
            var list = (data && data.conferences) ? data.conferences.slice() : [];
            var byAcronym = {};
            var congresses = [];

            for (var i = 0; i < list.length; i++) {
                var c = list[i];
                c._year = extractConferenceYear(c);
                byAcronym[(c.acronym || '').toLowerCase()] = c;
                if (isMainCongress(c)) {
                    congresses.push(c);
                }
            }

            congresses.sort(function (a, b) {
                return congressSortKey(b) - congressSortKey(a);
            });

            list.sort(function (a, b) {
                var da = a.event_last_released_at || a.updated_at || '';
                var db = b.event_last_released_at || b.updated_at || '';
                if (da === db) return (a.title || '').localeCompare(b.title || '');
                return db.localeCompare(da);
            });

            cache.conferences = {
                all: list,
                congresses: congresses,
                byAcronym: byAcronym
            };
            return cache.conferences;
        });
    }

    function fetchConference(acronym) {
        var key = String(acronym || '').toLowerCase();
        if (cache.conferenceDetail[key]) {
            return Promise.resolve(cache.conferenceDetail[key]);
        }
        var url = API_BASE + '/conferences/' + encodeURIComponent(acronym);
        return fetchJson(url).then(function (data) {
            cache.conferenceDetail[key] = data;
            return data;
        });
    }

    function fetchEvent(guidOrUrl) {
        var isUrl = /^https?:\/\//i.test(guidOrUrl);
        var cacheKey = isUrl ? guidOrUrl.split('/').pop() : guidOrUrl;
        if (cache.eventDetail[cacheKey]) {
            return Promise.resolve(cache.eventDetail[cacheKey]);
        }
        var url = isUrl ? guidOrUrl : (API_BASE + '/events/' + encodeURIComponent(guidOrUrl));
        return fetchJson(url).then(function (data) {
            if (data && data.guid) {
                cache.eventDetail[data.guid] = data;
            }
            cache.eventDetail[cacheKey] = data;
            return data;
        });
    }

    function fetchRecentEvents() {
        if (cache.recent) {
            return Promise.resolve(cache.recent);
        }
        return fetchJson(API_BASE + '/events/recent').then(function (data) {
            var events = (data && data.events) ? data.events : [];
            cache.recent = events;
            return events;
        });
    }

    function searchEvents(query) {
        var q = String(query || '').trim();
        if (!q) return Promise.resolve([]);
        return fetchJson(API_BASE + '/events/search?q=' + encodeURIComponent(q)).then(function (data) {
            return (data && data.events) ? data.events : [];
        });
    }

    function fetchLiveStreams() {
        return fetchJson(STREAMS_URL).then(function (confs) {
            var rooms = [];
            if (!Array.isArray(confs)) return rooms;
            for (var i = 0; i < confs.length; i++) {
                var conf = confs[i];
                var groups = conf.groups || [];
                for (var g = 0; g < groups.length; g++) {
                    var grp = groups[g];
                    var gRooms = grp.rooms || [];
                    for (var r = 0; r < gRooms.length; r++) {
                        var room = gRooms[r];
                        var streams = room.streams || [];
                        var videoHls = [];
                        for (var s = 0; s < streams.length; s++) {
                            var st = streams[s];
                            if (st.type === 'video' && st.urls) {
                                var hls = st.urls.hls || st.urls.HLS;
                                if (hls && hls.url) {
                                    videoHls.push({
                                        slug: st.slug || 'live',
                                        label: st.display || room.display || 'HLS',
                                        tech: hls.tech || 'HLS',
                                        url: hls.url,
                                        isTranslated: !!st.isTranslated
                                    });
                                }
                            }
                        }
                        if (videoHls.length > 0) {
                            var currentTalk = room.talks && room.talks.current ? room.talks.current : null;
                            var nextTalk = room.talks && room.talks.next ? room.talks.next : null;
                            rooms.push({
                                id: (conf.slug || 'live') + ':' + (room.slug || r),
                                conference: conf.conference || conf.slug || 'Live',
                                group: grp.group || '',
                                room: room.display || room.slug || 'Stream',
                                thumb_url: room.thumb || room.poster || '',
                                poster_url: room.poster || room.thumb || '',
                                currentTalk: currentTalk,
                                nextTalk: nextTalk,
                                streams: videoHls
                            });
                        }
                    }
                }
            }
            return rooms;
        });
    }

    function recordingCompatibilityScore(rec) {
        var mime = (rec.mime_type || '').toLowerCase();
        var folder = (rec.folder || '').toLowerCase();
        var isSlides = folder.indexOf('slides') !== -1 || (rec.filename || '').toLowerCase().indexOf('slides') !== -1;

        var score = 0;
        if (mime === 'video/mp4') {
            score += 1000;
        } else if (mime.indexOf('video/mp4') === 0) {
            score += 900;
        } else if (mime === 'video/webm' && mime.indexOf('av01') === -1) {
            score += 400;
        } else if (mime.indexOf('video/webm') === 0) {
            score += 150;
        } else {
            return -1;
        }

        if (rec.high_quality) score += 200;
        if ((rec.height || 0) >= 1080) score += 50;
        if (isSlides) score -= 300;
        return score;
    }

    function extractVideoRecordings(event) {
        var raw = (event && event.recordings) ? event.recordings : [];
        var origLang = (event && event.original_language) ? String(event.original_language).toLowerCase() : '';
        var list = [];

        for (var i = 0; i < raw.length; i++) {
            var r = raw[i];
            if (!r || !r.recording_url) continue;
            var mime = (r.mime_type || '').toLowerCase();
            if (mime.indexOf('video/') !== 0) continue;

            var compat = recordingCompatibilityScore(r);
            if (compat < 0) continue;

            var lang = String(r.language || origLang || 'ori').toLowerCase();
            var isMulti = lang.indexOf('-') !== -1;
            var isOriginal = !isMulti && origLang && lang === origLang;
            var isMp4 = mime.indexOf('mp4') !== -1;
            var isAv1 = mime.indexOf('av01') !== -1;
            var folder = (r.folder || '').toLowerCase();
            var isSlides = folder.indexOf('slides') !== -1;

            var resLabel = r.height ? (r.height + 'p') : (r.high_quality ? 'HD' : 'SD');
            var qualKey = r.high_quality ? 'hd' : 'sd';
            var qualLabel = r.height ? (r.height + 'p ' + (r.high_quality ? 'HD' : 'SD')) : (r.high_quality ? 'HD' : 'SD');

            list.push({
                id: r.recording_url,
                url: r.recording_url,
                mimeType: r.mime_type,
                language: lang,
                isMulti: isMulti,
                isOriginal: isOriginal,
                isSlides: isSlides,
                isMp4: isMp4,
                isAv1: isAv1,
                highQuality: !!r.high_quality,
                qualityKey: qualKey,
                qualityLabel: qualLabel,
                width: r.width || 0,
                height: r.height || 0,
                sizeMB: r.size || 0,
                compatScore: compat,
                shortLabel: resLabel + ' · ' + (isMulti ? 'Multi' : langName(lang))
            });
        }

        list.sort(function (a, b) {
            if (a.isMp4 !== b.isMp4) return a.isMp4 ? -1 : 1;
            if (a.isSlides !== b.isSlides) return a.isSlides ? 1 : -1;
            if (a.highQuality !== b.highQuality) return a.highQuality ? -1 : 1;
            if (a.isMulti !== b.isMulti) return a.isMulti ? 1 : -1;
            if (a.isOriginal !== b.isOriginal) return a.isOriginal ? -1 : 1;
            return b.compatScore - a.compatScore;
        });

        return list;
    }

    // Build clean, deduplicated audio language options (Original first, then translations)
    function extractAudioOptions(recordings, originalLang) {
        var orig = String(originalLang || '').toLowerCase();
        var singleSet = {};
        var singles = [];
        var multiFallback = null;

        for (var i = 0; i < recordings.length; i++) {
            var r = recordings[i];
            if (r.isSlides) continue;
            if (!r.isMulti) {
                if (!singleSet[r.language]) {
                    singleSet[r.language] = true;
                    singles.push({
                        code: r.language,
                        isOriginal: !!(orig && r.language === orig),
                        label: langName(r.language) + (orig && r.language === orig ? ' (Orig)' : ''),
                        shortLabel: langName(r.language)
                    });
                }
            } else if (!multiFallback) {
                multiFallback = {
                    code: r.language,
                    isOriginal: true,
                    label: orig ? (langName(orig) + ' (Orig)') : langName(r.language),
                    shortLabel: orig ? langName(orig) : 'Original'
                };
            }
        }

        singles.sort(function (a, b) {
            if (a.isOriginal !== b.isOriginal) return a.isOriginal ? -1 : 1;
            if (a.code === 'eng' && b.code !== 'eng') return -1;
            if (b.code === 'eng' && a.code !== 'eng') return 1;
            return a.label.localeCompare(b.label);
        });

        if (singles.length > 0) return singles;
        if (multiFallback) return [multiFallback];
        if (recordings.length > 0) {
            var first = recordings[0];
            return [{
                code: first.language,
                isOriginal: true,
                label: langName(first.language),
                shortLabel: langName(first.language)
            }];
        }
        return [];
    }

    // Build clean quality options available across recordings (e.g. ['hd', 'sd'])
    function extractQualityOptions(recordings) {
        var hasHd = false;
        var hasSd = false;
        var hdRes = '1080p HD';
        var sdRes = 'SD';

        for (var i = 0; i < recordings.length; i++) {
            var r = recordings[i];
            if (r.isSlides) continue;
            if (r.highQuality) {
                hasHd = true;
                if (r.height) hdRes = r.height + 'p HD';
            } else {
                hasSd = true;
                if (r.height) sdRes = r.height + 'p SD';
            }
        }

        var opts = [];
        if (hasHd) opts.push({ key: 'hd', label: hdRes });
        if (hasSd) opts.push({ key: 'sd', label: sdRes });
        if (!opts.length && recordings.length) {
            opts.push({ key: recordings[0].qualityKey, label: recordings[0].qualityLabel });
        }
        return opts;
    }

    function pickBestRecording(recordings, audioCode, qualityKey, originalLang) {
        if (!recordings || !recordings.length) return null;
        var wantHd = qualityKey !== 'sd';
        var targetLang = String(audioCode || originalLang || '').toLowerCase();
        var orig = String(originalLang || '').toLowerCase();

        var best = recordings[0];
        var bestScore = -1e9;

        for (var i = 0; i < recordings.length; i++) {
            var r = recordings[i];
            var s = r.isMp4 ? 1000 : (r.isAv1 ? 150 : 400);
            if (r.isSlides) s -= 400;
            if (r.highQuality === wantHd) s += 600;
            if (wantHd && r.height >= 1080) s += 50;

            if (!r.isMulti && targetLang && r.language === targetLang) {
                s += 700;
            } else if (r.isMulti && targetLang && r.language === targetLang) {
                s += 500;
            } else if (r.isMulti && targetLang && r.language.indexOf(targetLang) !== -1) {
                s += 280;
            } else if (!r.isMulti && orig && r.language === orig) {
                s += 200;
            }

            if (s > bestScore) {
                bestScore = s;
                best = r;
            }
        }
        return best;
    }

    // Subtitle extraction & parsing (supports both WebVTT .vtt and SubRip .srt)
    function extractSubtitles(event) {
        var raw = (event && event.recordings) ? event.recordings : [];
        var byLang = {};
        var order = [];

        for (var i = 0; i < raw.length; i++) {
            var r = raw[i];
            if (!r || !r.recording_url) continue;
            var mime = (r.mime_type || '').toLowerCase();
            var url = String(r.recording_url);
            if (/\.thumbnails\.vtt(\?|$)/i.test(url)) continue;

            var isVtt = mime === 'text/vtt' || /\.vtt(\?|$)/i.test(url);
            var isSrt = mime.indexOf('subrip') !== -1 || /\.srt(\?|$)/i.test(url);
            if (!isVtt && !isSrt) continue;

            var lang = String(r.language || event.original_language || 'eng').toLowerCase().split('-')[0];
            var existing = byLang[lang];
            // Prefer VTT over SRT when both exist for the same language
            if (existing && existing.format === 'vtt') continue;

            var item = {
                lang: lang,
                label: langName(lang),
                badge: langBadge(lang),
                format: isVtt ? 'vtt' : 'srt',
                url: url
            };
            if (!existing) order.push(lang);
            byLang[lang] = item;
        }

        var orig = (event && event.original_language) ? String(event.original_language).toLowerCase().split('-')[0] : '';
        order.sort(function (a, b) {
            if (a === orig && b !== orig) return -1;
            if (b === orig && a !== orig) return 1;
            if (a === 'eng' && b !== 'eng') return -1;
            if (b === 'eng' && a !== 'eng') return 1;
            return a.localeCompare(b);
        });

        var list = [];
        for (var j = 0; j < order.length; j++) {
            list.push(byLang[order[j]]);
        }
        return list;
    }

    function parseTimestamp(str) {
        var clean = String(str || '').trim().replace(',', '.');
        var parts = clean.split(':');
        if (parts.length === 3) {
            return parseInt(parts[0], 10) * 3600 + parseInt(parts[1], 10) * 60 + parseFloat(parts[2]);
        }
        if (parts.length === 2) {
            return parseInt(parts[0], 10) * 60 + parseFloat(parts[1]);
        }
        return NaN;
    }

    function cleanCueText(raw) {
        return String(raw || '')
            .replace(/<[^>]+>/g, '')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&nbsp;/g, ' ')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'")
            .trim();
    }

    function parseSubtitleText(text) {
        var normalized = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
        var blocks = normalized.split(/\n{2,}/);
        var cues = [];

        for (var i = 0; i < blocks.length; i++) {
            var lines = blocks[i].trim().split('\n');
            if (!lines.length) continue;
            if (/^(WEBVTT|NOTE|STYLE|REGION)\b/i.test(lines[0])) continue;

            var timeIdx = -1;
            for (var j = 0; j < lines.length; j++) {
                if (lines[j].indexOf('-->') !== -1) {
                    timeIdx = j;
                    break;
                }
            }
            if (timeIdx === -1) continue;

            var timeParts = lines[timeIdx].split('-->');
            if (timeParts.length < 2) continue;

            var start = parseTimestamp(timeParts[0]);
            var endRaw = timeParts[1].trim().split(/\s+/)[0];
            var end = parseTimestamp(endRaw);
            if (isNaN(start) || isNaN(end) || end <= start) continue;

            var body = cleanCueText(lines.slice(timeIdx + 1).join('\n'));
            if (!body) continue;

            cues.push({ start: start, end: end, text: body });
        }

        cues.sort(function (a, b) { return a.start - b.start; });
        return cues;
    }

    function fetchSubtitleCues(subTrack) {
        if (!subTrack || !subTrack.url) return Promise.resolve([]);
        if (cache.subtitleCues[subTrack.url]) {
            return Promise.resolve(cache.subtitleCues[subTrack.url]);
        }
        return fetchText(subTrack.url).then(function (txt) {
            var cues = parseSubtitleText(txt);
            cache.subtitleCues[subTrack.url] = cues;
            return cues;
        });
    }

    function pickDefaultSubtitle(subtitles, audioLang, prefs) {
        if (!subtitles || !subtitles.length) return null;
        var prefSub = (prefs && prefs.subLang) ? prefs.subLang : 'auto';
        if (prefSub === 'off') return null;

        var wanted = (prefSub === 'auto') ? String(audioLang || '').toLowerCase().split('-')[0] : prefSub;
        for (var i = 0; i < subtitles.length; i++) {
            if (subtitles[i].lang === wanted) return subtitles[i];
        }
        // Fallback: English if available, otherwise first subtitle track
        for (var j = 0; j < subtitles.length; j++) {
            if (subtitles[j].lang === 'eng') return subtitles[j];
        }
        return subtitles[0];
    }

    function readJsonStorage(key, fallback) {
        try {
            var raw = localStorage.getItem(key);
            if (!raw) return fallback;
            return JSON.parse(raw);
        } catch (e) {
            return fallback;
        }
    }

    function writeJsonStorage(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
        } catch (e) {
            // Ignore quota / privacy mode errors
        }
    }

    var Storage = {
        getPrefs: function () {
            var p = readJsonStorage(STORAGE_PREFS_KEY, {});
            return {
                lang: p.lang || 'original',
                quality: p.quality || 'hd',
                speed: p.speed || 1,
                subLang: p.subLang || 'auto'
            };
        },
        savePrefs: function (patch) {
            var cur = Storage.getPrefs();
            var next = {
                lang: patch.lang !== undefined ? patch.lang : cur.lang,
                quality: patch.quality !== undefined ? patch.quality : cur.quality,
                speed: patch.speed !== undefined ? patch.speed : cur.speed,
                subLang: patch.subLang !== undefined ? patch.subLang : cur.subLang
            };
            writeJsonStorage(STORAGE_PREFS_KEY, next);
            return next;
        },
        getAllProgress: function () {
            return readJsonStorage(STORAGE_PROGRESS_KEY, {});
        },
        getProgress: function (guid) {
            if (!guid) return null;
            var all = Storage.getAllProgress();
            return all[guid] || null;
        },
        saveProgress: function (eventObj, currentTime, duration) {
            if (!eventObj || !eventObj.guid) return;
            var dur = Number(duration) || Number(eventObj.duration) || Number(eventObj.length) || 0;
            var pos = Math.max(0, Math.floor(Number(currentTime) || 0));
            if (pos < 5 && dur > 0) return;

            var completed = dur > 0 && (pos / dur) >= 0.93;
            var all = Storage.getAllProgress();
            all[eventObj.guid] = {
                guid: eventObj.guid,
                title: eventObj.title || '',
                subtitle: eventObj.subtitle || '',
                persons: eventObj.persons || [],
                thumb_url: eventObj.thumb_url || '',
                poster_url: eventObj.poster_url || '',
                original_language: eventObj.original_language || '',
                conference_title: eventObj.conference_title || '',
                date: eventObj.date || eventObj.release_date || '',
                url: eventObj.url || '',
                duration: dur,
                position: completed ? dur : pos,
                completed: completed,
                updatedAt: Date.now()
            };

            var keys = Object.keys(all);
            if (keys.length > MAX_HISTORY_ITEMS) {
                keys.sort(function (a, b) {
                    return (all[b].updatedAt || 0) - (all[a].updatedAt || 0);
                });
                var pruned = {};
                for (var i = 0; i < MAX_HISTORY_ITEMS; i++) {
                    pruned[keys[i]] = all[keys[i]];
                }
                all = pruned;
            }
            writeJsonStorage(STORAGE_PROGRESS_KEY, all);
        },
        getContinueWatching: function () {
            var all = Storage.getAllProgress();
            var items = [];
            var keys = Object.keys(all);
            for (var i = 0; i < keys.length; i++) {
                var item = all[keys[i]];
                if (item && item.guid && !item.completed && item.position >= 10) {
                    items.push(item);
                }
            }
            items.sort(function (a, b) {
                return (b.updatedAt || 0) - (a.updatedAt || 0);
            });
            return items;
        },
        getWatchHistory: function () {
            var all = Storage.getAllProgress();
            var items = [];
            var keys = Object.keys(all);
            for (var i = 0; i < keys.length; i++) {
                if (all[keys[i]] && all[keys[i]].guid) {
                    items.push(all[keys[i]]);
                }
            }
            items.sort(function (a, b) {
                return (b.updatedAt || 0) - (a.updatedAt || 0);
            });
            return items;
        }
    };

    global.CCCApi = {
        API_BASE: API_BASE,
        STREAMS_URL: STREAMS_URL,
        langName: langName,
        langBadge: langBadge,
        formatDuration: formatDuration,
        formatDate: formatDate,
        formatViews: formatViews,
        fetchConferences: fetchConferences,
        fetchConference: fetchConference,
        fetchEvent: fetchEvent,
        fetchRecentEvents: fetchRecentEvents,
        searchEvents: searchEvents,
        fetchLiveStreams: fetchLiveStreams,
        extractVideoRecordings: extractVideoRecordings,
        extractAudioOptions: extractAudioOptions,
        extractQualityOptions: extractQualityOptions,
        pickBestRecording: pickBestRecording,
        extractSubtitles: extractSubtitles,
        parseSubtitleText: parseSubtitleText,
        fetchSubtitleCues: fetchSubtitleCues,
        pickDefaultSubtitle: pickDefaultSubtitle,
        Storage: Storage
    };
})(window);
