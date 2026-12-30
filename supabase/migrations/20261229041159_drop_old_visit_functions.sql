drop function blog.visitor_report(integer);
drop function blog.visitor_list(integer);
drop function blog.workspace_report(integer);
drop function blog.workspace_views(integer);
drop function blog.visit_report(integer, boolean);
drop function blog.visit_list(integer, boolean);
notify pgrst, 'reload schema';
