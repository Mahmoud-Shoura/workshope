// مصدر واحد لحساب فلوس أي فاتورة، عشان رقم واحد ميتحسبش مرتين في مكانين.
// المدفوع = العربون + كل الدفعات المسجلة في payment_history.
// المتبقي = الإجمالي - المدفوع (ومش بيقل عن صفر).
// السجل ودفتر الديون ولوحة الإحصائيات وملخص الفترة بيقروا من هنا.
export const orderTotal = (order) => Number(order?.total_cost ?? order?.totalCost ?? 0);

export const orderDeposit = (order) => Number(order?.deposit ?? 0);

export const orderPayments = (order) =>
    (Array.isArray(order?.payment_history) ? order.payment_history : [])
        .filter((p) => Number(p?.amount) > 0);

export const orderPaid = (order) =>
    orderDeposit(order) + orderPayments(order).reduce((sum, p) => sum + Number(p.amount || 0), 0);

export const orderRemaining = (order) => Math.max(0, orderTotal(order) - orderPaid(order));

// رصيد العميل: مجموع فواتيره ومدفوعاته مع بعض.
// الفاتورة الواحدة مبتديش رصيد سالب، لكن العميل نفسه ممكن يبقى دافع زيادة على مجموع فواتيره،
// فبنفصلها: remaining اللي عليه، و credit اللي ليه.
export const customerBalance = (orders) => {
    const list = Array.isArray(orders) ? orders : [];
    const total = list.reduce((sum, o) => sum + orderTotal(o), 0);
    const paid = list.reduce((sum, o) => sum + orderPaid(o), 0);
    const net = total - paid;
    return {
        total,
        paid,
        net,
        remaining: Math.max(0, net),
        credit: Math.max(0, -net),
    };
};
