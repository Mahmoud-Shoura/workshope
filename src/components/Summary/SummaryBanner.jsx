import React, { useEffect, useState } from 'react';
import { CalendarDays, X } from 'lucide-react';
import { useGlassStore } from '../../hooks/useGlassStore';
import { newSummaryInfo, markSummarySeen, rangeLabel, invoicesLabel } from '../../utils/summary';
import './PeriodSummary.css';

// شريط صغير فوق الصفحة أول ما تبدأ فترة جديدة وملخص اللي فاتت جاهز
// (إشعار داخل الموقع بس، مفيش إشعارات خارجية)
export function SummaryBanner({ onOpen }) {
    const { orders = [], activeWorkshop } = useGlassStore();
    const wId = activeWorkshop?.id;
    const [info, setInfo] = useState(null);
    const [hidden, setHidden] = useState(false);

    useEffect(() => {
        const refresh = () => setInfo(newSummaryInfo(wId, orders));
        refresh();
        window.addEventListener('summary-seen', refresh);
        return () => window.removeEventListener('summary-seen', refresh);
    }, [wId, orders]);

    if (!info || hidden) return null;

    const dismiss = () => {
        markSummarySeen(wId, info.range.key);
        setHidden(true);
    };

    return (
        <div className="sum-banner" role="status">
            <span className="sum-banner-icon"><CalendarDays size={17} /></span>
            <div className="sum-banner-text">
                <strong>ملخص {info.kind === 'monthly' ? 'الشهر' : 'الأسبوع'} جاهز</strong>
                <span>{rangeLabel(info.range)} — {invoicesLabel(info.count)}، وفيه نصايح من أرقامك</span>
            </div>
            <button type="button" className="sum-banner-open" onClick={() => { onOpen && onOpen(); }}>
                شوفه
            </button>
            <button type="button" className="sum-banner-close" onClick={dismiss} aria-label="إخفاء">
                <X size={15} />
            </button>
        </div>
    );
}

export default SummaryBanner;
