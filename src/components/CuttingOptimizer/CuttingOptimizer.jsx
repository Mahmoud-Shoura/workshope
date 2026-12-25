import React, { useState, useEffect, useRef } from 'react';
import { Scissors, Plus, Trash2, Printer, MessageCircle, RotateCw } from 'lucide-react';
import { useGlassStore } from '../../hooks/useGlassStore';
import { packGuillotine, devVerifyLayout, computeStats } from '../../lib/guillotinePack';
import { packFree, devVerifyFreeLayout } from '../../lib/freePack';
import { packRods } from '../../lib/rodPack';
import { shareInvoicePdf } from '../../utils/pdfShare';
import './CuttingOptimizer.css';

// مفتاح تخزين جديد خاص بشغل التقطيع (لا يمس أي مفتاح قديم)
const JOB_KEY = 'cutting_sheet_job';

// معرّف فريد لكل صف قطعة.
// قبل كده كان عدّاد بيبدأ من 1000 كل مرة الصفحة تفتح، فلما الصفوف المحفوظة كانت بتترجع
// والعدّاد يبدأ من الأول تاني، الصف الجديد كان بياخد نفس معرّف صف قديم — وساعتها
// التعديل في صف كان بيعدّل الصفين مع بعض، والقيمة كانت بتتقلب في الخانة.
let pieceIdSeq = 0;
const newPieceId = () => {
    pieceIdSeq += 1;
    return `p-${Date.now().toString(36)}-${pieceIdSeq.toString(36)}`;
};

// أي قايمة قطع بتيجي من التخزين: كل صف لازم ياخد معرّف متميز، ولو فيه تكرار قديم يتصلح
const withUniqueIds = (list) => {
    const seen = new Set();
    return (Array.isArray(list) ? list : []).map((row) => {
        const raw = row && row.id !== undefined && row.id !== null && row.id !== '' ? row.id : null;
        let id = raw;
        if (id === null || seen.has(String(id))) id = newPieceId();
        seen.add(String(id));
        return { ...row, id };
    });
};

const DEFAULT_JOB = {
    unit: 'cm',
    sheetW: '321',
    sheetH: '225',
    kerf: '3',
    allowRotation: true,
    cuttingMode: 'straight',
    pieces: [{ id: 1, label: '', w: '', h: '', qty: '1' }],
};

function loadJob() {
    try {
        const raw = localStorage.getItem(JOB_KEY);
        if (!raw) return DEFAULT_JOB;
        const job = JSON.parse(raw);
        if (!job || !Array.isArray(job.pieces)) return DEFAULT_JOB;
        return { ...DEFAULT_JOB, ...job, pieces: withUniqueIds(job.pieces) };
    } catch {
        return DEFAULT_JOB;
    }
}

// مفتاح منفصل لشغل الأعواد — عمره ما يلمس شغل الألواح المحفوظ
const ROD_KEY = 'cutting_rod_job';

const DEFAULT_ROD_JOB = {
    mode: 'sheets',
    rodLen: '600',
    pieces: [{ id: 1, label: '', len: '', qty: '1' }],
};

function loadRodJob() {
    try {
        const raw = localStorage.getItem(ROD_KEY);
        if (!raw) return DEFAULT_ROD_JOB;
        const job = JSON.parse(raw);
        if (!job || !Array.isArray(job.pieces)) return DEFAULT_ROD_JOB;
        return { ...DEFAULT_ROD_JOB, ...job, pieces: withUniqueIds(job.pieces) };
    } catch {
        return DEFAULT_ROD_JOB;
    }
}

const latin = (v) => String(v).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[,٫]/g, '.');
const toMm = (v, unit) => Math.round((parseFloat(v) || 0) * (unit === 'cm' ? 10 : 1));
const fromMm = (mm, unit) => {
    const v = unit === 'cm' ? mm / 10 : mm;
    return Number.isInteger(v) ? String(v) : v.toFixed(1);
};

// لون ثابت لكل اسم قطعة
const hueForLabel = (label) => {
    let h = 0;
    const s = label || 'قطعة';
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
    return h;
};

const areaDisplay = (mm2, unit) => {
    if (unit === 'cm') return (mm2 / 100).toFixed(1) + ' سم²';
    return mm2.toLocaleString('en') + ' مم²';
};

