import { Revision, SubjectWithTopics } from '../core/models';
import { dueRevisions, localDay } from './revision-list';

const now = new Date('2026-03-08T19:00:00Z');
const row = (topic_id: string, due_on: string | null, zone = 'Asia/Kolkata'): Revision => ({
    topic_id, user_id: 'me', zone, started_on: '2026-03-01', completed_at: '2026-03-01T10:00:00Z',
    reviewed: [], due_on, version: 'test'
});
const subjects = [{ id: 'a', topics: ['a', 'b', 'c'].map(id => ({ id, title: id })) }] as SubjectWithTopics[];

describe('Revise today', () => {
    it('uses the original time zone at midnight and over daylight saving changes', () => {
        expect(localDay('Asia/Kolkata', now)).toBe('2026-03-09');
        expect(localDay('America/New_York', now)).toBe('2026-03-08');
        expect(localDay('America/New_York', new Date('2026-03-09T04:00:00Z'))).toBe('2026-03-09');
    });

    it('keeps missed dates first, including only accessible due topics', () => {
        const rows = [row('a', '2026-03-09'), row('b', '2026-03-02'), row('c', '2026-03-10'), row('left', '2026-03-01')];
        expect(dueRevisions(rows, subjects, now).map(x => [x.topic.id, x.overdue]))
            .toEqual([['b', true], ['a', false]]);
        expect(dueRevisions(rows, [], now)).toEqual([]);
    });

    it('hides finished schedules and checks each timezone independently', () => {
        const rows = [row('a', null), row('b', '2026-03-09', 'America/New_York'), row('c', '2026-03-09')];
        expect(dueRevisions(rows, subjects, now).map(x => x.topic.id)).toEqual(['c']);
    });
});
