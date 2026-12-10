
        // ==========================================
        // CONFIGURATION — REPLACE WITH YOUR KEYS
        // ==========================================
        const SUPABASE_URL = 'https://dijurxccwpdoedzsbkhg.supabase.co';
        const SUPABASE_ANON_KEY = 'sb_publishable_IfbczL82TmIdNHk89lmwbA_lRV708sT';

        const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

        // State
        let allQuestions = [];
        let onlyImportant = false;
        let onlyBookmarked = false;
        let allAnswersRevealed = false;
        const openAnswerIds = new Set();

        // Local Device Storage (Bookmarks & Revision Progress without login)
        const getStoredSet = (key) => {
            try { return new Set(JSON.parse(localStorage.getItem(key) || '[]')); }
            catch { return new Set(); }
        };
        const saveStoredSet = (key, setObj) => {
            localStorage.setItem(key, JSON.stringify([...setObj]));
        };

        const revisedIds = getStoredSet('cux_revised_ids');
        const bookmarkIds = getStoredSet('cux_bookmark_ids');

        // DOM Refs
        const qaListEl = document.getElementById('qaList');
        const searchInput = document.getElementById('searchInput');
        const subjectFilter = document.getElementById('subjectFilter');
        const chapterFilter = document.getElementById('chapterFilter');
        const priorityFilter = document.getElementById('priorityFilter');
        const onlyImportantBtn = document.getElementById('onlyImportantBtn');
        const onlyBookmarkedBtn = document.getElementById('onlyBookmarkedBtn');
        const toggleAllAnswersBtn = document.getElementById('toggleAllAnswersBtn');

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
            toast.textContent = msg;
            toast.classList.add('show');
            clearTimeout(window._toastTimer);
            window._toastTimer = setTimeout(() => toast.classList.remove('show'), 2400);
        }

        // URL Params for Shareable Filtered Links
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
            subjectFilter.innerHTML = '<option value="">All Subjects</option>' +
                subjects.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
            if (selectedSubject && subjects.includes(selectedSubject)) {
                subjectFilter.value = selectedSubject;
            }
        }

        function populateChapters(selectedChapter = '') {
            const sub = subjectFilter.value;
            const filtered = sub ? allQuestions.filter(q => q.subject === sub) : allQuestions;
            const chapters = [...new Set(filtered.map(q => q.chapter))].sort();
            chapterFilter.innerHTML = '<option value="">All Chapters</option>' +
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
                qaListEl.innerHTML = '<div class="empty-state">No questions match your current filters. Try clearing your search or switching subjects.</div>';
                return;
            }

            qaListEl.innerHTML = items.map((item, idx) => {
                const isRevised = revisedIds.has(item.id);
                const isBookmarked = bookmarkIds.has(item.id);
                const isOpen = allAnswersRevealed || openAnswerIds.has(item.id);

                const prioBadge = item.priority === 'sure_shot'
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
            }).join('');
        }

        // Card Interactions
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

        // Filter Events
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

        // Load Data
        async function loadQuestions() {
            if (SUPABASE_URL.includes('YOUR_SUPABASE_URL')) {
                qaListEl.innerHTML = '<div class="empty-state">⚠️ Open <b>index.html</b> and enter your <code>SUPABASE_URL</code> and <code>SUPABASE_ANON_KEY</code>.</div>';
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
