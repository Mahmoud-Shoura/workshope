// مساعدات تنسيق وتحويل الوزن (كيلو / جرام)

export const WEIGHT_PRESETS = [
    { label: 'ثُمن', sub: '125 جم', kg: 0.125 },
    { label: 'ربع', sub: '250 جم', kg: 0.25 },
    { label: 'نص', sub: '500 جم', kg: 0.5 },
    { label: 'إلا ربع', sub: '750 جم', kg: 0.75 },
    { label: '1 كجم', sub: '1000 جم', kg: 1 },
    { label: '2 كجم', sub: '2000 جم', kg: 2 },
];

export const roundKg = (n) => Math.round((Number(n) || 0) * 1000) / 1000;

export function formatKgNumber(kg) {
    const val = roundKg(kg);
    if (val === 0) return '0';
    return String(val);
}

export function kgToGrams(kg) {
    return Math.round((Number(kg) || 0) * 1000);
}

export function gramsToKg(grams) {
    return roundKg((Number(grams) || 0) / 1000);
}

// عرض مقروء للوزن: أقل من كيلو يعرض جرام + كجم، والأكبر يعرض كجم (وجم لو فيه كسر)
export function formatWeight(kg) {
    const val = roundKg(kg);
    const grams = kgToGrams(val);
    if (val <= 0) return '0 كجم';
    if (val < 1) {
        return `${val} كجم (${grams} جم)`;
    }
    if (grams % 1000 === 0) {
        return `${val} كجم`;
    }
    return `${val} كجم (${grams} جم)`;
}

export function parseWeightRows(text) {
    if (!text) return [];
    try {
        const data = JSON.parse(text);
        if (Array.isArray(data)) {
            return data.map((item, index) => {
                const rawKg = item.weightKg ?? item.qty ?? '';
                const kgNum = rawKg === '' ? 0 : (isNaN(Number(rawKg)) ? 0 : Math.max(0, roundKg(rawKg)));
                return {
                    id: item.id || `${Date.now()}-${index}-${Math.random()}`,
                    desc: item.desc || item.description || '',
                    weightKg: rawKg === '' ? '' : kgNum,
                };
            });
        }
    } catch {
        // Fallback: parse plain lines like "سكر 0.5" or "500 جم"
    }
    const lines = String(text).split(/[\n,;]+/);
    const rows = [];
    lines.forEach((line, index) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        const match = trimmed.match(/(\d+(?:\.\d+)?)/);
        if (match) {
            let num = parseFloat(match[1]);
            if (/جم|جرام|غ|g\b/i.test(trimmed)) {
                num = gramsToKg(num);
            }
            const desc = trimmed.replace(match[0], '').replace(/كيلو|كجم|جرام|جم|kg|g\b|[*xX:-]/gi, '').trim();
            rows.push({
                id: `${Date.now()}-${index}-${Math.random()}`,
                desc: desc || '',
                weightKg: roundKg(num),
            });
        }
    });
    return rows;
}
