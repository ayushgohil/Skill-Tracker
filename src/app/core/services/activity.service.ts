import { fetchAllRows, type PageResult } from '../supabase-paging';
import { countCompletedTasks } from '../utils/activity';
import { Injectable } from '@angular/core';
import { supabase } from '../supabase.client';
import { AuthService } from './auth.service';
import { CacheService } from './cache.service';

export interface ActivityLog {
    id: string;
    user_id: string;
    date: string; // YYYY-MM-DD
    tasks_completed: number;
    created_at: string;
    updated_at: string;
}

@Injectable({ providedIn: 'root' })
export class ActivityService {

    constructor(
        private auth: AuthService,
        private cacheService: CacheService
    ) {}

    /**
     * Returns today's date as a YYYY-MM-DD string using LOCAL time (not UTC).
     * Critical for users in non-UTC timezones (e.g. IST) where toISOString()
     * could return the previous day's date for hours before midnight UTC.
     */
    getLocalDateStr(date: Date = new Date()): string {
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, '0');
        const d = String(date.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }

    /**
     * Gets activity logs for a specific year.
     */
    async getActivityLogsForYear(year: number): Promise<ActivityLog[]> {
        const userId = await this.auth.ensureUserId();

        const startDateStr = `${year}-01-01`;
        const endDateStr = `${year}-12-31`;

        const { data, error } = await supabase
            .from('activity_logs')
            .select('*')
            .eq('user_id', userId)
            .gte('date', startDateStr)
            .lte('date', endDateStr)
            .order('date', { ascending: true });

        if (error) {
            console.error('Error fetching activity logs (has the migration been run?):', error);
            return []; // Fail gracefully if table doesn't exist yet
        }
        return data as ActivityLog[];
    }

    private pending = Promise.resolve();

    // Fetch across years, including streaks longer than the former 400-day window.
    async getRecentActivityLogs(forceRefresh = false): Promise<ActivityLog[]> {
        await this.pending;
        const userId = await this.auth.ensureUserId();
        const cached = this.cacheService.get('recent_activity_logs');
        if (!forceRefresh && cached) return cached;

        const beforeRead = this.pending;
        const today = this.getLocalDateStr();
        const logs = await this.readAll<ActivityLog>((from, to) => supabase
            .from('activity_logs').select('*', { count: 'exact' })
            .eq('user_id', userId).lte('date', today).order('date').range(from, to));
        if (beforeRead === this.pending && this.auth.currentUser()?.id === userId) {
            this.cacheService.set('recent_activity_logs', logs);
        }
        return logs;
    }

    private async readAll<T>(page: (from: number, to: number) => PromiseLike<PageResult>): Promise<T[]> {
        let expected: number | undefined;
        const rows = await fetchAllRows<T>(async (from, to) => {
            const result = await page(from, to);
            if (result.error) throw result.error;
            expected ??= result.count ?? undefined;
            if (!result.data || result.count !== expected) throw new Error('Activity data changed during read');
            return result;
        });
        if (rows.length !== expected) throw new Error('Incomplete activity data');
        return rows;
    }

    // Serialize snapshots so a slow earlier read cannot overwrite a newer tick.
    syncActivity(): Promise<void> {
        const userId = this.auth.currentUser()?.id;
        const today = this.getLocalDateStr();
        this.cacheService.clear('recent_activity_logs');
        this.pending = this.pending.then(async () => {
            if (!userId || this.auth.currentUser()?.id !== userId) return;
            const [topics, children, prior] = await Promise.all([
                this.readAll<{ topic_id: string }>((from, to) => supabase
                    .from('user_progress').select('topic_id', { count: 'exact' })
                    .eq('user_id', userId).eq('completed', true).order('topic_id').range(from, to)),
                this.readAll<{ topic_id: string; completed: boolean }>((from, to) => supabase
                    .from('subtopics').select('topic_id, completed', { count: 'exact' })
                    .eq('user_id', userId).order('id').range(from, to)),
                supabase.from('activity_logs').select('lifetime_total')
                    .eq('user_id', userId).lt('date', today).not('lifetime_total', 'is', null)
                    .order('date', { ascending: false }).limit(1).maybeSingle()
            ]);
            if (prior.error) throw prior.error;
            if (this.auth.currentUser()?.id !== userId) return;
            const total = countCompletedTasks(topics, children);
            const { error } = await supabase.from('activity_logs').upsert({
                user_id: userId,
                date: today,
                tasks_completed: Math.max(0, total - (prior.data?.lifetime_total ?? 0)),
                lifetime_total: total,
                updated_at: new Date().toISOString()
            }, { onConflict: 'user_id,date' });
            if (error) throw error;
            this.cacheService.clear('recent_activity_logs');
        }).catch(error => console.error('Failed to sync activity log:', error));
        return this.pending;
    }
}
