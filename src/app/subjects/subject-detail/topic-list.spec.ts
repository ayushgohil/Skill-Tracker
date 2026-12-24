import { parseList, reviewList } from './topic-list';

describe('Pasted topics', () => {
    it('cleans mixed lists, blank lines, standalone bullets and checklists in order', () => {
        const text = '  1. Arrays\r\n2)Stacks\n\n  • Queues\r - [x]  Binary   trees\n(4) Lists\n*\n•Graphs';
        expect(parseList(text)).toEqual(['Arrays', 'Stacks', 'Queues', 'Binary trees', 'Lists', 'Graphs']);
    });

    it('preserves meaningful numbers, casing and punctuation', () => {
        const titles = ['3.14 radians', 'C++', '.NET', '2026 roadmap', 'Node.js', 'UTF-8', '3-dimensional space'];
        expect(parseList(titles.join('\n'))).toEqual(titles);
    });

    it('keeps the first spelling and checks the current subject, ignoring case and spacing', () => {
        const rows = ['HTTP', 'binary trees', '  http ', 'DNS', '   '];
        const result = reviewList(rows, ['Binary   Trees']);
        expect(result.titles).toEqual(['HTTP', 'DNS']);
        expect(result.reasons).toEqual(['', 'Already in subject', 'Duplicate', '', 'Blank']);
        expect(result.skipped).toBe(3);
    });

    it('rechecks duplicates after removing or editing a preview row', () => {
        const rows = ['Stacks', 'Queues', 'stacks'];
        expect(reviewList(rows, []).titles).toEqual(['Stacks', 'Queues']);
        rows.shift();
        expect(reviewList(rows, []).titles).toEqual(['Queues', 'stacks']);
        rows[1] = ' queues';
        expect(reviewList(rows, []).titles).toEqual(['Queues']);
    });
});
