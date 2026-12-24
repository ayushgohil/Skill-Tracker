// A decimal point before another digit belongs to the title (e.g. 3.14).
const marker = /^(?:(?:[•◦‣▪●○∙]|[+*–—-](?=\s|$)|\d+\.(?!\d)|\d+[)\]]|\d+[:-](?=\s|$)|\(\d+\)|\[\d+\]|\[[ xX]\])\s*)+/u;

export function cleanTitle(text: string) {
    return text.trim().replace(/\s+/g, ' ');
}

export function parseList(text: string): string[] {
    return text.split(/\r\n?|\n/).map(line => cleanTitle(line.trim().replace(marker, ''))).filter(Boolean);
}

export function reviewList(rows: string[], existing: string[]) {
    const known = new Set(existing.map(title => cleanTitle(title).toLowerCase()));
    const seen = new Set<string>();
    const titles: string[] = [];
    const reasons = rows.map(row => {
        const title = cleanTitle(row);
        const key = title.toLowerCase();
        if (!title) return 'Blank';
        if (known.has(key)) return 'Already in subject';
        if (seen.has(key)) return 'Duplicate';
        seen.add(key);
        titles.push(title);
        return '';
    });
    return { titles, reasons, skipped: rows.length - titles.length };
}
