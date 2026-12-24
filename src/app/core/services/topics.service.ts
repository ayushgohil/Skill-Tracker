import { groupById } from '../utils/topic-index';
import { Injectable } from '@angular/core';
import { supabase } from '../supabase.client';
import { fetchAllRows, fetchAllRowsForIds } from '../supabase-paging';
import { Topic, TopicWithProgress, Depth, SubjectWithTopics, Subtopic } from '../models';
import { ActivityService } from './activity.service';
import { CacheService } from './cache.service';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class TopicsService {

    constructor(
        private activityService: ActivityService,
        private cacheService: CacheService,
        private auth: AuthService
    ) {}

    async getSubjectsWithTopics(): Promise<SubjectWithTopics[]> {
        const cacheKey = 'subjects_with_topics';
        const cached = this.cacheService.get(cacheKey);
        if (cached) return cached;

        const userId = await this.auth.ensureUserId();

        this.cacheService.incrementDbCall('getSubjectsWithTopics_batch');

        // Batch-fetch subjects, topics, progress, subtopics, and members in PARALLEL
        // Each list is read page by page: Supabase answers at most 1000 rows per request,
        // and a bigger account would otherwise show wrong totals without any error.
        // (A unique column goes last in each sort so pages never repeat or skip rows.)
        const [subjects, topics, progress, allSubtopics, members] = await Promise.all([
            fetchAllRows<any>((from, to) => supabase
                .from('subjects')
                .select('*', { count: 'exact' })
                .order('order', { ascending: true, nullsFirst: false })
                .order('created_at', { ascending: true })
                .order('id', { ascending: true })
                .range(from, to)),
            fetchAllRows<any>((from, to) => supabase
                .from('topics')
                .select('id, user_id, subject_id, title, depth, starred, order, created_at', { count: 'exact' })
                .order('order', { ascending: true, nullsFirst: false })
                .order('created_at', { ascending: true })
                .order('id', { ascending: true })
                .range(from, to)),
            fetchAllRows<any>((from, to) => supabase
                .from('user_progress')
                .select('topic_id, completed', { count: 'exact' })
                .eq('user_id', userId)
                .order('topic_id', { ascending: true })
                .range(from, to)),
            fetchAllRows<any>((from, to) => supabase
                .from('subtopics')
                .select('id, topic_id, completed', { count: 'exact' })
                .order('order', { ascending: true })
                .order('id', { ascending: true })
                .range(from, to)),
            // Sharing is optional: if this table cannot be read, the dashboard still loads.
            fetchAllRows<any>((from, to) => supabase
                .from('subject_members')
                .select('subject_id, user_id, role', { count: 'exact' })
                .eq('role', 'partner')
                .order('subject_id', { ascending: true })
                .order('user_id', { ascending: true })
                .range(from, to)).catch(() => [] as any[])
        ]);

        const topicsBySubject = groupById(topics, t => t.subject_id);
        const childrenByTopic = groupById(allSubtopics, s => s.topic_id);
        const progressByTopic = new Map(progress.map(p => [p.topic_id, p]));
        const partners = new Map(members.filter(m => m.role === 'partner').map(m => [m.subject_id, m]));

        // Collect partner user IDs to fetch their display names and progress
        const partnerUserIds = new Set<string>();
        const subjectPartnerMap = new Map<string, { partnerId: string; role: 'owner' | 'partner' }>();

        for (const sub of subjects) {
            const isOwner = sub.user_id === userId;
            if (isOwner) {
                const partnerMember = partners.get(sub.id);
                if (partnerMember) {
                    partnerUserIds.add(partnerMember.user_id);
                    subjectPartnerMap.set(sub.id, { partnerId: partnerMember.user_id, role: 'partner' });
                }
            } else {
                // Current user is the partner, so the other person is the owner
                partnerUserIds.add(sub.user_id);
                subjectPartnerMap.set(sub.id, { partnerId: sub.user_id, role: 'owner' });
            }
        }

        // Fetch partner profiles and progress in parallel if shared subjects exist
        const partnerProfileMap = new Map<string, string>();
        const partnerProgressMap = new Map<string, boolean>();

        const partnerByTopic = new Map<string, string>();
        for (const topic of topics) {
            const partner = subjectPartnerMap.get(topic.subject_id);
            if (partner) partnerByTopic.set(topic.id, partner.partnerId);
        }
        if (partnerUserIds.size > 0) {
            const partnerIds = Array.from(partnerUserIds);
            const [profilesRes, partnerProgress] = await Promise.all([
                supabase.rpc('get_partner_profiles', { p_partner_ids: partnerIds }),
                // The topic ids go in small groups: a long list makes the request address too
                // long and the whole request fails.
                fetchAllRowsForIds<any>([...partnerByTopic.keys()], (idChunk, from, to) => supabase
                    .from('user_progress')
                    .select('user_id, topic_id, completed', { count: 'exact' })
                    .in('user_id', [...new Set(idChunk.map(id => partnerByTopic.get(id)!))])
                    .in('topic_id', idChunk)
                    .order('user_id', { ascending: true })
                    .order('topic_id', { ascending: true })
                    .range(from, to), 50).catch(() => [] as any[])
            ]);

            for (const p of (profilesRes.data ?? [])) {
                partnerProfileMap.set(p.id, p.display_name);
            }
            for (const pp of partnerProgress) {
                partnerProgressMap.set(`${pp.user_id}_${pp.topic_id}`, !!pp.completed);
            }
        }

        const result = subjects.map(sub => {
            const isOwner = sub.user_id === userId;
            const partnerInfo = subjectPartnerMap.get(sub.id);
            const isShared = !!partnerInfo;

            const partnerObj = isShared ? {
                id: partnerInfo.partnerId,
                display_name: partnerProfileMap.get(partnerInfo.partnerId) || (isOwner ? 'Study Partner' : 'Subject Creator'),
                role: partnerInfo.role
            } : null;

            const subTopics: TopicWithProgress[] = (topicsBySubject.get(sub.id) ?? [])
                .map(t => {
                    const p = progressByTopic.get(t.id);
                    const topicSubtopics = childrenByTopic.get(t.id) ?? [];
                    const partnerDone = isShared ? partnerProgressMap.get(`${partnerInfo.partnerId}_${t.id}`) ?? false : undefined;

                    return {
                        ...t,
                        completed: topicSubtopics.length ? topicSubtopics.every(s => s.completed) : (p?.completed ?? false),
                        notes: '',
                        subtopics: topicSubtopics as Subtopic[],
                        partner_completed: partnerDone
                    };
                });

            const totalCount = subTopics.reduce((sum, t) =>
                sum + (t.subtopics.length > 0 ? t.subtopics.length : 1), 0);

            const completedCount = subTopics.reduce((sum, t) => {
                if (t.subtopics.length > 0) {
                    return sum + t.subtopics.filter(s => s.completed).length;
                }
                return sum + (t.completed ? 1 : 0);
            }, 0);

            // Partner percent (partner progress is tracked at the topic level)
            let partnerPercent = 0;
            if (isShared && subTopics.length > 0) {
                const partnerCompletedCount = subTopics.reduce((sum, t) => {
                    return sum + (t.partner_completed ? 1 : 0);
                }, 0);
                partnerPercent = Math.round((partnerCompletedCount / subTopics.length) * 100);
            }

            return {
                ...sub,
                is_shared: isShared,
                is_owner: isOwner,
                partner: partnerObj,
                partner_percent: partnerPercent,
                topics: subTopics,
                completedCount,
                totalCount,
                percent: totalCount ? Math.round((completedCount / totalCount) * 100) : 0
            };
        });

        this.cacheService.set(cacheKey, result);
        // Pre-warm individual subject caches so navigating to any subject is instant (0ms)
        for (const sub of result) {
            this.cacheService.set(`subject_${sub.id}`, sub);
        }
        return result;
    }

    async addTopic(subjectId: string, title: string, depth: Depth): Promise<Topic> {
        this.cacheService.incrementDbCall('addTopic');
        const userId = await this.auth.ensureUserId();

        // Get current topic count in this subject for ordering across both partners
        const { count } = await supabase
            .from('topics')
            .select('*', { count: 'exact', head: true })
            .eq('subject_id', subjectId);

        const { data, error } = await supabase
            .from('topics')
            .insert({ subject_id: subjectId, title, depth, user_id: userId, order: count ?? 0 })
            .select()
            .single();
        if (error) throw error;
        this.cacheService.clearSubjects();
        return data as Topic;
    }

    async pasteTopics(subjectId: string, titles: string[], depth: Depth): Promise<Topic[]> {
        if (!titles.length) return [];
        this.cacheService.incrementDbCall('pasteTopics');
        const { data, error } = await supabase.rpc('paste_topics', {
            p_subject_id: subjectId,
            p_titles: titles,
            p_depth: depth
        });
        if (error) throw error;
        this.cacheService.clearSubjects();
        return data as Topic[];
    }

    async updateTopicsOrder(orderedTopics: Topic[]): Promise<void> {
        this.cacheService.incrementDbCall('updateTopicsOrder');
        if (!orderedTopics.length) return;
        const { error } = await supabase.rpc('reorder_items', {
            p_kind: 'topics',
            p_ids: orderedTopics.map(item => item.id)
        });
        if (error) throw error;
        this.cacheService.clearSubjects();
    }

    async updateTopic(id: string, title: string, depth: Depth): Promise<void> {
        this.cacheService.incrementDbCall('updateTopic');
        const { error } = await supabase
            .from('topics')
            .update({ title, depth })
            .eq('id', id);
        if (error) throw error;
        this.cacheService.clearSubjects();
    }

    async deleteTopic(id: string): Promise<void> {
        this.cacheService.incrementDbCall('deleteTopic');
        const { error } = await supabase
            .from('topics')
            .delete()
            .eq('id', id);
        if (error) throw error;
        this.cacheService.clearSubjects();
    }

    // Reserve the position before awaiting authentication. A rejected write must
    // still reach its caller without blocking the next edit for this topic.
    private readonly pendingWrites = new Map<string, Promise<void>>();

    upsertProgress(topicId: string, change: { notes: string } | { completed: boolean }): Promise<void> {
        const userId = this.auth.currentUser()?.id;
        if (!userId) return Promise.reject(new Error('Sign in before saving progress.'));
        const key = `${userId}:${topicId}`;
        const previous = this.pendingWrites.get(key) ?? Promise.resolve();
        const write = previous.then(async () => {
            if (this.auth.currentUser()?.id !== userId) throw new Error('Account changed before saving.');
            this.cacheService.incrementDbCall('upsertProgress');
            // Only update the edited column. A checkbox may hold an older copy of the notes.
            // Only the new client enrolls fresh completions. A missing RPC means
            // the migration was rolled back or has not been installed yet.
            const result = 'completed' in change ? await supabase.rpc('revision_progress', {
                p_topic_id: topicId, p_completed: change.completed,
                p_zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
            }) : null;
            const { error } = result && result.error?.code !== 'PGRST202' ? result : await supabase.from('user_progress').upsert({
                user_id: userId,
                topic_id: topicId,
                ...change,
                updated_at: new Date().toISOString()
            }, { onConflict: 'user_id,topic_id' });
            if (error) throw error;
            this.cacheService.clearSubjects();
            if ('completed' in change) void this.activityService.syncActivity();
        });

        const release = () => {
            if (this.pendingWrites.get(key) === tail) this.pendingWrites.delete(key);
        };
        const tail = write.then(release, release);
        this.pendingWrites.set(key, tail);
        return write;
    }
}
