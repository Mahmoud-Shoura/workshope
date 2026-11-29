// يضيف id / name و aria-label لأي حقل إدخال ناقص (تحسين وصول وتعبئة تلقائية فقط، من غير تغيير في السلوك)
let counter = 0;

function labelFor(el) {
    const own = el.getAttribute('aria-label') || el.getAttribute('title');
    if (own) return own;
    if (el.placeholder && el.placeholder.trim()) return el.placeholder.trim().split('\n')[0].replace(/[:：]\s*$/, '');
    const parent = el.parentElement;
    if (parent) {
        const lab = [...parent.children].find(c => c !== el && c.tagName === 'LABEL');
        if (lab && lab.textContent.trim()) return lab.textContent.trim();
        const prevLab = parent.previousElementSibling;
        if (prevLab && prevLab.tagName === 'LABEL' && prevLab.textContent.trim()) return prevLab.textContent.trim();
    }
    if (el.tagName === 'SELECT') {
        const sel = el.options && el.options[el.selectedIndex];
        return sel && sel.textContent.trim() ? 'اختيار: ' + sel.textContent.trim().slice(0, 30) : 'قائمة اختيار';
    }
    return el.type === 'number' ? 'رقم' : 'حقل';
}

function fixField(el) {
    if (!el || el.type === 'hidden' || el.dataset.a11yDone) return;
    el.dataset.a11yDone = '1';
    if (!el.id && !el.name) {
        counter += 1;
        el.name = `field-${counter}`;
        el.id = `field-${counter}`;
    }
    const hasLabel = el.getAttribute('aria-label') || (el.labels && el.labels.length) || el.closest('label');
    if (!hasLabel) el.setAttribute('aria-label', labelFor(el));
}

function scan(root) {
    if (!root || root.nodeType !== 1) return;
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(root.tagName)) fixField(root);
    root.querySelectorAll && root.querySelectorAll('input,select,textarea').forEach(fixField);
}

export function installFieldA11y() {
    if (typeof document === 'undefined' || window.__a11yFields) return;
    window.__a11yFields = true;
    scan(document.body);
    new MutationObserver(muts => {
        muts.forEach(m => m.addedNodes.forEach(scan));
    }).observe(document.body, { childList: true, subtree: true });
}
