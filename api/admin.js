const { getSupabaseAdmin, parseJsonBody } = require('./_supabase');

module.exports = async function handler(req, res) {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    try {
        const db = getSupabaseAdmin();
        const token = req.headers['x-admin-token'] || '';
        const { action, payload = {} } = parseJsonBody(req);

        // Auth Actions
        if (action === 'login') {
            const { data, error } = await db.rpc('admin_login', {
                p_username: payload.username || '',
                p_password: payload.password || ''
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
                    db.from('syllabus_units').select('*').order('subject').order('unit_number'),
                    db.rpc('admin_list_polls', { p_token: token }),
                    db.rpc('admin_list_writing_guides', { p_token: token }),
                    db.from('quick_links').select('*').order('display_order'),
                    db.from('departments').select('*').order('stream').order('name'),
                    db.rpc('admin_list_notices', { p_token: token }),
                    db.rpc('admin_list_countdowns', { p_token: token }),
                    db.from('exam_patterns').select('*').order('subject'),
                    db.rpc('admin_list_requests', { p_token: token }),
                    db.from('site_settings').select('*'),
                    db.rpc('admin_list_users', { p_token: token }),
                    db.rpc('admin_list_activity_logs', { p_token: token, p_limit: 50 })
                ]);

            return res.status(200).json({
                success: true,
                questions: qRes.data || [],
                suggestions: sRes.data || [],
                mcqs: mRes.data || [],
                cheatsheets: chRes.data || [],
                syllabus: sylRes.data || [],
                polls: pRes.data || [],
                guides: gRes.data || [],
                quickLinks: qlRes.data || [],
                departments: dRes.data || [],
                notices: nRes.data || [],
                countdowns: cdRes.data || [],
                patterns: patRes.data || [],
                requests: reqRes.data || [],
                settings: setRes.data || [],
                users: usrRes.data || [],
                logs: logRes.data || []
            });
        }

        // Q&A Actions
        if (action === 'save_question') {
            const { data, error } = await db.rpc('admin_save_question', {
                p_token: token,
                p_id: payload.id || null,
                p_stream: payload.stream || 'B.A.',
                p_subject: payload.subject || '',
                p_semester: payload.semester || 'Sem 1',
                p_paper_type: payload.paper_type || 'Major (DSCC)',
                p_paper_code: payload.paper_code || '',
                p_medium: payload.medium || 'Bengali',
                p_chapter: payload.chapter || '',
                p_question: payload.question || '',
                p_answer: payload.answer || '',
                p_marks: payload.marks || '',
                p_pyq_year: payload.pyq_year || '',
                p_priority: payload.priority || 'normal',
                p_is_important: Boolean(payload.is_important),
                p_is_published: payload.is_published !== false,
                p_image_url: payload.image_url || '',
                p_video_url: payload.video_url || ''
            });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true, data });
        }

        if (action === 'toggle_question') {
            const { data, error } = await db.rpc('admin_toggle_question', {
                p_token: token, p_id: payload.id, p_field: payload.field, p_value: Boolean(payload.value)
            });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true, data });
        }

        if (action === 'bulk_action_questions') {
            const { data, error } = await db.rpc('admin_bulk_action_questions', {
                p_token: token, p_ids: payload.ids || [], p_action: payload.bulkAction || ''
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
            const { data, error } = await db.rpc('admin_bulk_import', { p_token: token, p_items: payload.items || [] });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true, count: data });
        }

        // Suggestion PDF Actions
        if (action === 'save_suggestion') {
            const { data, error } = await db.rpc('admin_save_suggestion', {
                p_token: token,
                p_id: payload.id || null,
                p_title: payload.title || '',
                p_stream: payload.stream || 'B.A.',
                p_subject: payload.subject || '',
                p_semester: payload.semester || 'Sem 1',
                p_paper_type: payload.paper_type || 'Major (DSCC)',
                p_category: payload.category || 'Last-Minute Suggestion',
                p_medium: payload.medium || 'Bengali',
                p_exam_year: payload.exam_year || '2026',
                p_file_url: payload.file_url || '',
                p_description: payload.description || '',
                p_is_featured: Boolean(payload.is_featured),
                p_is_published: payload.is_published !== false,
                p_unlock_code: payload.unlock_code || ''
            });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true, data });
        }

        if (action === 'toggle_suggestion') {
            const { data, error } = await db.rpc('admin_toggle_suggestion', {
                p_token: token, p_id: payload.id, p_field: payload.field, p_value: Boolean(payload.value)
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
            const { data, error } = await db.rpc('admin_save_mcq', {
                p_token: token,
                p_id: payload.id || null,
                p_stream: payload.stream || 'Common Papers',
                p_subject: payload.subject || '',
                p_semester: payload.semester || 'Sem 1',
                p_paper_type: payload.paper_type || 'CVAC',
                p_medium: payload.medium || 'Bengali',
                p_chapter: payload.chapter || 'General',
                p_question: payload.question || '',
                p_option_a: payload.option_a || '',
                p_option_b: payload.option_b || '',
                p_option_c: payload.option_c || '',
                p_option_d: payload.option_d || '',
                p_correct_option: payload.correct_option || 'A',
                p_explanation: payload.explanation || '',
                p_is_published: payload.is_published !== false
            });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true, data });
        }

        if (action === 'delete_mcq') {
            const { error } = await db.rpc('admin_delete_mcq', { p_token: token, p_id: payload.id });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        // Visual Cheat-Sheets, Syllabus, Polls, Guides
        if (action === 'save_cheatsheet') {
            const { data, error } = await db.rpc('admin_save_cheatsheet', {
                p_token: token, p_id: payload.id || null,
                p_title: payload.title || '', p_stream: payload.stream || 'B.A.',
                p_subject: payload.subject || '', p_semester: payload.semester || 'Sem 1',
                p_paper_type: payload.paper_type || 'Major (DSCC)', p_medium: payload.medium || 'Bengali',
                p_image_url: payload.image_url || '', p_description: payload.description || '',
                p_is_published: true
            });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true, data });
        }

        if (action === 'delete_cheatsheet') {
            const { error } = await db.rpc('admin_delete_cheatsheet', { p_token: token, p_id: payload.id });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        if (action === 'save_syllabus') {
            const { data, error } = await db.rpc('admin_save_syllabus_unit', {
                p_token: token, p_id: payload.id || null,
                p_stream: payload.stream || 'B.A.', p_subject: payload.subject || '',
                p_semester: payload.semester || 'Sem 1', p_paper_type: payload.paper_type || 'Major (DSCC)',
                p_unit_number: Number(payload.unit_number) || 1,
                p_unit_title: payload.unit_title || '', p_topics: payload.topics || ''
            });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true, data });
        }

        if (action === 'delete_syllabus') {
            const { error } = await db.rpc('admin_delete_syllabus_unit', { p_token: token, p_id: payload.id });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        if (action === 'save_poll') {
            const { data, error } = await db.rpc('admin_save_poll', {
                p_token: token, p_id: payload.id || null,
                p_question: payload.question || '',
                p_option_a: payload.option_a || '', p_option_b: payload.option_b || '',
                p_option_c: payload.option_c || '', p_option_d: payload.option_d || '',
                p_is_active: true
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
                p_token: token, p_id: payload.id || null,
                p_title: payload.title || '', p_badge: payload.badge || 'Strategy',
                p_content: payload.content || '', p_display_order: 1, p_is_published: true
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
                p_token: token, p_id: payload.id, p_status: payload.status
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
                pairs.map(([k, v]) => db.rpc('admin_update_setting', { p_token: token, p_key: k, p_value: String(v || '') }))
            );
            const err = results.find(r => r.error)?.error;
            if (err) return res.status(400).json({ success: false, error: err.message });
            return res.status(200).json({ success: true });
        }

        if (action === 'save_notice') {
            const { error } = await db.rpc('admin_save_notice', {
                p_token: token, p_id: payload.id || null,
                p_message: payload.message || '', p_link_url: payload.link_url || '',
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
            const { error } = await db.rpc('admin_save_countdown', {
                p_token: token, p_id: payload.id || null,
                p_title: payload.title || '', p_stream: payload.stream || 'All Streams',
                p_semester: payload.semester || 'All Semesters',
                p_exam_date: payload.exam_date, p_is_active: true
            });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        if (action === 'delete_countdown') {
            const { error } = await db.rpc('admin_delete_countdown', { p_token: token, p_id: payload.id });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        if (action === 'save_pattern') {
            const { error } = await db.rpc('admin_save_exam_pattern', {
                p_token: token, p_id: payload.id || null,
                p_stream: payload.stream || 'B.A.', p_subject: payload.subject || '',
                p_semester: payload.semester || 'Sem 1', p_paper_type: payload.paper_type || 'Major (DSCC)',
                p_total_marks: payload.total_marks || '75 Marks', p_pattern_details: payload.pattern_details || ''
            });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        if (action === 'delete_pattern') {
            const { error } = await db.rpc('admin_delete_exam_pattern', { p_token: token, p_id: payload.id });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        if (action === 'save_department') {
            const { error } = await db.rpc('admin_save_department', {
                p_token: token, p_id: payload.id || null,
                p_stream: payload.stream || 'B.A.', p_name: payload.name || '', p_icon: payload.icon || '📚'
            });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        if (action === 'delete_department') {
            const { error } = await db.rpc('admin_delete_department', { p_token: token, p_id: payload.id });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        if (action === 'save_quick_link') {
            const { error } = await db.rpc('admin_save_quick_link', {
                p_token: token, p_id: payload.id || null,
                p_title: payload.title || '', p_category: payload.category || 'CU Official',
                p_url: payload.url || '', p_icon: payload.icon || '🔗', p_display_order: 1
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
                p_token: token, p_old_password: payload.oldPassword || '', p_new_password: payload.newPassword || ''
            });
            if (error) return res.status(400).json({ success: false, error: error.message });
            const result = Array.isArray(data) ? data[0] : data;
            return res.status(200).json(result || { success: false });
        }

        if (action === 'create_user') {
            const { data, error } = await db.rpc('admin_create_user', {
                p_token: token,
                p_username: payload.username || '', p_password: payload.password || '',
                p_full_name: payload.full_name || '', p_role: payload.role || 'co_admin'
            });
            if (error) return res.status(400).json({ success: false, error: error.message });
            const result = Array.isArray(data) ? data[0] : data;
            return res.status(200).json(result || { success: false });
        }

        if (action === 'delete_user') {
            const { error } = await db.rpc('admin_delete_user', { p_token: token, p_target_id: payload.targetId });
            if (error) return res.status(400).json({ success: false, error: error.message });
            return res.status(200).json({ success: true });
        }

        return res.status(400).json({ success: false, error: 'Unknown admin action' });
    } catch (err) {
        return res.status(500).json({ success: false, error: err.message || 'Server error' });
    }
};
