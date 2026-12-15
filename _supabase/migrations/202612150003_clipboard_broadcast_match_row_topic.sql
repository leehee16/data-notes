alter policy clipboard_owner_read_broadcast on realtime.messages
using (
  extension = 'broadcast'
  and private
  and topic = (select realtime.topic())
  and (select realtime.topic()) = ('clipboard:' || (select auth.uid())::text)
  and (((select auth.jwt()) -> 'app_metadata') -> 'blog_admin') = 'true'::jsonb
);
