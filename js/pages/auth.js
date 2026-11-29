/**
 * StudyTracker — Authentication Pages Controller (Login, Signup, Forgot Password)
 * Supports Email/Password Authentication & Google Sign-In
 */

import { icon } from '../components/icons.js';
import { toast } from '../components/toast.js';
import {
  signUpWithEmail,
  loginWithEmail,
  signInWithGoogle,
  sendPasswordReset,
  formatAuthError,
  isInAppBrowser
} from '../firebase/firebaseAuth.js';
import { escapeHtml } from '../utils/formatUtils.js';

// SVG Icon for Google button
const GOOGLE_SVG = `
  <svg class="google-icon" viewBox="0 0 24 24" width="20" height="20">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
  </svg>
`;

// ==========================================
// View Templates
// ==========================================

export function renderLogin() {
  return `
    <div class="auth-wrapper">
      <div class="auth-card">
        <div class="auth-header">
          <div class="auth-brand-badge">
            <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <line x1="10" x2="14" y1="2" y2="2"/><line x1="12" x2="15" y1="14" y2="11"/><circle cx="12" cy="14" r="8"/>
            </svg>
          </div>
          <h1 class="auth-title">Welcome Back</h1>
          <p class="auth-subtitle">Sign in to your StudyTracker account</p>
        </div>

        <div class="auth-tabs">
          <a href="#/login" class="auth-tab-btn active">Sign In</a>
          <a href="#/signup" class="auth-tab-btn">Create Account</a>
        </div>

        <div id="inapp-browser-banner" class="inapp-browser-banner" style="display: none;">
          <span class="inapp-icon">💡</span>
          <div>
            <strong>মেসেঞ্জার বা ইন-অ্যাপ ব্রাউজার সনাক্ত হয়েছে:</strong><br>
            Google Sign-In করতে উপরের <strong>···</strong> ট্যাপ করে <strong>Open in Chrome</strong> বা <strong>Open in Safari</strong> সিলেক্ট করুন, অথবা নিচে Email ও Password ব্যবহার করুন।
          </div>
        </div>

        <div id="auth-alert" class="auth-alert auth-alert-error" role="alert">
          <span class="auth-alert-icon">${icon('alertTriangle', { size: 18 })}</span>
          <span id="auth-alert-text"></span>
        </div>

        <form id="login-form" class="auth-form" novalidate>
          <div class="auth-form-group">
            <label for="login-email" class="auth-label">Email Address</label>
            <input
              type="email"
              id="login-email"
              class="auth-input"
              placeholder="you@example.com"
              required
              autocomplete="email"
            />
          </div>

          <div class="auth-form-group">
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <label for="login-password" class="auth-label">Password</label>
              <a href="#/forgot-password" class="auth-link" style="font-size: 0.8rem;">Forgot Password?</a>
            </div>
            <input
              type="password"
              id="login-password"
              class="auth-input"
              placeholder="••••••••"
              required
              autocomplete="current-password"
            />
          </div>

          <div class="auth-row-between">
            <label class="auth-checkbox-label">
              <input type="checkbox" id="login-remember" checked />
              <span>Remember me</span>
            </label>
          </div>

          <button type="submit" id="btn-login-submit" class="auth-submit-btn">
            <span id="login-btn-text">Sign In</span>
            <div id="login-spinner" class="auth-spinner" style="display: none;"></div>
          </button>

          <div class="auth-divider">
            <span>or</span>
          </div>

          <button type="button" id="btn-google-login" class="btn-google-auth" title="Sign in with your Google account">
            ${GOOGLE_SVG}
            <span>Continue with Google</span>
          </button>
        </form>

        <div class="auth-footer">
          Don't have an account? <a href="#/signup" class="auth-link">Create one</a>
        </div>
      </div>
    </div>
  `;
}

