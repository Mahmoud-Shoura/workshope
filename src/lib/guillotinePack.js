/**
 * تقطيع الألواح - Guillotine bin packing
 *
 * الألواح زي الزجاج وألواح الخشب المقصوصة بقطع كامل: كل قطع يجب أن يكون من حافة لحافة في اللوح الحالي،
 * ولا يمكن إخراج قطعة من داخل قطعة أخرى. لذلك نستخدم تقسيم "الجلوتين":
 * عند وضع قطعة في ركن مستطيل فاضي، نقسم الباقي بقطعين كاملين:
 *   1) قطع رأسي يفصل الشريط اليمين (بكامل ارتفاع المستطيل)
 *   2) قطع أفقي يفصل الشريط العلوي (بكامل عرض المستطيل)
 * وبهذا يضمن التقسيم بالبناء أن كل قطع يسير من طرف لطرف.
 *
 * كل الأبعاد الداخلية بالمليمتر.
 */

const MAX_EXPANDED_PIECES = 1000;

function placeInRect(sheet, rectIdx, item, cand, kerf) {
    const r = sheet.freeRects[rectIdx];
    sheet.freeRects.splice(rectIdx, 1);
    sheet.placed.push({
        x: r.x,
        y: r.y,
        w: cand.w,
        h: cand.h,
        label: item.label,
        rotated: cand.rot,
    });
    // القطع الأول (رأسي): يفصل الشريط اليمين بكامل ارتفاع المستطيل الحالي
    const rightW = r.w - cand.w - kerf;
    if (rightW > 0) {
        sheet.freeRects.push({ x: r.x + cand.w + kerf, y: r.y, w: rightW, h: r.h });
    }
    // القطع الثاني (أفقي): على الشريط الشمال الباقي فقط (بعرض القطعة)
    // - ملاحظة مهمة: لو خلينا الشريط العلوي بكامل العرض هيتداخل مع الشريط اليمين
    const topH = r.h - cand.h - kerf;
    if (topH > 0) {
        sheet.freeRects.push({ x: r.x, y: r.y + cand.h + kerf, w: cand.w, h: topH });
    }
}

function orientations(item, allowRotation) {
    const cands = [{ w: item.w, h: item.h, rot: false }];
    if (allowRotation && item.w !== item.h) {
        cands.push({ w: item.h, h: item.w, rot: true });
    }
    return cands;
}

/**
 * packs pieces into sheets.
 * @param {Object} args
 * @param {number} args.sheetW sheet width (mm)
 * @param {number} args.sheetH sheet height (mm)
 * @param {number} args.kerf cut loss (mm)
 * @param {Array} args.pieces [{label, w, h, qty}] (mm)
 * @param {boolean} args.allowRotation
 * @returns {{sheets: Array, unplaced: Array, error?: string}}
 */
