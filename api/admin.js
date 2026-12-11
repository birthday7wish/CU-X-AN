const { getSupabaseAdmin, parseJsonBody } = require('./_supabase');

const ALLOWED_UNIVERSITIES = new Set(['CU', 'VU', 'NSOU']);
const ALLOWED_STREAMS = new Set(['B.A.', 'B.Sc.', 'B.Com.', 'Common Papers']);
const ALLOWED_STUDY_MODES = new Set(['Exam', 'Assignment', 'PCP']);

function normalizeUniversity(val, fallback = 'CU', allowAll = false) {
    const raw = String(val || '').trim();
    if (allowAll && /^all\s*universit/i.test(raw)) return 'All Universities';
    const upper = raw.toUpperCase();
    if (upper === 'CU' || upper === 'CU SPECIALIZED' || upper === 'CALCUTTA UNIVERSITY') return 'CU';
    if (upper === 'VU' || upper === 'VIDYASAGAR UNIVERSITY') return 'VU';
    if (upper === 'NSOU' || upper === 'NETAJI SUBHAS OPEN UNIVERSITY') return 'NSOU';
    return ALLOWED_UNIVERSITIES.has(upper) ? upper : fallback;
}

function normalizeStream(val, fallback = 'B.A.', allowAll = false) {
    const clean = String(val || '').trim();
    if (allowAll && /^all\s*streams?$/i.test(clean)) return 'All Streams';
    return ALLOWED_STREAMS.has(clean) ? clean : fallback;
}

function normalizeStudyMode(val, fallback = 'Exam') {
    const clean = String(val || '').trim();
    return ALLOWED_STUDY_MODES.has(clean) ? clean : fallback;
}

function extractSavedId(data, fallbackId = null) {
    if (typeof data === 'string' && data.trim()) return data.trim();
    if (Array.isArray(data) && data[0]?.id) return data[0].id;
    if (data && typeof data === 'object' && data.id) return data.id;
    return fallbackId || null;
}

async function rpcWithStudyModeFallback(db, fnName, paramsWithMode, paramsWithoutMode) {
    const first = await db.rpc(fnName, paramsWithMode);
    if (!first.error) return first;

    const msg = String(first.error.message || '').toLowerCase();
    const isParamMismatch =
        msg.includes('p_study_mode') ||
        msg.includes('could not find the function') ||
        (msg.includes('function') && msg.includes('does not exist'));

    if (isParamMismatch && paramsWithoutMode) {
        return db.rpc(fnName, paramsWithoutMode);
    }
    return first;
}

async function syncRowMeta(db, table, savedId, fields, fallbackMatch = null) {
    if (savedId) {
        await db.from(table).update(fields).eq('id', savedId);
        return;
    }
    if (!fallbackMatch || Object.keys(fallbackMatch).length === 0) return;

    let query = db.from(table).select('id');
    for (const [col, val] of Object.entries(fallbackMatch)) {
        if (val !== undefined && val !== null && val !== '') {
            query = query.eq(col, val);
        }
    }
    const { data: rows } = await query.order('created_at', { ascending: false }).limit(1);
    const matchedId = Array.isArray(rows) ? rows[0]?.id : null;
    if (matchedId) {
        await db.from(table).update(fields).eq('id', matchedId);
    }
}

async function hydrateMetaFields(db, rows, table, columns) {
    if (!Array.isArray(rows) || rows.length === 0) return [];
    const ids = rows.map(r => r.id).filter(Boolean);
    if (ids.length === 0) return rows;

    const { data: metaRows, error } = await db
        .from(table)
        .select(`id, ${columns.join(', ')}`)
        .in('id', ids);

    if (error || !Array.isArray(metaRows)) return rows;

    const metaMap = new Map(metaRows.map(r => [r.id, r]));
    return rows.map(row => {
        const extra = metaMap.get(row.id);
        return extra ? { ...row, ...extra } : row;
    });
}

