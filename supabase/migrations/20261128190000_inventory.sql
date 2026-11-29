-- =============================================
-- المخزون (Inventory) - إضافة جديدة فقط
-- ملف إضافي 100%: بيعمل CREATE TABLE لجداول جديدة بس،
-- ومفيش أي ALTER أو DROP لأي جدول موجود.
-- شغّله مرة واحدة في Supabase SQL Editor.
-- =============================================

-- 1. جدول أصناف المخزون
CREATE TABLE IF NOT EXISTS inventory_items (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    workshop_id UUID REFERENCES workshops(id) ON DELETE CASCADE NOT NULL,
    name TEXT NOT NULL,
    unit TEXT NOT NULL CHECK (unit IN ('sheet', 'metre', 'm2', 'piece', 'kg', 'box')),
    quantity NUMERIC NOT NULL DEFAULT 0,
    min_quantity NUMERIC NOT NULL DEFAULT 0,
    cost_price NUMERIC NOT NULL DEFAULT 0,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 2. جدول حركات المخزون (وارد / صادر / جرد)
CREATE TABLE IF NOT EXISTS inventory_movements (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    workshop_id UUID REFERENCES workshops(id) ON DELETE CASCADE NOT NULL,
    item_id UUID REFERENCES inventory_items(id) ON DELETE CASCADE NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('in', 'out', 'adjust')),
    quantity NUMERIC NOT NULL,
    reason TEXT,
    order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
    created_by UUID REFERENCES auth.users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- فهارس لتسريع الاستعلامات
CREATE INDEX IF NOT EXISTS idx_inventory_items_workshop ON inventory_items(workshop_id);
CREATE INDEX IF NOT EXISTS idx_inventory_movements_item ON inventory_movements(item_id);
CREATE INDEX IF NOT EXISTS idx_inventory_movements_workshop ON inventory_movements(workshop_id);

-- 3. تفعيل RLS
ALTER TABLE inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_movements ENABLE ROW LEVEL SECURITY;

-- 4. سياسات الأمان - نفس قواعد الجداول الموجودة:
-- كل الأعضاء يشوفوا، وصاحب الورشة والمحاسب بس يضيفوا ويعدلوا ويمسحوا

-- أصناف المخزون
CREATE POLICY "Members can view inventory items" ON inventory_items
    FOR SELECT USING (workshop_id IN (SELECT w_id FROM get_user_workshops()));

CREATE POLICY "Owners and Accountants can insert inventory items" ON inventory_items
    FOR INSERT WITH CHECK (
        workshop_id IN (SELECT w_id FROM get_user_workshops())
        AND get_user_role(workshop_id) IN ('owner', 'accountant')
    );

CREATE POLICY "Owners and Accountants can update inventory items" ON inventory_items
    FOR UPDATE USING (
        workshop_id IN (SELECT w_id FROM get_user_workshops())
        AND get_user_role(workshop_id) IN ('owner', 'accountant')
    );

CREATE POLICY "Owners and Accountants can delete inventory items" ON inventory_items
    FOR DELETE USING (
        workshop_id IN (SELECT w_id FROM get_user_workshops())
        AND get_user_role(workshop_id) IN ('owner', 'accountant')
    );

-- حركات المخزون: عرض لكل الأعضاء، وإضافة لصاحب الورشة والمحاسب فقط
-- (الحركات سجل تاريخي، فمفيهاش تعديل أو مسح)
CREATE POLICY "Members can view inventory movements" ON inventory_movements
    FOR SELECT USING (workshop_id IN (SELECT w_id FROM get_user_workshops()));

CREATE POLICY "Owners and Accountants can insert inventory movements" ON inventory_movements
    FOR INSERT WITH CHECK (
        workshop_id IN (SELECT w_id FROM get_user_workshops())
        AND get_user_role(workshop_id) IN ('owner', 'accountant')
    );
