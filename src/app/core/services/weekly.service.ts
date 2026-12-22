import { Injectable } from '@angular/core';
import { supabase } from '../supabase.client';
import { fetchAllRows } from '../supabase-paging';
import { AuthService } from './auth.service';
import { CacheService } from './cache.service';
import {
    WeeklyReview,
    SubjectWithTopics,
    Subject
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
    async getCompletedThisWeek(): Promise<string[]> {
        const userId = await this.auth.ensureUserId();
        const { start, end } = this.weekBounds();
        const rows = await fetchAllRows<{ topic_id: string }>((from, to) => supabase
            .from('user_progress')
            .select('topic_id', { count: 'exact' })
            .eq('user_id', userId)
            .eq('completed', true)
            .gte('completed_at', start)
            .lt('completed_at', end)
            .order('topic_id')
            .range(from, to));
        return rows.map(row => row.topic_id);
    }

    // Subject data already contains topic, progress and color information.
    async getCurrentFocus() {
        const userId = await this.auth.ensureUserId();
        const weekStart = this.getWeekStart();
        const goals = await fetchAllRows<{ topic_id: string }>((from, to) => supabase
            .from('weekly_goals').select('topic_id', { count: 'exact' })
            .eq('user_id', userId).eq('week_start', weekStart)
            .order('topic_id').range(from, to));
        return { userId, ids: new Set(goals.map(g => g.topic_id)) };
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
