// عرض رقم الفاتورة بالعربي في الواجهة، من غير ما نلمس القيمة المحفوظة.
// القيمة في الداتا بتفضل زي ما هي (#INV-1008) عشان اللون والطباعة والواتساب ما يتأثروش.
export const serialNumberOnly = (serial) => {
    const s = String(serial ?? '').trim();
    const m = s.match(/(\d+)\s*$/);
    return m ? m[1] : s;
};

export const serialLabel = (serial) => {
    const s = String(serial ?? '').trim();
    if (!s) return '';
    const num = serialNumberOnly(s);
    return /^\d+$/.test(num) ? `فاتورة ${num}` : s;
};
