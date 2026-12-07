-- ═══════════════════════════════════════════════════════════════════
-- (اختياري) قفل ثقب الـ API: منع دعوة زيادة على الخطة الأسبوعية
--
-- التطبيق نفسه بقى بيمنع صاحب النشاط من إرسال دعوة زيادة على الخطة
-- الأسبوعية (2 موظفين). الملف ده بيقفل نفس الباب على مستوى قاعدة البيانات،
-- عشان محدش يقدر يدخل دعوة بالـ API مباشرة.
--
-- آمن على الموجود: مفيش أي حذف أو تعديل على أعضاء أو دعوات موجودة،
-- والتريجر شغال على الإدخال الجديد بس (BEFORE INSERT).
-- لو النشاط ملوش اشتراك مسجل، التريجر بيسيب الدعوة تعدي عادي.
-- ═══════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION enforce_weekly_member_limit()
RETURNS TRIGGER AS $$
DECLARE
    v_plan      TEXT;
    v_employees INTEGER;
    v_pending   INTEGER;
BEGIN
    SELECT plan_id INTO v_plan
      FROM subscriptions
     WHERE workshop_id = NEW.workshop_id
       AND status IN ('active', 'trial')
     ORDER BY created_at DESC
     LIMIT 1;

    -- الخطة مش أسبوعية (أو مفيش اشتراك): مفيش حد
    IF v_plan IS DISTINCT FROM 'weekly' THEN
        RETURN NEW;
    END IF;

    SELECT count(*) INTO v_employees
      FROM workshop_members
     WHERE workshop_id = NEW.workshop_id
       AND role <> 'owner';

    SELECT count(*) INTO v_pending
      FROM workshop_invitations
     WHERE workshop_id = NEW.workshop_id
       AND status = 'pending';

    IF v_employees + v_pending >= 2 THEN
        RAISE EXCEPTION 'الخطة الأسبوعية بتسمح بـ 2 موظفين. ارقّ للخطة الشهرية عشان تضيف أكتر.'
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_weekly_member_limit ON workshop_invitations;

CREATE TRIGGER trg_weekly_member_limit
    BEFORE INSERT ON workshop_invitations
    FOR EACH ROW
    EXECUTE FUNCTION enforce_weekly_member_limit();
