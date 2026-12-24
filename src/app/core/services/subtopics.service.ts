import { fetchAllRows } from '../supabase-paging';
// src/app/core/services/subtopics.service.ts
import { Injectable } from '@angular/core';
import { supabase } from '../supabase.client';
import { Subtopic } from '../models';
import { ActivityService } from './activity.service';
import { AuthService } from './auth.service';
import { CacheService } from './cache.service';

@Injectable({ providedIn: 'root' })
export class SubtopicsService {

    constructor(private activityService: ActivityService, private cacheService: CacheService, private auth: AuthService) {}

    async getSubtopicsForTopic(topicId: string): Promise<Subtopic[]> {
        const cacheKey = `subtopics_for_topic_${topicId}`;
        const cached = this.cacheService.get(cacheKey);
        if (cached) return cached;

        this.cacheService.incrementDbCall('getSubtopicsForTopic');
        const data = await fetchAllRows<Subtopic>((from, to) => supabase
            .from('subtopics')
            .select('*', { count: 'exact' })
            .eq('topic_id', topicId)
            .order('order', { ascending: true })
            .order('id').range(from, to));

        this.cacheService.set(cacheKey, data as Subtopic[]);
        return data as Subtopic[];
    }

    private readonly pending = new Map<string, Promise<void>>();

    // The RPC commits both rows together. Queue locally so clicks arrive in order.
    private change(topicId: string, params: Record<string, unknown>): Promise<Subtopic> {
        const userId = this.auth.currentUser()?.id;
        if (!userId) return Promise.reject(new Error('Sign in before editing subtopics.'));
        const key = `${userId}:${topicId}`;
        const previous = this.pending.get(key) ?? Promise.resolve();
        const write = previous.then(async () => {
            if (this.auth.currentUser()?.id !== userId) throw new Error('Account changed.');
            this.cacheService.incrementDbCall('change_subtopic');
            const args = { p_topic_id: topicId, ...params };
            const result = await supabase.rpc('revision_progress', {
                ...args, p_zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
            });
            const { data, error } = result.error?.code === 'PGRST202'
                ? await supabase.rpc('change_subtopic', args) : result;
            if (error) throw error;
            this.cacheService.clearSubjects();
            this.cacheService.clear(`subtopics_for_topic_${topicId}`);
            void this.activityService.syncActivity();
            return data as Subtopic;
        });
        const release = () => {
            if (this.pending.get(key) === tail) this.pending.delete(key);
        };
        const tail = write.then(release, release);
        this.pending.set(key, tail);
        return write;
    }

    addSubtopic(topicId: string, title: string): Promise<Subtopic> {
        return this.change(topicId, { p_action: 'add', p_title: title });
    }

    async toggleSubtopic(topicId: string, id: string, completed: boolean): Promise<void> {
        await this.change(topicId, { p_action: 'toggle', p_child_id: id, p_completed: completed });
    }

    async deleteSubtopic(topicId: string, id: string): Promise<void> {
        await this.change(topicId, { p_action: 'delete', p_child_id: id });
    }

    async updateSubtopicNotes(id: string, notes: string): Promise<void> {
        this.cacheService.incrementDbCall('updateSubtopicNotes');
        const { error } = await supabase
            .from('subtopics')
            .update({ notes })
            .eq('id', id);
        if (error) throw error;
        this.cacheService.clearSubjects();
    }
}
