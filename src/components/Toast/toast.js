// رسائل داخلية في الموقع بدل نوافذ alert المزعجة
// (الرسالة بتظهر فوق التاب بار، وبتختفي لوحدها أو بالضغط عليها)
import './toast.css';

const ICONS = { success: '\u2713', error: '!', info: 'i' };

let host = null;

function ensureHost() {
    if (typeof document === 'undefined' || !document.body) return null;
    if (host && document.body.contains(host)) return host;
    host = document.createElement('div');
    host.className = 'app-toast-host';
    host.setAttribute('role', 'status');
    host.setAttribute('aria-live', 'polite');
    document.body.appendChild(host);
    return host;
}

export function toast(message, type = 'success', duration) {
    const el = ensureHost();
    if (!el) return;
    const box = document.createElement('div');
    box.className = `app-toast app-toast-${type}`;

    const icon = document.createElement('span');
    icon.className = 'app-toast-icon';
    icon.textContent = ICONS[type] || ICONS.info;

    const body = document.createElement('span');
    body.className = 'app-toast-text';
    body.textContent = String(message == null ? '' : message);

    box.appendChild(icon);
    box.appendChild(body);
    el.appendChild(box);

    let removed = false;
    const remove = () => {
        if (removed) return;
        removed = true;
        box.classList.add('app-toast-out');
        setTimeout(() => box.remove(), 220);
    };
    box.addEventListener('click', remove);
    setTimeout(remove, duration || (type === 'error' ? 7000 : 4000));
    return remove;
}

export const toastSuccess = (message, duration) => toast(message, 'success', duration);
export const toastError = (message, duration) => toast(message, 'error', duration);
export const toastInfo = (message, duration) => toast(message, 'info', duration);

export default toast;
