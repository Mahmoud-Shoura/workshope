-- =============================================
-- إصلاحين (ما بيمسحش ولا بيعدّل أي بيانات):
-- 1) خطأ "infinite recursion detected in policy for relation workshop_members"
--    عند إزالة عضو: سياسة المالك كانت بتقرا workshop_members من جوه نفسها.
--    بنستبدلها بنفس الصلاحية بس عن طريق الدالة get_user_role (SECURITY DEFINER).
-- 2) العضو يشتغل على اشتراك صاحب النشاط: دالة بتقول لو صاحب النشاط VIP.
-- شغّله مرة واحدة في Supabase SQL Editor.
-- =============================================

DROP POLICY IF EXISTS "Owners can invite/manage members" ON workshop_members;

CREATE POLICY "Owners can invite/manage members" ON workshop_members
    FOR ALL
    USING (get_user_role(workshop_id) = 'owner')
    WITH CHECK (get_user_role(workshop_id) = 'owner');

CREATE OR REPLACE FUNCTION workshop_has_vip_owner(w_id UUID)
RETURNS BOOLEAN AS $$
    SELECT EXISTS (
        SELECT 1
        FROM workshop_members me
        JOIN workshop_members o ON o.workshop_id = me.workshop_id AND o.role = 'owner'
        JOIN auth.users u ON u.id = o.user_id
        WHERE me.workshop_id = w_id
          AND me.user_id = auth.uid()
          AND lower(u.email) IN ('mahmoudhameidshoura@gmail.com')
    );
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

GRANT EXECUTE ON FUNCTION workshop_has_vip_owner(UUID) TO authenticated;
