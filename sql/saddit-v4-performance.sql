begin;
alter policy own_post_likes on public.post_likes using (user_id=(select auth.uid()));
alter policy own_comment_likes on public.comment_likes using (user_id=(select auth.uid()));
alter policy private_messages on public.messages using ((select auth.uid())=sender_id or (select auth.uid())=recipient_id);
commit;
