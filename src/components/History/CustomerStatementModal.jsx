import React, { useRef, useState } from 'react';
import { X, Printer, MessageCircle, Loader2 } from 'lucide-react';
import { orderTotal, orderPaid, orderRemaining, customerBalance } from '../../utils/orderMoney';
import { shareInvoicePdf } from '../../utils/pdfShare';
import { toastSuccess, toastError, toastInfo } from '../Toast/toast';
import './CustomerStatementModal.css';

// كشف حساب عميل: كل فواتيره + حساباته القديمة في صفحة واحدة تتطبع.
// الحسابات القديمة بتظهر بسطر «حساب قديم» وبرقمها من الدفتر، ومش بتتحسب فاتورة.
const money = (n) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });

const fmtDate = (d) => {
    if (!d) return '';
    const dt = new Date(d);
    if (Number.isNaN(dt.getTime())) return '';
    const p = (n) => String(n).padStart(2, '0');
    return `${p(dt.getDate())}/${p(dt.getMonth() + 1)}/${dt.getFullYear()}`;
};

export function CustomerStatementModal({ customerName, phoneNumber, orders = [], openings = [], printSettings = {}, onClose }) {
    const docRef = useRef(null);
    const [sharing, setSharing] = useState(false);
    const invoices = orders || [];
    const oldAccounts = openings || [];

    const rows = [
        ...invoices.map((o) => ({
            key: 'inv-' + o.id,
            isOpening: false,
            date: o.date,
            label: `فاتورة ${o.serialNumber || o.serial_number || ''}`.trim(),
            total: orderTotal(o),
            paid: orderPaid(o),
            remaining: orderRemaining(o),
        })),
        ...oldAccounts.map((op) => ({
            key: 'op-' + op.id,
            isOpening: true,
            date: op.date,
            label: op.ledgerRef ? `حساب قديم — رقم ${op.ledgerRef}` : 'حساب قديم',
            total: orderTotal(op),
            paid: orderPaid(op),
            remaining: orderRemaining(op),
        })),
    ].sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));

    const balance = customerBalance([...invoices, ...oldAccounts]);
    const workshopName = printSettings?.workshop_name || 'النشاط';
    const today = fmtDate(new Date());

    // الفترة: من أول حركة لآخر حركة (أو تاريخ النهارده لو مفيش حركات)
    const firstDate = rows.length ? fmtDate(rows[0].date) : today;
    const lastDate = rows.length ? fmtDate(rows[rows.length - 1].date) : today;
    const periodText = firstDate === lastDate ? firstDate : `من ${firstDate} إلى ${lastDate}`;

    // نص الرسالة: قصير، وبأرقام الكشف نفسه من غير أي إعادة حساب
    const shareText =
        `كشف حساب ${customerName}\n` +
        `الفترة: ${periodText}\n` +
        `المطلوب: ${money(balance.total)} ج.م • المدفوع: ${money(balance.paid)} ج.م • ` +
        (balance.credit > 0.01
            ? `دفع زيادة: ${money(balance.credit)} ج.م`
            : `المتبقي: ${money(balance.remaining)} ج.م`) +
        `\n${workshopName}`;

    const handleSharePdf = async () => {
        if (!docRef.current || sharing) return;
        setSharing(true);
        try {
            const res = await shareInvoicePdf({
                element: docRef.current,
                customerName,
                phoneNumber,
                workshopName,
                fileNamePrefix: 'Statement',
                serialNumber: today.replace(/\//g, '-'),
                shareTitle: `كشف حساب ${customerName}`,
                shareText,
                fallbackNote: '(ملف كشف الحساب PDF اتحمّل على جهازك — ارفقه من واتساب)',
            });
            if (res?.aborted) return;
            if (res?.method === 'native_share') {
                toastSuccess('كشف الحساب اتبعت PDF على واتساب');
            } else {
                toastInfo('كشف الحساب اتحمّل PDF على جهازك — ارفقه في المحادثة اللي فتحت');
            }
        } catch (err) {
            console.error('statement share error:', err);
            toastError('ملف الكشف ماتعملش. جرّب تاني أو اطبعه PDF من زرار الطباعة.');
        } finally {
            setSharing(false);
        }
    };

    return (
        <div className="cs-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            <div className="cs-modal" role="dialog" aria-modal="true" aria-label="كشف حساب العميل">
                <div className="cs-bar no-print">
                    <h3>كشف حساب</h3>
                    <div className="cs-bar-actions">
                        <button type="button" className="cs-btn cs-btn-wa" onClick={handleSharePdf} disabled={sharing}>
                            {sharing ? <Loader2 size={16} className="cs-spin" aria-hidden="true" /> : <MessageCircle size={16} aria-hidden="true" />}
                            <span>{sharing ? 'بيجهّز الملف...' : 'واتساب PDF'}</span>
                        </button>
                        <button type="button" className="cs-btn cs-btn-print" onClick={() => window.print()}>
                            <Printer size={16} aria-hidden="true" />
                            <span>طباعة</span>
                        </button>
                        <button type="button" className="cs-btn cs-btn-close" onClick={onClose} aria-label="إغلاق">
                            <X size={18} aria-hidden="true" />
                        </button>
                    </div>
                </div>

                <div className="cs-doc" ref={docRef}>
                    <div className="cs-head">
                        <div className="cs-head-right">
                            <h2>{workshopName}</h2>
                            {printSettings?.address ? <p className="cs-sub">{printSettings.address}</p> : null}
                            {printSettings?.phone ? <p className="cs-sub" dir="ltr">{printSettings.phone}</p> : null}
                        </div>
                        <div className="cs-head-left">
                            <h3>كشف حساب</h3>
                            <p className="cs-sub">تاريخ الكشف: {today}</p>
                        </div>
                    </div>

                    <div className="cs-customer">
                        <span>العميل: <b>{customerName}</b></span>
                        {phoneNumber ? <span dir="ltr">الهاتف: {phoneNumber}</span> : null}
                    </div>

                    <table className="cs-table">
                        <thead>
                            <tr>
                                <th>البيان</th>
                                <th>التاريخ</th>
                                <th>الإجمالي</th>
                                <th>المدفوع</th>
                                <th>المتبقي</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.length === 0 ? (
                                <tr><td colSpan={5} className="cs-empty">مفيش أي حركة على العميل.</td></tr>
                            ) : rows.map((r) => (
                                <tr key={r.key} className={r.isOpening ? 'cs-row-opening' : ''}>
                                    <td>{r.label}</td>
                                    <td>{fmtDate(r.date)}</td>
                                    <td>{money(r.total)}</td>
                                    <td>{money(r.paid)}</td>
                                    <td>{money(r.remaining)}</td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot>
                            <tr>
                                <td colSpan={2}>الإجمالي ({invoices.length} فاتورة{oldAccounts.length ? ` + ${oldAccounts.length} حساب قديم` : ''})</td>
                                <td>{money(balance.total)}</td>
                                <td>{money(balance.paid)}</td>
                                <td>{money(balance.remaining)}</td>
                            </tr>
                        </tfoot>
                    </table>

                    <div className="cs-summary">
                        <div><span>إجمالي المطلوب</span><b>{money(balance.total)} ج.م</b></div>
                        <div><span>إجمالي المدفوع</span><b>{money(balance.paid)} ج.م</b></div>
                        {balance.credit > 0.01 ? (
                            <div className="cs-credit"><span>دفع زيادة (رصيد له)</span><b>{money(balance.credit)} ج.م</b></div>
                        ) : (
                            <div className="cs-due"><span>المتبقي على العميل</span><b>{money(balance.remaining)} ج.م</b></div>
                        )}
                    </div>

                    <p className="cs-note">
                        الحسابات القديمة أرصدة افتتاحية من دفتر الحساب القديم — مش فواتير، ومش داخلة في عدد الفواتير.
                    </p>
                    <p className="cs-footer">{printSettings?.footer_note || `شكراً لتعاملكم معنا — ${workshopName}`}</p>
                </div>
            </div>
        </div>
    );
}
