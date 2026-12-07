-- ═══════════════════════════════════════════════════════════════════
--  ⚠️ مش للنزول في النسخة دي — تجهيز بس (v26)
--
-- الهدف: نشيل إيميل المالك من كود الواجهة (public bundle) ونخلي
-- التحقق من «اشتراك مدى الحياة» في الداتا بيز.
--
-- الملف ده بيعمل حاجتين بس:
--   1) جدول vip_users (مقفول بالكامل: مفيش أي policy للقراءة من الواجهة).
--   2) دالة is_lifetime_user() بترد true/false للمستخدم الحالي.
--
-- ومش بيلمس workshop_has_vip_owner() ولا الواجهة. الخطوة الجاية (بعد ما
-- الملف ده يتشغّل ويتأكد إن is_lifetime_user() بترد true لحساب المالك)
-- هي تعديل workshop_has_vip_owner() تقرأ من الجدول، وبعدها نشيل
-- VIP_EMAILS من App.jsx و useGlassStore.js.
-- الترتيب ده مهم: لو الواجهة اتغيرت الأول، حساب المالك ممكن يرجع
-- لاشتراك منتهي.
-- ═══════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS vip_users (
    user_id    UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    note       TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE vip_users ENABLE ROW LEVEL SECURITY;
-- مفيش policies: مفيش قراءة ولا كتابة من الواجهة خالص.

-- المالك الحالي (نفس الإيميل الموجود في الكود) — بيتحوّل لـ user_id
INSERT INTO vip_users (user_id, note)
SELECT id, 'owner lifetime'
  FROM auth.users
 WHERE lower(email) = 'mahmoudhameidshoura@gmail.com'
ON CONFLICT (user_id) DO NOTHING;

CREATE OR REPLACE FUNCTION is_lifetime_user()
RETURNS BOOLEAN AS $$
    SELECT EXISTS (
        SELECT 1 FROM vip_users v WHERE v.user_id = auth.uid()
    );
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

GRANT EXECUTE ON FUNCTION is_lifetime_user() TO authenticated;

-- للتحقق بعد التشغيل (بجلسة حساب المالك):
--   SELECT is_lifetime_user();   -- لازم ترد true
