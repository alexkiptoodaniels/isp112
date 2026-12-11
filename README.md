# Fithaven

Static fitness-tracking site: plain HTML pages, one external stylesheet, external JavaScript modules, **Supabase** for auth + database + file storage, hosted on **Vercel**. No PHP, no MySQL, no local server.

## Project structure

```
fithaven/
├── index.html              Home (hero, features, testimonials)
├── login.html              Login with username or email
├── signup-user.html        User sign up
├── signup-trainer.html     Trainer sign up (+ qualification document)
├── forgot-password.html    Request reset email
├── reset-password.html     Set new password from email link
├── first-login-reset.html  Required initial password change
├── user-dashboard.html     Workouts, suggestions, goals, trainers, chat
├── user-profile.html       Weight / height / age / goal + BMI
├── trainer-dashboard.html  Clients, chat, goals, workout suggestions
├── trainer-profile.html    Trainer details, rates, stats
├── admin-dashboard.html    Approve/decline trainers, delete accounts
├── report.html             Admin analytics (print / save as PDF)
├── 404.html
├── css/style.css           The only stylesheet
├── js/
│   ├── auth.js             Supabase client, settings + auth helpers
│   └── app.js              Theme, shared UI + all page behavior
├── images/                 Optional: add fitness-bg.jpg for the hero
├── supabase/schema.sql     Tables, security policies, triggers, database functions
├── supabase/functions/     Protected admin account and password setup
└── vercel.json             Clean URLs + security headers
```

No HTML file contains a `<style>` block, `style="…"` attribute, inline `<script>` or `onclick=` handler.

## Old PHP → new file map

| Old PHP | New |
|---|---|
| `install.php`, `all.sql`, `db_connect.php` | `supabase/schema.sql`, Supabase settings in `js/auth.js` |
| `login.php`, `logout.php` | `login.html`, `signOut()` in `auth.js` |
| `signup.php`, `signup_user.php` | `signup-user.html` |
| `signup_trainer.php` | `signup-trainer.html` |
| `forgot_password.php`, `reset_password.php` | `forgot-password.html`, `reset-password.html` |
| `user_dashboard.php`, `dashboard.php`, `goals.php`, `save_goal.php`, `complete_goal.php`, `delete_goal.php`, `add_workout.php`, `edit_workout.php`, `delete_workout.php`, `view_workouts.php`, `select_trainer.php`, `view_suggestions.php` | `user-dashboard.html` |
| `user_profile.php` | `user-profile.html` |
| `trainer_dashboard.php`, `suggest_workout.php`, `view_user_workouts.php` | `trainer-dashboard.html` |
| `trainer_profile.php`, `update_trainer.php` | `trainer-profile.html` |
| `admin_dashboard.php`, `approve_user.php`, `disapprove_user.php`, `delete.php` | `admin-dashboard.html` |
| `report.php` | `report.html` |

## 1. Set up Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. In **SQL Editor → New query**, run the complete SQL script described in [Database SQL for the app](#database-sql-for-the-app). Re-run the updated schema before deploying these changes; it adds the first-login password flag and blocks account data access until the new password is set.
3. **Project Settings → API**: copy the **Project URL** and the **publishable key** (or legacy anon key) into `js/auth.js`.
   Never use the `service_role` key in this project.
4. **Authentication → URL Configuration**:
   - **Site URL**: your Vercel URL, e.g. `https://fithaven.vercel.app`
   - **Redirect URLs**: add `https://fithaven.vercel.app/**`
     (and any preview domain you use).
5. **Authentication → Providers → Email**: keep **Confirm email** on (recommended) or turn it off for quicker testing.
6. Create and confirm the first auth user from **Authentication → Users → Add user**, then promote that profile to admin (instructions below). Keep **Allow new users to sign up** turned off in **Authentication → Settings → User Signups**. Existing sign-up pages stay in the project for later but redirect to login.

### Database SQL for the app

You do **not** need to create tables one at a time or add separate storage tables. The complete SQL for the app is in [`supabase/schema.sql`](./supabase/schema.sql). In the Supabase Dashboard:

1. Open **SQL Editor → New query**.
2. Copy the **entire contents** of `supabase/schema.sql` into the query editor.
3. Click **Run** and confirm it completes without errors.

That script creates or configures all database objects the app uses:

