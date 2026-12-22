import { focusCandidates, groupById } from './topic-index';
import type { SubjectWithTopics } from '../models';

describe('dashboard topic indexes', () => {
    it('preserves order within each subject', () => {
        const rows = [{ subject: 'a', id: 9 }, { subject: 'b', id: 3 }, { subject: 'a', id: 1 }];
        const groups = groupById(rows, row => row.subject);
        expect(groups.get('a')).toEqual([rows[0], rows[2]]);
        expect(groups.get('b')).toEqual([rows[1]]);
    });

    it('only returns owned, incomplete choices and applies the current goal set', () => {
        const subjects = [{
            name: 'Maths', color: '#123456',
            topics: [
                { id: 'done', user_id: 'me', completed: true },
                { id: 'partner', user_id: 'other', completed: false },
                { id: 'open', user_id: 'me', completed: false },
                { id: 'goal', user_id: 'me', completed: false }
            ]
        }] as unknown as SubjectWithTopics[];
        expect(focusCandidates(subjects, 'me').map(t => t.id)).toEqual(['open', 'goal']);
        const focus = focusCandidates(subjects, 'me', new Set(['goal', 'partner', 'done']));
        expect(focus).toHaveLength(1);
        expect(focus[0]).toMatchObject({ id: 'goal', subject_name: 'Maths', subject_color: '#123456' });
    });
});
