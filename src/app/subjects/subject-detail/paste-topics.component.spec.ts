import { TestBed } from '@angular/core/testing';
import { NetworkStatusService } from '../../core/services/network-status.service';
import { TopicsService } from '../../core/services/topics.service';
import { PasteTopicsComponent } from './paste-topics.component';

describe('PasteTopicsComponent', () => {
    function setup() {
        const pasteTopics = vi.fn();
        TestBed.configureTestingModule({
            imports: [PasteTopicsComponent],
            providers: [
                { provide: TopicsService, useValue: { pasteTopics } },
                { provide: NetworkStatusService, useValue: { describeFailure: () => 'Offline.' } }
            ]
        });
        const fixture = TestBed.createComponent(PasteTopicsComponent);
        fixture.componentRef.setInput('subjectId', 's');
        fixture.componentRef.setInput('topics', [{ title: 'Arrays' }]);
        const dialog = fixture.nativeElement.querySelector('dialog');
        dialog.showModal = vi.fn();
        dialog.close = vi.fn();
        fixture.detectChanges();
        return { component: fixture.componentInstance, pasteTopics };
    }

    it('saves the edited preview once and returns only the inserted topics', async () => {
        const { component, pasteTopics } = setup();
        component.updateSource('1. Arrays\n2. Stacks\n- stacks\n- Remove');
        component.edit(3, null);
        component.edit(2, 'Queues');
        expect(component.count()).toBe(2);
        component.depth = 'deep';
        const added = vi.fn();
        component.added.subscribe(added);
        const data = [{ title: 'Stacks' }, { title: 'Queues' }];
        pasteTopics.mockResolvedValue(data);
        await Promise.all([component.save(), component.save()]);
        expect(pasteTopics).toHaveBeenCalledExactlyOnceWith('s', ['Stacks', 'Queues'], 'deep');
        expect(added).toHaveBeenCalledExactlyOnceWith(data);
    });

    it('prevents empty submissions and retains the list after a failed save', async () => {
        const { component, pasteTopics } = setup();
        component.updateSource('ARRAYS');
        await component.save();
        expect(pasteTopics).not.toHaveBeenCalled();
        component.updateSource('Stacks');
        pasteTopics.mockRejectedValue(new Error());
        await component.save();
        expect(component.error()).toContain('Offline');
        expect(component.saving()).toBe(false);
        expect(component.source()).toBe('Stacks');
        expect(component.review().titles).toEqual(['Stacks']);
    });
});
