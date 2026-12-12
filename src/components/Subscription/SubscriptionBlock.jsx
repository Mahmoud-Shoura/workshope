import React from 'react';
import { useGlassStore } from '../../hooks/useGlassStore';
import { SubscriptionPlans } from './PlansPortal';
import FooterLinks from '../../legal/FooterLinks.jsx';
import './SubscriptionBlock.css';

// الشاشة اللي بتظهر لما الاشتراك ينتهي — بتمنع الشغل لحد ما يتم التجديد
export function SubscriptionBlock() {
    const { orders, subscription, submitPayment, getPendingPayment, logoutUser, activeWorkshop } = useGlassStore();

    const totalOrders = orders.length;
    const totalValue = orders.reduce((sum, o) => sum + Number(o.total_cost || 0), 0);
    const totalDeposits = orders.reduce((sum, o) => sum + Number(o.deposit || 0), 0);

    return (
        <div className="sub-overlay">
            <div className="sub-card">
                <div className="sub-header">
                    <h2>⚠️ الاشتراك انتهى</h2>
                    <p>
                        بياناتك كلها موجودة زي ما هي. اختار خطة، حوّل المبلغ (انستا باي أو محفظة موبايل)،
                        وابعت رقم العملية — وهنفعّل الاشتراك بعد مراجعة التحويل.
                    </p>
                </div>

                <div className="usage-report">
                    <h3>📊 ملخص نشاطك:</h3>
                    <div className="stats-grid">
                        <div className="stat-item">
                            <span className="stat-val">{totalOrders}</span>
                            <span className="stat-label">إجمالي الطلبات</span>
                        </div>
                        <div className="stat-item">
                            <span className="stat-val">{totalValue} ج.م</span>
                            <span className="stat-label">قيمة المبيعات المسجلة</span>
                        </div>
                        <div className="stat-item">
                            <span className="stat-val">{totalDeposits} ج.م</span>
                            <span className="stat-label">العربين المستلمة</span>
                        </div>
                    </div>
                </div>

                <SubscriptionPlans
                    subscription={subscription}
                    onSubmitPayment={submitPayment}
                    getPendingPayment={getPendingPayment}
                    workshopName={activeWorkshop?.name}
                    variant="blocking"
                />

                <FooterLinks variant="inline" />

                <button className="sub-logout-btn" onClick={logoutUser}>تسجيل الخروج</button>
            </div>
        </div>
    );
}
