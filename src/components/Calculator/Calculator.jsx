import React, { useState, useEffect, useRef } from 'react';
import { Plus, Trash, Save, Printer, MessageCircle, FilePlus, Edit2, BookUser, ChevronUp } from 'lucide-react';
import { useGlassStore, generateSerialNumber } from '../../hooks/useGlassStore';
import { PrintSheetModal } from '../PrintSheet/PrintSheetModal';
import { hueAt, hueForSerial, nextColorIdx } from '../../utils/tint';
import { serialLabel } from '../../utils/serial';
import { toastSuccess, toastError, toastInfo } from '../Toast/toast';
import { SITE_URL } from '../../utils/site';
import { TaxCalculatorButton } from '../TaxCalculator/TaxCalculator';
import '../../utils/tint.css';
import './Calculator.css';

const DRAFT_KEY = 'calculator_draft';
const PREV_BALANCE_ID = 'previous_balance';      // الحساب القديم بيتحفظ كبند ضمن الرسوم
const INVOICE_PAYMENT_KIND = 'invoice_payment';  // الدفعات اللي بتتسجل مع الفاتورة (كل دفعة بتاريخها)

// ───────── تواريخ الدفعات ─────────
const toLocalDateStr = (d) => {
    const dt = d instanceof Date ? d : new Date(d);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
};
const todayStr = () => toLocalDateStr(new Date());
const noonIso = (dateStr) => new Date(`${dateStr}T12:00:00`).toISOString();
// لو التاريخ ماتغيرش بنحافظ على وقت الدفعة الأصلي، وإلا بنخزنه الساعة 12 الضهر
const paymentIso = (p) => (p.iso && toLocalDateStr(p.iso) === p.date ? p.iso : noonIso(p.date));
const formatPaymentDate = (d) => {
    if (!d) return '';
    const dt = /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T12:00:00`) : new Date(d);
    return dt.toLocaleDateString('ar-EG');
};
const EDIT_ORDER_KEY = 'edit_order_pending';  // written by History, read here on mount

// وحدات الحساب اللي يقدر البرنامج يعملها (تقدر تضيف أي وحدة منهم فوق وحدة الصنف الأساسية)
const EXTRA_UNITS = [
    { unit: 'm2', name: 'متر مربع (م²)', short: 'م²' },
    { unit: 'linear_x1', name: 'متر طولي (محيط × 1)', short: 'م.ط×1' },
    { unit: 'linear_x2', name: 'متر طولي (محيط × 2)', short: 'م.ط×2' },
    { unit: 'linear_x3', name: 'متر طولي (محيط × 3)', short: 'م.ط×3' },
    { unit: 'linear_x4', name: 'متر طولي (محيط × 4)', short: 'م.ط×4' },
    { unit: 'piece', name: 'قطعة (بالعدد)', short: 'قطعة' },
];
const extraUnitInfo = (unit) => EXTRA_UNITS.find(u => u.unit === unit);
// مضاعف المحيط للوحدات الطولية (linear_x1 .. linear_x4)، أو 0 لو الوحدة مش طولية
const linearMultiplier = (unit) => {
    const m = /^linear_x(\d+)$/.exec(unit || '');
    return m ? Number(m[1]) : 0;
};

// ───────── Helpers ─────────
const unitLabel = (unit) => {
    if (unit === 'm2') return 'م²';
    if (unit === 'piece') return 'قطعة';
    return 'م.ط';
};

// يحوّل المجموعة القديمة (isAddLinear/linearPrice) للشكل الجديد (extras = [{ unit, price }])
function normalizeGroup(g) {
    let extras = Array.isArray(g.extras) ? g.extras.filter(e => e && extraUnitInfo(e.unit)) : [];
    if (!extras.length && g.isAddLinear && Number(g.linearPrice) > 0) {
        extras = [{ unit: 'linear_x2', price: String(g.linearPrice) }];
    }
    const rest = { ...g };
    delete rest.isAddLinear;
    delete rest.linearPrice;
    rest.extras = extras;
    return rest;
}

// معرّف فريد للمجموعة — مش مجرد الوقت، عشان دوسة مزدوجة على «إضافة مجموعة» في نفس اللحظة
// متعملش مجموعتين بنفس المعرّف (وساعتها التعديل في واحدة كان بيأثر على التانية).
let groupIdSeq = 0;
const newGroupId = () => {
    groupIdSeq += 1;
    return `g-${Date.now().toString(36)}-${groupIdSeq.toString(36)}`;
};

// أي مسودة بترجع من التخزين: كل مجموعة لازم ياخد معرّف متميز، ولو فيه تكرار يتصلح
const withUniqueGroupIds = (list) => {
    const seen = new Set();
    return (Array.isArray(list) ? list : []).map((g) => {
        const raw = g && g.id !== undefined && g.id !== null && g.id !== '' ? g.id : null;
        let id = raw;
        if (id === null || seen.has(String(id))) id = newGroupId();
        seen.add(String(id));
        return { ...g, id };
    });
};

function loadDraft() {
    try {
        const raw = localStorage.getItem(DRAFT_KEY);
        if (!raw) return null;
        const draft = JSON.parse(raw);
        if (Array.isArray(draft?.groups)) {
            draft.groups = withUniqueGroupIds(draft.groups.map(normalizeGroup));
        }
        return draft;
    } catch { return null; }
}

export function Calculator() {
    const { glassTypes, customButtons, saveOrder, updateOrder, printSettings, orders } = useGlassStore();

    // إخفاء زرار الإضافة العائم لو هايغطي أزرار الحفظ/واتساب/الطباعة على الموبايل
    const actionButtonsRef = useRef(null);
    const totalsRef = useRef(null);
    const [fabHidden, setFabHidden] = useState(false);
    // قائمة الأوامر السريعة اللي فوق زرار إضافة المجموعة (موبايل)
    const [quickOpen, setQuickOpen] = useState(false);

    useEffect(() => {
        const checkFabOverlap = () => {
            const el = actionButtonsRef.current;
            if (!el || window.innerWidth > 768) {
                setFabHidden(false);
                return;
            }
            const rect = el.getBoundingClientRect();
            // مكان الزرار العائم الثابت: 58×58 أسفل شمال الشاشة (left:18, bottom:76 فوق شريط التنقل السفلي)
            const fabTop = window.innerHeight - 76 - 58;
            const fabBottom = window.innerHeight - 76;
            const fabLeft = 18;
            const fabRight = 18 + 58;
            const overlapsWith = (r) => !!r && r.bottom > fabTop && r.top < fabBottom && r.left < fabRight && r.right > fabLeft;
            const overlaps = overlapsWith(rect) || overlapsWith(totalsRef.current?.getBoundingClientRect());
            // كمان لو شريط «ملخص الأسبوع جاهز» ظاهر في نفس المكان، الزرار يستخبى تحته
            const banner = document.querySelector('.sum-banner');
            const overlapsBanner = banner ? overlapsWith(banner.getBoundingClientRect()) : false;
            setFabHidden(overlaps || overlapsBanner);
        };
        checkFabOverlap();
        window.addEventListener('scroll', checkFabOverlap, { passive: true });
        window.addEventListener('resize', checkFabOverlap);
        // الشريط بيتشال بعد ما يتشاف، فبنعيد الفحص كل شوية عشان الزرار يرجع
        const fabTimer = setInterval(checkFabOverlap, 1200);
        return () => {
            window.removeEventListener('scroll', checkFabOverlap);
            window.removeEventListener('resize', checkFabOverlap);
            clearInterval(fabTimer);
        };
    }, []);

    // لو الزرار العايم اتخبى، اقفل القائمة
    useEffect(() => {
        if (fabHidden) setQuickOpen(false);
    }, [fabHidden]);

    const makeGroup = (id = newGroupId(), colorIdx = 0) => ({
        colorIdx,
        id,
        typeId: glassTypes[0]?.id || '',
        inputText: '',
        extras: []
    });

    const getDefaultGroup = () => ([makeGroup()]);

    // Initialize from localStorage draft if available
    const [groups, setGroups] = useState(() => {
        const draft = loadDraft();
        return draft?.groups?.length ? draft.groups : [makeGroup(1)];
    });
    const [customerName, setCustomerName] = useState(() => loadDraft()?.customerName || '');
    const [phoneNumber, setPhoneNumber] = useState(() => loadDraft()?.phoneNumber || '');
    const [deposit, setDeposit] = useState(() => loadDraft()?.deposit || '');
    const [orderDate, setOrderDate] = useState(() => loadDraft()?.orderDate || new Date().toISOString().split('T')[0]);
    const [showPrintSheet, setShowPrintSheet] = useState(false);
    const [activeButtons, setActiveButtons] = useState(() => loadDraft()?.activeButtons || []);
    const [editingOrderId, setEditingOrderId] = useState(() => loadDraft()?.editingOrderId || null);
    const [invoiceSerial, setInvoiceSerial] = useState(() => loadDraft()?.invoiceSerial || '');
    const [previousBalance, setPreviousBalance] = useState(() => loadDraft()?.previousBalance || '');
    const [payments, setPayments] = useState(() => {
        const d = loadDraft();
        if (Array.isArray(d?.payments)) return d.payments;
        // مسودة قديمة كان فيها خانة دفعة واحدة
        if (Number(d?.paidAmount) > 0) {
            return [{ id: `inv-${Date.now()}`, amount: String(d.paidAmount), date: todayStr(), iso: new Date().toISOString() }];
        }
        return [];
    });
    const [otherPayments, setOtherPayments] = useState(() => loadDraft()?.otherPayments || []);

    // Persist draft to localStorage whenever state changes
    useEffect(() => {
        const draft = { groups, customerName, phoneNumber, deposit, orderDate, activeButtons, editingOrderId, invoiceSerial, previousBalance, payments, otherPayments };
        localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    }, [groups, customerName, phoneNumber, deposit, orderDate, activeButtons, editingOrderId, invoiceSerial, previousBalance, payments, otherPayments]);

    // Auto-generate serial number if empty for new order
    useEffect(() => {
        if (!invoiceSerial && !editingOrderId && orders?.length !== undefined) {
            setInvoiceSerial(generateSerialNumber(orders));
        }
    }, [orders, invoiceSerial, editingOrderId]);

    // ── On mount: check if History left an order for editing ──
    useEffect(() => {
        const raw = localStorage.getItem(EDIT_ORDER_KEY) || sessionStorage.getItem(EDIT_ORDER_KEY);
        if (!raw) return;
        try {
            const order = JSON.parse(raw);
            localStorage.removeItem(EDIT_ORDER_KEY);
            sessionStorage.removeItem(EDIT_ORDER_KEY);
            // Rebuild groups from order items
            const groupMap = {};
            (order.items || []).forEach(item => {
                const key = item.typeId;
                if (!groupMap[key]) {
                    let extras = [];
                    if (Array.isArray(item.extras) && item.extras.length) {
                        extras = item.extras
                            .filter(e => extraUnitInfo(e.unit))
                            .map(e => ({ unit: e.unit, price: String(e.price ?? '') }));
                    } else if (item.isAddLinear && Number(item.linearPrice) > 0) {
                        extras = [{ unit: 'linear_x2', price: String(item.linearPrice) }];
                    }
                    groupMap[key] = {
                        id: newGroupId(),
                        typeId: item.typeId,
                        inputText: '',
                        extras
                    };
                }
                if (item.isPiece) {
                    let rows = [];
                    try { rows = JSON.parse(groupMap[key].inputText); } catch { rows = []; }
                    rows.push({ id: item.id || (Date.now() + Math.random()), desc: item.description || '', qty: item.qty });
                    groupMap[key].inputText = JSON.stringify(rows);
                } else {
                    const line = `${item.length}*${item.width}*${item.qty}`;
                    groupMap[key].inputText = groupMap[key].inputText
                        ? groupMap[key].inputText + '\n' + line
                        : line;
                }
            });
            const rebuiltGroups = Object.values(groupMap).map((g, i) => ({ ...g, colorIdx: i }));
            setGroups(rebuiltGroups.length ? rebuiltGroups : getDefaultGroup());
            setCustomerName(order.customer_name || order.customerName || '');
            setPhoneNumber(order.customer_phone || order.phoneNumber || '');
            setDeposit(String(order.deposit || ''));

            // الحساب القديم والدفعة المسجلة مع الفاتورة
            const prevAdj = (order.adjustments || []).find(a => a.id === PREV_BALANCE_ID);
            setPreviousBalance(prevAdj ? String(prevAdj.amount) : '');
            const history = Array.isArray(order.payment_history) ? order.payment_history : [];
            const invoicePayments = history.filter(pay => pay.kind === INVOICE_PAYMENT_KIND);
            setPayments(invoicePayments.map((pay, i) => ({
                id: pay.id || `inv-${Date.now()}-${i}`,
                amount: String(pay.amount ?? ''),
                date: pay.date ? toLocalDateStr(pay.date) : todayStr(),
                iso: pay.date || undefined
            })));
            setOtherPayments(history.filter(pay => pay.kind !== INVOICE_PAYMENT_KIND));
            setOrderDate(order.date ? order.date.split('T')[0] : new Date().toISOString().split('T')[0]);

            // Restore active buttons and adjustments!
            const restoredButtons = order.activeButtons?.length
                ? order.activeButtons
                : (order.adjustments ? order.adjustments.map(a => a.id).filter(id => id !== PREV_BALANCE_ID) : []);
            setActiveButtons(restoredButtons);

            setInvoiceSerial(order.serialNumber || order.serial_number || generateSerialNumber(orders));
            setEditingOrderId(order.id);
        } catch (err) {
            console.error('Failed to load edit order', err);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []); // run once on mount only

    // ── Contact Picker API (Phone / Gmail contacts on mobile) ──
    const handlePickContact = async () => {
        if ('contacts' in navigator && 'ContactsManager' in window) {
            try {
                const props = ['name', 'tel'];
                const contacts = await navigator.contacts.select(props, { multiple: false });
                if (contacts && contacts.length > 0) {
                    const c = contacts[0];
                    if (c.tel && c.tel.length > 0) {
                        const clean = c.tel[0].replace(/[\s\-\(\)]/g, '');
                        setPhoneNumber(clean);
                    }
                    if (c.name && c.name.length > 0 && !customerName) {
                        setCustomerName(c.name[0]);
                    }
                }
            } catch (err) {
                console.log('Contacts picker cancelled:', err);
            }
        } else {
            toastInfo('اختيار الأسماء من جهات الاتصال بيشتغل على Chrome في الموبايل. اكتب الرقم بإيدك هنا.');
        }
    };

    // ── Build unique customer list for autocomplete ──
    const knownCustomers = React.useMemo(() => {
        if (!orders) return [];
        const map = {};
        orders.forEach(o => {
            const name = (o.customer_name || o.customerName || '').trim();
            const phone = (o.customer_phone || o.phoneNumber || '').trim();
            if (name && !map[name]) map[name] = phone;
        });
        return Object.entries(map).map(([name, phone]) => ({ name, phone }));
    }, [orders]);

    // ── حساب العميل الإجمالي من السجل (من غير الفاتورة اللي بتتعمل/بتتعدل دلوقتي) ──
    const customerHistory = React.useMemo(() => {
        const name = customerName.trim();
        if (!name || !orders) return null;
        const list = orders.filter(o => {
            const sameCustomer = (o.customer_name || o.customerName || '').trim() === name;
            const serial = o.serialNumber || o.serial_number || '';
            return sameCustomer && serial !== invoiceSerial;
        });
        if (!list.length) return null;
        let total = 0;
        let remaining = 0;
        list.forEach(o => {
            const t = Number(o.total_cost || o.totalCost || 0);
            const dep = Number(o.deposit || 0);
            const rem = o.remaining_balance !== undefined ? Number(o.remaining_balance)
                : (o.remainingBalance !== undefined ? Number(o.remainingBalance) : (t - dep));
            total += t;
            remaining += rem;
        });
        return { count: list.length, total, paid: total - remaining, remaining };
    }, [orders, customerName, invoiceSerial]);

    const [nameSuggestions, setNameSuggestions] = useState([]);
    const [showNameSuggestions, setShowNameSuggestions] = useState(false);
    const nameInputRef = useRef(null);

    const handleNameChange = (val) => {
        setCustomerName(val);
        if (!val.trim()) { setNameSuggestions([]); setShowNameSuggestions(false); return; }
        const filtered = knownCustomers.filter(c =>
            c.name.toLowerCase().includes(val.toLowerCase())
        );
        setNameSuggestions(filtered);
        setShowNameSuggestions(filtered.length > 0);
    };

    const handleSelectSuggestion = (customer) => {
        setCustomerName(customer.name);
        if (customer.phone) setPhoneNumber(customer.phone);
        setNameSuggestions([]);
        setShowNameSuggestions(false);
    };

    const handleNewInvoice = () => {
        if (window.confirm('هل تريد مسح الفاتورة الحالية وبدء فاتورة جديدة؟')) {
            setGroups(getDefaultGroup());
            setCustomerName('');
            setPhoneNumber('');
            setDeposit('');
            setPreviousBalance('');
            setPayments([]);
            setOtherPayments([]);
            setOrderDate(new Date().toISOString().split('T')[0]);
            setActiveButtons([]);
            setEditingOrderId(null);
            setInvoiceSerial(generateSerialNumber(orders));
            localStorage.removeItem(DRAFT_KEY);
        }
    };

    // Compute groups with fallback typeIds if they are deleted from inventory
    const adjustedGroups = groups.map(group => {
        let typeId = group.typeId;
        if (!glassTypes.find(t => t.id === typeId) && glassTypes.length > 0) {
            typeId = glassTypes[0].id;
        }
        return { ...group, typeId, extras: group.extras || [] };
    });

    // ── الدفعات المستلمة (كل دفعة بتاريخها) ──
    const addPayment = () => {
        setPayments([...payments, {
            id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            amount: '',
            date: todayStr(),
            iso: new Date().toISOString()
        }]);
    };
    const updatePayment = (id, field, value) => {
        setPayments(payments.map(pay => pay.id === id ? { ...pay, [field]: value } : pay));
    };
    const removePayment = (id) => {
        setPayments(payments.filter(pay => pay.id !== id));
    };

    const addGroup = () => {
        // تحديث وظيفي: دوسة مزدوجة سريعة على الزرار بتضيف مجموعتين، مش واحدة
        setGroups(prev => [...prev, makeGroup(newGroupId(), nextColorIdx(prev))]);
    };

    // كتابة المقاسات: مبنعرضش رسالة خطأ على سطر لسه بيتكتب، بنستنى الكتابة تهدى شوية
    const [isTyping, setIsTyping] = useState(false);
    const typingTimer = useRef(null);
    const markTyping = () => {
        setIsTyping(true);
        if (typingTimer.current) clearTimeout(typingTimer.current);
        typingTimer.current = setTimeout(() => setIsTyping(false), 1600);
    };
    useEffect(() => () => { if (typingTimer.current) clearTimeout(typingTimer.current); }, []);

    const updateGroup = (id, field, value) => {
        if (field === 'inputText') markTyping();
        setGroups(groups.map(group => group.id === id ? { ...group, [field]: value } : group));
    };

    const deleteGroup = (id) => {
        if (groups.length > 1) {
            setGroups(groups.filter(group => group.id !== id));
        }
    };

    // ── وحدات حساب إضافية (تختار من وحدات البرنامج) ──
    const addExtraUnit = (groupId, unit) => {
        if (!unit) return;
        // سعر مبدئي من أول صنف في المخزن بنفس الوحدة (لو موجود) وتقدر تعدله
        const suggested = glassTypes.find(t => t.unit === unit)?.price;
        setGroups(groups.map(group => {
            if (group.id !== groupId) return group;
            const current = group.extras || [];
            if (current.some(e => e.unit === unit)) return group;
            return { ...group, extras: [...current, { unit, price: suggested != null ? String(suggested) : '' }] };
        }));
    };

    const removeExtraUnit = (groupId, unit) => {
        setGroups(groups.map(group => group.id === groupId
            ? { ...group, extras: (group.extras || []).filter(e => e.unit !== unit) }
            : group));
    };

    const setExtraPrice = (groupId, unit, price) => {
        setGroups(groups.map(group => {
            if (group.id !== groupId) return group;
            return {
                ...group,
                extras: (group.extras || []).map(e => e.unit === unit ? { ...e, price } : e)
            };
        }));
    };

    const handleAddPieceRow = (groupId) => {
        const group = groups.find(g => g.id === groupId);
        if (!group) return;
        let currentRows = [];
        try {
            if (group.inputText.trim()) {
                currentRows = JSON.parse(group.inputText);
            }
            if (!Array.isArray(currentRows)) currentRows = [];
        } catch (e) {
            if (group.inputText.trim()) {
                currentRows = parseMeasurementsText(group.inputText, true).map(r => ({
                    id: r.id,
                    desc: r.description,
                    qty: r.qty
                }));
            }
        }
        currentRows.push({ id: `${Date.now()}-${Math.random()}`, desc: '', qty: 1 });
        updateGroup(groupId, 'inputText', JSON.stringify(currentRows));
    };

    const handlePieceQtyStep = (groupId, index, delta) => {
        const group = groups.find(g => g.id === groupId);
        if (!group) return;
        let currentRows = [];
        try {
            if (group.inputText.trim()) {
                currentRows = JSON.parse(group.inputText);
            }
            if (!Array.isArray(currentRows)) currentRows = [];
        } catch (e) {
            currentRows = parseMeasurementsText(group.inputText, true).map(r => ({
                id: r.id,
                desc: r.description,
                qty: r.qty
            }));
        }
        if (currentRows[index]) {
            const cur = Number(currentRows[index].qty) || 0;
            const next = Math.max(0, cur + delta);
            currentRows[index].qty = next;
        }
        updateGroup(groupId, 'inputText', JSON.stringify(currentRows));
    };

    const handlePieceRowChange = (groupId, index, field, value) => {
        const group = groups.find(g => g.id === groupId);
        if (!group) return;
        let currentRows = [];
        try {
            if (group.inputText.trim()) {
                currentRows = JSON.parse(group.inputText);
            }
            if (!Array.isArray(currentRows)) currentRows = [];
        } catch (e) {
            currentRows = parseMeasurementsText(group.inputText, true).map(r => ({
                id: r.id,
                desc: r.description,
                qty: r.qty
            }));
        }
        if (currentRows[index]) {
            currentRows[index][field] = value;
        }
        updateGroup(groupId, 'inputText', JSON.stringify(currentRows));
    };

    const handleRemovePieceRow = (groupId, index) => {
        const group = groups.find(g => g.id === groupId);
        if (!group) return;
        let currentRows = [];
        try {
            if (group.inputText.trim()) {
                currentRows = JSON.parse(group.inputText);
            }
            if (!Array.isArray(currentRows)) currentRows = [];
        } catch (e) {
            currentRows = parseMeasurementsText(group.inputText, true).map(r => ({
                id: r.id,
                desc: r.description,
                qty: r.qty
            }));
        }
        currentRows.splice(index, 1);
        updateGroup(groupId, 'inputText', JSON.stringify(currentRows));
    };

    const parseMeasurementsText = (text, isPiece) => {
        if (!text) return [];
        if (isPiece) {
            try {
                const data = JSON.parse(text);
                if (Array.isArray(data)) {
                    return data.map((item, index) => ({
                        id: item.id || `${Date.now()}-${index}-${Math.random()}`,
                        raw: item.desc || '',
                        description: item.desc || '',
                        length: 0,
                        width: 0,
                        qty: item.qty === '' ? '' : (isNaN(Number(item.qty)) ? '' : Number(item.qty)),
                        isValid: true
                    }));
                }
            } catch (e) {
                // Fallback if not JSON
            }
            // parse line by line
            const lines = text.split(/[\n,;]+/);
            const parsed = [];
            lines.forEach((line, index) => {
                const trimmed = line.trim();
                if (!trimmed) return;
                const numbers = trimmed.match(/\d+(\.\d+)?/g);
                if (numbers && numbers.length > 0) {
                    const qty = parseInt(numbers[numbers.length - 1], 10);
                    const desc = trimmed.replace(numbers[numbers.length - 1], '').replace(/[*xX:-]/g, '').trim();
                    parsed.push({
                        id: `${Date.now()}-${index}-${Math.random()}`,
                        raw: trimmed,
                        description: desc || 'بند قطعة',
                        length: 0,
                        width: 0,
                        qty: isNaN(qty) || qty <= 0 ? 1 : qty,
                        isValid: true
                    });
                } else {
                    parsed.push({
                        id: `${Date.now()}-${index}-${Math.random()}`,
                        raw: trimmed,
                        description: trimmed,
                        length: 0,
                        width: 0,
                        qty: 1,
                        isValid: true
                    });
                }
            });
            return parsed;
        }

        const lines = text.split(/[\n,;+]+/);
        const parsed = [];

        lines.forEach((line, index) => {
            const trimmed = line.trim();
            if (!trimmed) return;

            const numbers = trimmed.match(/\d+(\.\d+)?/g);
            if (numbers && numbers.length >= 2) {
                const length = parseFloat(numbers[0]);
                const width = parseFloat(numbers[1]);
                const qty = numbers[2] ? parseInt(numbers[2], 10) : 1;
                parsed.push({
                    id: `${Date.now()}-${index}-${Math.random()}`,
                    raw: trimmed,
                    length,
                    width,
                    qty: isNaN(qty) || qty <= 0 ? 1 : qty,
                    isValid: true
                });
            } else {
                parsed.push({
                    id: `${Date.now()}-${index}-${Math.random()}`,
                    raw: trimmed,
                    length: 0,
                    width: 0,
                    qty: 0,
                    isValid: false
                });
            }
        });
        return parsed;
    };

    // يحسب الوحدات الإضافية لمقاس واحد
    const calculateExtras = (length, width, qty, extras) => {
        const safeQty = (qty === '' || isNaN(Number(qty))) ? 0 : Number(qty);
        const details = [];
        (extras || []).forEach(ex => {
            const info = extraUnitInfo(ex.unit);
            if (!info) return;
            const price = Number(ex.price) || 0;
            let measure = 0;
            if (ex.unit === 'm2') {
                measure = ((length * width) / 10000) * safeQty;
            } else if (linearMultiplier(ex.unit)) {
                measure = (((length + width) * linearMultiplier(ex.unit)) / 100) * safeQty;
            } else if (ex.unit === 'piece') {
                measure = safeQty;
            }
            details.push({
                unit: ex.unit,
                name: info.name,
                price,
                measure,
                cost: measure * price
            });
        });
        return details;
    };

    const calculateRow = (length, width, qty, typeId, extras) => {
        const type = glassTypes.find(t => t.id === typeId);
        if (!type) return { area: 0, cost: 0, extraCost: 0, extrasDetail: [] };
        const safeQty = (qty === '' || isNaN(Number(qty))) ? 0 : Number(qty);

        let area = 0;
        let cost = 0;

        if (type.unit === 'm2') {
            const areaM2 = (length * width) / 10000;
            area = areaM2 * safeQty;
            cost = area * type.price;
        } else if (type.unit === 'piece') {
            area = 0;
            cost = safeQty * type.price;
        } else if (linearMultiplier(type.unit)) {
            const linearMeters = ((length + width) * linearMultiplier(type.unit)) / 100;
            area = linearMeters * safeQty;
            cost = area * type.price;
        }

        let extrasDetail = [];
        let extraCost = 0;
        if (type.unit !== 'piece') {
            extrasDetail = calculateExtras(length, width, qty, extras);
            extraCost = extrasDetail.reduce((sum, e) => sum + e.cost, 0);
            cost += extraCost;
        }

        return { area, cost, extraCost, extrasDetail };
    };

    const getActiveItems = () => {
        const allItems = [];
        adjustedGroups.forEach(group => {
            const type = glassTypes.find(t => t.id === group.typeId);
            const isPiece = type?.unit === 'piece';
            const parsed = parseMeasurementsText(group.inputText, isPiece);
            parsed.forEach(item => {
                if (item.isValid) {
                    const { area, cost, extraCost, extrasDetail } = calculateRow(
                        item.length,
                        item.width,
                        item.qty,
                        group.typeId,
                        group.extras
                    );
                    allItems.push({
                        id: item.id,
                        length: item.length,
                        width: item.width,
                        qty: item.qty,
                        typeId: group.typeId,
                        typeName: type?.name || '',
                        unit: type?.unit || '',
                        description: (item.description || '').trim() || (type?.name || ''),
                        isPiece,
                        // حقول قديمة محفوظة للتوافق مع باقي الشاشات
                        isAddLinear: false,
                        linearPrice: 0,
                        extraLinearCost: extraCost,
                        // الإضافات الجديدة
                        extras: extrasDetail,
                        area,
                        cost
                    });
                }
            });
        });
        return allItems;
    };

    // نص وصف الإضافات لعنصر (للواتساب والطباعة)
    const extrasText = (item) =>
        (item.extras || [])
            .map(e => `${e.measure.toFixed(2)} ${extraUnitInfo(e.unit)?.short || unitLabel(e.unit)}`)
            .join(' + ');

    const activeItems = getActiveItems();

    const totals = activeItems.reduce((acc, item) => {
        return { area: acc.area + item.area, cost: acc.cost + item.cost };
    }, { area: 0, cost: 0 });

    const baseCost = totals.cost;

    // Calculate details of adjustments applied
    const getAdjustments = (subtotal) => {
        if (!customButtons) return [];
        return customButtons
            .filter(btn => activeButtons.includes(btn.id))
            .map(btn => {
                let amount = 0;
                if (btn.type === 'discount_percent') {
                    amount = - (subtotal * btn.value / 100);
                } else if (btn.type === 'discount_fixed') {
                    amount = - btn.value;
                } else if (btn.type === 'fee_percent') {
                    amount = (subtotal * btn.value / 100);
                } else if (btn.type === 'fee_fixed') {
                    amount = btn.value;
                } else if (btn.type === 'fee_linear_meter') {
                    const totalLinearMeters = activeItems.reduce((sum, item) => sum + (((item.length + item.width) * 2) / 100) * item.qty, 0);
                    amount = totalLinearMeters * btn.value;
                } else if (btn.type === 'fee_per_piece') {
                    const totalQty = activeItems.reduce((sum, item) => sum + item.qty, 0);
                    amount = totalQty * btn.value;
                }
                return {
                    id: btn.id,
                    name: btn.name,
                    type: btn.type,
                    value: btn.value,
                    amount: Math.round(amount * 100) / 100
                };
            });
    };

    const previousBalanceAmount = Math.max(0, Number(previousBalance) || 0);
    const paidAmountValue = payments.reduce((sum, pay) => sum + Math.max(0, Number(pay.amount) || 0), 0);
    // دفعات اتسجلت قبل كده من سجل العملاء (استلام المتبقي مثلاً)
    const otherPaidValue = otherPayments.reduce((sum, pay) => sum + Math.max(0, Number(pay.amount) || 0), 0);
    const paidTotalValue = paidAmountValue + otherPaidValue;

    // الحساب القديم بيتضاف على الإجمالي كبند مستقل (من غير ما ياخد نسبة ضريبة أو خصم)
    const adjustments = [
        ...getAdjustments(baseCost),
        ...(previousBalanceAmount > 0
            ? [{ id: PREV_BALANCE_ID, name: 'حساب قديم', type: 'fee_fixed', value: previousBalanceAmount, amount: previousBalanceAmount }]
            : [])
    ];
    const totalCostWithAdjustments = baseCost + adjustments.reduce((acc, adj) => acc + adj.amount, 0);

    // المتبقي = الإجمالي (بالحساب القديم) - العربون - كل الدفعات المستلمة
    const remainingAmount = Math.max(0, totalCostWithAdjustments - Number(deposit || 0) - paidTotalValue);

    // إجمالي المستحق على العميل = متبقي السجل + متبقي الفاتورة دي
    // (الحساب القديم المكتوب في الفاتورة بيتخصم من متبقي السجل عشان ما يتحسبش مرتين)
    const historyRemaining = customerHistory ? customerHistory.remaining : 0;
    const customerGrandRemaining = remainingAmount + Math.max(0, historyRemaining - previousBalanceAmount);
    // ملخص واضح: الفاتورة الحالية + الفواتير المسجلة = المجموع الكلي
    // (الحساب القديم المكتوب في الفاتورة بيتشال من الحالية عشان هو أصلاً جوه السجل)
    const currentInvoiceOnly = Math.max(0, totalCostWithAdjustments - previousBalanceAmount);
    const combinedTotal = currentInvoiceOnly + (customerHistory ? customerHistory.total : 0);
    const combinedPaid = Number(deposit || 0) + paidTotalValue + (customerHistory ? customerHistory.paid : 0);

    // الدفعات بتواريخها (للطباعة)
    const paymentsForPrint = [
        ...otherPayments,
        ...payments
            .filter(pay => Number(pay.amount) > 0)
            .map(pay => ({ id: pay.id, amount: Number(pay.amount), date: paymentIso(pay), note: 'دفعة مستلمة' }))
    ];

    const formatWhatsAppMessage = () => {
        const workshopName = printSettings?.workshop_name || 'شركة العمل الحديثة';
        let message = `*فاتورة حساب - ${customerName || 'عميل'}* (${workshopName})\n\n`;

        activeItems.forEach((item, index) => {
            message += `${index + 1}. *${item.typeName}*\n`;
            if (item.isPiece) {
                if (item.description) {
                    message += `   الوصف: ${item.description}\n`;
                }
                message += `   الكمية: ${item.qty} قطعة\n`;
            } else {
                message += `   الأبعاد: ${item.length} × ${item.width} سم\n`;
                message += `   الكمية: ${item.qty}\n`;
                const label = unitLabel(item.unit);
                message += `   المساحة/الطول: ${item.area.toFixed(2)} ${label}\n`;
                if (item.extras && item.extras.length > 0) {
                    message += `   إضافات: ${extrasText(item)}\n`;
                }
            }
            message += `   السعر: ${item.cost.toFixed(2)} ج.م\n\n`;
        });

        message += `━━━━━━━━━━━━━━━━\n`;
        message += `*إجمالي المساحة:* ${totals.area.toFixed(2)} م²\n`;
        message += `*الحساب الأساسي:* ${baseCost.toFixed(2)} ج.م\n`;

        if (adjustments.length > 0) {
            message += `--- الرسوم والخصومات ---\n`;
            adjustments.forEach(adj => {
                const prefix = adj.amount >= 0 ? '+' : '';
                message += `${adj.name}: ${prefix}${adj.amount.toFixed(2)} ج.م\n`;
            });
            message += `━━━━━━━━━━━━━━━━\n`;
        }

        const depositAmount = Number(deposit || 0);
        const remaining = remainingAmount;

        message += `*الإجمالي المطلوب:* ${totalCostWithAdjustments.toFixed(2)} ج.م\n`;
        message += `*العربون/المقدم:* ${depositAmount.toFixed(2)} ج.م\n`;
        [
            ...otherPayments.map(pay => ({ amount: pay.amount, date: formatPaymentDate(pay.date) })),
            ...payments.filter(pay => Number(pay.amount) > 0).map(pay => ({ amount: pay.amount, date: formatPaymentDate(pay.date) }))
        ].forEach(pay => {
            message += `*دفعة (${pay.date}):* ${Number(pay.amount).toFixed(2)} ج.م\n`;
        });
        message += `*المتبقي للاستلام:* ${remaining.toFixed(2)} ج.م\n\n`;
        message += `_التاريخ: ${new Date(orderDate).toLocaleDateString('ar-EG')}_\n`;
        message += `_${printSettings?.footer_note || `شكراً لتعاملكم معنا - ${workshopName}`}_\n`;
        message += `${SITE_URL}`;

        return message;
    };

    const handleSendWhatsApp = () => {
        if (!phoneNumber) return toastError('اكتب رقم الهاتف الأول عشان تبعت على واتساب');
        if (activeItems.length === 0) return toastError('ضيف صنف أو مقاس صحيح الأول');

        const message = formatWhatsAppMessage();
        const phone = phoneNumber.replace(/[^0-9]/g, '');
        const whatsappUrl = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;

        window.open(whatsappUrl, '_blank');
    };

    // ملاحظة المخزون بتتضاف لرسالة الحفظ: خصم تم، أو سبب إنه ماحصلش
    const invNote = (order) => {
        if (order?.inventoryWarning) return `\n\nملاحظة: المخزون ماتخصمش (${order.inventoryWarning})`;
        if (order?.inventoryDeducted > 0) return `\n\nوتم خصم الخامات من المخزون تلقائيًا`;
        return '';
    };

    const handleSave = async () => {
        if (!customerName) return toastError('اكتب اسم العميل الأول');
        if (activeItems.length === 0) return toastError('ضيف صنف أو مقاس صحيح الأول');

        const now = new Date();
        const selectedDate = new Date(orderDate);
        selectedDate.setHours(now.getHours(), now.getMinutes(), now.getSeconds());

        const currentSerial = invoiceSerial || generateSerialNumber(orders);

        // الدفعة المستلمة بتتسجل كدفعة في سجل المدفوعات (فبتتخصم من المتبقي في كل الشاشات)
        const invoicePaymentEntry = payments
            .filter(pay => Number(pay.amount) > 0)
            .map(pay => ({
                id: pay.id,
                amount: Number(pay.amount),
                note: 'دفعة مستلمة',
                date: paymentIso(pay),
                kind: INVOICE_PAYMENT_KIND
            }));

        if (editingOrderId) {
            // Update existing order
            const updatedOrder = await updateOrder(editingOrderId, {
                customerName: customerName.trim(),
                customerPhone: phoneNumber.trim(),
                phoneNumber: phoneNumber.trim(),
                items: activeItems,
                baseCost,
                totalCost: totalCostWithAdjustments,
                totalArea: totals.area,
                adjustments,
                activeButtons,
                serialNumber: currentSerial,
                deposit: Number(deposit || 0),
                remainingBalance: remainingAmount,
                paymentHistory: [...otherPayments, ...invoicePaymentEntry],
            });
            toastSuccess(`تم تحديث الفاتورة ${currentSerial}${invNote(updatedOrder)}`);
            setEditingOrderId(null);
        } else {
            // Save new order
            const savedOrder = await saveOrder({
                customerName: customerName.trim(),
                customerPhone: phoneNumber.trim(),
                phoneNumber: phoneNumber.trim(),
                items: activeItems,
                baseCost,
                totalCost: totalCostWithAdjustments,
                totalArea: totals.area,
                adjustments,
                activeButtons,
                serialNumber: currentSerial,
                deposit: Number(deposit || 0),
                remainingBalance: remainingAmount,
                paymentHistory: invoicePaymentEntry,
                date: selectedDate.toISOString()
            });
            toastSuccess(`تم حفظ الفاتورة ${currentSerial}${invNote(savedOrder)}`);
        }
        // Do NOT clear the form - user can clear manually via "فاتورة جديدة"
    };

    return (
        <div className="calculator-container">
            {/* Header */}
            <div className="calculator-header no-print">
                {editingOrderId && (
                    <div className="calculator-header-top-row">
                        <div className="edit-mode-banner">
                            <Edit2 size={16} />
                            <span>وضع التعديل — أنت تعدّل على فاتورة محفوظة</span>
                        </div>
                    </div>
                )}

                <div className="calculator-fields">
                    {/* Customer Name with Autocomplete */}
                    <div className="calc-field autocomplete-wrapper">
                        <label className="calc-field-label" htmlFor="calc-customer-name">اسم العميل</label>
                        <input
                            id="calc-customer-name"
                            ref={nameInputRef}
                            type="text"
                            placeholder="اسم العميل"
                            value={customerName}
                            onChange={e => handleNameChange(e.target.value)}
                            onBlur={() => setTimeout(() => setShowNameSuggestions(false), 150)}
                            onFocus={() => customerName && nameSuggestions.length > 0 && setShowNameSuggestions(true)}
                            autoComplete="off"
                        />
                        {showNameSuggestions && (
                            <ul className="autocomplete-list">
                                {nameSuggestions.map((c, i) => (
                                    <li key={i} onMouseDown={() => handleSelectSuggestion(c)} className="autocomplete-item">
                                        <span className="ac-name">{c.name}</span>
                                        {c.phone && <span className="ac-phone">{c.phone}</span>}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>

                    {/* Customer Phone with Contact Picker */}
                    <div className="calc-field">
                        <label className="calc-field-label" htmlFor="calc-customer-phone">رقم الهاتف (واتساب)</label>
                        <div className="phone-picker-wrapper">
                            <input
                                id="calc-customer-phone"
                                type="tel"
                                placeholder="01xxxxxxxxx"
                                value={phoneNumber}
                                onChange={e => setPhoneNumber(e.target.value)}
                                dir="ltr"
                            />
                            <button
                                type="button"
                                onClick={handlePickContact}
                                className="btn-pick-contact-quick"
                                title="اختيار من جهات الاتصال المسجلة على الهاتف وجيميل"
                            >
                                <BookUser size={16} />
                                <span>الأسماء</span>
                            </button>
                        </div>
                    </div>

                    <div className="calc-field">
                        <label className="calc-field-label" htmlFor="calc-deposit">العربون / المقدم (ج.م)</label>
                        <input
                            id="calc-deposit"
                            type="number"
                            inputMode="decimal"
                            placeholder="0"
                            value={deposit}
                            onChange={e => setDeposit(e.target.value)}
                            min="0"
                        />
                    </div>

                    <div className="calc-field">
                        <label className="calc-field-label" htmlFor="calc-previous-balance">حساب قديم (ج.م)</label>
                        <input
                            id="calc-previous-balance"
                            type="number"
                            inputMode="decimal"
                            placeholder="0"
                            value={previousBalance}
                            onChange={e => setPreviousBalance(e.target.value)}
                            min="0"
                            title="مبلغ قديم على العميل بيتضاف على إجمالي الفاتورة"
                        />
                    </div>

                    <div className="calc-field">
                        <label className="calc-field-label" htmlFor="calc-order-date">تاريخ المعاملة</label>
                        <input
                            id="calc-order-date"
                            type="date"
                            value={orderDate}
                            onChange={e => setOrderDate(e.target.value)}
                            title="تاريخ المعاملة"
                        />
                    </div>
                </div>

                {/* الدفعات المستلمة: كل دفعة بتاريخها */}
                <div className="payments-box">
                    <div className="payments-box-header">
                        <span className="payments-box-title">الدفعات المستلمة</span>
                        <button type="button" className="btn-add-payment" onClick={addPayment}>
                            <Plus size={14} /> إضافة دفعة
                        </button>
                    </div>
                    {payments.length + otherPayments.length === 0 ? (
                        <p className="payments-empty">لا توجد دفعات. اضغط "إضافة دفعة" لما العميل يدفع جزء من الحساب، وهتتسجل بتاريخها.</p>
                    ) : (
                        <div className="payments-list">
                            {otherPayments.map(pay => (
                                <div key={pay.id} className="payment-row-readonly">
                                    <span className="payment-readonly-date">{formatPaymentDate(pay.date)}</span>
                                    <span className="payment-readonly-note">{pay.note || 'دفعة'}</span>
                                    <strong>{Number(pay.amount).toFixed(2)} ج.م</strong>
                                </div>
                            ))}
                            {payments.map(pay => (
                                <div key={pay.id} className="payment-row">
                                    <input
                                        type="date"
                                        value={pay.date}
                                        onChange={e => updatePayment(pay.id, 'date', e.target.value)}
                                        title="تاريخ الدفعة"
                                    />
                                    <input
                                        type="number"
                                        inputMode="decimal"
                                        placeholder="المبلغ (ج.م)"
                                        value={pay.amount}
                                        onChange={e => updatePayment(pay.id, 'amount', e.target.value)}
                                        min="0"
                                    />
                                    <button
                                        type="button"
                                        className="btn-remove-payment"
                                        onClick={() => removePayment(pay.id)}
                                        title="حذف الدفعة"
                                    >
                                        <Trash size={16} />
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* ملخص الدفعات والمتبقي من الحساب */}
                    <div className="payments-summary">
                        {payments.length + otherPayments.length > 0 && (
                            <div className="payments-total">
                                <span>إجمالي الدفعات</span>
                                <strong>{paidTotalValue.toFixed(2)} ج.م</strong>
                            </div>
                        )}
                        <div className="payments-total payments-remaining">
                            <span>المتبقي من الحساب</span>
                            <strong>{remainingAmount.toFixed(2)} ج.م</strong>
                        </div>
                    </div>
                </div>

                {/* رقم الفاتورة (تحت، فوق أزرار الحفظ) */}
                <div className="calculator-header-top-row">
                    <div
                        className="invoice-serial-tag tinted"
                        style={{ '--tint-h': hueForSerial(invoiceSerial) }}
                        title="رقم الفاتورة الحالي"
                    >
                        <span className="serial-tag-label">رقم الفاتورة:</span>
                        <strong className="serial-tag-value">{serialLabel(invoiceSerial || '#INV-1001')}</strong>
                    </div>
                </div>

                <div className="calculator-buttons" ref={actionButtonsRef}>
                    <button onClick={handleSave} className={`btn-save${editingOrderId ? ' btn-update' : ''}`} disabled={activeItems.length === 0}>
                        <Save size={16} />
                        {editingOrderId ? 'تحديث الفاتورة' : 'حفظ'}
                    </button>
                    <button onClick={handleNewInvoice} className="btn-new-invoice">
                        <FilePlus size={16} />
                        فاتورة جديدة
                    </button>
                    <button onClick={handleSendWhatsApp} className="btn-whatsapp" disabled={activeItems.length === 0}>
                        <MessageCircle size={16} />
                        واتساب
                    </button>
                    <button onClick={() => setShowPrintSheet(true)} className="btn-print" disabled={activeItems.length === 0}>
                        <Printer size={16} />
                        كشف الطباعة
                    </button>
                </div>
            </div>

            {/* Groups Wrapper */}
            <div className="calculator-groups-wrapper no-print">
                {adjustedGroups.map((group, groupIdx) => {
                    const type = glassTypes.find(t => t.id === group.typeId);
                    const isPiece = type?.unit === 'piece';
                    const parsedRows = parseMeasurementsText(group.inputText, isPiece);
                    const lastRowId = parsedRows.length ? parsedRows[parsedRows.length - 1].id : null;

                    // الوحدات الإضافية المختارة لهذه المجموعة
                    const activeExtras = (group.extras || []).filter(e => extraUnitInfo(e.unit));
                    const remainingUnits = EXTRA_UNITS.filter(u => !activeExtras.some(e => e.unit === u.unit));

                    const groupSubtotal = parsedRows.reduce((acc, r) => {
                        if (!r.isValid) return acc;
                        const { area, cost } = calculateRow(r.length, r.width, r.qty, group.typeId, group.extras);
                        return {
                            area: acc.area + area,
                            cost: acc.cost + cost,
                            totalQty: acc.totalQty + (Number(r.qty) || 0)
                        };
                    }, { area: 0, cost: 0, totalQty: 0 });

                    return (
                        <div key={group.id} className="calculator-group-card tinted" style={{ '--tint-h': hueAt(group.colorIdx ?? groupIdx) }}>
                            <div className="calculator-group-header">
                                <div className="group-title-select">
                                    <span className="group-number">المجموعة #{groupIdx + 1}</span>
                                    <select
                                        value={group.typeId}
                                        onChange={(e) => updateGroup(group.id, 'typeId', e.target.value)}
                                        className="group-type-select"
                                    >
                                        {glassTypes.map(t => (
                                            <option key={t.id} value={t.id}>{t.name} ({t.price} ج.م / {unitLabel(t.unit)})</option>
                                        ))}
                                    </select>
                                </div>
                                <button
                                    onClick={() => deleteGroup(group.id)}
                                    className="btn-delete-group"
                                    disabled={groups.length === 1}
                                    title="حذف المجموعة"
                                >
                                    <Trash size={18} />
                                </button>
                            </div>

                            <div className="calculator-group-body">
                                {isPiece ? (
                                    <div className="pieces-editor-container">
                                        <div className="pieces-editor-header-bar">
                                            <label className="group-input-label">إدخال بنود القطع:</label>
                                            <span className="pieces-count-hint">
                                                {parsedRows.length > 0 ? `${parsedRows.length} بند` : 'لا توجد بنود'}
                                            </span>
                                        </div>

                                        {/* Desktop Table View */}
                                        <div className="pieces-table-wrapper">
                                            <table className="pieces-editor-table">
                                                <thead>
                                                    <tr>
                                                        <th style={{ width: '40px' }}>#</th>
                                                        <th>البيان / الوصف</th>
                                                        <th style={{ width: '120px' }}>العدد (قطع)</th>
                                                        <th style={{ width: '120px' }}>سعر القطعة</th>
                                                        <th style={{ width: '120px' }}>الإجمالي</th>
                                                        <th style={{ width: '50px' }}>إجراء</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {parsedRows.map((row, idx) => {
                                                        const itemPrice = type?.price || 0;
                                                        const totalItemCost = (Number(row.qty) || 0) * itemPrice;
                                                        return (
                                                            <tr key={row.id}>
                                                                <td className="piece-col-idx">{idx + 1}</td>
                                                                <td>
                                                                    <input
                                                                        type="text"
                                                                        value={row.description || ''}
                                                                        onChange={(e) => handlePieceRowChange(group.id, idx, 'desc', e.target.value)}
                                                                        placeholder={type?.name || 'البيان'}
                                                                        className="piece-table-input"
                                                                    />
                                                                </td>
                                                                <td>
                                                                    <input
                                                                        type="number"
                                                                        inputMode="numeric"
                                                                        value={row.qty}
                                                                        onChange={(e) => handlePieceRowChange(group.id, idx, 'qty', e.target.value === '' ? '' : Math.max(0, parseInt(e.target.value, 10)))}
                                                                        min="0"
                                                                        className="piece-table-qty-input"
                                                                    />
                                                                </td>
                                                                <td className="piece-table-price">{itemPrice.toLocaleString()} ج.م</td>
                                                                <td className="piece-table-total">{totalItemCost.toLocaleString()} ج.م</td>
                                                                <td>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleRemovePieceRow(group.id, idx)}
                                                                        className="btn-delete-small"
                                                                        title="حذف البند"
                                                                    >
                                                                        <Trash size={16} />
                                                                    </button>
                                                                </td>
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>

                                        {/* Mobile Rows View - compact list */}
                                        <div className="pieces-mobile-cards">
                                            {parsedRows.map((row, idx) => {
                                                const itemPrice = type?.price || 0;
                                                const totalItemCost = (Number(row.qty) || 0) * itemPrice;
                                                return (
                                                    <div key={row.id} className="piece-row">
                                                        <span className="piece-row-index">{idx + 1}</span>
                                                        <div className="piece-row-main">
                                                            <input
                                                                type="text"
                                                                value={row.description || ''}
                                                                onChange={(e) => handlePieceRowChange(group.id, idx, 'desc', e.target.value)}
                                                                placeholder={type?.name || 'البيان'}
                                                                className="piece-row-desc"
                                                            />
                                                            <div className="piece-row-controls">
                                                                <div className="piece-row-stepper">
                                                                    <button
                                                                        type="button"
                                                                        className="piece-step-btn"
                                                                        onClick={() => handlePieceQtyStep(group.id, idx, -1)}
                                                                        aria-label="إنقاص العدد"
                                                                    >
                                                                        −
                                                                    </button>
                                                                    <input
                                                                        type="number"
                                                                        inputMode="numeric"
                                                                        value={row.qty}
                                                                        onChange={(e) => handlePieceRowChange(group.id, idx, 'qty', e.target.value === '' ? '' : Math.max(0, parseInt(e.target.value, 10)))}
                                                                        min="0"
                                                                        className="piece-step-input"
                                                                        aria-label="العدد"
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        className="piece-step-btn"
                                                                        onClick={() => handlePieceQtyStep(group.id, idx, 1)}
                                                                        aria-label="زيادة العدد"
                                                                    >
                                                                        +
                                                                    </button>
                                                                </div>
                                                                <span className="piece-row-total">{totalItemCost.toLocaleString()} ج.م</span>
                                                            </div>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleRemovePieceRow(group.id, idx)}
                                                            className="piece-row-delete"
                                                            title="حذف البند"
                                                            aria-label="حذف البند"
                                                        >
                                                            <Trash size={15} />
                                                        </button>
                                                    </div>
                                                );
                                            })}
                                        </div>

                                        {parsedRows.length === 0 && (
                                            <div className="pieces-empty-state">
                                                <p>لا توجد بنود مدخلة بعد في هذه المجموعة.</p>
                                                <button
                                                    type="button"
                                                    onClick={() => handleAddPieceRow(group.id)}
                                                    className="btn-add-piece-first"
                                                >
                                                    <Plus size={16} /> إضافة أول بند قطعة
                                                </button>
                                            </div>
                                        )}

                                        {parsedRows.length > 0 && (
                                            <button
                                                type="button"
                                                onClick={() => handleAddPieceRow(group.id)}
                                                className="btn-add-piece-row-action"
                                            >
                                                <Plus size={16} /> إضافة بند قطعة جديد
                                            </button>
                                        )}
                                    </div>
                                ) : (
                                    <>
                                        <div className="group-input-section" style={{ width: '100%' }}>
                                            <div className="dual-calc-toggle-row" style={{ marginBottom: '8px' }}>
                                                <label className="group-input-label">أدخل المقاسات:</label>
                                            </div>

                                            {/* ── إضافة وحدة حساب فوق الوحدة الأساسية (مخفية مؤقتاً) ──
                                            <div
                                                className="extras-box"
                                                style={{
                                                    border: '1px dashed #bbb',
                                                    borderRadius: '8px',
                                                    padding: '10px',
                                                    marginBottom: '10px'
                                                }}
                                            >
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                                    <span style={{ fontSize: '14px', fontWeight: 'bold' }}>إضافة وحدة حساب لهذا المقاس:</span>
                                                    <select
                                                        value=""
                                                        onChange={(e) => addExtraUnit(group.id, e.target.value)}
                                                        disabled={remainingUnits.length === 0}
                                                        style={{ padding: '6px', borderRadius: '4px', border: '1px solid #ccc' }}
                                                    >
                                                        <option value="">
                                                            {remainingUnits.length === 0 ? 'تمت إضافة كل الوحدات' : '+ اختر وحدة'}
                                                        </option>
                                                        {remainingUnits.map(u => (
                                                            <option key={u.unit} value={u.unit}>{u.name}</option>
                                                        ))}
                                                    </select>
                                                </div>

                                                {activeExtras.length > 0 && (
                                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '10px' }}>
                                                        {activeExtras.map(e => {
                                                            const info = extraUnitInfo(e.unit);
                                                            return (
                                                                <div key={e.unit} style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                                                    <span style={{ minWidth: '150px' }}>{info.name}</span>
                                                                    <span style={{ fontSize: '14px' }}>السعر:</span>
                                                                    <input
                                                                        type="number"
                                                                        value={e.price}
                                                                        onChange={(ev) => setExtraPrice(group.id, e.unit, ev.target.value)}
                                                                        placeholder="ج.م"
                                                                        className="linear-price-input"
                                                                        style={{ width: '90px', padding: '4px 6px', border: '1px solid #ccc', borderRadius: '4px' }}
                                                                        min="0"
                                                                    />
                                                                    <span style={{ fontSize: '13px', color: '#666' }}>ج.م / {info.short}</span>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => removeExtraUnit(group.id, e.unit)}
                                                                        title="إزالة الوحدة"
                                                                        style={{ color: '#d32f2f', background: 'none', border: 'none', cursor: 'pointer' }}
                                                                    >
                                                                        <Trash size={16} />
                                                                    </button>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                            </div>
                                            */}

                                            <textarea
                                                value={group.inputText}
                                                onChange={(e) => updateGroup(group.id, 'inputText', e.target.value)}
                                                placeholder="مثال للتنسيق:&#10;120*80*2 (طول*عرض*عدد)&#10;100*90*1&#10;150x60 (يفترض العدد 1)"
                                                className="group-textarea"
                                                dir="ltr"
                                                rows={5}
                                            />
                                            <span className="group-input-hint">
                                                اكتب المقاسات بالتنسيق: الطول * العرض * العدد (مثال: 120*80*2 أو 120x80x3) وافصل بينها بسطر جديد.
                                            </span>
                                        </div>

                                        <div className="group-preview-section" style={{ width: '100%', marginTop: '16px' }}>
                                            <label className="group-input-label">كشف الحساب للمجموعة:</label>
                                            {parsedRows.length === 0 ? (
                                                <div className="preview-empty">
                                                    لا توجد مقاسات صحيحة مدخلة بعد.
                                                </div>
                                            ) : (
                                                <div className="preview-table-wrapper">
                                                    <table className="preview-table">
                                                        <thead>
                                                            <tr>
                                                                <th>#</th>
                                                                <th>المقاس (سم)</th>
                                                                <th>العدد</th>
                                                                <th>المساحة ({unitLabel(type?.unit)})</th>
                                                                {activeExtras.map(e => (
                                                                    <th key={e.unit}>{extraUnitInfo(e.unit).short} إضافي</th>
                                                                ))}
                                                                <th>السعر (ج.م)</th>
                                                            </tr>
                                                        </thead>
                                                        <tbody>
                                                            {parsedRows.map((r, rIdx) => {
                                                                if (!r.isValid) {
                                                                    // السطر الأخير وهو لسه بيتكتب: نعرضه بهدوء من غير رسالة خطأ
                                                                    const stillTyping = isTyping && r.id === lastRowId;
                                                                    return (
                                                                        <tr key={r.id} className={stillTyping ? 'preview-row-pending' : 'preview-row-invalid'}>
                                                                            <td>{rIdx + 1}</td>
                                                                            <td colSpan={4 + activeExtras.length} className={stillTyping ? 'pending-text' : 'error-text'}>
                                                                                {stillTyping
                                                                                    ? `بتكتب "${r.raw}"، هيتحسب أول ما تكتب الطول والعرض`
                                                                                    : `تنسيق غير مدعوم: "${r.raw}"`}
                                                                            </td>
                                                                        </tr>
                                                                    );
                                                                }
                                                                const { area, cost, extrasDetail } = calculateRow(r.length, r.width, r.qty, group.typeId, group.extras);
                                                                return (
                                                                    <tr key={r.id} className="preview-row-valid">
                                                                        <td>{rIdx + 1}</td>
                                                                        <td>{r.length} × {r.width}</td>
                                                                        <td>{r.qty}</td>
                                                                        <td>{area.toFixed(2)}</td>
                                                                        {activeExtras.map(e => {
                                                                            const d = extrasDetail.find(x => x.unit === e.unit);
                                                                            return <td key={e.unit}>{d ? d.measure.toFixed(2) : '-'}</td>;
                                                                        })}
                                                                        <td>{cost.toFixed(2)}</td>
                                                                    </tr>
                                                                );
                                                            })}
                                                        </tbody>
                                                    </table>
                                                </div>
                                            )}
                                        </div>
                                    </>
                                )}
                            </div>

                            <div className="calculator-group-footer">
                                <div className="group-subtotals">
                                    {isPiece ? (
                                        <>
                                            <span className="subtotal-item">
                                                إجمالي القطع: <strong>{groupSubtotal.totalQty || 0} قطعة</strong>
                                            </span>
                                            <span className="subtotal-item">
                                                السعر: <strong>{groupSubtotal.cost.toFixed(2)} ج.م</strong>
                                            </span>
                                        </>
                                    ) : (
                                        <>
                                            <span className="subtotal-item">
                                                المساحة: <strong>{groupSubtotal.area.toFixed(2)} م²</strong>
                                            </span>
                                            <span className="subtotal-item">
                                                السعر: <strong>{groupSubtotal.cost.toFixed(2)} ج.م</strong>
                                            </span>
                                        </>
                                    )}
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* Custom Buttons Section */}
            {customButtons && customButtons.length > 0 && activeItems.length > 0 && (
                <div className="calculator-adjustments-container no-print">
                    <span className="adjustments-section-label">إضافات وتعديلات سريعة:</span>
                    <div className="adjustments-buttons-grid">
                        {customButtons.map(btn => {
                            const isActive = activeButtons.includes(btn.id);
                            let estimatedAmount = 0;
                            if (btn.type === 'discount_percent') {
                                estimatedAmount = - (baseCost * btn.value / 100);
                            } else if (btn.type === 'discount_fixed') {
                                estimatedAmount = - btn.value;
                            } else if (btn.type === 'fee_percent') {
                                estimatedAmount = (baseCost * btn.value / 100);
                            } else if (btn.type === 'fee_fixed') {
                                estimatedAmount = btn.value;
                            } else if (btn.type === 'fee_linear_meter') {
                                const totalLinearMeters = activeItems.reduce((sum, item) => sum + (((item.length + item.width) * 2) / 100) * item.qty, 0);
                                estimatedAmount = totalLinearMeters * btn.value;
                            } else if (btn.type === 'fee_per_piece') {
                                const totalQty = activeItems.reduce((sum, item) => sum + item.qty, 0);
                                estimatedAmount = totalQty * btn.value;
                            }

                            const amountSign = estimatedAmount >= 0 ? '+' : '';
                            const isDiscount = btn.type.startsWith('discount');

                            return (
                                <button
                                    key={btn.id}
                                    type="button"
                                    onClick={() => {
                                        if (isActive) {
                                            setActiveButtons(activeButtons.filter(id => id !== btn.id));
                                        } else {
                                            setActiveButtons(prev => [...prev, btn.id]);
                                        }
                                    }}
                                    className={`btn-adjustment ${isActive ? 'active' : ''} ${isDiscount ? 'discount' : 'fee'}`}
                                >
                                    <span className="adjustment-name">{btn.name}</span>
                                    <span className="adjustment-value">
                                        ({amountSign}{Math.round(Math.abs(estimatedAmount))} ج.م)
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Bottom Actions */}
            <div className="calculator-footer no-print">
                <button onClick={addGroup} className={`btn-add-row${fabHidden ? ' fab-hidden' : ''}`} title="إضافة مجموعة جديدة" aria-label="إضافة مجموعة جديدة">
                    <Plus size={16} />
                    <span className="btn-add-row-label">إضافة مجموعة جديدة</span>
                </button>

                {/* أوامر سريعة: دايرة بسهم فوق زرار إضافة المجموعة — موبايل بس */}
                {quickOpen ? (
                    <button
                        type="button"
                        className="calc-quick-overlay"
                        aria-label="قفل القائمة"
                        onClick={() => setQuickOpen(false)}
                    />
                ) : null}
                <div className={`calc-quick-fab${quickOpen ? ' open' : ''}${fabHidden ? ' fab-hidden' : ''}`}>
                    {quickOpen ? (
                        <div className="calc-quick-menu" role="menu" aria-label="أوامر الفاتورة">
                            <button
                                type="button"
                                role="menuitem"
                                className="calc-quick-item"
                                disabled={activeItems.length === 0}
                                onClick={() => { setQuickOpen(false); handleSave(); }}
                            >
                                <Save size={16} aria-hidden="true" />
                                <span>{editingOrderId ? 'تحديث الفاتورة' : 'حفظ'}</span>
                            </button>
                            <button
                                type="button"
                                role="menuitem"
                                className="calc-quick-item"
                                onClick={() => { setQuickOpen(false); handleNewInvoice(); }}
                            >
                                <FilePlus size={16} aria-hidden="true" />
                                <span>فاتورة جديدة</span>
                            </button>
                            <button
                                type="button"
                                role="menuitem"
                                className="calc-quick-item"
                                disabled={activeItems.length === 0}
                                onClick={() => { setQuickOpen(false); setShowPrintSheet(true); }}
                            >
                                <Printer size={16} aria-hidden="true" />
                                <span>كشف الطباعة</span>
                            </button>
                            <button
                                type="button"
                                role="menuitem"
                                className="calc-quick-item"
                                disabled={activeItems.length === 0}
                                onClick={() => { setQuickOpen(false); handleSendWhatsApp(); }}
                            >
                                <MessageCircle size={16} aria-hidden="true" />
                                <span>واتساب</span>
                            </button>
                        </div>
                    ) : null}
                    <button
                        type="button"
                        className="calc-quick-toggle"
                        onClick={() => setQuickOpen((v) => !v)}
                        aria-expanded={quickOpen}
                        aria-label={quickOpen ? 'قفل الأوامر السريعة' : 'أوامر سريعة: حفظ، فاتورة جديدة، كشف الطباعة، واتساب'}
                        title="أوامر سريعة"
                    >
                        <ChevronUp size={28} aria-hidden="true" />
                    </button>
                </div>

                <div className="calculator-totals" ref={totalsRef}>
                    <div className="total-item">
                        <span className="total-label">إجمالي المساحة:</span>
                        <span className="total-value">{totals.area.toFixed(2)} م²</span>
                    </div>
                    {adjustments.length > 0 && (
                        <div className="total-item base-cost-item">
                            <span className="total-label">الحساب الأساسي:</span>
                            <span className="total-value-small">{baseCost.toFixed(2)} ج.م</span>
                        </div>
                    )}
                    {previousBalanceAmount > 0 && (
                        <div className="total-item">
                            <span className="total-label">حساب قديم:</span>
                            <span className="total-value-small">+{previousBalanceAmount.toFixed(2)} ج.م</span>
                        </div>
                    )}
                    <div className="total-item final-cost-item">
                        <span className="total-label">الحساب الإجمالي:</span>
                        <span className="total-value">{totalCostWithAdjustments.toFixed(2)} ج.م</span>
                    </div>
                    <div className="total-item deposit-item">
                        <span className="total-label">العربون / المقدم:</span>
                        <span className="total-value text-green" style={{ color: '#2e7d32', fontWeight: 'bold' }}>{(Number(deposit || 0)).toFixed(2)} ج.م</span>
                    </div>
                    {paidTotalValue > 0 && (
                        <div className="total-item">
                            <span className="total-label">الدفعات المستلمة:</span>
                            <span className="total-value-small" style={{ color: '#2e7d32', fontWeight: 'bold' }}>{paidTotalValue.toFixed(2)} ج.م</span>
                        </div>
                    )}
                    <div className="total-item remaining-item">
                        <span className="total-label font-bold" style={{ fontWeight: 'bold' }}>المتبقي للاستلام:</span>
                        <span className="total-value font-bold text-red" style={{ color: '#c62828', fontWeight: 'bold' }}>{remainingAmount.toFixed(2)} ج.م</span>
                    </div>
                    <div className="tax-calc-row">
                        <TaxCalculatorButton defaultAmount={totalCostWithAdjustments} />
                    </div>
                </div>

                {/* حساب العميل الإجمالي من السجل */}
                {customerHistory && (
                    <div className="customer-account-box">
                        <div className="customer-account-header">
                            <span className="customer-account-title">حساب العميل في السجل</span>
                            <span className="customer-account-count">{customerHistory.count} فاتورة سابقة</span>
                        </div>
                        <div className="account-sum">
                            <div className="account-sum-row">
                                <span>الفاتورة الحالية{previousBalanceAmount > 0 ? ' (من غير الحساب القديم)' : ''}</span>
                                <strong>{currentInvoiceOnly.toFixed(2)} ج.م</strong>
                            </div>
                            <div className="account-sum-row">
                                <span>+ الفواتير المسجلة ({customerHistory.count})</span>
                                <strong>{customerHistory.total.toFixed(2)} ج.م</strong>
                            </div>
                            <div className="account-sum-row account-sum-total">
                                <span>= المجموع الكلي</span>
                                <strong>{combinedTotal.toFixed(2)} ج.م</strong>
                            </div>
                            <div className="account-sum-row account-sum-paid">
                                <span>− المدفوع (عربون ودفعات الفاتورة الحالية + المسجل)</span>
                                <strong>{combinedPaid.toFixed(2)} ج.م</strong>
                            </div>
                            <div className="account-sum-row account-sum-due">
                                <span>= المتبقي الكلي على العميل</span>
                                <strong>{customerGrandRemaining.toFixed(2)} ج.م</strong>
                            </div>
                        </div>
                        <div className="customer-account-grid">
                            <div className="customer-account-item">
                                <span>إجمالي حساباته</span>
                                <strong>{customerHistory.total.toFixed(2)} ج.م</strong>
                            </div>
                            <div className="customer-account-item">
                                <span>إجمالي المدفوع</span>
                                <strong className="customer-account-paid">{customerHistory.paid.toFixed(2)} ج.م</strong>
                            </div>
                            <div className="customer-account-item">
                                <span>المتبقي عليه في السجل</span>
                                <strong className="customer-account-due">{customerHistory.remaining.toFixed(2)} ج.م</strong>
                            </div>
                            <div className="customer-account-item customer-account-grand">
                                <span>إجمالي المستحق على العميل</span>
                                <strong>{customerGrandRemaining.toFixed(2)} ج.م</strong>
                            </div>
                        </div>
                        <p className="customer-account-hint">
                            إجمالي المستحق = متبقي السجل + المتبقي من الفاتورة دي
                            {previousBalanceAmount > 0 ? '، من غير تكرار الحساب القديم المكتوب' : ''}.
                        </p>
                    </div>
                )}
            </div>

            {/* Printable Sheet Overlay Modal */}
            <PrintSheetModal
                isOpen={showPrintSheet}
                onClose={() => setShowPrintSheet(false)}
                customerName={customerName}
                phoneNumber={phoneNumber}
                orderDate={orderDate}
                serialNumber={invoiceSerial || generateSerialNumber(orders)}
                items={activeItems}
                baseCost={baseCost}
                totalArea={totals.area}
                adjustments={adjustments}
                totalCost={totalCostWithAdjustments}
                deposit={deposit}
                remainingBalance={remainingAmount}
                payments={paymentsForPrint}
                printSettings={printSettings}
            />
        </div>
    );
}