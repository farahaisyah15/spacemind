# SpaceMind — Your Mind, Organised.

A lightweight personal knowledge app (notes, ideas, projects, bookmarks, learning) built with plain HTML, CSS and JavaScript modules. It stores data in your existing Supabase project and can be added to a phone's Home Screen.

## 1. Connect your Supabase key (one line)

Open `js/config.js` and paste your existing **publishable key** (Supabase → Project Settings → API):

```js
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_…';
```

The project URL (`https://qpmykpoosopjtycpobis.supabase.co`) and the table (`public.spacemind_state`) are already set. No new project or table is needed.

## 2. Supabase settings to check

**Authentication → URL Configuration**: set **Site URL** to your GitHub Pages address (e.g. `https://yourname.github.io/spacemind/`) and add the same address under **Redirect URLs**. This lets confirmation and password-reset emails send people back to the app.

**Row Level Security**: each user should only be able to see their own row. If your table doesn't have these policies yet, you can add them in the SQL editor. This doesn't change the table or its data:

```sql
alter table public.spacemind_state enable row level security;

create policy "spacemind select own" on public.spacemind_state
  for select using (auth.uid() = user_id);
create policy "spacemind insert own" on public.spacemind_state
  for insert with check (auth.uid() = user_id);
create policy "spacemind update own" on public.spacemind_state
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
```

(If policies with the same purpose already exist, skip this step.)

## 3. Deploy to GitHub Pages

1. Upload the contents of this folder to the root of a GitHub repository (with `index.html` at the top level).
2. In the repo, go to **Settings → Pages**, set Source to **Deploy from a branch**, and pick `main` / `root`.
3. Open the published URL and sign in.

All paths are relative, so the app works from a sub-path like `/spacemind/`.

## 4. Add to Home Screen

- **iPhone (Safari):** Share → *Add to Home Screen*
- **Android (Chrome):** ⋮ → *Add to Home screen* / *Install app*

It opens full-screen with the SpaceMind icon. An internet connection is needed (there is no offline mode, as requested).

## How syncing works

- After sign-in, the user's row in `spacemind_state` is loaded. The app never saves anything until that load succeeds. If loading fails, nothing is written and you get a **Try again** button.
- Changes are saved automatically about 1.2 seconds after you stop typing. The status in the top bar shows **Saving… / Saved / Offline / Sync error**. Failed saves retry on their own, and you can tap the status to retry straight away.
- **Multiple devices:** before each save, the app checks whether another device saved in the meantime. If one did, the two versions are merged item by item (the newer edit of each item wins, and deletions carry over), so devices never wipe each other's work. When you switch back to the app, it pulls in the latest changes.
- **Empty-data guard:** a save that would replace non-empty cloud data with an empty dataset is blocked unless those items were actually deleted.
- A brand-new account doesn't create a row until its first real change.
- `app_data` is a JSON object: `{ version, items[], collections[], deleted{}, settings{}, updatedAt }`.

## Files

```
index.html            app shell + Home Screen meta tags
manifest.json         Web App Manifest
css/styles.css        all styles (desktop + mobile)
assets/icons/         app icons, maskable icon, apple-touch-icon, logo
js/config.js          Supabase URL, publishable key, table name
js/supabase-client.js Supabase JS SDK v2 client (session persistence)
js/auth.js            sign in / sign up / reset / change password
js/sync.js            load, debounced save, merge, status, retry
js/store.js           data model, mutations, search, merge logic
js/editor.js          opens an item (full page) or starts a new one
js/richtext.js        rich-text cleaning and conversion
js/export.js          PDF / Word / Markdown / text export
js/capture.js         Quick Capture
js/app.js             boot, routing, sidebar / tab bar, shortcuts
js/views/item.js      full-page rich-text editor
js/views/*.js         Dashboard, lists, collections & tags, search, settings
```

## Writing and exporting

- Click any item to open it on its own page. It saves automatically as you type.
- The toolbar gives bold, italic, underline, strikethrough, headings, quotes, bullet lists, numbered lists, tick-box checklists, links and dividers. Shortcuts: type `- ` for a bullet list, `1. ` for a numbered list, `[] ` for a checklist, `# ` for a heading.
- **Export** (top right of an item): PDF (opens the print dialog, choose Save as PDF), Word (.doc), Markdown (.md) or plain text (.txt).
- Notes written before this version are kept exactly as they were and turn into rich text only when you edit them.

Keyboard: `/` or `Ctrl/⌘+K` to search, `N` for Quick Capture, `Ctrl/⌘+Enter` to save in the editor.
