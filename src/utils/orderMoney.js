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
