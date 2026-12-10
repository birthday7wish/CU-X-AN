// ==========================================
// 1. SUPABASE CONFIGURATION
// ==========================================
const SUPABASE_URL = 'https://dijurxccwpdoedzsbkhg.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_IfbczL82TmIdNHk89lmwbA_lRV708sT';
const DEFAULT_WHATSAPP_CHANNEL = 'https://whatsapp.com/channel/0029VbE4UNf6RGJAqv48qm12';

function isSupabaseConfigured() {
    return (
        Boolean(SUPABASE_URL) &&
        Boolean(SUPABASE_ANON_KEY) &&
        !SUPABASE_URL.includes('YOUR_SUPABASE_URL') &&
        !SUPABASE_ANON_KEY.includes('YOUR_SUPABASE_ANON_KEY')
    );
}

let db = null;
let supabaseInitError = '';

try {
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
        supabaseInitError = 'Supabase library load hoyni. Internet connection check korun.';
    } else if (isSupabaseConfigured()) {
        db = window.supabase.createClient(SUPABASE_URL.trim(), SUPABASE_ANON_KEY.trim());
    }
} catch (err) {
    supabaseInitError = err.message || 'Failed to initialize Supabase client.';
}

// ==========================================
// 2. SHARED HELPERS (DOM, URL, MATH, AUDIO)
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

