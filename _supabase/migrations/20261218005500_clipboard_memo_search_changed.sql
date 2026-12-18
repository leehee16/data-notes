-- Use the same owner-private, empty clipboard wake-up signal as original entries.
-- A revision-only update is not a search-result change. Memo removal does change
-- search results, including when privileged cleanup removes an archived memo.
create trigger clipboard_item_memos_change_insert_delete
after insert or delete on public.clipboard_item_memos
for each row execute function public.signal_clipboard_item_change();

create trigger clipboard_item_memos_change_update
after update of memo on public.clipboard_item_memos
for each row
when (old.memo is distinct from new.memo)
execute function public.signal_clipboard_item_change();
