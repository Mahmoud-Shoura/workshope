// ترتيب القطع على الأعواد (تقطيع في بعد واحد)
// بياخد قطع بطول واحد لكل قطعة، ويرصها على أعواد بطول ثابت، مع فاقد القطع (نصلة المنشار)
// بين كل قطعة واللي بعدها. الطريقة: الأطول الأول، وأول عود فيه مكان.

export function packRods(items, rodLenMm, kerfMm) {
    const rodLen = Math.max(1, Math.round(Number(rodLenMm) || 0));
    const kerf = Math.max(0, Math.round(Number(kerfMm) || 0));

    const pieces = [];
    const tooLong = [];

    (items || []).forEach((it) => {
        const len = Math.round(Number(it.lenMm) || 0);
        const qty = Math.floor(Number(it.qty) || 0);
        if (!(len > 0) || qty <= 0) return;
        if (len > rodLen) {
            const hit = tooLong.find((x) => x.lenMm === len && x.label === (it.label || ''));
            if (hit) hit.qty += qty;
            else tooLong.push({ label: it.label || '', lenMm: len, qty });
            return;
        }
        for (let i = 0; i < qty; i += 1) {
            pieces.push({ label: it.label || '', lenMm: len });
        }
    });

    // الأطول الأول: بيقلل عدد الأعواد
    pieces.sort((a, b) => b.lenMm - a.lenMm);

    const rods = [];
    pieces.forEach((p) => {
        let placed = false;
        for (let r = 0; r < rods.length; r += 1) {
            const rod = rods[r];
            const gap = rod.cuts.length ? kerf : 0;
            if (rod.used + gap + p.lenMm <= rodLen) {
                rod.cuts.push({ ...p, x: rod.used + gap });
                rod.used += gap + p.lenMm;
                placed = true;
                break;
            }
        }
        if (!placed) {
            rods.push({ cuts: [{ ...p, x: 0 }], used: p.lenMm });
        }
    });

    const totalLeft = rods.reduce((s, r) => s + Math.max(0, rodLen - r.used), 0);
    const totalLen = rods.length * rodLen;

    return {
        rods,
        tooLong,
        rodLenMm: rodLen,
        kerfMm: kerf,
        pieceCount: pieces.length,
        rodCount: rods.length,
        leftoverMm: totalLeft,
        wastePct: totalLen > 0 ? (totalLeft / totalLen) * 100 : 0,
        leftoverPerRod: rods.map((r) => Math.max(0, rodLen - r.used)),
    };
}
