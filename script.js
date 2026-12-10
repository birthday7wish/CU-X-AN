// ==========================================
// 1. SUPABASE CONFIGURATION — REPLACE KEYS
// ==========================================
const SUPABASE_URL = 'https://dijurxccwpdoedzsbkhg.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_IfbczL82TmIdNHk89lmwbA_lRV708sT';

function isSupabaseConfigured() {
    return (
        SUPABASE_URL &&
        SUPABASE_ANON_KEY &&
        !SUPABASE_URL.includes('YOUR_SUPABASE_URL') &&
        !SUPABASE_ANON_KEY.includes('YOUR_SUPABASE_ANON_KEY')
    );
}

const db = isSupabaseConfigured()
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
    : null;

// ==========================================
// 2. SHARED UTILITIES
// ==========================================
function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function showToast(msg) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(window._cuxToastTimer);
    window._cuxToastTimer = setTimeout(() => toast.classList.remove('show'), 2500);
}

// ==========================================
// 3. PUBLIC STUDENT PAGE (index.html)
// ==========================================
function initPublicPage() {
    let allQuestions = [];
    let onlyImportant = false;
    let onlyBookmarked = false;
    let allAnswersRevealed = false;
    const openAnswerIds = new Set();

    function getStoredSet(key) {
        try {
            return new Set(JSON.parse(localStorage.getItem(key) || '[]'));
        } catch {
            return new Set();
        }
    }

    function saveStoredSet(key, setObj) {
        localStorage.setItem(key, JSON.stringify([...setObj]));
    }

    const revisedIds = getStoredSet('cux_revised_ids');
    const bookmarkIds = getStoredSet('cux_bookmark_ids');

    const qaListEl = document.getElementById('qaList');
    const searchInput = document.getElementById('searchInput');
    const subjectFilter = document.getElementById('subjectFilter');
    const chapterFilter = document.getElementById('chapterFilter');
    const priorityFilter = document.getElementById('priorityFilter');
    const onlyImportantBtn = document.getElementById('onlyImportantBtn');
    const onlyBookmarkedBtn = document.getElementById('onlyBookmarkedBtn');
    const toggleAllAnswersBtn = document.getElementById('toggleAllAnswersBtn');

    function readUrlParams() {
        const params = new URLSearchParams(window.location.search);
        if (params.get('q')) searchInput.value = params.get('q');
        if (params.get('priority')) priorityFilter.value = params.get('priority');
        if (params.get('important') === 'true') {
            onlyImportant = true;
            onlyImportantBtn.classList.add('btn-gold');
        }
        return {
            subject: params.get('subject') || '',
            chapter: params.get('chapter') || ''
        };
    }

    function buildShareUrl() {
        const params = new URLSearchParams();
        if (searchInput.value.trim()) params.set('q', searchInput.value.trim());
        if (subjectFilter.value) params.set('subject', subjectFilter.value);
        if (chapterFilter.value) params.set('chapter', chapterFilter.value);
        if (priorityFilter.value) params.set('priority', priorityFilter.value);
        if (onlyImportant) params.set('important', 'true');
        const qs = params.toString();
        return `${window.location.origin}${window.location.pathname}${qs ? '?' + qs : ''}`;
    }

    function populateSubjects(selectedSubject = '') {
        const subjects = [...new Set(allQuestions.map(q => q.subject))].sort();
        subjectFilter.innerHTML =
            '<option value="">All Subjects</option>' +
            subjects.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
        if (selectedSubject && subjects.includes(selectedSubject)) {
            subjectFilter.value = selectedSubject;
        }
    }

    function populateChapters(selectedChapter = '') {
        const sub = subjectFilter.value;
        const filtered = sub ? allQuestions.filter(q => q.subject === sub) : allQuestions;
        const chapters = [...new Set(filtered.map(q => q.chapter))].sort();
        chapterFilter.innerHTML =
            '<option value="">All Chapters</option>' +
            chapters.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
        if (selectedChapter && chapters.includes(selectedChapter)) {
            chapterFilter.value = selectedChapter;
        }
    }

    function getFilteredQuestions() {
        const qText = searchInput.value.trim().toLowerCase();
        const sub = subjectFilter.value;
        const chap = chapterFilter.value;
        const prio = priorityFilter.value;

        return allQuestions.filter(item => {
            if (sub && item.subject !== sub) return false;
            if (chap && item.chapter !== chap) return false;
            if (prio && item.priority !== prio) return false;
            if (onlyImportant && !item.is_important) return false;
            if (onlyBookmarked && !bookmarkIds.has(item.id)) return false;
            if (qText) {
                const hay = `${item.subject} ${item.chapter} ${item.question} ${item.answer} ${item.pyq_year} ${item.marks}`.toLowerCase();
                if (!hay.includes(qText)) return false;
            }
            return true;
        });
    }

    function renderStats(filteredCount) {
        const total = allQuestions.length;
        const impCount = allQuestions.filter(q => q.is_important).length;
        const revCount = allQuestions.filter(q => revisedIds.has(q.id)).length;
        const pct = total > 0 ? Math.round((revCount / total) * 100) : 0;

        document.getElementById('statTotal').textContent = total;
        document.getElementById('statImportant').textContent = impCount;
        document.getElementById('statRevised').textContent = revCount;
        document.getElementById('statShowing').textContent = filteredCount;

        document.getElementById('progressPct').textContent = `${pct}%`;
        document.getElementById('progressFill').style.width = `${pct}%`;
        document.getElementById('progressNote').textContent = `${revCount} of ${total} questions revised on this device`;
    }

    function renderQuestions() {
        const items = getFilteredQuestions();
        renderStats(items.length);

        if (items.length === 0) {
            qaListEl.innerHTML =
                '<div class="empty-state">No questions match your current filters. Try clearing your search or switching subjects.</div>';
            return;
        }

        qaListEl.innerHTML = items
            .map((item, idx) => {
                const isRevised = revisedIds.has(item.id);
                const isBookmarked = bookmarkIds.has(item.id);
                const isOpen = allAnswersRevealed || openAnswerIds.has(item.id);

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
                ]
                    .filter(Boolean)
                    .join(' ');

                return `
                <article class="${cardClasses}" style="animation-delay: ${Math.min(idx * 45, 400)}ms" data-id="${item.id}">
                    <div class="qa-meta">
                        <span class="badge badge-subject">📚 ${escapeHtml(item.subject)}</span>
                        <span class="badge badge-chapter">📑 ${escapeHtml(item.chapter)}</span>
                        ${item.is_important ? '<span class="badge badge-important">★ Important</span>' : ''}
                        ${prioBadge}
                        ${item.marks ? `<span class="badge badge-tag">${escapeHtml(item.marks)}</span>` : ''}
                        ${item.pyq_year ? `<span class="badge badge-tag">${escapeHtml(item.pyq_year)}</span>` : ''}
                    </div>

                    <div class="qa-question"><span class="q-num">Q${idx + 1}.</span>${escapeHtml(item.question)}</div>

                    <div class="qa-answer-collapse ${isOpen ? 'visible' : ''}" id="ans-${item.id}">
                        <div class="qa-answer-inner">
                            <div class="qa-answer-box">
                                <div class="answer-header">
                                    <span class="answer-label">✦ Verified Solution</span>
                                    <button class="btn btn-sm copy-ans-btn" data-id="${item.id}">📋 Copy Answer</button>
                                </div>
                                <div class="qa-answer-text">${escapeHtml(item.answer)}</div>
                                ${item.image_url ? `<img class="qa-image" src="${escapeHtml(item.image_url)}" alt="Reference Diagram" loading="lazy" />` : ''}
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
            })
            .join('');
    }

    qaListEl.addEventListener('click', async (e) => {
        const ansBtn = e.target.closest('.toggle-ans-btn');
        if (ansBtn) {
            const id = ansBtn.dataset.id;
            const box = document.getElementById(`ans-${id}`);
            const isNowVisible = box.classList.toggle('visible');
            if (isNowVisible) openAnswerIds.add(id);
            else openAnswerIds.delete(id);
            ansBtn.textContent = isNowVisible ? '🙈 Hide Answer' : '👁️ Reveal Answer';
            return;
        }

        const copyBtn = e.target.closest('.copy-ans-btn');
        if (copyBtn) {
            const item = allQuestions.find(q => q.id === copyBtn.dataset.id);
            if (item) {
                try {
                    await navigator.clipboard.writeText(`Q: ${item.question}\n\nAns:\n${item.answer}`);
                    showToast('Q&A copied to clipboard!');
                } catch {
                    showToast('Clipboard permission blocked');
                }
            }
            return;
        }

        const bmBtn = e.target.closest('.bookmark-btn');
        if (bmBtn) {
            const id = bmBtn.dataset.id;
            if (bookmarkIds.has(id)) {
                bookmarkIds.delete(id);
                showToast('Removed from bookmarks');
            } else {
                bookmarkIds.add(id);
                showToast('Saved to your bookmarks 🔖');
            }
            saveStoredSet('cux_bookmark_ids', bookmarkIds);
            renderQuestions();
            return;
        }

        const revBtn = e.target.closest('.revise-btn');
        if (revBtn) {
            const id = revBtn.dataset.id;
            if (revisedIds.has(id)) revisedIds.delete(id);
            else {
                revisedIds.add(id);
                showToast('Marked as Revised! ✅');
            }
            saveStoredSet('cux_revised_ids', revisedIds);
            renderQuestions();
        }
    });

    searchInput.addEventListener('input', renderQuestions);
    subjectFilter.addEventListener('change', () => {
        populateChapters();
        renderQuestions();
    });
    chapterFilter.addEventListener('change', renderQuestions);
    priorityFilter.addEventListener('change', renderQuestions);

    onlyImportantBtn.addEventListener('click', () => {
        onlyImportant = !onlyImportant;
        onlyImportantBtn.classList.toggle('btn-gold', onlyImportant);
        renderQuestions();
    });

    onlyBookmarkedBtn.addEventListener('click', () => {
        onlyBookmarked = !onlyBookmarked;
        onlyBookmarkedBtn.classList.toggle('btn-cyan-active', onlyBookmarked);
        renderQuestions();
    });

    document.getElementById('resetFiltersBtn').addEventListener('click', () => {
        searchInput.value = '';
        subjectFilter.value = '';
        populateChapters();
        priorityFilter.value = '';
        onlyImportant = false;
        onlyBookmarked = false;
        onlyImportantBtn.classList.remove('btn-gold');
        onlyBookmarkedBtn.classList.remove('btn-cyan-active');
        window.history.replaceState({}, '', window.location.pathname);
        renderQuestions();
        showToast('Filters reset');
    });

    toggleAllAnswersBtn.addEventListener('click', () => {
        allAnswersRevealed = !allAnswersRevealed;
        if (!allAnswersRevealed) openAnswerIds.clear();
        toggleAllAnswersBtn.textContent = allAnswersRevealed ? '🙈 Hide All Answers' : '👁️ Reveal All Answers';
        renderQuestions();
    });

    document.getElementById('shareLinkBtn').addEventListener('click', async () => {
        const url = buildShareUrl();
        try {
            await navigator.clipboard.writeText(url);
            showToast('Filtered link copied to clipboard! 🔗');
        } catch {
            window.history.replaceState({}, '', url);
            showToast('Link updated in address bar');
        }
    });

    document.getElementById('printPdfBtn').addEventListener('click', () => window.print());

    async function loadQuestions() {
        if (!isSupabaseConfigured() || !db) {
            qaListEl.innerHTML =
                '<div class="empty-state">⚠️ Open <b>script.js</b> and add your <code>SUPABASE_URL</code> and <code>SUPABASE_ANON_KEY</code>.</div>';
            return;
        }

        const { data, error } = await db
            .from('questions')
            .select('*')
            .eq('is_published', true)
            .order('is_important', { ascending: false })
            .order('created_at', { ascending: false });

        if (error) {
            qaListEl.innerHTML = `<div class="empty-state">Error loading questions: ${escapeHtml(error.message)}</div>`;
            return;
        }

        allQuestions = data || [];
        const initial = readUrlParams();
        populateSubjects(initial.subject);
        populateChapters(initial.chapter);
        renderQuestions();
    }

    loadQuestions();
}

// ==========================================
// 4. ADMIN CONTROL STUDIO (admin.html)
// ==========================================
function initAdminPage() {
    const TOKEN_KEY = 'cux_admin_session_token';
    let adminToken = localStorage.getItem(TOKEN_KEY) || '';
    let allItems = [];

    const loginView = document.getElementById('loginView');
    const dashboardView = document.getElementById('dashboardView');
    const loginError = document.getElementById('loginError');
    const adminQaList = document.getElementById('adminQaList');
    const imageUrlInput = document.getElementById('imageUrl');
    const imagePreview = document.getElementById('imagePreview');

    document.getElementById('priority').addEventListener('change', (e) => {
        if (e.target.value === 'sure_shot' || e.target.value === 'high') {
            document.getElementById('isImportant').checked = true;
        }
    });

    function updateImagePreview(src) {
        if (src && src.trim()) {
            imagePreview.src = src.trim();
            imagePreview.classList.remove('hidden');
        } else {
            imagePreview.src = '';
            imagePreview.classList.add('hidden');
        }
    }

    imageUrlInput.addEventListener('input', () => updateImagePreview(imageUrlInput.value));

    document.getElementById('clearImageBtn').addEventListener('click', () => {
        imageUrlInput.value = '';
        document.getElementById('imageFileInput').value = '';
        updateImagePreview('');
    });

    document.getElementById('imageFileInput').addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            const img = new Image();
            img.onload = () => {
                const maxW = 900;
                const scale = Math.min(1, maxW / img.width);
                const canvas = document.createElement('canvas');
                canvas.width = img.width * scale;
                canvas.height = img.height * scale;
                canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
                const compressed = canvas.toDataURL('image/jpeg', 0.76);
                imageUrlInput.value = compressed;
                updateImagePreview(compressed);
                showToast('Diagram compressed & attached 🖼️');
            };
            img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
    });

    function showLogin() {
        dashboardView.classList.add('hidden');
        loginView.classList.remove('hidden');
    }

    async function checkSession() {
        if (!isSupabaseConfigured() || !db) {
            loginError.textContent = 'Add your SUPABASE_URL and SUPABASE_ANON_KEY inside script.js first.';
            loginError.classList.remove('hidden');
            return showLogin();
        }
        if (!adminToken) return showLogin();

        const { data, error } = await db.rpc('admin_verify_session', { p_token: adminToken });
        if (error || !data || !data.valid) {
            localStorage.removeItem(TOKEN_KEY);
            adminToken = '';
            return showLogin();
        }

        document.getElementById('adminBadge').textContent = `@${data.username}`;
        loginView.classList.add('hidden');
        dashboardView.classList.remove('hidden');
        await fetchQuestions();
    }

    document.getElementById('loginForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!isSupabaseConfigured() || !db) {
            loginError.textContent = 'Configure Supabase credentials in script.js first.';
            loginError.classList.remove('hidden');
            return;
        }

        loginError.classList.add('hidden');
        const btn = document.getElementById('loginBtn');
        btn.disabled = true;
        btn.textContent = 'Verifying...';

        const { data, error } = await db.rpc('admin_login', {
            p_username: document.getElementById('loginUsername').value.trim(),
            p_password: document.getElementById('loginPassword').value
        });

        btn.disabled = false;
        btn.textContent = '🔐 Enter Studio';

        if (error || !data || !data.success) {
            loginError.textContent = (data && data.error) || (error && error.message) || 'Invalid credentials';
            loginError.classList.remove('hidden');
            return;
        }

        adminToken = data.token;
        localStorage.setItem(TOKEN_KEY, adminToken);
        document.getElementById('loginPassword').value = '';
        showToast('Welcome to CU X SPECIAL Admin!');
        checkSession();
    });

    document.getElementById('logoutBtn').addEventListener('click', async () => {
        if (adminToken && db) await db.rpc('admin_logout', { p_token: adminToken });
        localStorage.removeItem(TOKEN_KEY);
        adminToken = '';
        showLogin();
        showToast('Signed out safely');
    });

    async function fetchQuestions() {
        const { data, error } = await db.rpc('admin_list_questions', { p_token: adminToken });
        if (error) {
            if (error.message.includes('Unauthorized')) return showLogin();
            showToast('Error: ' + error.message);
            return;
        }
        allItems = data || [];
        updateSuggestions();
        renderAdminList();
    }

    function updateSuggestions() {
        const subjects = [...new Set(allItems.map(i => i.subject))].sort();
        const chapters = [...new Set(allItems.map(i => i.chapter))].sort();
        document.getElementById('subjectSuggestions').innerHTML = subjects
            .map(s => `<option value="${escapeHtml(s)}"></option>`)
            .join('');
        document.getElementById('chapterSuggestions').innerHTML = chapters
            .map(c => `<option value="${escapeHtml(c)}"></option>`)
            .join('');
    }

    function renderAdminList() {
        document.getElementById('admTotal').textContent = allItems.length;
        document.getElementById('admImp').textContent = allItems.filter(i => i.is_important).length;
        document.getElementById('admPub').textContent = allItems.filter(i => i.is_published).length;
        document.getElementById('admDraft').textContent = allItems.filter(i => !i.is_published).length;

        const query = document.getElementById('adminSearch').value.trim().toLowerCase();
        const mode = document.getElementById('adminFilter').value;

        const filtered = allItems.filter(item => {
            if (mode === 'important' && !item.is_important) return false;
            if (mode === 'sure_shot' && item.priority !== 'sure_shot') return false;
            if (mode === 'draft' && item.is_published) return false;
            if (query) {
                const text = `${item.subject} ${item.chapter} ${item.question} ${item.answer} ${item.pyq_year} ${item.marks}`.toLowerCase();
                if (!text.includes(query)) return false;
            }
            return true;
        });

        if (filtered.length === 0) {
            adminQaList.innerHTML = '<p style="color:var(--muted); text-align:center; padding:32px;">No matching questions found.</p>';
            return;
        }

        adminQaList.innerHTML = filtered
            .map(
                item => `
            <div class="admin-qa-item ${item.is_important ? 'important-row' : ''}">
                <div class="tags">
                    <span class="tag tag-sub">${escapeHtml(item.subject)}</span>
                    <span class="tag tag-chap">${escapeHtml(item.chapter)}</span>
                    ${item.priority === 'sure_shot' ? '<span class="tag tag-sureshot">🔥 Sure-Shot</span>' : ''}
                    ${item.priority === 'high' ? '<span class="tag tag-high">⚡ High</span>' : ''}
                    ${item.marks ? `<span class="tag">${escapeHtml(item.marks)}</span>` : ''}
                    ${item.pyq_year ? `<span class="tag">${escapeHtml(item.pyq_year)}</span>` : ''}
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
                    <button class="btn btn-sm edit-btn" data-id="${item.id}">✏️ Edit</button>
                    <button class="btn btn-sm btn-danger delete-btn" data-id="${item.id}">🗑️ Delete</button>
                </div>
            </div>`
            )
            .join('');
    }

    function resetForm() {
        document.getElementById('qaForm').reset();
        document.getElementById('editId').value = '';
        document.getElementById('isPublished').checked = true;
        document.getElementById('formHeading').textContent = '✨ Upload New Q&A';
        document.getElementById('cancelEditBtn').classList.add('hidden');
        updateImagePreview('');
    }

    document.getElementById('cancelEditBtn').addEventListener('click', resetForm);

    document.getElementById('qaForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = document.getElementById('saveBtn');
        btn.disabled = true;
        btn.textContent = 'Saving...';

        const editId = document.getElementById('editId').value || null;
        const { error } = await db.rpc('admin_save_question', {
            p_token: adminToken,
            p_id: editId,
            p_subject: document.getElementById('subject').value,
            p_chapter: document.getElementById('chapter').value,
            p_question: document.getElementById('question').value,
            p_answer: document.getElementById('answer').value,
            p_marks: document.getElementById('marks').value,
            p_pyq_year: document.getElementById('pyqYear').value,
            p_priority: document.getElementById('priority').value,
            p_is_important: document.getElementById('isImportant').checked,
            p_is_published: document.getElementById('isPublished').checked,
            p_image_url: imageUrlInput.value
        });

        btn.disabled = false;
        btn.textContent = '💾 Save to CU X SPECIAL';

        if (error) {
            showToast('Save failed: ' + error.message);
            return;
        }

        showToast(editId ? 'Question updated! ✨' : 'Uploaded to CU X SPECIAL! 🚀');
        resetForm();
        await fetchQuestions();
    });

    adminQaList.addEventListener('click', async (e) => {
        const impBtn = e.target.closest('.toggle-imp-btn');
        if (impBtn) {
            const nextVal = impBtn.dataset.val !== 'true';
            const { error } = await db.rpc('admin_toggle_question', {
                p_token: adminToken,
                p_id: impBtn.dataset.id,
                p_field: 'is_important',
                p_value: nextVal
            });
            if (error) return showToast('Error: ' + error.message);
            showToast(nextVal ? 'Marked as Important ★' : 'Important flag removed');
            return fetchQuestions();
        }

        const pubBtn = e.target.closest('.toggle-pub-btn');
        if (pubBtn) {
            const nextVal = pubBtn.dataset.val !== 'true';
            const { error } = await db.rpc('admin_toggle_question', {
                p_token: adminToken,
                p_id: pubBtn.dataset.id,
                p_field: 'is_published',
                p_value: nextVal
            });
            if (error) return showToast('Error: ' + error.message);
            showToast(nextVal ? 'Published live 🌐' : 'Moved to Drafts 📝');
            return fetchQuestions();
        }

        const editBtn = e.target.closest('.edit-btn');
        if (editBtn) {
            const item = allItems.find(i => i.id === editBtn.dataset.id);
            if (!item) return;
            document.getElementById('editId').value = item.id;
            document.getElementById('subject').value = item.subject;
            document.getElementById('chapter').value = item.chapter;
            document.getElementById('marks').value = item.marks || '';
            document.getElementById('pyqYear').value = item.pyq_year || '';
            document.getElementById('priority').value = item.priority || 'normal';
            document.getElementById('question').value = item.question;
            document.getElementById('answer').value = item.answer;
            imageUrlInput.value = item.image_url || '';
            updateImagePreview(item.image_url || '');
            document.getElementById('isImportant').checked = !!item.is_important;
            document.getElementById('isPublished').checked = !!item.is_published;
            document.getElementById('formHeading').textContent = '✏️ Editing Q&A';
            document.getElementById('cancelEditBtn').classList.remove('hidden');
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
        }

        const delBtn = e.target.closest('.delete-btn');
        if (delBtn) {
            if (!confirm('Permanently delete this Q&A?')) return;
            const { error } = await db.rpc('admin_delete_question', {
                p_token: adminToken,
                p_id: delBtn.dataset.id
            });
            if (error) return showToast('Delete failed: ' + error.message);
            showToast('Question deleted 🗑️');
            return fetchQuestions();
        }
    });

    document.getElementById('adminSearch').addEventListener('input', renderAdminList);
    document.getElementById('adminFilter').addEventListener('change', renderAdminList);

    document.getElementById('exportJsonBtn').addEventListener('click', () => {
        const blob = new Blob([JSON.stringify(allItems, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `cu-x-special-backup-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('JSON backup downloaded ⬇️');
    });

    document.getElementById('importJsonInput').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
            const parsed = JSON.parse(await file.text());
            if (!Array.isArray(parsed)) throw new Error('JSON must be an array of Q&A objects');
            const { data, error } = await db.rpc('admin_bulk_import', {
                p_token: adminToken,
                p_items: parsed
            });
            if (error) throw error;
            showToast(`Imported ${data} questions! 🚀`);
            await fetchQuestions();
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
    if (document.getElementById('qaList')) {
        initPublicPage();
    } else if (document.getElementById('loginView')) {
        initAdminPage();
    }
});
