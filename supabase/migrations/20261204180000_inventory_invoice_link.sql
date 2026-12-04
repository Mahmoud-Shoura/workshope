-- =============================================
-- ربط المخزون بالفواتير - إضافة أعمدة فقط
-- ملف آمن 100% على البيانات الموجودة:
-- كل الأعمدة الجديدة NULL وبتتضاف بـ IF NOT EXISTS،
-- مفيش أي تعديل أو مسح لأي بيانات قديمة، ومفيش تغيير في الصلاحيات.
-- شغّله مرة واحدة في Supabase SQL Editor.
-- =============================================

-- 1. مقاس الخامة/اللوح بالسنتيمتر (اختياري)
--    لو موجود، الفواتير بتخصم بالمساحة وتتحول لعدد خامات.
ALTER TABLE inventory_items
    ADD COLUMN IF NOT EXISTS sheet_length NUMERIC,
    ADD COLUMN IF NOT EXISTS sheet_width NUMERIC;

-- 2. الصنف المرتبط في الفاتورة (اختياري)
--    لو مربوط، أي بند في فاتورة بنفس الصنف بيتخصم من المخزون تلقائيًا.
ALTER TABLE inventory_items
    ADD COLUMN IF NOT EXISTS glass_type_id UUID REFERENCES glass_types(id) ON DELETE SET NULL;

-- 3. فهرس للبحث السريع وقت حفظ الفاتورة
CREATE INDEX IF NOT EXISTS idx_inventory_items_glass_type
    ON inventory_items(glass_type_id);

-- ملاحظة: حركات المخزون فيها عمود order_id من الأول،
-- فبنستخدمه عشان نعرف أي فاتورة خصمت إيه.
