import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Package, Search, Plus, Pencil, Trash2, ArrowDownToLine, ArrowUpFromLine, ClipboardCheck, History, AlertTriangle, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useGlassStore } from '../../hooks/useGlassStore';
import { sheetAreaM2 } from '../../utils/inventoryLink';
import './Inventory.css';

const UNIT_LABELS = {
    sheet: 'خامة',
    metre: 'متر',
    m2: 'م²',
    piece: 'قطعة',
    kg: 'كيلو',
    box: 'علبة',
};

const KIND_LABELS = { in: 'وارد', out: 'صادر', adjust: 'جرد' };

// وحدة صنف الفاتورة (خامة) بلغة المستخدم
const typeUnitLabel = (unit) => {
    if (unit === 'm2') return 'م²';
    if (unit === 'piece') return 'قطعة';
    return 'م.ط';
};

// وحدة المخزون الافتراضية لخامة معرّفة في الحاسبة
const defaultInvUnitFor = (type) => {
    if (type?.unit === 'piece') return 'piece';
    if (type?.unit === 'metre') return 'metre';
    return 'sheet';
};

const normalizeName = (s) => String(s || '').trim().replace(/\s+/g, ' ');

const MIGRATION_FILE_NAME = '20261128190000_inventory.sql';

// هل الخطأ بسبب إن جداول المخزون لسه مش موجودة في قاعدة البيانات؟
const isMissingTableError = (error) => {
    if (!error) return false;
    const msg = String(error.message || error.details || error.hint || '');
    return (
        error.code === '42P01' ||
        error.code === 'PGRST205' ||
        msg.includes('inventory_items') ||
        msg.includes('inventory_movements') ||
        msg.includes('does not exist') ||
        msg.includes('schema cache')
    );
};

// الكمية بتتعرض زي ما هي بالظبط (بالكسور): الخامة المستهلكة جزئيًا بتفضل باينة
// (16.8 خامة) بدل ما تتقرب لعدد صحيح، عشان الرقم يطابق قيمة المخزون والخصم.
const displayQty = (item) => Number(item?.quantity || 0);

const formatNumber = (n) => {
    const num = Number(n || 0);
    return num % 1 === 0 ? String(num) : num.toFixed(2);
};

// كمية المخزون: من غير أصفار زيادة (16.8 مش 16.80، و16.75 بتفضل 16.75)
const formatQty = (n) => {
    const num = Number(n || 0);
    if (num % 1 === 0) return String(num);
    return String(Math.round(num * 100) / 100);
};

