
        // ==========================================
        // CONFIGURATION — REPLACE WITH YOUR KEYS
        // ==========================================
        const SUPABASE_URL = 'https://dijurxccwpdoedzsbkhg.supabase.co';
        const SUPABASE_ANON_KEY = 'sb_publishable_IfbczL82TmIdNHk89lmwbA_lRV708sT';

        const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
        const TOKEN_KEY = 'cux_admin_session_token';

        let adminToken = localStorage.getItem(TOKEN_KEY) || '';
        let allItems = [];

        const loginView = document.getElementById('loginView');
        const dashboardView = document.getElementById('dashboardView');
        const loginError = document.getElementById('loginError');
        const adminQaList = document.getElementById('adminQaList');
        const imageUrlInput = document.getElementById('imageUrl');
        const imagePreview = document.getElementById('imagePreview');

        function escapeHtml(str) {
            return String(str || '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        }

        function showToast(msg) {
            const el = document.getElementById('toast');
            el.textContent = msg;
            el.classList.add('show');
            clearTimeout(window._toastTimer);
            window._toastTimer = setTimeout(() => el.classList.remove('show'), 2500);
        }

        // Auto-flag Important when High or Sure-Shot is picked
        document.getElementById('priority').addEventListener('change', (e) => {
            if (e.target.value === 'sure_shot' || e.target.value === 'high') {
                document.getElementById('isImportant').checked = true;
            }
        });

        // Diagram Preview & Client-Side Compression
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

        // Auth Session Check
        async function checkSession() {
            if (SUPABASE_URL.includes('YOUR_SUPABASE_URL')) {
                loginError.textContent = 'Add your SUPABASE_URL and SUPABASE_ANON_KEY inside admin.html first.';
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

        function showLogin() {
            dashboardView.classList.add('hidden');
            loginView.classList.remove('hidden');
        }

        document.getElementById('loginForm').addEventListener('submit', async (e) => {
            e.preventDefault();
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
            if (adminToken) await db.rpc('admin_logout', { p_token: adminToken });
            localStorage.removeItem(TOKEN_KEY);
            adminToken = '';
            showLogin();
            showToast('Signed out safely');
        });

        // Fetch All Questions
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
            document.getElementById('subjectSuggestions').innerHTML =
                subjects.map(s => `<option value="${escapeHtml(s)}"></option>`).join('');
            document.getElementById('chapterSuggestions').innerHTML =
                chapters.map(c => `<option value="${escapeHtml(c)}"></option>`).join('');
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

            adminQaList.innerHTML = filtered.map(item => `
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
                </div>
            `).join('');
        }

        // Save / Update Question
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

        function resetForm() {
            document.getElementById('qaForm').reset();
            document.getElementById('editId').value = '';
            document.getElementById('isPublished').checked = true;
            document.getElementById('formHeading').textContent = '✨ Upload New Q&A';
            document.getElementById('cancelEditBtn').classList.add('hidden');
            updateImagePreview('');
        }
        document.getElementById('cancelEditBtn').addEventListener('click', resetForm);

        // List Action Delegation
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

        // JSON Backup & Bulk Import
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
