import { Component, computed, DestroyRef, effect, HostListener, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Revision, SubjectWithTopics } from '../core/models';
import { CacheService } from '../core/services/cache.service';
import { AuthService } from '../core/services/auth.service';
import { NetworkStatusService } from '../core/services/network-status.service';
import { ToastService } from '../core/services/toast.service';
import { supabase } from '../core/supabase.client';
import { fetchAllRows } from '../core/supabase-paging';
import { dueRevisions } from './revision-list';

@Component({
    selector: 'app-revision-panel',
    imports: [RouterLink],
    templateUrl: './revision-panel.component.html'
})
export class RevisionPanelComponent {
    readonly subjects = input.required<SubjectWithTopics[]>();
    readonly network = inject(NetworkStatusService);
    private readonly cache = inject(CacheService);
    private readonly auth = inject(AuthService);
    private readonly toast = inject(ToastService);
    private readonly rows = signal<Revision[]>([]);
    private readonly now = signal(new Date());
    private request = 0;
    readonly expanded = signal(false);
    readonly busy = signal(new Set<string>());
    readonly due = computed(() => dueRevisions(this.rows(), this.subjects(), this.now()));
    readonly visible = computed(() => this.expanded() ? this.due() : this.due().slice(0, 5));
    readonly failed = signal(false);

    constructor() {
        effect(() => {
            const id = this.auth.currentUser()?.id;
            this.request++;
            // Use the same per-session cache as the subject list. Sign-out and
            // subject changes invalidate it; no private titles go to local storage.
            this.rows.set(id ? this.cache.get('subject_revisions_' + id) ?? [] : []);
            this.failed.set(false);
            this.expanded.set(false);
            if (id) void this.refresh();
        });
        // Re-evaluate local calendar dates even when the dashboard stays open overnight.
        const timer = setInterval(() => this.now.set(new Date()), 60_000);
        inject(DestroyRef).onDestroy(() => {
            clearInterval(timer);
            this.request++;
        });
    }

    @HostListener('window:online')
    @HostListener('window:focus')
    async refresh() {
        this.now.set(new Date());
        const userId = this.auth.currentUser()?.id;
        if (!userId || !navigator.onLine) return;
        const request = ++this.request;
        try {
            const rows = await fetchAllRows<Revision>((from, to) => supabase
                .from('active_revisions').select('*', { count: 'exact' })
                .eq('user_id', userId).not('due_on', 'is', null)
                .order('due_on').order('topic_id').range(from, to));
            if (request !== this.request) return;
            this.cache.set('subject_revisions_' + userId, rows);
            this.rows.set(rows);
            this.failed.set(false);
        } catch {
            if (request === this.request) this.failed.set(true);
        }
    }

    async revise(row: Revision, undo = false) {
        if (this.busy().has(row.topic_id) || this.auth.currentUser()?.id !== row.user_id) return;
        if (!this.network.online()) {
            this.toast.info('Reconnect to save revision changes.');
            return;
        }
        this.busy.update(ids => new Set(ids).add(row.topic_id));
        try {
            const { data, error } = await supabase.rpc('mark_revision', {
                p_topic_id: row.topic_id, p_version: row.version, p_undo: undo
            }).single<Revision>();
            if (error || !data) throw error;
            if (this.auth.currentUser()?.id !== row.user_id) return;
            this.request++;
            this.rows.update(rows => [...rows.filter(r => r.topic_id !== row.topic_id), data]);
            this.cache.set('subject_revisions_' + row.user_id, this.rows());
            if (!undo) {
                this.toast.show(data.due_on ? 'Marked as revised.' : 'All three revisions complete.',
                    'success', 8000, { label: 'Undo', handler: () => void this.revise(data, true) });
            }
        } catch {
            this.toast.error(this.network.describeFailure(undo ? 'undo the revision' : 'save the revision'));
            void this.refresh();
        } finally {
            this.busy.update(ids => {
                const next = new Set(ids);
                next.delete(row.topic_id);
                return next;
            });
        }
    }
}
