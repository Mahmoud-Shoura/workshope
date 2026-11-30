/**
 * تقطيع حر (مناسب للخشب) - MaxRects free-rectangle bin packing
 *
 * بعكس الجلوتين (src/lib/guillotinePack.js): القطع هنا لا تحتاج خط قطع مستقيم
 * من الطرف للطرف. المنشار اليدوي/الـ CNC يقدر يقص حول قطعة ويخرج قطعة أصغر
 * من داخل الزاوية الفاضية جنبها. لذلك نحتفظ بقائمة مستطيلات فاضية حرة ونقسمها
 * حول كل قطعة جديدة بدون قيد الجلوتين.
 *
 * نفس شكل المدخلات والمخرجات بتاع packGuillotine عشان نفس العرض والإحصائيات
 * تشتغل بدون أي تعديل.
 *
 * كل الأبعاد الداخلية بالمليمتر.
 */

import { assertNoOverlap, assertInsideBounds, SORTS, fitScore, layoutScore, betterLayout } from './guillotinePack.js';

const MAX_EXPANDED_PIECES = 1000;

function orientations(item, allowRotation) {
    const cands = [{ w: item.w, h: item.h, rot: false }];
    if (allowRotation && item.w !== item.h) {
        cands.push({ w: item.h, h: item.w, rot: true });
    }
    return cands;
}

const intersects = (a, b) =>
    a.x < b.x + b.w && b.x < a.x + a.w &&
    a.y < b.y + b.h && b.y < a.y + a.h;

const contains = (a, b) =>
    b.x >= a.x && b.y >= a.y &&
    b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h;

/**
 * قسّم كل المستطيلات الفاضية حول المستطيل المحجوز p (القطعة + فاقد القطع).
 * كل مستطيل بيتقاطع مع p يتبدل بـ 4 مستطيلات (شمال/يمين/فوق/تحت p بداخله)،
 * وبعدها نشيل أي مستطيل محتوي بالكامل في مستطيل تاني.
 */
function splitFreeRects(freeRects, p) {
    const out = [];
    for (const r of freeRects) {
        if (!intersects(r, p)) {
            out.push(r);
            continue;
        }
        if (p.x > r.x) out.push({ x: r.x, y: r.y, w: p.x - r.x, h: r.h });
        if (p.x + p.w < r.x + r.w) out.push({ x: p.x + p.w, y: r.y, w: r.x + r.w - (p.x + p.w), h: r.h });
        if (p.y > r.y) out.push({ x: r.x, y: r.y, w: r.w, h: p.y - r.y });
        if (p.y + p.h < r.y + r.h) out.push({ x: r.x, y: p.y + p.h, w: r.w, h: r.y + r.h - (p.y + p.h) });
    }
    const cleaned = out.filter(r => r.w > 0.001 && r.h > 0.001);
    return cleaned.filter((r, i) => !cleaned.some((o, j) => j !== i && contains(o, r)));
}

/**
 * packs pieces into sheets WITHOUT the guillotine constraint (free nesting).
 * Same signature and result shape as packGuillotine.
 */
