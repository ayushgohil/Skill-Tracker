import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../core/services/auth.service';
import { CacheService } from '../core/services/cache.service';
import { NetworkStatusService } from '../core/services/network-status.service';
import { ToastService } from '../core/services/toast.service';
import { supabase } from '../core/supabase.client';
import { RevisionPanelComponent } from './revision-panel.component';

describe('Revision dashboard', () => {
    afterEach(() => vi.restoreAllMocks());

    function setup() {
        const online = signal(false);
        const currentUser = signal({ id: 'me' });
        const rows = Array.from({ length: 7 }, (_, i) => ({
            user_id: 'me', topic_id: String(i), version: 'before', zone: 'UTC',
            due_on: '2020-01-0' + (7 - i), reviewed: []
        }));
        TestBed.configureTestingModule({
            imports: [RevisionPanelComponent],
            providers: [
                provideRouter([]),
                { provide: AuthService, useValue: { currentUser } },
                { provide: NetworkStatusService, useValue: { online } }
            ]
        });
        TestBed.inject(CacheService).set('subject_revisions_me', rows);
        const fixture = TestBed.createComponent(RevisionPanelComponent);
        const panel = fixture.componentInstance;
        vi.spyOn(panel, 'refresh').mockResolvedValue();
        fixture.componentRef.setInput('subjects', [{
            id: 's', name: 'Science', topics: rows.map(r => ({ id: r.topic_id, title: 'Topic ' + r.topic_id }))
        }]);
        fixture.detectChanges();
        return { fixture, panel, online, currentUser };
    }

    it('shows the five oldest, expands, disables writes offline and clears on account switch', async () => {
        const { fixture, panel, currentUser } = setup();
        const root: HTMLElement = fixture.nativeElement;
        expect(panel.visible().map(i => i.topic.id)).toEqual(['6', '5', '4', '3', '2']);
        expect(root.textContent).toContain('offline');
        expect(root.querySelector<HTMLButtonElement>('.btn-primary')?.disabled).toBe(true);
        root.querySelector<HTMLButtonElement>('[aria-expanded]')!.click();
        expect(panel.visible()).toHaveLength(7);
        currentUser.set({ id: 'different' });
        fixture.detectChanges();
        expect(panel.due()).toHaveLength(0);
    });

    it('uses the new version for undo and restores the original place in the queue', async () => {
        const { panel, online } = setup();
        online.set(true);
        const row = panel.visible()[0].row;
        const single = vi.fn()
            .mockResolvedValueOnce({ data: { ...row, version: 'after', due_on: null } })
            .mockResolvedValueOnce({ data: { ...row, version: 'restored' } });
        const rpc = vi.spyOn(supabase, 'rpc').mockReturnValue({ single } as any);
        await Promise.all([panel.revise(row), panel.revise(row)]);
        expect(rpc).toHaveBeenCalledTimes(1);
        expect(panel.due()).toHaveLength(6);
        const action = TestBed.inject(ToastService).toasts()[0].action!;
        expect(action.label).toBe('Undo');
        action.handler();
        await Promise.resolve();
        expect(rpc).toHaveBeenLastCalledWith('mark_revision', {
            p_topic_id: '6', p_version: 'after', p_undo: true
        });
        expect(panel.visible()[0].row.version).toBe('restored');
    });
});
