import { AfterViewInit, Component, ElementRef, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Depth, Topic } from '../../core/models';
import { TopicsService } from '../../core/services/topics.service';
import { NetworkStatusService } from '../../core/services/network-status.service';
import { parseList, reviewList } from './topic-list';

@Component({
    selector: 'app-paste-topics',
    imports: [FormsModule],
    templateUrl: './paste-topics.component.html',
    styleUrl: './paste-topics.component.css'
})
export class PasteTopicsComponent implements AfterViewInit {
    private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
    private readonly service = inject(TopicsService);
    private readonly network = inject(NetworkStatusService);
    readonly subjectId = input.required<string>();
    readonly topics = input.required<Topic[]>();
    readonly added = output<Topic[]>();
    readonly closed = output<void>();

    readonly source = signal('');
    readonly rows = signal<string[]>([]);
    readonly review = computed(() => reviewList(this.rows(), this.topics().map(t => t.title)));
    readonly count = computed(() => this.review().titles.length);
    readonly saving = signal(false);
    readonly error = signal('');
    depth: Depth = 'medium';

    ngAfterViewInit() {
        this.dialog().nativeElement.showModal();
    }

    updateSource(text: string) {
        this.source.set(text);
        this.rows.set(parseList(text));
        this.error.set('');
    }

    edit(index: number, title: string | null) {
        const rows = this.rows().slice();
        if (title === null) rows.splice(index, 1);
        else rows[index] = title;
        this.rows.set(rows);
        // Keep the source in sync so appending another line retains preview edits.
        this.source.set(rows.join('\n'));
        this.error.set('');
    }

    close() {
        if (this.saving()) return;
        this.dialog().nativeElement.close();
        this.closed.emit();
    }

    async save() {
        if (this.saving() || !this.count()) return;
        this.saving.set(true);
        this.error.set('');
        try {
            const topics = await this.service.pasteTopics(this.subjectId(), this.review().titles, this.depth);
            this.dialog().nativeElement.close();
            this.added.emit(topics);
        } catch {
            this.error.set(this.network.describeFailure('add these topics') + ' Your list is still here. Try again.');
        } finally {
            this.saving.set(false);
        }
    }
}
