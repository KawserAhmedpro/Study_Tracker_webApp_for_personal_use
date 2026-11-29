/**
 * StudyTracker — Main Application Bootstrap & Router
 * User authentication, route guards, and Cloud Firestore integration.
 */

import { icon } from './components/icons.js';
import { toast } from './components/toast.js';
import { timerService } from './services/timerService.js';
import { onAuthStateChange, logOut, getCurrentUser, checkRedirectResult } from './firebase/firebaseAuth.js';
import { getSettings, saveSettings } from './firebase/firestoreService.js';
import { renderDashboard, initDashboard } from './pages/dashboard.js';
import { renderPlanner, initPlanner } from './pages/planner.js';
import { renderTimer, initTimer } from './pages/timer.js';
import { renderHistory, initHistory } from './pages/history.js';
import { renderStatistics, initStatistics } from './pages/statistics.js';
import { renderSettings, initSettings } from './pages/settings.js';
import {
  renderLogin,
  initLogin,
  renderSignup,
  initSignup,
  renderForgotPassword,
  initForgotPassword
} from './pages/auth.js';

const AUTH_ROUTES = ['login', 'signup', 'forgot-password'];
const APP_ROUTES = ['dashboard', 'planner', 'timer', 'history', 'statistics', 'settings'];

class App {
  constructor() {
    this.currentRoute = 'dashboard';
    this.currentCleanup = null;
    this.currentUser = null;
    this.authReady = false;
    this.themePreference = this._detectInitialThemePreference();
    this.theme = this._resolveTheme(this.themePreference);
    this._initMediaListener();
  }

  async init() {
    this._applyResolvedTheme(this.theme);
    this._initMobileIcons();
    this._initThemeToggle();
    this._initLogoutButton();

    // Check for Google Sign-In redirect result if returning from a redirect
    try {
      await checkRedirectResult();
    } catch (err) {
      console.warn('Pending redirect check error:', err);
    }

    // Listen to Firebase authentication state
    onAuthStateChange(async (user) => {
      this.currentUser = user;
      this.authReady = true;
      this._updateHeaderAuthState(user);

      if (user) {
        // Authenticated: initialize active session recovery & sync settings
        try {
          const restored = await timerService.init();
          if (restored) {
            if (timerService.status === 'running') {
              toast.info(`Active study session for "${timerService.subject?.name || 'Subject'}" was restored.`);
            } else if (timerService.status === 'completed') {
              toast.info(`Unsaved completed session for "${timerService.subject?.name || 'Subject'}" was restored.`);
            }
          }
        } catch (err) {
          console.warn('Active session recovery notice:', err);
        }

        // Sync settings from Firestore if available
        try {
          const userSettings = await getSettings();
          if (userSettings && userSettings.theme && userSettings.theme !== this.themePreference) {
            this._applyTheme(userSettings.theme);
          }
        } catch (_) {}

        // If currently on an auth route, redirect to dashboard
        const currentHash = this._getCleanHash();
        if (AUTH_ROUTES.includes(currentHash)) {
          window.location.hash = '#/dashboard';
          return;
        }
      } else {
        // Unauthenticated: if attempting to visit a private route, redirect to login
        const currentHash = this._getCleanHash();
        if (APP_ROUTES.includes(currentHash)) {
          window.location.hash = '#/login';
          return;
        }
      }

      this._handleRoute();
    });

    this._initRouter();
    this._initServiceWorker();

    // Global error listener for friendly user reporting
    window.addEventListener('error', (e) => {
      console.error('StudyTracker uncaught error:', e.error);
    });

    window.addEventListener('unhandledrejection', (e) => {
      console.error('StudyTracker unhandled rejection:', e.reason);
    });
  }

