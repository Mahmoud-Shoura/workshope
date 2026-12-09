-- مفتاح إظهار/إخفاء صفحة تقطيع الخامات (لكل نشاط)
-- ملف اختياري: بيضيف عمود واحد على جدول workshop_settings اللي اتعمل قبل كده.
-- من غير الملف، الموقع شغال عادي والاختيار بيتحفظ على كل جهاز لوحده.
-- مفيش أي بيانات بتتغير أو بتتمسح، ومفيش أي شغل تقطيع محفوظ بيتأثر.

ALTER TABLE workshop_settings
    ADD COLUMN IF NOT EXISTS cutting_enabled BOOLEAN NOT NULL DEFAULT true;

-- الأنشطة اللي موجودة بالفعل: التقطيع بيفضل ظاهر زي ما هو (القيمة الافتراضية true فوق)
-- الأنشطة الجديدة: مقفول افتراضياً
ALTER TABLE workshop_settings
    ALTER COLUMN cutting_enabled SET DEFAULT false;