// Highlight search term while keeping $...$ / $$...$$ LaTeX intact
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
    if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
    }
    currentSpokenId = null;
    document.querySelectorAll('.speak-btn').forEach(btn => {
        btn.textContent = '🎧 Listen';
        btn.classList.remove('btn-cyan-active');
    });
    if ($('rapidSpeakBtn')) {
        $('rapidSpeakBtn').textContent = '🎧 Listen';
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
        buttonEl.textContent = '⏹️ Stop';
        buttonEl.classList.add('btn-cyan-active');
    }

    utter.onend = () => stopSpeech();
    utter.onerror = () => stopSpeech();
    window.speechSynthesis.speak(utter);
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
    let whatsappChannelUrl = DEFAULT_WHATSAPP_CHANNEL;

    let activeView = 'qa';
    let activeStream = '';
    let onlyImportant = false;
    let onlyBookmarked = false;
    let allAnswersRevealed = false;
    const openAnswerIds = new Set();

    let countdownTimerId = null;

    // Rapid-Fire state
    let rapidList = [];
    let rapidIndex = 0;

    // Mock Exam state
    let mockTimerId = null;

    function getStoredSet(key) {
        try { return new Set(JSON.parse(localStorage.getItem(key) || '[]')); }
        catch { return new Set(); }
    }
    function saveStoredSet(key, setObj) {
        localStorage.setItem(key, JSON.stringify([...setObj]));
    }

    const revisedIds = getStoredSet('cux_revised_ids');
    const bookmarkIds = getStoredSet('cux_bookmark_ids');

    // DOM refs
    const qaView = $('qaView');
    const suggestionsView = $('suggestionsView');
    const tabQaBtn = $('tabQaBtn');
    const tabSuggBtn = $('tabSuggBtn');
    const qaListEl = $('qaList');
    const suggestionsListEl = $('suggestionsList');
    const deptStripEl = $('deptStrip');

    const searchInput = $('searchInput');
    const subjectFilter = $('subjectFilter');
    const semesterFilter = $('semesterFilter');
    const paperTypeFilter = $('paperTypeFilter');
    const mediumFilter = $('mediumFilter');
    const chapterFilter = $('chapterFilter');
    const priorityFilter = $('priorityFilter');
    const categoryFilter = $('categoryFilter');
    const onlyImportantBtn = $('onlyImportantBtn');
    const onlyBookmarkedBtn = $('onlyBookmarkedBtn');
    const toggleAllAnswersBtn = $('toggleAllAnswersBtn');
    const clearSetupBtn = $('clearSetupBtn');

    // ---------- READER CONTROLS (Font Size & Calm Mode) ----------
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
        showToast(`Reading size: ${Math.round(readerScale * 100)}%`);
    });

    on($('fontIncBtn'), 'click', () => {
        readerScale = Math.min(1.35, +(readerScale + 0.1).toFixed(2));
        applyReaderScale();
        showToast(`Reading size: ${Math.round(readerScale * 100)}%`);
    });

    function applyCalmMode(isCalm) {
        document.body.classList.toggle('calm-mode', isCalm);
        localStorage.setItem('cux_calm_mode', isCalm ? '1' : '0');
        if ($('calmModeBtn')) {
            $('calmModeBtn').classList.toggle('btn-cyan-active', isCalm);
            $('calmModeBtn').textContent = isCalm ? '✨ Animated Mode' : '🌙 Calm Mode';
        }
    }
    applyCalmMode(localStorage.getItem('cux_calm_mode') === '1');
    on($('calmModeBtn'), 'click', () => {
        applyCalmMode(!document.body.classList.contains('calm-mode'));
    });

    // ---------- WHATSAPP CHANNEL LINKS ----------
    function applyWhatsAppLinks(url) {
        const clean = sanitizeUrl(url) || DEFAULT_WHATSAPP_CHANNEL;
        whatsappChannelUrl = clean;
        if ($('waHeaderBtn')) $('waHeaderBtn').href = clean;
        if ($('waFloatBtn')) $('waFloatBtn').href = clean;
    }

    // ---------- VIEW SWITCHER ----------
    function setActiveView(mode) {
        activeView = mode;
        if (tabQaBtn) tabQaBtn.classList.toggle('active', mode === 'qa');
        if (tabSuggBtn) tabSuggBtn.classList.toggle('active', mode === 'suggestions');
        if (qaView) qaView.classList.toggle('hidden', mode !== 'qa');
        if (suggestionsView) suggestionsView.classList.toggle('hidden', mode !== 'suggestions');
        renderAll();
    }

    on(tabQaBtn, 'click', () => setActiveView('qa'));
    on(tabSuggBtn, 'click', () => setActiveView('suggestions'));

    // ---------- SAVED STUDENT SETUP ----------
    function loadSavedSetup() {
        try {
            const raw = localStorage.getItem('cux_student_setup');
            if (!raw) return null;
            if (clearSetupBtn) clearSetupBtn.style.display = 'inline-flex';
            return JSON.parse(raw);
        } catch {
            return null;
        }
    }

    on($('saveSetupBtn'), 'click', () => {
        const setup = {
            stream: activeStream,
            subject: subjectFilter?.value || '',
            semester: semesterFilter?.value || '',
            medium: mediumFilter?.value || ''
        };
        localStorage.setItem('cux_student_setup', JSON.stringify(setup));
        if (clearSetupBtn) clearSetupBtn.style.display = 'inline-flex';
        showToast('Saved your Stream, Subject & Semester on this device! 📌');
    });

    on(clearSetupBtn, 'click', () => {
        localStorage.removeItem('cux_student_setup');
        if (clearSetupBtn) clearSetupBtn.style.display = 'none';
        showToast('Cleared saved setup');
    });

    // ---------- URL PARAMS & SHAREABLE LINK ----------
    function readInitialParams() {
        const params = new URLSearchParams(window.location.search);
        const saved = loadSavedSetup() || {};
        if (params.get('view') === 'suggestions') activeView = 'suggestions';
        if (params.get('q') && searchInput) searchInput.value = params.get('q');
        if (params.get('stream') !== null) activeStream = params.get('stream');
        else if (saved.stream) activeStream = saved.stream;

        if (semesterFilter) {
            if (params.get('semester')) semesterFilter.value = params.get('semester');
            else if (saved.semester) semesterFilter.value = saved.semester;
        }
        if (paperTypeFilter && params.get('paper_type')) paperTypeFilter.value = params.get('paper_type');
        if (mediumFilter) {
            if (params.get('medium')) mediumFilter.value = params.get('medium');
            else if (saved.medium) mediumFilter.value = saved.medium;
        }
        if (priorityFilter && params.get('priority')) priorityFilter.value = params.get('priority');
        if (params.get('important') === 'true') {
            onlyImportant = true;
            if (onlyImportantBtn) onlyImportantBtn.classList.add('btn-gold');
        }
        return {
            subject: params.get('subject') || saved.subject || '',
            chapter: params.get('chapter') || ''
        };
    }

    function buildShareUrl(extraParams = {}) {
        const params = new URLSearchParams();
        if (activeView === 'suggestions') params.set('view', 'suggestions');
        if (searchInput?.value.trim()) params.set('q', searchInput.value.trim());
        if (activeStream) params.set('stream', activeStream);
        if (subjectFilter?.value) params.set('subject', subjectFilter.value);
        if (semesterFilter?.value) params.set('semester', semesterFilter.value);
        if (paperTypeFilter?.value) params.set('paper_type', paperTypeFilter.value);
        if (mediumFilter?.value) params.set('medium', mediumFilter.value);
        if (chapterFilter?.value) params.set('chapter', chapterFilter.value);
        if (priorityFilter?.value) params.set('priority', priorityFilter.value);
        if (onlyImportant) params.set('important', 'true');
        Object.entries(extraParams).forEach(([k, v]) => {
            if (v) params.set(k, v);
        });
        const qs = params.toString();
        return `${window.location.origin}${window.location.pathname}${qs ? '?' + qs : ''}`;
    }

    // ---------- LIVE CU EXAM COUNTDOWNS ----------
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
            return `
            <div class="countdown-card">
                <div>
                    <div class="cd-title">⏳ ${escapeHtml(c.title)}</div>
                    <div class="cd-meta">${escapeHtml(c.stream)} • ${escapeHtml(c.semester)}</div>
                </div>
                <div class="cd-clock">${clockStr}</div>
            </div>`;
        }).join('');
    }

    function startCountdownLoop() {
        clearInterval(countdownTimerId);
        renderCountdowns();
        if (allCountdowns.length > 0) {
            countdownTimerId = setInterval(renderCountdowns, 1000);
        }
    }

    // ---------- TRENDING DOWNLOADS & NEW UPLOADS ----------
    function renderTrendingStrip() {
        const section = $('trendingSection');
        const grid = $('trendingGrid');
        if (!section || !grid) return;

        const topPacks = [...allSuggestions]
            .sort((a, b) => (b.download_count || 0) - (a.download_count || 0))
            .slice(0, 4);

        const weekAgo = Date.now() - 7 * 86400000;
        const recentQs = allQuestions
            .filter(q => new Date(q.created_at).getTime() >= weekAgo)
            .slice(0, 3);

        if (topPacks.length === 0 && recentQs.length === 0) {
            section.classList.add('hidden');
            return;
        }

        section.classList.remove('hidden');
        const cards = [
            ...topPacks.map(s => `
                <button class="trending-card" data-kind="sugg" data-subject="${escapeHtml(s.subject)}" data-semester="${escapeHtml(s.semester)}">
                    <span class="trending-tag">🔥 Trending PDF • ${escapeHtml(s.subject)}</span>
                    <div class="trending-title">${escapeHtml(s.title)}</div>
                    <div class="trending-foot">${escapeHtml(s.semester)} • ⬇️ ${s.download_count || 0} downloads</div>
                </button>`),
            ...recentQs.map(q => `
                <button class="trending-card" data-kind="qa" data-subject="${escapeHtml(q.subject)}" data-semester="${escapeHtml(q.semester || '')}">
                    <span class="trending-tag" style="color:var(--gold-bright);">✨ New Q&A • ${escapeHtml(q.subject)}</span>
                    <div class="trending-title">${escapeHtml(q.question)}</div>
                    <div class="trending-foot">${escapeHtml(q.semester || 'All Sem')} • ${escapeHtml(q.chapter)}</div>
                </button>`)
        ];
        grid.innerHTML = cards.join('');
    }

    on($('trendingGrid'), 'click', (e) => {
        const card = e.target.closest('.trending-card');
        if (!card) return;
        activeStream = '';
        syncStreamPills();
        populateSubjects(card.dataset.subject);
        if (semesterFilter && card.dataset.semester) semesterFilter.value = card.dataset.semester;
        populateChapters();
        renderDepartmentStrip();
        setActiveView(card.dataset.kind === 'sugg' ? 'suggestions' : 'qa');
        showToast(`Filtered to ${card.dataset.subject}`);
    });

    // ---------- STREAMS, SUBJECTS & DEPARTMENT CARDS ----------
    function syncStreamPills() {
        document.querySelectorAll('#streamPills .stream-pill').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.stream === activeStream);
        });
    }

    on($('streamPills'), 'click', (e) => {
        const btn = e.target.closest('.stream-pill');
        if (!btn) return;
        activeStream = btn.dataset.stream;
        syncStreamPills();
        populateSubjects();
        populateChapters();
        renderDepartmentStrip();
        renderAll();
    });

    function getAvailableSubjects() {
        const map = new Map();
        allDepartments.forEach(d => {
            if (!activeStream || d.stream === activeStream) {
                map.set(d.name, { name: d.name, stream: d.stream, icon: d.icon || '📚' });
            }
        });
        allQuestions.forEach(q => {
            if (!activeStream || q.stream === activeStream) {
                if (!map.has(q.subject)) map.set(q.subject, { name: q.subject, stream: q.stream, icon: '📘' });
            }
        });
        allSuggestions.forEach(s => {
            if (!activeStream || s.stream === activeStream) {
                if (!map.has(s.subject)) map.set(s.subject, { name: s.subject, stream: s.stream, icon: '📄' });
            }
        });
        return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
    }

    function populateSubjects(selectedSubject = '') {
        const list = getAvailableSubjects();
        const prev = selectedSubject || subjectFilter?.value || '';
        const optionsHtml =
            '<option value="">All Departments / Subjects</option>' +
            list.map(d => `<option value="${escapeHtml(d.name)}">${escapeHtml(d.name)} (${escapeHtml(d.stream)})</option>`).join('');

        if (subjectFilter) {
            subjectFilter.innerHTML = optionsHtml;
            if (prev && list.some(d => d.name === prev)) subjectFilter.value = prev;
        }
        if ($('mockSubject')) {
            const allSubs = [...new Set([...allDepartments.map(d => d.name), ...allQuestions.map(q => q.subject)])].sort();
            $('mockSubject').innerHTML =
                '<option value="">All Subjects</option>' +
                allSubs.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
        }
    }

    function populateChapters(selectedChapter = '') {
        if (!chapterFilter) return;
        const sub = subjectFilter?.value || '';
        const filtered = allQuestions.filter(q => (!activeStream || q.stream === activeStream) && (!sub || q.subject === sub));
        const chapters = [...new Set(filtered.map(q => q.chapter))].sort();
        const prev = selectedChapter || chapterFilter.value;
        chapterFilter.innerHTML =
            '<option value="">All Chapters</option>' +
            chapters.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
        if (prev && chapters.includes(prev)) chapterFilter.value = prev;
    }

    function renderDepartmentStrip() {
        if (!deptStripEl) return;
        const list = getAvailableSubjects();
        const selectedSub = subjectFilter?.value || '';

        deptStripEl.innerHTML =
            `<button class="dept-card ${!selectedSub ? 'active' : ''}" data-subject="">
                <div class="dept-card-top"><span class="dept-icon">✨</span><span class="dept-stream-mini">${escapeHtml(activeStream || 'ALL')}</span></div>
                <div class="dept-name">All Subjects</div>
                <div class="dept-meta">${allQuestions.length} Q&A • ${allSuggestions.length} PDF</div>
            </button>` +
            list.map(d => {
                const qCount = allQuestions.filter(q => q.subject === d.name).length;
                const sCount = allSuggestions.filter(s => s.subject === d.name).length;
                return `
                <button class="dept-card ${selectedSub === d.name ? 'active' : ''}" data-subject="${escapeHtml(d.name)}">
                    <div class="dept-card-top">
                        <span class="dept-icon">${escapeHtml(d.icon)}</span>
                        <span class="dept-stream-mini">${escapeHtml(d.stream)}</span>
                    </div>
                    <div class="dept-name">${escapeHtml(d.name)}</div>
                    <div class="dept-meta">${qCount} Q&A • ${sCount} PDF</div>
                </button>`;
            }).join('');
    }

    on(deptStripEl, 'click', (e) => {
        const card = e.target.closest('.dept-card');
        if (!card) return;
        if (subjectFilter) subjectFilter.value = card.dataset.subject;
        populateChapters();
        renderDepartmentStrip();
        renderAll();
    });

    // ---------- MARKS PATTERN CARD ----------
    function renderExamPatternCard() {
        const box = $('patternBox');
        if (!box) return;

        const sub = subjectFilter?.value || '';
        const sem = semesterFilter?.value || '';
        const ptype = paperTypeFilter?.value || '';

        if (!sub) {
            box.classList.add('hidden');
            return;
        }

        const match = allPatterns.find(p =>
            p.subject === sub &&
            (!sem || p.semester === sem) &&
            (!ptype || p.paper_type === ptype)
        );

        if (!match) {
            box.classList.add('hidden');
            return;
        }

        if ($('patternHeader')) {
            $('patternHeader').textContent = `📊 Marks Pattern: ${match.subject} (${match.semester} • ${match.paper_type})`;
        }
        if ($('patternBadge')) $('patternBadge').textContent = match.total_marks;
        if ($('patternContent')) $('patternContent').textContent = match.pattern_details;
        box.classList.remove('hidden');
    }

    // ---------- FILTERING ----------
    function getFilteredQuestions() {
        const qText = (searchInput?.value || '').trim().toLowerCase();
        const sub = subjectFilter?.value || '';
        const sem = semesterFilter?.value || '';
        const ptype = paperTypeFilter?.value || '';
        const med = mediumFilter?.value || '';
        const chap = chapterFilter?.value || '';
        const prio = priorityFilter?.value || '';

        return allQuestions.filter(item => {
            if (activeStream && item.stream !== activeStream) return false;
            if (sub && item.subject !== sub) return false;
            if (sem && item.semester !== sem) return false;
            if (ptype && item.paper_type !== ptype) return false;
            if (med && item.medium !== med) return false;
            if (chap && item.chapter !== chap) return false;
            if (prio && item.priority !== prio) return false;
            if (onlyImportant && !item.is_important) return false;
            if (onlyBookmarked && !bookmarkIds.has(item.id)) return false;
            if (qText) {
                const hay = `${item.stream} ${item.subject} ${item.semester} ${item.paper_type} ${item.paper_code} ${item.chapter} ${item.question} ${item.answer} ${item.pyq_year} ${item.marks}`.toLowerCase();
                if (!hay.includes(qText)) return false;
            }
            return true;
        });
    }

    function getFilteredSuggestions() {
        const qText = (searchInput?.value || '').trim().toLowerCase();
        const sub = subjectFilter?.value || '';
        const sem = semesterFilter?.value || '';
        const ptype = paperTypeFilter?.value || '';
        const med = mediumFilter?.value || '';
        const cat = categoryFilter?.value || '';

        return allSuggestions.filter(item => {
            if (activeStream && item.stream !== activeStream) return false;
            if (sub && item.subject !== sub) return false;
            if (sem && item.semester !== sem) return false;
            if (ptype && item.paper_type !== ptype) return false;
            if (med && item.medium !== med) return false;
            if (cat && item.category !== cat) return false;
            if (qText) {
                const hay = `${item.title} ${item.stream} ${item.subject} ${item.semester} ${item.paper_type} ${item.category} ${item.exam_year} ${item.description}`.toLowerCase();
                if (!hay.includes(qText)) return false;
            }
            return true;
        });
    }

    function updatePrintHeader() {
        const el = $('printMeta');
        if (!el) return;
        const parts = [
            activeStream || 'All Streams',
            subjectFilter?.value || 'All Subjects',
            semesterFilter?.value || 'All Semesters',
            paperTypeFilter?.value || 'CCF / CBCS',
            onlyImportant ? 'Important Only ★' : 'Complete Q&A Set'
        ];
        el.textContent = parts.join('  •  ');
    }

    function renderAll() {
        const filteredQ = getFilteredQuestions();
        const filteredS = getFilteredSuggestions();

        const totalQ = allQuestions.length;
        const impCount = allQuestions.filter(q => q.is_important).length;
        const revCount = allQuestions.filter(q => revisedIds.has(q.id)).length;
        const pct = totalQ > 0 ? Math.round((revCount / totalQ) * 100) : 0;

        if ($('statTotal')) $('statTotal').textContent = totalQ;
        if ($('statImportant')) $('statImportant').textContent = impCount;
        if ($('statSuggestions')) $('statSuggestions').textContent = allSuggestions.length;
        if ($('statShowing')) $('statShowing').textContent = activeView === 'qa' ? filteredQ.length : filteredS.length;

        if ($('tabQaCount')) $('tabQaCount').textContent = filteredQ.length;
        if ($('tabSuggCount')) $('tabSuggCount').textContent = filteredS.length;

        if ($('progressPct')) $('progressPct').textContent = `${pct}%`;
        if ($('progressFill')) $('progressFill').style.width = `${pct}%`;
        if ($('progressNote')) $('progressNote').textContent = `${revCount} of ${totalQ} questions revised on this device`;

        if ($('autoPackDesc')) {
            const matchingImpCount = filteredQ.filter(q => q.is_important).length;
            $('autoPackDesc').textContent =
                `${matchingImpCount} Important Q&A(s) ready to export for ${subjectFilter?.value || activeStream || 'All Departments'} (${semesterFilter?.value || 'All Semesters'}).`;
        }

        renderExamPatternCard();
        updatePrintHeader();
        renderQuestionsList(filteredQ);
        renderSuggestionsList(filteredS);
    }

    function renderQuestionsList(items) {
        if (!qaListEl) return;
        const qQuery = (searchInput?.value || '').trim();

        if (items.length === 0) {
            qaListEl.innerHTML = '<div class="empty-state">No Q&As found for the selected department/filters. Try clearing filters or request this topic using the button above!</div>';
            return;
        }

        qaListEl.innerHTML = items.map((item, idx) => {
            const isRevised = revisedIds.has(item.id);
            const isBookmarked = bookmarkIds.has(item.id);
            const isOpen = allAnswersRevealed || openAnswerIds.has(item.id);
            const safeImg = sanitizeUrl(item.image_url, true);

            const prioBadge =
                item.priority === 'sure_shot'
                    ? '<span class="badge badge-sureshot">🔥 Sure-Shot</span>'
                    : item.priority === 'high'
                    ? '<span class="badge badge-important">⚡ High Priority</span>'
                    : '';

            const cardClasses = [
                'qa-card',
                item.is_important ? 'is-important' : '',
                item.priority === 'sure_shot' ? 'is-sureshot' : '',
                isRevised ? 'is-revised' : ''
            ].filter(Boolean).join(' ');

            return `
            <article class="${cardClasses}" style="animation-delay: ${Math.min(idx * 35, 320)}ms" data-id="${item.id}">
                <div class="qa-meta">
                    ${item.stream ? `<span class="badge badge-stream">${escapeHtml(item.stream)}</span>` : ''}
                    <span class="badge badge-subject">📚 ${escapeHtml(item.subject)}</span>
                    ${item.semester ? `<span class="badge badge-paper">${escapeHtml(item.semester)} • ${escapeHtml(item.paper_type || '')}${item.paper_code ? ` (${escapeHtml(item.paper_code)})` : ''}</span>` : ''}
                    <span class="badge badge-chapter">📑 ${escapeHtml(item.chapter)}</span>
                    ${item.medium ? `<span class="badge badge-tag">${escapeHtml(item.medium)}</span>` : ''}
                    ${item.is_important ? '<span class="badge badge-important">★ Important</span>' : ''}
                    ${prioBadge}
                    ${item.marks ? `<span class="badge badge-tag">${escapeHtml(item.marks)}</span>` : ''}
                    ${item.pyq_year ? `<span class="badge badge-tag">${escapeHtml(item.pyq_year)}</span>` : ''}
                </div>

                <div class="qa-question"><span class="q-num">Q${idx + 1}.</span>${formatTextWithHighlight(item.question, qQuery)}</div>

                <div class="qa-answer-collapse ${isOpen ? 'visible' : ''}" id="ans-${item.id}">
                    <div class="qa-answer-inner">
                        <div class="qa-answer-box">
                            <div class="answer-header">
                                <span class="answer-label">✦ Verified Solution</span>
                                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                                    <button class="btn btn-sm speak-btn" data-id="${item.id}">🎧 Listen</button>
                                    <button class="btn btn-sm copy-ans-btn" data-id="${item.id}">📋 Copy</button>
                                </div>
                            </div>
                            <div class="qa-answer-text">${formatTextWithHighlight(item.answer, qQuery)}</div>
                            ${safeImg ? `<img class="qa-image" src="${escapeHtml(safeImg)}" alt="Reference Diagram" loading="lazy" />` : ''}
                        </div>
                    </div>
                </div>

                <div class="qa-footer">
                    <button class="btn btn-sm btn-primary toggle-ans-btn" data-id="${item.id}">
                        ${isOpen ? '🙈 Hide Answer' : '👁️ Reveal Answer'}
                    </button>
                    <div class="qa-user-actions">
                        <button class="btn btn-sm bookmark-btn ${isBookmarked ? 'btn-cyan-active' : ''}" data-id="${item.id}">
                            ${isBookmarked ? '🔖 Bookmarked' : '🔖 Bookmark'}
                        </button>
                        <button class="btn btn-sm revise-btn ${isRevised ? 'btn-emerald-active' : ''}" data-id="${item.id}">
                            ${isRevised ? '✅ Revised' : '⬜ Mark Revised'}
                        </button>
                    </div>
                </div>
            </article>`;
        }).join('');

        renderMathSafely(qaListEl);
    }

    function renderSuggestionsList(items) {
        if (!suggestionsListEl) return;
        if (items.length === 0) {
            suggestionsListEl.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">No uploaded PDF suggestion packs match this filter yet. You can still click the gold button above to export Important Q&As as a branded PDF!</div>';
            return;
        }

        suggestionsListEl.innerHTML = items.map((item, idx) => `
            <article class="sugg-card ${item.is_featured ? 'featured' : ''}" style="animation-delay:${Math.min(idx * 40, 320)}ms">
                <div>
                    <div class="qa-meta">
                        <span class="badge badge-stream">${escapeHtml(item.stream)}</span>
                        <span class="badge badge-subject">${escapeHtml(item.subject)}</span>
                        <span class="badge badge-paper">${escapeHtml(item.semester)} • ${escapeHtml(item.paper_type)}</span>
                        <span class="badge badge-tag">${escapeHtml(item.medium)}</span>
                        ${item.is_featured ? '<span class="badge badge-important">⭐ Featured</span>' : ''}
                    </div>
                    <h3 class="sugg-title">${escapeHtml(item.title)}</h3>
                    ${item.description ? `<p class="sugg-desc" style="margin-top:6px;">${escapeHtml(item.description)}</p>` : ''}
                </div>

                <div>
                    <div class="sugg-stats">
                        <span>${escapeHtml(item.category)} • ${escapeHtml(item.exam_year)}</span>
                        <span class="dl-count" id="dl-count-${item.id}">⬇️ ${item.download_count || 0}</span>
                    </div>
                    <div class="sugg-actions" style="margin-top:10px;">
                        <button class="btn btn-sm preview-sugg-btn" data-id="${item.id}">👁️ Preview</button>
                        <button class="btn btn-sm btn-primary download-sugg-btn" data-id="${item.id}">⬇️ Download</button>
                        <button class="btn btn-sm share-sugg-btn" data-id="${item.id}" style="flex:0 0 auto;" title="Share for WhatsApp">🔗</button>
                    </div>
                </div>
            </article>`).join('');
    }

    // ---------- Q&A CARD EVENTS ----------
    on(qaListEl, 'click', async (e) => {
        const ansBtn = e.target.closest('.toggle-ans-btn');
        if (ansBtn) {
            const id = ansBtn.dataset.id;
            const box = $(`ans-${id}`);
            if (!box) return;
            const isNowVisible = box.classList.toggle('visible');
            if (isNowVisible) openAnswerIds.add(id);
            else openAnswerIds.delete(id);
            ansBtn.textContent = isNowVisible ? '🙈 Hide Answer' : '👁️ Reveal Answer';
            return;
        }

        const speakBtn = e.target.closest('.speak-btn');
        if (speakBtn) {
            const item = allQuestions.find(q => q.id === speakBtn.dataset.id);
            if (item) speakText(`${item.question}. ${item.answer}`, item.id, speakBtn);
            return;
        }

        const copyBtn = e.target.closest('.copy-ans-btn');
        if (copyBtn) {
            const item = allQuestions.find(q => q.id === copyBtn.dataset.id);
            if (item) {
                try {
                    await navigator.clipboard.writeText(`CU X SPECIAL (Not Official, Just Essential)\n${item.subject} (${item.semester || ''})\n\nQ: ${item.question}\n\nAns:\n${item.answer}`);
                    showToast('Q&A copied to clipboard!');
                } catch { showToast('Clipboard blocked'); }
            }
            return;
        }

        const bmBtn = e.target.closest('.bookmark-btn');
        if (bmBtn) {
            const id = bmBtn.dataset.id;
            if (bookmarkIds.has(id)) { bookmarkIds.delete(id); showToast('Removed bookmark'); }
            else { bookmarkIds.add(id); showToast('Bookmarked 🔖'); }
            saveStoredSet('cux_bookmark_ids', bookmarkIds);
            renderAll();
            return;
        }

        const revBtn = e.target.closest('.revise-btn');
        if (revBtn) {
            const id = revBtn.dataset.id;
            if (revisedIds.has(id)) revisedIds.delete(id);
            else { revisedIds.add(id); showToast('Marked Revised ✅'); }
            saveStoredSet('cux_revised_ids', revisedIds);
            renderAll();
        }
    });

    // ---------- SUGGESTION EVENTS (PREVIEW, DOWNLOAD COUNTER, SHARE) ----------
    const previewModal = $('previewModal');
    const previewFrame = $('previewFrame');
    const previewTitle = $('previewTitle');
    const previewOpenNew = $('previewOpenNew');

    async function bumpDownloadCount(item) {
        if (!db) return;
        try {
            const { data } = await db.rpc('increment_suggestion_download', { p_id: item.id });
            if (typeof data === 'number') {
                item.download_count = data;
                const badge = $(`dl-count-${item.id}`);
                if (badge) badge.textContent = `⬇️ ${data}`;
            }
        } catch (err) {
            console.error('Download counter error:', err);
        }
    }

    on(suggestionsListEl, 'click', async (e) => {
        const previewBtn = e.target.closest('.preview-sugg-btn');
        if (previewBtn) {
            const item = allSuggestions.find(s => s.id === previewBtn.dataset.id);
            if (!item) return;
            const embedUrl = getEmbedPreviewUrl(item.file_url);
            const dlUrl = getDirectDownloadUrl(item.file_url);
            if (!embedUrl) return showToast('Invalid PDF link');
            if (previewTitle) previewTitle.textContent = `${item.title} (${item.subject} • ${item.semester})`;
            if (previewFrame) previewFrame.src = embedUrl;
            if (previewOpenNew) previewOpenNew.href = dlUrl;
            if (previewModal) previewModal.classList.remove('hidden');
            return;
        }

        const dlBtn = e.target.closest('.download-sugg-btn');
        if (dlBtn) {
            const item = allSuggestions.find(s => s.id === dlBtn.dataset.id);
            if (!item) return;
            const dlUrl = getDirectDownloadUrl(item.file_url);
            if (!dlUrl) return showToast('Invalid download link');
            window.open(dlUrl, '_blank', 'noopener,noreferrer');
            showToast(`Downloading ${item.subject} pack... ⬇️`);
            await bumpDownloadCount(item);
            return;
        }

        const shareBtn = e.target.closest('.share-sugg-btn');
        if (shareBtn) {
            const item = allSuggestions.find(s => s.id === shareBtn.dataset.id);
            if (!item) return;
            const link = buildShareUrl({ view: 'suggestions', subject: item.subject, semester: item.semester });
            const msg = `🔥 *CU X SPECIAL* — _Not Official, Just Essential_\n📄 *${item.title}*\n📚 ${item.stream} | ${item.subject} | ${item.semester} (${item.paper_type})\n⬇️ Download: ${link}\n💬 Join Channel: ${whatsappChannelUrl}`;
            try {
                await navigator.clipboard.writeText(msg);
                showToast('Formatted WhatsApp share message copied! 🔗');
            } catch {
                showToast('Copy link from address bar');
            }
        }
    });

    on($('closePreviewBtn'), 'click', () => {
        if (previewModal) previewModal.classList.add('hidden');
        if (previewFrame) previewFrame.src = '';
    });
    on(previewModal, 'click', (e) => {
        if (e.target === previewModal) {
            previewModal.classList.add('hidden');
            if (previewFrame) previewFrame.src = '';
        }
    });

    // ---------- LAST-NIGHT RAPID-FIRE MODE ----------
    function renderRapidCard() {
        stopSpeech();
        const item = rapidList[rapidIndex];
        if (!item) return;

        if ($('rapidCounter')) $('rapidCounter').textContent = `${rapidIndex + 1} / ${rapidList.length}`;
        if ($('rapidMeta')) {
            $('rapidMeta').innerHTML = `
                <span class="badge badge-stream">${escapeHtml(item.stream || '')}</span>
                <span class="badge badge-subject">${escapeHtml(item.subject)}</span>
                <span class="badge badge-paper">${escapeHtml(item.semester || '')} • ${escapeHtml(item.paper_type || '')}</span>
                ${item.priority === 'sure_shot' ? '<span class="badge badge-sureshot">🔥 Sure-Shot</span>' : '<span class="badge badge-important">★ Important</span>'}
                ${item.marks ? `<span class="badge badge-tag">${escapeHtml(item.marks)}</span>` : ''}
            `;
        }
        if ($('rapidQuestion')) $('rapidQuestion').textContent = item.question;
        if ($('rapidAnswer')) $('rapidAnswer').textContent = item.answer;
        if ($('rapidAnswerWrap')) $('rapidAnswerWrap').classList.add('hidden');
        if ($('rapidFlipBtn')) $('rapidFlipBtn').textContent = '👁️ Reveal Answer';

        const imgEl = $('rapidImage');
        const safeImg = sanitizeUrl(item.image_url, true);
        if (imgEl) {
            if (safeImg) {
                imgEl.src = safeImg;
                imgEl.classList.remove('hidden');
            } else {
                imgEl.src = '';
                imgEl.classList.add('hidden');
            }
        }
        renderMathSafely($('rapidModal'));
    }

    on($('openRapidFireBtn'), 'click', () => {
        const current = getFilteredQuestions();
        const sureShots = current.filter(q => q.priority === 'sure_shot' || q.is_important);
        rapidList = sureShots.length > 0 ? sureShots : current;
        if (rapidList.length === 0) return showToast('No questions available for Rapid-Fire under current filters');
        rapidIndex = 0;
        renderRapidCard();
        if ($('rapidModal')) $('rapidModal').classList.remove('hidden');
    });

    on($('closeRapidBtn'), 'click', () => {
        stopSpeech();
        if ($('rapidModal')) $('rapidModal').classList.add('hidden');
    });

    on($('rapidFlipBtn'), 'click', () => {
        const wrap = $('rapidAnswerWrap');
        if (!wrap) return;
        const hidden = wrap.classList.toggle('hidden');
        if ($('rapidFlipBtn')) $('rapidFlipBtn').textContent = hidden ? '👁️ Reveal Answer' : '🙈 Hide Answer';
    });

    on($('rapidPrevBtn'), 'click', () => {
        if (rapidList.length === 0) return;
        rapidIndex = (rapidIndex - 1 + rapidList.length) % rapidList.length;
        renderRapidCard();
    });

    on($('rapidNextBtn'), 'click', () => {
        if (rapidList.length === 0) return;
        rapidIndex = (rapidIndex + 1) % rapidList.length;
        renderRapidCard();
    });

    on($('rapidSpeakBtn'), 'click', () => {
        const item = rapidList[rapidIndex];
        if (item) speakText(`${item.question}. ${item.answer}`, `rapid-${item.id}`, $('rapidSpeakBtn'));
    });

    document.addEventListener('keydown', (e) => {
        const modal = $('rapidModal');
        if (!modal || modal.classList.contains('hidden')) return;
        if (e.key === 'ArrowRight') $('rapidNextBtn')?.click();
        else if (e.key === 'ArrowLeft') $('rapidPrevBtn')?.click();
        else if (e.key === ' ') { e.preventDefault(); $('rapidFlipBtn')?.click(); }
        else if (e.key === 'Escape') $('closeRapidBtn')?.click();
    });

    // ---------- AUTO MOCK EXAM GENERATOR ----------
    function stopMockTimer() {
        clearInterval(mockTimerId);
        mockTimerId = null;
    }

    on($('openMockExamBtn'), 'click', () => {
        if ($('mockSubject') && subjectFilter?.value) $('mockSubject').value = subjectFilter.value;
        if ($('mockSemester') && semesterFilter?.value) $('mockSemester').value = semesterFilter.value;
        if ($('mockSetupView')) $('mockSetupView').classList.remove('hidden');
        if ($('mockPaperView')) $('mockPaperView').classList.add('hidden');
        if ($('mockTimer')) $('mockTimer').classList.add('hidden');
        if ($('mockModal')) $('mockModal').classList.remove('hidden');
    });

    on($('closeMockBtn'), 'click', () => {
        stopMockTimer();
        if ($('mockModal')) $('mockModal').classList.add('hidden');
    });

    on($('mockResetBtn'), 'click', () => {
        stopMockTimer();
        if ($('mockPaperView')) $('mockPaperView').classList.add('hidden');
        if ($('mockSetupView')) $('mockSetupView').classList.remove('hidden');
        if ($('mockTimer')) $('mockTimer').classList.add('hidden');
    });

    on($('generateMockBtn'), 'click', () => {
        const sub = $('mockSubject')?.value || '';
        const sem = $('mockSemester')?.value || '';
        const count = parseInt($('mockCount')?.value || '8', 10);
        const mins = parseInt($('mockDuration')?.value || '30', 10);

        const pool = allQuestions.filter(q => (!sub || q.subject === sub) && (!sem || q.semester === sem));
        if (pool.length === 0) return showToast('No questions found for that Subject/Semester');

        // Shuffle pool (Fisher-Yates)
        const shuffled = [...pool];
        for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        const picked = shuffled.slice(0, Math.min(count, shuffled.length));

        if ($('mockPaperTitle')) {
            $('mockPaperTitle').textContent = `CU X SPECIAL Mock Paper — ${sub || 'All Subjects'} (${sem || 'All Semesters'})`;
        }
        if ($('mockQuestionsList')) {
            $('mockQuestionsList').innerHTML = picked.map((q, idx) => `
                <div class="mock-q-item">
                    <div class="qa-meta">
                        <span class="badge badge-subject">${escapeHtml(q.subject)}</span>
                        <span class="badge badge-chapter">${escapeHtml(q.chapter)}</span>
                        ${q.marks ? `<span class="badge badge-tag">${escapeHtml(q.marks)}</span>` : ''}
                    </div>
                    <div class="qa-question" style="font-size:1.02rem; margin-bottom:10px;"><span class="q-num">Q${idx + 1}.</span>${escapeHtml(q.question)}</div>
                    <button class="btn btn-sm mock-reveal-btn" data-idx="${idx}">👁️ Check Model Answer</button>
                    <div class="qa-answer-box hidden" id="mock-ans-${idx}" style="margin-top:10px;">
                        <div class="qa-answer-text">${escapeHtml(q.answer)}</div>
                    </div>
                </div>`).join('');
            renderMathSafely($('mockQuestionsList'));
        }

        if ($('mockSetupView')) $('mockSetupView').classList.add('hidden');
        if ($('mockPaperView')) $('mockPaperView').classList.remove('hidden');

        // Start Countdown Timer
        let remaining = mins * 60;
        const timerEl = $('mockTimer');
        if (timerEl) timerEl.classList.remove('hidden');

        function tick() {
            const m = String(Math.floor(remaining / 60)).padStart(2, '0');
            const s = String(remaining % 60).padStart(2, '0');
            if (timerEl) timerEl.textContent = `⏱️ ${m}:${s}`;
            if (remaining <= 0) {
                stopMockTimer();
                showToast('⏰ Time is up! Check your model answers now.');
            }
            remaining--;
        }
        stopMockTimer();
        tick();
        mockTimerId = setInterval(tick, 1000);
    });

    on($('mockQuestionsList'), 'click', (e) => {
        const btn = e.target.closest('.mock-reveal-btn');
        if (!btn) return;
        const box = $(`mock-ans-${btn.dataset.idx}`);
        if (!box) return;
        const hidden = box.classList.toggle('hidden');
        btn.textContent = hidden ? '👁️ Check Model Answer' : '🙈 Hide Model Answer';
    });

    // ---------- STUDENT REQUEST & ERROR REPORT BOX ----------
    on($('openRequestBtn'), 'click', () => {
        if ($('reqStream') && activeStream) $('reqStream').value = activeStream;
        if ($('reqSubject') && subjectFilter?.value) $('reqSubject').value = subjectFilter.value;
        if ($('reqSemester') && semesterFilter?.value) $('reqSemester').value = semesterFilter.value;
        if ($('requestModal')) $('requestModal').classList.remove('hidden');
    });

    on($('closeRequestBtn'), 'click', () => {
        if ($('requestModal')) $('requestModal').classList.add('hidden');
    });

    on($('requestForm'), 'submit', async (e) => {
        e.preventDefault();
        if (!db) return showToast('Database not connected');

        // 60-second anti-spam cooldown
        const lastSent = parseInt(localStorage.getItem('cux_last_req_ts') || '0', 10);
        if (Date.now() - lastSent < 60000) {
            return showToast('Please wait 1 minute before submitting another request');
        }

        const btn = $('reqSubmitBtn');
        if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }

        try {
            const { data, error } = await db.rpc('submit_student_request', {
                p_request_type: $('reqType')?.value || 'suggestion',
                p_stream: $('reqStream')?.value || 'B.A.',
                p_subject: $('reqSubject')?.value || '',
                p_semester: $('reqSemester')?.value || 'Sem 1',
                p_paper_type: $('reqPaperType')?.value || '',
                p_medium: $('reqMedium')?.value || 'Bengali',
                p_topic_details: $('reqDetails')?.value || ''
            });
            const res = Array.isArray(data) ? data[0] : data;
            if (error || !res || !res.success) {
                return showToast((res && res.error) || (error && error.message) || 'Could not submit request');
            }
            localStorage.setItem('cux_last_req_ts', String(Date.now()));
            if ($('requestForm')) $('requestForm').reset();
            if ($('requestModal')) $('requestModal').classList.add('hidden');
            showToast('Request sent to CU X SPECIAL Admin Inbox! 🙌');
        } catch (err) {
            showToast('Error: ' + err.message);
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = '📨 Send to Admin Inbox'; }
        }
    });

    // ---------- PDF EXPORT & FILTERS ----------
    on($('autoExportImpPdfBtn'), 'click', () => {
        const wasImp = onlyImportant;
        onlyImportant = true;
        if (onlyImportantBtn) onlyImportantBtn.classList.add('btn-gold');
        renderAll();
        if (getFilteredQuestions().length === 0) {
            onlyImportant = wasImp;
            if (onlyImportantBtn) onlyImportantBtn.classList.toggle('btn-gold', onlyImportant);
            renderAll();
            return showToast('No Important Q&As found for this filter');
        }
        window.print();
    });

    on($('printPdfBtn'), 'click', () => {
        if (activeView !== 'qa') setActiveView('qa');
        window.print();
    });

    on(searchInput, 'input', renderAll);
    on(subjectFilter, 'change', () => {
        populateChapters();
        renderDepartmentStrip();
        renderAll();
    });
    on(semesterFilter, 'change', renderAll);
    on(paperTypeFilter, 'change', renderAll);
    on(mediumFilter, 'change', renderAll);
    on(chapterFilter, 'change', renderAll);
    on(priorityFilter, 'change', renderAll);
    on(categoryFilter, 'change', renderAll);

    on(onlyImportantBtn, 'click', () => {
        onlyImportant = !onlyImportant;
        onlyImportantBtn.classList.toggle('btn-gold', onlyImportant);
        renderAll();
    });

    on(onlyBookmarkedBtn, 'click', () => {
        onlyBookmarked = !onlyBookmarked;
        onlyBookmarkedBtn.classList.toggle('btn-cyan-active', onlyBookmarked);
        renderAll();
    });

    on($('resetFiltersBtn'), 'click', () => {
        activeStream = '';
        [searchInput, subjectFilter, semesterFilter, paperTypeFilter, mediumFilter, chapterFilter, priorityFilter, categoryFilter].forEach(el => {
            if (el) el.value = '';
        });
        onlyImportant = false;
        onlyBookmarked = false;
        if (onlyImportantBtn) onlyImportantBtn.classList.remove('btn-gold');
        if (onlyBookmarkedBtn) onlyBookmarkedBtn.classList.remove('btn-cyan-active');
        syncStreamPills();
        populateSubjects();
        populateChapters();
        renderDepartmentStrip();
        window.history.replaceState({}, '', window.location.pathname);
        renderAll();
        showToast('All filters reset');
    });

    on(toggleAllAnswersBtn, 'click', () => {
        allAnswersRevealed = !allAnswersRevealed;
        if (!allAnswersRevealed) openAnswerIds.clear();
        toggleAllAnswersBtn.textContent = allAnswersRevealed ? '🙈 Hide All Answers' : '👁️ Reveal All Answers';
        renderAll();
    });

    on($('shareLinkBtn'), 'click', async () => {
        const url = buildShareUrl();
        try {
            await navigator.clipboard.writeText(url);
            showToast('Filtered link copied! 🔗');
        } catch {
            window.history.replaceState({}, '', url);
            showToast('URL updated in address bar');
        }
    });

    // ---------- LOAD ALL PORTAL DATA ----------
    async function loadPortalData() {
        if (supabaseInitError || !db) {
            if (qaListEl) qaListEl.innerHTML = `<div class="empty-state">⚠️ ${escapeHtml(supabaseInitError || 'Supabase not configured')}</div>`;
            return;
        }

        try {
            const [qRes, sRes, dRes, nRes, setRes, cdRes, patRes] = await Promise.all([
                db.from('questions').select('*').eq('is_published', true).order('is_important', { ascending: false }).order('created_at', { ascending: false }),
                db.from('suggestions').select('*').eq('is_published', true).order('is_featured', { ascending: false }).order('created_at', { ascending: false }),
                db.from('departments').select('*').order('stream').order('name'),
                db.from('notices').select('*').eq('is_active', true).order('created_at', { ascending: false }).limit(1),
                db.from('site_settings').select('*'),
                db.from('exam_countdowns').select('*').eq('is_active', true).order('exam_date', { ascending: true }),
                db.from('exam_patterns').select('*')
            ]);

            if (qRes.error) {
                if (qaListEl) qaListEl.innerHTML = `<div class="empty-state">Error loading data: ${escapeHtml(qRes.error.message)}</div>`;
                return;
            }

            allQuestions = qRes.data || [];
            allSuggestions = sRes.data || [];
            allDepartments = dRes.data || [];
            allCountdowns = cdRes.data || [];
            allPatterns = patRes.data || [];

            // WhatsApp channel URL from DB settings (with default fallback)
            const waRow = (setRes.data || []).find(r => r.key === 'whatsapp_channel_url');
            applyWhatsAppLinks(waRow?.value || DEFAULT_WHATSAPP_CHANNEL);

            // Live Notice Bar
            if (nRes.data && nRes.data.length > 0 && $('noticeBar') && $('noticeText')) {
                const n = nRes.data[0];
                const safeLink = sanitizeUrl(n.link_url);
                $('noticeText').innerHTML =
                    escapeHtml(n.message) +
                    (safeLink ? `<a class="notice-link" href="${escapeHtml(safeLink)}" target="_blank" rel="noopener noreferrer">Open Link →</a>` : '');
                $('noticeBar').classList.remove('hidden');
            }

            const initial = readInitialParams();
            syncStreamPills();
            populateSubjects(initial.subject);
            populateChapters(initial.chapter);
            renderDepartmentStrip();
            renderTrendingStrip();
            startCountdownLoop();
            setActiveView(activeView);
        } catch (err) {
            if (qaListEl) qaListEl.innerHTML = `<div class="empty-state">Network error: ${escapeHtml(err.message)}</div>`;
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
    let whatsappChannelUrl = DEFAULT_WHATSAPP_CHANNEL;

    let allItems = [];
    let allSuggestions = [];
    let allDepartments = [];
    let allNotices = [];
    let allCountdowns = [];
    let allPatterns = [];
    let allRequests = [];
    let allAdminUsers = [];
    const selectedQaIds = new Set();

    const loginView = $('loginView');
    const dashboardView = $('dashboardView');
    const loginError = $('loginError');
    const adminQaList = $('adminQaList');
    const adminSuggList = $('adminSuggList');
    const adminDeptList = $('adminDeptList');
    const adminNoticeList = $('adminNoticeList');
    const adminCountdownList = $('adminCountdownList');
    const adminPatternList = $('adminPatternList');
    const adminReqList = $('adminReqList');
    const adminUsersList = $('adminUsersList');
    const imageUrlInput = $('imageUrl');
    const imagePreview = $('imagePreview');

    function showLoginError(msg) {
        if (!loginError) return;
        loginError.textContent = msg;
        loginError.classList.remove('hidden');
    }
    function hideLoginError() {
        if (loginError) loginError.classList.add('hidden');
    }
    function showLogin() {
        if (dashboardView) dashboardView.classList.add('hidden');
        if (loginView) loginView.classList.remove('hidden');
    }

    // ---------- LOGIN & SESSION ----------
    on($('loginForm'), 'submit', async (e) => {
        e.preventDefault();
        hideLoginError();

        if (supabaseInitError || !db) {
            return showLoginError(supabaseInitError || 'Supabase client is not configured in script.js.');
        }

        const username = ($('loginUsername')?.value || '').trim();
        const password = $('loginPassword')?.value || '';
        if (!username || !password) return showLoginError('Please enter both username and password.');

        const btn = $('loginBtn');
        if (btn) { btn.disabled = true; btn.textContent = 'Verifying...'; }

        try {
            const { data, error } = await db.rpc('admin_login', { p_username: username, p_password: password });
            if (error) return showLoginError(`Login Error: ${error.message}`);

            const result = Array.isArray(data) ? data[0] : data;
            if (!result || !result.success || !result.token) {
                return showLoginError((result && result.error) || 'Invalid username or password.');
            }

            adminToken = result.token;
            localStorage.setItem(TOKEN_KEY, adminToken);
            if ($('loginPassword')) $('loginPassword').value = '';
            showToast('Welcome to CU X SPECIAL Admin! 🚀');
            await checkSession();
        } catch (err) {
            showLoginError(`Connection Error: ${err.message}`);
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = '🔐 Enter Studio'; }
        }
    });

    on($('logoutBtn'), 'click', async () => {
        try {
            if (adminToken && db) await db.rpc('admin_logout', { p_token: adminToken });
        } catch (err) { console.error(err); }
        localStorage.removeItem(TOKEN_KEY);
        adminToken = '';
        currentAdmin = null;
        showLogin();
        showToast('Signed out safely');
    });

    async function checkSession() {
        if (supabaseInitError || !db) {
            showLoginError(supabaseInitError || 'Configure Supabase credentials in script.js.');
            return showLogin();
        }
        if (!adminToken) return showLogin();

        try {
            const { data, error } = await db.rpc('admin_verify_session', { p_token: adminToken });
            const result = Array.isArray(data) ? data[0] : data;
            if (error || !result || !result.valid) {
                localStorage.removeItem(TOKEN_KEY);
                adminToken = '';
                return showLogin();
            }

            currentAdmin = result;
            if ($('adminBadge')) {
                $('adminBadge').textContent = `@${result.username}${result.role === 'super_admin' ? ' ★' : ''}`;
            }
            if ($('coAdminPanel')) {
                $('coAdminPanel').classList.toggle('hidden', result.role !== 'super_admin');
            }
            if (loginView) loginView.classList.add('hidden');
            if (dashboardView) dashboardView.classList.remove('hidden');
            await fetchAllAdminData();
        } catch (err) {
            showLoginError(`Session error: ${err.message}`);
            showLogin();
        }
    }

    // ---------- STUDIO TABS ----------
    const ALL_ADMIN_TABS = ['qaTab', 'suggTab', 'inboxTab', 'metaTab', 'analyticsTab', 'securityTab'];
    document.querySelectorAll('.admin-tab').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.admin-tab').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            ALL_ADMIN_TABS.forEach(id => {
                const el = $(id);
                if (el) el.classList.toggle('hidden', id !== btn.dataset.tab);
            });
            if (btn.dataset.tab === 'analyticsTab') loadAnalytics();
        });
    });

    on($('priority'), 'change', (e) => {
        if ((e.target.value === 'sure_shot' || e.target.value === 'high') && $('isImportant')) {
            $('isImportant').checked = true;
        }
    });

    // ---------- DIAGRAM IMAGE COMPRESSION ----------
    function updateImagePreview(src) {
        if (!imagePreview) return;
        const safe = sanitizeUrl(src, true);
        if (safe) {
            imagePreview.src = safe;
            imagePreview.classList.remove('hidden');
        } else {
            imagePreview.src = '';
            imagePreview.classList.add('hidden');
        }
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
                showToast('Diagram compressed & attached 🖼️');
            };
            img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
    });

    // ---------- FETCH ALL ADMIN DATA ----------
    async function fetchAllAdminData() {
        try {
            const [qRes, sRes, dRes, nRes, cdRes, patRes, reqRes, setRes, usrRes] = await Promise.all([
                db.rpc('admin_list_questions', { p_token: adminToken }),
                db.rpc('admin_list_suggestions', { p_token: adminToken }),
                db.from('departments').select('*').order('stream').order('name'),
                db.rpc('admin_list_notices', { p_token: adminToken }),
                db.rpc('admin_list_countdowns', { p_token: adminToken }),
                db.from('exam_patterns').select('*').order('subject'),
                db.rpc('admin_list_requests', { p_token: adminToken }),
                db.from('site_settings').select('*'),
                db.rpc('admin_list_users', { p_token: adminToken })
            ]);

            if (qRes.error && qRes.error.message.includes('Unauthorized')) {
                localStorage.removeItem(TOKEN_KEY);
                adminToken = '';
                return showLogin();
            }

            allItems = qRes.data || [];
            allSuggestions = sRes.data || [];
            allDepartments = dRes.data || [];
            allNotices = nRes.data || [];
            allCountdowns = cdRes.data || [];
            allPatterns = patRes.data || [];
            allRequests = reqRes.data || [];
            allAdminUsers = usrRes.data || [];

            const waRow = (setRes.data || []).find(r => r.key === 'whatsapp_channel_url');
            whatsappChannelUrl = waRow?.value || DEFAULT_WHATSAPP_CHANNEL;
            if ($('waChannelInput')) $('waChannelInput').value = whatsappChannelUrl;

            const pendingCount = allRequests.filter(r => r.status === 'pending').length;
            if ($('pendingReqBadge')) {
                $('pendingReqBadge').textContent = pendingCount;
                $('pendingReqBadge').classList.toggle('hidden', pendingCount === 0);
            }

            updateSuggestionsDatalist();
            renderAdminQaList();
            renderAdminSuggList();
            renderAdminInbox();
            renderAdminMetaLists();
            renderAdminUsers();
        } catch (err) {
            showToast('Failed to load admin data: ' + err.message);
        }
    }

    function updateSuggestionsDatalist() {
        const subjects = [...new Set([...allDepartments.map(d => d.name), ...allItems.map(i => i.subject), ...allSuggestions.map(s => s.subject)])].sort();
        const chapters = [...new Set(allItems.map(i => i.chapter))].sort();
        if ($('subjectSuggestions')) $('subjectSuggestions').innerHTML = subjects.map(s => `<option value="${escapeHtml(s)}"></option>`).join('');
        if ($('chapterSuggestions')) $('chapterSuggestions').innerHTML = chapters.map(c => `<option value="${escapeHtml(c)}"></option>`).join('');
    }

    // ---------- WHATSAPP POST GENERATOR HELPER ----------
    async function copyWhatsAppPost(type, item) {
        const base = `${window.location.origin}${window.location.pathname.replace(/admin\.html.*$/i, 'index.html')}`;
        const params = new URLSearchParams();
        if (type === 'suggestion') params.set('view', 'suggestions');
        if (item.subject) params.set('subject', item.subject);
        if (item.semester) params.set('semester', item.semester);
        const directLink = `${base}?${params.toString()}`;

        const postText =
            type === 'suggestion'
                ? `🔥 *NEW SUGGESTION PDF LIVE — CU X SPECIAL*\n_Not Official, Just Essential_\n\n📄 *${item.title}*\n🎓 ${item.stream} | 📚 ${item.subject}\n🗓️ ${item.semester} • ${item.paper_type} (${item.medium})\n\n⬇️ *Download Free:* ${directLink}\n💬 *Follow WhatsApp Channel:* ${whatsappChannelUrl}`
                : `✨ *NEW IMPORTANT Q&A ADDED — CU X SPECIAL*\n_Not Official, Just Essential_\n\n📚 *${item.subject}* (${item.semester} • ${item.paper_type})\n📑 Unit: ${item.chapter}\n❓ ${item.question.slice(0, 140)}${item.question.length > 140 ? '...' : ''}\n\n📖 *Read Full Answer:* ${directLink}\n💬 *Follow WhatsApp Channel:* ${whatsappChannelUrl}`;

        try {
            await navigator.clipboard.writeText(postText);
            showToast('WhatsApp Group Post copied! 📣');
        } catch {
            showToast('Clipboard blocked by browser');
        }
    }

    // ---------- TAB 1: Q&A MANAGER + BULK ACTIONS ----------
    function syncBulkBar() {
        if ($('bulkSelectedCount')) $('bulkSelectedCount').textContent = `${selectedQaIds.size} selected`;
        if ($('bulkBar')) $('bulkBar').classList.toggle('hidden', selectedQaIds.size === 0);
    }

    function renderAdminQaList() {
        if ($('admTotal')) $('admTotal').textContent = allItems.length;
        if ($('admImp')) $('admImp').textContent = allItems.filter(i => i.is_important).length;
        if ($('admPub')) $('admPub').textContent = allItems.filter(i => i.is_published).length;
        if ($('admDraft')) $('admDraft').textContent = allItems.filter(i => !i.is_published).length;
        if (!adminQaList) return;

        const query = ($('adminSearch')?.value || '').trim().toLowerCase();
        const mode = $('adminFilter')?.value || 'all';

        const filtered = allItems.filter(item => {
            if (mode === 'important' && !item.is_important) return false;
            if (mode === 'sure_shot' && item.priority !== 'sure_shot') return false;
            if (mode === 'draft' && item.is_published) return false;
            if (query) {
                const hay = `${item.stream || ''} ${item.subject} ${item.semester || ''} ${item.paper_type || ''} ${item.chapter} ${item.question} ${item.answer}`.toLowerCase();
                if (!hay.includes(query)) return false;
            }
            return true;
        });

        if (filtered.length === 0) {
            adminQaList.innerHTML = '<p style="color:var(--muted); text-align:center; padding:30px;">No matching Q&As.</p>';
            return;
        }

        adminQaList.innerHTML = filtered.map(item => `
            <div class="admin-qa-item ${item.is_important ? 'important-row' : ''}">
                <div style="display:flex; align-items:flex-start; gap:10px;">
                    <input type="checkbox" class="qa-bulk-cb" data-id="${item.id}" ${selectedQaIds.has(item.id) ? 'checked' : ''} style="width:17px; height:17px; margin-top:3px; accent-color:var(--cyan-bright); cursor:pointer;" />
                    <div style="flex:1; min-width:0;">
                        <div class="tags">
                            ${item.stream ? `<span class="tag">${escapeHtml(item.stream)}</span>` : ''}
                            <span class="tag tag-sub">${escapeHtml(item.subject)}</span>
                            ${item.semester ? `<span class="tag tag-green">${escapeHtml(item.semester)} • ${escapeHtml(item.paper_type || '')}</span>` : ''}
                            <span class="tag tag-chap">${escapeHtml(item.chapter)}</span>
                            ${item.medium ? `<span class="tag">${escapeHtml(item.medium)}</span>` : ''}
                            ${item.priority === 'sure_shot' ? '<span class="tag tag-sureshot">🔥 Sure-Shot</span>' : ''}
                            ${item.priority === 'high' ? '<span class="tag tag-high">⚡ High</span>' : ''}
                            ${!item.is_published ? '<span class="tag tag-draft">DRAFT</span>' : ''}
                        </div>
                        <div class="q-preview">${escapeHtml(item.question)}</div>
                        <div class="a-preview">${escapeHtml(item.answer)}</div>
                        <div class="item-actions">
                            <button class="btn btn-sm ${item.is_important ? 'btn-gold' : ''} toggle-imp-btn" data-id="${item.id}" data-val="${item.is_important}">
                                ${item.is_important ? '★ Important' : '☆ Mark Important'}
                            </button>
                            <button class="btn btn-sm ${item.is_published ? 'btn-green' : ''} toggle-pub-btn" data-id="${item.id}" data-val="${item.is_published}">
                                ${item.is_published ? '🌐 Published' : '📝 Draft'}
                            </button>
                            <button class="btn btn-sm wa-post-qa-btn" data-id="${item.id}" title="Copy WhatsApp Announcement">📣 WA Post</button>
                            <button class="btn btn-sm edit-btn" data-id="${item.id}">✏️ Edit</button>
                            <button class="btn btn-sm btn-danger delete-btn" data-id="${item.id}">🗑️ Delete</button>
                        </div>
                    </div>
                </div>
            </div>`).join('');

        syncBulkBar();
    }

    on($('bulkSelectAll'), 'change', (e) => {
        selectedQaIds.clear();
        if (e.target.checked) {
            document.querySelectorAll('.qa-bulk-cb').forEach(cb => {
                cb.checked = true;
                selectedQaIds.add(cb.dataset.id);
            });
        } else {
            document.querySelectorAll('.qa-bulk-cb').forEach(cb => (cb.checked = false));
        }
        syncBulkBar();
    });

    on($('bulkApplyBtn'), 'click', async () => {
        const action = $('bulkActionSelect')?.value;
        if (!action || selectedQaIds.size === 0) return showToast('Select questions and a bulk action');
        if (action === 'delete' && !confirm(`Permanently delete ${selectedQaIds.size} selected Q&As?`)) return;

        const { data, error } = await db.rpc('admin_bulk_action_questions', {
            p_token: adminToken,
            p_ids: [...selectedQaIds],
            p_action: action
        });
        if (error) return showToast('Bulk action failed: ' + error.message);
        selectedQaIds.clear();
        if ($('bulkSelectAll')) $('bulkSelectAll').checked = false;
        showToast(`Updated ${data} Q&A(s) successfully!`);
        await fetchAllAdminData();
    });

    function resetQaForm() {
        if ($('qaForm')) $('qaForm').reset();
        if ($('editId')) $('editId').value = '';
        if ($('isPublished')) $('isPublished').checked = true;
        if ($('formHeading')) $('formHeading').textContent = '✨ Upload New Q&A';
        if ($('cancelEditBtn')) $('cancelEditBtn').classList.add('hidden');
        updateImagePreview('');
    }
    on($('cancelEditBtn'), 'click', resetQaForm);

    on($('qaForm'), 'submit', async (e) => {
        e.preventDefault();
        const btn = $('saveBtn');
        if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }

        try {
            const editId = $('editId')?.value || null;
            const { error } = await db.rpc('admin_save_question', {
                p_token: adminToken,
                p_id: editId,
                p_stream: $('stream')?.value || 'B.A.',
                p_subject: $('subject')?.value || '',
                p_semester: $('semester')?.value || 'Sem 1',
                p_paper_type: $('paperType')?.value || 'Major (DSCC)',
                p_paper_code: $('paperCode')?.value || '',
                p_medium: $('medium')?.value || 'Bengali',
                p_chapter: $('chapter')?.value || '',
                p_question: $('question')?.value || '',
                p_answer: $('answer')?.value || '',
                p_marks: $('marks')?.value || '',
                p_pyq_year: $('pyqYear')?.value || '',
                p_priority: $('priority')?.value || 'normal',
                p_is_important: Boolean($('isImportant')?.checked),
                p_is_published: $('isPublished') ? $('isPublished').checked : true,
                p_image_url: imageUrlInput?.value || ''
            });
            if (error) return showToast('Save failed: ' + error.message);
            showToast(editId ? 'Q&A updated! ✨' : 'Q&A uploaded! 🚀');
            resetQaForm();
            await fetchAllAdminData();
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = '💾 Save Q&A'; }
        }
    });

    on(adminQaList, 'change', (e) => {
        const cb = e.target.closest('.qa-bulk-cb');
        if (!cb) return;
        if (cb.checked) selectedQaIds.add(cb.dataset.id);
        else selectedQaIds.delete(cb.dataset.id);
        syncBulkBar();
    });

    on(adminQaList, 'click', async (e) => {
        const waBtn = e.target.closest('.wa-post-qa-btn');
        if (waBtn) {
            const item = allItems.find(i => i.id === waBtn.dataset.id);
            if (item) return copyWhatsAppPost('qa', item);
        }

        const impBtn = e.target.closest('.toggle-imp-btn');
        if (impBtn) {
            const nextVal = impBtn.dataset.val !== 'true';
            const { error } = await db.rpc('admin_toggle_question', { p_token: adminToken, p_id: impBtn.dataset.id, p_field: 'is_important', p_value: nextVal });
            if (error) return showToast('Error: ' + error.message);
            showToast(nextVal ? 'Marked Important ★' : 'Removed Important mark');
            return fetchAllAdminData();
        }

        const pubBtn = e.target.closest('.toggle-pub-btn');
        if (pubBtn) {
            const nextVal = pubBtn.dataset.val !== 'true';
            const { error } = await db.rpc('admin_toggle_question', { p_token: adminToken, p_id: pubBtn.dataset.id, p_field: 'is_published', p_value: nextVal });
            if (error) return showToast('Error: ' + error.message);
            showToast(nextVal ? 'Published 🌐' : 'Moved to Drafts');
            return fetchAllAdminData();
        }

        const editBtn = e.target.closest('.edit-btn');
        if (editBtn) {
            const item = allItems.find(i => i.id === editBtn.dataset.id);
            if (!item) return;
            if ($('editId')) $('editId').value = item.id;
            if ($('stream')) $('stream').value = item.stream || 'B.A.';
            if ($('subject')) $('subject').value = item.subject;
            if ($('semester')) $('semester').value = item.semester || 'Sem 1';
            if ($('paperType')) $('paperType').value = item.paper_type || 'Major (DSCC)';
            if ($('paperCode')) $('paperCode').value = item.paper_code || '';
            if ($('medium')) $('medium').value = item.medium || 'Bengali';
            if ($('chapter')) $('chapter').value = item.chapter;
            if ($('marks')) $('marks').value = item.marks || '';
            if ($('pyqYear')) $('pyqYear').value = item.pyq_year || '';
            if ($('priority')) $('priority').value = item.priority || 'normal';
            if ($('question')) $('question').value = item.question;
            if ($('answer')) $('answer').value = item.answer;
            if (imageUrlInput) imageUrlInput.value = item.image_url || '';
            updateImagePreview(item.image_url || '');
            if ($('isImportant')) $('isImportant').checked = !!item.is_important;
            if ($('isPublished')) $('isPublished').checked = !!item.is_published;
            if ($('formHeading')) $('formHeading').textContent = '✏️ Editing Q&A';
            if ($('cancelEditBtn')) $('cancelEditBtn').classList.remove('hidden');
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
        }

        const delBtn = e.target.closest('.delete-btn');
        if (delBtn) {
            if (!confirm('Delete this Q&A permanently?')) return;
            const { error } = await db.rpc('admin_delete_question', { p_token: adminToken, p_id: delBtn.dataset.id });
            if (error) return showToast('Delete failed: ' + error.message);
            selectedQaIds.delete(delBtn.dataset.id);
            showToast('Q&A deleted 🗑️');
            return fetchAllAdminData();
        }
    });

    on($('adminSearch'), 'input', renderAdminQaList);
    on($('adminFilter'), 'change', renderAdminQaList);

    // ---------- TAB 2: SUGGESTION DOWNLOADS + DIRECT PDF UPLOAD ----------
    on($('suggPdfFileInput'), 'change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const statusEl = $('suggUploadStatus');

        if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
            e.target.value = '';
            return showToast('Only PDF files are allowed');
        }
        if (file.size > 15 * 1024 * 1024) {
            e.target.value = '';
            return showToast('PDF exceeds 15 MB limit');
        }

        if (statusEl) statusEl.textContent = '⏳ Uploading PDF to Supabase Storage...';

        try {
            const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
            const path = `packs/${Date.now()}-${safeName}`;
            const { error: uploadErr } = await db.storage
                .from('suggestions-pdfs')
                .upload(path, file, { contentType: 'application/pdf', upsert: false });

            if (uploadErr) throw uploadErr;

            const { data: pubData } = db.storage.from('suggestions-pdfs').getPublicUrl(path);
            if ($('suggFileUrl') && pubData?.publicUrl) {
                $('suggFileUrl').value = pubData.publicUrl;
            }
            if (statusEl) statusEl.textContent = `✅ Uploaded: ${file.name}`;
            showToast('PDF uploaded & link filled automatically! ☁️');
        } catch (err) {
            if (statusEl) statusEl.textContent = `❌ Upload failed: ${err.message}`;
            showToast('PDF upload failed: ' + err.message);
        }
    });

    function renderAdminSuggList() {
        const totalDls = allSuggestions.reduce((acc, s) => acc + (s.download_count || 0), 0);
        if ($('admSuggTotal')) $('admSuggTotal').textContent = allSuggestions.length;
        if ($('admSuggFeat')) $('admSuggFeat').textContent = allSuggestions.filter(s => s.is_featured).length;
        if ($('admSuggDls')) $('admSuggDls').textContent = totalDls;
        if ($('admSuggDraft')) $('admSuggDraft').textContent = allSuggestions.filter(s => !s.is_published).length;
        if (!adminSuggList) return;

        const q = ($('suggAdminSearch')?.value || '').trim().toLowerCase();
        const filtered = allSuggestions.filter(s => !q || `${s.title} ${s.subject} ${s.stream} ${s.semester} ${s.category}`.toLowerCase().includes(q));

        if (filtered.length === 0) {
            adminSuggList.innerHTML = '<p style="color:var(--muted); text-align:center; padding:30px;">No suggestion packs uploaded yet.</p>';
            return;
        }

        adminSuggList.innerHTML = filtered.map(s => `
            <div class="admin-qa-item ${s.is_featured ? 'important-row' : ''}">
                <div class="tags">
                    <span class="tag">${escapeHtml(s.stream)}</span>
                    <span class="tag tag-sub">${escapeHtml(s.subject)}</span>
                    <span class="tag tag-green">${escapeHtml(s.semester)} • ${escapeHtml(s.paper_type)}</span>
                    <span class="tag tag-chap">${escapeHtml(s.category)}</span>
                    <span class="tag">⬇️ ${s.download_count || 0}</span>
                    ${!s.is_published ? '<span class="tag tag-draft">DRAFT</span>' : ''}
                </div>
                <div class="q-preview">${escapeHtml(s.title)}</div>
                ${s.description ? `<div class="a-preview">${escapeHtml(s.description)}</div>` : ''}
                <div class="item-actions">
                    <button class="btn btn-sm ${s.is_featured ? 'btn-gold' : ''} sugg-feat-btn" data-id="${s.id}" data-val="${s.is_featured}">
                        ${s.is_featured ? '⭐ Featured' : '☆ Feature'}
                    </button>
                    <button class="btn btn-sm ${s.is_published ? 'btn-green' : ''} sugg-pub-btn" data-id="${s.id}" data-val="${s.is_published}">
                        ${s.is_published ? '🌐 Published' : '📝 Draft'}
                    </button>
                    <button class="btn btn-sm wa-post-sugg-btn" data-id="${s.id}">📣 WA Post</button>
                    <button class="btn btn-sm sugg-edit-btn" data-id="${s.id}">✏️ Edit</button>
                    <button class="btn btn-sm btn-danger sugg-del-btn" data-id="${s.id}">🗑️ Delete</button>
                </div>
            </div>`).join('');
    }

    function resetSuggForm() {
        if ($('suggForm')) $('suggForm').reset();
        if ($('suggEditId')) $('suggEditId').value = '';
        if ($('suggYear')) $('suggYear').value = '2026';
        if ($('suggPublished')) $('suggPublished').checked = true;
        if ($('suggUploadStatus')) $('suggUploadStatus').textContent = '';
        if ($('suggFormHeading')) $('suggFormHeading').textContent = '📥 Add Subject Suggestion PDF';
        if ($('suggCancelBtn')) $('suggCancelBtn').classList.add('hidden');
    }
    on($('suggCancelBtn'), 'click', resetSuggForm);

    on($('suggForm'), 'submit', async (e) => {
        e.preventDefault();
        const btn = $('suggSaveBtn');
        if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }

        try {
            const editId = $('suggEditId')?.value || null;
            const { error } = await db.rpc('admin_save_suggestion', {
                p_token: adminToken,
                p_id: editId,
                p_title: $('suggTitle')?.value || '',
                p_stream: $('suggStream')?.value || 'B.A.',
                p_subject: $('suggSubject')?.value || '',
                p_semester: $('suggSemester')?.value || 'Sem 1',
                p_paper_type: $('suggPaperType')?.value || 'Major (DSCC)',
                p_category: $('suggCategory')?.value || 'Last-Minute Suggestion',
                p_medium: $('suggMedium')?.value || 'Bengali',
                p_exam_year: $('suggYear')?.value || '2026',
                p_file_url: $('suggFileUrl')?.value || '',
                p_description: $('suggDesc')?.value || '',
                p_is_featured: Boolean($('suggFeatured')?.checked),
                p_is_published: $('suggPublished') ? $('suggPublished').checked : true
            });
            if (error) return showToast('Save failed: ' + error.message);
            showToast(editId ? 'Suggestion updated! ✨' : 'Suggestion Pack Published! 📥');
            resetSuggForm();
            await fetchAllAdminData();
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = '💾 Save Suggestion Pack'; }
        }
    });

    on(adminSuggList, 'click', async (e) => {
        const waBtn = e.target.closest('.wa-post-sugg-btn');
        if (waBtn) {
            const s = allSuggestions.find(x => x.id === waBtn.dataset.id);
            if (s) return copyWhatsAppPost('suggestion', s);
        }

        const featBtn = e.target.closest('.sugg-feat-btn');
        if (featBtn) {
            const nextVal = featBtn.dataset.val !== 'true';
            const { error } = await db.rpc('admin_toggle_suggestion', { p_token: adminToken, p_id: featBtn.dataset.id, p_field: 'is_featured', p_value: nextVal });
            if (error) return showToast('Error: ' + error.message);
            showToast(nextVal ? 'Pinned as Featured ⭐' : 'Unfeatured');
            return fetchAllAdminData();
        }

        const pubBtn = e.target.closest('.sugg-pub-btn');
        if (pubBtn) {
            const nextVal = pubBtn.dataset.val !== 'true';
            const { error } = await db.rpc('admin_toggle_suggestion', { p_token: adminToken, p_id: pubBtn.dataset.id, p_field: 'is_published', p_value: nextVal });
            if (error) return showToast('Error: ' + error.message);
            showToast(nextVal ? 'Published 🌐' : 'Moved to Drafts');
            return fetchAllAdminData();
        }

        const editBtn = e.target.closest('.sugg-edit-btn');
        if (editBtn) {
            const s = allSuggestions.find(x => x.id === editBtn.dataset.id);
            if (!s) return;
            if ($('suggEditId')) $('suggEditId').value = s.id;
            if ($('suggTitle')) $('suggTitle').value = s.title;
            if ($('suggStream')) $('suggStream').value = s.stream;
            if ($('suggSubject')) $('suggSubject').value = s.subject;
            if ($('suggSemester')) $('suggSemester').value = s.semester;
            if ($('suggPaperType')) $('suggPaperType').value = s.paper_type;
            if ($('suggCategory')) $('suggCategory').value = s.category;
            if ($('suggMedium')) $('suggMedium').value = s.medium;
            if ($('suggYear')) $('suggYear').value = s.exam_year || '2026';
            if ($('suggFileUrl')) $('suggFileUrl').value = s.file_url;
            if ($('suggDesc')) $('suggDesc').value = s.description || '';
            if ($('suggFeatured')) $('suggFeatured').checked = !!s.is_featured;
            if ($('suggPublished')) $('suggPublished').checked = !!s.is_published;
            if ($('suggFormHeading')) $('suggFormHeading').textContent = '✏️ Edit Suggestion Pack';
            if ($('suggCancelBtn')) $('suggCancelBtn').classList.remove('hidden');
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
        }

        const delBtn = e.target.closest('.sugg-del-btn');
        if (delBtn) {
            if (!confirm('Delete this Suggestion Pack permanently?')) return;
            const { error } = await db.rpc('admin_delete_suggestion', { p_token: adminToken, p_id: delBtn.dataset.id });
            if (error) return showToast('Delete failed: ' + error.message);
            showToast('Suggestion deleted 🗑️');
            return fetchAllAdminData();
        }
    });

    on($('suggAdminSearch'), 'input', renderAdminSuggList);

    // ---------- TAB 3: STUDENT REQUESTS INBOX ----------
    function renderAdminInbox() {
        if (!adminReqList) return;
        const filter = $('adminReqFilter')?.value || 'all';
        const filtered = allRequests.filter(r => filter === 'all' || r.status === filter);

        if (filtered.length === 0) {
            adminReqList.innerHTML = '<p style="color:var(--muted); text-align:center; padding:30px;">No student requests in this view.</p>';
            return;
        }

        adminReqList.innerHTML = filtered.map(r => `
            <div class="admin-qa-item ${r.status === 'pending' ? 'important-row' : ''}">
                <div class="tags">
                    <span class="tag ${r.request_type === 'error_report' ? 'tag-sureshot' : 'tag-chap'}">
                        ${r.request_type === 'error_report' ? '🛠️ Error Report' : '📥 Suggestion Request'}
                    </span>
                    <span class="tag">${escapeHtml(r.stream)}</span>
                    <span class="tag tag-sub">${escapeHtml(r.subject)}</span>
                    <span class="tag tag-green">${escapeHtml(r.semester)} ${r.paper_type ? `• ${escapeHtml(r.paper_type)}` : ''}</span>
                    <span class="tag">${escapeHtml(r.medium)}</span>
                    <span class="tag ${r.status === 'resolved' ? 'tag-green' : r.status === 'pending' ? 'tag-high' : 'tag-draft'}">${r.status.toUpperCase()}</span>
                </div>
                <div class="q-preview">${escapeHtml(r.topic_details)}</div>
                <div class="item-actions" style="margin-top:8px;">
                    ${r.status !== 'resolved' ? `<button class="btn btn-sm btn-green req-status-btn" data-id="${r.id}" data-status="resolved">✅ Mark Resolved</button>` : ''}
                    ${r.status !== 'dismissed' ? `<button class="btn btn-sm req-status-btn" data-id="${r.id}" data-status="dismissed">Dismiss</button>` : ''}
                    <button class="btn btn-sm btn-danger req-del-btn" data-id="${r.id}">🗑️ Delete</button>
                </div>
            </div>`).join('');
    }

    on($('adminReqFilter'), 'change', renderAdminInbox);

    on(adminReqList, 'click', async (e) => {
        const stBtn = e.target.closest('.req-status-btn');
        if (stBtn) {
            const { error } = await db.rpc('admin_update_request_status', {
                p_token: adminToken,
                p_id: stBtn.dataset.id,
                p_status: stBtn.dataset.status
            });
            if (error) return showToast('Error: ' + error.message);
            showToast(`Marked as ${stBtn.dataset.status}`);
            return fetchAllAdminData();
        }
        const delBtn = e.target.closest('.req-del-btn');
        if (delBtn && confirm('Delete this request?')) {
            const { error } = await db.rpc('admin_delete_request', { p_token: adminToken, p_id: delBtn.dataset.id });
            if (error) return showToast('Error: ' + error.message);
            showToast('Request deleted');
            return fetchAllAdminData();
        }
    });

    // ---------- TAB 4: DEPARTMENTS, NOTICES, COUNTDOWNS, PATTERNS, SETTINGS ----------
    function renderAdminMetaLists() {
        if ($('deptCountBadge')) $('deptCountBadge').textContent = allDepartments.length;

        if (adminNoticeList) {
            adminNoticeList.innerHTML =
                allNotices.length === 0
                    ? '<p style="color:var(--muted); padding:10px;">No notices yet.</p>'
                    : allNotices.map(n => `
                    <div class="admin-qa-item">
                        <div class="tags"><span class="tag ${n.is_active ? 'tag-green' : 'tag-draft'}">${n.is_active ? '🟢 LIVE' : 'OFF'}</span></div>
                        <div class="q-preview">${escapeHtml(n.message)}</div>
                        <div class="item-actions">
                            <button class="btn btn-sm notice-toggle-btn" data-id="${n.id}">${n.is_active ? 'Turn Off' : 'Set Live'}</button>
                            <button class="btn btn-sm btn-danger notice-del-btn" data-id="${n.id}">🗑️ Delete</button>
                        </div>
                    </div>`).join('');
        }

        if (adminDeptList) {
            adminDeptList.innerHTML = allDepartments.map(d => `
                <div class="admin-qa-item" style="display:flex; justify-content:space-between; align-items:center; gap:10px;">
                    <div>
                        <span style="font-size:1.1rem; margin-right:6px;">${escapeHtml(d.icon || '📚')}</span>
                        <strong>${escapeHtml(d.name)}</strong>
                        <span class="tag tag-sub" style="margin-left:8px;">${escapeHtml(d.stream)}</span>
                    </div>
                    <button class="btn btn-sm btn-danger dept-del-btn" data-id="${d.id}">🗑️</button>
                </div>`).join('');
        }

        if (adminCountdownList) {
            adminCountdownList.innerHTML =
                allCountdowns.length === 0
                    ? '<p style="color:var(--muted); padding:10px;">No exam countdowns set.</p>'
                    : allCountdowns.map(c => `
                    <div class="admin-qa-item" style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
                        <div>
                            <strong>⏳ ${escapeHtml(c.title)}</strong>
                            <div style="font-size:0.8rem; color:var(--muted);">${escapeHtml(c.stream)} • ${escapeHtml(c.semester)} • ${new Date(c.exam_date).toLocaleString()}</div>
                        </div>
                        <button class="btn btn-sm btn-danger cd-del-btn" data-id="${c.id}">🗑️</button>
                    </div>`).join('');
        }

        if (adminPatternList) {
            adminPatternList.innerHTML =
                allPatterns.length === 0
                    ? '<p style="color:var(--muted); padding:10px;">No marks patterns saved yet.</p>'
                    : allPatterns.map(p => `
                    <div class="admin-qa-item">
                        <div class="tags">
                            <span class="tag">${escapeHtml(p.stream)}</span>
                            <span class="tag tag-sub">${escapeHtml(p.subject)}</span>
                            <span class="tag tag-green">${escapeHtml(p.semester)} • ${escapeHtml(p.paper_type)}</span>
                            <span class="tag tag-high">${escapeHtml(p.total_marks)}</span>
                        </div>
                        <div class="a-preview" style="-webkit-line-clamp:3;">${escapeHtml(p.pattern_details)}</div>
                        <button class="btn btn-sm btn-danger pat-del-btn" data-id="${p.id}">🗑️ Delete</button>
                    </div>`).join('');
        }
    }

    on($('deptForm'), 'submit', async (e) => {
        e.preventDefault();
        const { error } = await db.rpc('admin_save_department', {
            p_token: adminToken,
            p_id: null,
            p_stream: $('deptStream')?.value || 'B.A.',
            p_name: $('deptName')?.value || '',
            p_icon: $('deptIcon')?.value || '📚'
        });
        if (error) return showToast('Error: ' + error.message);
        $('deptForm')?.reset();
        if ($('deptIcon')) $('deptIcon').value = '📚';
        showToast('Department added! 🏛️');
        await fetchAllAdminData();
    });

    on(adminDeptList, 'click', async (e) => {
        const btn = e.target.closest('.dept-del-btn');
        if (!btn || !confirm('Remove this department card?')) return;
        const { error } = await db.rpc('admin_delete_department', { p_token: adminToken, p_id: btn.dataset.id });
        if (error) return showToast('Error: ' + error.message);
        showToast('Department removed');
        await fetchAllAdminData();
    });

    on($('noticeForm'), 'submit', async (e) => {
        e.preventDefault();
        const { error } = await db.rpc('admin_save_notice', {
            p_token: adminToken,
            p_id: null,
            p_message: $('noticeMsg')?.value || '',
            p_link_url: $('noticeLink')?.value || '',
            p_is_active: $('noticeActive') ? $('noticeActive').checked : true
        });
        if (error) return showToast('Error: ' + error.message);
        $('noticeForm')?.reset();
        if ($('noticeActive')) $('noticeActive').checked = true;
        showToast('Notice published! 📢');
        await fetchAllAdminData();
    });

    on(adminNoticeList, 'click', async (e) => {
        const toggleBtn = e.target.closest('.notice-toggle-btn');
        if (toggleBtn) {
            const n = allNotices.find(x => x.id === toggleBtn.dataset.id);
            if (!n) return;
            const { error } = await db.rpc('admin_save_notice', {
                p_token: adminToken, p_id: n.id, p_message: n.message, p_link_url: n.link_url || '', p_is_active: !n.is_active
            });
            if (error) return showToast('Error: ' + error.message);
            showToast('Notice updated');
            return fetchAllAdminData();
        }
        const delBtn = e.target.closest('.notice-del-btn');
        if (delBtn && confirm('Delete this notice?')) {
            const { error } = await db.rpc('admin_delete_notice', { p_token: adminToken, p_id: delBtn.dataset.id });
            if (error) return showToast('Error: ' + error.message);
            showToast('Notice deleted');
            return fetchAllAdminData();
        }
    });

    on($('countdownForm'), 'submit', async (e) => {
        e.preventDefault();
        const rawDate = $('cdDate')?.value;
        if (!rawDate) return showToast('Pick an exam date & time');
        const { error } = await db.rpc('admin_save_countdown', {
            p_token: adminToken,
            p_id: null,
            p_title: $('cdTitle')?.value || '',
            p_stream: $('cdStream')?.value || 'All Streams',
            p_semester: $('cdSemester')?.value || 'All Semesters',
            p_exam_date: new Date(rawDate).toISOString(),
            p_is_active: $('cdActive') ? $('cdActive').checked : true
        });
        if (error) return showToast('Error: ' + error.message);
        $('countdownForm')?.reset();
        if ($('cdActive')) $('cdActive').checked = true;
        showToast('Exam Countdown added! ⏳');
        await fetchAllAdminData();
    });

    on(adminCountdownList, 'click', async (e) => {
        const btn = e.target.closest('.cd-del-btn');
        if (!btn || !confirm('Delete this countdown?')) return;
        const { error } = await db.rpc('admin_delete_countdown', { p_token: adminToken, p_id: btn.dataset.id });
        if (error) return showToast('Error: ' + error.message);
        showToast('Countdown removed');
        await fetchAllAdminData();
    });

    on($('patternForm'), 'submit', async (e) => {
        e.preventDefault();
        const { error } = await db.rpc('admin_save_exam_pattern', {
            p_token: adminToken,
            p_id: null,
            p_stream: $('patStream')?.value || 'B.A.',
            p_subject: $('patSubject')?.value || '',
            p_semester: $('patSemester')?.value || 'Sem 1',
            p_paper_type: $('patPaperType')?.value || 'Major (DSCC)',
            p_total_marks: $('patTotalMarks')?.value || '75 Marks',
            p_pattern_details: $('patDetails')?.value || ''
        });
        if (error) return showToast('Error: ' + error.message);
        $('patternForm')?.reset();
        showToast('Exam Marks Pattern saved! 📊');
        await fetchAllAdminData();
    });

    on(adminPatternList, 'click', async (e) => {
        const btn = e.target.closest('.pat-del-btn');
        if (!btn || !confirm('Delete this marks pattern?')) return;
        const { error } = await db.rpc('admin_delete_exam_pattern', { p_token: adminToken, p_id: btn.dataset.id });
        if (error) return showToast('Error: ' + error.message);
        showToast('Pattern deleted');
        await fetchAllAdminData();
    });

    on($('waSettingForm'), 'submit', async (e) => {
        e.preventDefault();
        const url = ($('waChannelInput')?.value || '').trim();
        const { error } = await db.rpc('admin_update_setting', {
            p_token: adminToken,
            p_key: 'whatsapp_channel_url',
            p_value: url || DEFAULT_WHATSAPP_CHANNEL
        });
        if (error) return showToast('Error: ' + error.message);
        showToast('WhatsApp Channel link saved! 💬');
        await fetchAllAdminData();
    });

    // ---------- TAB 5: LIVE ANALYTICS ----------
    async function loadAnalytics() {
        if (!$('analyticsSummary')) return;
        const { data, error } = await db.rpc('admin_get_analytics', { p_token: adminToken });
        if (error) return showToast('Analytics error: ' + error.message);
        const a = data || {};

        $('analyticsSummary').innerHTML = `
            <div class="stat-box"><small>Total Q&As</small><strong style="color:#60a5fa;">${a.total_questions || 0}</strong></div>
            <div class="stat-box"><small>Sure-Shot 🔥</small><strong style="color:#fda4af;">${a.sureshot_questions || 0}</strong></div>
            <div class="stat-box"><small>Total Downloads</small><strong style="color:#34d399;">${a.total_downloads || 0}</strong></div>
            <div class="stat-box"><small>Pending Requests</small><strong style="color:var(--gold-bright);">${a.pending_requests || 0}</strong></div>
        `;

        if ($('analyticsStreamList')) {
            const rows = a.downloads_by_stream || [];
            $('analyticsStreamList').innerHTML =
                rows.length === 0
                    ? '<p style="color:var(--muted);">No suggestion downloads recorded yet.</p>'
                    : rows.map(r => `
                    <div class="admin-qa-item" style="display:flex; justify-content:space-between; align-items:center;">
                        <strong>${escapeHtml(r.stream)} (${r.pack_count} PDFs)</strong>
                        <span class="tag tag-green">⬇️ ${r.total_downloads}</span>
                    </div>`).join('');
        }

        if ($('analyticsTopPacks')) {
            const packs = a.top_suggestions || [];
            $('analyticsTopPacks').innerHTML =
                packs.length === 0
                    ? '<p style="color:var(--muted);">No packs uploaded yet.</p>'
                    : packs.map((p, i) => `
                    <div class="admin-qa-item" style="display:flex; justify-content:space-between; align-items:center; gap:10px;">
                        <div><strong>#${i + 1} ${escapeHtml(p.title)}</strong><div style="font-size:0.78rem; color:var(--muted);">${escapeHtml(p.subject)} • ${escapeHtml(p.semester)}</div></div>
                        <span class="tag tag-high">⬇️ ${p.download_count}</span>
                    </div>`).join('');
        }

        if ($('analyticsEmptyDepts')) {
            const empties = a.empty_departments || [];
            $('analyticsEmptyDepts').innerHTML =
                empties.length === 0
                    ? '<p style="color:#34d399;">🎉 Every department has at least 1 Q&A or PDF!</p>'
                    : `<div class="tags">${empties.map(d => `<span class="tag">${escapeHtml(d.icon || '📚')} ${escapeHtml(d.name)} (${escapeHtml(d.stream)})</span>`).join('')}</div>`;
        }
    }
    on($('refreshAnalyticsBtn'), 'click', loadAnalytics);

    // ---------- TAB 6: PASSWORD & CO-ADMIN MANAGER ----------
    function renderAdminUsers() {
        if (!adminUsersList) return;
        adminUsersList.innerHTML = allAdminUsers.map(u => `
            <div class="admin-qa-item" style="display:flex; justify-content:space-between; align-items:center; gap:10px;">
                <div>
                    <strong>@${escapeHtml(u.username)}</strong> — ${escapeHtml(u.full_name || 'Admin')}
                    <span class="tag ${u.role === 'super_admin' ? 'tag-high' : 'tag-sub'}" style="margin-left:8px;">${escapeHtml(u.role)}</span>
                </div>
                ${currentAdmin?.role === 'super_admin' && currentAdmin.id !== u.id ? `<button class="btn btn-sm btn-danger del-admin-btn" data-id="${u.id}">Remove</button>` : ''}
            </div>`).join('');
    }

    on($('changePassForm'), 'submit', async (e) => {
        e.preventDefault();
        const oldPass = $('oldPassword')?.value || '';
        const newPass = $('newPassword')?.value || '';
        const confirmPass = $('confirmPassword')?.value || '';
        if (newPass !== confirmPass) return showToast('New passwords do not match');

        const { data, error } = await db.rpc('admin_change_password', {
            p_token: adminToken,
            p_old_password: oldPass,
            p_new_password: newPass
        });
        const res = Array.isArray(data) ? data[0] : data;
        if (error || !res || !res.success) {
            return showToast((res && res.error) || (error && error.message) || 'Password update failed');
        }
        $('changePassForm')?.reset();
        showToast('Password changed successfully! 🔑');
    });

    on($('createAdminForm'), 'submit', async (e) => {
        e.preventDefault();
        const { data, error } = await db.rpc('admin_create_user', {
            p_token: adminToken,
            p_username: $('newAdminUser')?.value || '',
            p_password: $('newAdminPass')?.value || '',
            p_full_name: $('newAdminName')?.value || '',
            p_role: $('newAdminRole')?.value || 'co_admin'
        });
        const res = Array.isArray(data) ? data[0] : data;
        if (error || !res || !res.success) {
            return showToast((res && res.error) || (error && error.message) || 'Failed to add admin');
        }
        $('createAdminForm')?.reset();
        showToast('New admin account created! 👤');
        await fetchAllAdminData();
    });

    on(adminUsersList, 'click', async (e) => {
        const btn = e.target.closest('.del-admin-btn');
        if (!btn || !confirm('Remove this admin account?')) return;
        const { error } = await db.rpc('admin_delete_user', { p_token: adminToken, p_target_id: btn.dataset.id });
        if (error) return showToast('Error: ' + error.message);
        showToast('Admin removed');
        await fetchAllAdminData();
    });

    // ---------- JSON BACKUP & BULK IMPORT ----------
    on($('exportJsonBtn'), 'click', () => {
        const blob = new Blob([JSON.stringify(allItems, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `cu-x-special-backup-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('JSON backup downloaded ⬇️');
    });

    on($('importJsonInput'), 'change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
            const parsed = JSON.parse(await file.text());
            if (!Array.isArray(parsed)) throw new Error('JSON must be an array of Q&A objects');
            const { data, error } = await db.rpc('admin_bulk_import', { p_token: adminToken, p_items: parsed });
            if (error) throw error;
            showToast(`Imported ${data} questions! 🚀`);
            await fetchAllAdminData();
        } catch (err) {
            showToast('Import failed: ' + err.message);
        }
        e.target.value = '';
    });

    checkSession();
}

// ==========================================
// 5. AUTO-DETECT PAGE & INITIALIZE
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
    if ($('qaList')) {
        initPublicPage();
    } else if ($('loginView')) {
        initAdminPage();
    }
});
