// Shared site behavior and page handlers. Supabase auth remains in auth.js.
// Apply the saved theme before loading auth and initializing the page.
(function () {
  var KEY = 'fh-theme';
  var root = document.documentElement;
  var theme = 'dark';

  try {
    theme = localStorage.getItem(KEY) || 'dark';
  } catch (e) { /* storage unavailable */ }
  root.setAttribute('data-theme', theme);

  function label(btn) {
    var isDark = root.getAttribute('data-theme') === 'dark';
    btn.textContent = isDark ? 'Light mode' : 'Dark mode';
    btn.setAttribute('aria-pressed', String(isDark));
  }

  document.addEventListener('DOMContentLoaded', function () {
    var buttons = document.querySelectorAll('[data-theme-toggle]');
    buttons.forEach(function (btn) {
      label(btn);
      btn.addEventListener('click', function () {
        var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        root.setAttribute('data-theme', next);
        try { localStorage.setItem(KEY, next); } catch (e) { /* ignore */ }
        buttons.forEach(label);
      });
    });
  });
})();

import('./auth.js').then((Auth) => {
  const { supabase, requireRole, friendlyError, getTrainerDocumentUrl, sendPasswordReset, getCurrentUser, homeFor, signIn, signOut, redirectIfSignedIn, updatePassword, validatePassword, PASSWORD_RULES, onAuthChange, createAccountByAdmin, completeFirstLoginReset, uploadTrainerDocument, isUsernameAvailable, validateUsername } = Auth;
// Shared DOM helpers used by every page.

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

/**
 * Build an element safely (text is never parsed as HTML).
 * el('a', { class: 'btn', href: '/x', onclick: fn }, 'Label', childNode)
 */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
    else if (key in node && typeof value !== 'string') node[key] = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : String(child));
  }
  return node;
}

function showMessage(target, text, type = 'error') {
  const box = typeof target === 'string' ? $(target) : target;
  if (!box) return;
  box.textContent = text || '';
  box.className = `msg msg-${type}`;
  box.hidden = !text;
  box.setAttribute('role', type === 'error' ? 'alert' : 'status');
}

function clearMessage(target) {
  showMessage(target, '');
}

let toastTimer;
function toast(text, type = 'success') {
  let box = $('#toast');
  if (!box) {
    box = el('div', { id: 'toast', class: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.append(box);
  }
  box.textContent = text;
  box.className = `toast toast-${type} toast-show`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove('toast-show'), 3200);
}

function formatDate(value, withTime = true) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString(undefined, withTime
    ? { dateStyle: 'medium', timeStyle: 'short' }
    : { dateStyle: 'medium' });
}

function displayEmail(email, fallback = '—') {
  return !email || email.endsWith('@noemail.fithaven.invalid') ? fallback : email;
}

function emptyState(text) {
  return el('p', { class: 'empty' }, text);
}

// Disable a button while an async task runs.
async function withBusy(button, task, busyText = 'Please wait…') {
  if (!button) return task();
  const original = button.textContent;
  button.disabled = true;
  button.textContent = busyText;
  try {
    return await task();
  } finally {
    button.disabled = false;
    button.textContent = original;
  }
}

function confirmAction(text) {
  return window.confirm(text);
}

// Tabs: buttons with [data-tab="id"] switch panels with [data-panel="id"].
function initTabs(root = document, storageKey = null, onChange = null) {
  const buttons = $$('[data-tab]', root);
  const panels = $$('[data-panel]', root);

  function activate(id) {
    if (!buttons.some((b) => b.dataset.tab === id)) return;
    buttons.forEach((b) => {
      const on = b.dataset.tab === id;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    });
    panels.forEach((p) => { p.hidden = p.dataset.panel !== id; });
    if (storageKey) {
      try { localStorage.setItem(storageKey, id); } catch (e) { /* ignore */ }
    }
    if (onChange) onChange(id);
  }

  buttons.forEach((b) => b.addEventListener('click', () => activate(b.dataset.tab)));

  let initial = buttons[0] && buttons[0].dataset.tab;
  if (storageKey) {
    try { initial = localStorage.getItem(storageKey) || initial; } catch (e) { /* ignore */ }
  }
  if (initial) activate(initial);
  return activate;
}

function initNavToggle() {
  const toggle = $('.nav-toggle');
  const links = $('#navLinks');
  if (!toggle || !links) return;
  toggle.addEventListener('click', () => {
    const open = links.classList.toggle('open');
    toggle.setAttribute('aria-expanded', String(open));
  });
}

function initPasswordToggles() {
  $$('[data-toggle-password]').forEach((btn) => {
    const input = document.getElementById(btn.dataset.togglePassword);
    if (!input) return;
    btn.addEventListener('click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.textContent = show ? 'Hide' : 'Show';
      btn.setAttribute('aria-pressed', String(show));
    });
  });
}

function initLogout() {
  $$('[data-logout]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      signOut('/');
    });
  });
}

function initBackToTop() {
  $$('[data-back-to-top]').forEach((btn) => {
    btn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  });
}

function initYear() {
  $$('[data-year]').forEach((node) => { node.textContent = String(new Date().getFullYear()); });
}

// Call once per page.
function initPage() {
  initNavToggle();
  initPasswordToggles();
  initLogout();
  initBackToTop();
  initYear();
}

