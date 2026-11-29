-- =============================================
-- دعوات أعضاء الورشة (Workshop Invitations) - إضافة جديدة فقط
-- ملف إضافي 100%: بيعمل جدول ودالتين جداد بس،
-- ومفيش أي ALTER أو DROP لأي جدول أو سياسة موجودة.
-- شغّله مرة واحدة في Supabase SQL Editor.
-- =============================================
-- بيصلّح مشكلة إن الدعوات كانت بتتحط في workshop_members
-- من غير user_id (وهو NOT NULL) ومفيش حاجة بتربط المدعو بعد ما يسجل.

-- 1. جدول الدعوات
CREATE TABLE IF NOT EXISTS workshop_invitations (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    workshop_id UUID REFERENCES workshops(id) ON DELETE CASCADE NOT NULL,
    email TEXT NOT NULL CHECK (email = lower(email)),
    role TEXT NOT NULL CHECK (role IN ('owner', 'accountant', 'employee')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked')),
    invited_by UUID REFERENCES auth.users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    accepted_at TIMESTAMP WITH TIME ZONE
);

-- ممنوع أكتر من دعوة معلقة لنفس الإيميل في نفس الورشة
CREATE UNIQUE INDEX IF NOT EXISTS idx_workshop_invitations_pending
    ON workshop_invitations(workshop_id, email) WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_workshop_invitations_email ON workshop_invitations(email);

-- 2. دالة مساعدة: إيميل المستخدم الحالي (lowercase)
CREATE OR REPLACE FUNCTION get_my_email()
RETURNS TEXT AS $$
    SELECT lower(email) FROM auth.users WHERE id = auth.uid();
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

-- 3. دالة قبول الدعوات: المستخدم بيناديها بعد تسجيل الدخول
-- بتدور على الدعوات المعلقة المطابقة لإيميله، تضيفه لـ workshop_members
-- بنفس الدور المدعو به، وتعلّم الدعوة مقبولة. بترجع عدد الدعوات المقبولة.
CREATE OR REPLACE FUNCTION accept_my_invitations()
RETURNS INTEGER AS $$
DECLARE
    my_email TEXT;
    inv RECORD;
    accepted_count INTEGER := 0;
BEGIN
    SELECT lower(email) INTO my_email FROM auth.users WHERE id = auth.uid();
    IF my_email IS NULL THEN
        RETURN 0;
    END IF;

    FOR inv IN
        SELECT * FROM workshop_invitations
        WHERE email = my_email AND status = 'pending'
    LOOP
        INSERT INTO workshop_members (workshop_id, user_id, role, invited_email)
        VALUES (inv.workshop_id, auth.uid(), inv.role, inv.email)
        ON CONFLICT (workshop_id, user_id) DO NOTHING;

        UPDATE workshop_invitations
        SET status = 'accepted', accepted_at = now()
        WHERE id = inv.id;

        accepted_count := accepted_count + 1;
    END LOOP;

    RETURN accepted_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 4. تفعيل RLS
ALTER TABLE workshop_invitations ENABLE ROW LEVEL SECURITY;

-- 5. السياسات:
-- صاحب الورشة يشوف ويضيف ويعدّل (يلغي) دعوات ورشته
-- والمدعو يشوف بس الدعوات المطابقة لإيميله
CREATE POLICY "Owners can view their workshop invitations and invitees see their own" ON workshop_invitations
    FOR SELECT USING (
        get_user_role(workshop_id) = 'owner'
        OR email = get_my_email()
    );

CREATE POLICY "Owners can create invitations" ON workshop_invitations
    FOR INSERT WITH CHECK (get_user_role(workshop_id) = 'owner');

CREATE POLICY "Owners can update invitations (revoke)" ON workshop_invitations
    FOR UPDATE USING (get_user_role(workshop_id) = 'owner');