function packFreeOne({ sheetW, sheetH, kerf = 3, pieces, allowRotation = true }, opt = {}) {
    if (!(sheetW > 0) || !(sheetH > 0)) {
        return { sheets: [], unplaced: [], error: 'أبعاد الخامة غير صحيحة' };
    }
    const k = Math.max(0, Number(kerf) || 0);

    // Expand by quantity
    const items = [];
    for (const p of pieces || []) {
        const w = Number(p.w), h = Number(p.h), qty = Math.floor(Number(p.qty) || 0);
        if (!(w > 0) || !(h > 0) || qty < 1) continue;
        for (let i = 0; i < qty; i++) {
            items.push({ label: p.label || '', w, h });
        }
    }
    if (items.length > MAX_EXPANDED_PIECES) {
        return { sheets: [], unplaced: [], error: `عدد القطع كبير جداً (${items.length}). الحد الأقصى ${MAX_EXPANDED_PIECES} قطعة.` };
    }
    // Biggest first: better packing for greedy
    items.sort(SORTS[opt.sort || 'max']);

    const sheets = [];
    const unplaced = [];

    for (const item of items) {
        // Best short-side fit across all open sheets and free rects
        let best = null;
        for (let si = 0; si < sheets.length; si++) {
            const free = sheets[si].freeRects;
            for (let fi = 0; fi < free.length; fi++) {
                const r = free[fi];
                for (const cand of orientations(item, allowRotation)) {
                    if (cand.w <= r.w && cand.h <= r.h) {
                        // نقيّم المكان بعد خصم الفاقد حوالين القطعة
                        const areaLeft = (r.w * r.h) - (cand.w * cand.h);
                        const score = opt.fit && opt.fit !== 'bssf'
                            ? fitScore(opt.fit, r, cand, areaLeft)
                            : Math.min(
                                Math.max(r.w - (cand.w + k), 0),
                                Math.max(r.h - (cand.h + k), 0)
                            );
                        if (!best || score < best.score || (score === best.score && areaLeft < best.areaLeft)) {
                            best = { sheetIdx: si, rectIdx: fi, ...cand, score, areaLeft };
                        }
                    }
                }
            }
        }

        if (best) {
            const sheet = sheets[best.sheetIdx];
            const r = sheet.freeRects[best.rectIdx];
            sheet.placed.push({
                x: r.x,
                y: r.y,
                w: best.w,
                h: best.h,
                label: item.label,
                rotated: best.rot,
            });
            // احجز القطعة + الفاقد، مقصوصاً على حدود المستطيل الفاضي
            const reserved = {
                x: r.x,
                y: r.y,
                w: Math.min(best.w + k, r.w),
                h: Math.min(best.h + k, r.h),
            };
            sheet.freeRects = splitFreeRects(sheet.freeRects, reserved);
            continue;
        }

        // No space in any open sheet -> open a new one
        const fit = orientations(item, allowRotation).find(c => c.w <= sheetW && c.h <= sheetH);
        if (!fit) {
            unplaced.push(item);
            continue;
        }
        const sheet = { freeRects: [{ x: 0, y: 0, w: sheetW, h: sheetH }], placed: [] };
        sheets.push(sheet);
        sheet.placed.push({
            x: 0,
            y: 0,
            w: fit.w,
            h: fit.h,
            label: item.label,
            rotated: fit.rot,
        });
        sheet.freeRects = splitFreeRects(sheet.freeRects, {
            x: 0,
            y: 0,
            w: Math.min(fit.w + k, sheetW),
            h: Math.min(fit.h + k, sheetH),
        });
    }

    return { sheets, unplaced };
}

export function packFree(args) {
    const first = packFreeOne(args, {});
    if (first.error) return first;
    const count = (args.pieces || []).reduce((n, p) => n + Math.max(0, Math.floor(Number(p.qty) || 0)), 0);
    const sorts = count > 300 ? ['max'] : ['max', 'area', 'h', 'w'];
    const fits = ['bssf', 'baf', 'blsf', 'bl'];
    let best = first;
    let bestScore = layoutScore(first, args.sheetW, args.sheetH);
    for (const sort of sorts) for (const fit of fits) {
        const r = packFreeOne(args, { sort, fit });
        if (r.error) continue;
        const sc = layoutScore(r, args.sheetW, args.sheetH);
        if (betterLayout(sc, bestScore)) { best = r; bestScore = sc; }
    }
    return best;
}

/** فحوصات الأمان للوضع الحر في وضع التطوير فقط: لا تداخل وداخل الحدود (قيد الجلوتين لا ينطبق هنا) */
export function devVerifyFreeLayout(result, sheetW, sheetH) {
    if (!import.meta.env?.DEV) return;
    const errors = [
        ...assertNoOverlap(result.sheets),
        ...assertInsideBounds(result.sheets, sheetW, sheetH),
    ];
    if (errors.length) {
        console.error('[freePack] verification failed:', errors);
    } else {
        console.debug('[freePack] verification passed:',
            `${result.sheets.length} sheet(s), ${result.sheets.reduce((n, s) => n + s.placed.length, 0)} piece(s)`);
    }
}