export function renderSignup() {
  return `
    <div class="auth-wrapper">
      <div class="auth-card">
        <div class="auth-header">
          <div class="auth-brand-badge">
            <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <line x1="10" x2="14" y1="2" y2="2"/><line x1="12" x2="15" y1="14" y2="11"/><circle cx="12" cy="14" r="8"/>
            </svg>
          </div>
          <h1 class="auth-title">Create Account</h1>
          <p class="auth-subtitle">Start tracking your study habits with Firebase</p>
        </div>

        <div class="auth-tabs">
          <a href="#/login" class="auth-tab-btn">Sign In</a>
          <a href="#/signup" class="auth-tab-btn active">Create Account</a>
        </div>

        <div id="inapp-browser-banner" class="inapp-browser-banner" style="display: none;">
          <span class="inapp-icon">💡</span>
          <div>
            <strong>মেসেঞ্জার বা ইন-অ্যাপ ব্রাউজার সনাক্ত হয়েছে:</strong><br>
            Google Sign-In করতে উপরের <strong>···</strong> ট্যাপ করে <strong>Open in Chrome</strong> বা <strong>Open in Safari</strong> সিলেক্ট করুন, অথবা নিচে Email ও Password ব্যবহার করুন।
          </div>
        </div>

        <div id="auth-alert" class="auth-alert auth-alert-error" role="alert">
          <span class="auth-alert-icon">${icon('alertTriangle', { size: 18 })}</span>
          <span id="auth-alert-text"></span>
        </div>

        <form id="signup-form" class="auth-form" novalidate>
          <div class="auth-form-group">
            <label for="signup-name" class="auth-label">Full Name</label>
            <input
              type="text"
              id="signup-name"
              class="auth-input"
              placeholder="Alex Johnson"
              required
              autocomplete="name"
            />
          </div>

          <div class="auth-form-group">
            <label for="signup-email" class="auth-label">Email Address</label>
            <input
              type="email"
              id="signup-email"
              class="auth-input"
              placeholder="you@example.com"
              required
              autocomplete="email"
            />
          </div>

          <div class="auth-form-group">
            <label for="signup-password" class="auth-label">Password</label>
            <input
              type="password"
              id="signup-password"
              class="auth-input"
              placeholder="At least 6 characters"
              required
              autocomplete="new-password"
            />
            <span class="auth-input-helper">Must be at least 6 characters</span>
          </div>

          <div class="auth-form-group">
            <label for="signup-confirm-password" class="auth-label">Confirm Password</label>
            <input
              type="password"
              id="signup-confirm-password"
              class="auth-input"
              placeholder="Repeat password"
              required
              autocomplete="new-password"
            />
          </div>

          <button type="submit" id="btn-signup-submit" class="auth-submit-btn">
            <span id="signup-btn-text">Create Account</span>
            <div id="signup-spinner" class="auth-spinner" style="display: none;"></div>
          </button>

          <div class="auth-divider">
            <span>or</span>
          </div>

          <button type="button" id="btn-google-signup" class="btn-google-auth" title="Sign up with your Google account">
            ${GOOGLE_SVG}
            <span>Continue with Google</span>
          </button>
        </form>

        <div class="auth-footer">
          Already have an account? <a href="#/login" class="auth-link">Sign In</a>
        </div>
      </div>
    </div>
  `;
}

export function renderForgotPassword() {
  return `
    <div class="auth-wrapper">
      <div class="auth-card">
        <div class="auth-header">
          <div class="auth-brand-badge">
            <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <line x1="10" x2="14" y1="2" y2="2"/><line x1="12" x2="15" y1="14" y2="11"/><circle cx="12" cy="14" r="8"/>
            </svg>
          </div>
          <h1 class="auth-title">Reset Password</h1>
          <p class="auth-subtitle">Enter your email and we'll send a password reset link</p>
        </div>

        <div id="auth-alert" class="auth-alert auth-alert-error" role="alert">
          <span class="auth-alert-icon" id="forgot-alert-icon">${icon('alertTriangle', { size: 18 })}</span>
          <span id="auth-alert-text"></span>
        </div>

        <form id="forgot-form" class="auth-form" novalidate>
          <div class="auth-form-group">
            <label for="forgot-email" class="auth-label">Registered Email</label>
            <input
              type="email"
              id="forgot-email"
              class="auth-input"
              placeholder="you@example.com"
              required
              autocomplete="email"
            />
          </div>

          <button type="submit" id="btn-forgot-submit" class="auth-submit-btn">
            <span id="forgot-btn-text">Send Reset Email</span>
            <div id="forgot-spinner" class="auth-spinner" style="display: none;"></div>
          </button>
        </form>

        <div class="auth-footer">
          Remembered your password? <a href="#/login" class="auth-link">Back to Sign In</a>
        </div>
      </div>
    </div>
  `;
}

// ==========================================
// Page Controllers
// ==========================================

function showAlert(message, type = 'error') {
  const alertEl = document.getElementById('auth-alert');
  const alertText = document.getElementById('auth-alert-text');
  if (!alertEl || !alertText) return;

  alertText.textContent = message;
  alertEl.className = `auth-alert auth-alert-${type} is-visible`;
  
  const iconEl = alertEl.querySelector('.auth-alert-icon');
  if (iconEl) {
    iconEl.innerHTML = icon(type === 'success' ? 'checkCircle' : 'alertTriangle', { size: 18 });
  }
}

function hideAlert() {
  const alertEl = document.getElementById('auth-alert');
  if (alertEl) {
    alertEl.className = 'auth-alert';
  }
}

