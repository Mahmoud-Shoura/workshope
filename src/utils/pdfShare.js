/**
 * Utility to generate PDF from an HTML element and share it directly to WhatsApp
 * using the Web Share API (Level 2 with files support), with seamless fallback.
 */

import { SITE_URL } from './site';

export async function loadHtml2Pdf() {
    if (window.html2pdf) return window.html2pdf;
    return new Promise((resolve, reject) => {
        const existing = document.querySelector('script[src*="html2pdf"]');
        if (existing) {
            // If it's already loading, wait for it
            const checkReady = setInterval(() => {
                if (window.html2pdf) {
                    clearInterval(checkReady);
                    resolve(window.html2pdf);
                }
            }, 100);
            existing.addEventListener('error', () => {
                clearInterval(checkReady);
                reject(new Error('فشل تحميل محرك الـ PDF'));
            });
            return;
        }
        const script = document.createElement('script');
        script.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js';
        script.onload = () => resolve(window.html2pdf);
        script.onerror = () => reject(new Error('فشل تحميل محرك الـ PDF من الإنترنت'));
        document.head.appendChild(script);
    });
}


/**
 * رسم العنصر بمحرك المتصفح نفسه (SVG foreignObject) بدل html2canvas،
 * عشان الكتابة العربي (المسافات وترتيب الحروف) تطلع سليمة في الـ PDF.
 * بيرجع Blob لملف PDF، وبيرمي خطأ لو المتصفح مش بيدعم (وساعتها بنرجع للطريقة القديمة).
 */
