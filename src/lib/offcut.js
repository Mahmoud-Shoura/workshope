/**
 * أكبر مستطيل فاضي (فاضلة) في لوح بعد توزيع القطع.
 * بنقسم اللوح على حدود القطع ونبحث عن أكبر مستطيل من الخانات الفاضية.
 * كل الأبعاد بالمليمتر.
 */
export function largestFreeRect(placed, sheetW, sheetH) {
    const xs = new Set([0, sheetW]);
    const ys = new Set([0, sheetH]);
    for (const p of placed) {
        xs.add(Math.max(0, Math.min(sheetW, p.x)));
        xs.add(Math.max(0, Math.min(sheetW, p.x + p.w)));
        ys.add(Math.max(0, Math.min(sheetH, p.y)));
        ys.add(Math.max(0, Math.min(sheetH, p.y + p.h)));
    }
    const X = [...xs].sort((a, b) => a - b);
    const Y = [...ys].sort((a, b) => a - b);
    const nc = X.length - 1, nr = Y.length - 1;
    if (nc < 1 || nr < 1) return { x: 0, y: 0, w: 0, h: 0, area: 0 };
    // occ[r][c] = true لو الخانة مشغولة
    const occ = Array.from({ length: nr }, () => new Array(nc).fill(false));
    for (const p of placed) {
        for (let r = 0; r < nr; r++) {
            if (Y[r] >= p.y + p.h - 0.001 || Y[r + 1] <= p.y + 0.001) continue;
            for (let c = 0; c < nc; c++) {
                if (X[c] >= p.x + p.w - 0.001 || X[c + 1] <= p.x + 0.001) continue;
                occ[r][c] = true;
            }
        }
    }
    let best = { x: 0, y: 0, w: 0, h: 0, area: 0 };
    for (let top = 0; top < nr; top++) {
        const colFree = new Array(nc).fill(true);
        for (let bot = top; bot < nr; bot++) {
            for (let c = 0; c < nc; c++) if (occ[bot][c]) colFree[c] = false;
            let c = 0;
            while (c < nc) {
                if (!colFree[c]) { c++; continue; }
                let e = c;
                while (e < nc && colFree[e]) e++;
                const w = X[e] - X[c];
                const h = Y[bot + 1] - Y[top];
                if (w * h > best.area) best = { x: X[c], y: Y[top], w, h, area: w * h };
                c = e;
            }
        }
    }
    return best;
}