export function initLogin() {
  const form = document.getElementById('login-form');
  if (!form) return;

  if (isInAppBrowser()) {
    const banner = document.getElementById('inapp-browser-banner');
    if (banner) banner.style.display = 'flex';
  }

  const emailInput = document.getElementById('login-email');
  const passwordInput = document.getElementById('login-password');
  const rememberCheckbox = document.getElementById('login-remember');
  const submitBtn = document.getElementById('btn-login-submit');
  const btnText = document.getElementById('login-btn-text');
  const spinner = document.getElementById('login-spinner');
  const googleBtn = document.getElementById('btn-google-login');

  // Email/Password login submission
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAlert();

    const email = emailInput.value.trim();
    const password = passwordInput.value;
    const rememberMe = rememberCheckbox ? rememberCheckbox.checked : true;

    if (!email) {
      showAlert('Please enter your email address.');
      emailInput.focus();
      return;
    }
    if (!password) {
      showAlert('Please enter your password.');
      passwordInput.focus();
      return;
    }

    try {
      submitBtn.disabled = true;
      if (googleBtn) googleBtn.disabled = true;
      btnText.style.display = 'none';
      spinner.style.display = 'block';

      await loginWithEmail(email, password, rememberMe);
      toast.success('Signed in successfully!');
      window.location.hash = '#/dashboard';
    } catch (err) {
      console.error('Sign-in error:', err);
      showAlert(formatAuthError(err), 'error');
    } finally {
      submitBtn.disabled = false;
      if (googleBtn) googleBtn.disabled = false;
      btnText.style.display = 'inline';
      spinner.style.display = 'none';
    }
  });

  // Google Sign-In button click
  if (googleBtn) {
    googleBtn.addEventListener('click', async () => {
      hideAlert();
      try {
        googleBtn.disabled = true;
        submitBtn.disabled = true;
        const user = await signInWithGoogle();
        if (user) {
          toast.success(`Welcome back, ${escapeHtml(user.displayName || 'there')}!`);
          window.location.hash = '#/dashboard';
        }
      } catch (err) {
        console.error('Google sign-in error:', err);
        showAlert(formatAuthError(err), 'error');
      } finally {
        googleBtn.disabled = false;
        submitBtn.disabled = false;
      }
    });
  }

  return () => {};
}

export function initSignup() {
  const form = document.getElementById('signup-form');
  if (!form) return;

  if (isInAppBrowser()) {
    const banner = document.getElementById('inapp-browser-banner');
    if (banner) banner.style.display = 'flex';
  }

  const nameInput = document.getElementById('signup-name');
  const emailInput = document.getElementById('signup-email');
  const passwordInput = document.getElementById('signup-password');
  const confirmInput = document.getElementById('signup-confirm-password');
  const submitBtn = document.getElementById('btn-signup-submit');
  const btnText = document.getElementById('signup-btn-text');
  const spinner = document.getElementById('signup-spinner');
  const googleBtn = document.getElementById('btn-google-signup');

  // Email/Password signup submission
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAlert();

    const fullName = nameInput.value.trim();
    const email = emailInput.value.trim();
    const password = passwordInput.value;
    const confirmPassword = confirmInput.value;

    if (!fullName) {
      showAlert('Please enter your full name.');
      nameInput.focus();
      return;
    }
    if (!email || !email.includes('@')) {
      showAlert('Please enter a valid email address.');
      emailInput.focus();
      return;
    }
    if (!password || password.length < 6) {
      showAlert('Password must be at least 6 characters.');
      passwordInput.focus();
      return;
    }
    if (password !== confirmPassword) {
      showAlert('Passwords do not match. Please verify.');
      confirmInput.focus();
      return;
    }

    try {
      submitBtn.disabled = true;
      if (googleBtn) googleBtn.disabled = true;
      btnText.style.display = 'none';
      spinner.style.display = 'block';

      await signUpWithEmail(fullName, email, password);
      toast.success(`Welcome to StudyTracker, ${escapeHtml(fullName)}!`);
      window.location.hash = '#/dashboard';
    } catch (err) {
      console.error('Sign-up error:', err);
      showAlert(formatAuthError(err), 'error');
    } finally {
      submitBtn.disabled = false;
      if (googleBtn) googleBtn.disabled = false;
      btnText.style.display = 'inline';
      spinner.style.display = 'none';
    }
  });

  // Google Sign-Up button click
  if (googleBtn) {
    googleBtn.addEventListener('click', async () => {
      hideAlert();
      try {
        googleBtn.disabled = true;
        submitBtn.disabled = true;
        const user = await signInWithGoogle();
        if (user) {
          toast.success(`Welcome to StudyTracker, ${escapeHtml(user.displayName || 'there')}!`);
          window.location.hash = '#/dashboard';
        }
      } catch (err) {
        console.error('Google sign-up error:', err);
        showAlert(formatAuthError(err), 'error');
      } finally {
        googleBtn.disabled = false;
        submitBtn.disabled = false;
      }
    });
  }

  return () => {};
}

export function initForgotPassword() {
  const form = document.getElementById('forgot-form');
  if (!form) return;

  const emailInput = document.getElementById('forgot-email');
  const submitBtn = document.getElementById('btn-forgot-submit');
  const btnText = document.getElementById('forgot-btn-text');
  const spinner = document.getElementById('forgot-spinner');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAlert();

    const email = emailInput.value.trim();
    if (!email || !email.includes('@')) {
      showAlert('Please enter a valid email address.');
      emailInput.focus();
      return;
    }

    try {
      submitBtn.disabled = true;
      btnText.style.display = 'none';
      spinner.style.display = 'block';

      await sendPasswordReset(email);
      showAlert('Password reset email sent! Check your inbox for instructions.', 'success');
      form.reset();
    } catch (err) {
      console.error('Password reset error:', err);
      showAlert(formatAuthError(err), 'error');
    } finally {
      submitBtn.disabled = false;
      btnText.style.display = 'inline';
      spinner.style.display = 'none';
    }
  });

  return () => {};
}
