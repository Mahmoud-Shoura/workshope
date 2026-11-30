/**
 * أكبر مستطيل فاضي (فاضلة) في خامة بعد توزيع القطع.
 * بنقسم الخامة على حدود القطع ونبحث عن أكبر مستطيل من الخانات الفاضية.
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

/**
 * بنغطي كل المساحة الفاضية في الخامة بمستطيلات فاضلة لا تتداخل:
 * كل مرة ناخد أكبر مستطيل فاضي ونعتبره مشغول ونكرر.
 * الفواضل اللي أقصر ضلع فيها أقل من minSide (افتراضي 50 مم = 5 سم) بتتحط كـ "هالك" مش فاضلة.
 * الفتحات الصغيرة جداً (أقل من 25 سم² أو فاقد القص) بتتجاهل.
 */
export function decomposeFree(placed, sheetW, sheetH, minSide = 50) {
    const occupied = placed.map(p => ({ x: p.x, y: p.y, w: p.w, h: p.h }));
    const found = [];
    const maxIter = placed.length > 60 ? 10 : 30;
    for (let i = 0; i < maxIter; i++) {
        const r = largestFreeRect(occupied, sheetW, sheetH);
        if (!(r.area >= 2500) || Math.min(r.w, r.h) < 3.5) break;
        found.push(r);
        occupied.push({ x: r.x, y: r.y, w: r.w, h: r.h });
    }
    const offcuts = found.filter(r => Math.min(r.w, r.h) >= minSide);
    const slivers = found.filter(r => Math.min(r.w, r.h) < minSide);
    return { offcuts, slivers };
}