export function CuttingOptimizer() {
    const { printSettings, orders } = useGlassStore();

    const [unit, setUnit] = useState(() => loadJob().unit);
    const [sheetW, setSheetW] = useState(() => loadJob().sheetW);
    const [sheetH, setSheetH] = useState(() => loadJob().sheetH);
    const [kerf, setKerf] = useState(() => loadJob().kerf);
    const [allowRotation, setAllowRotation] = useState(() => loadJob().allowRotation);
    const [cuttingMode, setCuttingMode] = useState(() => loadJob().cuttingMode || 'straight');
    const [pieces, setPieces] = useState(() => loadJob().pieces);
    // وضع التقطيع: ألواح (زي ما هو) أو أعواد
    const [mode, setMode] = useState(() => loadRodJob().mode);
    const [rodLen, setRodLen] = useState(() => loadRodJob().rodLen);
    const [rodPieces, setRodPieces] = useState(() => loadRodJob().pieces);
    const [rodResult, setRodResult] = useState(null);
    const [rodNote, setRodNote] = useState('');
    const rodPrintRef = useRef(null);

    // ربط الفواتير بالتقطيع
    const [invoiceId, setInvoiceId] = useState('');
    const [selType, setSelType] = useState(''); // '' = كل الأصناف
    const [jobSource, setJobSource] = useState(null); // { serial, customer, type } وقت الحساب

    const [result, setResult] = useState(null); // { result, stats, sheetWmm, sheetHmm, unit }
    const [error, setError] = useState('');
    const [sharing, setSharing] = useState(false);
    const resultsRef = useRef(null);
    const printRef = useRef(null);

    // الإحصائيات بتتحسب من التوزيع الحالي (بعد أي تحريك يدوي)
    const stats = React.useMemo(
        () => (result ? computeStats(result.pack, result.sheetWmm, result.sheetHmm) : null),
        [result]
    );
    const [editMode, setEditMode] = useState(false);
    const [dragInfo, setDragInfo] = useState(null); // { si, pi, bad }
    const dragRef = useRef(null);

    // حفظ الشغل الحالي في localStorage (مفتاح جديد)
    useEffect(() => {
        try {
            localStorage.setItem(JOB_KEY, JSON.stringify({ unit, sheetW, sheetH, kerf, allowRotation, cuttingMode, pieces }));
        } catch { /* ignore */ }
    }, [unit, sheetW, sheetH, kerf, allowRotation, cuttingMode, pieces]);

    // حفظ شغل الأعواد (مفتاح لوحده)
    useEffect(() => {
        try {
            localStorage.setItem(ROD_KEY, JSON.stringify({ mode, rodLen, pieces: rodPieces }));
        } catch { /* ignore */ }
    }, [mode, rodLen, rodPieces]);

    const orderSerial = (o) => o.serialNumber || o.serial_number || '';
    const orderCustomer = (o) => o.customerName || o.customer_name || 'بدون اسم';
    const invoice = (orders || []).find(o => String(o.id) === String(invoiceId)) || null;
    // تجميع قطع الفاتورة حسب الصنف (نفس المقاس في نفس الصنف يتجمع عدده)
    const typeGroups = React.useMemo(() => {
        const map = new Map();
        let skipped = 0;
        (invoice?.items || []).forEach(it => {
            const l = parseFloat(it.length), w = parseFloat(it.width), q = Math.floor(parseFloat(it.qty) || 0);
            if (it.isPiece || !(l > 0) || !(w > 0) || q <= 0) { skipped += 1; return; }
            const name = it.typeName || 'بدون صنف';
            if (!map.has(name)) map.set(name, []);
            const list = map.get(name);
            const hit = list.find(x => x.l === l && x.w === w);
            if (hit) hit.q += q; else list.push({ l, w, q });
        });
        return { list: [...map.entries()].map(([name, rows]) => ({ name, rows, count: rows.reduce((a, r) => a + r.q, 0) })), skipped };
    }, [invoice]);

    // في وضع الأعواد: الشيبس بتاعة الأصناف الطولية بس (البنود بالمتر المربع مش داخلة)
    const chipGroups = React.useMemo(() => {
        if (mode !== 'rods' || !invoice) return typeGroups;
        const map = new Map();
        (invoice.items || []).forEach(it => {
            const mm = /^linear_x(\d+)$/.exec(String(it.unit || ''));
            if (!mm) return;
            const L = parseFloat(it.length), W = parseFloat(it.width), q = Math.floor(parseFloat(it.qty) || 0);
            if (!(L > 0) || q <= 0) return;
            const mult = Math.max(1, parseInt(mm[1], 10));
            const add = q * mult * (W > 0 ? 2 : 1);
            const name = it.typeName || 'بدون صنف';
            map.set(name, (map.get(name) || 0) + add);
        });
        return { list: [...map.entries()].map(([name, count]) => ({ name, count, rows: [] })), skipped: 0 };
    }, [mode, invoice, typeGroups]);

    const loadFromInvoice = (groups, typeName) => {
        const chosen = typeName ? groups.list.filter(g => g.name === typeName) : groups.list;
        const rows = [];
        chosen.forEach(g => g.rows.forEach(r => {
            rows.push({ id: newPieceId(), label: g.name, w: fromMm(Math.round(r.w * 10), unit), h: fromMm(Math.round(r.l * 10), unit), qty: String(r.q) });
        }));
        if (rows.length) setPieces(rows);
        setSelType(typeName);
        setResult(null);
        setError('');
    };

    const pickInvoice = (id) => {
        setInvoiceId(id);
        const o = (orders || []).find(x => String(x.id) === String(id));
        if (!o) { setSelType(''); return; }
        if (mode === 'rods') { loadRodsFromInvoice(o, ''); return; }
        // نحسب المجموعات من الفاتورة المختارة مباشرة
        const map = new Map();
        (o.items || []).forEach(it => {
            const l = parseFloat(it.length), w = parseFloat(it.width), q = Math.floor(parseFloat(it.qty) || 0);
            if (it.isPiece || !(l > 0) || !(w > 0) || q <= 0) return;
            const name = it.typeName || 'بدون صنف';
            if (!map.has(name)) map.set(name, []);
            const list = map.get(name);
            const hit = list.find(x => x.l === l && x.w === w);
            if (hit) hit.q += q; else list.push({ l, w, q });
        });
        const groups = { list: [...map.entries()].map(([name, rows]) => ({ name, rows, count: rows.reduce((a, r) => a + r.q, 0) })) };
        loadFromInvoice(groups, groups.list[0]?.name || '');
    };

    const switchUnit = (newUnit) => {
        if (newUnit === unit) return;
        const convert = (v) => {
            const mm = toMm(v, unit);
            return mm ? fromMm(mm, newUnit) : '';
        };
        setSheetW(convert(sheetW));
        setSheetH(convert(sheetH));
        setPieces(prev => prev.map(p => ({ ...p, w: convert(p.w), h: convert(p.h) })));
        setRodLen(convert(rodLen));
        setRodPieces(prev => prev.map(p => ({ ...p, len: convert(p.len) })));
        setUnit(newUnit);
        setResult(null);
        setRodResult(null);
    };

    const updatePiece = (id, field, value) => {
        setPieces(prev => prev.map(p => (p.id === id ? { ...p, [field]: value } : p)));
    };

    const addPiece = () => {
        // الصف الجديد بيتضاف فوق (قبل القطع الموجودة) عشان ميحتاجش سكرول لتحت
        setPieces(prev => [{ id: newPieceId(), label: '', w: '', h: '', qty: '1' }, ...prev]);
        setTimeout(() => {
            const row = document.querySelector('.cutting-pieces-list .cutting-piece-row');
            const inp = row && row.querySelectorAll('input[type="text"]')[1];
            if (inp) { inp.focus({ preventScroll: true }); }
            if (row) { row.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
        }, 50);
    };

    const removePiece = (id) => {
        setPieces(prev => (prev.length > 1 ? prev.filter(p => p.id !== id) : prev));
    };

    // ── وضع الأعواد ──
    const switchMode = (next) => {
        if (next === mode) return;
        setMode(next);
        setError('');
        setRodNote('');
        if (next === 'rods') setRodResult(null);
        else setResult(null);
    };

    const updateRodPiece = (id, field, value) => {
        setRodPieces(prev => prev.map(p => (p.id === id ? { ...p, [field]: value } : p)));
    };

    // ── سحب القطع وإعادة ترتيبها جوه العود الواحد ──
    const [dragChip, setDragChip] = useState(null);   // { ri, ci }
    const [dropChip, setDropChip] = useState(null);   // { ri, ci }
    const dragStart = useRef(null);

    // إعادة الترتيب بتغيّر مكان القطع جوه نفس العود وبس؛
    // مجموع الأطوال ما بيتغيرش، فعدد الأعواد والفاضل بيفضلوا زي ما هما.
    const reorderRodCuts = (ri, from, to) => {
        setRodResult(prev => {
            if (!prev) return prev;
            const rod = prev.rods[ri];
            if (!rod) return prev;
            const cuts = [...rod.cuts];
            if (from === to || from < 0 || to < 0 || from >= cuts.length || to >= cuts.length) return prev;
            const [moved] = cuts.splice(from, 1);
            cuts.splice(to, 0, moved);

            let used = 0;
            cuts.forEach((c, i) => {
                const gap = i === 0 ? 0 : prev.kerfMm;
                c.x = used + gap;
                used = c.x + c.lenMm;
            });

            const rods = prev.rods.map((r, i) => (i === ri ? { ...r, cuts, used } : r));
            const leftoverMm = rods.reduce((sum, r) => sum + Math.max(0, prev.rodLenMm - r.used), 0);
            const totalLen = rods.length * prev.rodLenMm;
            return {
                ...prev,
                rods,
                leftoverMm,
                wastePct: totalLen > 0 ? (leftoverMm / totalLen) * 100 : 0,
                leftoverPerRod: rods.map(r => Math.max(0, prev.rodLenMm - r.used)),
            };
        });
    };

    const chipPointerDown = (e, ri, ci) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        dragStart.current = { ri, ci, x: e.clientX, y: e.clientY, moved: false };
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* مش مشكلة */ }
    };

    const chipPointerMove = (e) => {
        const start = dragStart.current;
        if (!start) return;
        if (!start.moved) {
            if (Math.abs(e.clientX - start.x) < 6 && Math.abs(e.clientY - start.y) < 6) return;
            start.moved = true;
            setDragChip({ ri: start.ri, ci: start.ci });
        }
        const el = document.elementFromPoint(e.clientX, e.clientY);
        const chip = el && el.closest ? el.closest('[data-rod-chip]') : null;
        if (!chip) { setDropChip(null); return; }
        const ri = Number(chip.getAttribute('data-rod'));
        const ci = Number(chip.getAttribute('data-ci'));
        if (ri === start.ri) setDropChip({ ri, ci });
        else setDropChip(null);
    };

    const chipPointerUp = (e) => {
        const start = dragStart.current;
        dragStart.current = null;
        const target = dropChip;
        setDragChip(null);
        setDropChip(null);
        if (!start || !start.moved || !target) return;
        if (target.ri !== start.ri) return;
        let to = target.ci;
        const el = document.elementFromPoint(e.clientX, e.clientY);
        const chip = el && el.closest ? el.closest('[data-rod-chip]') : null;
        if (chip && Number(chip.getAttribute('data-rod')) === start.ri && Number(chip.getAttribute('data-ci')) === target.ci) {
            const box = chip.getBoundingClientRect();
            const after = (e.clientX - box.left) > box.width / 2;
            if (after) to = target.ci;
        }
        reorderRodCuts(start.ri, start.ci, to);
    };

    const resetRodOrder = () => {
        handleCalculateRods();
    };

    const addRodPiece = () => {
        setRodPieces(prev => [{ id: newPieceId(), label: '', len: '', qty: '1' }, ...prev]);
    };

    const removeRodPiece = (id) => {
        setRodPieces(prev => (prev.length > 1 ? prev.filter(p => p.id !== id) : prev));
    };

    const linearMultiplierOf = (u) => {
        const m = /^linear_x(\d+)$/.exec(String(u || ''));
        return m ? Math.max(1, parseInt(m[1], 10)) : 0;
    };

    // من الفاتورة: كل وحدة متر طولي بمعامل N = N قطعة بالطول + N قطعة بالعرض
    const loadRodsFromInvoice = (order, typeName) => {
        const rows = [];
        let square = 0;
        (order?.items || []).forEach(it => {
            const name = it.typeName || 'بدون صنف';
            if (typeName && name !== typeName) return;
            const mult = linearMultiplierOf(it.unit);
            if (!mult) { if (!it.isPiece) square += 1; return; }
            const L = parseFloat(it.length), W = parseFloat(it.width), q = Math.floor(parseFloat(it.qty) || 0);
            if (!(L > 0) || q <= 0) return;
            rows.push({ label: name, len: fromMm(Math.round(L * 10), unit), qty: String(mult * q) });
            if (W > 0) rows.push({ label: name, len: fromMm(Math.round(W * 10), unit), qty: String(mult * q) });
        });
        const list = rows.map(r => ({ id: newPieceId(), ...r }));
        if (list.length) setRodPieces(list);
        setSelType(typeName);
        setRodResult(null);
        setError('');
        setRodNote(square > 0
            ? `${square} بند في الفاتورة بالمتر المربع — دول بيتحسبوا في وضع الألواح، مش في الأعواد.`
            : '');
    };

    const applyInvoiceType = (typeName) => {
        if (mode === 'rods') { loadRodsFromInvoice(invoice, typeName); return; }
        loadFromInvoice(typeGroups, typeName);
    };

    const handleCalculateRods = () => {
        setError('');
        setRodNote('');
        const rodLenMm = toMm(rodLen, unit);
        if (!(rodLenMm > 0)) {
            setError('اكتب طول العود الأول.');
            setRodResult(null);
            return;
        }
        const items = rodPieces.map(p => ({
            id: p.id,
            label: p.label,
            lenMm: toMm(p.len, unit),
            qty: parseInt(p.qty, 10) || 0,
        }));
        const valid = items.filter(it => it.lenMm > 0 && it.qty > 0);
        if (!valid.length) {
            setError('مفيش قطع صحيحة — اكتب الطول والعدد.');
            setRodResult(null);
            return;
        }
        const packed = packRods(valid, rodLenMm, toMm(kerf, 'mm'));
        setRodResult(packed);
        setRodPieces(prev => [...prev]);
        setTimeout(() => {
            if (resultsRef.current) resultsRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 80);
    };

    const switchCuttingMode = (mode) => {
        if (mode === cuttingMode) return;
        setCuttingMode(mode);
        setResult(null);
    };

    const handleCalculate = () => {
        setError('');
        const sheetWmm = toMm(sheetW, unit);
        const sheetHmm = toMm(sheetH, unit);
        const kerfMm = parseFloat(kerf) || 0;
        const validPieces = pieces
            .map(p => ({ label: (p.label || '').trim(), w: toMm(p.w, unit), h: toMm(p.h, unit), qty: Math.floor(parseFloat(p.qty) || 0) }))
            .filter(p => p.w > 0 && p.h > 0 && p.qty > 0);

        if (!(sheetWmm > 0) || !(sheetHmm > 0)) {
            setError('برجاء إدخال أبعاد الخامة صحيحة');
            setResult(null);
            return;
        }
        if (validPieces.length === 0) {
            setError('برجاء إدخال قطعة واحدة صحيحة على الأقل (عرض وطول وعدد)');
            setResult(null);
            return;
        }

        const packArgs = {
            sheetW: sheetWmm,
            sheetH: sheetHmm,
            kerf: kerfMm,
            pieces: validPieces,
            allowRotation,
        };
        const packResult = cuttingMode === 'free' ? packFree(packArgs) : packGuillotine(packArgs);
        if (packResult.error) {
            setError(packResult.error);
            setResult(null);
            return;
        }
        // فحوصات الأمان: لا تداخل، داخل الحدود، وقابل للقطع بالجلوتين في الوضع المستقيم (dev فقط)
        if (cuttingMode === 'free') {
            devVerifyFreeLayout(packResult, sheetWmm, sheetHmm);
        } else {
            devVerifyLayout(packResult, sheetWmm, sheetHmm);
        }

        setJobSource(invoice ? { serial: orderSerial(invoice), customer: orderCustomer(invoice), type: selType } : null);
        setResult({
            pack: packResult,
            sheetWmm,
            sheetHmm,
            unit,
            cuttingMode,
        });
    };

    // ═══ تحريك القطع على الخامة بالسحب ═══
    const kerfMm = () => Math.max(0, parseFloat(kerf) || 0);
    const hits = (a, b, k) => a.x < b.x + b.w + k && b.x < a.x + a.w + k && a.y < b.y + b.h + k && b.y < a.y + a.h + k;
    const collides = (sheet, pi, box) => sheet.placed.some((o, i) => i !== pi && hits(box, o, kerfMm() - 0.001 > 0 ? kerfMm() : 0));
    const inBounds = (box, W, H) => box.x >= -0.001 && box.y >= -0.001 && box.x + box.w <= W + 0.001 && box.y + box.h <= H + 0.001;

    const setPlaced = (si, pi, patch) => {
        setResult(prev => {
            if (!prev) return prev;
            const sheets = prev.pack.sheets.map((sh, i) => (i !== si ? sh : { ...sh, placed: sh.placed.map((p, j) => (j === pi ? { ...p, ...patch } : p)) }));
            return { ...prev, pack: { ...prev.pack, sheets } };
        });
    };

    const svgPoint = (e, svg) => {
        const ctm = svg.getScreenCTM();
        if (!ctm) return { x: 0, y: 0, scale: 1 };
        const pt = svg.createSVGPoint();
        pt.x = e.clientX; pt.y = e.clientY;
        const q = pt.matrixTransform(ctm.inverse());
        return { x: q.x, y: q.y, scale: 1 / ctm.a };
    };

    const onPieceDown = (e, si, pi) => {
        if (!editMode || !result) return;
        e.preventDefault();
        const svg = e.currentTarget.ownerSVGElement;
        const pt = svgPoint(e, svg);
        const piece = result.pack.sheets[si].placed[pi];
        e.currentTarget.setPointerCapture?.(e.pointerId);
        dragRef.current = { si, pi, svg, sx: pt.x, sy: pt.y, ox: piece.x, oy: piece.y, moved: false, clientX: e.clientX, clientY: e.clientY };
        setDragInfo({ si, pi, bad: false });
    };

    const onPieceMove = (e) => {
        const d = dragRef.current;
        if (!d || !result) return;
        if (!d.moved && Math.hypot(e.clientX - d.clientX, e.clientY - d.clientY) < 6) return;
        d.moved = true;
        const { sheetWmm: W, sheetHmm: H } = result;
        const sheet = result.pack.sheets[d.si];
        const p = sheet.placed[d.pi];
        const pt = svgPoint(e, d.svg);
        let nx = d.ox + (pt.x - d.sx);
        let ny = d.oy + (pt.y - d.sy);
        nx = Math.max(0, Math.min(W - p.w, nx));
        ny = Math.max(0, Math.min(H - p.h, ny));
        // مغناطيس: يلزق في حواف الخامة والقطع التانية (حوالي 14 بكسل على الشاشة)
        const snap = 14 * pt.scale;
        const k = kerfMm();
        let bestX = null, bestY = null;
        const tryX = (v) => { const dd = Math.abs(v - nx); if (dd <= snap && (!bestX || dd < bestX.d)) bestX = { v, d: dd }; };
        const tryY = (v) => { const dd = Math.abs(v - ny); if (dd <= snap && (!bestY || dd < bestY.d)) bestY = { v, d: dd }; };
        tryX(0); tryX(W - p.w); tryY(0); tryY(H - p.h);
        sheet.placed.forEach((o, i) => {
            if (i === d.pi) return;
            tryX(o.x + o.w + k); tryX(o.x - p.w - k); tryX(o.x); tryX(o.x + o.w - p.w);
            tryY(o.y + o.h + k); tryY(o.y - p.h - k); tryY(o.y); tryY(o.y + o.h - p.h);
        });
        if (bestX) nx = bestX.v;
        if (bestY) ny = bestY.v;
        nx = Math.max(0, Math.min(W - p.w, Math.round(nx)));
        ny = Math.max(0, Math.min(H - p.h, Math.round(ny)));
        const bad = collides(sheet, d.pi, { x: nx, y: ny, w: p.w, h: p.h });
        setPlaced(d.si, d.pi, { x: nx, y: ny });
        setDragInfo({ si: d.si, pi: d.pi, bad });
    };

    const onPieceUp = () => {
        const d = dragRef.current;
        dragRef.current = null;
        if (!d || !result) { setDragInfo(null); return; }
        const sheet = result.pack.sheets[d.si];
        const p = sheet.placed[d.pi];
        if (!d.moved) {
            // لمسة بسيطة = تدوير القطعة
            setDragInfo(null);
            if (!allowRotation) { setError('التدوير مقفول من إعدادات التقطيع'); return; }
            const rot = { x: p.x, y: p.y, w: p.h, h: p.w };
            rot.x = Math.min(rot.x, Math.max(0, result.sheetWmm - rot.w));
            rot.y = Math.min(rot.y, Math.max(0, result.sheetHmm - rot.h));
            if (!inBounds(rot, result.sheetWmm, result.sheetHmm) || collides(sheet, d.pi, rot)) {
                setError('مفيش مكان لتدوير القطعة دي هنا. حركها الأول.');
                return;
            }
            setError('');
            setPlaced(d.si, d.pi, { x: rot.x, y: rot.y, w: rot.w, h: rot.h, rotated: !p.rotated });
            return;
        }
        const bad = collides(sheet, d.pi, p) || !inBounds(p, result.sheetWmm, result.sheetHmm);
        if (bad) {
            setPlaced(d.si, d.pi, { x: d.ox, y: d.oy }); // رجّعها لمكانها لو فيه تداخل
            setError('القطعة كانت هتتداخل مع قطعة تانية، رجعتها لمكانها.');
        } else {
            setError('');
        }
        setDragInfo(null);
    };

    const handlePrint = () => window.print();

    // رسم عود واحد (الأطوال بالسنتيمتر أو المليمتر على حسب الوحدة)
    const rodBarSvg = (rod, ri) => {
        const W = 700, H = 54;
        const len = rodResult?.rodLenMm || 1;
        const sx = W / len;
        const FONT = "'Segoe UI', Tahoma, Arial, sans-serif";
        return (
            <svg key={ri} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${W} ${H}`}
                style={{ display: 'block', width: '100%', height: 'auto', direction: 'ltr' }}
                role="img" aria-label={`رسم العود رقم ${ri + 1}`}>
                <rect x="0" y="0" width={W} height={H} fill="#fff" stroke="#111" strokeWidth="1.5" />
                {rod.cuts.map((c, ci) => {
                    const x = c.x * sx;
                    const w = c.lenMm * sx;
                    const fs = Math.min(22, Math.max(11, w / 3.6));
                    return (
                        <g key={ci}>
                            <rect x={x} y="0" width={w} height={H} fill={`hsl(${hueForLabel(c.label)}, 60%, 85%)`} stroke="#111" strokeWidth="1" />
                            {w > 26 && (
                                <text x={x + w / 2} y={H / 2} textAnchor="middle" dominantBaseline="middle"
                                    fontSize={fs} fontWeight="700" fill="#111" fontFamily={FONT} direction="ltr">
                                    {fromMm(c.lenMm, unit)}
                                </text>
                            )}
                        </g>
                    );
                })}
            </svg>
        );
    };

    const handleShare = async () => {
        if (mode === 'rods') {
            if (!rodPrintRef.current || !rodResult) return;
            setSharing(true);
            try {
                const dateStr = new Date().toISOString().slice(0, 10);
                await shareInvoicePdf({
                    element: rodPrintRef.current,
                    customerName: 'تقطيع أعواد',
                    phoneNumber: '',
                    serialNumber: `CUT-${(jobSource?.serial || dateStr).replace(/[^A-Za-z0-9._-]/g, '')}-${fromMm(rodResult.rodLenMm, 'cm')}L`,
                    workshopName: printSettings?.workshop_name || 'النشاط',
                    fileNamePrefix: 'Cutting',
                    shareTitle: `تقطيع أعواد ${dateStr} - ${printSettings?.workshop_name || 'النشاط'}`,
                    shareText: `مرفق مخطط تقطيع الأعواد (${rodResult.rodCount} عود، ${rodResult.pieceCount} قطعة) من ${printSettings?.workshop_name || 'النشاط'}`,
                });
            } catch (e) {
                setError(e.message || 'فشل إنشاء ملف الـ PDF');
            } finally {
                setSharing(false);
            }
            return;
        }
        if (!printRef.current || !result) return;
        setSharing(true);
        try {
            const dateStr = new Date().toISOString().slice(0, 10);
            await shareInvoicePdf({
                element: printRef.current,
                customerName: 'تقطيع خامات',
                phoneNumber: '',
                serialNumber: `CUT-${(jobSource?.serial || dateStr).replace(/[^A-Za-z0-9._-]/g, '')}-${fromMm(result.sheetWmm, 'cm')}x${fromMm(result.sheetHmm, 'cm')}`,
                workshopName: printSettings?.workshop_name || 'النشاط',
                fileNamePrefix: 'Cutting',
                shareTitle: `تقطيع خامات ${dateStr} - ${printSettings?.workshop_name || 'النشاط'}`,
                shareText: `مرفق مخطط تقطيع الخامات (${stats.sheetCount} خامة، ${stats.pieceCount} قطعة) من ${printSettings?.workshop_name || 'النشاط'}`,
            });
        } catch (e) {
            setError(e.message || 'فشل إنشاء ملف الـ PDF');
        } finally {
            setSharing(false);
        }
    };

    // رسم كل الفواضل: الأكبر أخضر غامق، والباقي أخضر فاتح بالمقاس أو بالرقم، والهالك الصغير رمادي
    const offcutShapes = (st, W, H, font, screen) => {
        const unitAr = unit === 'cm' ? 'سم' : 'مم';
        const sw = Math.max(screen ? 4 : 3, W / 500);
        return (
            <g pointerEvents="none">
                {(st.slivers || []).map((r, i) => (
                    <rect key={'s' + i} x={r.x} y={r.y} width={r.w} height={r.h} fill="rgba(120,120,120,0.28)" stroke="#777" strokeWidth={sw / 2} />
                ))}
                {(st.offcuts || []).map((r, i) => {
                    const main = i === 0;
                    const size = fmtDims(r.w, r.h);
                    const full = main ? `فاضلة ${size} ${unitAr}` : size;
                    const fitsFull = r.w > W * 0.1 && r.h > H * 0.055;
                    const fsz = Math.min(r.h / 2.4, r.w / (full.length * 0.55), W / 16);
                    const fitsNum = Math.min(r.w, r.h) > W * 0.022;
                    return (
                        <g key={'o' + i}>
                            <rect x={r.x} y={r.y} width={r.w} height={r.h}
                                fill={main ? 'rgba(34,197,94,0.28)' : 'rgba(34,197,94,0.16)'} stroke="#16a34a" strokeWidth={sw} strokeDasharray="30 18" />
                            {fitsFull && fsz > W * 0.012 && (
                                <text x={r.x + r.w / 2} y={r.y + r.h / 2} textAnchor="middle" dominantBaseline="middle"
                                    fontSize={fsz} fontWeight="700" fill="#15803d" fontFamily={font || undefined}>{full}</text>
                            )}
                            {!(fitsFull && fsz > W * 0.012) && fitsNum && (
                                <text x={r.x + r.w / 2} y={r.y + r.h / 2} textAnchor="middle" dominantBaseline="middle"
                                    fontSize={Math.max(W / 60, Math.min(r.w, r.h) * 0.7)} fontWeight="700" fill="#15803d" fontFamily={font || undefined}>{'#' + (i + 1)}</text>
                            )}
                        </g>
                    );
                })}
            </g>
        );
    };
    // سطر الشرح للفواضل اللي اتكتب لها رقم بس
    const offcutLegend = (st, W, H) => {
        const unitAr = unit === 'cm' ? 'سم' : 'مم';
        const parts = [];
        (st.offcuts || []).forEach((r, i) => {
            const main = i === 0;
            const full = main ? `فاضلة ${fmtDims(r.w, r.h)} ${unitAr}` : fmtDims(r.w, r.h);
            const fsz = Math.min(r.h / 2.4, r.w / (full.length * 0.55), W / 16);
            const fitsFull = r.w > W * 0.1 && r.h > H * 0.055 && fsz > W * 0.012;
            if (!fitsFull) parts.push(`#${i + 1}: ${fmtDims(r.w, r.h)} ${unitAr}`);
        });
        const note = (st.slivers || []).length ? ' | الرمادي: هالك أقل من 5 سم' : '';
        return parts.length ? 'فواضل صغيرة: ' + parts.join(' ، ') + note : (note ? note.slice(3) : '');
    };

    const fmtDims = (wMm, hMm) => `${fromMm(wMm, unit)}×${fromMm(hMm, unit)}`;

    return (
        <div className="cutting-container">
            {/* ═══ المدخلات ═══ */}
            <div className="cutting-inputs-card no-print">
                <h2 className="cutting-title">
                    <Scissors size={22} />
                    تقطيع الخامات
                </h2>
                <p className="cutting-hint">
                    {mode === 'rods'
                        ? 'ادخل طول العود والقطع المطلوبة، والبرنامج يرص القطع على الأعواد ويقولك كل عود فيه إيه والفاضل منه.'
                        : 'أدخل مقاس الخامة والقطع المطلوبة، والبرنامج هيرتبها على الخامات. اختار طريقة القطع المناسبة لخامتك: مستقيم (قصات كاملة من طرف لطرف)، أو حر (القطع بتتوزع بحرية).'}
                </p>

                <div className="cutting-invoice-box">
                    <label>ربط بفاتورة (اختياري)</label>
                    <select value={invoiceId} onChange={e => pickInvoice(e.target.value)}>
                        <option value="">— إدخال يدوي —</option>
                        {(orders || []).filter(o => (o.items || []).some(it => !it.isPiece && parseFloat(it.length) > 0)).map(o => (
                            <option key={o.id} value={o.id}>
                                {orderSerial(o) || 'فاتورة'} - {orderCustomer(o)}
                            </option>
                        ))}
                    </select>
                    {invoice && (
                        <>
                            <div className="cutting-type-chips">
                                {chipGroups.list.length > 1 && (
                                    <button type="button" className={selType === '' ? 'active' : ''} onClick={() => applyInvoiceType('')}>
                                        كل الأصناف
                                    </button>
                                )}
                                {chipGroups.list.map(g => (
                                    <button type="button" key={g.name} className={selType === g.name ? 'active' : ''} onClick={() => applyInvoiceType(g.name)}>
                                        {g.name} <span>({g.count})</span>
                                    </button>
                                ))}
                            </div>
                            <p className="cutting-invoice-note">
                                {mode === 'rods'
                                    ? 'القطع اتحملت من الفاتورة: كل بند متر طولي بيتحول لقطع بطول وعرض البند. تقدر تعدل أي طول أو تضيف قطعة.'
                                    : 'القطع اتحملت من الفاتورة (كل صنف لوحده). تقدر تعدل أي مقاس أو تضيف قطع.'}
                                {mode === 'sheets' && typeGroups.skipped > 0 ? ` (${typeGroups.skipped} بند بالقطعة من غير مقاسات اتخطى)` : ''}
                            </p>
                        </>
                    )}
                </div>

                <div className="cutting-mode-switch" role="tablist" aria-label="نوع التقطيع">
                    <button type="button" role="tab" aria-selected={mode === 'sheets'}
                        className={mode === 'sheets' ? 'active' : ''} onClick={() => switchMode('sheets')}>
                        ألواح
                    </button>
                    <button type="button" role="tab" aria-selected={mode === 'rods'}
                        className={mode === 'rods' ? 'active' : ''} onClick={() => switchMode('rods')}>
                        أعواد
                    </button>
                </div>

                {mode === 'sheets' ? (<>
                <div className="cutting-sheet-row">
                    <div className="cutting-field">
                        <label>عرض الخامة</label>
                        <input type="number" min="0" value={sheetW} onChange={e => setSheetW(e.target.value)} placeholder="321" />
                    </div>
                    <div className="cutting-field">
                        <label>طول الخامة</label>
                        <input type="number" min="0" value={sheetH} onChange={e => setSheetH(e.target.value)} placeholder="225" />
                    </div>
                    <div className="cutting-field">
                        <label>وحدة القياس</label>
                        <div className="cutting-unit-toggle">
                            <button type="button" className={unit === 'cm' ? 'active' : ''} onClick={() => switchUnit('cm')}>سم</button>
                            <button type="button" className={unit === 'mm' ? 'active' : ''} onClick={() => switchUnit('mm')}>مم</button>
                        </div>
                    </div>
                    <div className="cutting-field">
                        <label>فاقد القطع (مم)</label>
                        <input type="number" min="0" value={kerf} onChange={e => setKerf(e.target.value)} placeholder="3" />
                    </div>
                    <div className="cutting-field cutting-field-mode">
                        <label>طريقة القطع</label>
                        <div className="cutting-unit-toggle">
                            <button type="button" className={cuttingMode === 'straight' ? 'active' : ''} onClick={() => switchCuttingMode('straight')}>مستقيم</button>
                            <button type="button" className={cuttingMode === 'free' ? 'active' : ''} onClick={() => switchCuttingMode('free')}>حر</button>
                        </div>
                    </div>
                </div>
                <p className="cutting-hint cutting-mode-note">
                    {cuttingMode === 'free'
                        ? 'التقطيع الحر: القطع بتتوزع بأي شكل على الخامة، وممكن قطعة تتقص من داخل الفراغ اللي حوالين قطعة تانية (مناسب للخامات اللي بتتقص بحرية).'
                        : 'القطع المستقيم: كل قصة خط مستقيم من الطرف للطرف بالظبط، ومفيش قطعة بتتاخد من داخل قطعة تانية.'}
                </p>

                <label className="cutting-rotation-toggle">
                    <input type="checkbox" checked={allowRotation} onChange={e => setAllowRotation(e.target.checked)} />
                    <RotateCw size={16} />
                    السماح بتدوير القطع 90 درجة
                </label>

                <div className="cutting-pieces-header">
                    <h3>القطع المطلوبة</h3>
                    <button type="button" className="cutting-add-piece" onClick={addPiece}>
                        <Plus size={16} /> إضافة قطعة
                    </button>
                </div>

                <div className="cutting-pieces-list">
                    {pieces.map((p, idx) => (
                        <div key={p.id} className="cutting-piece-row">
                            <span className="cutting-piece-num">{idx + 1}</span>
                            <label className="cp-field cp-name">
                                <span>اسم القطعة (اختياري)</span>
                                <input
                                    type="text"
                                    className="cutting-piece-label"
                                    placeholder="مثال: باب"
                                    value={p.label}
                                    onChange={e => updatePiece(p.id, 'label', e.target.value)}
                                />
                            </label>
                            <label className="cp-field">
                                <span>العرض ({unit === 'cm' ? 'سم' : 'مم'})</span>
                                <input
                                    type="text" inputMode="decimal" enterKeyHint="next" autoComplete="off"
                                    placeholder="0"
                                    value={p.w}
                                    onChange={e => updatePiece(p.id, 'w', latin(e.target.value))}
                                />
                            </label>
                            <label className="cp-field">
                                <span>الطول ({unit === 'cm' ? 'سم' : 'مم'})</span>
                                <input
                                    type="text" inputMode="decimal" enterKeyHint="next" autoComplete="off"
                                    placeholder="0"
                                    value={p.h}
                                    onChange={e => updatePiece(p.id, 'h', latin(e.target.value))}
                                />
                            </label>
                            <label className="cp-field cp-qty">
                                <span>العدد</span>
                                <input
                                    type="text" inputMode="numeric" enterKeyHint="done" autoComplete="off"
                                    placeholder="1"
                                    value={p.qty}
                                    onChange={e => updatePiece(p.id, 'qty', latin(e.target.value).replace(/[^0-9]/g, ''))}
                                />
                            </label>
                            <button type="button" className="cutting-remove-piece" onClick={() => removePiece(p.id)} title="حذف القطعة" aria-label="حذف القطعة">
                                <Trash2 size={18} />
                            </button>
                        </div>
                    ))}
                </div>
                </>) : (<>
                <div className="cutting-sheet-row">
                    <div className="cutting-field">
                        <label>طول العود ({unit === 'cm' ? 'سم' : 'مم'})</label>
                        <input
                            type="text" inputMode="decimal" enterKeyHint="next" autoComplete="off"
                            placeholder="مثال: 600"
                            value={rodLen}
                            onChange={e => setRodLen(latin(e.target.value))}
                        />
                    </div>
                    <div className="cutting-field">
                        <label>وحدة القياس</label>
                        <div className="cutting-unit-toggle">
                            <button type="button" className={unit === 'cm' ? 'active' : ''} onClick={() => switchUnit('cm')}>سم</button>
                            <button type="button" className={unit === 'mm' ? 'active' : ''} onClick={() => switchUnit('mm')}>مم</button>
                        </div>
                    </div>
                    <div className="cutting-field">
                        <label>فاقد القطع (مم)</label>
                        <input type="number" min="0" value={kerf} onChange={e => setKerf(e.target.value)} placeholder="3" />
                    </div>
                </div>
                <div className="cutting-pieces-header">
                    <h3>القطع المطلوبة</h3>
                    <button type="button" className="cutting-add-piece" onClick={addRodPiece}>
                        <Plus size={16} /> إضافة قطعة
                    </button>
                </div>

                <div className="cutting-pieces-list">
                    {rodPieces.map((p, idx) => (
                        <div key={p.id} className="cutting-piece-row rod-row">
                            <span className="cutting-piece-num">{idx + 1}</span>
                            <label className="cp-field cp-name">
                                <span>اسم القطعة (اختياري)</span>
                                <input
                                    type="text"
                                    className="cutting-piece-label"
                                    placeholder="مثال: حرف"
                                    value={p.label}
                                    onChange={e => updateRodPiece(p.id, 'label', e.target.value)}
                                />
                            </label>
                            <label className="cp-field">
                                <span>الطول ({unit === 'cm' ? 'سم' : 'مم'})</span>
                                <input
                                    type="text" inputMode="decimal" enterKeyHint="next" autoComplete="off"
                                    placeholder="0"
                                    value={p.len}
                                    onChange={e => updateRodPiece(p.id, 'len', latin(e.target.value))}
                                />
                            </label>
                            <label className="cp-field cp-qty">
                                <span>العدد</span>
                                <input
                                    type="text" inputMode="numeric" enterKeyHint="done" autoComplete="off"
                                    placeholder="1"
                                    value={p.qty}
                                    onChange={e => updateRodPiece(p.id, 'qty', latin(e.target.value).replace(/[^0-9]/g, ''))}
                                />
                            </label>
                            <button type="button" className="cutting-remove-piece" onClick={() => removeRodPiece(p.id)} title="حذف القطعة" aria-label="حذف القطعة">
                                <Trash2 size={18} />
                            </button>
                        </div>
                    ))}
                </div>
                </>)}

                {error && <p className="cutting-error">⚠️ {error}</p>}
                {mode === 'rods' && rodNote && <p className="cutting-hint">{rodNote}</p>}

                <button type="button" className="cutting-calc-btn" onClick={mode === 'rods' ? handleCalculateRods : handleCalculate}>
                    <Scissors size={18} />
                    احسب التقطيع
                </button>
            </div>

            {/* ═══ النتائج ═══ */}
            {mode === 'sheets' && result && (
                <div className="cutting-results" ref={resultsRef}>
                    <div className="cutting-results-head">
                        <h3>نتيجة التقطيع - {printSettings?.workshop_name || 'النشاط'}</h3>
                        <p>
                            الخامة: {fmtDims(result.sheetWmm, result.sheetHmm)} {unit === 'cm' ? 'سم' : 'مم'}
                            {' • '}فاقد القطع: {kerf || 0} مم
                            {allowRotation ? ' • التدوير مسموح' : ' • بدون تدوير'}
                            {result.cuttingMode === 'free' ? ' • تقطيع حر' : ' • قطع مستقيم'}
                            {jobSource ? ` • فاتورة ${jobSource.serial} - ${jobSource.customer}${jobSource.type ? ' - ' + jobSource.type : ' - كل الأصناف'}` : ''}
                        </p>
                    </div>

                    {/* قائمة القطع */}
                    <div className="cutting-cutlist">
                        <h4>قائمة القطع</h4>
                        <table>
                            <thead>
                                <tr>
                                    <th>القطعة</th>
                                    <th>المقاس ({unit === 'cm' ? 'سم' : 'مم'})</th>
                                    <th>العدد</th>
                                </tr>
                            </thead>
                            <tbody>
                                {pieces
                                    .filter(p => toMm(p.w, unit) > 0 && toMm(p.h, unit) > 0 && (parseFloat(p.qty) || 0) > 0)
                                    .map(p => (
                                        <tr key={p.id}>
                                            <td>{p.label?.trim() || 'بدون اسم'}</td>
                                            <td>{p.w}×{p.h}</td>
                                            <td>{p.qty}</td>
                                        </tr>
                                    ))}
                            </tbody>
                        </table>
                    </div>

                    {/* الإجماليات */}
                    <div className="cutting-totals">
                        <div className="cutting-total-item">
                            <span className="cutting-total-val">{stats.sheetCount}</span>
                            <span className="cutting-total-label">خامة مستخدمة</span>
                        </div>
                        <div className="cutting-total-item">
                            <span className="cutting-total-val">{stats.pieceCount}</span>
                            <span className="cutting-total-label">قطعة</span>
                        </div>
                        <div className="cutting-total-item">
                            <span className="cutting-total-val">{stats.totalWastePct.toFixed(1)}%</span>
                            <span className="cutting-total-label">إجمالي الهالك</span>
                        </div>
                    </div>

                    {result.pack.unplaced.length > 0 && (
                        <p className="cutting-error">
                            ⚠️ {result.pack.unplaced.length} قطعة أكبر من الخامة ولم يتم وضعها - راجع مقاساتها.
                        </p>
                    )}

                    <div className="cutting-edit-bar no-print">
                        <button type="button" className={`cutting-edit-toggle ${editMode ? 'on' : ''}`} onClick={() => { setEditMode(v => !v); setError(''); }}>
                            ✋ {editMode ? 'إيقاف تحريك القطع' : 'تحريك القطع بإيدك'}
                        </button>
                        {editMode && (
                            <>
                                <button type="button" className="cutting-edit-toggle" onClick={handleCalculate}>↺ رجّع الترتيب التلقائي</button>
                                <p>اسحب القطعة وهتلزق في الحواف. المس القطعة من غير سحب لتدويرها. الفاضلة (الأخضر) والهالك بيتحسبوا لحظياً. تنبيه: التحريك اليدوي ممكن يطلع ترتيب مش قابل للقص المستقيم، راجعه قبل القص.</p>
                            </>
                        )}
                    </div>
                    {error && <p className="cutting-error no-print">⚠️ {error}</p>}

                    {/* رسم كل خامة */}
                    {result.pack.sheets.map((sheet, si) => (
                        <div key={si} className="cutting-sheet-card">
                            <div className="cutting-sheet-head">
                                <strong>الخامة رقم {si + 1}</strong>
                                <span>
                                    {sheet.placed.length} قطعة
                                    {' • '}مستغل: {areaDisplay(stats.perSheet[si].used, unit)}
                                    {' • '}هالك: {stats.perSheet[si].wastePct.toFixed(1)}%
                                </span>
                                <span className="cutting-offcut-line">
                                    أكبر فاضلة: {fmtDims(stats.perSheet[si].offcut.w, stats.perSheet[si].offcut.h)} {unit === 'cm' ? 'سم' : 'مم'}
                                </span>
                            </div>
                            <svg
                                className="cutting-sheet-svg"
                                viewBox={`0 0 ${result.sheetWmm} ${result.sheetHmm}`}
                                preserveAspectRatio="xMidYMid meet"
                                role="img"
                                aria-label={`مخطط الخامة رقم ${si + 1}`}
                                style={editMode ? { touchAction: 'none' } : undefined}
                            >
                                <rect x="0" y="0" width={result.sheetWmm} height={result.sheetHmm} className="cutting-svg-bg" />
                                {offcutShapes(stats.perSheet[si], result.sheetWmm, result.sheetHmm, null, true)}
                                {sheet.placed.map((p, pi) => {
                                    const hue = hueForLabel(p.label);
                                    const fontSize = Math.max(18, Math.min(p.w, p.h) / 5);
                                    const showText = p.w > 300 && p.h > 200;
                                    return (
                                        <g key={pi}
                                            onPointerDown={e => onPieceDown(e, si, pi)}
                                            onPointerMove={onPieceMove}
                                            onPointerUp={onPieceUp}
                                            onPointerCancel={onPieceUp}
                                            style={editMode ? { cursor: 'grab', touchAction: 'none' } : undefined}>
                                            <rect
                                                x={p.x} y={p.y} width={p.w} height={p.h}
                                                fill={`hsl(${hue}, 65%, 82%)`}
                                                stroke={dragInfo && dragInfo.si === si && dragInfo.pi === pi ? (dragInfo.bad ? '#dc2626' : '#2563eb') : `hsl(${hue}, 55%, 38%)`}
                                                strokeWidth={dragInfo && dragInfo.si === si && dragInfo.pi === pi ? 14 : 6}
                                            />
                                            {showText && (
                                                <text
                                                    x={p.x + p.w / 2}
                                                    y={p.y + p.h / 2}
                                                    textAnchor="middle"
                                                    dominantBaseline="middle"
                                                    fontSize={fontSize}
                                                    fill={`hsl(${hue}, 55%, 25%)`}
                                                >
                                                    {(p.label || 'قطعة') + (p.rotated ? ' ↻' : '')}
                                                </text>
                                            )}
                                            {showText && (
                                                <text
                                                    x={p.x + p.w / 2}
                                                    y={p.y + p.h / 2 + fontSize * 1.2}
                                                    textAnchor="middle"
                                                    dominantBaseline="middle"
                                                    fontSize={fontSize * 0.8}
                                                    fill={`hsl(${hue}, 45%, 35%)`}
                                                >
                                                    {fmtDims(p.w, p.h)}
                                                </text>
                                            )}
                                        </g>
                                    );
                                })}
                            </svg>
                            {offcutLegend(stats.perSheet[si], result.sheetWmm, result.sheetHmm) && (
                                <p className="cutting-offcut-legend">{offcutLegend(stats.perSheet[si], result.sheetWmm, result.sheetHmm)}</p>
                            )}
                        </div>
                    ))}

                    <div className="cutting-results-actions no-print">
                        <button type="button" className="cutting-action-btn print" onClick={handlePrint}>
                            <Printer size={16} /> طباعة A4
                        </button>
                        <button type="button" className="cutting-action-btn whatsapp" onClick={handleShare} disabled={sharing}>
                            <MessageCircle size={16} /> {sharing ? 'جاري تجهيز الـ PDF...' : 'مشاركة PDF واتساب'}
                        </button>
                    </div>
                </div>
            )}

            {/* ═══ نتائج الأعواد ═══ */}
            {mode === 'rods' && rodResult && (
                <div className="cutting-results" ref={resultsRef}>
                    <div className="cutting-results-head">
                        <h3>نتيجة تقطيع الأعواد - {printSettings?.workshop_name || 'النشاط'}</h3>
                        <p>
                            طول العود: {fromMm(rodResult.rodLenMm, unit)} {unit === 'cm' ? 'سم' : 'مم'}
                            {' • '}فاقد القطع: {kerf || 0} مم
                            {jobSource ? ` • فاتورة ${jobSource.serial} - ${jobSource.customer}` : ''}
                        </p>
                    </div>

                    <div className="cutting-cutlist">
                        <h4>قائمة القطع</h4>
                        <table>
                            <thead>
                                <tr>
                                    <th>القطعة</th>
                                    <th>الطول ({unit === 'cm' ? 'سم' : 'مم'})</th>
                                    <th>العدد</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rodPieces
                                    .filter(p => toMm(p.len, unit) > 0 && (parseInt(p.qty, 10) || 0) > 0)
                                    .map(p => (
                                        <tr key={p.id}>
                                            <td>{p.label?.trim() || 'بدون اسم'}</td>
                                            <td>{p.len}</td>
                                            <td>{p.qty}</td>
                                        </tr>
                                    ))}
                            </tbody>
                        </table>
                    </div>

                    <div className="cutting-totals">
                        <div className="cutting-total-item">
                            <span className="cutting-total-val">{rodResult.rodCount}</span>
                            <span className="cutting-total-label">عود مستخدم</span>
                        </div>
                        <div className="cutting-total-item">
                            <span className="cutting-total-val">{rodResult.pieceCount}</span>
                            <span className="cutting-total-label">قطعة</span>
                        </div>
                        <div className="cutting-total-item">
                            <span className="cutting-total-val">{rodResult.wastePct.toFixed(1)}%</span>
                            <span className="cutting-total-label">إجمالي الفاقد</span>
                        </div>
                    </div>

                    {rodResult.tooLong.length > 0 && (
                        <p className="cutting-error">
                            ⚠️ قطع أطول من العود ومش داخلة فيه: {rodResult.tooLong.map(t => `${t.label?.trim() || 'بدون اسم'} ${fromMm(t.lenMm, unit)} × ${t.qty}`).join(' • ')} — راجع طولها أو طول العود.
                        </p>
                    )}

                    {rodResult.rods.map((rod, ri) => {
                        const left = Math.max(0, rodResult.rodLenMm - rod.used);
                        return (
                            <div key={ri} className="cutting-sheet-card">
                                <div className="cutting-sheet-head">
                                    <strong>العود رقم {ri + 1}</strong>
                                    <span>{rod.cuts.length} قطعة</span>
                                    <span className="cutting-offcut-line">
                                        فاضل {fromMm(left, unit)} {unit === 'cm' ? 'سم' : 'مم'}
                                    </span>
                                </div>
                                <div className="cutting-rod-bar">{rodBarSvg(rod, ri)}</div>
                                <div className="rod-chips" dir="ltr">
                                    {rod.cuts.map((c, ci) => {
                                        const isDragging = dragChip && dragChip.ri === ri && dragChip.ci === ci;
                                        const isTarget = dropChip && dropChip.ri === ri && dropChip.ci === ci;
                                        return (
                                            <button
                                                type="button"
                                                key={ci}
                                                data-rod-chip="1"
                                                data-rod={ri}
                                                data-ci={ci}
                                                className={`rod-chip${isDragging ? ' dragging' : ''}${isTarget ? ' drop-target' : ''}`}
                                                style={{ borderColor: `hsl(${hueForLabel(c.label)}, 55%, 62%)`, background: `hsl(${hueForLabel(c.label)}, 60%, 92%)` }}
                                                title="اسحب القطعة تحطها قبل أو بعد قطعة تانية"
                                                onPointerDown={(e) => chipPointerDown(e, ri, ci)}
                                                onPointerMove={chipPointerMove}
                                                onPointerUp={chipPointerUp}
                                                onPointerCancel={() => { dragStart.current = null; setDragChip(null); setDropChip(null); }}
                                            >
                                                <span className="rod-chip-idx">{ci + 1}</span>
                                                <span className="rod-chip-len">{fromMm(c.lenMm, unit)}</span>
                                                {c.label ? <span className="rod-chip-label">{c.label}</span> : null}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    })}
                    <div className="rod-drag-hint no-print">
                        <span>اسحب أي قطعة جوه العود تحطها قبل اللي بعدها أو بعدها — الترتيب بيفضل زي ما ظبطته.</span>
                        <button type="button" className="rod-reset-btn" onClick={resetRodOrder}>رجّع الترتيب التلقائي</button>
                    </div>

                    <div className="cutting-results-actions no-print">
                        <button type="button" className="cutting-action-btn print" onClick={handlePrint}>
                            <Printer size={16} /> طباعة A4
                        </button>
                        <button type="button" className="cutting-action-btn whatsapp" onClick={handleShare} disabled={sharing}>
                            <MessageCircle size={16} /> {sharing ? 'جاري تجهيز الـ PDF...' : 'مشاركة PDF واتساب'}
                        </button>
                    </div>
                </div>
            )}

            {/* ═══ ورقة الطباعة / PDF: المقاسات + رسم التقطيع بس ═══ */}
            {mode === 'sheets' && result && (() => {
                const unitAr = unit === 'cm' ? 'سم' : 'مم';
                const rows = pieces.filter(p => toMm(p.w, unit) > 0 && toMm(p.h, unit) > 0 && (parseFloat(p.qty) || 0) > 0);
                const svgW = 700;
                const FONT = "'Segoe UI', Tahoma, Arial, sans-serif";
                return (
                    <div className="cutting-print-sheet print-area" ref={printRef} dir="rtl"
                        style={{ fontFamily: FONT, color: '#111', background: '#fff', direction: 'rtl' }}>
                        {/* العنوان + جدول المقاسات كـ SVG عشان العربي يطلع سليم في الـ PDF */}
                        {(() => {
                            const rowH = 30;
                            const top = 62;
                            const sumTop = top + (rows.length + 1) * rowH + 22;
                            const hH = sumTop + (result.pack.sheets.length + 1) * 22 + 4;
                            const cols = [{ x: 700, w: 300, t: 'القطعة' }, { x: 400, w: 260, t: `المقاس (${unitAr})` }, { x: 140, w: 140, t: 'العدد' }];
                            const colRight = [700, 400, 140];
                            const colW = [300, 260, 140];
                            return (
                                <svg xmlns="http://www.w3.org/2000/svg" width={svgW} height={hH} viewBox={`0 0 ${svgW} ${hH}`}
                                    style={{ display: 'block', maxWidth: '100%', height: 'auto', marginBottom: 14, direction: 'rtl' }}>
                                    <text x={svgW / 2} y="22" textAnchor="middle" fontSize="20" fontWeight="700" fill="#111" fontFamily={FONT} direction="rtl">
                                        {printSettings?.workshop_name || 'النشاط'}
                                    </text>
                                    <text x={svgW / 2} y="46" textAnchor="middle" fontSize="14" fill="#111" fontFamily={FONT} direction="rtl">
                                        {`مقاس الخامة: ${fmtDims(result.sheetWmm, result.sheetHmm)} ${unitAr}`}
                                        {result.cuttingMode === 'free' ? ' - تقطيع حر' : ' - قطع مستقيم'}
                                        {jobSource ? ` - فاتورة ${jobSource.serial} (${jobSource.customer})${jobSource.type ? ' - ' + jobSource.type : ''}` : ''}
                                    </text>
                                    {[{ t: null }, ...rows].map((r, ri) => {
                                        const y = top + ri * rowH;
                                        const vals = ri === 0
                                            ? cols.map(c => c.t)
                                            : [r.label?.trim() || 'بدون اسم', `${r.w} × ${r.h}`, String(r.qty)];
                                        return (
                                            <g key={ri}>
                                                {colRight.map((cr, ci) => (
                                                    <g key={ci}>
                                                        <rect x={cr - colW[ci]} y={y} width={colW[ci]} height={rowH}
                                                            fill={ri === 0 ? '#eee' : '#fff'} stroke="#888" strokeWidth="1" />
                                                        <text x={cr - colW[ci] / 2} y={y + rowH / 2} textAnchor="middle" dominantBaseline="middle"
                                                            fontSize="15" fontWeight={ri === 0 || ci === 1 ? '700' : '400'} fill="#111" fontFamily={FONT} direction={ci === 1 ? 'ltr' : 'rtl'}>
                                                            {vals[ci]}
                                                        </text>
                                                    </g>
                                                ))}
                                            </g>
                                        );
                                    })}
                                    <text x={svgW} y={sumTop} textAnchor="start" fontSize="15" fontWeight="700" fill="#111" fontFamily={FONT} direction="rtl">
                                        {'الفاضلة (أكبر مستطيل فاضي) في كل خامة:'}
                                    </text>
                                    {result.pack.sheets.map((sh, si) => (
                                        <text key={si} x={svgW} y={sumTop + (si + 1) * 22} textAnchor="start" fontSize="14" fill="#15803d" fontWeight="700" fontFamily={FONT} direction="rtl">
                                            {`الخامة ${si + 1}: فاضلة ${fmtDims(stats.perSheet[si].offcut.w, stats.perSheet[si].offcut.h)} ${unitAr}${stats.perSheet[si].offcuts.length > 1 ? ` (+${stats.perSheet[si].offcuts.length - 1} فواضل أصغر)` : ''}`}
                                        </text>
                                    ))}
                                </svg>
                            );
                        })()}
                        {result.pack.sheets.map((sheet, si) => {
                            const svgH = Math.round(svgW * result.sheetHmm / result.sheetWmm);
                            return (
                                <div key={si} className="pdf-sheet" style={{ marginBottom: 14, pageBreakInside: 'avoid', breakInside: 'avoid' }}>
                                    <svg xmlns="http://www.w3.org/2000/svg" width={svgW} height="26" viewBox={`0 0 ${svgW} 26`}
                                        style={{ display: 'block', maxWidth: '100%', height: 'auto', direction: 'rtl' }}>
                                        <text x={svgW} y="18" textAnchor="start" fontSize="16" fontWeight="700" fill="#111" fontFamily={FONT} direction="rtl">
                                            {`الخامة رقم ${si + 1} - ${sheet.placed.length} قطعة - أكبر فاضلة ${fmtDims(stats.perSheet[si].offcut.w, stats.perSheet[si].offcut.h)} ${unitAr}`}
                                        </text>
                                    </svg>
                                    <svg
                                        xmlns="http://www.w3.org/2000/svg"
                                        width={svgW} height={svgH}
                                        viewBox={`0 0 ${result.sheetWmm} ${result.sheetHmm}`}
                                        style={{ display: 'block', maxWidth: '100%', height: 'auto', border: '1px solid #333' }}
                                    >
                                        <rect x="0" y="0" width={result.sheetWmm} height={result.sheetHmm} fill="#fff" />
                                        {offcutShapes(stats.perSheet[si], result.sheetWmm, result.sheetHmm, FONT, false)}
                                        {sheet.placed.map((p, pi) => {
                                            const hue = hueForLabel(p.label);
                                            const dims = fmtDims(p.w, p.h);
                                            const name = (p.label || '').trim();
                                            // حجم الخط يتظبط على حسب القطعة عشان النص يتحط جواها
                                            const fs = Math.max(14, Math.min(p.h / 3, (p.w / (dims.length * 0.62)) , result.sheetWmm / 22));
                                            const cx = p.x + p.w / 2;
                                            const cy = p.y + p.h / 2;
                                            return (
                                                <g key={pi}>
                                                    <rect x={p.x} y={p.y} width={p.w} height={p.h}
                                                        fill={`hsl(${hue}, 60%, 88%)`} stroke="#222" strokeWidth={Math.max(2, result.sheetWmm / 400)} />
                                                    <text x={cx} y={name ? cy - fs * 0.15 : cy} textAnchor="middle" dominantBaseline="middle"
                                                        fontSize={fs} fontWeight="700" fill="#111" fontFamily={FONT}>
                                                        {dims}
                                                    </text>
                                                    {name && p.h > fs * 2.6 && (
                                                        <text x={cx} y={cy + fs * 1.05} textAnchor="middle" dominantBaseline="middle"
                                                            fontSize={Math.max(10, Math.min(fs * 0.7, p.w / (name.length * 0.65)))} fill="#333" fontFamily={FONT}>
                                                            {name}
                                                        </text>
                                                    )}
                                                </g>
                                            );
                                        })}
                                    </svg>
                                    {offcutLegend(stats.perSheet[si], result.sheetWmm, result.sheetHmm) && (
                                        <div style={{ fontSize: 12, fontWeight: 700, color: '#15803d', marginTop: 4, direction: 'rtl' }}>
                                            {offcutLegend(stats.perSheet[si], result.sheetWmm, result.sheetHmm)}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                );
            })()}

            {/* ═══ ورقة طباعة الأعواد ═══ */}
            {mode === 'rods' && rodResult && (() => {
                const unitAr = unit === 'cm' ? 'سم' : 'مم';
                const rows = rodPieces.filter(p => toMm(p.len, unit) > 0 && (parseInt(p.qty, 10) || 0) > 0);
                const svgW = 700;
                const FONT = "'Segoe UI', Tahoma, Arial, sans-serif";
                return (
                    <div className="cutting-print-sheet print-area" ref={rodPrintRef} dir="rtl"
                        style={{ fontFamily: FONT, color: '#111', background: '#fff', direction: 'rtl' }}>
                        {(() => {
                            const rowH = 30;
                            const top = 62;
                            const sumTop = top + (rows.length + 1) * rowH + 22;
                            const hH = sumTop + 48;
                            const colRight = [700, 400, 140];
                            const colW = [300, 260, 140];
                            const heads = ['القطعة', `الطول (${unitAr})`, 'العدد'];
                            return (
                                <svg xmlns="http://www.w3.org/2000/svg" width={svgW} height={hH} viewBox={`0 0 ${svgW} ${hH}`}
                                    style={{ display: 'block', maxWidth: '100%', height: 'auto', marginBottom: 14, direction: 'rtl' }}>
                                    <text x={svgW / 2} y="22" textAnchor="middle" fontSize="20" fontWeight="700" fill="#111" fontFamily={FONT} direction="rtl">
                                        {printSettings?.workshop_name || 'النشاط'}
                                    </text>
                                    <text x={svgW / 2} y="46" textAnchor="middle" fontSize="14" fill="#111" fontFamily={FONT} direction="rtl">
                                        {`تقطيع أعواد - طول العود: ${fromMm(rodResult.rodLenMm, unit)} ${unitAr}`}
                                        {` - فاقد القطع: ${kerf || 0} مم`}
                                        {jobSource ? ` - فاتورة ${jobSource.serial} (${jobSource.customer})` : ''}
                                    </text>
                                    {[{ t: null }, ...rows].map((r, ri) => {
                                        const y = top + ri * rowH;
                                        const vals = ri === 0
                                            ? heads
                                            : [r.label?.trim() || 'بدون اسم', String(r.len), String(r.qty)];
                                        return (
                                            <g key={ri}>
                                                {colRight.map((cr, ci) => (
                                                    <g key={ci}>
                                                        <rect x={cr - colW[ci]} y={y} width={colW[ci]} height={rowH}
                                                            fill={ri === 0 ? '#eee' : '#fff'} stroke="#888" strokeWidth="1" />
                                                        <text x={cr - colW[ci] / 2} y={y + rowH / 2} textAnchor="middle" dominantBaseline="middle"
                                                            fontSize="15" fontWeight={ri === 0 || ci === 1 ? '700' : '400'} fill="#111" fontFamily={FONT} direction={ci === 1 ? 'ltr' : 'rtl'}>
                                                            {vals[ci]}
                                                        </text>
                                                    </g>
                                                ))}
                                            </g>
                                        );
                                    })}
                                    <text x={svgW * 0.845} y={sumTop} textAnchor="middle" fontSize="15" fontWeight="700" fill="#111" fontFamily={FONT}>
                                        {`عدد الأعواد: ${rodResult.rodCount}`}
                                    </text>
                                    <text x={svgW * 0.52} y={sumTop} textAnchor="middle" fontSize="15" fontWeight="700" fill="#111" fontFamily={FONT}>
                                        {`عدد القطع: ${rodResult.pieceCount}`}
                                    </text>
                                    <text x={svgW * 0.09} y={sumTop} textAnchor="middle" fontSize="15" fontWeight="700" fill="#111" fontFamily={FONT} direction="ltr">
                                        {`${rodResult.wastePct.toFixed(1)}%`}
                                    </text>
                                    <text x={svgW * 0.205} y={sumTop} textAnchor="middle" fontSize="15" fontWeight="700" fill="#111" fontFamily={FONT}>
                                        {'إجمالي الفاقد:'}
                                    </text>
                                    <text x={svgW} y={sumTop + 24} textAnchor="start" fontSize="14" fontWeight="700" fill="#15803d" fontFamily={FONT} direction="rtl">
                                        {`إجمالي الفاضل: ${fromMm(rodResult.leftoverMm, unit)} ${unitAr}`}
                                    </text>
                                </svg>
                            );
                        })()}
                        {rodResult.rods.map((rod, ri) => {
                            const left = Math.max(0, rodResult.rodLenMm - rod.used);
                            return (
                                <div key={ri} className="pdf-sheet" style={{ marginBottom: 14, pageBreakInside: 'avoid', breakInside: 'avoid' }}>
                                    <svg xmlns="http://www.w3.org/2000/svg" width={svgW} height="26" viewBox={`0 0 ${svgW} 26`}
                                        style={{ display: 'block', maxWidth: '100%', height: 'auto', direction: 'rtl' }}>
                                        <text x={svgW} y="18" textAnchor="start" fontSize="16" fontWeight="700" fill="#111" fontFamily={FONT} direction="rtl">
                                            {`العود رقم ${ri + 1} - ${rod.cuts.length} قطعة - فاضل ${fromMm(left, unit)} ${unitAr}`}
                                        </text>
                                    </svg>
                                    {rodBarSvg(rod, ri)}
                                </div>
                            );
                        })}
                    </div>
                );
            })()}
        </div>
    );
}