async function renderElementToPdfBlob(html2pdf, root) {
    const W = Math.ceil(root.getBoundingClientRect().width);
    const H = Math.ceil(root.scrollHeight);
    if (!W || !H) throw new Error('empty element');

    // نسخة بكل الـ computed styles متحطة inline (الـ SVG مش بياخد ستايلات الصفحة)
    const clone = root.cloneNode(true);
    const srcNodes = [root, ...root.querySelectorAll('*')];
    const dstNodes = [clone, ...clone.querySelectorAll('*')];
    for (let i = 0; i < srcNodes.length; i++) {
        const src = srcNodes[i];
        const dst = dstNodes[i];
        if (!(src instanceof HTMLElement) || !(dst instanceof HTMLElement)) continue;
        const cs = window.getComputedStyle(src);
        let css = '';
        for (let k = 0; k < cs.length; k++) {
            const prop = cs[k];
            css += `${prop}:${cs.getPropertyValue(prop)};`;
        }
        dst.setAttribute('style', css);
        if (dst.classList.contains('multi-print-page')) { dst.style.boxShadow = 'none'; dst.style.border = 'none'; }
    }
    clone.style.position = 'static';
    clone.style.margin = '0';
    clone.style.width = W + 'px';
    clone.style.height = H + 'px';
    clone.style.background = '#fff';

    const xhtml = new XMLSerializer().serializeToString(clone);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><foreignObject x="0" y="0" width="${W}" height="${H}">${xhtml}</foreignObject></svg>`;
    const img = new Image();
    img.decoding = 'sync';
    await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () => reject(new Error('svg render failed'));
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });

    const SCALE = 2;
    const full = document.createElement('canvas');
    full.width = W * SCALE;
    full.height = H * SCALE;
    const fctx = full.getContext('2d');
    fctx.fillStyle = '#fff';
    fctx.fillRect(0, 0, full.width, full.height);
    fctx.drawImage(img, 0, 0, full.width, full.height);

    // أماكن فواصل الصفحات (بالنسبة للعنصر)
    const rootTop = root.getBoundingClientRect().top;
    const rootRect = root.getBoundingClientRect();

    // سطر رابط الموقع في التذييل: بنقيس مكانه عشان نحط فوقه «رابط قابل للضغط»
    // (الـ PDF هنا صورة، فاللينك بيتضاف كـ annotation مستطيل فوق الصورة)
    // بنقيس حدود النص نفسه (مش عرض السطر كله) عشان المستطيل يبقى على الكلمة بالظبط
    const boxOf = (el) => {
        let r = null;
        try {
            const range = document.createRange();
            range.selectNodeContents(el);
            const rr = range.getBoundingClientRect();
            if (rr && rr.width > 4 && rr.height > 2) r = rr;
        } catch (e) { /* ignore */ }
        if (!r) r = el.getBoundingClientRect();
        // هامش صغير حوالين النص عشان الحروف اللي فوق وتحت السطر تدخل جوه المستطيل
        return {
            top: r.top - rootTop - 1,
            bottom: r.bottom - rootTop + 2,
            left: r.left - rootRect.left - 2,
            right: r.right - rootRect.left + 2,
        };
    };
    const siteBoxes = [...root.querySelectorAll('.ps-site')].map(boxOf).filter(b => b.bottom > b.top);
    const rel = (el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top - rootTop, bottom: r.bottom - rootTop };
    };
    const forced = [...root.querySelectorAll('.page-break-before')].map(e => rel(e).top).filter(t => t > 5).sort((a, b) => a - b);
    const avoid = [...root.querySelectorAll('.pdf-sheet')].map(rel);

    const MARGIN_MM = 10;
    const contentMM = 210 - MARGIN_MM * 2;
    const pageHMM = 297 - MARGIN_MM * 2;
    const pxPerMM = W / contentMM;
    const pageHPx = pageHMM * pxPerMM;

    const slices = [];
    let start = 0;
    while (start < H - 1) {
        let end = Math.min(start + pageHPx, H);
        const nextForced = forced.find(t => t > start + 1);
        if (nextForced !== undefined && nextForced <= end + 0.5) {
            end = nextForced;
        } else if (end < H) {
            const straddle = avoid.find(a => a.top > start + 1 && a.top < end && a.bottom > end);
            if (straddle) end = straddle.top;
        }
        if (end <= start + 1) end = Math.min(start + pageHPx, H);
        slices.push([start, end]);
        start = end;
    }

    // أول صفحة بنجيب منها كلاس jsPDF من html2pdf نفسه
    const probe = await html2pdf().set({ jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' } })
        .from(document.createElement('canvas'), 'canvas').toPdf().get('pdf');
    const pdf = probe;
    if (typeof pdf.addImage !== 'function') throw new Error('jsPDF not available');

    slices.forEach(([y0, y1], idx) => {
        const h = Math.max(1, Math.round((y1 - y0) * SCALE));
        const part = document.createElement('canvas');
        part.width = full.width;
        part.height = h;
        const pctx = part.getContext('2d');
        pctx.fillStyle = '#fff';
        pctx.fillRect(0, 0, part.width, part.height);
        pctx.drawImage(full, 0, Math.round(y0 * SCALE), full.width, h, 0, 0, full.width, h);
        if (idx > 0) pdf.addPage();
        const hMM = (y1 - y0) / pxPerMM;
        pdf.addImage(part.toDataURL('image/jpeg', 0.95), 'JPEG', MARGIN_MM, MARGIN_MM, contentMM, hMM);

        // رابط الموقع: annotation فوق سطر التذييل في الصفحة اللي السطر وقع فيها
        if (siteBoxes.length && typeof pdf.link === 'function') {
            siteBoxes.forEach((box) => {
                const mid = (box.top + box.bottom) / 2;
                if (mid < y0 || mid >= y1) return;
                try {
                    const x = MARGIN_MM + box.left / pxPerMM;
                    const y = MARGIN_MM + (box.top - y0) / pxPerMM;
                    const w = Math.max(8, (box.right - box.left) / pxPerMM);
                    const h = Math.max(3, (box.bottom - box.top) / pxPerMM);
                    pdf.link(x, y, w, h, { url: SITE_URL });
                } catch (linkErr) {
                    console.warn('[pdfShare] link annotation skipped:', linkErr);
                }
            });
        }
    });
    return pdf.output('blob');
}

export async function shareInvoicePdf({
    element,
    customerName,
    phoneNumber,
    serialNumber,
    workshopName,
    fileNamePrefix,
    shareTitle: shareTitleOverride,
    shareText: shareTextOverride,
    fallbackNote
}) {
    if (!element) {
        throw new Error('عنصر الفاتورة غير موجود');
    }

    const html2pdf = await loadHtml2Pdf();
    if (!html2pdf) {
        throw new Error('محرك إنشاء ملفات الـ PDF غير متاح حالياً');
    }

    // Safe ASCII filename (avoid Arabic encoding issues in download)
    const cleanSerial = ((serialNumber || 'INV-1001').replace(/[^A-Za-z0-9._-]/g, '') || 'INV-1001');
    const fileName = `${fileNamePrefix || 'Invoice'}_${cleanSerial}.pdf`;

    // ─────────────────────────────────────────────────────────────
    // الإصلاح: النسخة لازم تتحط جوه الشاشة (top:0, left:0) مش على left:-9999px.
    // html2canvas بيصوّر العنصر بالنسبة لإحداثياته في الصفحة، فلو كان برا الشاشة
    // بيطلع الـ canvas أبيض والـ PDF فاضي (حوالي 3KB).
    // بنخبّيه ورا كل حاجة بـ z-index سالب بدل ما نبعده برا الشاشة.
    // ─────────────────────────────────────────────────────────────
    const clone = element.cloneNode(true);

    // شيل أي كلاسات بتأثر على التخطيط (flex / overflow من .ps-doc)
    clone.removeAttribute('class');
    clone.style.cssText = `
        position: static;
        display: block;
        width: 100%;
        max-width: none;
        height: auto;
        overflow: visible;
        padding: 24px 28px;
        background: #fff;
        color: #111;
        font-family: 'Segoe UI', Tahoma, Arial, sans-serif;
        font-size: 13px;
        line-height: 1.5;
        direction: rtl;
        box-sizing: border-box;
    `;

    // Force 2-column grid on info grid and totals inside clone
    const infoGrid = clone.querySelector('.ps-info-grid');
    if (infoGrid) {
        infoGrid.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:20px;';
    }
    const totalsGrid = clone.querySelector('.ps-totals');
    if (totalsGrid) {
        totalsGrid.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:18px;align-items:start;';
    }

    // Make sure items table is visible
    const itemsTable = clone.querySelector('.ps-items-table');
    if (itemsTable) itemsTable.style.display = 'table';

    // حاوية ثابتة جوه الشاشة، مخفية ورا الصفحة
    const wrapper = document.createElement('div');
    wrapper.style.cssText =
        'position:fixed;top:0;left:0;width:794px;background:#fff;z-index:-1;pointer-events:none;';
    // html2canvas بيشيل المسافات بين الكلمات العربي لو النص بيتقسم كلمة كلمة،
    // فبنمنع التقسيم ده ونثبّت المسافات
    const fixStyle = document.createElement('style');
    fixStyle.textContent = '.pdf-fix, .pdf-fix * { white-space: pre-wrap !important; letter-spacing: normal !important; word-spacing: normal !important; font-kerning: none !important; text-rendering: auto !important; font-variant-ligatures: none !important; }';
    wrapper.appendChild(fixStyle);
    clone.classList.add('pdf-fix');
    wrapper.appendChild(clone);
    document.body.appendChild(wrapper);

    // استنى الخطوط والرسم
    if (document.fonts && document.fonts.ready) {
        try { await document.fonts.ready; } catch { /* ignore */ }
    }
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));

    const opt = {
        margin: [8, 10, 8, 10],
        filename: fileName,
        image: { type: 'jpeg', quality: 0.97 },
        html2canvas: {
            scale: 2,
            useCORS: true,
            logging: false,
            backgroundColor: '#ffffff',
            scrollX: 0,
            scrollY: 0
        },
        pagebreak: { mode: ['css', 'legacy'], avoid: ['.pdf-sheet'] },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
    };

    let pdfBlob;
    try {
        try {
            pdfBlob = await renderElementToPdfBlob(html2pdf, clone);
        } catch (rasterErr) {
            console.warn('[pdfShare] native render failed, using html2canvas:', rasterErr);
            pdfBlob = await html2pdf().set(opt).from(clone).outputPdf('blob');
        }
    } finally {
        if (wrapper.parentNode) document.body.removeChild(wrapper);
    }

    console.log('[pdfShare] pdf size (bytes):', pdfBlob.size);

    const pdfFile = new File([pdfBlob], fileName, { type: 'application/pdf' });

    // Clean phone number for WhatsApp (Egypt format)
    let cleanPhone = (phoneNumber || '').replace(/[^0-9+]/g, '');
    if (cleanPhone.startsWith('0') && !cleanPhone.startsWith('00')) {
        cleanPhone = '20' + cleanPhone.slice(1);
    }
    cleanPhone = cleanPhone.replace(/^\+/, '');

    const shareTitle = shareTitleOverride || `فاتورة ${serialNumber || ''} - ${customerName || 'عميل'}`;
    const shareText = shareTextOverride || `مرفق كشف حساب فاتورة ${serialNumber || ''} (${workshopName || 'النشاط'})`;

    // 1. Try Native Web Share API with files (Android Chrome, iOS Safari)
    if (navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
        try {
            await navigator.share({
                files: [pdfFile],
                title: shareTitle,
                text: shareText
            });
            return { success: true, method: 'native_share' };
        } catch (shareErr) {
            if (shareErr.name === 'AbortError') {
                return { success: false, aborted: true };
            }
            console.warn('Native file share failed, falling back:', shareErr);
        }
    }

    // 2. Fallback: Download + open WhatsApp
    const blobUrl = URL.createObjectURL(pdfBlob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);

    // ملاحظة الفallback: على الكمبيوتر مفيش طريقة نرفق الملف تلقائياً، فبنقول له إن الملف اتحمّل
    const note = fallbackNote || '(تم تحميل ملف الفاتورة PDF على جهازك لمشاركته)';
    const waText = encodeURIComponent(`${shareText}\n${note}`);
    const waUrl = cleanPhone
        ? `https://wa.me/${cleanPhone}?text=${waText}`
        : `https://wa.me/?text=${waText}`;
    window.open(waUrl, '_blank');

    return { success: true, method: 'download_and_whatsapp' };
}