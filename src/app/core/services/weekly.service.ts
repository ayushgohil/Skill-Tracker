import { Injectable } from '@angular/core';
import { supabase } from '../supabase.client';
import { fetchAllRows, fetchAllRowsForIds } from '../supabase-paging';
import { AuthService } from './auth.service';
import { CacheService } from './cache.service';
import {
    WeeklyReview,
    TopicWithProgress,
    StarredTopic,
    SubjectWithTopics,
    Subject,
    Subtopic
} from '../models';

@Injectable({ providedIn: 'root' })
export class WeeklyService {

    constructor(
        private auth: AuthService,
        private cacheService: CacheService
    ) {}

    // ── Helpers ───────────────────────────────────────
    private monday(date: Date): Date {
        const start = new Date(date);
        start.setDate(start.getDate() - (start.getDay() + 6) % 7);
        start.setHours(0, 0, 0, 0);
        return start;
    }

    getWeekStart(date = new Date()): string {
        const start = this.monday(date);
        const month = String(start.getMonth() + 1).padStart(2, '0');
        const day = String(start.getDate()).padStart(2, '0');
        return `${start.getFullYear()}-${month}-${day}`;
    }

    weekBounds(date = new Date()) {
        const start = this.monday(date);
        const end = new Date(start);
        end.setDate(end.getDate() + 7);
        return { start: start.toISOString(), end: end.toISOString() };
    }

    // ── Last review ───────────────────────────────────
    async getLastReview(): Promise<WeeklyReview | null> {
        const userId = await this.auth.ensureUserId();
        const { data, error } = await supabase
            .from('weekly_reviews')
            .select('*')
            .eq('user_id', userId)
            .order('completed_at', { ascending: false })
            .limit(1);
        if (error) throw error;
        return data && data.length > 0 ? data[0] as WeeklyReview : null;
    }

    // ── Is review due? ────────────────────────────────
    async isReviewDue(): Promise<boolean> {
        const last = await this.getLastReview();
        return last?.week_start !== this.getWeekStart();
    }

    // ── Topics completed this week ────────────────────
    async getCompletedThisWeek(): Promise<TopicWithProgress[]> {
        const userId = await this.auth.ensureUserId();
        const { start, end } = this.weekBounds();
        const progress = await fetchAllRows<{ topic_id: string; notes: string }>((from, to) => supabase
            .from('user_progress')
            .select('topic_id, notes', { count: 'exact' })
            .eq('user_id', userId)
            .eq('completed', true)
            .gte('completed_at', start)
            .lt('completed_at', end)
            .order('topic_id')
            .range(from, to));
        if (!progress.length) return [];

        const topicIds = progress.map(p => p.topic_id);

        // 2. Get matching topics (ids in small groups so the request address stays short)
        const topics = await fetchAllRowsForIds<any>(topicIds, (idChunk, from, to) => supabase
            .from('topics')
            .select('*', { count: 'exact' })
            .in('id', idChunk)
            .order('id', { ascending: true })
            .range(from, to));

        // 3. Merge
        return (topics ?? []).map(t => {
            const p = progress.find(pr => pr.topic_id === t.id);
            return {
                ...t,
                completed: true,
                notes: p?.notes ?? '',
                subtopics: []
            };
        });
    }

    // ── Current week's starred topics ─────────────────
    async getCurrentStarredTopics(): Promise<StarredTopic[]> {
        const userId = await this.auth.ensureUserId();
        const weekStart = this.getWeekStart();

        const { data: goals, error: goalErr } = await supabase
            .from('weekly_goals')
            .select('topic_id')
            .eq('user_id', userId)
            .eq('week_start', weekStart);
        if (goalErr) throw goalErr;
        if (!goals || goals.length === 0) return [];

        const topicIds = goals.map(g => g.topic_id);

        const [topicsRes, subjectsRes, progressRes] = await Promise.all([
            supabase.from('topics').select('id, user_id, subject_id, title, depth, starred, created_at').in('id', topicIds),
            supabase.from('subjects').select('id, name, color').eq('user_id', userId),
            supabase.from('user_progress').select('topic_id, completed, notes').eq('user_id', userId).in('topic_id', topicIds)
        ]);

        if (topicsRes.error) throw topicsRes.error;
        if (subjectsRes.error) throw subjectsRes.error;
        if (progressRes.error) throw progressRes.error;

        const subjects = subjectsRes.data ?? [];
        const progress = progressRes.data ?? [];

        return (topicsRes.data ?? []).map(t => {
            const sub = subjects.find(s => s.id === t.subject_id);
            const p = progress.find(pr => pr.topic_id === t.id);
            return {
                ...t,
                completed: p?.completed ?? false,
                notes: p?.notes ?? '',
                subtopics: [],
                subject_name: sub?.name ?? '',
                subject_color: sub?.color ?? '#71717a'
            };
        });
    }

    // ── Incomplete topics across all subjects ─────────
    async getIncompleteTopicsAllSubjects(): Promise<StarredTopic[]> {
        const userId = await this.auth.ensureUserId();

        // Batch fetch all data
        // Page by page: Supabase answers at most 1000 rows per request (see supabase-paging.ts)
        const [subjects, topics, progress] = await Promise.all([
            fetchAllRows<any>((from, to) => supabase.from('subjects').select('id, name, color', { count: 'exact' })
                .eq('user_id', userId).order('name').order('id').range(from, to)),
            fetchAllRows<any>((from, to) => supabase.from('topics')
                .select('id, user_id, subject_id, title, depth, starred, created_at', { count: 'exact' })
                .eq('user_id', userId).order('title').order('id').range(from, to)),
            fetchAllRows<any>((from, to) => supabase.from('user_progress').select('topic_id, completed', { count: 'exact' })
                .eq('user_id', userId).order('topic_id').range(from, to))
        ]);

        // Filter to incomplete topics (no progress row = incomplete, completed=false = incomplete)
        const incomplete = topics.filter(t => {
            const p = progress.find(pr => pr.topic_id === t.id);
            return !p || !p.completed;
        });

        // Map to StarredTopic, sorted by subject name then title
        return incomplete
            .map(t => {
                const sub = subjects.find(s => s.id === t.subject_id);
                const p = progress.find(pr => pr.topic_id === t.id);
                return {
                    ...t,
                    completed: false,
                    notes: '',
                    subtopics: [] as Subtopic[],
                    subject_name: sub?.name ?? '',
                    subject_color: sub?.color ?? '#71717a'
                };
            })
            .sort((a, b) =>
                a.subject_name.localeCompare(b.subject_name) ||
                a.title.localeCompare(b.title)
            );
    }

    // ── Save weekly review ────────────────────────────
    async saveWeeklyReview(starredTopicIds: string[]): Promise<void> {
        if (!starredTopicIds.length || starredTopicIds.length > 3 || new Set(starredTopicIds).size !== starredTopicIds.length) {
            throw new Error('Choose one to three distinct topics.');
        }
        const { error } = await supabase.rpc('save_weekly_review', {
            p_week_start: this.getWeekStart(),
            p_topic_ids: starredTopicIds
        });
        if (error) throw error;
        this.cacheService.clearSubjects();
    }

    // ── Weakest subject (pure computation) ────────────
    getWeakestSubject(subjects: SubjectWithTopics[]): Subject | null {
        const withTopics = subjects.filter(s => s.totalCount > 0);
        if (withTopics.length === 0) return null;
        return withTopics.reduce((min, s) =>
            s.percent < min.percent ? s : min
        );
    }
}