  _initServiceWorker() {
    if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
      let refreshing = false;

      // When a new service worker version activates and claims clients, auto-reload once to show latest code
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!refreshing) {
          refreshing = true;
          window.location.reload();
        }
      });

      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js')
          .then((reg) => {
            // Check for updates on every visit
            reg.update();

            // When new version is installing, activate it immediately
            reg.addEventListener('updatefound', () => {
              const newWorker = reg.installing;
              if (newWorker) {
                newWorker.addEventListener('statechange', () => {
                  if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                    newWorker.postMessage({ type: 'SKIP_WAITING' });
                  }
                });
              }
            });
          })
          .catch((err) => {
            console.warn('StudyTracker ServiceWorker registration skipped/failed:', err);
          });
      });
    }
  }

  _initLogoutButton() {
    const btn = document.getElementById('btn-auth-logout');
    if (btn) {
      btn.addEventListener('click', async () => {
        try {
          // Clear active timer state from memory and local storage
          try {
            timerService._resetState();
          } catch (_) {}
          localStorage.removeItem('studytracker_active_session');
          if (this.currentUser?.uid) {
            localStorage.removeItem(`studytracker_active_session_${this.currentUser.uid}`);
          }

          // Tear down any active view cleanup handlers
          if (typeof this.currentCleanup === 'function') {
            try {
              this.currentCleanup();
            } catch (_) {}
            this.currentCleanup = null;
          }

          await logOut();
          toast.info('You have been signed out.');
          window.location.hash = '#/login';
        } catch (err) {
          console.error('Logout error:', err);
          toast.error('Failed to log out. Please try again.');
        }
      });
    }
  }

  _updateHeaderAuthState(user) {
    const desktopNav = document.querySelector('.header-nav');
    const mobileNav = document.querySelector('.mobile-nav');
    const userSection = document.getElementById('header-user-section');
    const userNameEl = document.getElementById('header-user-name');
    const userAvatarEl = document.getElementById('header-user-avatar');
    const brandLink = document.querySelector('.brand');

    if (user) {
      if (desktopNav) desktopNav.style.display = 'flex';
      if (mobileNav) mobileNav.style.display = 'flex';
      if (brandLink) brandLink.href = '#/dashboard';

      if (userSection) {
        userSection.style.display = 'flex';
        const displayName = user.displayName || user.email?.split('@')[0] || 'User';
        if (userNameEl) userNameEl.textContent = displayName;
        if (userAvatarEl) {
          if (user.photoURL) {
            userAvatarEl.innerHTML = `<img src="${user.photoURL}" alt="${displayName}" style="width: 100%; height: 100%; border-radius: 50%; object-fit: cover;" referrerpolicy="no-referrer" />`;
          } else {
            userAvatarEl.textContent = displayName.charAt(0).toUpperCase();
          }
        }
      }
    } else {
      if (desktopNav) desktopNav.style.display = 'none';
      if (mobileNav) mobileNav.style.display = 'none';
      if (userSection) userSection.style.display = 'none';
      if (brandLink) brandLink.href = '#/login';
    }
  }

  // ==========================================
  // Theme Management (Light, Dark, System)
  // ==========================================

  _detectInitialThemePreference() {
    const savedPref = localStorage.getItem('studytracker_theme_pref');
    if (savedPref === 'light' || savedPref === 'dark' || savedPref === 'system') {
      return savedPref;
    }
    const legacy = localStorage.getItem('studytracker_theme');
    if (legacy === 'dark' || legacy === 'light') {
      return legacy;
    }
    return 'system';
  }

  _resolveTheme(pref) {
    if (pref === 'dark' || pref === 'light') {
      return pref;
    }
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
    return 'light';
  }

  _initMediaListener() {
    if (window.matchMedia) {
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      media.addEventListener('change', (e) => {
        if (this.themePreference === 'system') {
          this._applyResolvedTheme(e.matches ? 'dark' : 'light');
        }
      });
    }
  }

  _applyTheme(preference) {
    this.themePreference = preference;
    localStorage.setItem('studytracker_theme_pref', preference);
    localStorage.setItem('studytracker_theme', preference);

    const resolved = this._resolveTheme(preference);
    this._applyResolvedTheme(resolved);

    // Sync to Firestore if authenticated
    if (this.currentUser) {
      saveSettings({ theme: preference }).catch(() => {});
    }
  }

  _applyResolvedTheme(theme) {
    this.theme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    this._updateThemeButton();
    window.dispatchEvent(new CustomEvent('studytracker:theme-changed', { detail: { theme } }));
  }

  toggleTheme() {
    const next = this.theme === 'dark' ? 'light' : 'dark';
    this._applyTheme(next);
  }

  _updateThemeButton() {
    const btn = document.getElementById('btn-theme-toggle');
    if (!btn) return;
    const isDark = this.theme === 'dark';
    btn.innerHTML = icon(isDark ? 'sun' : 'moon', { size: 20 });
    btn.setAttribute('aria-label', `Switch to ${isDark ? 'light' : 'dark'} mode`);
    btn.title = `Switch to ${isDark ? 'light' : 'dark'} mode`;
  }

  _initThemeToggle() {
    const btn = document.getElementById('btn-theme-toggle');
    if (btn) {
      this._updateThemeButton();
      btn.addEventListener('click', () => {
        this.toggleTheme();
      });
    }
  }

  // ==========================================
  // Navigation & Router
  // ==========================================

  _initMobileIcons() {
    const iconMap = {
      'm-icon-dashboard': 'dashboard',
      'm-icon-planner': 'planner',
      'm-icon-timer': 'timer',
      'm-icon-history': 'history',
      'm-icon-statistics': 'statistics',
      'm-icon-settings': 'settings'
    };

    for (const [id, iconName] of Object.entries(iconMap)) {
      const el = document.getElementById(id);
      if (el) {
        el.innerHTML = icon(iconName, { size: 20 });
      }
    }
  }

  _initRouter() {
    window.addEventListener('hashchange', () => this._handleRoute());
  }

  _getCleanHash() {
    const hash = window.location.hash || '';
    return hash.replace(/^#\/?/, '').split('?')[0].toLowerCase();
  }

  _parseRoute() {
    const clean = this._getCleanHash();

    // If unauthenticated: only allow auth routes, default to login
    if (!this.currentUser) {
      if (AUTH_ROUTES.includes(clean)) {
        return clean;
      }
      return 'login';
    }

    // If authenticated: only allow app routes, default to dashboard
    if (APP_ROUTES.includes(clean)) {
      return clean;
    }
    return 'dashboard';
  }

  _handleRoute() {
    if (!this.authReady) {
      return; // Wait until initial auth state is resolved
    }

    const clean = this._getCleanHash();

    // Auth Guard check
    if (!this.currentUser && APP_ROUTES.includes(clean)) {
      window.location.hash = '#/login';
      return;
    }
    if (this.currentUser && AUTH_ROUTES.includes(clean)) {
      window.location.hash = '#/dashboard';
      return;
    }

    const route = this._parseRoute();
    this.currentRoute = route;

    // Update active states on nav items
    document.querySelectorAll('.nav-link, .mobile-nav-item').forEach((el) => {
      if (el.getAttribute('data-route') === route) {
        el.classList.add('active');
        el.setAttribute('aria-current', 'page');
      } else {
        el.classList.remove('active');
        el.removeAttribute('aria-current');
      }
    });

    // Render view
    this._renderView(route);
  }

  _renderView(route) {
    const container = document.getElementById('view-container');
    if (!container) return;

    if (typeof this.currentCleanup === 'function') {
      try {
        this.currentCleanup();
      } catch (err) {
        console.warn('StudyTracker error during view cleanup:', err);
      }
      this.currentCleanup = null;
    }

    window.scrollTo({ top: 0, behavior: 'instant' });

    switch (route) {
      // Auth routes
      case 'login':
        container.innerHTML = renderLogin();
        this.currentCleanup = initLogin();
        break;
      case 'signup':
        container.innerHTML = renderSignup();
        this.currentCleanup = initSignup();
        break;
      case 'forgot-password':
        container.innerHTML = renderForgotPassword();
        this.currentCleanup = initForgotPassword();
        break;

      // Protected App routes
      case 'dashboard':
        container.innerHTML = renderDashboard();
        this.currentCleanup = initDashboard();
        break;
      case 'planner':
        container.innerHTML = renderPlanner();
        this.currentCleanup = initPlanner();
        break;
      case 'timer':
        container.innerHTML = renderTimer();
        this.currentCleanup = initTimer();
        break;
      case 'history':
        container.innerHTML = renderHistory();
        this.currentCleanup = initHistory();
        break;
      case 'statistics':
        container.innerHTML = renderStatistics();
        this.currentCleanup = initStatistics();
        break;
      case 'settings':
        container.innerHTML = renderSettings();
        this.currentCleanup = initSettings();
        break;
      default:
        container.innerHTML = this.currentUser ? renderDashboard() : renderLogin();
        this.currentCleanup = this.currentUser ? initDashboard() : initLogin();
        break;
    }
  }
}

// Bootstrap application on DOM ready or immediately if already loaded
function bootstrap() {
  if (!window.__studyTrackerApp) {
    window.__studyTrackerApp = new App();
    window.__studyTrackerApp.init();
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