module.exports = async function handler(req, res) {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');

    if (req.method !== 'POST') {
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    try {
        const db = getSupabaseAdmin();
        const token = req.headers['x-admin-token'] || '';
        const { action, payload = {} } = parseJsonBody(req);

        // Auth Actions
        if (action === 'login') {
            const { data, error } = await db.rpc('admin_login', {
                p_username: String(payload.username || '').trim(),
                p_password: String(payload.password || '')
            });
            if (error) return res.status(400).json({ success: false, error: error.message });
            const result = Array.isArray(data) ? data[0] : data;
            return res.status(200).json(result || { success: false, error: 'Login failed' });
        }

        if (action === 'verify') {
            const { data, error } = await db.rpc('admin_verify_session', { p_token: token });
            if (error) return res.status(401).json({ valid: false });
            const result = Array.isArray(data) ? data[0] : data;
            return res.status(200).json(result || { valid: false });
        }

        if (action === 'logout') {
            if (token) await db.rpc('admin_logout', { p_token: token });
            return res.status(200).json({ success: true });
        }

        // Verify valid session before any protected admin call
        const { data: sessionData, error: sessionErr } = await db.rpc('admin_verify_session', { p_token: token });
        const session = Array.isArray(sessionData) ? sessionData[0] : sessionData;
        if (sessionErr || !session || !session.valid) {
            return res.status(401).json({ success: false, error: 'Unauthorized' });
        }

        // Load Complete Admin Dashboard State
        if (action === 'load_all') {
            const [qRes, sRes, mRes, chRes, sylRes, pRes, gRes, qlRes, dRes, nRes, cdRes, patRes, reqRes, setRes, usrRes, logRes] =
                await Promise.all([
                    db.rpc('admin_list_questions', { p_token: token }),
                    db.rpc('admin_list_suggestions', { p_token: token }),
                    db.rpc('admin_list_mcqs', { p_token: token }),
                    db.rpc('admin_list_cheatsheets', { p_token: token }),
                    db.from('syllabus_units').select('*').order('university').order('stream').order('subject').order('unit_number'),
                    db.rpc('admin_list_polls', { p_token: token }),
                    db.rpc('admin_list_writing_guides', { p_token: token }),
                    db.from('quick_links').select('*').order('display_order'),
                    db.from('departments').select('*').order('university').order('stream').order('name'),
                    db.rpc('admin_list_notices', { p_token: token }),
                    db.rpc('admin_list_countdowns', { p_token: token }),
                    db.from('exam_patterns').select('*').order('university').order('stream').order('subject'),
                    db.rpc('admin_list_requests', { p_token: token }),
                    db.from('site_settings').select('*'),
                    db.rpc('admin_list_users', { p_token: token }),
                    db.rpc('admin_list_activity_logs', { p_token: token, p_limit: 50 })
                ]);

            // Hydrate university & study_mode in case existing RPC return types omit new columns
            const [questions, suggestions, mcqs, cheatsheets, countdowns, requests] = await Promise.all([
                hydrateMetaFields(db, qRes.data || [], 'questions', ['university', 'study_mode']),
                hydrateMetaFields(db, sRes.data || [], 'suggestions', ['university', 'study_mode']),
                hydrateMetaFields(db, mRes.data || [], 'mcqs', ['university']),
                hydrateMetaFields(db, chRes.data || [], 'cheatsheets', ['university']),
                hydrateMetaFields(db, cdRes.data || [], 'exam_countdowns', ['university']),
                hydrateMetaFields(db, reqRes.data || [], 'student_requests', ['university'])
            ]);

            return res.status(200).json({
                success: true,
                questions,
                suggestions,
                mcqs,
                cheatsheets,
                syllabus: sylRes.data || [],
                polls: pRes.data || [],
                guides: gRes.data || [],
                quickLinks: qlRes.data || [],
                departments: dRes.data || [],
                notices: nRes.data || [],
                countdowns,
                patterns: patRes.data || [],
                requests,
                settings: setRes.data || [],
                users: usrRes.data || [],
                logs: logRes.data || []
            });
        }

        // Q&A Actions
        if (action === 'save_question') {
            const university = normalizeUniversity(payload.university || payload.stream, 'CU');
            const stream = normalizeStream(payload.stream, 'B.A.');
            const studyMode = normalizeStudyMode(payload.study_mode, 'Exam');
            const subject = String(payload.subject || '').trim();
            const question = String(payload.question || '').trim();

            const baseParams = {
                p_token: token,
                p_id: payload.id || null,
                p_stream: stream,
                p_subject: subject,
                p_semester: String(payload.semester || 'Sem 1').trim(),
                p_paper_type: String(payload.paper_type || 'Major (DSCC)').trim(),
                p_paper_code: String(payload.paper_code || '').trim(),
                p_medium: String(payload.medium || 'Bengali').trim(),
                p_chapter: String(payload.chapter || '').trim(),
                p_question: question,
                p_answer: String(payload.answer || '').trim(),
                p_marks: String(payload.marks || '').trim(),
                p_pyq_year: String(payload.pyq_year || '').trim(),
                p_priority: String(payload.priority || 'normal').trim(),
                p_is_important: Boolean(payload.is_important),
                p_is_published: payload.is_published !== false,
                p_image_url: String(payload.image_url || '').trim(),
                p_video_url: String(payload.video_url || '').trim()
            };

            const { data, error } = await rpcWithStudyModeFallback(
                db,
                'admin_save_question',
                { ...baseParams, p_study_mode: studyMode },
                baseParams
            );
            if (error) return res.status(400).json({ success: false, error: error.message });

            const savedId = extractSavedId(data, payload.id);
            await syncRowMeta(
                db,
                'questions',
                savedId,
                { university, study_mode: studyMode },
                { subject, question }
            );
            return res.status(200).json({ success: true, data });
        }

        if (action === 'toggle_question') {
            const { data, error } = await db.rpc('admin_toggle_question', {
                p_token: token,
                p_id: payload.id,
                p_field: payload.field,
                p_value: Boolean(payload.value)
            });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true, data });
        }

        if (action === 'bulk_action_questions') {
            const { data, error } = await db.rpc('admin_bulk_action_questions', {
                p_token: token,
                p_ids: payload.ids || [],
                p_action: payload.bulkAction || ''
            });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true, count: data });
        }

        if (action === 'delete_question') {
            const { error } = await db.rpc('admin_delete_question', { p_token: token, p_id: payload.id });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        if (action === 'bulk_import') {
            const normalizedItems = Array.isArray(payload.items)
                ? payload.items.map(it => ({
                    ...it,
                    university: normalizeUniversity(it.university || it.stream, 'CU'),
                    stream: normalizeStream(it.stream, 'B.A.'),
                    study_mode: normalizeStudyMode(it.study_mode, 'Exam')
                }))
                : [];
            const { data, error } = await db.rpc('admin_bulk_import', {
                p_token: token,
                p_items: normalizedItems
            });
            if (error) return res.status(400).json({ success: false, error: error.message });

            // Sync university/study_mode for recently imported rows when provided
            await Promise.all(
                normalizedItems
                    .filter(it => it.subject && it.question)
                    .map(it =>
                        syncRowMeta(
                            db,
                            'questions',
                            null,
                            { university: it.university, study_mode: it.study_mode },
                            { subject: String(it.subject).trim(), question: String(it.question).trim() }
                        )
                    )
            );
            return res.status(200).json({ success: true, count: data });
        }

        // Suggestion PDF Actions
        if (action === 'save_suggestion') {
            const university = normalizeUniversity(payload.university || payload.stream, 'CU');
            const stream = normalizeStream(payload.stream, 'B.A.');
            const studyMode = normalizeStudyMode(payload.study_mode, 'Exam');
            const title = String(payload.title || '').trim();
            const fileUrl = String(payload.file_url || '').trim();

            const baseParams = {
                p_token: token,
                p_id: payload.id || null,
                p_title: title,
                p_stream: stream,
                p_subject: String(payload.subject || '').trim(),
                p_semester: String(payload.semester || 'Sem 1').trim(),
                p_paper_type: String(payload.paper_type || 'Major (DSCC)').trim(),
                p_category: String(payload.category || 'Last-Minute Suggestion').trim(),
                p_medium: String(payload.medium || 'Bengali').trim(),
                p_exam_year: String(payload.exam_year || '2026').trim(),
                p_file_url: fileUrl,
                p_description: String(payload.description || '').trim(),
                p_is_featured: Boolean(payload.is_featured),
                p_is_published: payload.is_published !== false,
                p_unlock_code: String(payload.unlock_code || '').trim()
            };

            const { data, error } = await rpcWithStudyModeFallback(
                db,
                'admin_save_suggestion',
                { ...baseParams, p_study_mode: studyMode },
                baseParams
            );
            if (error) return res.status(400).json({ success: false, error: error.message });

            const savedId = extractSavedId(data, payload.id);
            await syncRowMeta(
                db,
                'suggestions',
                savedId,
                { university, study_mode: studyMode },
                { title, file_url: fileUrl }
            );
            return res.status(200).json({ success: true, data });
        }

        if (action === 'toggle_suggestion') {
            const { data, error } = await db.rpc('admin_toggle_suggestion', {
                p_token: token,
                p_id: payload.id,
                p_field: payload.field,
                p_value: Boolean(payload.value)
            });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true, data });
        }

        if (action === 'delete_suggestion') {
            const { error } = await db.rpc('admin_delete_suggestion', { p_token: token, p_id: payload.id });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        // MCQ Actions
        if (action === 'save_mcq') {
            const university = normalizeUniversity(payload.university || payload.stream, 'CU');
            const stream = normalizeStream(payload.stream, 'Common Papers');
            const subject = String(payload.subject || '').trim();
            const question = String(payload.question || '').trim();

            const { data, error } = await db.rpc('admin_save_mcq', {
                p_token: token,
                p_id: payload.id || null,
                p_stream: stream,
                p_subject: subject,
                p_semester: String(payload.semester || 'Sem 1').trim(),
                p_paper_type: String(payload.paper_type || 'CVAC').trim(),
                p_medium: String(payload.medium || 'Bengali').trim(),
                p_chapter: String(payload.chapter || 'General').trim(),
                p_question: question,
                p_option_a: String(payload.option_a || '').trim(),
                p_option_b: String(payload.option_b || '').trim(),
                p_option_c: String(payload.option_c || '').trim(),
                p_option_d: String(payload.option_d || '').trim(),
                p_correct_option: String(payload.correct_option || 'A').trim(),
                p_explanation: String(payload.explanation || '').trim(),
                p_is_published: payload.is_published !== false
            });
            if (error) return res.status(400).json({ success: false, error: error.message });

            const savedId = extractSavedId(data, payload.id);
            await syncRowMeta(db, 'mcqs', savedId, { university }, { subject, question });
            return res.status(200).json({ success: true, data });
        }

        if (action === 'delete_mcq') {
            const { error } = await db.rpc('admin_delete_mcq', { p_token: token, p_id: payload.id });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        // Visual Cheat-Sheets, Syllabus, Polls, Guides
        if (action === 'save_cheatsheet') {
            const university = normalizeUniversity(payload.university || payload.stream, 'CU');
            const stream = normalizeStream(payload.stream, 'B.A.');
            const title = String(payload.title || '').trim();
            const imageUrl = String(payload.image_url || '').trim();

            const { data, error } = await db.rpc('admin_save_cheatsheet', {
                p_token: token,
                p_id: payload.id || null,
                p_title: title,
                p_stream: stream,
                p_subject: String(payload.subject || '').trim(),
                p_semester: String(payload.semester || 'Sem 1').trim(),
                p_paper_type: String(payload.paper_type || 'Major (DSCC)').trim(),
                p_medium: String(payload.medium || 'Bengali').trim(),
                p_image_url: imageUrl,
                p_description: String(payload.description || '').trim(),
                p_is_published: payload.is_published !== false
            });
            if (error) return res.status(400).json({ success: false, error: error.message });

            const savedId = extractSavedId(data, payload.id);
            await syncRowMeta(db, 'cheatsheets', savedId, { university }, { title, image_url: imageUrl });
            return res.status(200).json({ success: true, data });
        }

        if (action === 'delete_cheatsheet') {
            const { error } = await db.rpc('admin_delete_cheatsheet', { p_token: token, p_id: payload.id });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        if (action === 'save_syllabus') {
            const university = normalizeUniversity(payload.university || payload.stream, 'CU');
            const stream = normalizeStream(payload.stream, 'B.A.');
            const subject = String(payload.subject || '').trim();
            const semester = String(payload.semester || 'Sem 1').trim();
            const unitNumber = Math.max(1, Number(payload.unit_number) || 1);
            const unitTitle = String(payload.unit_title || '').trim();

            const { data, error } = await db.rpc('admin_save_syllabus_unit', {
                p_token: token,
                p_id: payload.id || null,
                p_stream: stream,
                p_subject: subject,
                p_semester: semester,
                p_paper_type: String(payload.paper_type || 'Major (DSCC)').trim(),
                p_unit_number: unitNumber,
                p_unit_title: unitTitle,
                p_topics: String(payload.topics || '').trim()
            });
            if (error) return res.status(400).json({ success: false, error: error.message });

            const savedId = extractSavedId(data, payload.id);
            await syncRowMeta(
                db,
                'syllabus_units',
                savedId,
                { university },
                { subject, semester, unit_number: unitNumber, unit_title: unitTitle }
            );
            return res.status(200).json({ success: true, data });
        }

        if (action === 'delete_syllabus') {
            const { error } = await db.rpc('admin_delete_syllabus_unit', { p_token: token, p_id: payload.id });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        if (action === 'save_poll') {
            const { data, error } = await db.rpc('admin_save_poll', {
                p_token: token,
                p_id: payload.id || null,
                p_question: String(payload.question || '').trim(),
                p_option_a: String(payload.option_a || '').trim(),
                p_option_b: String(payload.option_b || '').trim(),
                p_option_c: String(payload.option_c || '').trim(),
                p_option_d: String(payload.option_d || '').trim(),
                p_is_active: payload.is_active !== false
            });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true, data });
        }

        if (action === 'delete_poll') {
            const { error } = await db.rpc('admin_delete_poll', { p_token: token, p_id: payload.id });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        if (action === 'save_guide') {
            const { data, error } = await db.rpc('admin_save_writing_guide', {
                p_token: token,
                p_id: payload.id || null,
                p_title: String(payload.title || '').trim(),
                p_badge: String(payload.badge || 'Strategy').trim(),
                p_content: String(payload.content || '').trim(),
                p_display_order: Number(payload.display_order) || 1,
                p_is_published: payload.is_published !== false
            });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true, data });
        }

        if (action === 'delete_guide') {
            const { error } = await db.rpc('admin_delete_writing_guide', { p_token: token, p_id: payload.id });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        // Student Inbox
        if (action === 'update_request_status') {
            const { error } = await db.rpc('admin_update_request_status', {
                p_token: token,
                p_id: payload.id,
                p_status: String(payload.status || 'pending').trim()
            });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        if (action === 'delete_request') {
            const { error } = await db.rpc('admin_delete_request', { p_token: token, p_id: payload.id });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        // Settings, Notices, Countdowns, Patterns, Departments, Quick Links
        if (action === 'update_settings') {
            const pairs = Object.entries(payload);
            const results = await Promise.all(
                pairs.map(([k, v]) =>
                    db.rpc('admin_update_setting', {
                        p_token: token,
                        p_key: String(k || '').trim(),
                        p_value: String(v || '').trim()
                    })
                )
            );
            const err = results.find(r => r.error)?.error;
            if (err) return res.status(400).json({ success: false, error: err.message });
            return res.status(200).json({ success: true });
        }

        if (action === 'save_notice') {
            const { error } = await db.rpc('admin_save_notice', {
                p_token: token,
                p_id: payload.id || null,
                p_message: String(payload.message || '').trim(),
                p_link_url: String(payload.link_url || '').trim(),
                p_is_active: payload.is_active !== false
            });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        if (action === 'delete_notice') {
            const { error } = await db.rpc('admin_delete_notice', { p_token: token, p_id: payload.id });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        if (action === 'save_countdown') {
            const university = normalizeUniversity(payload.university, 'All Universities', true);
            const stream = normalizeStream(payload.stream, 'All Streams', true);
            const title = String(payload.title || '').trim();

            const { data, error } = await db.rpc('admin_save_countdown', {
                p_token: token,
                p_id: payload.id || null,
                p_title: title,
                p_stream: stream,
                p_semester: String(payload.semester || 'All Semesters').trim(),
                p_exam_date: payload.exam_date,
                p_is_active: payload.is_active !== false
            });
            if (error) return res.status(400).json({ success: false, error: error.message });

            const savedId = extractSavedId(data, payload.id);
            await syncRowMeta(
                db,
                'exam_countdowns',
                savedId,
                { university },
                { title, exam_date: payload.exam_date }
            );
            return res.status(200).json({ success: true });
        }

        if (action === 'delete_countdown') {
            const { error } = await db.rpc('admin_delete_countdown', { p_token: token, p_id: payload.id });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        if (action === 'save_pattern') {
            const university = normalizeUniversity(payload.university || payload.stream, 'CU');
            const stream = normalizeStream(payload.stream, 'B.A.');
            const subject = String(payload.subject || '').trim();
            const semester = String(payload.semester || 'Sem 1').trim();
            const paperType = String(payload.paper_type || 'Major (DSCC)').trim();

            const { data, error } = await db.rpc('admin_save_exam_pattern', {
                p_token: token,
                p_id: payload.id || null,
                p_stream: stream,
                p_subject: subject,
                p_semester: semester,
                p_paper_type: paperType,
                p_total_marks: String(payload.total_marks || '75 Marks').trim(),
                p_pattern_details: String(payload.pattern_details || '').trim()
            });
            if (error) return res.status(400).json({ success: false, error: error.message });

            const savedId = extractSavedId(data, payload.id);
            await syncRowMeta(
                db,
                'exam_patterns',
                savedId,
                { university },
                { stream, subject, semester, paper_type: paperType }
            );
            return res.status(200).json({ success: true });
        }

        if (action === 'delete_pattern') {
            const { error } = await db.rpc('admin_delete_exam_pattern', { p_token: token, p_id: payload.id });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        if (action === 'save_department') {
            const university = normalizeUniversity(payload.university || payload.stream, 'CU');
            const stream = normalizeStream(payload.stream, 'B.A.');
            const name = String(payload.name || '').trim();

            const { data, error } = await db.rpc('admin_save_department', {
                p_token: token,
                p_id: payload.id || null,
                p_stream: stream,
                p_name: name,
                p_icon: String(payload.icon || '📚').trim()
            });
            if (error) return res.status(400).json({ success: false, error: error.message });

            const savedId = extractSavedId(data, payload.id);
            await syncRowMeta(db, 'departments', savedId, { university }, { stream, name });
            return res.status(200).json({ success: true });
        }

        if (action === 'delete_department') {
            const { error } = await db.rpc('admin_delete_department', { p_token: token, p_id: payload.id });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        if (action === 'save_quick_link') {
            const { error } = await db.rpc('admin_save_quick_link', {
                p_token: token,
                p_id: payload.id || null,
                p_title: String(payload.title || '').trim(),
                p_category: String(payload.category || 'CU Official').trim(),
                p_url: String(payload.url || '').trim(),
                p_icon: String(payload.icon || '🔗').trim(),
                p_display_order: Number(payload.display_order) || 1
            });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        if (action === 'delete_quick_link') {
            const { error } = await db.rpc('admin_delete_quick_link', { p_token: token, p_id: payload.id });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        // Analytics & Security
        if (action === 'get_analytics') {
            const { data, error } = await db.rpc('admin_get_analytics', { p_token: token });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true, data });
        }

        if (action === 'change_password') {
            const { data, error } = await db.rpc('admin_change_password', {
                p_token: token,
                p_old_password: String(payload.oldPassword || ''),
                p_new_password: String(payload.newPassword || '')
            });
            if (error) return res.status(400).json({ success: false, error: error.message });
            const result = Array.isArray(data) ? data[0] : data;
            return res.status(200).json(result || { success: false });
        }

        if (action === 'create_user') {
            const { data, error } = await db.rpc('admin_create_user', {
                p_token: token,
                p_username: String(payload.username || '').trim(),
                p_password: String(payload.password || ''),
                p_full_name: String(payload.full_name || '').trim(),
                p_role: String(payload.role || 'co_admin').trim()
            });
            if (error) return res.status(400).json({ success: false, error: error.message });
            const result = Array.isArray(data) ? data[0] : data;
            return res.status(200).json(result || { success: false });
        }

        if (action === 'delete_user') {
            const { error } = await db.rpc('admin_delete_user', {
                p_token: token,
                p_target_id: payload.targetId
            });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        return res.status(400).json({ success: false, error: 'Unknown admin action' });
    } catch (err) {
        return res.status(500).json({ success: false, error: err.message || 'Server error' });
    }
};
