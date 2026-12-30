# GitHub sign-in and favorite sync

No Supabase project is required for guest mode. To enable sign-in, use a Supabase project you administer.

## 1. Create the watchlist

Run this SQL once in a new project. If a watchlist already exists, review its columns, unique constraint, grants and existing policies before applying changes. Existing permissive policies can broaden access. Keep any existing rows.

```sql
create table public.watchlist (
  user_id uuid not null references auth.users(id) on delete cascade,
  coin_id text not null check (char_length(coin_id) between 1 and 125),
  created_at timestamptz not null default now(),
  primary key (user_id, coin_id)
);

alter table public.watchlist enable row level security;
revoke all on public.watchlist from anon, authenticated;
grant select, insert, delete on public.watchlist to authenticated;

create policy "Read own favorites" on public.watchlist
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Add own favorites" on public.watchlist
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Remove own favorites" on public.watchlist
  for delete to authenticated
  using ((select auth.uid()) = user_id);
```

The composite key lets the app ignore duplicate inserts. The app only selects, inserts and deletes rows. See [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security).

## 2. Connect GitHub

1. Open the GitHub provider in Supabase Authentication. Copy the provider callback URL displayed there. For a hosted project the pattern is `https://<project-ref>.supabase.co/auth/v1/callback`.
2. Register a GitHub OAuth App with that URL as its **Authorization callback URL**. Use `https://algoterminal.vercel.app` as the homepage for the public site.
3. Configure the GitHub OAuth client ID and secret inside the Supabase provider settings and enable GitHub. Keep the provider secret in Supabase.
4. In the Supabase Authentication URL configuration, set the production Site URL to `https://algoterminal.vercel.app`. Add each app callback below to the redirect allow list. Use the exact origin you visit locally.

| Environment | Redirect URL |
| --- | --- |
| Local | `http://localhost:3000/auth/callback` |
| Local loopback | `http://127.0.0.1:3000/auth/callback` |
| Production | `https://algoterminal.vercel.app/auth/callback` |

GitHub returns to Supabase. Supabase redirects to the app's `/auth/callback` route, which exchanges the code for a session and returns to the market screen.

See [GitHub provider setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-github) and [redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls).

## 3. Configure the application

Use the variable names in [the empty template](../.env.example) in an ignored local environment file or the hosting provider's environment settings.

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public client key for the project |

Both variables are browser-visible. Never place a service role key, provider secret or exchange credential in them. Restart the dev server or rebuild after changing public settings.

## 4. Verify sync

1. As a guest, star a coin, reload and confirm the favorite remains.
2. Sign in with GitHub. Existing remote favorites should appear alongside guest selections. A successful merge clears the local guest list.
3. Add and remove favorites, then reload. Failed writes leave the previous selection in place. If the initial sync fails, retry from the banner or sign out to use guest mode.
4. Sign out and check that account favorites are no longer displayed. Use a separate test account to verify that each user sees their own rows.
