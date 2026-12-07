-- إعدادات الملخص الدوري لكل نشاط (أسبوعي / شهري)
-- ملف بيضيف جدول جديد فاضي بس، ومبيقربش من أي بيانات موجودة.
-- الموقع بيشتغل من غيره كمان: الاختيار بيتحفظ على الجهاز، وبعد تشغيل الملف بيتحفظ لكل الأجهزة.

CREATE TABLE IF NOT EXISTS workshop_settings (
    workshop_id UUID REFERENCES workshops(id) ON DELETE CASCADE PRIMARY KEY,
    summary_period TEXT DEFAULT 'weekly',
    updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE workshop_settings ENABLE ROW LEVEL SECURITY;

-- كل أعضاء النشاط يقدروا يقرأوا الإعدادات
DROP POLICY IF EXISTS "Members can view workshop settings" ON workshop_settings;
CREATE POLICY "Members can view workshop settings" ON workshop_settings
    FOR SELECT USING (workshop_id IN (SELECT w_id FROM get_user_workshops()));

-- المالك والمحاسب بس هما اللي يعدلوا
DROP POLICY IF EXISTS "Owners and Accountants can manage workshop settings" ON workshop_settings;
CREATE POLICY "Owners and Accountants can manage workshop settings" ON workshop_settings
    FOR ALL USING (
        workshop_id IN (SELECT w_id FROM get_user_workshops())
        AND get_user_role(workshop_id) IN ('owner', 'accountant')
    );