export function packGuillotine({ sheetW, sheetH, kerf = 3, pieces, allowRotation = true }) {
    if (!(sheetW > 0) || !(sheetH > 0)) {
        return { sheets: [], unplaced: [], error: 'أبعاد اللوح غير صحيحة' };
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
    items.sort((a, b) =>
        Math.max(b.w, b.h) - Math.max(a.w, a.h) || (b.w * b.h) - (a.w * a.h)
    );

    const sheets = [];
    const unplaced = [];

    for (const item of items) {
        // Best short-side fit across all open sheets
        let best = null;
        for (let si = 0; si < sheets.length; si++) {
            const free = sheets[si].freeRects;
            for (let fi = 0; fi < free.length; fi++) {
                const r = free[fi];
                for (const cand of orientations(item, allowRotation)) {
                    if (cand.w <= r.w && cand.h <= r.h) {
                        const score = Math.min(r.w - cand.w, r.h - cand.h);
                        const areaLeft = (r.w * r.h) - (cand.w * cand.h);
                        if (!best || score < best.score || (score === best.score && areaLeft < best.areaLeft)) {
                            best = { sheetIdx: si, rectIdx: fi, ...cand, score, areaLeft };
                        }
                    }
                }
            }
        }

        if (best) {
            placeInRect(sheets[best.sheetIdx], best.rectIdx, item, best, k);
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
        placeInRect(sheet, 0, item, fit, k);
    }

    return { sheets, unplaced };
}

/* ═══════════ فحوصات الأمان (وضع التطوير) ═══════════ */

/** لا يوجد تداخل بين أي قطعتين في نفس اللوح */
export function assertNoOverlap(sheets) {
    const errors = [];
    sheets.forEach((sheet, si) => {
        const ps = sheet.placed;
        for (let i = 0; i < ps.length; i++) {
            for (let j = i + 1; j < ps.length; j++) {
                const a = ps[i], b = ps[j];
                const overlap =
                    a.x < b.x + b.w && b.x < a.x + a.w &&
                    a.y < b.y + b.h && b.y < a.y + a.h;
                if (overlap) {
                    errors.push(`sheet ${si}: pieces ${i} and ${j} overlap`);
                }
            }
        }
    });
    return errors;
}

/**
 * فحص أن التوزيع قابل للقطع بالجلوتين: في كل خطوة يجب أن يوجد خط مستقيم
 * (رأسي أو أفقي) يقسم القطع الحالية لمجموعتين بدون أن يخترق أي قطعة.
 */
export function assertGuillotineFeasible(sheets, sheetW, sheetH) {
    const errors = [];

    const canSeparate = (rects, bounds) => {
        if (rects.length <= 1) return true;
        // candidate cut lines: every piece edge strictly inside bounds
        const tryCut = (getPos, getSize, minB, maxB) => {
            const lines = new Set();
            for (const r of rects) {
                lines.add(getPos(r));
                lines.add(getPos(r) + getSize(r));
            }
            for (const line of lines) {
                if (line <= minB || line >= maxB) continue;
                const left = [], right = [];
                let crosses = false;
                for (const r of rects) {
                    if (getPos(r) + getSize(r) <= line) left.push(r);
                    else if (getPos(r) >= line) right.push(r);
                    else { crosses = true; break; }
                }
                if (!crosses && left.length > 0 && right.length > 0) {
                    return { left, right, line, axis: true };
                }
            }
            return null;
        };

        const v = tryCut(r => r.x, r => r.w, bounds.x, bounds.x + bounds.w);
        if (v) {
            return canSeparate(v.left, { x: bounds.x, y: bounds.y, w: v.line - bounds.x, h: bounds.h }) &&
                   canSeparate(v.right, { x: v.line, y: bounds.y, w: bounds.x + bounds.w - v.line, h: bounds.h });
        }
        const h = tryCut(r => r.y, r => r.h, bounds.y, bounds.y + bounds.h);
        if (h) {
            return canSeparate(h.left, { x: bounds.x, y: bounds.y, w: bounds.w, h: h.line - bounds.y }) &&
                   canSeparate(h.right, { x: bounds.x, y: h.line, w: bounds.w, h: bounds.y + bounds.h - h.line });
        }
        return false;
    };

    sheets.forEach((sheet, si) => {
        if (sheet.placed.length === 0) return;
        if (!canSeparate(sheet.placed, { x: 0, y: 0, w: sheetW, h: sheetH })) {
            errors.push(`sheet ${si}: layout is NOT guillotine-feasible`);
        }
    });
    return errors;
}

/** كل القطع داخل حدود اللوح */
export function assertInsideBounds(sheets, sheetW, sheetH) {
    const errors = [];
    sheets.forEach((sheet, si) => {
        sheet.placed.forEach((p, pi) => {
            if (p.x < 0 || p.y < 0 || p.x + p.w > sheetW || p.y + p.h > sheetH) {
                errors.push(`sheet ${si}: piece ${pi} out of bounds`);
            }
        });
    });
    return errors;
}

/** تشغيل كل الفحوصات في وضع التطوير فقط */
export function devVerifyLayout(result, sheetW, sheetH) {
    if (!import.meta.env?.DEV) return;
    const errors = [
        ...assertNoOverlap(result.sheets),
        ...assertInsideBounds(result.sheets, sheetW, sheetH),
        ...assertGuillotineFeasible(result.sheets, sheetW, sheetH),
    ];
    if (errors.length) {
        console.error('[guillotinePack] verification failed:', errors);
    } else {
        console.debug('[guillotinePack] verification passed:',
            `${result.sheets.length} sheet(s), ${result.sheets.reduce((n, s) => n + s.placed.length, 0)} piece(s)`);
    }
}

/** إحصائيات اللوح الواحد والإجمالي */
export function computeStats(result, sheetW, sheetH) {
    const sheetArea = sheetW * sheetH;
    const perSheet = result.sheets.map((s) => {
        const used = s.placed.reduce((sum, p) => sum + p.w * p.h, 0);
        const waste = sheetArea - used;
        return {
            used,
            waste,
            wastePct: sheetArea > 0 ? (waste / sheetArea) * 100 : 0,
            count: s.placed.length,
        };
    });
    const totalUsed = perSheet.reduce((sum, s) => sum + s.used, 0);
    const totalArea = sheetArea * result.sheets.length;
    return {
        perSheet,
        sheetCount: result.sheets.length,
        totalUsed,
        totalWaste: totalArea - totalUsed,
        totalWastePct: totalArea > 0 ? ((totalArea - totalUsed) / totalArea) * 100 : 0,
        pieceCount: result.sheets.reduce((n, s) => n + s.placed.length, 0),
    };
}