- Tables: `profiles` (account details and roles), `workouts`, `goals`, `requests` (user/trainer links), `suggested_workouts`, `accepted_suggestions`, `testimonials`, and `messages`.
- Auth/profile triggers, username lookup and validation functions, admin reporting/deletion functions, indexes, and row-level security policies.
- The private `trainer-docs` Supabase Storage bucket and its access policies.
- Realtime publication for chat and workout suggestions.
- `profiles.must_change_password`, which prevents admin-created accounts from accessing app data until they set a new password.

When updating an existing project, run the **whole current `schema.sql`** again; it uses `IF NOT EXISTS` and replaces the app's policies/functions as needed. Back up important data first, and do not manually delete the tables. Existing accounts keep `must_change_password = false`; only accounts created through the admin flow are required to change it.

To confirm the tables exist after running the script, this optional read-only query lists them:

```sql
select table_name
from information_schema.tables
where table_schema = 'public'
  and table_name in (
    'profiles',
    'workouts',
    'goals',
    'requests',
    'suggested_workouts',
    'accepted_suggestions',
    'testimonials',
    'messages'
  )
order by table_name;
```

### Admin-created accounts

The admin dashboard creates users and trainers through the Supabase Edge Function in `supabase/functions/admin-create-user`. The function checks the caller's signed-in profile for the `admin` role before using Supabase's server-only secret key. A username and initial password are required; email is optional. Accounts created by an admin must change that password through `first-login-reset.html` before using the site.

1. Install and log in to the [Supabase CLI](https://supabase.com/docs/guides/cli).
2. From the project root, run `supabase init` if this project has not been initialized with the CLI, then link it to your project:

   ```sh
   supabase link --project-ref YOUR_PROJECT_REF
   ```

3. Deploy both functions:

   ```sh
   supabase functions deploy admin-create-user
   supabase functions deploy complete-first-login-reset
   ```

Supabase automatically provides the project URL and publishable/secret key sets to Edge Functions. Never put the secret key in `js/` or any browser-visible file. Admins set an initial password when creating an account and must give it to the account owner securely. If no email is provided, an internal non-deliverable address is used; those accounts must log in with their username and cannot use email password recovery until they have a real email address. Trainer accounts start pending approval and, after the forced password change, are routed to the trainer dashboard.

### Make yourself an admin

Sign up normally on the site, then run this in the SQL Editor:

```sql
update public.profiles set role = 'admin', status = 'approved'
where email = 'you@example.com';
```

Nobody can choose the admin role from the website. The old shared "secret password" is gone.

## 2. Deploy to Vercel

1. Push the `fithaven` folder to a GitHub repo.
2. In Vercel, select **Add New → Project** and import the repo.
3. Framework preset: **Other**. Leave Build Command and Output Directory empty. Root directory: the folder with `index.html`.
4. Select **Deploy**.

Pages are served without `.html` (`/login`, `/user-dashboard`, …) because of `cleanUrls` in `vercel.json`.

Or with the CLI: `npm i -g vercel` then `vercel --prod` inside the folder.

## How it works

- **Auth**: Supabase Auth stores passwords (hashed). The database trigger creates a `profiles` row. Public registration is disabled; admins create user/trainer accounts through the protected Edge Function.
- **Login with username**: `auth.js` looks up the email for a username through the `get_email_for_username` function, then signs in.
- **Trainer approval**: new trainers start as `pending`. They can log in, upload a document and see their status, but can't take clients until an admin approves them. Declined trainers are signed out.
- **Security**: Row Level Security in `schema.sql` decides who can read or write each row. For example, users only see their own workouts, trainers only see their linked clients, and only admins can approve trainers or delete accounts. Admin-created accounts cannot access protected data until they set a new password; a trigger prevents users from clearing that requirement themselves.
- **Limits**: a database trigger enforces a maximum of 3 trainers per user.
- **Documents**: stored in a private `trainer-docs` bucket. Admins view them through short-lived signed links.
- **Chat**: live updates through Supabase Realtime. New workout suggestions also show up instantly.
- **Page guards**: `requireRole()` in `auth.js` redirects visitors who aren't signed in, or who have the wrong role.

## Notes

- Hero image: add `images/fitness-bg.jpg`. If it's missing, a gradient is shown instead.
- Username login reveals whether a username exists, as the old PHP login did. Remove `get_email_for_username` and require email login if you don't want that.
- Report download uses the browser's **Print → Save as PDF**.