// Reveal the page once auth checks are done (avoids flashing protected content).
function ready() {
  document.body.classList.remove('is-loading');
}

  initPage();
  const pagePath = window.location.pathname.replace(/\.html$/i, '').replace(/\/+$/, '') || '/';
  const route = pagePath === '/index' ? '/' : pagePath;
  if (route === '/') {
    
    
    let currentUser = null;
    
    async function loadTestimonials() {
      const list = $('#testimonialList');
      const { data, error } = await supabase.rpc('public_testimonials', { p_limit: 5 });
    
      list.replaceChildren();
      if (error) {
        list.append(emptyState('Testimonials could not be loaded right now.'));
        return;
      }
      if (!data || data.length === 0) {
        list.append(emptyState('No testimonials yet — be the first to share your experience.'));
        return;
      }
      data.forEach((t) => {
        list.append(
          el('article', { class: 'testimonial' },
            el('blockquote', {}, `“${t.message}”`),
            el('cite', {}, `— ${t.username} on ${formatDate(t.submitted_at, false)}`),
          ),
        );
      });
    }
    
    function applyAuthState() {
      const signedIn = Boolean(currentUser && currentUser.profile);
      $$('[data-guest]').forEach((node) => { node.hidden = signedIn; });
      $$('[data-member]').forEach((node) => { node.hidden = !signedIn; });
    
      if (signedIn) {
        const home = homeFor(currentUser.profile);
        $('#dashboardLink').href = home;
        $('#heroDashboardLink').href = home;
      }
      // Any signed-in member can leave a testimonial.
      $('#testimonialFormWrap').hidden = !signedIn;
    }
    
    $('#testimonialForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      const box = $('#testimonialMsg');
      const textarea = $('#testimonialMessage');
      const message = textarea.value.trim();
      clearMessage(box);
    
      if (!message) {
        showMessage(box, 'Message cannot be empty.');
        return;
      }
    
      await withBusy(event.submitter, async () => {
        const { error } = await supabase
          .from('testimonials')
          .insert({ user_id: currentUser.user.id, message });
        if (error) {
          showMessage(box, friendlyError(error));
          return;
        }
        textarea.value = '';
        showMessage(box, 'Thank you for your feedback!', 'success');
        await loadTestimonials();
      });
    });
    
    (async function start() {
      currentUser = await getCurrentUser().catch(() => null);
      if (currentUser && currentUser.profile && currentUser.profile.must_change_password) {
        window.location.replace('/first-login-reset');
        return;
      }
      applyAuthState();
      await loadTestimonials();
    })();
    
  }
  if (route === '/login') {
    
    
    const params = new URLSearchParams(window.location.search);
    const box = $('#loginMsg');
    
    if (params.has('confirmed')) showMessage(box, 'Email confirmed — you can log in now.', 'success');
    if (params.has('reset')) showMessage(box, 'Password updated. Log in with your new password.', 'success');
    if (params.has('declined')) showMessage(box, 'Your trainer qualifications were not approved.');
    
    redirectIfSignedIn();
    
    // Only allow redirects back to pages on this site.
    function safeNext() {
      const next = params.get('next');
      return next && next.startsWith('/') && !next.startsWith('//') ? next : null;
    }

    const identifierInput = $('#identifier');
    const passwordStep = $('#passwordStep');
    const continueButton = $('#continueLogin');
    const changeIdentifierButton = $('#changeIdentifier');

    identifierInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        continueButton.click();
      }
    });

    continueButton.addEventListener('click', () => {
      clearMessage(box);
      const identifier = identifierInput.value.trim();
      const validIdentifier = identifier.includes('@')
        ? /^\S+@\S+\.\S+$/.test(identifier)
        : validateUsername(identifier);

      if (!validIdentifier) {
        showMessage(box, 'Enter a valid email address or username.');
        identifierInput.focus();
        return;
      }

      identifierInput.value = identifier;
      identifierInput.readOnly = true;
      continueButton.hidden = true;
      passwordStep.hidden = false;
      $('#password').focus();
    });

    changeIdentifierButton.addEventListener('click', () => {
      clearMessage(box);
      $('#password').value = '';
      passwordStep.hidden = true;
      continueButton.hidden = false;
      identifierInput.readOnly = false;
      identifierInput.focus();
    });
    
    $('#loginForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      clearMessage(box);
    
      const identifier = $('#identifier').value.trim();
      const password = $('#password').value;
    
      if (passwordStep.hidden) {
        showMessage(box, 'Enter your username or email and select Continue.');
        identifierInput.focus();
        return;
      }
      if (!password) {
        showMessage(box, 'Enter your password.');
        $('#password').focus();
        return;
      }
    
      await withBusy(event.submitter, async () => {
        try {
          const profile = await signIn(identifier, password);
          // Protected pages send people to their own dashboard if the role doesn't match.
          window.location.replace(profile.must_change_password
            ? '/first-login-reset'
            : safeNext() || homeFor(profile));
        } catch (err) {
          showMessage(box, err.message);
        }
      }, 'Signing in…');
    });
    
  }
  if (route === '/signup-user') {
    window.location.replace('/login');
  }
  if (route === '/signup-trainer') {
    window.location.replace('/login');
  }
  if (route === '/first-login-reset') {
    const form = $('#firstLoginResetForm');
    const box = $('#firstLoginResetMsg');

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearMessage(box);

      const currentPassword = $('#currentPassword').value;
      const password = $('#newPassword').value;
      const confirmation = $('#confirmNewPassword').value;
      if (!currentPassword) {
        showMessage(box, 'Enter your initial password.');
        return;
      }
      if (!validatePassword(password)) {
        showMessage(box, PASSWORD_RULES);
        return;
      }
      if (password !== confirmation) {
        showMessage(box, 'Passwords do not match.');
        return;
      }

      await withBusy(event.submitter, async () => {
        try {
          const result = await completeFirstLoginReset(currentPassword, password);
          window.location.replace(homeFor({ role: result.role }));
        } catch (err) {
          showMessage(box, err.message);
        }
      }, 'Updating password…');
    });

    (async function startFirstLoginReset() {
      try {
        const current = await getCurrentUser();
        if (!current || !current.profile) {
          window.location.replace('/login');
          return;
        }
        if (!current.profile.must_change_password) {
          window.location.replace(homeFor(current.profile));
          return;
        }
        ready();
      } catch (err) {
        showMessage(box, friendlyError(err));
        ready();
      }
    })();
  }
  if (route === '/forgot-password') {
    
    
    const box = $('#forgotMsg');
    
    $('#forgotForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      clearMessage(box);
      const email = $('#email').value.trim();
    
      if (!/^\S+@\S+\.\S+$/.test(email)) {
        showMessage(box, 'Please enter a valid email address.');
        return;
      }
    
      await withBusy(event.submitter, async () => {
        try {
          await sendPasswordReset(email);
          // Same message whether or not the email exists, so accounts can't be guessed.
          showMessage(box, 'If an account exists for that email, a reset link is on its way.', 'success');
          event.target.reset();
        } catch (err) {
          showMessage(box, err.message);
        }
      }, 'Sending…');
    });
    
  }
  if (route === '/reset-password') {
    
    
    const form = $('#resetForm');
    const box = $('#resetMsg');
    let ready = false;
    
    function enableForm() {
      if (ready) return;
      ready = true;
      clearMessage(box);
      form.hidden = false;
      $('#password').focus();
    }
    
    // The reset link signs the person in with a recovery session.
    onAuthChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' || (session && event === 'SIGNED_IN')) enableForm();
    });
    
    (async function check() {
      const hash = new URLSearchParams(window.location.hash.slice(1));
      if (hash.get('error_description')) {
        showMessage(box, `${hash.get('error_description')}. Please request a new reset link.`);
        return;
      }
      const { data } = await supabase.auth.getSession();
      if (data.session) {
        enableForm();
      } else {
        // Give Supabase a moment to read the token from the URL.
        setTimeout(() => {
          if (!ready) showMessage(box, 'This reset link is invalid or has expired. Please request a new one.');
        }, 2500);
      }
    })();
    
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearMessage(box);
      const password = $('#password').value;
      const confirm = $('#confirmPassword').value;
    
      if (!validatePassword(password)) {
        showMessage(box, PASSWORD_RULES);
        return;
      }
      if (password !== confirm) {
        showMessage(box, 'Passwords do not match.');
        return;
      }
    
      await withBusy(event.submitter, async () => {
        try {
          await updatePassword(password);
          await supabase.auth.signOut();
          window.location.replace('/login?reset=1');
        } catch (err) {
          showMessage(box, err.message);
        }
      }, 'Updating…');
    });
    
  }
  if (route === '/user-dashboard') {
    
    
    const MAX_TRAINERS = 3;
    
    const state = {
      me: null,            // profile
      myTrainers: [],      // [{ id, username, full_name, rate, specialty }]
      available: [],       // approved trainers
      chatTrainerId: null,
      channel: null,
    };
    
    const trainerName = (t) => (t && (t.full_name || t.username)) || 'Trainer';
    const trainerById = (id) => state.myTrainers.find((t) => t.id === id);
    
    function today() {
      const d = new Date();
      d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
      return d.toISOString().slice(0, 10);
    }
    
    function fail(error) {
      toast(friendlyError(error), 'error');
    }
    
    // =====================================================================
    // WORKOUTS
    // =====================================================================
    
    async function loadWorkouts() {
      const list = $('#workoutList');
      const { data, error } = await supabase
        .from('workouts')
        .select('id, workout_type, duration, notes, workout_date')
        .eq('user_id', state.me.id)
        .order('workout_date', { ascending: false })
        .order('id', { ascending: false })
        .limit(15);
    
      list.replaceChildren();
      if (error) return fail(error);
      if (!data.length) {
        list.append(emptyState('No workouts logged yet.'));
        return;
      }
      data.forEach((w) => {
        list.append(el('li', { class: 'list-item' },
          el('div', {},
            el('div', { class: 'title' }, `${w.workout_type} · ${w.duration} min`),
            el('div', { class: 'meta' }, formatDate(w.workout_date, false) + (w.notes ? ` — ${w.notes}` : '')),
          ),
          el('div', { class: 'actions' },
            el('button', {
              type: 'button',
              class: 'btn btn-ghost btn-sm',
              onclick: () => deleteWorkout(w.id),
            }, 'Delete'),
          ),
        ));
      });
    }
    
    async function deleteWorkout(id) {
      if (!confirmAction('Delete this workout?')) return;
      const { error } = await supabase.from('workouts').delete().eq('id', id);
      if (error) return fail(error);
      toast('Workout deleted.');
      loadWorkouts();
    }
    
    $('#workoutDate').value = today();
    
    $('#workoutForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      const box = $('#workoutMsg');
      clearMessage(box);
    
      const workout_type = $('#workoutType').value.trim();
      const duration = parseInt($('#workoutDuration').value, 10);
      const notes = $('#workoutNotes').value.trim() || null;
      const workout_date = $('#workoutDate').value || today();
    
      if (!workout_type || !Number.isFinite(duration) || duration <= 0) {
        showMessage(box, 'Enter a workout and a duration.');
        return;
      }
    
      await withBusy(event.submitter, async () => {
        const { error } = await supabase
          .from('workouts')
          .insert({ user_id: state.me.id, workout_type, duration, notes, workout_date });
        if (error) return showMessage(box, friendlyError(error));
        event.target.reset();
        $('#workoutDate').value = today();
        toast('Workout added.');
        loadWorkouts();
      });
    });
    
    // ---------- Suggested workouts ----------
    
    async function loadSuggestions() {
      const list = $('#suggestionList');
      const { data, error } = await supabase
        .from('suggested_workouts')
        .select('id, trainer_id, workout, submitted_at')
        .eq('user_id', state.me.id)
        .order('submitted_at', { ascending: false });
    
      list.replaceChildren();
      if (error) return fail(error);
      if (!data.length) {
        list.append(emptyState('No suggestions right now.'));
        return;
      }
      data.forEach((s) => {
        list.append(el('div', { class: 'suggestion' },
          el('div', { class: 'title' }, s.workout),
          el('div', { class: 'meta' }, `From ${trainerName(trainerById(s.trainer_id))} · ${formatDate(s.submitted_at)}`),
          el('div', { class: 'actions' },
            el('button', { type: 'button', class: 'btn btn-primary btn-sm', onclick: () => completeSuggestion(s) }, 'Mark done'),
            el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => declineSuggestion(s.id) }, 'Decline'),
          ),
        ));
      });
    }
    
    async function completeSuggestion(s) {
      const { error: insertError } = await supabase
        .from('accepted_suggestions')
        .insert({ user_id: state.me.id, trainer_id: s.trainer_id, workout: s.workout });
      if (insertError) return fail(insertError);
    
      const { error } = await supabase.from('suggested_workouts').delete().eq('id', s.id);
      if (error) return fail(error);
      toast('Workout marked as done!');
      loadSuggestions();
      loadCompleted();
    }
    
    async function declineSuggestion(id) {
      if (!confirmAction('Decline this suggestion?')) return;
      const { error } = await supabase.from('suggested_workouts').delete().eq('id', id);
      if (error) return fail(error);
      toast('Suggestion declined.');
      loadSuggestions();
    }
    
    // ---------- Completed suggestions ----------
    
    async function loadCompleted() {
      const list = $('#completedList');
      const ascending = $('#completedSort').value === 'oldest';
      const { data, error } = await supabase
        .from('accepted_suggestions')
        .select('id, workout, accepted_at')
        .eq('user_id', state.me.id)
        .order('accepted_at', { ascending });
    
      list.replaceChildren();
      if (error) return fail(error);
      if (!data.length) {
        list.append(emptyState('No completed suggested workouts yet.'));
        return;
      }
      data.forEach((a) => {
        list.append(el('div', { class: 'suggestion completed' },
          el('div', { class: 'title' }, a.workout),
          el('div', { class: 'meta' }, `Completed ${formatDate(a.accepted_at)}`),
          el('div', { class: 'actions' },
            el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => deleteCompleted(a.id) }, 'Delete'),
          ),
        ));
      });
    }
    
    async function deleteCompleted(id) {
      if (!confirmAction('Delete this completed suggestion?')) return;
      const { error } = await supabase.from('accepted_suggestions').delete().eq('id', id);
      if (error) return fail(error);
      toast('Completed suggestion deleted.');
      loadCompleted();
    }
    
    $('#completedSort').addEventListener('change', loadCompleted);
    
    // =====================================================================
    // GOALS
    // =====================================================================
    
    async function loadGoals() {
      const list = $('#goalList');
      const { data, error } = await supabase
        .from('goals')
        .select('id, goal_title, goal_description, target_date, achieved, suggested_by')
        .eq('user_id', state.me.id)
        .order('achieved', { ascending: true })
        .order('id', { ascending: false });
    
      list.replaceChildren();
      if (error) return fail(error);
      if (!data.length) {
        list.append(emptyState('No goals yet — add your first one.'));
        return;
      }
      data.forEach((g) => {
        const meta = [];
        if (g.target_date) meta.push(`Target: ${formatDate(g.target_date, false)}`);
        if (g.suggested_by) meta.push(`Suggested by ${trainerName(trainerById(g.suggested_by))}`);
    
        list.append(el('li', { class: `list-item${g.achieved ? ' done' : ''}` },
          el('div', {},
            el('div', { class: 'title' }, `${g.goal_title} — ${g.goal_description || ''}`),
            meta.length ? el('div', { class: 'meta' }, meta.join(' · ')) : null,
          ),
          el('div', { class: 'actions' },
            g.achieved
              ? el('span', { class: 'badge badge-completed' }, 'Completed')
              : el('button', { type: 'button', class: 'btn btn-primary btn-sm', onclick: () => completeGoal(g.id) }, 'Complete'),
            el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => deleteGoal(g.id) }, 'Delete'),
          ),
        ));
      });
    }
    
    async function completeGoal(id) {
      const { error } = await supabase.from('goals').update({ achieved: true }).eq('id', id);
      if (error) return fail(error);
      toast('Goal completed — nice work!');
      loadGoals();
    }
    
    async function deleteGoal(id) {
      if (!confirmAction('Delete this goal?')) return;
      const { error } = await supabase.from('goals').delete().eq('id', id);
      if (error) return fail(error);
      toast('Goal deleted.');
      loadGoals();
    }
    
    $('#goalType').addEventListener('change', () => {
      const isOther = $('#goalType').value === 'other';
      $('#otherGoalField').hidden = !isOther;
      $('#otherGoal').required = isOther;
    });
    
    $('#goalForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      const box = $('#goalMsg');
      clearMessage(box);
    
      const type = $('#goalType').value;
      const goal_title = type === 'other' ? $('#otherGoal').value.trim() : type;
      const goal_description = $('#goalTarget').value.trim();
      const target_date = $('#goalDate').value || null;
    
      if (!goal_title || !goal_description) {
        showMessage(box, 'Choose a goal type and enter a target.');
        return;
      }
    
      await withBusy(event.submitter, async () => {
        const { error } = await supabase
          .from('goals')
          .insert({ user_id: state.me.id, goal_title, goal_description, target_date });
        if (error) return showMessage(box, friendlyError(error));
        event.target.reset();
        $('#otherGoalField').hidden = true;
        toast('Goal added.');
        loadGoals();
      });
    });
    
    // =====================================================================
    // TRAINERS
    // =====================================================================
    
    async function loadTrainers() {
      const [links, approved] = await Promise.all([
        supabase.from('requests').select('trainer_id').eq('user_id', state.me.id).eq('status', 'accepted'),
        supabase.from('profiles')
          .select('id, username, full_name, rate, specialty')
          .eq('role', 'trainer').eq('status', 'approved')
          .order('username'),
      ]);
      if (links.error) return fail(links.error);
      if (approved.error) return fail(approved.error);
    
      const ids = links.data.map((r) => r.trainer_id);
      let mine = [];
      if (ids.length) {
        const { data, error } = await supabase
          .from('profiles')
          .select('id, username, full_name, rate, specialty')
          .in('id', ids);
        if (error) return fail(error);
        mine = data;
      }
      state.myTrainers = mine;
      state.available = approved.data.filter((t) => !ids.includes(t.id));
    
      renderMyTrainers();
      renderTrainerSelect();
      renderChatContacts();
    }
    
    function renderMyTrainers() {
      const list = $('#myTrainerList');
      list.replaceChildren();
      if (!state.myTrainers.length) {
        list.append(emptyState('You have not selected a trainer yet.'));
        return;
      }
      state.myTrainers.forEach((t) => {
        const details = [t.specialty, t.rate ? `Rate: ${t.rate}` : null].filter(Boolean).join(' · ');
        list.append(el('li', { class: 'list-item' },
          el('div', {},
            el('div', { class: 'title' }, trainerName(t)),
            details ? el('div', { class: 'meta' }, details) : null,
          ),
          el('div', { class: 'actions' },
            el('button', {
              type: 'button',
              class: 'btn btn-secondary btn-sm',
              onclick: () => { openChat(t.id); $('[data-tab="chat"]').click(); },
            }, 'Chat'),
            el('button', { type: 'button', class: 'btn btn-danger btn-sm', onclick: () => dropTrainer(t) }, 'Drop'),
          ),
        ));
      });
    }
    
    function renderTrainerSelect() {
      const select = $('#trainerSelect');
      const full = state.myTrainers.length >= MAX_TRAINERS;
      select.replaceChildren(el('option', { value: '' }, 'Choose a trainer'));
      state.available.forEach((t) => {
        const extra = [t.specialty, t.rate ? `${t.rate}` : null].filter(Boolean).join(' · ');
        select.append(el('option', { value: t.id }, extra ? `${trainerName(t)} (${extra})` : trainerName(t)));
      });
      select.disabled = full || !state.available.length;
      $('#addTrainerBtn').disabled = select.disabled;
      $('#trainerLimitNote').textContent = full
        ? 'You have selected the maximum number of trainers (3).'
        : state.available.length
          ? `You can select up to 3 trainers (${MAX_TRAINERS - state.myTrainers.length} left).`
          : 'No other approved trainers are available yet.';
    }
    
    async function dropTrainer(t) {
      if (!confirmAction(`Drop ${trainerName(t)} as your trainer?`)) return;
      const { error } = await supabase
        .from('requests')
        .delete()
        .eq('user_id', state.me.id)
        .eq('trainer_id', t.id);
      if (error) return fail(error);
      if (state.chatTrainerId === t.id) state.chatTrainerId = null;
      toast('Trainer dropped.');
      await loadTrainers();
      loadSuggestions();
    }
    
    $('#trainerForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      const box = $('#trainerMsg');
      clearMessage(box);
      const trainer_id = $('#trainerSelect').value;
      if (!trainer_id) {
        showMessage(box, 'Please select a trainer.');
        return;
      }
      await withBusy(event.submitter, async () => {
        const { error } = await supabase
          .from('requests')
          .insert({ user_id: state.me.id, trainer_id, status: 'accepted' });
        if (error) {
          showMessage(box, /duplicate/i.test(error.message) ? 'Trainer already selected.' : friendlyError(error));
          return;
        }
        toast('Trainer added.');
        await loadTrainers();
      });
    });
    
    // =====================================================================
    // CHAT
    // =====================================================================
    
    function renderChatContacts() {
      const box = $('#chatContacts');
      box.replaceChildren();
      if (!state.myTrainers.length) {
        box.append(emptyState('Select a trainer first.'));
        $('#chatForm').hidden = true;
        $('#chatHeader').textContent = 'No trainers yet';
        $('#chatMessages').replaceChildren(el('p', { class: 'chat-placeholder' }, 'Add a trainer from the Trainers tab to start chatting.'));
        return;
      }
      state.myTrainers.forEach((t) => {
        box.append(el('button', {
          type: 'button',
          class: `chat-contact${state.chatTrainerId === t.id ? ' active' : ''}`,
          onclick: () => openChat(t.id),
        }, trainerName(t), t.rate ? el('small', {}, t.rate) : null));
      });
      if (!state.chatTrainerId || !trainerById(state.chatTrainerId)) {
        openChat(state.myTrainers[0].id);
      }
    }
    
    function bubble(m) {
      const mine = m.sender === 'user';
      return el('div', { class: `bubble ${mine ? 'bubble-me' : 'bubble-them'}` },
        m.body,
        el('span', { class: 'time' }, `${mine ? 'You' : trainerName(trainerById(m.trainer_id))} · ${formatDate(m.sent_at)}`),
      );
    }
    
    function scrollChat() {
      const box = $('#chatMessages');
      box.scrollTop = box.scrollHeight;
    }
    
    async function openChat(trainerId) {
      state.chatTrainerId = trainerId;
      $$('.chat-contact').forEach((btn, i) => {
        btn.classList.toggle('active', state.myTrainers[i] && state.myTrainers[i].id === trainerId);
      });
      $('#chatHeader').textContent = `Chat with ${trainerName(trainerById(trainerId))}`;
      $('#chatForm').hidden = false;
    
      const { data, error } = await supabase
        .from('messages')
        .select('id, trainer_id, sender, body, sent_at')
        .eq('user_id', state.me.id)
        .eq('trainer_id', trainerId)
        .order('sent_at', { ascending: true });
    
      const box = $('#chatMessages');
      box.replaceChildren();
      if (error) return fail(error);
      if (!data.length) box.append(el('p', { class: 'chat-placeholder' }, 'No messages yet. Say hello!'));
      data.forEach((m) => box.append(bubble(m)));
      scrollChat();
    }
    
    $('#chatForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      const input = $('#chatInput');
      const body = input.value.trim();
      if (!body || !state.chatTrainerId) return;
    
      input.value = '';
      const { error } = await supabase.from('messages').insert({
        user_id: state.me.id,
        trainer_id: state.chatTrainerId,
        sender: 'user',
        body,
      });
      if (error) {
        input.value = body;
        fail(error);
      }
      // The realtime subscription appends the new message.
    });
    
    function subscribeToMessages() {
      state.channel = supabase
        .channel(`user-messages-${state.me.id}`)
        .on('postgres_changes', {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `user_id=eq.${state.me.id}`,
        }, (payload) => {
          const m = payload.new;
          if (m.trainer_id !== state.chatTrainerId) {
            if (m.sender === 'trainer') toast(`New message from ${trainerName(trainerById(m.trainer_id))}`);
            return;
          }
          const box = $('#chatMessages');
          const placeholder = $('.chat-placeholder', box);
          if (placeholder) placeholder.remove();
          box.append(bubble(m));
          scrollChat();
        })
        .on('postgres_changes', {
          event: 'INSERT',
          schema: 'public',
          table: 'suggested_workouts',
          filter: `user_id=eq.${state.me.id}`,
        }, () => {
          toast('Your trainer sent a new workout suggestion.');
          loadSuggestions();
        })
        .subscribe();
    }
    
    // =====================================================================
    // START
    // =====================================================================
    
    (async function start() {
      const { profile } = await requireRole('user');
      state.me = profile;
      $$('[data-username]').forEach((n) => { n.textContent = profile.first_name || profile.username; });
    
      initTabs(document, 'fh-user-tab', (tab) => { if (tab === 'chat') scrollChat(); });
      ready();
    
      await loadTrainers();
      await Promise.all([loadWorkouts(), loadSuggestions(), loadCompleted(), loadGoals()]);
      subscribeToMessages();
    })();
    
  }
  if (route === '/user-profile') {
    
    
    const form = $('#profileForm');
    const saveBtn = $('#saveBtn');
    const discardBtn = $('#discardBtn');
    const FIELDS = ['first_name', 'last_name', 'weight', 'height', 'age', 'fitness_goal'];
    
    let userId = null;
    let initial = {};
    let dirty = false;
    
    const read = () => Object.fromEntries(FIELDS.map((f) => [f, form.elements[f].value]));
    
    function fill(profile) {
      FIELDS.forEach((f) => { form.elements[f].value = profile[f] ?? ''; });
      initial = read();
      setDirty(false);
      renderBmi();
    }
    
    function setDirty(value) {
      dirty = value;
      saveBtn.disabled = !value;
      discardBtn.hidden = !value;
    }
    
    function renderBmi() {
      const w = parseFloat(form.elements.weight.value);
      const h = parseFloat(form.elements.height.value) / 100;
      if (!w || !h) {
        $('#bmiValue').textContent = '—';
        $('#bmiNote').textContent = 'Add your weight and height';
        return;
      }
      const bmi = w / (h * h);
      let band = 'Healthy range';
      if (bmi < 18.5) band = 'Below healthy range';
      else if (bmi >= 30) band = 'Obese range';
      else if (bmi >= 25) band = 'Overweight range';
      $('#bmiValue').textContent = bmi.toFixed(1);
      $('#bmiNote').textContent = band;
    }
    
    form.addEventListener('input', () => {
      const now = read();
      setDirty(FIELDS.some((f) => now[f] !== initial[f]));
      renderBmi();
    });
    
    discardBtn.addEventListener('click', () => {
      FIELDS.forEach((f) => { form.elements[f].value = initial[f]; });
      setDirty(false);
      renderBmi();
    });
    
    window.addEventListener('beforeunload', (e) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
    
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const box = $('#profileMsg');
      clearMessage(box);
    
      const v = read();
      const weight = parseFloat(v.weight);
      const height = parseFloat(v.height);
      const age = parseInt(v.age, 10);
    
      if (!(weight > 0) || !(height > 0) || !(age > 0 && age <= 120)) {
        showMessage(box, 'Enter a valid weight, height and age.');
        return;
      }
    
      const first = v.first_name.trim() || null;
      const last = v.last_name.trim() || null;
      const update = {
        first_name: first,
        last_name: last,
        full_name: [first, last].filter(Boolean).join(' ') || null,
        weight,
        height,
        age,
        fitness_goal: v.fitness_goal.trim() || null,
      };
    
      await withBusy(saveBtn, async () => {
        const { data, error } = await supabase
          .from('profiles')
          .update(update)
          .eq('id', userId)
          .select()
          .single();
        if (error) return showMessage(box, friendlyError(error));
        fill(data);
        showMessage(box, 'Profile updated successfully!', 'success');
      }, 'Saving…');
    });
    
    async function loadStats() {
      const [workouts, goals] = await Promise.all([
        supabase.from('workouts').select('id', { count: 'exact', head: true }).eq('user_id', userId),
        supabase.from('goals').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('achieved', true),
      ]);
      $('#workoutCount').textContent = String(workouts.count ?? 0);
      $('#goalCount').textContent = String(goals.count ?? 0);
    }
    
    (async function start() {
      const { profile } = await requireRole('user');
      userId = profile.id;
      $('#profileEmail').textContent = `${profile.username} · ${displayEmail(profile.email, 'No email provided')}`;
      fill(profile);
      ready();
      loadStats();
    })();
    
  }
  if (route === '/trainer-dashboard') {
    
    
    const state = {
      me: null,
      clients: [],
      selectedId: null,
      channel: null,
    };
    
    const nameOf = (p) => (p && (p.full_name || p.username)) || 'Client';
    const selected = () => state.clients.find((c) => c.id === state.selectedId);
    
    function fail(error) {
      toast(friendlyError(error), 'error');
    }
    
    // =====================================================================
    // PENDING TRAINERS — document upload
    // =====================================================================
    
    function renderDocStatus() {
      const status = $('#docStatus');
      if (state.me.document_path) {
        const fileName = state.me.document_path.split('/').pop().replace(/^\d+_/, '');
        status.textContent = `Document on file: ${fileName}. You can upload a newer one below.`;
      } else {
        status.textContent = 'No qualification document uploaded yet — add one so the admin can review you.';
      }
    }
    
    $('#docForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      const box = $('#docMsg');
      clearMessage(box);
      const file = $('#docFile').files[0];
      if (!file) {
        showMessage(box, 'Choose a file to upload.');
        return;
      }
      await withBusy(event.submitter, async () => {
        try {
          state.me.document_path = await uploadTrainerDocument(state.me.id, file);
          event.target.reset();
          renderDocStatus();
          showMessage(box, 'Document uploaded. The admin will review it soon.', 'success');
        } catch (err) {
          showMessage(box, err.message);
        }
      }, 'Uploading…');
    });
    
    // =====================================================================
    // CLIENTS
    // =====================================================================
    
    async function loadClients() {
      const { data: links, error } = await supabase
        .from('requests')
        .select('user_id')
        .eq('trainer_id', state.me.id)
        .eq('status', 'accepted');
      if (error) return fail(error);
    
      const ids = links.map((l) => l.user_id);
      state.clients = [];
      if (ids.length) {
        const { data, error: pErr } = await supabase
          .from('profiles')
          .select('id, username, full_name, weight, height, age, fitness_goal')
          .in('id', ids)
          .order('username');
        if (pErr) return fail(pErr);
        state.clients = data;
      }
      if (state.selectedId && !selected()) state.selectedId = null;
      renderClients();
      renderClientPanel();
    }
    
    function renderClients() {
      const list = $('#clientList');
      list.replaceChildren();
      if (!state.clients.length) {
        list.append(emptyState('No users have selected you yet.'));
        return;
      }
      state.clients.forEach((c) => {
        list.append(el('div', { class: `client-item${c.id === state.selectedId ? ' active' : ''}` },
          el('button', { type: 'button', class: 'name', onclick: () => selectClient(c.id) },
            nameOf(c),
            el('small', {}, `@${c.username}`),
          ),
          el('button', { type: 'button', class: 'btn btn-danger btn-sm', onclick: () => dropClient(c) }, 'Drop'),
        ));
      });
    }
    
    async function dropClient(c) {
      if (!confirmAction(`Drop ${nameOf(c)}? They will no longer be your client.`)) return;
      const { error } = await supabase
        .from('requests')
        .delete()
        .eq('trainer_id', state.me.id)
        .eq('user_id', c.id);
      if (error) return fail(error);
      toast('Client dropped.');
      loadClients();
    }
    
    function selectClient(id) {
      state.selectedId = id;
      renderClients();
      renderClientPanel();
    }
    
    function renderClientPanel() {
      const client = selected();
      $('#noClientSelected').hidden = Boolean(client);
      $('#clientPanel').hidden = !client;
      if (!client) return;
    
      $('#clientName').textContent = nameOf(client);
      $('#chatHeader').textContent = `Chat with ${nameOf(client)}`;
      loadChat();
      loadGoals();
      loadWorkouts();
      loadSuggestions();
    }
    
    // =====================================================================
    // CHAT
    // =====================================================================
    
    function bubble(m) {
      const mine = m.sender === 'trainer';
      return el('div', { class: `bubble ${mine ? 'bubble-me' : 'bubble-them'}` },
        m.body,
        el('span', { class: 'time' }, `${mine ? 'You' : nameOf(selected())} · ${formatDate(m.sent_at)}`),
      );
    }
    
    function scrollChat() {
      const box = $('#chatMessages');
      box.scrollTop = box.scrollHeight;
    }
    
    async function loadChat() {
      const clientId = state.selectedId;
      const { data, error } = await supabase
        .from('messages')
        .select('id, user_id, sender, body, sent_at')
        .eq('trainer_id', state.me.id)
        .eq('user_id', clientId)
        .order('sent_at', { ascending: true });
      if (clientId !== state.selectedId) return; // user switched clients meanwhile
    
      const box = $('#chatMessages');
      box.replaceChildren();
      if (error) return fail(error);
      if (!data.length) box.append(el('p', { class: 'chat-placeholder' }, 'No messages yet.'));
      data.forEach((m) => box.append(bubble(m)));
      scrollChat();
    }
    
    $('#chatForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      const input = $('#chatInput');
      const body = input.value.trim();
      if (!body) {
        toast('Type a message first.', 'error');
        return;
      }
      input.value = '';
      const { error } = await supabase.from('messages').insert({
        user_id: state.selectedId,
        trainer_id: state.me.id,
        sender: 'trainer',
        body,
      });
      if (error) {
        input.value = body;
        fail(error);
      }
    });
    
    function subscribeToMessages() {
      state.channel = supabase
        .channel(`trainer-messages-${state.me.id}`)
        .on('postgres_changes', {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `trainer_id=eq.${state.me.id}`,
        }, (payload) => {
          const m = payload.new;
          if (m.user_id !== state.selectedId) {
            if (m.sender === 'user') {
              const c = state.clients.find((x) => x.id === m.user_id);
              toast(`New message from ${nameOf(c)}`);
            }
            return;
          }
          const box = $('#chatMessages');
          const placeholder = $('.chat-placeholder', box);
          if (placeholder) placeholder.remove();
          box.append(bubble(m));
          scrollChat();
        })
        .subscribe();
    }
    
    // =====================================================================
    // GOALS
    // =====================================================================
    
    async function loadGoals() {
      const clientId = state.selectedId;
      const { data, error } = await supabase
        .from('goals')
        .select('id, goal_title, goal_description, target_date, achieved, suggested_by')
        .eq('user_id', clientId)
        .order('id', { ascending: false });
      if (clientId !== state.selectedId) return;
    
      const box = $('#goalCards');
      box.replaceChildren();
      if (error) return fail(error);
      if (!data.length) {
        box.append(emptyState('No goals set by this user.'));
        return;
      }
      data.forEach((g) => {
        box.append(el('div', { class: 'goal-card' },
          el('h4', {}, g.goal_title),
          el('p', {}, g.goal_description || ''),
          g.target_date ? el('p', { class: 'muted' }, `Target: ${formatDate(g.target_date, false)}`) : null,
          el('span', { class: `badge ${g.achieved ? 'badge-completed' : 'badge-pending'}` }, g.achieved ? 'Completed' : 'Pending'),
          g.suggested_by === state.me.id ? el('span', { class: 'badge badge-accent' }, 'Your suggestion') : null,
        ));
      });
    }
    
    $('#goalForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      const box = $('#goalMsg');
      clearMessage(box);
      const goal_title = $('#goalTitle').value.trim();
      const goal_description = $('#goalDesc').value.trim();
      const target_date = $('#goalDate').value || null;
      if (!goal_title || !goal_description) {
        showMessage(box, 'Enter a goal title and description.');
        return;
      }
      await withBusy(event.submitter, async () => {
        const { error } = await supabase.from('goals').insert({
          user_id: state.selectedId,
          goal_title,
          goal_description,
          target_date,
          suggested_by: state.me.id,
        });
        if (error) return showMessage(box, friendlyError(error));
        event.target.reset();
        toast('Goal suggestion sent.');
        loadGoals();
      });
    });
    
    // =====================================================================
    // WORKOUTS & SUGGESTIONS
    // =====================================================================
    
    async function loadWorkouts() {
      const clientId = state.selectedId;
      const { data, error } = await supabase
        .from('workouts')
        .select('id, workout_type, duration, notes, workout_date')
        .eq('user_id', clientId)
        .order('workout_date', { ascending: false })
        .limit(10);
      if (clientId !== state.selectedId) return;
    
      const list = $('#clientWorkouts');
      list.replaceChildren();
      if (error) return fail(error);
      if (!data.length) {
        list.append(emptyState('No workouts logged by this user yet.'));
        return;
      }
      data.forEach((w) => {
        list.append(el('li', { class: 'list-item' },
          el('div', {},
            el('div', { class: 'title' }, `${w.workout_type} · ${w.duration} min`),
            el('div', { class: 'meta' }, formatDate(w.workout_date, false) + (w.notes ? ` — ${w.notes}` : '')),
          ),
        ));
      });
    }
    
    async function loadSuggestions() {
      const clientId = state.selectedId;
      const { data, error } = await supabase
        .from('suggested_workouts')
        .select('id, workout, submitted_at')
        .eq('trainer_id', state.me.id)
        .eq('user_id', clientId)
        .order('submitted_at', { ascending: false });
      if (clientId !== state.selectedId) return;
    
      const list = $('#suggestionList');
      list.replaceChildren();
      if (error) return fail(error);
      if (!data.length) {
        list.append(emptyState('No open suggestions. Completed ones disappear from this list.'));
        return;
      }
      data.forEach((s) => {
        list.append(el('div', { class: 'suggestion' },
          el('div', { class: 'title' }, s.workout),
          el('div', { class: 'meta' }, `Sent ${formatDate(s.submitted_at)}`),
          el('div', { class: 'actions' },
            el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => deleteSuggestion(s.id) }, 'Delete'),
          ),
        ));
      });
    }
    
    async function deleteSuggestion(id) {
      if (!confirmAction('Delete this suggestion?')) return;
      const { error } = await supabase.from('suggested_workouts').delete().eq('id', id);
      if (error) return fail(error);
      toast('Suggestion deleted.');
      loadSuggestions();
    }
    
    $('#suggestForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      const box = $('#suggestMsg');
      clearMessage(box);
      const workout = $('#suggestText').value.trim();
      if (!workout) {
        showMessage(box, 'Describe the workout first.');
        return;
      }
      await withBusy(event.submitter, async () => {
        const { error } = await supabase.from('suggested_workouts').insert({
          user_id: state.selectedId,
          trainer_id: state.me.id,
          workout,
        });
        if (error) return showMessage(box, friendlyError(error));
        event.target.reset();
        toast('Suggestion sent.');
        loadSuggestions();
      });
    });
    
    // =====================================================================
    // START
    // =====================================================================
    
    (async function start() {
      const { profile } = await requireRole('trainer');
      state.me = profile;
      $$('[data-username]').forEach((n) => { n.textContent = profile.full_name || profile.username; });
    
      const approved = profile.status === 'approved';
      $('#pendingPanel').hidden = approved;
      $('#approvedPanel').hidden = !approved;
    
      if (!approved) {
        renderDocStatus();
        ready();
        return;
      }
    
      initTabs($('#clientPanel'), 'fh-trainer-tab', (tab) => { if (tab === 'chat') scrollChat(); });
      ready();
      await loadClients();
      subscribeToMessages();
    })();
    
  }
  if (route === '/trainer-profile') {
    
    
    let me = null;
    
    function render(profile) {
      me = profile;
      $('#infoUsername').textContent = profile.username;
      $('#infoFullName').textContent = profile.full_name || 'Not provided';
      $('#infoEmail').textContent = displayEmail(profile.email, 'Not provided');
      $('#infoRate').textContent = profile.rate || 'Not provided';
      $('#infoSpecialty').textContent = profile.specialty || 'Not provided';
      const status = $('#infoStatus');
      status.textContent = profile.status;
      status.className = `badge badge-${profile.status}`;
    
      $('#username').value = profile.username;
      $('#fullName').value = profile.full_name || '';
      $('#rate').value = profile.rate || '';
      $('#specialty').value = profile.specialty || '';
    }
    
    async function loadStats() {
      const [users, suggestions] = await Promise.all([
        supabase.from('requests').select('id', { count: 'exact', head: true })
          .eq('trainer_id', me.id).eq('status', 'accepted'),
        supabase.from('suggested_workouts').select('id', { count: 'exact', head: true })
          .eq('trainer_id', me.id),
      ]);
      $('#statUsers').textContent = String(users.count ?? 0);
      $('#statSuggestions').textContent = String(suggestions.count ?? 0);
    }
    
    $('#profileForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      const box = $('#profileMsg');
      clearMessage(box);
    
      const username = $('#username').value.trim();
      const full_name = $('#fullName').value.trim();
      const rate = $('#rate').value.trim();
      const specialty = $('#specialty').value.trim() || null;
    
      if (!username || !full_name || !rate) {
        showMessage(box, 'Username, full name and rates are required.');
        return;
      }
      if (!validateUsername(username)) {
        showMessage(box, 'Username must be 3–30 characters: letters, numbers, dots or underscores.');
        return;
      }
    
      await withBusy(event.submitter, async () => {
        if (username.toLowerCase() !== me.username.toLowerCase() && !(await isUsernameAvailable(username))) {
          showMessage(box, 'That username is already taken.');
          return;
        }
        const { data, error } = await supabase
          .from('profiles')
          .update({ username, full_name, rate, specialty })
          .eq('id', me.id)
          .select()
          .single();
        if (error) return showMessage(box, friendlyError(error));
        render(data);
        showMessage(box, 'Profile updated successfully!', 'success');
      }, 'Saving…');
    });
    
    (async function start() {
      const { profile } = await requireRole('trainer');
      render(profile);
      ready();
      loadStats();
    })();
    
  }
  if (route === '/admin-dashboard') {
    
    
    let profiles = [];
    
    function fail(error) {
      toast(friendlyError(error), 'error');
    }
    
    function emptyRow(cols, text) {
      return el('tr', {}, el('td', { colspan: String(cols), class: 'empty' }, text));
    }

    async function loadProfiles() {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, username, email, full_name, role, status, specialty, document_path, created_at')
        .order('username');
      if (error) return fail(error);
      profiles = data;
      render();
    }
    
    function render() {
      const users = profiles.filter((p) => p.role === 'user');
      const trainers = profiles.filter((p) => p.role === 'trainer');
      const admins = profiles.filter((p) => p.role === 'admin');
      const pending = trainers.filter((t) => t.status === 'pending').length;
    
      $('#countUsers').textContent = `(${users.length})`;
      $('#countTrainers').textContent = pending ? `(${pending} pending)` : `(${trainers.length})`;
    
      // Users
      const usersBody = $('#usersBody');
      usersBody.replaceChildren();
      if (!users.length) usersBody.append(emptyRow(5, 'No registered users yet.'));
      users.forEach((u) => {
        usersBody.append(el('tr', {},
          el('td', {}, u.username),
          el('td', {}, u.full_name || '—'),
          el('td', {}, displayEmail(u.email)),
          el('td', {}, formatDate(u.created_at, false)),
          el('td', {}, el('div', { class: 'actions' },
            el('button', { type: 'button', class: 'btn btn-danger btn-sm', onclick: () => deleteAccount(u) }, 'Delete'),
          )),
        ));
      });
    
      // Trainers
      const filter = $('#trainerFilter').value;
      const shown = filter === 'all' ? trainers : trainers.filter((t) => t.status === filter);
      const trainersBody = $('#trainersBody');
      trainersBody.replaceChildren();
      if (!shown.length) trainersBody.append(emptyRow(5, 'No trainers match this filter.'));
      shown.forEach((t) => {
        const actions = el('div', { class: 'actions' });
        if (t.status !== 'approved') {
          actions.append(el('button', { type: 'button', class: 'btn btn-primary btn-sm', onclick: () => setStatus(t, 'approved') }, 'Approve'));
        }
        if (t.status !== 'declined') {
          actions.append(el('button', { type: 'button', class: 'btn btn-secondary btn-sm', onclick: () => setStatus(t, 'declined') }, 'Decline'));
        }
        actions.append(el('button', { type: 'button', class: 'btn btn-danger btn-sm', onclick: () => deleteAccount(t) }, 'Delete'));
    
        trainersBody.append(el('tr', {},
          el('td', {}, t.username, el('div', { class: 'hint' }, displayEmail(t.email))),
          el('td', {}, t.specialty || '—'),
          el('td', {}, el('span', { class: `badge badge-${t.status}` }, t.status)),
          el('td', {}, t.document_path
            ? el('button', { type: 'button', class: 'btn-link', onclick: () => viewDocument(t.document_path) }, 'View')
            : el('span', { class: 'muted' }, 'No document')),
          el('td', {}, actions),
        ));
      });
    
      // Admins
      const adminsBody = $('#adminsBody');
      adminsBody.replaceChildren();
      admins.forEach((a) => {
        adminsBody.append(el('tr', {},
          el('td', {}, a.username),
          el('td', {}, a.email),
          el('td', {}, el('span', { class: 'muted' }, 'Protected')),
        ));
      });
    }
    
    async function setStatus(trainer, status) {
      const verb = status === 'approved' ? 'Approve' : 'Decline';
      if (!confirmAction(`${verb} ${trainer.username}?`)) return;
      const { error } = await supabase.from('profiles').update({ status }).eq('id', trainer.id);
      if (error) return fail(error);
      toast(`${trainer.username} ${status}.`);
      loadProfiles();
    }
    
    async function deleteAccount(p) {
      if (!confirmAction(`Delete ${p.username}? This permanently removes their account and all their data.`)) return;
      const { error } = await supabase.rpc('admin_delete_user', { p_id: p.id });
      if (error) return fail(error);
      toast(`${p.username} deleted.`);
      loadProfiles();
    }
    
    async function viewDocument(path) {
      // Open the tab first so pop-up blockers allow it, then point it at the signed URL.
      const win = window.open('', '_blank');
      try {
        const url = await getTrainerDocumentUrl(path);
        if (win) {
          win.opener = null;
          win.location.href = url;
        } else {
          window.location.href = url;
        }
      } catch (err) {
        if (win) win.close();
        toast(err.message, 'error');
      }
    }
    
    const createForm = $('#adminCreateForm');
    const createMessage = $('#adminCreateMsg');
    const accountRole = $('#accountRole');
    const specialtyField = $('#accountSpecialtyField');
    const accountSpecialty = $('#accountSpecialty');

    function updateSpecialtyField() {
      const isTrainer = accountRole.value === 'trainer';
      specialtyField.hidden = !isTrainer;
      accountSpecialty.required = isTrainer;
    }

    accountRole.addEventListener('change', updateSpecialtyField);
    updateSpecialtyField();

    createForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearMessage(createMessage);

      const account = {
        firstName: $('#accountFirstName').value.trim(),
        lastName: $('#accountLastName').value.trim(),
        username: $('#accountUsername').value.trim(),
        email: $('#accountEmail').value.trim(),
        password: $('#accountPassword').value,
        role: accountRole.value,
        specialty: accountSpecialty.value.trim(),
      };

      if (!account.firstName || !account.lastName || !account.username || !account.password) {
        showMessage(createMessage, 'Complete all required fields.');
        return;
      }
      if (!validateUsername(account.username)) {
        showMessage(createMessage, 'Username must be 3–30 characters: letters, numbers, dots or underscores.');
        return;
      }
      if (!validatePassword(account.password)) {
        showMessage(createMessage, PASSWORD_RULES);
        return;
      }
      if (account.role === 'trainer' && !account.specialty) {
        showMessage(createMessage, 'Enter the trainer specialty.');
        return;
      }

      await withBusy(event.submitter, async () => {
        try {
          await createAccountByAdmin(account);
          createForm.reset();
          updateSpecialtyField();
          showMessage(createMessage, 'Account created. Give the user their initial password securely. They must change it when they first log in.', 'success');
          await loadProfiles();
        } catch (err) {
          showMessage(createMessage, err.message);
        }
      }, 'Creating account…');
    });

    $('#trainerFilter').addEventListener('change', render);
    
    (async function start() {
      const { profile } = await requireRole('admin');
      $$('[data-username]').forEach((n) => { n.textContent = profile.username; });
      initTabs(document, 'fh-admin-tab');
      ready();
      loadProfiles();
    })();
    
  }
  if (route === '/report') {
    
    
    const num = (n) => Number(n || 0).toLocaleString();
    
    function render(r) {
      const roles = $('#rolesList');
      roles.replaceChildren();
      (r.roles || []).forEach((row) => {
        roles.append(el('li', {}, el('span', {}, `${row.role}s`), el('strong', {}, num(row.total))));
      });
      if (!roles.children.length) roles.append(el('li', {}, 'No accounts yet'));
    
      $('#totalWorkouts').textContent = num(r.total_workouts);
      $('#totalMinutes').textContent = `${num(r.total_minutes)} minutes logged`;
      $('#goalsCompleted').textContent = num(r.goals_completed);
      $('#goalsPending').textContent = `completed · ${num(r.goals_pending)} pending`;
      $('#pendingTrainers').textContent = num(r.pending_trainers);
      $('#suggestionsCompleted').textContent = num(r.suggestions_completed);
      $('#testimonialCount').textContent = num(r.testimonials);
    
      if (r.popular_workout) {
        $('#popularWorkout').textContent = r.popular_workout.workout_type;
        $('#popularCount').textContent = `${num(r.popular_workout.total)} times`;
      } else {
        $('#popularWorkout').textContent = '—';
        $('#popularCount').textContent = 'No workouts logged yet';
      }
    }
    
    $('#printBtn').addEventListener('click', () => window.print());
    
    (async function start() {
      await requireRole('admin');
      $('#generatedAt').textContent = formatDate(new Date());
      ready();
    
      const { data, error } = await supabase.rpc('admin_report');
      if (error) {
        showMessage('#reportMsg', friendlyError(error));
        return;
      }
      render(data);
    })();
    
  }
});
