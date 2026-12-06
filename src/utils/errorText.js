// نص خطأ مفهوم للمستخدم بدل رسائل إنجليزي جافة زي "Failed to fetch"
const NETWORK_RE = /failed to fetch|networkerror|network error|load failed|network request failed|fetch failed|timeout|timed out|offline|err_internet|err_network/i;

export function errorText(err) {
    const raw = String((err && (err.message || err.error_description || err.details)) || err || '').trim();
    if (NETWORK_RE.test(raw) || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
        return 'مش قادر يوصل للسيرفر. اتأكد من الإنترنت وجرب تاني، اللي كتبته لسه موجود.';
    }
    return raw || 'حصل خطأ غير متوقع، جرب تاني.';
}

export default errorText;
