import { signal } from '@angular/core';
import { fetchAllRows } from '../core/supabase-paging';
import { supabase } from '../core/supabase.client';

export interface ContentHit {
    topic_id: string;
    source: 'note' | 'file';
    excerpt: string;
    match_start: number;
    match_length: number;
}

export async function searchContent(query: string, abort: AbortSignal) {
    return fetchAllRows<ContentHit>((from, to) => supabase
        .rpc('search_topic_content', { p_query: query }, { count: 'exact' })
        .order('topic_id').order('source').order('excerpt').order('match_start').order('match_length')
        .range(from, to).abortSignal(abort));
}

// PostgreSQL offsets count Unicode characters, not JavaScript UTF-16 units.
export function highlight(hit: ContentHit) {
    const chars = Array.from(hit.excerpt);
    const start = hit.match_start;
    const end = start + hit.match_length;
    return {
        label: hit.source === 'note' ? 'Note' : 'File',
        before: chars.slice(0, start).join(''),
        match: chars.slice(start, end).join(''),
        after: chars.slice(end).join('')
    };
}

export class ContentSearch {
    readonly results = signal(new Map<string, ContentHit[]>());
    readonly pending = signal(false);
    readonly message = signal('');

    constructor(private request = searchContent) {}

    // Called from an Angular effect. Its cleanup runs on changes and destruction.
    schedule(query: string, online: boolean) {
        this.results.set(new Map());
        this.pending.set(!!query && online);
        this.message.set(query && !online ? 'Searching titles only. Notes and files need a connection.' : '');
        if (!query || !online) return;

        const controller = new AbortController();
        const timer = setTimeout(async () => {
            try {
                const hits = await this.request(query, controller.signal);
                if (controller.signal.aborted) return;
                const groups = new Map<string, ContentHit[]>();
                for (const hit of hits) {
                    const group = groups.get(hit.topic_id) ?? [];
                    group.push(hit);
                    groups.set(hit.topic_id, group);
                }
                this.results.set(groups);
            } catch {
                if (!controller.signal.aborted) {
                    this.message.set('Showing title matches only. Could not search notes and files. Check your connection.');
                }
            } finally {
                if (!controller.signal.aborted) this.pending.set(false);
            }
        }, 300);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }
}
