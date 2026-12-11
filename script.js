// ==========================================
// 1. SECURE SERVERLESS API CLIENT (ZERO DB CREDENTIALS IN BROWSER)
// ==========================================
const DEFAULT_WHATSAPP_CHANNEL = 'https://whatsapp.com/channel/0029VbE4UNf6RGJAqv48qm12';

async function portalGet(paramsObj = {}) {
    const search = new URLSearchParams();
    Object.entries(paramsObj).forEach(([k, v]) => {
        if (v) search.set(k, v);
    });
    const qs = search.toString();
    const res = await fetch(`/api/portal${qs ? `?${qs}` : ''}`, { method: 'GET' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Failed to load portal data');
    return data;
}

async function portalPost(action, payload = {}) {
    const res = await fetch('/api/portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, payload })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok && !data.error) throw new Error('Request failed');
    return data;
}

async function adminCall(action, payload = {}, token = '') {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['x-admin-token'] = token;

    const res = await fetch('/api/admin', {
        method: 'POST',
        headers,
        body: JSON.stringify({ action, payload })
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
        const err = new Error('Unauthorized');
        err.status = 401;
        throw err;
    }
    if (!res.ok && data.success === undefined) {
        throw new Error(data.error || 'Server request failed');
    }
    return data;
}

async function adminUploadFile(file, kind, token, meta = {}) {
    const headers = {
        'x-admin-token': token,
        'x-upload-kind': kind,
        'x-file-name': encodeURIComponent(file.name),
        'Content-Type': file.type || (kind === 'pdf' ? 'application/pdf' : 'application/octet-stream')
    };
    if (meta.university) headers['x-upload-university'] = meta.university;
    if (meta.stream) headers['x-upload-stream'] = meta.stream;
    if (meta.studyMode) headers['x-study-mode'] = meta.studyMode;

    const res = await fetch('/api/upload', {
        method: 'POST',
        headers,
        body: file
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
        throw new Error(data.error || 'Upload failed');
    }
    return data.url;
}

// ==========================================
// 2. SHARED HELPERS (DOM, URL, MATH, AUDIO, CANVAS, SCORING)
// ==========================================
const $ = (id) => document.getElementById(id);
const on = (el, event, handler) => {
    if (el) el.addEventListener(event, handler);
};

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function formatTextWithHighlight(rawText, query) {
    const escaped = escapeHtml(rawText);
    const term = String(query || '').trim();
    if (!term || term.length < 2) return escaped;

    const rx = new RegExp(`(${escapeRegex(escapeHtml(term))})`, 'gi');
    const parts = escaped.split(/(\$\$[\s\S]*?\$\$|\$[^$\n]+\$)/g);
    return parts
        .map((part, idx) => (idx % 2 === 1 ? part : part.replace(rx, '<mark class="hl">$1</mark>')))
        .join('');
}

function renderMathSafely(rootEl) {
    if (!rootEl || typeof window.renderMathInElement !== 'function') return;
    try {
        window.renderMathInElement(rootEl, {
            delimiters: [
                { left: '$$', right: '$$', display: true },
                { left: '$', right: '$', display: false },
                { left: '\\(', right: '\\)', display: false },
                { left: '\\[', right: '\\]', display: true }
            ],
            throwOnError: false
        });
    } catch (err) {
        console.warn('KaTeX render warning:', err);
    }
}

function sanitizeUrl(url, allowDataImage = false) {
    const val = String(url || '').trim();
    if (!val) return '';
    if (/^https?:\/\//i.test(val)) return val;
    if (allowDataImage && /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(val)) return val;
    return '';
}

function getEmbedPreviewUrl(url) {
    const clean = sanitizeUrl(url);
    if (!clean) return '';
    const driveMatch = clean.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (driveMatch) return `https://drive.google.com/file/d/${driveMatch[1]}/preview`;
    return clean;
}

function getDirectDownloadUrl(url) {
    const clean = sanitizeUrl(url);
    if (!clean) return '';
    const driveMatch = clean.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (driveMatch) return `https://drive.google.com/uc?export=download&id=${driveMatch[1]}`;
    return clean;
}

function getYouTubeEmbedUrl(url) {
    const clean = sanitizeUrl(url);
    if (!clean) return '';
    const match = clean.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
    return match ? `https://www.youtube.com/embed/${match[1]}?autoplay=1&rel=0` : '';
}

function countPyqRepeats(pyqStr) {
    const matches = String(pyqStr || '').match(/\b(19|20)\d{2}\b/g);
    if (!matches) return 0;
    return new Set(matches).size;
}

function countWords(text) {
    const cleaned = String(text || '')
        .replace(/\$\$[\s\S]*?\$\$|\$[^$\n]+\$/g, ' math ')
        .trim();
    if (!cleaned) return 0;
    return cleaned.split(/\s+/).filter(Boolean).length;
}

function normalizeUniversity(val, fallback = 'CU') {
    const clean = String(val || '').trim().toUpperCase();
    if (clean === 'CU' || clean === 'CU SPECIALIZED' || clean === 'CALCUTTA UNIVERSITY') return 'CU';
    if (clean === 'VU' || clean === 'VIDYASAGAR UNIVERSITY') return 'VU';
    if (clean === 'NSOU' || clean === 'NETAJI SUBHAS OPEN UNIVERSITY') return 'NSOU';
    return fallback;
}

function getItemUniversity(item) {
    if (item && item.university) return normalizeUniversity(item.university, 'CU');
    const hay = `${item?.stream || ''} ${item?.subject || ''} ${item?.paper_type || ''} ${item?.title || ''}`;
    if (/\bnsou\b|netaji subhas|bdp/i.test(hay)) return 'NSOU';
    if (/\bvu\b|vidyasagar/i.test(hay)) return 'VU';
    return 'CU';
}

function matchesUniversity(item, targetUni) {
    if (!targetUni) return true;
    return getItemUniversity(item) === normalizeUniversity(targetUni, targetUni);
}

function normalizeStudyMode(val) {
    const clean = String(val || '').trim();
    return ['Exam', 'Assignment', 'PCP'].includes(clean) ? clean : 'Exam';
}

function estimateMarksTier(wordCount, studyMode = 'Exam') {
    if (normalizeStudyMode(studyMode) === 'Assignment') {
        return wordCount >= 350 ? 'Long Assignment (~500w)' : 'Short Assignment (~250w)';
    }
    if (wordCount <= 90) return '2-Mark Fit';
    if (wordCount <= 260) return '5-Mark Fit';
    return '10-Mark / Long Fit';
}

function computeReadinessScore(questions, revisedSet, bookmarkedSet) {
    if (!Array.isArray(questions) || questions.length === 0) return 0;
    const impList = questions.filter(q => q.is_important || q.priority === 'sure_shot');
    const pool = impList.length > 0 ? impList : questions;
    const revPoolCount = pool.filter(q => revisedSet.has(q.id)).length;
    const revPct = (revPoolCount / pool.length) * 80;
    const bmInPool = pool.filter(q => bookmarkedSet.has(q.id)).length;
    const bmBonus = Math.min(20, (bmInPool / Math.max(1, pool.length)) * 20);
    return Math.min(100, Math.round(revPct + bmBonus));
}

async function copyFilteredStudySheet(items) {
    if (!Array.isArray(items) || items.length === 0) {
        return showToast('No Q&As in current filter to copy');
    }
    const batch = items.slice(0, 20);
    const text =
        'PorashonaX — Not Official, Just Essential\n' +
        `Study Sheet (${batch.length} Q&As)\n` +
        '========================================\n\n' +
        batch.map((q, i) => {
            const uni = getItemUniversity(q);
            const wc = countWords(q.answer);
            const mode = normalizeStudyMode(q.study_mode);
            const tier = estimateMarksTier(wc, mode);
            return [
                `Q${i + 1}. ${q.question}`,
                `[${uni} | ${q.stream || 'General'} | ${q.subject} | ${q.semester || ''} | ${mode} | ${wc} Words • ${tier}]`,
                `Ans:\n${q.answer}`
            ].join('\n');
        }).join('\n\n------------------------------\n\n');

    try {
        await navigator.clipboard.writeText(text);
        showToast(`Copied ${batch.length} Q&As as study sheet!`);
    } catch {
        showToast('Clipboard blocked');
    }
}

function showToast(msg) {
    const toast = $('toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(window._cuxToastTimer);
    window._cuxToastTimer = setTimeout(() => toast.classList.remove('show'), 2700);
}

// Web Speech API (Bangla & English Audio Read-Aloud)
let currentSpokenId = null;

function stopSpeech() {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    currentSpokenId = null;
    document.querySelectorAll('.speak-btn').forEach(btn => {
        btn.textContent = 'Listen';
        btn.classList.remove('btn-cyan-active');
    });
    if ($('rapidSpeakBtn')) {
        $('rapidSpeakBtn').textContent = 'Listen';
        $('rapidSpeakBtn').classList.remove('btn-cyan-active');
    }
}

function speakText(text, id, buttonEl) {
    if (!('speechSynthesis' in window)) {
        return showToast('Audio read-aloud is not supported in this browser');
    }
    if (currentSpokenId === id) {
        stopSpeech();
        return;
    }

    stopSpeech();
    const cleaned = String(text || '').replace(/\$\$?[^$]+\$\$?/g, ' formula ').trim();
    if (!cleaned) return;

    const hasBangla = /[\u0980-\u09FF]/.test(cleaned);
    const utter = new SpeechSynthesisUtterance(cleaned);
    utter.lang = hasBangla ? 'bn-IN' : 'en-IN';
    utter.rate = 0.96;

    const voices = window.speechSynthesis.getVoices();
    const preferred = voices.find(v =>
        hasBangla ? v.lang.toLowerCase().startsWith('bn') : v.lang.toLowerCase().includes('en-in')
    );
    if (preferred) utter.voice = preferred;

    currentSpokenId = id;
    if (buttonEl) {
        buttonEl.textContent = 'Stop';
        buttonEl.classList.add('btn-cyan-active');
    }
    utter.onend = () => stopSpeech();
    utter.onerror = () => stopSpeech();
    window.speechSynthesis.speak(utter);
}

function drawWrappedText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
    const words = String(text || '').replace(/\s+/g, ' ').split(' ');
    let line = '';
    let linesDrawn = 0;

    for (let i = 0; i < words.length; i++) {
        const testLine = line ? `${line} ${words[i]}` : words[i];
        if (ctx.measureText(testLine).width > maxWidth && line) {
            linesDrawn++;
            if (linesDrawn >= maxLines) {
                ctx.fillText(line.slice(0, Math.max(0, line.length - 3)) + '...', x, y);
                return y + lineHeight;
            }
            ctx.fillText(line, x, y);
            line = words[i];
            y += lineHeight;
        } else {
            line = testLine;
        }
    }
    if (line && linesDrawn < maxLines) {
        ctx.fillText(line, x, y);
        y += lineHeight;
    }
    return y;
}

// ==========================================
// 3. PUBLIC STUDENT PORTAL (index.html)
// ==========================================
function initPublicPage() {
    let allQuestions = [];
    let allSuggestions = [];
    let allDepartments = [];
    let allCountdowns = [];
    let allPatterns = [];
    let allMcqs = [];
    let allCheatsheets = [];
    let allSyllabus = [];
    let allPolls = [];
    let allGuides = [];
    let allQuickLinks = [];

    let siteSettings = {
        whatsapp_channel_url: DEFAULT_WHATSAPP_CHANNEL,
        upi_id: '',
        upi_name: 'PorashonaX',
        upi_qr_url: ''
    };

    const PAGE_IDS = ['home', 'qa', 'suggestions', 'mcq', 'cheatsheets', 'tools', 'guides'];
    let currentPage = 'home';
    let homeUni = '';
    let homeStream = '';
    let activeUni = '';
    let activeStream = '';
    let activeStudyMode = '';
    let onlyImportant = false;
    let onlyUnrevised = false;
    let onlyBookmarked = false;
    let allAnswersRevealed = false;
    const openAnswerIds = new Set();

    function getUnlockedMap() {
        try { return JSON.parse(sessionStorage.getItem('cux_unlocked_packs') || '{}'); }
        catch { return {}; }
    }
    function saveUnlockedUrl(id, url) {
        const map = getUnlockedMap();
        map[id] = url;
        sessionStorage.setItem('cux_unlocked_packs', JSON.stringify(map));
    }

    function getStoredSet(key) {
        try { return new Set(JSON.parse(localStorage.getItem(key) || '[]')); }
        catch { return new Set(); }
    }
    function saveStoredSet(key, setObj) {
        localStorage.setItem(key, JSON.stringify([...setObj]));
    }

    const revisedIds = getStoredSet('cux_revised_ids');
    const bookmarkIds = getStoredSet('cux_bookmark_ids');
    const syllabusDoneIds = getStoredSet('cux_syllabus_done');

    let countdownTimerId = null;
    let rapidList = [];
    let rapidIndex = 0;
    let mockTimerId = null;

    let mcqSession = [];
    let mcqIdx = 0;
    let mcqScore = 0;
    let mcqAnswered = false;
    let mcqTimerId = null;

    const qaListEl = $('qaList');
    const suggestionsListEl = $('suggestionsList');
    const deptStripEl = $('deptStrip');
    const mobileMenuBtn = $('mobileMenuBtn');
    const mobileDropdown = $('mobileDropdown');

    const searchInput = $('searchInput');
    const subjectFilter = $('subjectFilter');
    const semesterFilter = $('semesterFilter');
    const paperTypeFilter = $('paperTypeFilter');
    const mediumFilter = $('mediumFilter');
    const chapterFilter = $('chapterFilter');
    const priorityFilter = $('priorityFilter');
    const studyModeFilter = $('studyModeFilter');
    const onlyImportantBtn = $('onlyImportantBtn');
    const onlyUnrevisedBtn = $('onlyUnrevisedBtn');
    const onlyBookmarkedBtn = $('onlyBookmarkedBtn');
    const toggleAllAnswersBtn = $('toggleAllAnswersBtn');
    const clearSetupBtn = $('clearSetupBtn');

    // ---------- SPA NAVIGATION + MOBILE THREE-DOT MENU ----------
    function closeMobileMenu() {
        if (mobileDropdown) mobileDropdown.classList.add('hidden');
        if (mobileMenuBtn) {
            mobileMenuBtn.classList.remove('open');
            mobileMenuBtn.setAttribute('aria-expanded', 'false');
        }
    }

    on(mobileMenuBtn, 'click', (e) => {
        e.stopPropagation();
        if (!mobileDropdown) return;
        const isOpen = !mobileDropdown.classList.toggle('hidden');
        mobileMenuBtn.classList.toggle('open', isOpen);
        mobileMenuBtn.setAttribute('aria-expanded', String(isOpen));
    });

    document.addEventListener('click', (e) => {
        if (mobileDropdown && !mobileDropdown.classList.contains('hidden')) {
            if (!mobileDropdown.contains(e.target) && !mobileMenuBtn?.contains(e.target)) {
                closeMobileMenu();
            }
        }
    });

    function navigateTo(pageName) {
        if (!PAGE_IDS.includes(pageName)) pageName = 'home';
        currentPage = pageName;
        closeMobileMenu();
        stopSpeech();

        PAGE_IDS.forEach(id => {
            const section = $(`page-${id}`);
            if (section) section.classList.toggle('hidden', id !== pageName);
        });

        document.querySelectorAll('[data-nav]').forEach(el => {
            if (el.classList.contains('nav-link') || el.classList.contains('mobile-menu-item')) {
                el.classList.toggle('active', el.dataset.nav === pageName);
            }
        });

        if (pageName === 'qa') renderQaSection();
        else if (pageName === 'suggestions') renderSuggestionsSection();
        else if (pageName === 'mcq') updateMcqPoolInfo();
        else if (pageName === 'cheatsheets') renderCheatsheets();
        else if (pageName === 'tools') {
            renderRoutineList();
            renderSyllabusTracker();
        } else if (pageName === 'guides') {
            renderGuidesAndLinks();
        }

        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    document.addEventListener('click', (e) => {
        const navTrigger = e.target.closest('[data-nav]');
        if (!navTrigger) return;
        const target = navTrigger.dataset.nav;
        if (target) navigateTo(target);
    });

    // ---------- READER CONTROLS ----------
    let readerScale = parseFloat(localStorage.getItem('cux_reader_scale') || '1');
    if (Number.isNaN(readerScale) || readerScale < 0.85 || readerScale > 1.35) readerScale = 1;

    function applyReaderScale() {
        document.documentElement.style.setProperty('--reader-scale', String(readerScale));
        localStorage.setItem('cux_reader_scale', String(readerScale));
    }
    applyReaderScale();

    on($('fontDecBtn'), 'click', () => {
        readerScale = Math.max(0.85, +(readerScale - 0.1).toFixed(2));
        applyReaderScale();
        showToast(`Font size: ${Math.round(readerScale * 100)}%`);
    });
    on($('fontIncBtn'), 'click', () => {
        readerScale = Math.min(1.35, +(readerScale + 0.1).toFixed(2));
        applyReaderScale();
        showToast(`Font size: ${Math.round(readerScale * 100)}%`);
    });

    function applyCalmMode(isCalm) {
        document.body.classList.toggle('calm-mode', isCalm);
        localStorage.setItem('cux_calm_mode', isCalm ? '1' : '0');
        if ($('calmModeBtn')) {
            $('calmModeBtn').classList.toggle('btn-cyan-active', isCalm);
            $('calmModeBtn').textContent = isCalm ? 'Animated' : 'Calm';
        }
    }
    applyCalmMode(localStorage.getItem('cux_calm_mode') === '1');
    on($('calmModeBtn'), 'click', () => applyCalmMode(!document.body.classList.contains('calm-mode')));

    // ---------- SETTINGS & SUPPORT MODAL ----------
    function applySiteSettings() {
        const waUrl = sanitizeUrl(siteSettings.whatsapp_channel_url) || DEFAULT_WHATSAPP_CHANNEL;
        ['waHeaderBtn', 'waMobileQuickBtn', 'waHeroBtn', 'waFloatBtn', 'waFooterBtn', 'unlockWaLink'].forEach(id => {
            if ($(id)) $(id).href = waUrl;
        });

        const upiId = siteSettings.upi_id || '';
        const qrUrl = sanitizeUrl(siteSettings.upi_qr_url, true);
        if ($('supportUpiText')) $('supportUpiText').textContent = upiId || 'Contact Admin for UPI';
        if ($('supportQrImg')) {
            if (qrUrl) {
                $('supportQrImg').src = qrUrl;
                $('supportQrImg').classList.remove('hidden');
            } else {
                $('supportQrImg').classList.add('hidden');
            }
        }
    }

    function openSupportModal() {
        closeMobileMenu();
        $('supportModal')?.classList.remove('hidden');
    }
    on($('footerSupportBtn'), 'click', openSupportModal);
    on($('mobSupportBtn'), 'click', openSupportModal);
    on($('closeSupportBtn'), 'click', () => $('supportModal')?.classList.add('hidden'));
    on($('copyUpiBtn'), 'click', async () => {
        if (!siteSettings.upi_id) return showToast('UPI ID not configured yet');
        try {
            await navigator.clipboard.writeText(siteSettings.upi_id);
            showToast('UPI ID copied!');
        } catch { showToast('Copy failed'); }
    });

    // ---------- SAVED STUDENT SETUP ----------
    function loadSavedSetup() {
        try {
            const raw = localStorage.getItem('cux_student_setup');
            if (!raw) return null;
            if (clearSetupBtn) clearSetupBtn.style.display = 'inline-flex';
            return JSON.parse(raw);
        } catch { return null; }
    }

    on($('saveSetupBtn'), 'click', () => {
        localStorage.setItem('cux_student_setup', JSON.stringify({
            university: activeUni,
            stream: activeStream,
            subject: subjectFilter?.value || '',
            semester: semesterFilter?.value || '',
            medium: mediumFilter?.value || '',
            studyMode: activeStudyMode
        }));
        if (clearSetupBtn) clearSetupBtn.style.display = 'inline-flex';
        showToast('Saved your University, Stream, Subject & Term!');
    });

    on(clearSetupBtn, 'click', () => {
        localStorage.removeItem('cux_student_setup');
        clearSetupBtn.style.display = 'none';
        showToast('Cleared saved setup');
    });

    function buildShareUrl(pageOverride = null, extraParams = {}) {
        const params = new URLSearchParams();
        const pg = pageOverride || currentPage;
        if (pg && pg !== 'home') params.set('page', pg);
        if (pg === 'qa') {
            if (searchInput?.value.trim()) params.set('q', searchInput.value.trim());
            if (activeUni) params.set('university', activeUni);
            if (activeStream) params.set('stream', activeStream);
            if (activeStudyMode) params.set('study_mode', activeStudyMode);
            if (subjectFilter?.value) params.set('subject', subjectFilter.value);
            if (semesterFilter?.value) params.set('semester', semesterFilter.value);
            if (paperTypeFilter?.value) params.set('paper_type', paperTypeFilter.value);
            if (mediumFilter?.value) params.set('medium', mediumFilter.value);
            if (onlyImportant) params.set('important', 'true');
        }
        Object.entries(extraParams).forEach(([k, v]) => { if (v) params.set(k, v); });
        const qs = params.toString();
        return `${window.location.origin}${window.location.pathname}${qs ? '?' + qs : ''}`;
    }

    // ---------- SUBJECT COLLECTION HELPERS (UNIVERSITY + STREAM AWARE) ----------
    function getDepartmentCards(uniFilter = '', streamFilter = '') {
        const map = new Map();
        const addEntry = (name, uni, stream, icon) => {
            if (!name) return;
            const cleanUni = normalizeUniversity(uni, 'CU');
            if (uniFilter && cleanUni !== uniFilter) return;
            if (streamFilter && stream !== streamFilter) return;
            const key = `${cleanUni}::${name}`;
            if (!map.has(key)) {
                map.set(key, { name, university: cleanUni, stream: stream || 'Common Papers', icon: icon || '📚' });
            }
        };

        allDepartments.forEach(d => addEntry(d.name, getItemUniversity(d), d.stream, d.icon || '📚'));
        allQuestions.forEach(q => addEntry(q.subject, getItemUniversity(q), q.stream, '📘'));
        allSuggestions.forEach(s => addEntry(s.subject, getItemUniversity(s), s.stream, '📄'));

        return [...map.values()].sort((a, b) => a.name.localeCompare(b.name) || a.university.localeCompare(b.university));
    }

    function getUniqueSubjectNames(uniFilter = '', streamFilter = '') {
        const cards = getDepartmentCards(uniFilter, streamFilter);
        const seen = new Map();
        cards.forEach(c => {
            if (!seen.has(c.name)) {
                seen.set(c.name, c);
            }
        });
        return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
    }

    // ---------- HOME DASHBOARD ----------
    function renderHomeDashboard() {
        const uniqueSubjects = getUniqueSubjectNames('', '').length;
        if ($('homeStatQa')) $('homeStatQa').textContent = allQuestions.length;
        if ($('homeStatSugg')) $('homeStatSugg').textContent = allSuggestions.length;
        if ($('homeStatMcq')) $('homeStatMcq').textContent = allMcqs.length;
        if ($('homeStatDepts')) $('homeStatDepts').textContent = uniqueSubjects;

        if ($('hubCountQa')) $('hubCountQa').textContent = `${allQuestions.length} Q&As`;
        if ($('hubCountSugg')) $('hubCountSugg').textContent = `${allSuggestions.length} PDFs`;
        if ($('hubCountMcq')) $('hubCountMcq').textContent = `${allMcqs.length} MCQs`;
        if ($('hubCountCheats')) $('hubCountCheats').textContent = `${allCheatsheets.length} Sheets`;
        if ($('mobQaCount')) $('mobQaCount').textContent = allQuestions.length;
        if ($('mobSuggCount')) $('mobSuggCount').textContent = allSuggestions.length;

        renderHomeDeptGrid();
        renderPoll();
        renderTrending();
        renderGuidesAndLinks();
    }

    function renderCountdowns() {
        const bar = $('countdownBar');
        if (!bar) return;
        const now = Date.now();
        const upcoming = allCountdowns.filter(c => new Date(c.exam_date).getTime() > now);
        if (upcoming.length === 0) {
            bar.classList.add('hidden');
            return;
        }
        bar.classList.remove('hidden');
        bar.innerHTML = upcoming.map(c => {
            const diff = Math.max(0, new Date(c.exam_date).getTime() - now);
            const days = Math.floor(diff / 86400000);
            const hrs = Math.floor((diff % 86400000) / 3600000);
            const mins = Math.floor((diff % 3600000) / 60000);
            const secs = Math.floor((diff % 60000) / 1000);
            const clockStr = days > 0 ? `${days}d ${hrs}h ${mins}m` : `${hrs}h ${mins}m ${secs}s`;
            const uniMeta = c.university && c.university !== 'All Universities' ? `${c.university} • ` : '';
            return `
            <div class="countdown-card">
                <div>
                    <div class="cd-title">${escapeHtml(c.title)}</div>
                    <div class="cd-meta">${escapeHtml(uniMeta)}${escapeHtml(c.stream)} • ${escapeHtml(c.semester)}</div>
                </div>
                <div class="cd-clock">${clockStr}</div>
            </div>`;
        }).join('');
    }

    function startCountdownLoop() {
        clearInterval(countdownTimerId);
        renderCountdowns();
        if (allCountdowns.length > 0) countdownTimerId = setInterval(renderCountdowns, 1000);
    }

    function renderHomeDeptGrid() {
        const grid = $('homeDeptGrid');
        if (!grid) return;
        const list = getDepartmentCards(homeUni, homeStream);
        if (list.length === 0) {
            grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1; padding:20px;">No departments added for this University &amp; Stream yet.</div>';
            return;
        }
        grid.innerHTML = list.map(d => {
            const qCount = allQuestions.filter(q => q.subject === d.name && getItemUniversity(q) === d.university).length;
            const sCount = allSuggestions.filter(s => s.subject === d.name && getItemUniversity(s) === d.university).length;
            return `
            <button class="dept-card" data-home-subject="${escapeHtml(d.name)}" data-home-uni="${escapeHtml(d.university)}" data-home-stream="${escapeHtml(d.stream)}">
                <div class="dept-card-top">
                    <span class="dept-icon">${escapeHtml(d.icon)}</span>
                    <span class="dept-stream-mini">${escapeHtml(d.university)} • ${escapeHtml(d.stream)}</span>
                </div>
                <div class="dept-name">${escapeHtml(d.name)}</div>
                <div class="dept-meta">${qCount} Q&A • ${sCount} PDF</div>
            </button>`;
        }).join('');
    }

    on($('homeUniPills'), 'click', (e) => {
        const btn = e.target.closest('.uni-pill');
        if (!btn) return;
        homeUni = btn.dataset.uni || '';
        document.querySelectorAll('#homeUniPills .uni-pill').forEach(b => b.classList.toggle('active', b === btn));
        renderHomeDeptGrid();
    });

    on($('homeStreamPills'), 'click', (e) => {
        const btn = e.target.closest('.stream-pill');
        if (!btn) return;
        homeStream = btn.dataset.stream || '';
        document.querySelectorAll('#homeStreamPills .stream-pill').forEach(b => b.classList.toggle('active', b === btn));
        renderHomeDeptGrid();
    });

    on($('homeDeptGrid'), 'click', (e) => {
        const card = e.target.closest('.dept-card');
        if (!card) return;
        activeUni = card.dataset.homeUni || '';
        activeStream = card.dataset.homeStream || '';
        syncUniPills();
        syncStreamPills();
        populateAllSubjectDropdowns(card.dataset.homeSubject);
        populateChapters();
        renderDeptStrip();
        navigateTo('qa');
    });

    // Live Poll
    function renderPoll() {
        const container = $('pollContainer');
        const totalEl = $('pollTotalVotes');
        if (!container) return;

        const poll = allPolls[0];
        if (!poll) {
            $('homePollCard')?.classList.add('hidden');
            return;
        }
        $('homePollCard')?.classList.remove('hidden');

        const opts = [
            { key: 'A', label: poll.option_a, votes: poll.votes_a || 0 },
            { key: 'B', label: poll.option_b, votes: poll.votes_b || 0 },
            { key: 'C', label: poll.option_c, votes: poll.votes_c || 0 },
            { key: 'D', label: poll.option_d, votes: poll.votes_d || 0 }
        ].filter(o => o.label && o.label.trim());

        const total = opts.reduce((s, o) => s + o.votes, 0);
        const votedOpt = localStorage.getItem(`cux_poll_vote_${poll.id}`) || '';
        if (totalEl) totalEl.textContent = `${total} vote${total === 1 ? '' : 's'}`;

        container.innerHTML =
            `<div class="poll-q">${escapeHtml(poll.question)}</div>` +
            opts.map(o => {
                const pct = total > 0 ? Math.round((o.votes / total) * 100) : 0;
                const isMine = votedOpt === o.key;
                return `
                <button class="poll-opt ${isMine ? 'voted' : ''}" data-poll-id="${poll.id}" data-opt="${o.key}">
                    <div class="poll-fill" style="width:${votedOpt ? pct : 0}%;"></div>
                    <span>${escapeHtml(o.label)} ${isMine ? '✓' : ''}</span>
                    ${votedOpt ? `<span class="poll-pct">${pct}%</span>` : ''}
                </button>`;
            }).join('');
    }

    on($('pollContainer'), 'click', async (e) => {
        const btn = e.target.closest('.poll-opt');
        if (!btn) return;
        const pollId = btn.dataset.pollId;
        const opt = btn.dataset.opt;
        if (localStorage.getItem(`cux_poll_vote_${pollId}`)) {
            return showToast('You already voted in this poll');
        }

        try {
            const res = await portalPost('vote_poll', { pollId, option: opt });
            if (!res || !res.success) return showToast('Could not submit vote');
            localStorage.setItem(`cux_poll_vote_${pollId}`, opt);
            if (res.poll) allPolls[0] = res.poll;
            renderPoll();
            showToast('Vote counted!');
        } catch {
            showToast('Could not submit vote');
        }
    });

    function renderTrending() {
        const grid = $('trendingGrid');
        if (!grid) return;

        const topPacks = [...allSuggestions]
            .sort((a, b) => (b.download_count || 0) - (a.download_count || 0))
            .slice(0, 2);

        const recentQs = allQuestions.slice(0, 2);
        const cards = [
            ...topPacks.map(s => {
                const uni = getItemUniversity(s);
                return `
                <button class="trending-card" data-kind="sugg" data-uni="${escapeHtml(uni)}" data-subject="${escapeHtml(s.subject)}" data-semester="${escapeHtml(s.semester)}">
                    <span class="trending-tag">${escapeHtml(uni)} • Trending PDF • ${escapeHtml(s.subject)}</span>
                    <div class="trending-title">${escapeHtml(s.title)}</div>
                    <div class="trending-foot">${escapeHtml(s.semester)} • ${s.download_count || 0} downloads</div>
                </button>`;
            }),
            ...recentQs.map(q => {
                const uni = getItemUniversity(q);
                return `
                <button class="trending-card" data-kind="qa" data-uni="${escapeHtml(uni)}" data-subject="${escapeHtml(q.subject)}" data-semester="${escapeHtml(q.semester || '')}">
                    <span class="trending-tag" style="color:var(--gold-text);">${escapeHtml(uni)} • New Q&A • ${escapeHtml(q.subject)}</span>
                    <div class="trending-title">${escapeHtml(q.question)}</div>
                    <div class="trending-foot">${escapeHtml(q.semester || '')} • ${escapeHtml(q.chapter)}</div>
                </button>`;
            })
        ];

        grid.innerHTML = cards.length
            ? cards.join('')
            : '<p style="color:var(--muted); grid-column:1/-1;">Fresh uploads will appear here soon.</p>';
    }

    on($('trendingGrid'), 'click', (e) => {
        const card = e.target.closest('.trending-card');
        if (!card) return;
        if (card.dataset.kind === 'sugg') {
            if ($('suggUniFilter') && card.dataset.uni) $('suggUniFilter').value = card.dataset.uni;
            if ($('suggSubjectFilter')) $('suggSubjectFilter').value = card.dataset.subject;
            if ($('suggSemesterFilter') && card.dataset.semester) $('suggSemesterFilter').value = card.dataset.semester;
            navigateTo('suggestions');
        } else {
            activeUni = card.dataset.uni || '';
            activeStream = '';
            syncUniPills();
            syncStreamPills();
            populateAllSubjectDropdowns(card.dataset.subject);
            if (semesterFilter && card.dataset.semester) semesterFilter.value = card.dataset.semester;
            populateChapters();
            renderDeptStrip();
            navigateTo('qa');
        }
    });

    // ---------- SUBJECT & CHAPTER FILTERS ----------
    function populateAllSubjectDropdowns(selectedQaSubject = '') {
        const qaList = getUniqueSubjectNames(activeUni, activeStream);
        const allList = getUniqueSubjectNames('', '');

        if (subjectFilter) {
            const prev = selectedQaSubject || subjectFilter.value;
            subjectFilter.innerHTML =
                '<option value="">All Departments / Subjects</option>' +
                qaList.map(d => `<option value="${escapeHtml(d.name)}">${escapeHtml(d.name)} (${escapeHtml(d.stream)})</option>`).join('');
            if (prev && qaList.some(d => d.name === prev)) subjectFilter.value = prev;
        }

        const genericOpts =
            '<option value="">All Subjects</option>' +
            allList.map(d => `<option value="${escapeHtml(d.name)}">${escapeHtml(d.name)}</option>`).join('');

        ['suggSubjectFilter', 'mcqSubjectFilter', 'cheatSubjectFilter', 'sylSubjectFilter', 'mockSubject'].forEach(id => {
            const el = $(id);
            if (!el) return;
            const prev = el.value;
            el.innerHTML = genericOpts;
            if (prev && allList.some(d => d.name === prev)) el.value = prev;
        });
    }

    function populateChapters(selectedChapter = '') {
        if (!chapterFilter) return;
        const sub = subjectFilter?.value || '';
        const filtered = allQuestions.filter(q =>
            (!activeUni || matchesUniversity(q, activeUni)) &&
            (!activeStream || q.stream === activeStream) &&
            (!sub || q.subject === sub)
        );
        const chapters = [...new Set(filtered.map(q => q.chapter))].sort();
        const prev = selectedChapter || chapterFilter.value;
        chapterFilter.innerHTML =
            '<option value="">All Chapters</option>' +
            chapters.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
        if (prev && chapters.includes(prev)) chapterFilter.value = prev;
    }

    function syncUniPills() {
        document.querySelectorAll('#uniPills .uni-pill').forEach(btn => {
            btn.classList.toggle('active', (btn.dataset.uni || '') === activeUni);
        });
    }

    function syncStreamPills() {
        document.querySelectorAll('#streamPills .stream-pill').forEach(btn => {
            btn.classList.toggle('active', (btn.dataset.stream || '') === activeStream);
        });
    }

    function renderDeptStrip() {
        if (!deptStripEl) return;
        const list = getDepartmentCards(activeUni, activeStream);
        const selectedSub = subjectFilter?.value || '';
        const totalMatching = allQuestions.filter(q =>
            (!activeUni || matchesUniversity(q, activeUni)) &&
            (!activeStream || q.stream === activeStream)
        ).length;

        deptStripEl.innerHTML =
            `<button class="dept-card ${!selectedSub ? 'active' : ''}" data-subject="">
                <div class="dept-card-top"><span class="dept-icon">✨</span><span class="dept-stream-mini">${escapeHtml([activeUni || 'ALL', activeStream || 'STREAMS'].join(' • '))}</span></div>
                <div class="dept-name">All Subjects</div>
                <div class="dept-meta">${totalMatching} Q&A</div>
            </button>` +
            list.map(d => {
                const qCount = allQuestions.filter(q => q.subject === d.name && getItemUniversity(q) === d.university).length;
                return `
                <button class="dept-card ${selectedSub === d.name ? 'active' : ''}" data-subject="${escapeHtml(d.name)}" data-uni="${escapeHtml(d.university)}">
                    <div class="dept-card-top"><span class="dept-icon">${escapeHtml(d.icon)}</span><span class="dept-stream-mini">${escapeHtml(d.university)} • ${escapeHtml(d.stream)}</span></div>
                    <div class="dept-name">${escapeHtml(d.name)}</div>
                    <div class="dept-meta">${qCount} Q&A</div>
                </button>`;
            }).join('');
    }

    on($('uniPills'), 'click', (e) => {
        const btn = e.target.closest('.uni-pill');
        if (!btn) return;
        activeUni = btn.dataset.uni || '';
        syncUniPills();
        populateAllSubjectDropdowns();
        populateChapters();
        renderDeptStrip();
        renderQaSection();
    });

    on($('streamPills'), 'click', (e) => {
        const btn = e.target.closest('.stream-pill');
        if (!btn) return;
        activeStream = btn.dataset.stream || '';
        syncStreamPills();
        populateAllSubjectDropdowns();
        populateChapters();
        renderDeptStrip();
        renderQaSection();
    });

    on(deptStripEl, 'click', (e) => {
        const card = e.target.closest('.dept-card');
        if (!card) return;
        if (card.dataset.uni && !activeUni) {
            activeUni = card.dataset.uni;
            syncUniPills();
            populateAllSubjectDropdowns(card.dataset.subject);
        }
        if (subjectFilter) subjectFilter.value = card.dataset.subject || '';
        populateChapters();
        renderDeptStrip();
        renderQaSection();
    });

    // ---------- PAGE 2: Q&A VAULT ----------
    function getFilteredQuestions() {
        const qText = (searchInput?.value || '').trim().toLowerCase();
        const sub = subjectFilter?.value || '';
        const sem = semesterFilter?.value || '';
        const ptype = paperTypeFilter?.value || '';
        const med = mediumFilter?.value || '';
        const chap = chapterFilter?.value || '';
        const prio = priorityFilter?.value || '';
        const mode = activeStudyMode || studyModeFilter?.value || '';

        return allQuestions.filter(item => {
            if (activeUni && !matchesUniversity(item, activeUni)) return false;
            if (activeStream && item.stream !== activeStream) return false;
            if (mode && normalizeStudyMode(item.study_mode) !== mode) return false;
            if (sub && item.subject !== sub) return false;
            if (sem && item.semester !== sem) return false;
            if (ptype && item.paper_type !== ptype) return false;
            if (med && item.medium !== med) return false;
            if (chap && item.chapter !== chap) return false;
            if (prio && item.priority !== prio) return false;
            if (onlyImportant && !item.is_important) return false;
            if (onlyUnrevised && revisedIds.has(item.id)) return false;
            if (onlyBookmarked && !bookmarkIds.has(item.id)) return false;
            if (qText) {
                const uni = getItemUniversity(item);
                const hay = `${uni} ${item.stream} ${item.study_mode || ''} ${item.subject} ${item.semester} ${item.paper_type} ${item.paper_code} ${item.chapter} ${item.question} ${item.answer} ${item.pyq_year} ${item.marks}`.toLowerCase();
                if (!hay.includes(qText)) return false;
            }
            return true;
        });
    }

    function renderExamPatternCard() {
        const box = $('patternBox');
        if (!box) return;
        const sub = subjectFilter?.value || '';
        const sem = semesterFilter?.value || '';
        const ptype = paperTypeFilter?.value || '';
        if (!sub) { box.classList.add('hidden'); return; }

        const match = allPatterns.find(p =>
            p.subject === sub &&
            (!activeUni || matchesUniversity(p, activeUni)) &&
            (!sem || p.semester === sem) &&
            (!ptype || p.paper_type === ptype)
        );
        if (!match) { box.classList.add('hidden'); return; }

        const uni = getItemUniversity(match);
        if ($('patternHeader')) $('patternHeader').textContent = `Marks Pattern: [${uni}] ${match.subject} (${match.semester} • ${match.paper_type})`;
        if ($('patternBadge')) $('patternBadge').textContent = match.total_marks;
        if ($('patternContent')) $('patternContent').textContent = match.pattern_details;
        box.classList.remove('hidden');
    }

    function renderQaSection() {
        const items = getFilteredQuestions();
        const qQuery = (searchInput?.value || '').trim();

        const scopedPool = allQuestions.filter(q =>
            (!activeUni || matchesUniversity(q, activeUni)) &&
            (!activeStream || q.stream === activeStream)
        );
        const totalQ = scopedPool.length;
        const revCount = scopedPool.filter(q => revisedIds.has(q.id)).length;
        const pct = totalQ > 0 ? Math.round((revCount / totalQ) * 100) : 0;
        const readiness = computeReadinessScore(scopedPool, revisedIds, bookmarkIds);

        if ($('progressPct')) $('progressPct').textContent = `${pct}%`;
        if ($('progressFill')) $('progressFill').style.width = `${pct}%`;
        if ($('progressNote')) $('progressNote').textContent = `${revCount} of ${totalQ} revised`;
        if ($('readinessBadge')) $('readinessBadge').textContent = `Readiness ${readiness}%`;
        if ($('qaShowingBadge')) $('qaShowingBadge').textContent = `Showing ${items.length} Q&As`;

        if ($('printMeta')) {
            $('printMeta').textContent = [
                activeUni || 'CU / VU / NSOU',
                activeStream || 'All Streams',
                activeStudyMode || studyModeFilter?.value || 'All Modes',
                subjectFilter?.value || 'All Subjects',
                semesterFilter?.value || 'All Semesters',
                onlyImportant ? 'Important Only' : 'Complete Q&A Set'
            ].join('  •  ');
        }

        renderExamPatternCard();
        if (!qaListEl) return;

        if (items.length === 0) {
            qaListEl.innerHTML = '<div class="empty-state">No Q&As found for these filters. Try resetting filters or requesting this topic!</div>';
            return;
        }

        qaListEl.innerHTML = items.map((item, idx) => {
            const isRevised = revisedIds.has(item.id);
            const isBookmarked = bookmarkIds.has(item.id);
            const isOpen = allAnswersRevealed || openAnswerIds.has(item.id);
            const safeImg = sanitizeUrl(item.image_url, true);
            const ytEmbed = getYouTubeEmbedUrl(item.video_url);
            const repeats = countPyqRepeats(item.pyq_year);
            const wordCount = countWords(item.answer);
            const uni = getItemUniversity(item);
            const mode = normalizeStudyMode(item.study_mode);
            const marksTier = estimateMarksTier(wordCount, mode);

            const prioBadge =
                item.priority === 'sure_shot'
                    ? '<span class="badge badge-sureshot">Sure-Shot</span>'
                    : item.priority === 'high'
                    ? '<span class="badge badge-important">High Priority</span>'
                    : '';

            const heatBadge = repeats >= 2 ? `<span class="badge badge-heat">Repeated ${repeats}×</span>` : '';
            const modeBadge = mode !== 'Exam' ? `<span class="badge badge-paper">${escapeHtml(mode)}</span>` : '';

            return `
            <article class="qa-card ${item.is_important ? 'is-important' : ''} ${isRevised ? 'is-revised' : ''}" data-id="${item.id}">
                <div class="qa-meta">
                    <span class="badge badge-uni">${escapeHtml(uni)}</span>
                    ${item.stream ? `<span class="badge badge-stream">${escapeHtml(item.stream)}</span>` : ''}
                    ${modeBadge}
                    <span class="badge badge-subject">${escapeHtml(item.subject)}</span>
                    ${item.semester ? `<span class="badge badge-paper">${escapeHtml(item.semester)} • ${escapeHtml(item.paper_type || '')}${item.paper_code ? ` (${escapeHtml(item.paper_code)})` : ''}</span>` : ''}
                    <span class="badge badge-chapter">${escapeHtml(item.chapter)}</span>
                    ${item.medium ? `<span class="badge badge-tag">${escapeHtml(item.medium)}</span>` : ''}
                    ${item.is_important ? '<span class="badge badge-important">★ Important</span>' : ''}
                    ${prioBadge}
                    ${heatBadge}
                    ${item.marks ? `<span class="badge badge-tag">${escapeHtml(item.marks)}</span>` : ''}
                    ${item.pyq_year ? `<span class="badge badge-tag">${escapeHtml(item.pyq_year)}</span>` : ''}
                </div>

                <div class="qa-question"><span class="q-num">Q${idx + 1}.</span>${formatTextWithHighlight(item.question, qQuery)}</div>

                <div class="qa-answer-collapse ${isOpen ? 'visible' : ''}" id="ans-${item.id}">
                    <div class="qa-answer-inner">
                        <div class="qa-answer-box">
                            <div class="answer-header">
                                <div style="display:flex; align-items:center; gap:7px; flex-wrap:wrap;">
                                    <span class="answer-label">Verified Solution</span>
                                    <span class="badge badge-tag">${wordCount} ${wordCount === 1 ? 'Word' : 'Words'}</span>
                                    <span class="badge badge-paper">${escapeHtml(marksTier)}</span>
                                </div>
                                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                                    ${ytEmbed ? `<button class="btn btn-sm btn-rose watch-vid-btn" data-id="${item.id}">Watch Video</button>` : ''}
                                    <button class="btn btn-sm speak-btn" data-id="${item.id}">Listen</button>
                                    <button class="btn btn-sm status-card-btn" data-id="${item.id}">Story Card</button>
                                    <button class="btn btn-sm copy-ans-btn" data-id="${item.id}">Copy</button>
                                </div>
                            </div>
                            <div class="qa-answer-text">${formatTextWithHighlight(item.answer, qQuery)}</div>
                            ${safeImg ? `<img class="qa-image" src="${escapeHtml(safeImg)}" alt="Reference Diagram" loading="lazy" />` : ''}
                        </div>
                    </div>
                </div>

                <div class="qa-footer">
                    <button class="btn btn-sm btn-primary toggle-ans-btn" data-id="${item.id}">
                        ${isOpen ? 'Hide Answer' : 'Reveal Answer'}
                    </button>
                    <div class="qa-user-actions">
                        <button class="btn btn-sm bookmark-btn ${isBookmarked ? 'btn-cyan-active' : ''}" data-id="${item.id}">
                            ${isBookmarked ? 'Bookmarked' : 'Bookmark'}
                        </button>
                        <button class="btn btn-sm revise-btn ${isRevised ? 'btn-emerald-active' : ''}" data-id="${item.id}">
                            ${isRevised ? 'Revised ✓' : 'Mark Revised'}
                        </button>
                    </div>
                </div>
            </article>`;
        }).join('');

        renderMathSafely(qaListEl);
    }

    on(qaListEl, 'click', async (e) => {
        const ansBtn = e.target.closest('.toggle-ans-btn');
        if (ansBtn) {
            const id = ansBtn.dataset.id;
            const box = $(`ans-${id}`);
            if (!box) return;
            const visible = box.classList.toggle('visible');
            if (visible) openAnswerIds.add(id);
            else openAnswerIds.delete(id);
            ansBtn.textContent = visible ? 'Hide Answer' : 'Reveal Answer';
            return;
        }

        const vidBtn = e.target.closest('.watch-vid-btn');
        if (vidBtn) {
            const item = allQuestions.find(q => q.id === vidBtn.dataset.id);
            const embed = item ? getYouTubeEmbedUrl(item.video_url) : '';
            if (!embed) return showToast('Invalid video URL');
            if ($('videoModalTitle')) $('videoModalTitle').textContent = `${item.subject} — Video Explanation`;
            if ($('videoFrame')) $('videoFrame').src = embed;
            $('videoModal')?.classList.remove('hidden');
            return;
        }

        const speakBtn = e.target.closest('.speak-btn');
        if (speakBtn) {
            const item = allQuestions.find(q => q.id === speakBtn.dataset.id);
            if (item) speakText(`${item.question}. ${item.answer}`, item.id, speakBtn);
            return;
        }

        const cardBtn = e.target.closest('.status-card-btn');
        if (cardBtn) {
            const item = allQuestions.find(q => q.id === cardBtn.dataset.id);
            if (item) await generateStatusCard(item);
            return;
        }

        const copyBtn = e.target.closest('.copy-ans-btn');
        if (copyBtn) {
            const item = allQuestions.find(q => q.id === copyBtn.dataset.id);
            if (item) {
                const uni = getItemUniversity(item);
                try {
                    await navigator.clipboard.writeText(`PorashonaX — Not Official, Just Essential\n${uni} • ${item.stream || ''} • ${item.subject} (${item.semester || ''})\n\nQ: ${item.question}\n\nAns:\n${item.answer}`);
                    showToast('Q&A copied to clipboard!');
                } catch { showToast('Clipboard blocked'); }
            }
            return;
        }

        const bmBtn = e.target.closest('.bookmark-btn');
        if (bmBtn) {
            const id = bmBtn.dataset.id;
            if (bookmarkIds.has(id)) { bookmarkIds.delete(id); showToast('Removed bookmark'); }
            else { bookmarkIds.add(id); showToast('Bookmarked'); }
            saveStoredSet('cux_bookmark_ids', bookmarkIds);
            renderQaSection();
            return;
        }

        const revBtn = e.target.closest('.revise-btn');
        if (revBtn) {
            const id = revBtn.dataset.id;
            if (revisedIds.has(id)) revisedIds.delete(id);
            else { revisedIds.add(id); showToast('Marked Revised'); }
            saveStoredSet('cux_revised_ids', revisedIds);
            renderQaSection();
        }
    });

    on($('closeVideoBtn'), 'click', () => {
        $('videoModal')?.classList.add('hidden');
        if ($('videoFrame')) $('videoFrame').src = '';
    });

    // ---------- WHATSAPP STATUS CARD (CINZEL + SPACE GROTESK + FLOWING WAVES) ----------
    async function generateStatusCard(item) {
        const canvas = $('statusCanvas');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        const W = canvas.width;
        const H = canvas.height;

        if (document.fonts && typeof document.fonts.load === 'function') {
            await Promise.allSettled([
                document.fonts.load('900 64px "Cinzel"'),
                document.fonts.load('700 26px "Space Grotesk"'),
                document.fonts.load('800 42px "Outfit"'),
                document.fonts.load('500 34px "Plus Jakarta Sans"'),
                document.fonts.load('500 34px "Anek Bangla"'),
                document.fonts.load('700 25px "JetBrains Mono"')
            ]);
            await document.fonts.ready;
        }

        const setTracking = (val) => {
            if ('letterSpacing' in ctx) ctx.letterSpacing = val;
        };

        const grad = ctx.createLinearGradient(0, 0, W, H);
        grad.addColorStop(0, '#071026');
        grad.addColorStop(0.5, '#0b1e49');
        grad.addColorStop(1, '#02040a');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);

        const g1 = ctx.createRadialGradient(W * 0.2, H * 0.14, 20, W * 0.2, H * 0.14, 460);
        g1.addColorStop(0, 'rgba(34, 211, 238, 0.28)');
        g1.addColorStop(1, 'transparent');
        ctx.fillStyle = g1;
        ctx.fillRect(0, 0, W, H);

        const g2 = ctx.createRadialGradient(W * 0.86, H * 0.82, 20, W * 0.86, H * 0.82, 460);
        g2.addColorStop(0, 'rgba(250, 204, 21, 0.22)');
        g2.addColorStop(1, 'transparent');
        ctx.fillStyle = g2;
        ctx.fillRect(0, 0, W, H);

        ctx.save();
        for (let y = 70; y < H; y += 96) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            for (let x = 0; x <= W; x += 240) {
                ctx.quadraticCurveTo(x + 60, y - 26, x + 120, y);
                ctx.quadraticCurveTo(x + 180, y + 26, x + 240, y);
            }
            ctx.strokeStyle = 'rgba(34, 211, 238, 0.11)';
            ctx.lineWidth = 2;
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(0, y + 24);
            for (let x = 0; x <= W; x += 240) {
                ctx.quadraticCurveTo(x + 60, y - 2, x + 120, y + 24);
                ctx.quadraticCurveTo(x + 180, y + 50, x + 240, y + 24);
            }
            ctx.strokeStyle = 'rgba(250, 204, 21, 0.07)';
            ctx.lineWidth = 1.6;
            ctx.stroke();
        }
        ctx.restore();

        const brandGrad = ctx.createLinearGradient(86, 100, 660, 165);
        brandGrad.addColorStop(0, '#ffffff');
        brandGrad.addColorStop(0.45, '#38bdf8');
        brandGrad.addColorStop(1, '#fde047');
        ctx.fillStyle = brandGrad;
        ctx.font = '900 64px "Cinzel", serif';
        setTracking('5px');
        ctx.fillText('PorashonaX', 86, 158);

        ctx.fillStyle = '#38bdf8';
        ctx.font = '700 25px "Space Grotesk", sans-serif';
        setTracking('6px');
        ctx.fillText('NOT OFFICIAL, JUST ESSENTIAL', 88, 206);
        setTracking('0px');

        const pillText = [getItemUniversity(item), item.stream, item.subject, item.semester, item.paper_type].filter(Boolean).join('  •  ');
        ctx.font = '700 26px "Space Grotesk", "Plus Jakarta Sans", sans-serif';
        const pillWidth = Math.min(W - 172, ctx.measureText(pillText).width + 68);
        ctx.fillStyle = 'rgba(59, 130, 246, 0.28)';
        ctx.beginPath();
        ctx.roundRect(86, 260, pillWidth, 66, 33);
        ctx.fill();
        ctx.fillStyle = '#e0f2fe';
        ctx.fillText(pillText, 120, 302);

        ctx.fillStyle = 'rgba(11, 22, 49, 0.68)';
        ctx.beginPath();
        ctx.roundRect(76, 372, W - 152, 1264, 42);
        ctx.fill();

        const sheen = ctx.createLinearGradient(76, 372, W - 76, 372);
        sheen.addColorStop(0, 'rgba(255, 255, 255, 0)');
        sheen.addColorStop(0.5, 'rgba(125, 211, 252, 0.35)');
        sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = sheen;
        ctx.fillRect(118, 372, W - 236, 3);

        ctx.fillStyle = '#fde047';
        ctx.font = '700 25px "Space Grotesk", sans-serif';
        setTracking('3px');
        ctx.fillText(item.priority === 'sure_shot' ? 'SURE-SHOT EXAM QUESTION' : 'IMPORTANT EXAM QUESTION', 124, 452);
        setTracking('0px');

        ctx.fillStyle = '#ffffff';
        ctx.font = '800 42px "Outfit", "Anek Bangla", sans-serif';
        let nextY = drawWrappedText(ctx, item.question, 124, 534, W - 248, 58, 6);

        nextY += 38;
        ctx.fillStyle = '#38bdf8';
        ctx.font = '700 25px "Space Grotesk", sans-serif';
        setTracking('3px');
        ctx.fillText('KEY ANSWER', 124, nextY);
        setTracking('0px');

        ctx.fillStyle = '#dbeafe';
        ctx.font = '500 34px "Plus Jakarta Sans", "Anek Bangla", sans-serif';
        drawWrappedText(ctx, item.answer, 124, nextY + 56, W - 248, 50, 14);

        const displayChannel = (siteSettings.whatsapp_channel_url || DEFAULT_WHATSAPP_CHANNEL).replace(/^https?:\/\//i, '');
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 26px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('Free CU • VU • NSOU Q&As & PDFs on PorashonaX', 86, 1742);
        ctx.fillStyle = '#4ade80';
        ctx.font = '700 25px "JetBrains Mono", monospace';
        ctx.fillText(displayChannel, 86, 1798);

        $('statusCardModal')?.classList.remove('hidden');
    }

    on($('closeStatusCardBtn'), 'click', () => $('statusCardModal')?.classList.add('hidden'));
    on($('downloadStatusCardBtn'), 'click', () => {
        const canvas = $('statusCanvas');
        if (!canvas) return;
        const link = document.createElement('a');
        link.download = `PorashonaX-Card-${Date.now()}.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
        showToast('Story Card PNG downloaded!');
    });

    // Q&A Filter Controls
    on(searchInput, 'input', renderQaSection);
    on(subjectFilter, 'change', () => { populateChapters(); renderDeptStrip(); renderQaSection(); });
    on(semesterFilter, 'change', renderQaSection);
    on(paperTypeFilter, 'change', renderQaSection);
    on(mediumFilter, 'change', renderQaSection);
    on(chapterFilter, 'change', renderQaSection);
    on(priorityFilter, 'change', renderQaSection);
    on(studyModeFilter, 'change', () => {
        activeStudyMode = studyModeFilter.value || '';
        renderQaSection();
    });

    on(onlyImportantBtn, 'click', () => {
        onlyImportant = !onlyImportant;
        onlyImportantBtn.classList.toggle('btn-gold', onlyImportant);
        renderQaSection();
    });
    on(onlyUnrevisedBtn, 'click', () => {
        onlyUnrevised = !onlyUnrevised;
        onlyUnrevisedBtn.classList.toggle('btn-cyan-active', onlyUnrevised);
        renderQaSection();
    });
    on(onlyBookmarkedBtn, 'click', () => {
        onlyBookmarked = !onlyBookmarked;
        onlyBookmarkedBtn.classList.toggle('btn-cyan-active', onlyBookmarked);
        renderQaSection();
    });
    on($('copyStudySheetBtn'), 'click', () => copyFilteredStudySheet(getFilteredQuestions()));

    on($('resetFiltersBtn'), 'click', () => {
        activeUni = '';
        activeStream = '';
        activeStudyMode = '';
        [searchInput, subjectFilter, semesterFilter, paperTypeFilter, mediumFilter, chapterFilter, priorityFilter, studyModeFilter].forEach(el => { if (el) el.value = ''; });
        onlyImportant = false;
        onlyUnrevised = false;
        onlyBookmarked = false;
        onlyImportantBtn?.classList.remove('btn-gold');
        onlyUnrevisedBtn?.classList.remove('btn-cyan-active');
        onlyBookmarkedBtn?.classList.remove('btn-cyan-active');
        syncUniPills();
        syncStreamPills();
        populateAllSubjectDropdowns();
        populateChapters();
        renderDeptStrip();
        renderQaSection();
        showToast('Filters reset');
    });
    on(toggleAllAnswersBtn, 'click', () => {
        allAnswersRevealed = !allAnswersRevealed;
        if (!allAnswersRevealed) openAnswerIds.clear();
        toggleAllAnswersBtn.textContent = allAnswersRevealed ? 'Hide All Answers' : 'Reveal All Answers';
        renderQaSection();
    });
    on($('shareLinkBtn'), 'click', async () => {
        const url = buildShareUrl('qa');
        try { await navigator.clipboard.writeText(url); showToast('Filtered link copied!'); }
        catch { showToast('Copy failed'); }
    });
    on($('printPdfBtn'), 'click', () => window.print());

    // ---------- PAGE 3: SUGGESTION DOWNLOADS ----------
    function getFilteredSuggestions() {
        const qText = ($('suggSearchInput')?.value || '').trim().toLowerCase();
        const uni = $('suggUniFilter')?.value || '';
        const st = $('suggStreamFilter')?.value || '';
        const sub = $('suggSubjectFilter')?.value || '';
        const sem = $('suggSemesterFilter')?.value || '';
        const ptype = $('suggPaperTypeFilter')?.value || '';
        const cat = $('suggCategoryFilter')?.value || '';
        const med = $('suggMediumFilter')?.value || '';
        const mode = $('suggStudyModeFilter')?.value || '';

        return allSuggestions.filter(item => {
            if (uni && !matchesUniversity(item, uni)) return false;
            if (st && item.stream !== st) return false;
            if (mode && normalizeStudyMode(item.study_mode) !== mode) return false;
            if (sub && item.subject !== sub) return false;
            if (sem && item.semester !== sem) return false;
            if (ptype && item.paper_type !== ptype) return false;
            if (cat && item.category !== cat) return false;
            if (med && item.medium !== med) return false;
            if (qText) {
                const itemUni = getItemUniversity(item);
                const hay = `${itemUni} ${item.title} ${item.stream} ${item.study_mode || ''} ${item.subject} ${item.semester} ${item.paper_type} ${item.category} ${item.exam_year} ${item.description}`.toLowerCase();
                if (!hay.includes(qText)) return false;
            }
            return true;
        });
    }

    function renderSuggestionsSection() {
        const items = getFilteredSuggestions();
        const uni = $('suggUniFilter')?.value || '';
        const sub = $('suggSubjectFilter')?.value || '';
        const sem = $('suggSemesterFilter')?.value || '';
        const matchingImp = allQuestions.filter(q =>
            q.is_important &&
            (!uni || matchesUniversity(q, uni)) &&
            (!sub || q.subject === sub) &&
            (!sem || q.semester === sem)
        ).length;

        if ($('autoPackDesc')) {
            $('autoPackDesc').textContent = `${matchingImp} Important Q&A(s) ready to compile for ${uni || 'All Universities'} • ${sub || 'All Subjects'} (${sem || 'All Semesters'}).`;
        }
        if (!suggestionsListEl) return;

        if (items.length === 0) {
            suggestionsListEl.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">No uploaded PDF suggestion packs match this filter yet.</div>';
            return;
        }

        const unlockedMap = getUnlockedMap();

        suggestionsListEl.innerHTML = items.map(item => {
            const isLocked = item.is_locked && !unlockedMap[item.id];
            const itemUni = getItemUniversity(item);
            const mode = normalizeStudyMode(item.study_mode);
            const modeBadge = mode !== 'Exam' ? `<span class="badge badge-paper">${escapeHtml(mode)}</span>` : '';
            return `
            <article class="sugg-card ${item.is_featured ? 'featured' : ''}">
                <div>
                    <div class="qa-meta">
                        <span class="badge badge-uni">${escapeHtml(itemUni)}</span>
                        <span class="badge badge-stream">${escapeHtml(item.stream)}</span>
                        ${modeBadge}
                        <span class="badge badge-subject">${escapeHtml(item.subject)}</span>
                        <span class="badge badge-paper">${escapeHtml(item.semester)} • ${escapeHtml(item.paper_type)}</span>
                        <span class="badge badge-tag">${escapeHtml(item.medium)}</span>
                        ${item.is_featured ? '<span class="badge badge-important">★ Featured</span>' : ''}
                        ${isLocked ? '<span class="badge badge-locked">Channel Locked</span>' : ''}
                    </div>
                    <h3 class="sugg-title">${escapeHtml(item.title)}</h3>
                    ${item.description ? `<p class="sugg-desc" style="margin-top:6px;">${escapeHtml(item.description)}</p>` : ''}
                </div>

                <div>
                    <div class="sugg-stats">
                        <span>${escapeHtml(item.category)} • ${escapeHtml(item.exam_year)}</span>
                        <span style="color:var(--emerald); font-weight:700;" id="dl-count-${item.id}">${item.download_count || 0} DLs</span>
                    </div>
                    <div class="sugg-actions" style="margin-top:10px;">
                        ${isLocked
                            ? `<button class="btn btn-sm btn-gold unlock-sugg-btn" data-id="${item.id}">Unlock PDF</button>`
                            : `<button class="btn btn-sm preview-sugg-btn" data-id="${item.id}">Preview</button>
                               <button class="btn btn-sm btn-primary download-sugg-btn" data-id="${item.id}">Download</button>`
                        }
                        <button class="btn btn-sm share-sugg-btn" data-id="${item.id}" style="flex:0 0 auto;">Share</button>
                        <button class="btn btn-sm btn-rose flag-sugg-btn" data-id="${item.id}" style="flex:0 0 auto;" title="Report Broken PDF">!</button>
                    </div>
                </div>
            </article>`;
        }).join('');
    }

    ['suggSearchInput', 'suggUniFilter', 'suggStreamFilter', 'suggStudyModeFilter', 'suggSubjectFilter', 'suggSemesterFilter', 'suggPaperTypeFilter', 'suggCategoryFilter', 'suggMediumFilter'].forEach(id => {
        on($(id), id === 'suggSearchInput' ? 'input' : 'change', renderSuggestionsSection);
    });
    on($('resetSuggFiltersBtn'), 'click', () => {
        ['suggSearchInput', 'suggUniFilter', 'suggStreamFilter', 'suggStudyModeFilter', 'suggSubjectFilter', 'suggSemesterFilter', 'suggPaperTypeFilter', 'suggCategoryFilter', 'suggMediumFilter'].forEach(id => {
            if ($(id)) $(id).value = '';
        });
        renderSuggestionsSection();
    });

    on($('autoExportImpPdfBtn'), 'click', () => {
        const uni = $('suggUniFilter')?.value || '';
        const st = $('suggStreamFilter')?.value || '';
        const sub = $('suggSubjectFilter')?.value || '';
        const sem = $('suggSemesterFilter')?.value || '';
        activeUni = uni;
        activeStream = st;
        syncUniPills();
        syncStreamPills();
        populateAllSubjectDropdowns(sub);
        if (semesterFilter) semesterFilter.value = sem;
        onlyImportant = true;
        onlyImportantBtn?.classList.add('btn-gold');
        navigateTo('qa');
        if (getFilteredQuestions().length === 0) return showToast('No Important Q&As found for this selection');
        setTimeout(() => window.print(), 250);
    });

    async function bumpDownloadCount(item) {
        try {
            const res = await portalPost('increment_download', { id: item.id });
            if (typeof res.count === 'number') {
                item.download_count = res.count;
                const badge = $(`dl-count-${item.id}`);
                if (badge) badge.textContent = `${res.count} DLs`;
            }
        } catch (err) { console.error(err); }
    }

    on(suggestionsListEl, 'click', async (e) => {
        const unlockBtn = e.target.closest('.unlock-sugg-btn');
        if (unlockBtn) {
            const item = allSuggestions.find(s => s.id === unlockBtn.dataset.id);
            if (!item) return;
            if ($('unlockPackId')) $('unlockPackId').value = item.id;
            if ($('unlockPackTitle')) $('unlockPackTitle').textContent = item.title;
            if ($('unlockCodeInput')) $('unlockCodeInput').value = '';
            if ($('unlockErrorMsg')) $('unlockErrorMsg').classList.add('hidden');
            $('unlockModal')?.classList.remove('hidden');
            return;
        }

        const unlockedMap = getUnlockedMap();
        const previewBtn = e.target.closest('.preview-sugg-btn');
        if (previewBtn) {
            const item = allSuggestions.find(s => s.id === previewBtn.dataset.id);
            if (!item) return;
            const rawUrl = item.file_url || unlockedMap[item.id];
            const embedUrl = getEmbedPreviewUrl(rawUrl);
            const dlUrl = getDirectDownloadUrl(rawUrl);
            if (!embedUrl) return showToast('Invalid PDF URL');
            if ($('previewTitle')) $('previewTitle').textContent = `${item.title} (${item.subject})`;
            if ($('previewFrame')) $('previewFrame').src = embedUrl;
            if ($('previewOpenNew')) $('previewOpenNew').href = dlUrl;
            $('previewModal')?.classList.remove('hidden');
            return;
        }

        const dlBtn = e.target.closest('.download-sugg-btn');
        if (dlBtn) {
            const item = allSuggestions.find(s => s.id === dlBtn.dataset.id);
            if (!item) return;
            const dlUrl = getDirectDownloadUrl(item.file_url || unlockedMap[item.id]);
            if (!dlUrl) return showToast('Invalid download link');
            window.open(dlUrl, '_blank', 'noopener,noreferrer');
            showToast(`Downloading ${item.subject} PDF...`);
            await bumpDownloadCount(item);
            return;
        }

        const shareBtn = e.target.closest('.share-sugg-btn');
        if (shareBtn) {
            const item = allSuggestions.find(s => s.id === shareBtn.dataset.id);
            if (!item) return;
            const uni = getItemUniversity(item);
            const link = buildShareUrl('suggestions', { university: uni, subject: item.subject, semester: item.semester });
            const msg = `*PorashonaX* — _Not Official, Just Essential_\n*${item.title}*\n${uni} | ${item.stream} | ${item.subject} | ${item.semester} (${item.paper_type})\nDownload: ${link}\nChannel: ${siteSettings.whatsapp_channel_url}`;
            try { await navigator.clipboard.writeText(msg); showToast('Share message copied!'); }
            catch { showToast('Clipboard blocked'); }
            return;
        }

        const flagBtn = e.target.closest('.flag-sugg-btn');
        if (flagBtn) {
            const item = allSuggestions.find(s => s.id === flagBtn.dataset.id);
            if (!item) return;
            if ($('reqType')) $('reqType').value = 'error_report';
            if ($('reqUni')) $('reqUni').value = getItemUniversity(item);
            if ($('reqStream')) $('reqStream').value = item.stream || 'B.A.';
            if ($('reqSubject')) $('reqSubject').value = item.subject;
            if ($('reqSemester')) $('reqSemester').value = item.semester || 'Sem 1';
            if ($('reqPaperType')) $('reqPaperType').value = item.paper_type || '';
            if ($('reqDetails')) $('reqDetails').value = `Broken PDF Report — "${item.title}" (ID: ${item.id.slice(0, 8)})`;
            $('requestModal')?.classList.remove('hidden');
        }
    });

    on($('closePreviewBtn'), 'click', () => {
        $('previewModal')?.classList.add('hidden');
        if ($('previewFrame')) $('previewFrame').src = '';
    });

    on($('closeUnlockBtn'), 'click', () => $('unlockModal')?.classList.add('hidden'));
    on($('unlockForm'), 'submit', async (e) => {
        e.preventDefault();
        const id = $('unlockPackId')?.value;
        const code = ($('unlockCodeInput')?.value || '').trim();
        const errEl = $('unlockErrorMsg');
        const btn = $('unlockSubmitBtn');
        if (errEl) errEl.classList.add('hidden');
        if (btn) { btn.disabled = true; btn.textContent = 'Checking...'; }

        try {
            const res = await portalPost('unlock_suggestion', { id, code });
            if (!res || !res.success || !res.file_url) {
                if (errEl) {
                    errEl.textContent = (res && res.error) || 'Incorrect passcode';
                    errEl.classList.remove('hidden');
                }
                return;
            }
            saveUnlockedUrl(id, res.file_url);
            const item = allSuggestions.find(s => s.id === id);
            if (item) {
                item.file_url = res.file_url;
                await bumpDownloadCount(item);
            }
            $('unlockModal')?.classList.add('hidden');
            renderSuggestionsSection();
            window.open(getDirectDownloadUrl(res.file_url), '_blank', 'noopener,noreferrer');
            showToast('Unlocked! Downloading PDF...');
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Unlock & Download'; }
        }
    });

    // ---------- PAGE 4: MCQ PRACTICE ARENA ----------
    function getFilteredMcqs() {
        const uni = $('mcqUniFilter')?.value || '';
        const st = $('mcqStreamFilter')?.value || '';
        const sub = $('mcqSubjectFilter')?.value || '';
        const sem = $('mcqSemesterFilter')?.value || '';
        const med = $('mcqMediumFilter')?.value || '';
        return allMcqs.filter(m =>
            (!uni || matchesUniversity(m, uni)) &&
            (!st || m.stream === st) &&
            (!sub || m.subject === sub) &&
            (!sem || m.semester === sem) &&
            (!med || m.medium === med)
        );
    }

    function updateMcqPoolInfo() {
        const pool = getFilteredMcqs();
        if ($('mcqPoolNote')) $('mcqPoolNote').textContent = `${pool.length} MCQs available`;
    }

    ['mcqUniFilter', 'mcqStreamFilter', 'mcqSubjectFilter', 'mcqSemesterFilter', 'mcqMediumFilter'].forEach(id => {
        on($(id), 'change', updateMcqPoolInfo);
    });

    function stopMcqTimer() {
        clearInterval(mcqTimerId);
        mcqTimerId = null;
        $('mcqTimerBadge')?.classList.add('hidden');
    }

    function renderMcqQuestion() {
        const q = mcqSession[mcqIdx];
        if (!q) return finishMcqQuiz();
        mcqAnswered = false;
        const uni = getItemUniversity(q);

        if ($('mcqProgressText')) $('mcqProgressText').textContent = `Question ${mcqIdx + 1} of ${mcqSession.length}`;
        if ($('mcqScoreLive')) $('mcqScoreLive').textContent = `Score: ${mcqScore}`;
        if ($('mcqMetaTags')) {
            $('mcqMetaTags').innerHTML = `
                <span class="badge badge-uni">${escapeHtml(uni)}</span>
                <span class="badge badge-stream">${escapeHtml(q.stream)}</span>
                <span class="badge badge-subject">${escapeHtml(q.subject)}</span>
                <span class="badge badge-paper">${escapeHtml(q.semester)} • ${escapeHtml(q.paper_type)}</span>
                <span class="badge badge-chapter">${escapeHtml(q.chapter)}</span>`;
        }
        if ($('mcqQuestionText')) $('mcqQuestionText').textContent = q.question;
        $('mcqExplanationBox')?.classList.add('hidden');
        if ($('nextMcqBtn')) {
            $('nextMcqBtn').classList.add('hidden');
            $('nextMcqBtn').textContent = mcqIdx === mcqSession.length - 1 ? 'Finish Quiz' : 'Next Question →';
        }

        const opts = [
            { k: 'A', v: q.option_a },
            { k: 'B', v: q.option_b },
            { k: 'C', v: q.option_c },
            { k: 'D', v: q.option_d }
        ];
        if ($('mcqOptionsWrap')) {
            $('mcqOptionsWrap').innerHTML = opts.map(o => `
                <button class="mcq-option" data-opt="${o.k}">
                    <span class="mcq-letter">${o.k}</span>
                    <span>${escapeHtml(o.v)}</span>
                </button>`).join('');
            renderMathSafely($('mcqQuizBox'));
        }
    }

    function finishMcqQuiz() {
        stopMcqTimer();
        $('mcqQuizBox')?.classList.add('hidden');
        $('mcqResultBox')?.classList.remove('hidden');
        const total = mcqSession.length || 1;
        const pct = Math.round((mcqScore / total) * 100);
        if ($('mcqFinalScore')) $('mcqFinalScore').textContent = `${mcqScore} / ${total} (${pct}%)`;
        if ($('mcqFinalMsg')) {
            $('mcqFinalMsg').textContent =
                pct >= 80 ? 'Outstanding! You are exam-ready for this paper.'
                : pct >= 50 ? 'Good effort! Revise the missed explanations and try again.'
                : 'Keep practicing! Review the Q&A vault and retry.';
        }
    }

    on($('startMcqBtn'), 'click', () => {
        const pool = getFilteredMcqs();
        if (pool.length === 0) return showToast('No MCQs found for these filters yet');

        const count = parseInt($('mcqCountSelect')?.value || '10', 10);
        const mins = parseInt($('mcqDurationSelect')?.value || '10', 10);

        const shuffled = [...pool];
        for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        mcqSession = shuffled.slice(0, Math.min(count, shuffled.length));
        mcqIdx = 0;
        mcqScore = 0;

        $('mcqSetupBox')?.classList.add('hidden');
        $('mcqResultBox')?.classList.add('hidden');
        $('mcqQuizBox')?.classList.remove('hidden');
        renderMcqQuestion();

        stopMcqTimer();
        if (mins > 0) {
            let rem = mins * 60;
            const badge = $('mcqTimerBadge');
            badge?.classList.remove('hidden');
            const tick = () => {
                const m = String(Math.floor(rem / 60)).padStart(2, '0');
                const s = String(rem % 60).padStart(2, '0');
                if (badge) badge.textContent = `${m}:${s}`;
                if (rem <= 0) { showToast('Time is up!'); finishMcqQuiz(); }
                rem--;
            };
            tick();
            mcqTimerId = setInterval(tick, 1000);
        }
    });

    on($('mcqOptionsWrap'), 'click', (e) => {
        const btn = e.target.closest('.mcq-option');
        if (!btn || mcqAnswered) return;
        mcqAnswered = true;
        const q = mcqSession[mcqIdx];
        const chosen = btn.dataset.opt;
        const correct = q.correct_option;

        document.querySelectorAll('#mcqOptionsWrap .mcq-option').forEach(b => {
            b.disabled = true;
            if (b.dataset.opt === correct) b.classList.add('correct');
            else if (b.dataset.opt === chosen && chosen !== correct) b.classList.add('wrong');
        });

        if (chosen === correct) {
            mcqScore++;
            if ($('mcqScoreLive')) $('mcqScoreLive').textContent = `Score: ${mcqScore}`;
        }
        if (q.explanation && $('mcqExplanationBox') && $('mcqExplanationText')) {
            $('mcqExplanationText').textContent = q.explanation;
            $('mcqExplanationBox').classList.remove('hidden');
        }
        $('nextMcqBtn')?.classList.remove('hidden');
    });

    on($('nextMcqBtn'), 'click', () => {
        mcqIdx++;
        if (mcqIdx >= mcqSession.length) finishMcqQuiz();
        else renderMcqQuestion();
    });

    function resetMcqView() {
        stopMcqTimer();
        $('mcqQuizBox')?.classList.add('hidden');
        $('mcqResultBox')?.classList.add('hidden');
        $('mcqSetupBox')?.classList.remove('hidden');
    }
    on($('quitMcqBtn'), 'click', resetMcqView);
    on($('retryMcqBtn'), 'click', resetMcqView);

    // ---------- PAGE 5: VISUAL CHEAT-SHEETS ----------
    function renderCheatsheets() {
        const el = $('cheatsList');
        if (!el) return;
        const qText = ($('cheatSearchInput')?.value || '').trim().toLowerCase();
        const uni = $('cheatUniFilter')?.value || '';
        const st = $('cheatStreamFilter')?.value || '';
        const sub = $('cheatSubjectFilter')?.value || '';
        const sem = $('cheatSemesterFilter')?.value || '';

        const filtered = allCheatsheets.filter(c =>
            (!uni || matchesUniversity(c, uni)) &&
            (!st || c.stream === st) &&
            (!sub || c.subject === sub) &&
            (!sem || c.semester === sem) &&
            (!qText || `${getItemUniversity(c)} ${c.title} ${c.subject} ${c.description}`.toLowerCase().includes(qText))
        );

        if (filtered.length === 0) {
            el.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">No visual cheat-sheets uploaded for this filter yet.</div>';
            return;
        }

        el.innerHTML = filtered.map(c => {
            const img = sanitizeUrl(c.image_url, true);
            const itemUni = getItemUniversity(c);
            return `
            <article class="sugg-card">
                <div>
                    ${img ? `<img class="cheat-thumb" src="${escapeHtml(img)}" alt="${escapeHtml(c.title)}" data-id="${c.id}" loading="lazy" />` : ''}
                    <div class="qa-meta" style="margin-top:12px;">
                        <span class="badge badge-uni">${escapeHtml(itemUni)}</span>
                        <span class="badge badge-stream">${escapeHtml(c.stream)}</span>
                        <span class="badge badge-subject">${escapeHtml(c.subject)}</span>
                        <span class="badge badge-paper">${escapeHtml(c.semester)}</span>
                    </div>
                    <h3 class="sugg-title">${escapeHtml(c.title)}</h3>
                    ${c.description ? `<p class="sugg-desc" style="margin-top:5px;">${escapeHtml(c.description)}</p>` : ''}
                </div>
                <div class="sugg-actions">
                    <button class="btn btn-sm btn-primary zoom-cheat-btn" data-id="${c.id}">Zoom View</button>
                    ${img ? `<a href="${escapeHtml(img)}" download target="_blank" class="btn btn-sm btn-gold">Download</a>` : ''}
                </div>
            </article>`;
        }).join('');
    }

    ['cheatSearchInput', 'cheatUniFilter', 'cheatStreamFilter', 'cheatSubjectFilter', 'cheatSemesterFilter'].forEach(id => {
        on($(id), id === 'cheatSearchInput' ? 'input' : 'change', renderCheatsheets);
    });

    on($('cheatsList'), 'click', (e) => {
        const trigger = e.target.closest('.zoom-cheat-btn, .cheat-thumb');
        if (!trigger) return;
        const item = allCheatsheets.find(c => c.id === trigger.dataset.id);
        const img = item ? sanitizeUrl(item.image_url, true) : '';
        if (!img) return;
        if ($('lightboxTitle')) $('lightboxTitle').textContent = `${item.title} (${item.subject})`;
        if ($('lightboxImg')) $('lightboxImg').src = img;
        if ($('lightboxDownload')) $('lightboxDownload').href = img;
        $('lightboxModal')?.classList.remove('hidden');
    });
    on($('closeLightboxBtn'), 'click', () => $('lightboxModal')?.classList.add('hidden'));

    // ---------- PAGE 6: STUDENT UTILITIES (SGPA, ROUTINE, SYLLABUS) ----------
    document.querySelectorAll('.tool-tab').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.tool-tab').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            ['tool-sgpa', 'tool-routine', 'tool-syllabus'].forEach(id => {
                $(id)?.classList.toggle('hidden', id !== btn.dataset.tool);
            });
        });
    });

    const GRADE_SCALES = {
        ccf: [
            { label: 'A++ (90-100%) — 10', pts: 10 },
            { label: 'A+ (80-89%) — 9', pts: 9 },
            { label: 'A (70-79%) — 8', pts: 8 },
            { label: 'B+ (60-69%) — 7', pts: 7 },
            { label: 'B (50-59%) — 6', pts: 6 },
            { label: 'C+ (40-49%) — 5', pts: 5 },
            { label: 'C (30-39%) — 4', pts: 4 },
            { label: 'F (Fail) — 0', pts: 0 }
        ],
        cbcs: [
            { label: 'A++ (90-100%) — 10', pts: 10 },
            { label: 'A+ (80-89%) — 9', pts: 9 },
            { label: 'A (70-79%) — 8', pts: 8 },
            { label: 'B+ (60-69%) — 7', pts: 7 },
            { label: 'B (50-59%) — 6', pts: 6 },
            { label: 'C+ (40-49%) — 5', pts: 5 },
            { label: 'C (30-39%) — 4', pts: 4 },
            { label: 'F (Fail) — 0', pts: 0 }
        ]
    };

    function addSgpaRow(name = '', credit = 4, gradePts = 8) {
        const wrap = $('sgpaRowsWrap');
        if (!wrap) return;
        const sys = $('sgpaSystemSelect')?.value || 'ccf';
        const scale = GRADE_SCALES[sys] || GRADE_SCALES.ccf;
        const row = document.createElement('div');
        row.className = 'sgpa-row';
        row.innerHTML = `
            <input type="text" class="sgpa-name" placeholder="Paper (e.g., DSCC-1)" value="${escapeHtml(name)}" />
            <input type="number" class="sgpa-credit" min="1" max="10" step="0.5" value="${credit}" placeholder="Credits" />
            <select class="sgpa-grade">
                ${scale.map(g => `<option value="${g.pts}" ${g.pts === gradePts ? 'selected' : ''}>${g.label}</option>`).join('')}
            </select>
            <button type="button" class="btn btn-sm btn-rose sgpa-del-row">✕</button>`;
        wrap.appendChild(row);
    }

    function calculateSgpa() {
        const rows = document.querySelectorAll('#sgpaRowsWrap .sgpa-row');
        let totalCredits = 0;
        let weightedSum = 0;
        rows.forEach(r => {
            const cr = parseFloat(r.querySelector('.sgpa-credit')?.value || '0');
            const gp = parseFloat(r.querySelector('.sgpa-grade')?.value || '0');
            if (cr > 0) {
                totalCredits += cr;
                weightedSum += cr * gp;
            }
        });
        const sgpa = totalCredits > 0 ? weightedSum / totalCredits : 0;
        const pct = sgpa * 10;
        if ($('sgpaVal')) $('sgpaVal').textContent = sgpa.toFixed(2);
        if ($('sgpaPctVal')) $('sgpaPctVal').textContent = `${pct.toFixed(1)}%`;
        if ($('sgpaCreditsVal')) $('sgpaCreditsVal').textContent = totalCredits;
    }

    if ($('sgpaRowsWrap')) {
        addSgpaRow('Major (DSCC-1)', 4, 9);
        addSgpaRow('Minor (MN-1)', 4, 8);
        addSgpaRow('IDC Paper', 3, 8);
        addSgpaRow('AEC / CVAC', 2, 9);
        calculateSgpa();
    }

    on($('addSgpaRowBtn'), 'click', () => addSgpaRow('', 4, 8));
    on($('calcSgpaBtn'), 'click', calculateSgpa);
    on($('sgpaRowsWrap'), 'input', calculateSgpa);
    on($('sgpaRowsWrap'), 'change', calculateSgpa);
    on($('sgpaRowsWrap'), 'click', (e) => {
        const del = e.target.closest('.sgpa-del-row');
        if (del) {
            del.closest('.sgpa-row')?.remove();
            calculateSgpa();
        }
    });
    on($('calcCgpaBtn'), 'click', () => {
        const vals = ($('cgpaInputList')?.value || '')
            .split(/[,;\s]+/)
            .map(Number)
            .filter(n => !Number.isNaN(n) && n > 0 && n <= 10);
        if (vals.length === 0) return showToast('Enter valid SGPAs (e.g., 7.8, 8.2)');
        const cgpa = vals.reduce((a, b) => a + b, 0) / vals.length;
        if ($('cgpaOutput')) {
            $('cgpaOutput').textContent = `Overall CGPA: ${cgpa.toFixed(2)}  •  Approx. Percentage: ${(cgpa * 10).toFixed(1)}% (${vals.length} Semesters)`;
        }
    });

    function getRoutine() {
        try { return JSON.parse(localStorage.getItem('cux_personal_routine') || '[]'); }
        catch { return []; }
    }
    function saveRoutine(list) {
        localStorage.setItem('cux_personal_routine', JSON.stringify(list));
    }
    function renderRoutineList() {
        const el = $('routineList');
        if (!el) return;
        const list = getRoutine().sort((a, b) => a.date.localeCompare(b.date));
        if (list.length === 0) {
            el.innerHTML = '<p style="color:var(--muted); text-align:center; padding:20px;">No exam dates added yet. Add your exam schedule above.</p>';
            return;
        }
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        el.innerHTML = list.map(item => {
            const examDay = new Date(`${item.date}T00:00:00`);
            const diffDays = Math.ceil((examDay - today) / 86400000);
            const badge =
                diffDays < 0 ? '<span class="badge badge-chapter">Completed</span>'
                : diffDays === 0 ? '<span class="badge badge-sureshot">Today!</span>'
                : `<span class="badge badge-important">In ${diffDays} day${diffDays === 1 ? '' : 's'}</span>`;

            return `
            <div class="routine-item">
                <div>
                    <strong>${escapeHtml(item.subject)} ${item.code ? `(${escapeHtml(item.code)})` : ''}</strong>
                    <div style="font-size:0.82rem; color:var(--muted);">${escapeHtml(item.date)} • ${escapeHtml(item.shift)}</div>
                </div>
                <div style="display:flex; align-items:center; gap:8px;">
                    ${badge}
                    <button class="btn btn-sm btn-rose del-rt-btn" data-id="${item.id}">✕</button>
                </div>
            </div>`;
        }).join('');
    }

    on($('routineFormPanel'), 'submit', (e) => {
        e.preventDefault();
        const list = getRoutine();
        list.push({
            id: String(Date.now()),
            subject: ($('rtSubject')?.value || '').trim(),
            code: ($('rtCode')?.value || '').trim(),
            date: $('rtDate')?.value || '',
            shift: $('rtShift')?.value || ''
        });
        saveRoutine(list);
        $('routineFormPanel')?.reset();
        renderRoutineList();
        showToast('Added to your personal exam routine!');
    });
    on($('routineList'), 'click', (e) => {
        const btn = e.target.closest('.del-rt-btn');
        if (!btn) return;
        saveRoutine(getRoutine().filter(x => x.id !== btn.dataset.id));
        renderRoutineList();
    });
    on($('printRoutineBtn'), 'click', () => window.print());

    function renderSyllabusTracker() {
        const el = $('syllabusList');
        if (!el) return;
        const uni = $('sylUniFilter')?.value || '';
        const st = $('sylStreamFilter')?.value || '';
        const sub = $('sylSubjectFilter')?.value || '';
        const sem = $('sylSemesterFilter')?.value || '';

        const filtered = allSyllabus
            .filter(u =>
                (!uni || matchesUniversity(u, uni)) &&
                (!st || u.stream === st) &&
                (!sub || u.subject === sub) &&
                (!sem || u.semester === sem)
            )
            .sort((a, b) => (a.unit_number || 1) - (b.unit_number || 1));

        const doneCount = filtered.filter(u => syllabusDoneIds.has(u.id)).length;
        const pct = filtered.length > 0 ? Math.round((doneCount / filtered.length) * 100) : 0;
        if ($('syllabusPctBadge')) $('syllabusPctBadge').textContent = `${pct}% Completed (${doneCount}/${filtered.length})`;
        if ($('syllabusProgressBar')) $('syllabusProgressBar').style.width = `${pct}%`;

        if (filtered.length === 0) {
            el.innerHTML = '<p style="color:var(--muted); text-align:center; padding:22px;">No syllabus units uploaded for this filter yet.</p>';
            return;
        }

        el.innerHTML = filtered.map(u => {
            const done = syllabusDoneIds.has(u.id);
            const itemUni = getItemUniversity(u);
            return `
            <label class="syllabus-unit-card ${done ? 'done' : ''}" style="cursor:pointer;">
                <input type="checkbox" class="syl-cb" data-id="${u.id}" ${done ? 'checked' : ''} style="width:19px; height:19px; margin-top:3px; flex-shrink:0;" />
                <div style="flex:1;">
                    <div class="qa-meta" style="margin-bottom:5px;">
                        <span class="badge badge-uni">${escapeHtml(itemUni)}</span>
                        <span class="badge badge-stream">${escapeHtml(u.stream)}</span>
                        <span class="badge badge-subject">${escapeHtml(u.subject)}</span>
                        <span class="badge badge-paper">${escapeHtml(u.semester)} • ${escapeHtml(u.paper_type)}</span>
                        <span class="badge badge-tag">Unit ${u.unit_number}</span>
                    </div>
                    <strong style="display:block; margin-bottom:4px;">${escapeHtml(u.unit_title)}</strong>
                    <div style="font-size:0.86rem; color:var(--text-soft); white-space:pre-wrap;">${escapeHtml(u.topics)}</div>
                </div>
            </label>`;
        }).join('');
    }

    ['sylUniFilter', 'sylStreamFilter', 'sylSubjectFilter', 'sylSemesterFilter'].forEach(id => {
        on($(id), 'change', renderSyllabusTracker);
    });
    on($('syllabusList'), 'change', (e) => {
        const cb = e.target.closest('.syl-cb');
        if (!cb) return;
        if (cb.checked) syllabusDoneIds.add(cb.dataset.id);
        else syllabusDoneIds.delete(cb.dataset.id);
        saveStoredSet('cux_syllabus_done', syllabusDoneIds);
        renderSyllabusTracker();
    });

    // ---------- PAGE 7: GUIDES & QUICK LINKS ----------
    function renderGuidesAndLinks() {
        const guidesEl = $('guidesGrid');
        if (guidesEl) {
            guidesEl.innerHTML = allGuides.length === 0
                ? '<div class="empty-state" style="grid-column:1/-1;">No writing guides added yet.</div>'
                : allGuides.map(g => `
                <article class="sugg-card">
                    <div>
                        <span class="badge badge-important" style="margin-bottom:10px;">${escapeHtml(g.badge || 'Strategy')}</span>
                        <h3 class="sugg-title" style="margin-bottom:8px;">${escapeHtml(g.title)}</h3>
                        <p class="sugg-desc" style="white-space:pre-wrap; line-height:1.68;">${escapeHtml(g.content)}</p>
                    </div>
                </article>`).join('');
        }

        const linksHtml = allQuickLinks.length === 0
            ? '<p style="color:var(--muted);">No quick-links configured.</p>'
            : allQuickLinks.map(l => {
                const safe = sanitizeUrl(l.url);
                return safe ? `
                <a class="ql-card" href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer">
                    <span class="ql-icon">${escapeHtml(l.icon || '🔗')}</span>
                    <div>
                        <span class="ql-title">${escapeHtml(l.title)}</span>
                        <span class="ql-cat">${escapeHtml(l.category)}</span>
                    </div>
                </a>` : '';
            }).join('');

        if ($('homeQuickLinks')) $('homeQuickLinks').innerHTML = linksHtml;
        if ($('guidesQuickLinks')) $('guidesQuickLinks').innerHTML = linksHtml;
    }

    // ---------- RAPID-FIRE, MOCK EXAM & REQUEST MODALS ----------
    function renderRapidCard() {
        stopSpeech();
        const item = rapidList[rapidIndex];
        if (!item) return;
        const wordCount = countWords(item.answer);
        const uni = getItemUniversity(item);
        const mode = normalizeStudyMode(item.study_mode);
        if ($('rapidCounter')) $('rapidCounter').textContent = `${rapidIndex + 1} / ${rapidList.length}`;
        if ($('rapidMeta')) {
            $('rapidMeta').innerHTML = `
                <span class="badge badge-uni">${escapeHtml(uni)}</span>
                <span class="badge badge-stream">${escapeHtml(item.stream || '')}</span>
                <span class="badge badge-subject">${escapeHtml(item.subject)}</span>
                <span class="badge badge-paper">${escapeHtml(item.semester || '')}</span>
                <span class="badge badge-tag">${wordCount} ${wordCount === 1 ? 'Word' : 'Words'} • ${escapeHtml(estimateMarksTier(wordCount, mode))}</span>
                ${item.priority === 'sure_shot' ? '<span class="badge badge-sureshot">Sure-Shot</span>' : '<span class="badge badge-important">★ Important</span>'}`;
        }
        if ($('rapidQuestion')) $('rapidQuestion').textContent = item.question;
        if ($('rapidAnswer')) $('rapidAnswer').textContent = item.answer;
        $('rapidAnswerWrap')?.classList.add('hidden');
        if ($('rapidFlipBtn')) $('rapidFlipBtn').textContent = 'Reveal Answer';
        const safeImg = sanitizeUrl(item.image_url, true);
        if ($('rapidImage')) {
            if (safeImg) { $('rapidImage').src = safeImg; $('rapidImage').classList.remove('hidden'); }
            else { $('rapidImage').src = ''; $('rapidImage').classList.add('hidden'); }
        }
        renderMathSafely($('rapidModal'));
    }

    on($('openRapidFireBtn'), 'click', () => {
        const current = getFilteredQuestions();
        const sure = current.filter(q => q.priority === 'sure_shot' || q.is_important);
        rapidList = sure.length > 0 ? sure : current;
        if (rapidList.length === 0) return showToast('No questions available for Rapid-Fire');
        rapidIndex = 0;
        renderRapidCard();
        $('rapidModal')?.classList.remove('hidden');
    });
    on($('closeRapidBtn'), 'click', () => { stopSpeech(); $('rapidModal')?.classList.add('hidden'); });
    on($('rapidFlipBtn'), 'click', () => {
        const hidden = $('rapidAnswerWrap')?.classList.toggle('hidden');
        if ($('rapidFlipBtn')) $('rapidFlipBtn').textContent = hidden ? 'Reveal Answer' : 'Hide Answer';
    });
    on($('rapidPrevBtn'), 'click', () => { if (!rapidList.length) return; rapidIndex = (rapidIndex - 1 + rapidList.length) % rapidList.length; renderRapidCard(); });
    on($('rapidNextBtn'), 'click', () => { if (!rapidList.length) return; rapidIndex = (rapidIndex + 1) % rapidList.length; renderRapidCard(); });
    on($('rapidSpeakBtn'), 'click', () => {
        const item = rapidList[rapidIndex];
        if (item) speakText(`${item.question}. ${item.answer}`, `rapid-${item.id}`, $('rapidSpeakBtn'));
    });

    function stopMockTimer() { clearInterval(mockTimerId); mockTimerId = null; }
    on($('openMockExamBtn'), 'click', () => {
        if ($('mockSubject') && subjectFilter?.value) $('mockSubject').value = subjectFilter.value;
        if ($('mockSemester') && semesterFilter?.value) $('mockSemester').value = semesterFilter.value;
        $('mockSetupView')?.classList.remove('hidden');
        $('mockPaperView')?.classList.add('hidden');
        $('mockTimer')?.classList.add('hidden');
        $('mockModal')?.classList.remove('hidden');
    });
    on($('closeMockBtn'), 'click', () => { stopMockTimer(); $('mockModal')?.classList.add('hidden'); });
    on($('mockResetBtn'), 'click', () => {
        stopMockTimer();
        $('mockPaperView')?.classList.add('hidden');
        $('mockSetupView')?.classList.remove('hidden');
        $('mockTimer')?.classList.add('hidden');
    });
    on($('generateMockBtn'), 'click', () => {
        const sub = $('mockSubject')?.value || '';
        const sem = $('mockSemester')?.value || '';
        const count = parseInt($('mockCount')?.value || '8', 10);
        const mins = parseInt($('mockDuration')?.value || '30', 10);
        const pool = allQuestions.filter(q =>
            (!activeUni || matchesUniversity(q, activeUni)) &&
            (!sub || q.subject === sub) &&
            (!sem || q.semester === sem)
        );
        if (pool.length === 0) return showToast('No questions found for that Subject/Semester');

        const shuffled = [...pool];
        for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        const picked = shuffled.slice(0, Math.min(count, shuffled.length));

        if ($('mockPaperTitle')) $('mockPaperTitle').textContent = `PorashonaX Mock — ${activeUni || 'CU/VU/NSOU'} • ${sub || 'All Subjects'} (${sem || 'All Semesters'})`;
        if ($('mockQuestionsList')) {
            $('mockQuestionsList').innerHTML = picked.map((q, idx) => {
                const wc = countWords(q.answer);
                const uni = getItemUniversity(q);
                const mode = normalizeStudyMode(q.study_mode);
                return `
                <div class="mock-q-item">
                    <div class="qa-meta">
                        <span class="badge badge-uni">${escapeHtml(uni)}</span>
                        <span class="badge badge-subject">${escapeHtml(q.subject)}</span>
                        <span class="badge badge-chapter">${escapeHtml(q.chapter)}</span>
                        ${q.marks ? `<span class="badge badge-tag">${escapeHtml(q.marks)}</span>` : ''}
                    </div>
                    <div class="qa-question" style="font-size:1rem; margin-bottom:10px;"><span class="q-num">Q${idx + 1}.</span>${escapeHtml(q.question)}</div>
                    <button class="btn btn-sm mock-reveal-btn" data-idx="${idx}">Check Model Answer</button>
                    <div class="qa-answer-box hidden" id="mock-ans-${idx}" style="margin-top:10px;">
                        <div style="margin-bottom:6px; display:flex; gap:6px; flex-wrap:wrap;">
                            <span class="badge badge-tag">${wc} ${wc === 1 ? 'Word' : 'Words'}</span>
                            <span class="badge badge-paper">${escapeHtml(estimateMarksTier(wc, mode))}</span>
                        </div>
                        <div class="qa-answer-text">${escapeHtml(q.answer)}</div>
                    </div>
                </div>`;
            }).join('');
            renderMathSafely($('mockQuestionsList'));
        }
        $('mockSetupView')?.classList.add('hidden');
        $('mockPaperView')?.classList.remove('hidden');

        let rem = mins * 60;
        const timerEl = $('mockTimer');
        timerEl?.classList.remove('hidden');
        const tick = () => {
            const m = String(Math.floor(rem / 60)).padStart(2, '0');
            const s = String(rem % 60).padStart(2, '0');
            if (timerEl) timerEl.textContent = `${m}:${s}`;
            if (rem <= 0) { stopMockTimer(); showToast('Time is up!'); }
            rem--;
        };
        stopMockTimer();
        tick();
        mockTimerId = setInterval(tick, 1000);
    });
    on($('mockQuestionsList'), 'click', (e) => {
        const btn = e.target.closest('.mock-reveal-btn');
        if (!btn) return;
        const hidden = $(`mock-ans-${btn.dataset.idx}`)?.classList.toggle('hidden');
        btn.textContent = hidden ? 'Check Model Answer' : 'Hide Model Answer';
    });

    function openRequestModal() {
        closeMobileMenu();
        if ($('reqUni') && activeUni) $('reqUni').value = activeUni;
        if ($('reqStream') && activeStream) $('reqStream').value = activeStream;
        if ($('reqSubject') && subjectFilter?.value) $('reqSubject').value = subjectFilter.value;
        if ($('reqSemester') && semesterFilter?.value) $('reqSemester').value = semesterFilter.value;
        $('requestModal')?.classList.remove('hidden');
    }
    ['navRequestBtn', 'mobRequestBtn', 'footerRequestBtn', 'openRequestFromSuggBtn'].forEach(id => on($(id), 'click', openRequestModal));
    on($('closeRequestBtn'), 'click', () => $('requestModal')?.classList.add('hidden'));

    on($('requestForm'), 'submit', async (e) => {
        e.preventDefault();
        const lastSent = parseInt(localStorage.getItem('cux_last_req_ts') || '0', 10);
        if (Date.now() - lastSent < 60000) return showToast('Please wait 1 minute before submitting again');

        const btn = $('reqSubmitBtn');
        if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
        try {
            const res = await portalPost('submit_request', {
                request_type: $('reqType')?.value || 'suggestion',
                university: $('reqUni')?.value || 'CU',
                stream: $('reqStream')?.value || 'B.A.',
                subject: $('reqSubject')?.value || '',
                semester: $('reqSemester')?.value || 'Sem 1',
                paper_type: $('reqPaperType')?.value || '',
                medium: $('reqMedium')?.value || 'Bengali',
                topic_details: $('reqDetails')?.value || ''
            });
            if (!res || !res.success) return showToast((res && res.error) || 'Submission failed');
            localStorage.setItem('cux_last_req_ts', String(Date.now()));
            $('requestForm')?.reset();
            $('requestModal')?.classList.add('hidden');
            showToast('Sent to PorashonaX Admin Inbox!');
        } catch (err) {
            showToast(err.message || 'Submission failed');
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Send Request'; }
        }
    });

    // ---------- INITIAL DATA FETCH (SINGLE /api/portal CALL) ----------
    async function loadPortalData() {
        try {
            const data = await portalGet();
            allQuestions = data.questions || [];
            allSuggestions = data.suggestions || [];
            allDepartments = data.departments || [];
            allCountdowns = data.countdowns || [];
            allPatterns = data.patterns || [];
            allMcqs = data.mcqs || [];
            allCheatsheets = data.cheatsheets || [];
            allSyllabus = data.syllabus || [];
            allPolls = data.polls || [];
            allGuides = data.guides || [];
            allQuickLinks = data.quickLinks || [];

            (data.settings || []).forEach(r => { siteSettings[r.key] = r.value; });
            applySiteSettings();

            if (data.notices && data.notices.length > 0 && $('noticeBar') && $('noticeText')) {
                const n = data.notices[0];
                const safeLink = sanitizeUrl(n.link_url);
                $('noticeText').innerHTML =
                    escapeHtml(n.message) +
                    (safeLink ? `<a class="notice-link" href="${escapeHtml(safeLink)}" target="_blank" rel="noopener noreferrer">Open Link →</a>` : '');
                $('noticeBar').classList.remove('hidden');
            }

            const saved = loadSavedSetup() || {};
            const params = new URLSearchParams(window.location.search);

            activeUni = params.get('university') || params.get('uni') || saved.university || '';
            activeStream = params.get('stream') ?? saved.stream ?? '';
            activeStudyMode = params.get('study_mode') ?? saved.studyMode ?? '';
            if (studyModeFilter) studyModeFilter.value = activeStudyMode;
            if (semesterFilter) semesterFilter.value = params.get('semester') || saved.semester || '';
            if (paperTypeFilter && params.get('paper_type')) paperTypeFilter.value = params.get('paper_type');
            if (mediumFilter) mediumFilter.value = params.get('medium') || saved.medium || '';
            if (searchInput && params.get('q')) searchInput.value = params.get('q');
            if (params.get('important') === 'true') { onlyImportant = true; onlyImportantBtn?.classList.add('btn-gold'); }

            syncUniPills();
            syncStreamPills();
            populateAllSubjectDropdowns(params.get('subject') || saved.subject || '');
            populateChapters(params.get('chapter') || '');
            renderDeptStrip();
            renderHomeDashboard();
            startCountdownLoop();

            const requestedPage = params.get('page') || (params.get('view') === 'suggestions' ? 'suggestions' : '');
            if (requestedPage && PAGE_IDS.includes(requestedPage)) {
                if (requestedPage === 'suggestions') {
                    if ($('suggUniFilter') && (params.get('university') || params.get('uni'))) {
                        $('suggUniFilter').value = params.get('university') || params.get('uni');
                    }
                    if ($('suggSubjectFilter') && params.get('subject')) $('suggSubjectFilter').value = params.get('subject');
                    if ($('suggSemesterFilter') && params.get('semester')) $('suggSemesterFilter').value = params.get('semester');
                }
                navigateTo(requestedPage);
            } else {
                navigateTo('home');
            }
        } catch (err) {
            if (qaListEl) qaListEl.innerHTML = `<div class="empty-state">Network error: ${escapeHtml(err.message)}</div>`;
            showToast(err.message || 'Could not load portal data');
        }
    }

    loadPortalData();
}

// ==========================================
// 4. ADMIN CONTROL STUDIO (admin.html)
// ==========================================
function initAdminPage() {
    const TOKEN_KEY = 'cux_admin_session_token';
    let adminToken = localStorage.getItem(TOKEN_KEY) || '';
    let currentAdmin = null;
    let siteSettings = { whatsapp_channel_url: DEFAULT_WHATSAPP_CHANNEL, upi_id: '', upi_name: 'PorashonaX', upi_qr_url: '' };

    let allItems = [];
    let allSuggestions = [];
    let allMcqs = [];
    let allCheatsheets = [];
    let allSyllabus = [];
    let allPolls = [];
    let allGuides = [];
    let allQuickLinks = [];
    let allDepartments = [];
    let allNotices = [];
    let allCountdowns = [];
    let allPatterns = [];
    let allRequests = [];
    let allAdminUsers = [];
    let allActivityLogs = [];
    const selectedQaIds = new Set();

    const loginView = $('loginView');
    const dashboardView = $('dashboardView');
    const loginError = $('loginError');
    const imageUrlInput = $('imageUrl');
    const imagePreview = $('imagePreview');

    function showLoginError(msg) { if (loginError) { loginError.textContent = msg; loginError.classList.remove('hidden'); } }
    function hideLoginError() { loginError?.classList.add('hidden'); }
    function showLogin() { dashboardView?.classList.add('hidden'); loginView?.classList.remove('hidden'); }

    function refreshAnswerWordHint() {
        const ansEl = $('answer');
        if (ansEl) ansEl.dispatchEvent(new Event('input'));
    }

    async function safeAdminCall(action, payload = {}) {
        try {
            return await adminCall(action, payload, adminToken);
        } catch (err) {
            if (err.status === 401) {
                localStorage.removeItem(TOKEN_KEY);
                adminToken = '';
                showLogin();
                showToast('Session expired. Please sign in again.');
            }
            throw err;
        }
    }

    // ---------- LOGIN & SESSION ----------
    on($('loginForm'), 'submit', async (e) => {
        e.preventDefault();
        hideLoginError();
        const username = ($('loginUsername')?.value || '').trim();
        const password = $('loginPassword')?.value || '';
        const btn = $('loginBtn');
        if (btn) { btn.disabled = true; btn.textContent = 'Verifying...'; }

        try {
            const result = await adminCall('login', { username, password });
            if (!result || !result.success || !result.token) {
                return showLoginError((result && result.error) || 'Invalid credentials');
            }
            adminToken = result.token;
            localStorage.setItem(TOKEN_KEY, adminToken);
            if ($('loginPassword')) $('loginPassword').value = '';
            showToast('Welcome to PorashonaX Admin!');
            await checkSession();
        } catch (err) {
            showLoginError(`Connection Error: ${err.message}`);
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Enter Studio'; }
        }
    });

    on($('logoutBtn'), 'click', async () => {
        try { if (adminToken) await adminCall('logout', {}, adminToken); } catch {}
        localStorage.removeItem(TOKEN_KEY);
        adminToken = '';
        currentAdmin = null;
        showLogin();
        showToast('Signed out safely');
    });

    async function checkSession() {
        if (!adminToken) return showLogin();
        try {
            const result = await adminCall('verify', {}, adminToken);
            if (!result || !result.valid) {
                localStorage.removeItem(TOKEN_KEY);
                adminToken = '';
                return showLogin();
            }
            currentAdmin = result;
            if ($('adminBadge')) $('adminBadge').textContent = `@${result.username}${result.role === 'super_admin' ? ' ★' : ''}`;
            $('coAdminPanel')?.classList.toggle('hidden', result.role !== 'super_admin');
            loginView?.classList.add('hidden');
            dashboardView?.classList.remove('hidden');
            await fetchAllAdminData();
        } catch (err) {
            showLoginError(`Session error: ${err.message}`);
            showLogin();
        }
    }

    // ---------- ADMIN TABS ----------
    const ADMIN_TABS = ['qaTab', 'suggTab', 'mcqTab', 'visualsTab', 'inboxTab', 'metaTab', 'analyticsTab', 'securityTab'];
    document.querySelectorAll('.admin-tab').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.admin-tab').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            ADMIN_TABS.forEach(id => $(id)?.classList.toggle('hidden', id !== btn.dataset.tab));
            if (btn.dataset.tab === 'analyticsTab') loadAnalytics();
        });
    });

    on($('priority'), 'change', (e) => {
        if ((e.target.value === 'sure_shot' || e.target.value === 'high') && $('isImportant')) $('isImportant').checked = true;
    });

    function updateImagePreview(src) {
        if (!imagePreview) return;
        const safe = sanitizeUrl(src, true);
        if (safe) { imagePreview.src = safe; imagePreview.classList.remove('hidden'); }
        else { imagePreview.src = ''; imagePreview.classList.add('hidden'); }
    }
    on(imageUrlInput, 'input', () => updateImagePreview(imageUrlInput.value));
    on($('clearImageBtn'), 'click', () => {
        if (imageUrlInput) imageUrlInput.value = '';
        if ($('imageFileInput')) $('imageFileInput').value = '';
        updateImagePreview('');
    });
    on($('imageFileInput'), 'change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            const img = new Image();
            img.onload = () => {
                const scale = Math.min(1, 900 / img.width);
                const canvas = document.createElement('canvas');
                canvas.width = img.width * scale;
                canvas.height = img.height * scale;
                canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
                const compressed = canvas.toDataURL('image/jpeg', 0.76);
                if (imageUrlInput) imageUrlInput.value = compressed;
                updateImagePreview(compressed);
                showToast('Diagram compressed & attached');
            };
            img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
    });

    // ---------- FETCH ALL ADMIN DATA ----------
    async function fetchAllAdminData() {
        try {
            const data = await safeAdminCall('load_all');
            allItems = data.questions || [];
            allSuggestions = data.suggestions || [];
            allMcqs = data.mcqs || [];
            allCheatsheets = data.cheatsheets || [];
            allSyllabus = data.syllabus || [];
            allPolls = data.polls || [];
            allGuides = data.guides || [];
            allQuickLinks = data.quickLinks || [];
            allDepartments = data.departments || [];
            allNotices = data.notices || [];
            allCountdowns = data.countdowns || [];
            allPatterns = data.patterns || [];
            allRequests = data.requests || [];
            allAdminUsers = data.users || [];
            allActivityLogs = data.logs || [];

            (data.settings || []).forEach(r => { siteSettings[r.key] = r.value; });
            if ($('waChannelInput')) $('waChannelInput').value = siteSettings.whatsapp_channel_url || DEFAULT_WHATSAPP_CHANNEL;
            if ($('upiIdInput')) $('upiIdInput').value = siteSettings.upi_id || '';
            if ($('upiQrInput')) $('upiQrInput').value = siteSettings.upi_qr_url || '';

            const pendingCount = allRequests.filter(r => r.status === 'pending').length;
            if ($('pendingReqBadge')) {
                $('pendingReqBadge').textContent = pendingCount;
                $('pendingReqBadge').classList.toggle('hidden', pendingCount === 0);
            }

            updateDatalists();
            renderAdminQaList();
            renderAdminSuggList();
            renderAdminMcqList();
            renderAdminVisuals();
            renderAdminInbox();
            renderAdminMetaLists();
            renderAdminSecurity();
        } catch (err) {
            if (err.status !== 401) showToast('Failed to load admin data: ' + err.message);
        }
    }

    function updateDatalists() {
        const subjects = [...new Set([...allDepartments.map(d => d.name), ...allItems.map(i => i.subject), ...allSuggestions.map(s => s.subject)])].sort();
        const chapters = [...new Set(allItems.map(i => i.chapter))].sort();
        if ($('subjectSuggestions')) $('subjectSuggestions').innerHTML = subjects.map(s => `<option value="${escapeHtml(s)}"></option>`).join('');
        if ($('chapterSuggestions')) $('chapterSuggestions').innerHTML = chapters.map(c => `<option value="${escapeHtml(c)}"></option>`).join('');
    }

    async function copyWhatsAppPost(type, item) {
        const base = `${window.location.origin}${window.location.pathname.replace(/admin\.html.*$/i, 'index.html')}`;
        const uni = getItemUniversity(item);
        const params = new URLSearchParams({ page: type === 'suggestion' ? 'suggestions' : 'qa', university: uni });
        if (item.stream) params.set('stream', item.stream);
        if (item.subject) params.set('subject', item.subject);
        if (item.semester) params.set('semester', item.semester);
        const link = `${base}?${params.toString()}`;
        const wa = siteSettings.whatsapp_channel_url || DEFAULT_WHATSAPP_CHANNEL;

        const text = type === 'suggestion'
            ? `*NEW SUGGESTION PDF — PorashonaX*\n_Not Official, Just Essential_\n\n*${item.title}*\n${uni} | ${item.stream} | ${item.subject} | ${item.semester} (${item.paper_type})${item.unlock_code ? `\nUnlock Code: *${item.unlock_code}*` : ''}\nDownload: ${link}\nChannel: ${wa}`
            : `*NEW Q&A — PorashonaX*\n_Not Official, Just Essential_\n\n*${item.subject}* (${uni} • ${item.stream} • ${item.semester} • ${item.paper_type})\nUnit: ${item.chapter}\nQ: ${item.question.slice(0, 140)}...\nRead Answer: ${link}\nChannel: ${wa}`;

        try { await navigator.clipboard.writeText(text); showToast('Announcement copied for channel!'); }
        catch { showToast('Clipboard blocked'); }
    }

    // ---------- TAB 1: Q&A MANAGER ----------
    function syncBulkBar() {
        if ($('bulkSelectedCount')) $('bulkSelectedCount').textContent = `${selectedQaIds.size} selected`;
        $('bulkBar')?.classList.toggle('hidden', selectedQaIds.size === 0);
    }

    function renderAdminQaList() {
        if ($('admTotal')) $('admTotal').textContent = allItems.length;
        if ($('admImp')) $('admImp').textContent = allItems.filter(i => i.is_important).length;
        if ($('admPub')) $('admPub').textContent = allItems.filter(i => i.is_published).length;
        if ($('admDraft')) $('admDraft').textContent = allItems.filter(i => !i.is_published).length;
        const listEl = $('adminQaList');
        if (!listEl) return;

        const query = ($('adminSearch')?.value || '').trim().toLowerCase();
        const uniFilter = $('adminUniFilter')?.value || '';
        const mode = $('adminFilter')?.value || 'all';
        const filtered = allItems.filter(item => {
            if (uniFilter && !matchesUniversity(item, uniFilter)) return false;
            if (mode === 'important' && !item.is_important) return false;
            if (mode === 'sure_shot' && item.priority !== 'sure_shot') return false;
            if (mode === 'assignment' && normalizeStudyMode(item.study_mode) !== 'Assignment') return false;
            if (mode === 'pcp' && normalizeStudyMode(item.study_mode) !== 'PCP') return false;
            if (mode === 'draft' && item.is_published) return false;
            if (query && !`${getItemUniversity(item)} ${item.stream} ${item.study_mode || ''} ${item.subject} ${item.semester} ${item.chapter} ${item.question} ${item.answer}`.toLowerCase().includes(query)) return false;
            return true;
        });

        listEl.innerHTML = filtered.length === 0
            ? '<p style="color:var(--muted); text-align:center; padding:26px;">No matching Q&As.</p>'
            : filtered.map(item => {
                const uni = getItemUniversity(item);
                const sMode = normalizeStudyMode(item.study_mode);
                const wc = countWords(item.answer);
                return `
            <div class="admin-qa-item ${item.is_important ? 'important-row' : ''}">
                <div style="display:flex; align-items:flex-start; gap:10px;">
                    <input type="checkbox" class="qa-bulk-cb" data-id="${item.id}" ${selectedQaIds.has(item.id) ? 'checked' : ''} style="width:17px; height:17px; margin-top:3px; cursor:pointer;" />
                    <div style="flex:1; min-width:0;">
                        <div class="tags">
                            <span class="tag tag-uni">${escapeHtml(uni)}</span>
                            <span class="tag">${escapeHtml(item.stream)}</span>
                            ${sMode !== 'Exam' ? `<span class="tag tag-high">${escapeHtml(sMode)}</span>` : ''}
                            <span class="tag tag-sub">${escapeHtml(item.subject)}</span>
                            <span class="tag tag-green">${escapeHtml(item.semester)} • ${escapeHtml(item.paper_type)}</span>
                            <span class="tag tag-chap">${escapeHtml(item.chapter)}</span>
                            <span class="tag">${wc} Words • ${escapeHtml(estimateMarksTier(wc, sMode))}</span>
                            ${item.video_url ? '<span class="tag tag-sureshot">Video</span>' : ''}
                            ${item.priority === 'sure_shot' ? '<span class="tag tag-sureshot">Sure-Shot</span>' : ''}
                            ${!item.is_published ? '<span class="tag tag-draft">DRAFT</span>' : ''}
                        </div>
                        <div class="q-preview">${escapeHtml(item.question)}</div>
                        <div class="a-preview">${escapeHtml(item.answer)}</div>
                        <div class="item-actions">
                            <button class="btn btn-sm ${item.is_important ? 'btn-gold' : ''} toggle-imp-btn" data-id="${item.id}" data-val="${item.is_important}">${item.is_important ? '★ Important' : 'Mark Imp'}</button>
                            <button class="btn btn-sm ${item.is_published ? 'btn-green' : ''} toggle-pub-btn" data-id="${item.id}" data-val="${item.is_published}">${item.is_published ? 'Published' : 'Draft'}</button>
                            <button class="btn btn-sm wa-post-qa-btn" data-id="${item.id}">Share Post</button>
                            <button class="btn btn-sm edit-btn" data-id="${item.id}">Edit</button>
                            <button class="btn btn-sm btn-danger delete-btn" data-id="${item.id}">Delete</button>
                        </div>
                    </div>
                </div>
            </div>`;
            }).join('');
        syncBulkBar();
    }

    on($('bulkSelectAll'), 'change', (e) => {
        selectedQaIds.clear();
        document.querySelectorAll('.qa-bulk-cb').forEach(cb => {
            cb.checked = e.target.checked;
            if (e.target.checked) selectedQaIds.add(cb.dataset.id);
        });
        syncBulkBar();
    });

    on($('bulkApplyBtn'), 'click', async () => {
        const bulkAction = $('bulkActionSelect')?.value;
        if (!bulkAction || selectedQaIds.size === 0) return showToast('Select items and an action');
        if (bulkAction === 'delete' && !confirm(`Delete ${selectedQaIds.size} selected Q&As?`)) return;
        try {
            const res = await safeAdminCall('bulk_action_questions', { ids: [...selectedQaIds], bulkAction });
            if (!res.success) return showToast(res.error || 'Bulk failed');
            selectedQaIds.clear();
            if ($('bulkSelectAll')) $('bulkSelectAll').checked = false;
            showToast(`Updated ${res.count} Q&As`);
            await fetchAllAdminData();
        } catch (err) { showToast(err.message); }
    });

    function resetQaForm() {
        $('qaForm')?.reset();
        if ($('editId')) $('editId').value = '';
        if ($('university')) $('university').value = 'CU';
        if ($('studyMode')) $('studyMode').value = 'Exam';
        if ($('isPublished')) $('isPublished').checked = true;
        if ($('formHeading')) $('formHeading').textContent = 'Upload New Q&A';
        $('cancelEditBtn')?.classList.add('hidden');
        updateImagePreview('');
        refreshAnswerWordHint();
    }
    on($('cancelEditBtn'), 'click', resetQaForm);

    on($('qaForm'), 'submit', async (e) => {
        e.preventDefault();
        const btn = $('saveBtn');
        if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
        try {
            const editId = $('editId')?.value || null;
            const res = await safeAdminCall('save_question', {
                id: editId,
                university: $('university')?.value || 'CU',
                stream: $('stream')?.value || 'B.A.',
                study_mode: $('studyMode')?.value || 'Exam',
                subject: $('subject')?.value || '',
                semester: $('semester')?.value || 'Sem 1',
                paper_type: $('paperType')?.value || 'Major (DSCC)',
                paper_code: $('paperCode')?.value || '',
                medium: $('medium')?.value || 'Bengali',
                chapter: $('chapter')?.value || '',
                question: $('question')?.value || '',
                answer: $('answer')?.value || '',
                marks: $('marks')?.value || '',
                pyq_year: $('pyqYear')?.value || '',
                priority: $('priority')?.value || 'normal',
                is_important: Boolean($('isImportant')?.checked),
                is_published: $('isPublished') ? $('isPublished').checked : true,
                image_url: imageUrlInput?.value || '',
                video_url: $('videoUrl')?.value || ''
            });
            if (!res.success) return showToast(res.error || 'Save failed');
            showToast(editId ? 'Q&A updated!' : 'Q&A uploaded!');
            resetQaForm();
            await fetchAllAdminData();
        } catch (err) {
            showToast('Save failed: ' + err.message);
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Save Q&A'; }
        }
    });

    on($('adminQaList'), 'change', (e) => {
        const cb = e.target.closest('.qa-bulk-cb');
        if (!cb) return;
        if (cb.checked) selectedQaIds.add(cb.dataset.id); else selectedQaIds.delete(cb.dataset.id);
        syncBulkBar();
    });

    on($('adminQaList'), 'click', async (e) => {
        const waBtn = e.target.closest('.wa-post-qa-btn');
        if (waBtn) { const i = allItems.find(x => x.id === waBtn.dataset.id); if (i) return copyWhatsAppPost('qa', i); }

        const impBtn = e.target.closest('.toggle-imp-btn');
        if (impBtn) {
            try {
                await safeAdminCall('toggle_question', { id: impBtn.dataset.id, field: 'is_important', value: impBtn.dataset.val !== 'true' });
                return fetchAllAdminData();
            } catch (err) { return showToast(err.message); }
        }
        const pubBtn = e.target.closest('.toggle-pub-btn');
        if (pubBtn) {
            try {
                await safeAdminCall('toggle_question', { id: pubBtn.dataset.id, field: 'is_published', value: pubBtn.dataset.val !== 'true' });
                return fetchAllAdminData();
            } catch (err) { return showToast(err.message); }
        }
        const editBtn = e.target.closest('.edit-btn');
        if (editBtn) {
            const i = allItems.find(x => x.id === editBtn.dataset.id);
            if (!i) return;
            if ($('editId')) $('editId').value = i.id;
            if ($('university')) $('university').value = getItemUniversity(i);
            if ($('stream')) $('stream').value = i.stream || 'B.A.';
            if ($('studyMode')) $('studyMode').value = normalizeStudyMode(i.study_mode);
            if ($('subject')) $('subject').value = i.subject;
            if ($('semester')) $('semester').value = i.semester || 'Sem 1';
            if ($('paperType')) $('paperType').value = i.paper_type || 'Major (DSCC)';
            if ($('paperCode')) $('paperCode').value = i.paper_code || '';
            if ($('medium')) $('medium').value = i.medium || 'Bengali';
            if ($('chapter')) $('chapter').value = i.chapter;
            if ($('marks')) $('marks').value = i.marks || '';
            if ($('pyqYear')) $('pyqYear').value = i.pyq_year || '';
            if ($('priority')) $('priority').value = i.priority || 'normal';
            if ($('question')) $('question').value = i.question;
            if ($('answer')) $('answer').value = i.answer;
            if (imageUrlInput) imageUrlInput.value = i.image_url || '';
            if ($('videoUrl')) $('videoUrl').value = i.video_url || '';
            updateImagePreview(i.image_url || '');
            if ($('isImportant')) $('isImportant').checked = !!i.is_important;
            if ($('isPublished')) $('isPublished').checked = !!i.is_published;
            if ($('formHeading')) $('formHeading').textContent = 'Editing Q&A';
            $('cancelEditBtn')?.classList.remove('hidden');
            refreshAnswerWordHint();
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
        }
        const delBtn = e.target.closest('.delete-btn');
        if (delBtn && confirm('Delete this Q&A?')) {
            try {
                await safeAdminCall('delete_question', { id: delBtn.dataset.id });
                selectedQaIds.delete(delBtn.dataset.id);
                showToast('Deleted');
                return fetchAllAdminData();
            } catch (err) { return showToast(err.message); }
        }
    });
    on($('adminSearch'), 'input', renderAdminQaList);
    on($('adminUniFilter'), 'change', renderAdminQaList);
    on($('adminFilter'), 'change', renderAdminQaList);

    // ---------- TAB 2: SUGGESTION DOWNLOADS + SECURE UPLOAD ----------
    on($('suggPdfFileInput'), 'change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const st = $('suggUploadStatus');
        if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) return showToast('Only PDF files allowed');
        if (file.size > 4.2 * 1024 * 1024) return showToast('Direct upload max 4.2 MB. Use Google Drive link for larger PDFs.');
        if (st) st.textContent = 'Uploading PDF securely...';
        try {
            const url = await adminUploadFile(file, 'pdf', adminToken, {
                university: $('suggUni')?.value || 'CU',
                stream: $('suggStream')?.value || '',
                studyMode: $('suggStudyMode')?.value || 'Exam'
            });
            if ($('suggFileUrl')) $('suggFileUrl').value = url;
            if (st) st.textContent = `Uploaded: ${file.name}`;
            showToast('PDF uploaded & link filled!');
        } catch (err) {
            if (st) st.textContent = `Failed: ${err.message}`;
            showToast(err.message);
        }
    });

    function renderAdminSuggList() {
        const totalDls = allSuggestions.reduce((a, s) => a + (s.download_count || 0), 0);
        if ($('admSuggTotal')) $('admSuggTotal').textContent = allSuggestions.length;
        if ($('admSuggFeat')) $('admSuggFeat').textContent = allSuggestions.filter(s => s.is_featured).length;
        if ($('admSuggDls')) $('admSuggDls').textContent = totalDls;
        if ($('admSuggDraft')) $('admSuggDraft').textContent = allSuggestions.filter(s => !s.is_published).length;
        const el = $('adminSuggList');
        if (!el) return;

        const q = ($('suggAdminSearch')?.value || '').trim().toLowerCase();
        const uniFilter = $('suggAdminUniFilter')?.value || '';
        const filtered = allSuggestions.filter(s =>
            (!uniFilter || matchesUniversity(s, uniFilter)) &&
            (!q || `${getItemUniversity(s)} ${s.title} ${s.study_mode || ''} ${s.subject} ${s.stream} ${s.semester}`.toLowerCase().includes(q))
        );
        el.innerHTML = filtered.length === 0
            ? '<p style="color:var(--muted); text-align:center; padding:26px;">No suggestion packs yet.</p>'
            : filtered.map(s => {
                const uni = getItemUniversity(s);
                const sMode = normalizeStudyMode(s.study_mode);
                return `
            <div class="admin-qa-item ${s.is_featured ? 'important-row' : ''}">
                <div class="tags">
                    <span class="tag tag-uni">${escapeHtml(uni)}</span>
                    <span class="tag">${escapeHtml(s.stream)}</span>
                    ${sMode !== 'Exam' ? `<span class="tag tag-high">${escapeHtml(sMode)}</span>` : ''}
                    <span class="tag tag-sub">${escapeHtml(s.subject)}</span>
                    <span class="tag tag-green">${escapeHtml(s.semester)} • ${escapeHtml(s.paper_type)}</span>
                    <span class="tag">${s.download_count || 0} DLs</span>
                    ${s.unlock_code ? `<span class="tag tag-sureshot">Code: ${escapeHtml(s.unlock_code)}</span>` : ''}
                    ${!s.is_published ? '<span class="tag tag-draft">DRAFT</span>' : ''}
                </div>
                <div class="q-preview">${escapeHtml(s.title)}</div>
                <div class="item-actions" style="margin-top:8px;">
                    <button class="btn btn-sm ${s.is_featured ? 'btn-gold' : ''} sugg-feat-btn" data-id="${s.id}" data-val="${s.is_featured}">${s.is_featured ? '★ Featured' : 'Feature'}</button>
                    <button class="btn btn-sm ${s.is_published ? 'btn-green' : ''} sugg-pub-btn" data-id="${s.id}" data-val="${s.is_published}">${s.is_published ? 'Published' : 'Draft'}</button>
                    <button class="btn btn-sm wa-post-sugg-btn" data-id="${s.id}">Share Post</button>
                    <button class="btn btn-sm sugg-edit-btn" data-id="${s.id}">Edit</button>
                    <button class="btn btn-sm btn-danger sugg-del-btn" data-id="${s.id}">Delete</button>
                </div>
            </div>`;
            }).join('');
    }

    function resetSuggForm() {
        $('suggForm')?.reset();
        if ($('suggEditId')) $('suggEditId').value = '';
        if ($('suggUni')) $('suggUni').value = 'CU';
        if ($('suggStudyMode')) $('suggStudyMode').value = 'Exam';
        if ($('suggYear')) $('suggYear').value = '2026';
        if ($('suggPublished')) $('suggPublished').checked = true;
        if ($('suggUploadStatus')) $('suggUploadStatus').textContent = '';
        if ($('suggFormHeading')) $('suggFormHeading').textContent = 'Add Suggestion / Assignment PDF';
        $('suggCancelBtn')?.classList.add('hidden');
    }
    on($('suggCancelBtn'), 'click', resetSuggForm);

    on($('suggForm'), 'submit', async (e) => {
        e.preventDefault();
        const btn = $('suggSaveBtn');
        if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
        try {
            const editId = $('suggEditId')?.value || null;
            const res = await safeAdminCall('save_suggestion', {
                id: editId,
                title: $('suggTitle')?.value || '',
                university: $('suggUni')?.value || 'CU',
                stream: $('suggStream')?.value || 'B.A.',
                study_mode: $('suggStudyMode')?.value || 'Exam',
                subject: $('suggSubject')?.value || '',
                semester: $('suggSemester')?.value || 'Sem 1',
                paper_type: $('suggPaperType')?.value || 'Major (DSCC)',
                category: $('suggCategory')?.value || 'Last-Minute Suggestion',
                medium: $('suggMedium')?.value || 'Bengali',
                exam_year: $('suggYear')?.value || '2026',
                file_url: $('suggFileUrl')?.value || '',
                description: $('suggDesc')?.value || '',
                is_featured: Boolean($('suggFeatured')?.checked),
                is_published: $('suggPublished') ? $('suggPublished').checked : true,
                unlock_code: ($('suggUnlockCode')?.value || '').trim().toUpperCase()
            });
            if (!res.success) return showToast(res.error || 'Save failed');
            showToast(editId ? 'Updated!' : 'Suggestion PDF published!');
            resetSuggForm();
            await fetchAllAdminData();
        } catch (err) {
            showToast('Save failed: ' + err.message);
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Save Suggestion Pack'; }
        }
    });

    on($('adminSuggList'), 'click', async (e) => {
        const waBtn = e.target.closest('.wa-post-sugg-btn');
        if (waBtn) { const s = allSuggestions.find(x => x.id === waBtn.dataset.id); if (s) return copyWhatsAppPost('suggestion', s); }

        const featBtn = e.target.closest('.sugg-feat-btn');
        if (featBtn) {
            try { await safeAdminCall('toggle_suggestion', { id: featBtn.dataset.id, field: 'is_featured', value: featBtn.dataset.val !== 'true' }); return fetchAllAdminData(); }
            catch (err) { return showToast(err.message); }
        }
        const pubBtn = e.target.closest('.sugg-pub-btn');
        if (pubBtn) {
            try { await safeAdminCall('toggle_suggestion', { id: pubBtn.dataset.id, field: 'is_published', value: pubBtn.dataset.val !== 'true' }); return fetchAllAdminData(); }
            catch (err) { return showToast(err.message); }
        }
        const editBtn = e.target.closest('.sugg-edit-btn');
        if (editBtn) {
            const s = allSuggestions.find(x => x.id === editBtn.dataset.id);
            if (!s) return;
            if ($('suggEditId')) $('suggEditId').value = s.id;
            if ($('suggTitle')) $('suggTitle').value = s.title;
            if ($('suggUni')) $('suggUni').value = getItemUniversity(s);
            if ($('suggStream')) $('suggStream').value = s.stream;
            if ($('suggStudyMode')) $('suggStudyMode').value = normalizeStudyMode(s.study_mode);
            if ($('suggSubject')) $('suggSubject').value = s.subject;
            if ($('suggSemester')) $('suggSemester').value = s.semester;
            if ($('suggPaperType')) $('suggPaperType').value = s.paper_type;
            if ($('suggCategory')) $('suggCategory').value = s.category;
            if ($('suggMedium')) $('suggMedium').value = s.medium;
            if ($('suggYear')) $('suggYear').value = s.exam_year || '2026';
            if ($('suggFileUrl')) $('suggFileUrl').value = s.file_url;
            if ($('suggDesc')) $('suggDesc').value = s.description || '';
            if ($('suggUnlockCode')) $('suggUnlockCode').value = s.unlock_code || '';
            if ($('suggFeatured')) $('suggFeatured').checked = !!s.is_featured;
            if ($('suggPublished')) $('suggPublished').checked = !!s.is_published;
            if ($('suggFormHeading')) $('suggFormHeading').textContent = 'Edit Suggestion Pack';
            $('suggCancelBtn')?.classList.remove('hidden');
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
        }
        const delBtn = e.target.closest('.sugg-del-btn');
        if (delBtn && confirm('Delete this Suggestion Pack?')) {
            try { await safeAdminCall('delete_suggestion', { id: delBtn.dataset.id }); showToast('Deleted'); return fetchAllAdminData(); }
            catch (err) { return showToast(err.message); }
        }
    });
    on($('suggAdminSearch'), 'input', renderAdminSuggList);
    on($('suggAdminUniFilter'), 'change', renderAdminSuggList);

    // ---------- TAB 3: MCQ MANAGER ----------
    function renderAdminMcqList() {
        const el = $('adminMcqList');
        if (!el) return;
        const q = ($('mcqAdminSearch')?.value || '').trim().toLowerCase();
        const uniFilter = $('mcqAdminUniFilter')?.value || '';
        const filtered = allMcqs.filter(m =>
            (!uniFilter || matchesUniversity(m, uniFilter)) &&
            (!q || `${getItemUniversity(m)} ${m.subject} ${m.question} ${m.chapter}`.toLowerCase().includes(q))
        );
        el.innerHTML = filtered.length === 0
            ? '<p style="color:var(--muted); text-align:center; padding:26px;">No MCQs uploaded yet.</p>'
            : filtered.map(m => `
            <div class="admin-qa-item">
                <div class="tags">
                    <span class="tag tag-uni">${escapeHtml(getItemUniversity(m))}</span>
                    <span class="tag">${escapeHtml(m.stream)}</span>
                    <span class="tag tag-sub">${escapeHtml(m.subject)}</span>
                    <span class="tag tag-green">${escapeHtml(m.semester)} • ${escapeHtml(m.paper_type)}</span>
                    <span class="tag tag-high">Ans: ${escapeHtml(m.correct_option)}</span>
                </div>
                <div class="q-preview">${escapeHtml(m.question)}</div>
                <div class="a-preview">A: ${escapeHtml(m.option_a)} | B: ${escapeHtml(m.option_b)} | C: ${escapeHtml(m.option_c)} | D: ${escapeHtml(m.option_d)}</div>
                <div class="item-actions">
                    <button class="btn btn-sm mcq-edit-btn" data-id="${m.id}">Edit</button>
                    <button class="btn btn-sm btn-danger mcq-del-btn" data-id="${m.id}">Delete</button>
                </div>
            </div>`).join('');
    }

    on($('mcqForm'), 'submit', async (e) => {
        e.preventDefault();
        try {
            const res = await safeAdminCall('save_mcq', {
                id: $('mcqEditId')?.value || null,
                university: $('mcqAdmUni')?.value || 'CU',
                stream: $('mcqAdmStream')?.value || 'Common Papers',
                subject: $('mcqAdmSubject')?.value || '',
                semester: $('mcqAdmSemester')?.value || 'Sem 1',
                paper_type: $('mcqAdmPaperType')?.value || 'CVAC',
                medium: $('mcqAdmMedium')?.value || 'Bengali',
                chapter: $('mcqAdmChapter')?.value || 'General',
                question: $('mcqAdmQuestion')?.value || '',
                option_a: $('mcqOptA')?.value || '',
                option_b: $('mcqOptB')?.value || '',
                option_c: $('mcqOptC')?.value || '',
                option_d: $('mcqOptD')?.value || '',
                correct_option: $('mcqCorrect')?.value || 'A',
                explanation: $('mcqExplanation')?.value || '',
                is_published: $('mcqPublished') ? $('mcqPublished').checked : true
            });
            if (!res.success) return showToast(res.error || 'MCQ save failed');
            $('mcqForm')?.reset();
            if ($('mcqEditId')) $('mcqEditId').value = '';
            if ($('mcqAdmUni')) $('mcqAdmUni').value = 'CU';
            if ($('mcqPublished')) $('mcqPublished').checked = true;
            showToast('MCQ saved!');
            await fetchAllAdminData();
        } catch (err) { showToast(err.message); }
    });

    on($('adminMcqList'), 'click', async (e) => {
        const editBtn = e.target.closest('.mcq-edit-btn');
        if (editBtn) {
            const m = allMcqs.find(x => x.id === editBtn.dataset.id);
            if (!m) return;
            if ($('mcqEditId')) $('mcqEditId').value = m.id;
            if ($('mcqAdmUni')) $('mcqAdmUni').value = getItemUniversity(m);
            if ($('mcqAdmStream')) $('mcqAdmStream').value = m.stream;
            if ($('mcqAdmSubject')) $('mcqAdmSubject').value = m.subject;
            if ($('mcqAdmSemester')) $('mcqAdmSemester').value = m.semester;
            if ($('mcqAdmPaperType')) $('mcqAdmPaperType').value = m.paper_type;
            if ($('mcqAdmMedium')) $('mcqAdmMedium').value = m.medium;
            if ($('mcqAdmChapter')) $('mcqAdmChapter').value = m.chapter;
            if ($('mcqAdmQuestion')) $('mcqAdmQuestion').value = m.question;
            if ($('mcqOptA')) $('mcqOptA').value = m.option_a;
            if ($('mcqOptB')) $('mcqOptB').value = m.option_b;
            if ($('mcqOptC')) $('mcqOptC').value = m.option_c;
            if ($('mcqOptD')) $('mcqOptD').value = m.option_d;
            if ($('mcqCorrect')) $('mcqCorrect').value = m.correct_option;
            if ($('mcqExplanation')) $('mcqExplanation').value = m.explanation || '';
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
        }
        const delBtn = e.target.closest('.mcq-del-btn');
        if (delBtn && confirm('Delete this MCQ?')) {
            try { await safeAdminCall('delete_mcq', { id: delBtn.dataset.id }); showToast('MCQ deleted'); return fetchAllAdminData(); }
            catch (err) { return showToast(err.message); }
        }
    });
    on($('mcqAdminSearch'), 'input', renderAdminMcqList);
    on($('mcqAdminUniFilter'), 'change', renderAdminMcqList);

    // ---------- TAB 4: CHEAT-SHEETS, SYLLABUS, POLLS & GUIDES ----------
    on($('cheatImgFileInput'), 'change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const st = $('cheatUploadStatus');
        if (file.size > 4.2 * 1024 * 1024) return showToast('Image exceeds 4.2 MB direct upload limit');
        if (st) st.textContent = 'Uploading image securely...';
        try {
            const url = await adminUploadFile(file, 'cheatsheet', adminToken, {
                university: $('cheatUni')?.value || 'CU',
                stream: $('cheatStream')?.value || ''
            });
            if ($('cheatImgUrl')) $('cheatImgUrl').value = url;
            if (st) st.textContent = `Uploaded: ${file.name}`;
            showToast('Cheat-Sheet image uploaded!');
        } catch (err) {
            if (st) st.textContent = `Failed: ${err.message}`;
            showToast(err.message);
        }
    });

    function renderAdminVisuals() {
        if ($('adminCheatList')) {
            $('adminCheatList').innerHTML = allCheatsheets.length === 0
                ? '<p style="color:var(--muted);">No cheat-sheets yet.</p>'
                : allCheatsheets.map(c => `
                <div class="admin-qa-item" style="display:flex; justify-content:space-between; align-items:center; gap:10px;">
                    <div><span class="tag tag-uni">${escapeHtml(getItemUniversity(c))}</span> <strong>${escapeHtml(c.title)}</strong> <span class="tag tag-sub">${escapeHtml(c.subject)} • ${escapeHtml(c.semester)}</span></div>
                    <button class="btn btn-sm btn-danger cheat-del-btn" data-id="${c.id}">Delete</button>
                </div>`).join('');
        }
        if ($('adminSyllabusList')) {
            $('adminSyllabusList').innerHTML = allSyllabus.length === 0
                ? '<p style="color:var(--muted);">No syllabus units yet.</p>'
                : allSyllabus.map(u => `
                <div class="admin-qa-item" style="display:flex; justify-content:space-between; align-items:center; gap:10px;">
                    <div><span class="tag tag-uni">${escapeHtml(getItemUniversity(u))}</span> <strong>${escapeHtml(u.subject)} (${escapeHtml(u.semester)}) — Unit ${u.unit_number}: ${escapeHtml(u.unit_title)}</strong></div>
                    <button class="btn btn-sm btn-danger syl-del-btn" data-id="${u.id}">Delete</button>
                </div>`).join('');
        }
        if ($('adminPollList')) {
            $('adminPollList').innerHTML = allPolls.length === 0
                ? '<p style="color:var(--muted);">No polls yet.</p>'
                : allPolls.map(p => `
                <div class="admin-qa-item">
                    <div class="tags"><span class="tag ${p.is_active ? 'tag-green' : 'tag-draft'}">${p.is_active ? 'LIVE' : 'OFF'}</span><span class="tag">${(p.votes_a || 0) + (p.votes_b || 0) + (p.votes_c || 0) + (p.votes_d || 0)} votes</span></div>
                    <div class="q-preview">${escapeHtml(p.question)}</div>
                    <button class="btn btn-sm btn-danger poll-del-btn" data-id="${p.id}" style="margin-top:6px;">Delete</button>
                </div>`).join('');
        }
        if ($('adminGuideList')) {
            $('adminGuideList').innerHTML = allGuides.map(g => `
                <div class="admin-qa-item" style="display:flex; justify-content:space-between; align-items:center; gap:10px;">
                    <div><span class="tag tag-high">${escapeHtml(g.badge)}</span> <strong>${escapeHtml(g.title)}</strong></div>
                    <button class="btn btn-sm btn-danger guide-del-btn" data-id="${g.id}">Delete</button>
                </div>`).join('');
        }
    }

    on($('cheatForm'), 'submit', async (e) => {
        e.preventDefault();
        try {
            const res = await safeAdminCall('save_cheatsheet', {
                title: $('cheatTitle')?.value || '',
                university: $('cheatUni')?.value || 'CU',
                stream: $('cheatStream')?.value || 'B.A.',
                subject: $('cheatSubject')?.value || '',
                semester: $('cheatSemester')?.value || 'Sem 1',
                paper_type: $('cheatPaperType')?.value || 'Major (DSCC)',
                medium: $('cheatMedium')?.value || 'Bengali',
                image_url: $('cheatImgUrl')?.value || '',
                description: $('cheatDesc')?.value || ''
            });
            if (!res.success) return showToast(res.error);
            $('cheatForm')?.reset();
            if ($('cheatUploadStatus')) $('cheatUploadStatus').textContent = '';
            showToast('Cheat-Sheet added!');
            await fetchAllAdminData();
        } catch (err) { showToast(err.message); }
    });
    on($('adminCheatList'), 'click', async (e) => {
        const btn = e.target.closest('.cheat-del-btn');
        if (!btn || !confirm('Delete cheat-sheet?')) return;
        try { await safeAdminCall('delete_cheatsheet', { id: btn.dataset.id }); await fetchAllAdminData(); } catch (err) { showToast(err.message); }
    });

    on($('syllabusForm'), 'submit', async (e) => {
        e.preventDefault();
        try {
            const res = await safeAdminCall('save_syllabus', {
                university: $('sylAdmUni')?.value || 'CU',
                stream: $('sylAdmStream')?.value || 'B.A.',
                subject: $('sylAdmSubject')?.value || '',
                semester: $('sylAdmSemester')?.value || 'Sem 1',
                paper_type: $('sylAdmPaperType')?.value || 'Major (DSCC)',
                unit_number: parseInt($('sylAdmNum')?.value || '1', 10),
                unit_title: $('sylAdmTitle')?.value || '',
                topics: $('sylAdmTopics')?.value || ''
            });
            if (!res.success) return showToast(res.error);
            $('syllabusForm')?.reset();
            showToast('Syllabus unit added!');
            await fetchAllAdminData();
        } catch (err) { showToast(err.message); }
    });
    on($('adminSyllabusList'), 'click', async (e) => {
        const btn = e.target.closest('.syl-del-btn');
        if (!btn || !confirm('Delete unit?')) return;
        try { await safeAdminCall('delete_syllabus', { id: btn.dataset.id }); await fetchAllAdminData(); } catch (err) { showToast(err.message); }
    });

    on($('pollForm'), 'submit', async (e) => {
        e.preventDefault();
        try {
            const res = await safeAdminCall('save_poll', {
                question: $('pollQuestionInput')?.value || '',
                option_a: $('pollOptA')?.value || '',
                option_b: $('pollOptB')?.value || '',
                option_c: $('pollOptC')?.value || '',
                option_d: $('pollOptD')?.value || ''
            });
            if (!res.success) return showToast(res.error);
            $('pollForm')?.reset();
            showToast('Live poll published!');
            await fetchAllAdminData();
        } catch (err) { showToast(err.message); }
    });
    on($('adminPollList'), 'click', async (e) => {
        const btn = e.target.closest('.poll-del-btn');
        if (!btn || !confirm('Delete poll?')) return;
        try { await safeAdminCall('delete_poll', { id: btn.dataset.id }); await fetchAllAdminData(); } catch (err) { showToast(err.message); }
    });

    on($('guideForm'), 'submit', async (e) => {
        e.preventDefault();
        try {
            const res = await safeAdminCall('save_guide', {
                title: $('guideTitleInput')?.value || '',
                badge: $('guideBadgeInput')?.value || 'Strategy',
                content: $('guideContentInput')?.value || ''
            });
            if (!res.success) return showToast(res.error);
            $('guideForm')?.reset();
            showToast('Writing guide added!');
            await fetchAllAdminData();
        } catch (err) { showToast(err.message); }
    });
    on($('adminGuideList'), 'click', async (e) => {
        const btn = e.target.closest('.guide-del-btn');
        if (!btn || !confirm('Delete guide?')) return;
        try { await safeAdminCall('delete_guide', { id: btn.dataset.id }); await fetchAllAdminData(); } catch (err) { showToast(err.message); }
    });

    // ---------- TAB 5: STUDENT INBOX ----------
    function renderAdminInbox() {
        const el = $('adminReqList');
        if (!el) return;
        const uniFilter = $('adminReqUniFilter')?.value || '';
        const filter = $('adminReqFilter')?.value || 'all';
        const filtered = allRequests.filter(r =>
            (!uniFilter || matchesUniversity(r, uniFilter)) &&
            (filter === 'all' || r.status === filter)
        );
        el.innerHTML = filtered.length === 0
            ? '<p style="color:var(--muted); text-align:center; padding:26px;">No requests in this view.</p>'
            : filtered.map(r => `
            <div class="admin-qa-item ${r.status === 'pending' ? 'important-row' : ''}">
                <div class="tags">
                    <span class="tag tag-uni">${escapeHtml(getItemUniversity(r))}</span>
                    <span class="tag">${escapeHtml(r.stream || '')}</span>
                    <span class="tag ${r.request_type === 'error_report' ? 'tag-sureshot' : 'tag-chap'}">${r.request_type === 'error_report' ? 'Error Report' : 'Suggestion Request'}</span>
                    <span class="tag tag-sub">${escapeHtml(r.subject)}</span>
                    <span class="tag tag-green">${escapeHtml(r.semester)}</span>
                    <span class="tag ${r.status === 'resolved' ? 'tag-green' : 'tag-high'}">${r.status.toUpperCase()}</span>
                </div>
                <div class="q-preview">${escapeHtml(r.topic_details)}</div>
                <div class="item-actions" style="margin-top:8px;">
                    ${r.status !== 'resolved' ? `<button class="btn btn-sm btn-green req-status-btn" data-id="${r.id}" data-status="resolved">Resolve</button>` : ''}
                    ${r.status !== 'dismissed' ? `<button class="btn btn-sm req-status-btn" data-id="${r.id}" data-status="dismissed">Dismiss</button>` : ''}
                    <button class="btn btn-sm btn-danger req-del-btn" data-id="${r.id}">Delete</button>
                </div>
            </div>`).join('');
    }
    on($('adminReqUniFilter'), 'change', renderAdminInbox);
    on($('adminReqFilter'), 'change', renderAdminInbox);
    on($('adminReqList'), 'click', async (e) => {
        const stBtn = e.target.closest('.req-status-btn');
        if (stBtn) {
            try { await safeAdminCall('update_request_status', { id: stBtn.dataset.id, status: stBtn.dataset.status }); return fetchAllAdminData(); }
            catch (err) { return showToast(err.message); }
        }
        const delBtn = e.target.closest('.req-del-btn');
        if (delBtn && confirm('Delete request?')) {
            try { await safeAdminCall('delete_request', { id: delBtn.dataset.id }); return fetchAllAdminData(); }
            catch (err) { return showToast(err.message); }
        }
    });

    // ---------- TAB 6: SETTINGS, NOTICES, COUNTDOWNS, PATTERNS & DEPTS ----------
    function renderAdminMetaLists() {
        if ($('deptCountBadge')) $('deptCountBadge').textContent = allDepartments.length;
        if ($('adminNoticeList')) {
            $('adminNoticeList').innerHTML = allNotices.map(n => `
                <div class="admin-qa-item">
                    <div class="tags"><span class="tag ${n.is_active ? 'tag-green' : 'tag-draft'}">${n.is_active ? 'LIVE' : 'OFF'}</span></div>
                    <div class="q-preview">${escapeHtml(n.message)}</div>
                    <div class="item-actions"><button class="btn btn-sm notice-toggle-btn" data-id="${n.id}">${n.is_active ? 'Turn Off' : 'Set Live'}</button><button class="btn btn-sm btn-danger notice-del-btn" data-id="${n.id}">Delete</button></div>
                </div>`).join('');
        }
        if ($('adminDeptList')) {
            $('adminDeptList').innerHTML = allDepartments.map(d => `
                <div class="admin-qa-item" style="display:flex; justify-content:space-between; align-items:center;">
                    <div><span class="tag tag-uni">${escapeHtml(getItemUniversity(d))}</span> ${escapeHtml(d.icon || '📚')} <strong>${escapeHtml(d.name)}</strong> <span class="tag tag-sub">${escapeHtml(d.stream)}</span></div>
                    <button class="btn btn-sm btn-danger dept-del-btn" data-id="${d.id}">✕</button>
                </div>`).join('');
        }
        if ($('adminCountdownList')) {
            $('adminCountdownList').innerHTML = allCountdowns.map(c => `
                <div class="admin-qa-item" style="display:flex; justify-content:space-between; align-items:center;">
                    <div><strong>${escapeHtml(c.title)}</strong> <span class="tag tag-uni">${escapeHtml(c.university || 'All Universities')}</span><div style="font-size:0.78rem; color:var(--muted);">${new Date(c.exam_date).toLocaleString()}</div></div>
                    <button class="btn btn-sm btn-danger cd-del-btn" data-id="${c.id}">✕</button>
                </div>`).join('');
        }
        if ($('adminPatternList')) {
            $('adminPatternList').innerHTML = allPatterns.map(p => `
                <div class="admin-qa-item">
                    <div class="tags"><span class="tag tag-uni">${escapeHtml(getItemUniversity(p))}</span><span class="tag tag-sub">${escapeHtml(p.subject)}</span><span class="tag tag-green">${escapeHtml(p.semester)}</span><span class="tag tag-high">${escapeHtml(p.total_marks)}</span></div>
                    <div class="a-preview">${escapeHtml(p.pattern_details)}</div>
                    <button class="btn btn-sm btn-danger pat-del-btn" data-id="${p.id}">Delete</button>
                </div>`).join('');
        }
        if ($('adminQuickLinkList')) {
            $('adminQuickLinkList').innerHTML = allQuickLinks.map(l => `
                <div class="admin-qa-item" style="display:flex; justify-content:space-between; align-items:center;">
                    <div>${escapeHtml(l.icon)} <strong>${escapeHtml(l.title)}</strong> <span class="tag">${escapeHtml(l.category)}</span></div>
                    <button class="btn btn-sm btn-danger ql-del-btn" data-id="${l.id}">✕</button>
                </div>`).join('');
        }
    }

    on($('waSettingForm'), 'submit', async (e) => {
        e.preventDefault();
        try {
            const res = await safeAdminCall('update_settings', {
                whatsapp_channel_url: $('waChannelInput')?.value || DEFAULT_WHATSAPP_CHANNEL,
                upi_id: $('upiIdInput')?.value || '',
                upi_qr_url: $('upiQrInput')?.value || ''
            });
            if (!res.success) return showToast(res.error);
            showToast('Channel & UPI settings saved!');
            await fetchAllAdminData();
        } catch (err) { showToast(err.message); }
    });

    on($('noticeForm'), 'submit', async (e) => {
        e.preventDefault();
        try {
            const res = await safeAdminCall('save_notice', {
                message: $('noticeMsg')?.value || '',
                link_url: $('noticeLink')?.value || '',
                is_active: $('noticeActive') ? $('noticeActive').checked : true
            });
            if (!res.success) return showToast(res.error);
            $('noticeForm')?.reset();
            showToast('Notice published!');
            await fetchAllAdminData();
        } catch (err) { showToast(err.message); }
    });
    on($('adminNoticeList'), 'click', async (e) => {
        const t = e.target.closest('.notice-toggle-btn');
        if (t) {
            const n = allNotices.find(x => x.id === t.dataset.id);
            if (n) {
                try { await safeAdminCall('save_notice', { id: n.id, message: n.message, link_url: n.link_url || '', is_active: !n.is_active }); return fetchAllAdminData(); }
                catch (err) { return showToast(err.message); }
            }
        }
        const d = e.target.closest('.notice-del-btn');
        if (d && confirm('Delete notice?')) {
            try { await safeAdminCall('delete_notice', { id: d.dataset.id }); return fetchAllAdminData(); }
            catch (err) { return showToast(err.message); }
        }
    });

    on($('countdownForm'), 'submit', async (e) => {
        e.preventDefault();
        const raw = $('cdDate')?.value;
        if (!raw) return showToast('Select date & time');
        try {
            const res = await safeAdminCall('save_countdown', {
                title: $('cdTitle')?.value || '',
                university: $('cdUni')?.value || 'All Universities',
                stream: $('cdStream')?.value || 'All Streams',
                semester: $('cdSemester')?.value || 'All Semesters',
                exam_date: new Date(raw).toISOString()
            });
            if (!res.success) return showToast(res.error);
            $('countdownForm')?.reset();
            showToast('Countdown added!');
            await fetchAllAdminData();
        } catch (err) { showToast(err.message); }
    });
    on($('adminCountdownList'), 'click', async (e) => {
        const d = e.target.closest('.cd-del-btn');
        if (d && confirm('Delete countdown?')) {
            try { await safeAdminCall('delete_countdown', { id: d.dataset.id }); return fetchAllAdminData(); }
            catch (err) { return showToast(err.message); }
        }
    });

    on($('patternForm'), 'submit', async (e) => {
        e.preventDefault();
        try {
            const res = await safeAdminCall('save_pattern', {
                university: $('patUni')?.value || 'CU',
                stream: $('patStream')?.value || 'B.A.',
                subject: $('patSubject')?.value || '',
                semester: $('patSemester')?.value || 'Sem 1',
                paper_type: $('patPaperType')?.value || 'Major (DSCC)',
                total_marks: $('patTotalMarks')?.value || '75 Marks',
                pattern_details: $('patDetails')?.value || ''
            });
            if (!res.success) return showToast(res.error);
            $('patternForm')?.reset();
            showToast('Pattern saved!');
            await fetchAllAdminData();
        } catch (err) { showToast(err.message); }
    });
    on($('adminPatternList'), 'click', async (e) => {
        const d = e.target.closest('.pat-del-btn');
        if (d && confirm('Delete pattern?')) {
            try { await safeAdminCall('delete_pattern', { id: d.dataset.id }); return fetchAllAdminData(); }
            catch (err) { return showToast(err.message); }
        }
    });

    on($('deptForm'), 'submit', async (e) => {
        e.preventDefault();
        try {
            const res = await safeAdminCall('save_department', {
                university: $('deptUni')?.value || 'CU',
                stream: $('deptStream')?.value || 'B.A.',
                name: $('deptName')?.value || '',
                icon: $('deptIcon')?.value || '📚'
            });
            if (!res.success) return showToast(res.error);
            $('deptForm')?.reset();
            showToast('Department added!');
            await fetchAllAdminData();
        } catch (err) { showToast(err.message); }
    });
    on($('adminDeptList'), 'click', async (e) => {
        const d = e.target.closest('.dept-del-btn');
        if (d && confirm('Remove department?')) {
            try { await safeAdminCall('delete_department', { id: d.dataset.id }); return fetchAllAdminData(); }
            catch (err) { return showToast(err.message); }
        }
    });

    on($('quickLinkForm'), 'submit', async (e) => {
        e.preventDefault();
        try {
            const res = await safeAdminCall('save_quick_link', {
                title: $('qlTitleInput')?.value || '',
                category: $('qlCatInput')?.value || 'CU Official',
                url: $('qlUrlInput')?.value || '',
                icon: $('qlIconInput')?.value || '🔗'
            });
            if (!res.success) return showToast(res.error);
            $('quickLinkForm')?.reset();
            showToast('Quick-link added!');
            await fetchAllAdminData();
        } catch (err) { showToast(err.message); }
    });
    on($('adminQuickLinkList'), 'click', async (e) => {
        const d = e.target.closest('.ql-del-btn');
        if (d && confirm('Remove link?')) {
            try { await safeAdminCall('delete_quick_link', { id: d.dataset.id }); return fetchAllAdminData(); }
            catch (err) { return showToast(err.message); }
        }
    });

    // ---------- TAB 7: ANALYTICS ----------
    async function loadAnalytics() {
        if (!$('analyticsSummary')) return;
        try {
            const res = await safeAdminCall('get_analytics');
            const a = res.data || {};
            $('analyticsSummary').innerHTML = `
                <div class="stat-box"><small>Q&As / MCQs</small><strong style="color:var(--cyan);">${a.total_questions || 0} / ${a.total_mcqs || 0}</strong></div>
                <div class="stat-box"><small>PDFs / Sheets</small><strong style="color:var(--gold-text);">${a.total_suggestions || 0} / ${a.total_cheatsheets || 0}</strong></div>
                <div class="stat-box"><small>Total Downloads</small><strong style="color:var(--emerald);">${a.total_downloads || 0}</strong></div>
                <div class="stat-box"><small>Pending Inbox</small><strong style="color:var(--rose);">${a.pending_requests || 0}</strong></div>`;

            if ($('analyticsStreamList')) {
                const rows = a.downloads_by_stream || [];
                $('analyticsStreamList').innerHTML = rows.length ? rows.map(r => `<div class="admin-qa-item" style="display:flex; justify-content:space-between;"><strong>${escapeHtml(r.stream)} (${r.pack_count} PDFs)</strong><span class="tag tag-green">${r.total_downloads} DLs</span></div>`).join('') : '<p style="color:var(--muted);">No downloads yet.</p>';
            }
            if ($('analyticsTopPacks')) {
                const packs = a.top_suggestions || [];
                $('analyticsTopPacks').innerHTML = packs.length ? packs.map((p, i) => `<div class="admin-qa-item" style="display:flex; justify-content:space-between;"><span>#${i + 1} ${escapeHtml(p.title)}</span><span class="tag tag-high">${p.download_count} DLs</span></div>`).join('') : '<p style="color:var(--muted);">No packs yet.</p>';
            }
            if ($('analyticsUniList')) {
                const uniRows = ['CU', 'VU', 'NSOU'].map(u => {
                    const qCount = allItems.filter(x => getItemUniversity(x) === u).length;
                    const sCount = allSuggestions.filter(x => getItemUniversity(x) === u).length;
                    const mCount = allMcqs.filter(x => getItemUniversity(x) === u).length;
                    const dls = allSuggestions
                        .filter(x => getItemUniversity(x) === u)
                        .reduce((sum, s) => sum + (s.download_count || 0), 0);
                    return `
                    <div class="admin-qa-item" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                        <div><span class="tag tag-uni">${u}</span> <strong>${qCount} Q&As • ${sCount} PDFs • ${mCount} MCQs</strong></div>
                        <span class="tag tag-green">${dls} DLs</span>
                    </div>`;
                });
                $('analyticsUniList').innerHTML = uniRows.join('');
            }
            if ($('analyticsEmptyDepts')) {
                const empties = a.empty_departments || [];
                $('analyticsEmptyDepts').innerHTML = empties.length ? `<div class="tags">${empties.map(d => `<span class="tag">${escapeHtml(d.icon || '📚')} ${escapeHtml(d.name)} (${escapeHtml(d.stream)})</span>`).join('')}</div>` : '<p style="color:var(--emerald);">Every department has uploads!</p>';
            }
        } catch (err) { showToast(err.message); }
    }
    on($('refreshAnalyticsBtn'), 'click', loadAnalytics);

    // ---------- TAB 8: SECURITY & ACTIVITY LOG ----------
    function renderAdminSecurity() {
        if ($('adminUsersList')) {
            $('adminUsersList').innerHTML = allAdminUsers.map(u => `
                <div class="admin-qa-item" style="display:flex; justify-content:space-between; align-items:center;">
                    <div><strong>@${escapeHtml(u.username)}</strong> — ${escapeHtml(u.full_name || 'Admin')} <span class="tag ${u.role === 'super_admin' ? 'tag-high' : 'tag-sub'}">${escapeHtml(u.role)}</span></div>
                    ${currentAdmin?.role === 'super_admin' && currentAdmin.id !== u.id ? `<button class="btn btn-sm btn-danger del-admin-btn" data-id="${u.id}">Remove</button>` : ''}
                </div>`).join('');
        }
        if ($('adminActivityList')) {
            $('adminActivityList').innerHTML = allActivityLogs.length === 0
                ? '<p style="color:var(--muted);">No activity logged yet.</p>'
                : allActivityLogs.map(l => `
                <div class="admin-qa-item" style="padding:10px 13px;">
                    <div style="display:flex; justify-content:space-between; gap:8px; font-size:0.78rem;">
                        <strong>@${escapeHtml(l.admin_username)} • ${escapeHtml(l.action)} (${escapeHtml(l.target_type)})</strong>
                        <span style="color:var(--muted);">${new Date(l.created_at).toLocaleString()}</span>
                    </div>
                    ${l.target_summary ? `<div style="font-size:0.8rem; color:var(--muted); margin-top:3px;">${escapeHtml(l.target_summary)}</div>` : ''}
                </div>`).join('');
        }
    }

    on($('changePassForm'), 'submit', async (e) => {
        e.preventDefault();
        if (($('newPassword')?.value || '') !== ($('confirmPassword')?.value || '')) return showToast('Passwords do not match');
        try {
            const res = await safeAdminCall('change_password', {
                oldPassword: $('oldPassword')?.value || '',
                newPassword: $('newPassword')?.value || ''
            });
            if (!res.success) return showToast(res.error || 'Failed');
            $('changePassForm')?.reset();
            showToast('Password updated!');
        } catch (err) { showToast(err.message); }
    });

    on($('createAdminForm'), 'submit', async (e) => {
        e.preventDefault();
        try {
            const res = await safeAdminCall('create_user', {
                username: $('newAdminUser')?.value || '',
                password: $('newAdminPass')?.value || '',
                full_name: $('newAdminName')?.value || '',
                role: $('newAdminRole')?.value || 'co_admin'
            });
            if (!res.success) return showToast(res.error || 'Failed');
            $('createAdminForm')?.reset();
            showToast('Admin created!');
            await fetchAllAdminData();
        } catch (err) { showToast(err.message); }
    });

    on($('adminUsersList'), 'click', async (e) => {
        const d = e.target.closest('.del-admin-btn');
        if (d && confirm('Remove admin?')) {
            try { await safeAdminCall('delete_user', { targetId: d.dataset.id }); return fetchAllAdminData(); }
            catch (err) { return showToast(err.message); }
        }
    });

    // JSON Backup & Bulk Import
    on($('exportJsonBtn'), 'click', () => {
        const blob = new Blob([JSON.stringify(allItems, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `porashonax-backup-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('Backup downloaded!');
    });
    on($('importJsonInput'), 'change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
            const parsed = JSON.parse(await file.text());
            if (!Array.isArray(parsed)) throw new Error('JSON must be an array');
            const res = await safeAdminCall('bulk_import', { items: parsed });
            if (!res.success) throw new Error(res.error || 'Import failed');
            showToast(`Imported ${res.count} Q&As!`);
            await fetchAllAdminData();
        } catch (err) { showToast('Import failed: ' + err.message); }
        e.target.value = '';
    });

    checkSession();
}

// ==========================================
// 5. AUTO-DETECT PAGE & INITIALIZE
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
    if ($('page-home') || $('qaList')) {
        initPublicPage();
    } else if ($('loginView')) {
        initAdminPage();
    }
});
