# Publication checks

The same JavaScript validator rejects incomplete new data posts in the Markdown
check and in the admin publish form. Normal notes are published with an explicit
`kind: note` (or `essay` / `memo`); missing and unknown kinds default to `data`.
Data posts require a real `data_as_of: YYYY-MM-DD` and one or more nonempty
`sources` entries. Published paths grandfathered when the rule was introduced
are named explicitly; neither filename dates nor front-matter flags exempt new
files. The public read path does not run this validator.

Run locally:

```sh
npm ci
npm run check:posts
node --test scripts/publication-check.test.mjs
```

The admin form is for the **isolated preview publishing project**, not production.
Deploy the matching application preview first, then apply
`20261218103000_preview_publication_check.sql` to that same separate Supabase
project only. Keep the existing `BLOG_PREVIEW_PUBLISH` target check. The form checks
for the new database capability before adding fields or calling its replacement RPC;
if that migration has not been installed the original form still works. Do not run
the migration in an environment still using the old publishing UI. The migration
replaces authenticated access to the old RPC in the preview database.

The metadata fields describe the publication, not the saved draft text. They are
committed atomically along with the saved draft revision; old published rows remain
readable and may be re-published before adding metadata. Reopening a publication
loads its recorded metadata. The RPC locks the owner’s exact non-trashed draft
revision and confirms required fields independently so direct calls cannot omit
them. The RPC returns shared validation codes; the app renders the same labels and
messages used by CI.