export function Inventory() {
    const { activeWorkshop, userRole, currentUser, glassTypes } = useGlassStore();
    const canManage = userRole === 'owner' || userRole === 'accountant';

    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [missingTables, setMissingTables] = useState(false);
    const [loadError, setLoadError] = useState(null);
    const [searchQuery, setSearchQuery] = useState('');

    const [itemDialog, setItemDialog] = useState(null); // { mode: 'add' | 'edit', item? }
    const [movementDialog, setMovementDialog] = useState(null); // { item }
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [historyItem, setHistoryItem] = useState(null);
    const [historyRows, setHistoryRows] = useState([]);
    const [historyLoading, setHistoryLoading] = useState(false);
    const [actionError, setActionError] = useState('');
    const [saving, setSaving] = useState(false);
    // هل أعمدة ربط المخزون بالفاتورة موجودة في قاعدة البيانات؟
    const [linkReady, setLinkReady] = useState(false);

    const wId = activeWorkshop?.id;

    const loadItems = useCallback(async () => {
        if (!wId) return;
        // ملاحظة: منغيرش setLoading(true) هنا عشان تفضل كل تحديثات الحالة بعد أول await
        const { data, error } = await supabase
            .from('inventory_items')
            .select('*')
            .eq('workshop_id', wId)
            .order('name');
        if (error) {
            if (isMissingTableError(error)) {
                setMissingTables(true);
            } else {
                setLoadError(error.message || 'حصل خطأ أثناء تحميل المخزون.');
            }
            setItems([]);
        } else {
            setMissingTables(false);
            setItems(data || []);
        }
        setLoading(false);
    }, [wId]);

    useEffect(() => {
        // تأجيل أول تحميل خطوة واحدة عشان التحديث متبقاش متزامن جوه الـ effect
        const t = setTimeout(loadItems, 0);
        return () => clearTimeout(t);
    }, [loadItems]);

    // فحص مرة واحدة: لو الأعمدة الجديدة موجودة، نفعّل خانات الربط
    useEffect(() => {
        let alive = true;
        const probe = async () => {
            if (!wId) return;
            const { error } = await supabase
                .from('inventory_items')
                .select('glass_type_id')
                .limit(1);
            if (alive) setLinkReady(!error);
        };
        probe();
        return () => { alive = false; };
    }, [wId]);

    const filtered = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return items;
        return items.filter((it) => (it.name || '').toLowerCase().includes(q));
    }, [items, searchQuery]);

    const linkedTypeName = (item) => (glassTypes || []).find((t) => t.id === item?.glass_type_id)?.name || '';

    // الخامات اللي عرّفها في الحاسبة ولسه ملهاش صنف في المخزون: بتتعرض فاضية تحت
    const materialRows = useMemo(() => {
        if (!linkReady) return [];
        const coveredIds = new Set();
        const coveredNames = [];
        items.forEach((it) => {
            if (it.glass_type_id) coveredIds.add(it.glass_type_id);
            const n = normalizeName(it.name).toLowerCase();
            if (n) coveredNames.push(n);
        });
        return (glassTypes || [])
            .filter((t) => {
                if (coveredIds.has(t.id)) return false;
                const tn = normalizeName(t.name).toLowerCase();
                if (!tn) return false;
                return !coveredNames.some((n) => n === tn || n.startsWith(tn));
            })
            .map((t) => ({
                id: 'material-' + t.id,
                __virtual: true,
                glass_type_id: t.id,
                name: t.name,
                unit: defaultInvUnitFor(t),
                _type: t,
            }));
    }, [items, glassTypes, linkReady]);

    const filteredVirtual = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return materialRows;
        return materialRows.filter((v) => (v.name || '').toLowerCase().includes(q));
    }, [materialRows, searchQuery]);

    const totalValue = useMemo(
        () => filtered.reduce((sum, it) => sum + Number(it.quantity || 0) * Number(it.cost_price || 0), 0),
        [filtered]
    );

    const lowStockCount = useMemo(
        () => items.filter((it) => Number(it.min_quantity || 0) > 0 && Number(it.quantity || 0) <= Number(it.min_quantity)).length,
        [items]
    );

    // ---------- إضافة / تعديل صنف ----------
    const [form, setForm] = useState({ name: '', unit: 'piece', quantity: '0', min_quantity: '0', cost_price: '0', notes: '', sheet_length: '', sheet_width: '', glass_type_id: '' });

    const openAddDialog = () => {
        setForm({ name: '', unit: 'sheet', quantity: '0', min_quantity: '0', cost_price: '0', notes: '', sheet_length: '', sheet_width: '', glass_type_id: '' });
        setActionError('');
        setCostManual(false);
        setItemDialog({ mode: 'add' });
    };

    const openEditDialog = (item) => {
        setForm({
            name: item.name || '',
            unit: item.unit || 'piece',
            quantity: String(item.quantity ?? 0),
            min_quantity: String(item.min_quantity ?? 0),
            cost_price: String(item.cost_price ?? 0),
            notes: item.notes || '',
            sheet_length: item.sheet_length != null ? String(item.sheet_length) : '',
            sheet_width: item.sheet_width != null ? String(item.sheet_width) : '',
            glass_type_id: item.glass_type_id || '',
        });
        setActionError('');
        setCostManual(true);
        setItemDialog({ mode: 'edit', item });
    };

    // سعر الصنف في الفاتورة هو سعر البيع (فيه الربح)، مفيش سعر تكلفة منفصل، فالتكلفة بتتكتب يدوي.
    const autoCostFor = () => null;
    const [costManual, setCostManual] = useState(false);
    const patchForm = (patch) => {
        setForm((prev) => {
            const next = { ...prev, ...patch };
            if (!costManual && !('cost_price' in patch)) {
                const c = autoCostFor(next);
                if (c != null) next.cost_price = String(c);
            }
            return next;
        });
    };

    // اختيار خامة معرّفة بيكتب اسمها ووحدتها لوحده
    const handleTypePick = (typeId) => {
        const t = (glassTypes || []).find((x) => x.id === typeId);
        if (!t) {
            patchForm({ glass_type_id: '' });
            return;
        }
        const patch = { glass_type_id: typeId, name: t.name };
        if (itemDialog?.mode === 'add') patch.unit = defaultInvUnitFor(t);
        patchForm(patch);
    };

    // خامة معرّفة لسه ملهاش مخزون: نفتح الإضافة وهي متعبّية بالاسم والوحدة
    const openAddFromMaterial = (v) => {
        setForm({
            name: v.name,
            unit: v.unit,
            quantity: '0',
            min_quantity: '0',
            cost_price: '0',
            notes: '',
            sheet_length: '',
            sheet_width: '',
            glass_type_id: v.glass_type_id,
        });
        setActionError('');
        setCostManual(true);
        setItemDialog({ mode: 'add' });
    };

    const saveItem = async () => {
        try {
            await saveItemInner();
        } catch (e) {
            setSaving(false);
            setActionError('مفيش اتصال بقاعدة البيانات دلوقتي (' + (e?.message || 'خطأ شبكة') + '). اتأكد من النت وجرب تاني.');
        }
    };

    const saveItemInner = async () => {
        const name = form.name.trim();
        if (!name) {
            setActionError('اكتب اسم الصنف.');
            return;
        }
        const minQty = Number(form.min_quantity) || 0;
        const costPrice = Number(form.cost_price) || 0;
        const qty = Number(form.quantity) || 0;
        if (minQty < 0 || costPrice < 0 || qty < 0) {
            setActionError('الأرقام لازم تكون صفر أو أكتر.');
            return;
        }
        const hasL = String(form.sheet_length).trim() !== '';
        const hasW = String(form.sheet_width).trim() !== '';
        if (hasL !== hasW) {
            setActionError('اكتب طول وعرض الخامة مع بعض، أو سيبهم فاضيين.');
            return;
        }
        const linkFields = linkReady ? {
            sheet_length: hasL ? Number(form.sheet_length) : null,
            sheet_width: hasW ? Number(form.sheet_width) : null,
            glass_type_id: form.glass_type_id || null,
        } : {};
        setSaving(true);
        setActionError('');
        if (itemDialog.mode === 'add') {
            const { data, error } = await supabase
                .from('inventory_items')
                .insert({
                    workshop_id: activeWorkshop.id,
                    name,
                    unit: form.unit,
                    quantity: qty,
                    min_quantity: minQty,
                    cost_price: costPrice,
                    notes: form.notes.trim() || null,
                    ...linkFields,
                })
                .select()
                .single();
            if (error) {
                setActionError('مش قادر أضيف الصنف: ' + (error.message || '') + (error.code ? ` [${error.code}]` : ''));
                setSaving(false);
                return;
            }
            // لو فيه رصيد افتتاحي، سجّله كحركة وارد
            if (qty > 0 && data?.id) {
                await supabase.from('inventory_movements').insert({
                    workshop_id: activeWorkshop.id,
                    item_id: data.id,
                    kind: 'in',
                    quantity: qty,
                    reason: 'رصيد افتتاحي',
                    created_by: currentUser?.id || null,
                });
            }
        } else {
            const { error } = await supabase
                .from('inventory_items')
                .update({
                    name,
                    unit: form.unit,
                    min_quantity: minQty,
                    cost_price: costPrice,
                    notes: form.notes.trim() || null,
                    ...linkFields,
                })
                .eq('id', itemDialog.item.id);
            if (error) {
                setActionError('مش قادر أعدّل الصنف: ' + (error.message || ''));
                setSaving(false);
                return;
            }
        }
        setSaving(false);
        setItemDialog(null);
        loadItems();
    };

    // ---------- حذف صنف ----------
    const confirmDelete = async () => {
        setSaving(true);
        const { error } = await supabase
            .from('inventory_items')
            .delete()
            .eq('id', deleteTarget.id);
        setSaving(false);
        if (error) {
            setActionError('مش قادر أمسح الصنف: ' + (error.message || ''));
            return;
        }
        setDeleteTarget(null);
        loadItems();
    };

    // ---------- حركة مخزون ----------
    const [moveForm, setMoveForm] = useState({ kind: 'in', quantity: '', reason: '' });

    const openMovementDialog = (item) => {
        setMoveForm({ kind: 'in', quantity: '', reason: '' });
        setActionError('');
        setMovementDialog({ item });
    };

    const saveMovement = async () => {
        const item = movementDialog.item;
        const q = Number(moveForm.quantity);
        if (!q || q <= 0) {
            setActionError(moveForm.kind === 'adjust' ? 'اكتب الكمية الفعلية بعد الجرد (صفر أو أكتر).' : 'اكتب كمية صحيحة أكبر من صفر.');
            return;
        }
        const current = Number(item.quantity || 0);
        let newQty;
        if (moveForm.kind === 'in') newQty = current + q;
        else if (moveForm.kind === 'out') newQty = current - q;
        else newQty = q; // جرد: الكمية الفعلية الجديدة
        if (newQty < 0) {
            setActionError(`الكمية المتاحة (${formatNumber(current)}) أقل من الكمية الصادرة.`);
            return;
        }
        setSaving(true);
        setActionError('');
        const { error: moveError } = await supabase.from('inventory_movements').insert({
            workshop_id: activeWorkshop.id,
            item_id: item.id,
            kind: moveForm.kind,
            quantity: q,
            reason: moveForm.reason.trim() || null,
            created_by: currentUser?.id || null,
        });
        if (moveError) {
            setActionError('مش قادر أسجّل الحركة: ' + (moveError.message || ''));
            setSaving(false);
            return;
        }
        const { error: updateError } = await supabase
            .from('inventory_items')
            .update({ quantity: newQty })
            .eq('id', item.id);
        setSaving(false);
        if (updateError) {
            setActionError('الحركة اتسجلت بس الكمية ماتحدثتش: ' + (updateError.message || ''));
            return;
        }
        setMovementDialog(null);
        loadItems();
    };

    // ---------- سجل حركات صنف ----------
    const openHistory = async (item) => {
        setHistoryItem(item);
        setHistoryRows([]);
        setHistoryLoading(true);
        const { data, error } = await supabase
            .from('inventory_movements')
            .select('*')
            .eq('item_id', item.id)
            .order('created_at', { ascending: false })
            .limit(100);
        setHistoryLoading(false);
        if (!error) setHistoryRows(data || []);
    };

    // ---------- حالة الجداول غير الموجودة ----------
    if (missingTables) {
        return (
            <div className="inv-container">
                <div className="inv-missing-box">
                    <AlertTriangle size={44} />
                    <h3>جداول المخزون لسه مش متظبطة في قاعدة البيانات</h3>
                    <p>
                        عشان صفحة المخزون تشتغل، لازم تشغّل ملف الإعداد
                        <span className="inv-missing-file" dir="ltr">{MIGRATION_FILE_NAME}</span>
                        مرة واحدة بس في Supabase:
                    </p>
                    <ol className="inv-missing-steps">
                        <li>افتح لوحة تحكم Supabase بتاعتك وادخل على <strong>SQL Editor</strong>.</li>
                        <li>افتح ملف <span dir="ltr">{MIGRATION_FILE_NAME}</span> من فولدر <span dir="ltr">supabase/migrations</span> وانسخ كل اللي فيه.</li>
                        <li>الصقه في الـ SQL Editor واضغط <strong>Run</strong>.</li>
                        <li>ارجع للصفحة دي وحدّثها.</li>
                    </ol>
                    <p className="inv-missing-note">الملف بيضيف جداول جديدة بس ومبيقربش من أي بيانات موجودة.</p>
                </div>
            </div>
        );
    }

    return (
        <div className="inv-container">
            <div className="inv-header">
                <h2 className="inv-title">
                    <Package size={22} />
                    المخزون
                </h2>
                <div className="inv-header-actions">
                    <div className="inv-search-wrap">
                        <Search size={18} className="inv-search-icon" />
                        <input
                            type="text"
                            className="inv-search"
                            placeholder="ابحث باسم الصنف..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                        />
                    </div>
                    {canManage && (
                        <button className="inv-add-btn" onClick={openAddDialog}>
                            <Plus size={18} />
                            إضافة صنف
                        </button>
                    )}
                </div>
            </div>

            <div className="inv-summary-row">
                <div className="inv-total-card">
                    <span className="inv-total-label">قيمة المخزون الإجمالية</span>
                    <strong className="inv-total-value">{totalValue.toFixed(2)} ج.م</strong>
                    <span className="inv-total-count">
                        {filtered.length} صنف
                        {filteredVirtual.length > 0 ? ` • ${filteredVirtual.length} خامة لسه فاضية` : ''}
                    </span>
                </div>
                {lowStockCount > 0 && (
                    <div className="inv-lowstock-card">
                        <AlertTriangle size={20} />
                        <span>{lowStockCount} صنف وصلوا للحد الأدنى أو أقل منه</span>
                    </div>
                )}
            </div>

            {loading ? (
                <div className="inv-empty">
                    <p>جاري تحميل المخزون...</p>
                </div>
            ) : loadError ? (
                <div className="inv-empty">
                    <AlertTriangle size={40} />
                    <p>{loadError}</p>
                </div>
            ) : filtered.length === 0 && filteredVirtual.length === 0 ? (
                <div className="inv-empty">
                    <Package size={40} />
                    <p>{searchQuery ? 'لا توجد نتائج مطابقة للبحث.' : 'المخزون فاضي لسه. ابدأ بإضافة أول صنف.'}</p>
                </div>
            ) : (
                <div className="inv-list">
                    {filtered.length === 0 && (
                        <div className="inv-empty">
                            <Package size={40} />
                            <p>
                                {!searchQuery
                                    ? 'المخزون فاضي لسه. ابدأ بإضافة أول صنف.'
                                    : (filteredVirtual.length > 0
                                        ? 'مفيش صنف بالاسم ده في المخزون، بس فيه خامات معرّفة تحت.'
                                        : 'لا توجد نتائج مطابقة للبحث.')}
                            </p>
                        </div>
                    )}
                    {filtered.map((it) => {
                        const qty = Number(it.quantity || 0);
                        const minQty = Number(it.min_quantity || 0);
                        const isLow = minQty > 0 && qty <= minQty;
                        const value = qty * Number(it.cost_price || 0);
                        return (
                            <div
                                key={it.id}
                                className={`inv-row ${isLow ? 'low' : ''}`}
                                onClick={() => openHistory(it)}
                                role="button"
                                tabIndex={0}
                                onKeyDown={(e) => { if (e.key === 'Enter') openHistory(it); }}
                                title="اضغط لعرض سجل الحركات"
                            >
                                <div className="inv-row-info">
                                    <strong className="inv-row-name">
                                        {it.name}
                                        {isLow && (
                                            <span className="inv-low-badge">
                                                <AlertTriangle size={13} />
                                                مخزون منخفض
                                            </span>
                                        )}
                                    </strong>
                                    <span className="inv-row-meta">
                                        الحد الأدنى: {formatNumber(minQty)} {UNIT_LABELS[it.unit] || it.unit}
                                        {sheetAreaM2(it) > 0
                                            ? ` • الخامة ${formatNumber(it.sheet_length)}×${formatNumber(it.sheet_width)} سم (≈ ${formatNumber(qty * sheetAreaM2(it))} م²)`
                                            : (it.unit === 'sheet' ? ' • اكتب مقاس الخامة (طول×عرض) عشان الخصم من الفواتير يشتغل' : '')}
                                        {it.glass_type_id && linkedTypeName(it) ? ` • مرتبط بفاتورة: ${linkedTypeName(it)}` : ''}
                                        {it.notes ? ` • ${it.notes}` : ''}
                                    </span>
                                </div>
                                <div className="inv-row-nums">
                                    <div className="inv-row-qty">
                                        <strong>{formatQty(displayQty(it))}</strong>
                                        <span>{UNIT_LABELS[it.unit] || it.unit}</span>
                                    </div>
                                    <div className="inv-row-value">
                                        <strong>{value.toFixed(2)}</strong>
                                        <span>ج.م</span>
                                    </div>
                                </div>
                                {canManage && (
                                    <div className="inv-row-actions" onClick={(e) => e.stopPropagation()}>
                                        <button className="inv-icon-btn move" onClick={() => openMovementDialog(it)} title="تسجيل حركة (وارد/صادر/جرد)">
                                            <ArrowDownToLine size={16} />
                                        </button>
                                        <button className="inv-icon-btn edit" onClick={() => openEditDialog(it)} title="تعديل الصنف">
                                            <Pencil size={16} />
                                        </button>
                                        <button className="inv-icon-btn delete" onClick={() => { setActionError(''); setDeleteTarget(it); }} title="مسح الصنف">
                                            <Trash2 size={16} />
                                        </button>
                                    </div>
                                )}
                            </div>
                        );
                    })}

                    {filteredVirtual.length > 0 && (
                        <>
                            <div className="inv-virtual-head">
                                <span>خامات معرّفة لسه مافيهاش مخزون ({filteredVirtual.length})</span>
                                <small>دوس على الخامة وأضف كميتها وسعرها</small>
                            </div>
                            {filteredVirtual.map((v) => (
                                <div
                                    key={v.id}
                                    className="inv-row inv-row-virtual"
                                    onClick={() => { if (canManage) openAddFromMaterial(v); }}
                                    role={canManage ? 'button' : undefined}
                                    tabIndex={canManage ? 0 : undefined}
                                    onKeyDown={(e) => { if (canManage && e.key === 'Enter') openAddFromMaterial(v); }}
                                    title={canManage ? 'أضف كمية الخامة دي للمخزون' : ''}
                                >
                                    <div className="inv-row-info">
                                        <strong className="inv-row-name">
                                            {v.name}
                                            <span className="inv-empty-badge">لسه فاضي</span>
                                        </strong>
                                        <span className="inv-row-meta">
                                            خامة معرّفة في الحاسبة ({typeUnitLabel(v._type.unit)} بسعر {v._type.price} ج.م) — مفيش كمية في المخزون لسه
                                        </span>
                                    </div>
                                    <div className="inv-row-nums">
                                        <div className="inv-row-qty">
                                            <strong>0</strong>
                                            <span>{UNIT_LABELS[v.unit] || v.unit}</span>
                                        </div>
                                    </div>
                                    {canManage && (
                                        <div className="inv-row-actions" onClick={(e) => e.stopPropagation()}>
                                            <button className="inv-btn-fill" onClick={() => openAddFromMaterial(v)}>
                                                <Plus size={15} /> أضيف الكمية
                                            </button>
                                        </div>
                                    )}
                                </div>
                            ))}
                        </>
                    )}
                </div>
            )}

            {/* دايالوج إضافة / تعديل صنف */}
            {itemDialog && (
                <div className="inv-modal-overlay" onClick={() => setItemDialog(null)}>
                    <div className="inv-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="inv-modal-header">
                            <h3>{itemDialog.mode === 'add' ? 'إضافة صنف جديد' : 'تعديل الصنف'}</h3>
                            <button className="inv-modal-close" onClick={() => setItemDialog(null)}><X size={18} /></button>
                        </div>
                        <div className="inv-form">
                            {linkReady && (glassTypes || []).length > 0 && (
                                <label className="inv-field">
                                    <span>الصنف من الخامات المعرّفة</span>
                                    <select value={form.glass_type_id} onChange={(e) => handleTypePick(e.target.value)}>
                                        <option value="">صنف جديد (اكتب اسمه تحت)</option>
                                        {(glassTypes || []).map((t) => (
                                            <option key={t.id} value={t.id}>
                                                {t.name} ({t.price} ج.م / {typeUnitLabel(t.unit)})
                                            </option>
                                        ))}
                                    </select>
                                    <small className="inv-field-hint">اختار الخامة فيتكتب اسمها ووحدتها لوحدها، وأي بند فاتورة بنفس الخامة هيتخصم من المخزون تلقائيًا وقت الحفظ.</small>
                                </label>
                            )}
                            <label className="inv-field">
                                <span>اسم الصنف</span>
                                <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="مثال: خامة أساسية / قماش / منتج" />
                            </label>
                            <label className="inv-field">
                                <span>وحدة القياس</span>
                                <select value={form.unit} onChange={(e) => patchForm({ unit: e.target.value })}>
                                    {Object.entries(UNIT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                                </select>
                            </label>
                            {linkReady && form.unit === 'sheet' && (
                                <div className="inv-field">
                                    <span>مقاس الخامة الواحدة (سم)</span>
                                    <div className="inv-size-row">
                                        <input
                                            type="number"
                                            min="0"
                                            step="any"
                                            placeholder="الطول"
                                            value={form.sheet_length}
                                            onChange={(e) => patchForm({ sheet_length: e.target.value })}
                                        />
                                        <span className="inv-size-x">×</span>
                                        <input
                                            type="number"
                                            min="0"
                                            step="any"
                                            placeholder="العرض"
                                            value={form.sheet_width}
                                            onChange={(e) => patchForm({ sheet_width: e.target.value })}
                                        />
                                    </div>
                                    <small className="inv-field-hint">لو كتبت المقاس، الفواتير بتخصم بالمساحة وتتحول لعدد خامات.</small>
                                </div>
                            )}
                            {!linkReady && (
                                <p className="inv-field-hint">
                                    لتفعيل ربط المخزون بالفواتير، شغّل ملف الـ SQL المرفق (بيضيف أعمدة فاضية بس، من غير أي تغيير في البيانات).
                                </p>
                            )}
                            {itemDialog.mode === 'add' && (
                                <label className="inv-field">
                                    <span>الكمية الافتتاحية</span>
                                    <input type="number" min="0" step="any" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
                                </label>
                            )}
                            <label className="inv-field">
                                <span>الحد الأدنى (تنبيه نقص المخزون)</span>
                                <input type="number" min="0" step="any" value={form.min_quantity} onChange={(e) => setForm({ ...form, min_quantity: e.target.value })} />
                            </label>
                            <label className="inv-field">
                                <span>سعر التكلفة (ج.م)</span>
                                <input type="number" min="0" step="any" value={form.cost_price} onChange={(e) => { setCostManual(true); setForm({ ...form, cost_price: e.target.value }); }} />
                            </label>
                            <label className="inv-field">
                                <span>ملاحظات (اختياري)</span>
                                <input type="text" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
                            </label>
                            {actionError && <p className="inv-error">{actionError}</p>}
                            <div className="inv-modal-actions">
                                <button className="inv-btn-cancel" onClick={() => setItemDialog(null)}>إلغاء</button>
                                <button className="inv-btn-save" onClick={saveItem} disabled={saving}>
                                    {saving ? 'جاري الحفظ...' : 'حفظ'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* دايالوج حركة مخزون */}
            {movementDialog && (
                <div className="inv-modal-overlay" onClick={() => setMovementDialog(null)}>
                    <div className="inv-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="inv-modal-header">
                            <h3>حركة مخزون: {movementDialog.item.name}</h3>
                            <button className="inv-modal-close" onClick={() => setMovementDialog(null)}><X size={18} /></button>
                        </div>
                        <div className="inv-form">
                            <div className="inv-kind-row">
                                <button
                                    className={`inv-kind-btn in ${moveForm.kind === 'in' ? 'active' : ''}`}
                                    onClick={() => setMoveForm({ ...moveForm, kind: 'in' })}
                                >
                                    <ArrowDownToLine size={16} /> وارد
                                </button>
                                <button
                                    className={`inv-kind-btn out ${moveForm.kind === 'out' ? 'active' : ''}`}
                                    onClick={() => setMoveForm({ ...moveForm, kind: 'out' })}
                                >
                                    <ArrowUpFromLine size={16} /> صادر
                                </button>
                                <button
                                    className={`inv-kind-btn adjust ${moveForm.kind === 'adjust' ? 'active' : ''}`}
                                    onClick={() => setMoveForm({ ...moveForm, kind: 'adjust' })}
                                >
                                    <ClipboardCheck size={16} /> جرد
                                </button>
                            </div>
                            <p className="inv-kind-hint">
                                {moveForm.kind === 'in' && 'الوارد بيضيف على الكمية الحالية.'}
                                {moveForm.kind === 'out' && 'الصادر بيخصم من الكمية الحالية.'}
                                {moveForm.kind === 'adjust' && 'الجرد بيثبّت الكمية الفعلية اللي عديتها في المخزن.'}
                            </p>
                            <label className="inv-field">
                                <span>{moveForm.kind === 'adjust' ? 'الكمية الفعلية بعد الجرد' : 'الكمية'}</span>
                                <input type="number" min="0" step="any" value={moveForm.quantity} onChange={(e) => setMoveForm({ ...moveForm, quantity: e.target.value })} />
                            </label>
                            <label className="inv-field">
                                <span>السبب (اختياري)</span>
                                <input type="text" value={moveForm.reason} onChange={(e) => setMoveForm({ ...moveForm, reason: e.target.value })} placeholder="مثال: شراء من المورد / فاتورة عميل" />
                            </label>
                            {actionError && <p className="inv-error">{actionError}</p>}
                            <div className="inv-modal-actions">
                                <button className="inv-btn-cancel" onClick={() => setMovementDialog(null)}>إلغاء</button>
                                <button className="inv-btn-save" onClick={saveMovement} disabled={saving}>
                                    {saving ? 'جاري التسجيل...' : 'تسجيل الحركة'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* دايالوج تأكيد المسح */}
            {deleteTarget && (
                <div className="inv-modal-overlay" onClick={() => setDeleteTarget(null)}>
                    <div className="inv-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="inv-modal-header">
                            <h3>مسح الصنف</h3>
                            <button className="inv-modal-close" onClick={() => setDeleteTarget(null)}><X size={18} /></button>
                        </div>
                        <div className="inv-form">
                            <p>متأكد إنك عايز تمسح <strong>{deleteTarget.name}</strong>؟ هيتمسح هو وسجل حركاته كله.</p>
                            {actionError && <p className="inv-error">{actionError}</p>}
                            <div className="inv-modal-actions">
                                <button className="inv-btn-cancel" onClick={() => setDeleteTarget(null)}>إلغاء</button>
                                <button className="inv-btn-delete" onClick={confirmDelete} disabled={saving}>
                                    {saving ? 'جاري المسح...' : 'مسح نهائي'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* سجل الحركات */}
            {historyItem && (
                <div className="inv-modal-overlay" onClick={() => setHistoryItem(null)}>
                    <div className="inv-modal inv-modal-wide" onClick={(e) => e.stopPropagation()}>
                        <div className="inv-modal-header">
                            <h3>
                                <History size={18} />
                                سجل حركات: {historyItem.name}
                            </h3>
                            <button className="inv-modal-close" onClick={() => setHistoryItem(null)}><X size={18} /></button>
                        </div>
                        {historyLoading ? (
                            <p className="inv-history-empty">جاري التحميل...</p>
                        ) : historyRows.length === 0 ? (
                            <p className="inv-history-empty">لا توجد حركات مسجلة لهذا الصنف لسه.</p>
                        ) : (
                            <div className="inv-history-list">
                                {historyRows.map((m) => (
                                    <div key={m.id} className={`inv-history-row ${m.kind}`}>
                                        <span className={`inv-history-kind ${m.kind}`}>{KIND_LABELS[m.kind] || m.kind}</span>
                                        <span className="inv-history-qty" dir="ltr">
                                            {m.kind === 'out' ? '-' : m.kind === 'in' ? '+' : '='}{formatNumber(m.quantity)}
                                        </span>
                                        <span className="inv-history-reason">{m.reason || '—'}</span>
                                        <span className="inv-history-date" dir="ltr">
                                            {new Date(m.created_at).toLocaleDateString('ar-EG', { year: 'numeric', month: 'short', day: 'numeric' })}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
