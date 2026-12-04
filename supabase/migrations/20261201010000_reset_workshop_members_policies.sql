-- =============================================
-- إصلاح نهائي لخطأ: infinite recursion detected in policy for relation "workshop_members"
-- مش بيمسح ولا يعدّل أي صف بيانات. بيغيّر سياسات (RLS) جدول workshop_members بس.
--
-- اللي بيعمله بالظبط:
--  1) يعمل دالتين مساعدتين جداد (SECURITY DEFINER عشان يقروا الجدول من غير ما يدخلوا في السياسات):
--       wm_is_member(workshop_id)  = المستخدم الحالي عضو في النشاط
--       wm_is_owner(workshop_id)   = المستخدم الحالي مالك النشاط
--  2) يمسح "كل" السياسات الموجودة حالياً على workshop_members مهما كان اسمها.
--  3) يعيد إنشاء 4 سياسات بس، من غير أي قراءة للجدول من جوه نفسه:
--       SELECT : صفك أنت، أو أي صف في نشاط أنت عضو فيه
--       INSERT : المالك بس
--       UPDATE : المالك بس
--       DELETE : المالك بس، ومش صف المالك (عشان محدش يمسح المالك بالغلط)
--  السياسات على الجداول التانية ما بتتمسحش. (الاستعلام الاختياري في الآخر بيعرض اللي بيقرا workshop_members.)
-- شغّله كله مرة واحدة في Supabase SQL Editor (Run).
-- =============================================

BEGIN;

CREATE OR REPLACE FUNCTION wm_is_member(w_id UUID)
RETURNS BOOLEAN AS $$
    SELECT EXISTS (SELECT 1 FROM workshop_members WHERE workshop_id = w_id AND user_id = auth.uid());
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION wm_is_owner(w_id UUID)
RETURNS BOOLEAN AS $$
    SELECT EXISTS (SELECT 1 FROM workshop_members WHERE workshop_id = w_id AND user_id = auth.uid() AND role = 'owner');
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

GRANT EXECUTE ON FUNCTION wm_is_member(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION wm_is_owner(UUID) TO authenticated;

DO $$
DECLARE pol RECORD;
BEGIN
    FOR pol IN
        SELECT policyname FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'workshop_members'
    LOOP
        EXECUTE format('DROP POLICY %I ON public.workshop_members', pol.policyname);
        RAISE NOTICE 'dropped policy: %', pol.policyname;
    END LOOP;
END $$;

ALTER TABLE workshop_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "wm_select" ON workshop_members
    FOR SELECT USING (user_id = auth.uid() OR wm_is_member(workshop_id));

CREATE POLICY "wm_insert_owner" ON workshop_members
    FOR INSERT WITH CHECK (wm_is_owner(workshop_id));

CREATE POLICY "wm_update_owner" ON workshop_members
    FOR UPDATE USING (wm_is_owner(workshop_id)) WITH CHECK (wm_is_owner(workshop_id));

CREATE POLICY "wm_delete_owner" ON workshop_members
    FOR DELETE USING (wm_is_owner(workshop_id) AND role <> 'owner');

COMMIT;

-- للتأكد (شغّله بعد كده، اختياري):
-- 1) لازم يرجّع 4 صفوف بس: wm_select, wm_insert_owner, wm_update_owner, wm_delete_owner
--    SELECT policyname, cmd FROM pg_policies WHERE schemaname='public' AND tablename='workshop_members';
-- 2) سياسات جداول تانية بتقرا workshop_members (آمنة بعد الإصلاح، للعلم بس):
--    SELECT tablename, policyname FROM pg_policies WHERE schemaname='public' AND tablename <> 'workshop_members' AND (qual ILIKE '%workshop_members%' OR with_check ILIKE '%workshop_members%');
