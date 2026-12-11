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
├── supabase/schema.sql     Tables, security policies, triggers, functions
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
2. **SQL Editor → New query** → paste all of `supabase/schema.sql` → **Run**.
3. **Project Settings → API**: copy the **Project URL** and the **anon public** key into `js/auth.js`.
   Never use the `service_role` key in this project.
4. **Authentication → URL Configuration**:
   - **Site URL**: your Vercel URL, e.g. `https://fithaven.vercel.app`
   - **Redirect URLs**: add `https://fithaven.vercel.app/**`
     (and any preview domain you use).
5. **Authentication → Providers → Email**: keep **Confirm email** on (recommended) or turn it off for quicker testing.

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

- **Auth**: Supabase Auth stores passwords (hashed). When someone signs up, a database trigger creates their `profiles` row with the role from the form (`user` or `trainer` only).
- **Login with username**: `auth.js` looks up the email for a username through the `get_email_for_username` function, then signs in.
- **Trainer approval**: new trainers start as `pending`. They can log in, upload a document and see their status, but can't take clients until an admin approves them. Declined trainers are signed out.
- **Security**: Row Level Security in `schema.sql` decides who can read or write each row. For example, users only see their own workouts, trainers only see their linked clients, and only admins can approve trainers or delete accounts. A trigger also stops anyone from changing their own role or status.
- **Limits**: a database trigger enforces a maximum of 3 trainers per user.
- **Documents**: stored in a private `trainer-docs` bucket. Admins view them through short-lived signed links.
- **Chat**: live updates through Supabase Realtime. New workout suggestions also show up instantly.
- **Page guards**: `requireRole()` in `auth.js` redirects visitors who aren't signed in, or who have the wrong role.

## Notes

- Hero image: add `images/fitness-bg.jpg`. If it's missing, a gradient is shown instead.
- Username login reveals whether a username exists, as the old PHP login did. Remove `get_email_for_username` and require email login if you don't want that.
- Report download uses the browser's **Print → Save as PDF**.
