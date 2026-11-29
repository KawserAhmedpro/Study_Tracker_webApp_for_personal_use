# StudyTracker — System Architecture & Technical Specification

> **A modern, personal study time tracker web application built with vanilla JavaScript (ES Modules), modern CSS, Firebase Authentication, Cloud Firestore, and Progressive Web App (PWA) standards.**

---

## 1. High-Level Architecture Overview

StudyTracker features a clean, user-scoped cloud architecture powered by **Firebase Authentication** and **Google Cloud Firestore**. Every user's study records, subjects, planned tasks, active timer states, and settings are isolated under their own authenticated UID (`users/{userId}/*`).

```mermaid
graph TD
    subgraph BrowserClient["Browser Client / Device"]
        subgraph PresentationLayer["Presentation Layer (SPA)"]
            Router["Hash Router & Auth Guard (#/login, #/dashboard, ...)"]
            Views["Views (Auth, Dashboard, Planner, Timer, History, Stats, Settings)"]
            Components["Components (Modals, Toast, Icons, Local Chart.js)"]
        end

        subgraph EventBus["Event-Driven Reactivity (CustomEvents)"]
            Evt1["studytracker:sessions-changed"]
            Evt2["studytracker:subjects-changed"]
            Evt3["studytracker:tasks-changed"]
            Evt4["studytracker:settings-changed"]
            Evt5["studytracker:theme-changed"]
        end

        subgraph ServiceLayer["Domain & Business Logic Layer"]
            AuthSvc["firebaseAuth<br/>(Signup, Login, Logout, Reset)"]
            StudySvc["studyService<br/>(Sessions CRUD & Timestamps)"]
            PlannerSvc["plannerService<br/>(Daily Planner, Goals, Progress)"]
            SubjSvc["subjectService<br/>(Subjects, Colors, Safe Archiving)"]
            TimerSvc["timerService<br/>(Precision Timer & Active Session)"]
            StatsSvc["statisticsService<br/>(Streaks, KPIs, Inspector)"]
            BackupSvc["backupService<br/>(JSON Export/Import & Batch Writes)"]
        end

        subgraph LocalCacheLayer["Offline Shell & Cache"]
            SW["Service Worker (sw.js - v1)<br/>App Shell Cache (Bypasses Firebase)"]
            LS["LocalStorage<br/>(Active timer instant cache & Theme pref)"]
        end
    end

    subgraph FirebaseCloud["Google Cloud / Firebase Backend"]
        FirebaseAuth["Firebase Authentication<br/>(Email/Password, Persistence)"]
        FirestoreDB[("Cloud Firestore<br/>users/{userId}/profile/main<br/>users/{userId}/settings/main<br/>users/{userId}/subjects/{subjectId}<br/>users/{userId}/studySessions/{sessionId}<br/>users/{userId}/plannedTasks/{taskId}<br/>users/{userId}/activeSession/current")]
        Rules["firestore.rules<br/>(Strict user-scoped data isolation)"]
    end

    Router --> Views
    Views --> Components
    Views --> ServiceLayer
    ServiceLayer --> AuthSvc
    ServiceLayer --> EventBus
    AuthSvc --> FirebaseAuth
    ServiceLayer --> FirestoreDB
    Rules -.-> FirestoreDB
    EventBus -.-> Views
    SW -.-> PresentationLayer
```

---

## 2. Directory & Module Structure

```
d:\study tracker\
├── index.html                   # Main SPA shell (Navigation, User Header, Modals, Mount)
├── manifest.json                # PWA manifest metadata
├── sw.js                        # Service Worker (PWA application shell caching)
├── firestore.rules              # Cloud Firestore security rules (User isolation enforcement)
├── firestore.indexes.json       # Composite query index definitions
├── run_tests.py                 # Automated testing runner (Python + Headless Chrome)
├── test_firebase_migration.html # Complete test suite (81 tests covering all features)
│
├── assets/
│   ├── icons/                   # SVG and PWA application icons (192px, 512px)
│   └── lib/
│       └── chart.umd.min.js     # Local offline Chart.js build
│
├── css/                         # Vanilla CSS Design System (Light/Dark themes)
│   ├── main.css                 # Design tokens, variables, typography, header, mobile nav
│   ├── auth.css                 # Auth card, inputs, tabs, alerts, user profile pill
│   ├── dashboard.css            # Hero metrics cards, daily goal gauge, subject breakdown
│   ├── planner.css              # Date navigation, planned tasks, priority chips, progress
│   ├── timer.css                # Analog-styled timer ring, digital readout, mode controls
│   ├── history.css              # Date-grouped study log, filter toolbar, session items
│   ├── statistics.css           # Visual charts, Daily Study Inspector, Day-by-Day breakdown
│   └── settings.css             # Daily goal settings, subjects management, backup tools
│
└── js/
    ├── app.js                   # Application Entrypoint, SPA Router, Auth Guards, Theme
    │
    ├── firebase/                # Centralized Firebase Modular SDK Layer
    │   ├── firebaseConfig.js    # Firebase App, Auth, and Firestore initialization
    │   ├── firebaseAuth.js      # Signup, Login with Remember Me, Logout, Password Reset
    │   └── firestoreService.js  # User-scoped Cloud Firestore CRUD and batch operations
    │
    ├── models/                  # Data Models & Schema Validators
    │   └── validators.js        # Strict validators for Subject, Session, Settings, Task
    │
    ├── services/                # Domain Business Logic Layer
    │   ├── studyService.js      # Session CRUD, canonical seconds, taskId associations
    │   ├── plannerService.js    # Daily planned tasks, target progress, completion rates
    │   ├── subjectService.js    # Subject CRUD, archiving protection, color palette
    │   ├── timerService.js      # Precision timer, active session recovery, task linking
    │   ├── statisticsService.js # Streaks (with midnight crossing), 7/30-day KPIs
    │   └── backupService.js     # JSON export, schema validation, batch import
    │
    ├── components/              # Reusable UI Components
    │   ├── icons.js             # Inline SVG icon generator
    │   ├── toast.js             # Toast notification queue
    │   ├── modal.js             # Accessible modal dialog container
    │   ├── taskModal.js         # Task creator & editor, Plan Again dialog
    │   ├── subjectModal.js      # Subject creator & editor with color picker
    │   ├── sessionModal.js      # Manual study session logger & editor
    │   └── importModal.js       # Backup file inspection and confirmation modal
    │
    ├── pages/                   # Routed View Controllers
    │   ├── auth.js              # Login, Signup, and Forgot Password view & controller
    │   ├── dashboard.js         # Dashboard overview, streak cards, goal gauge
    │   ├── planner.js           # Daily study planner, date picker, task completion
    │   ├── timer.js             # Active timer view, stopwatch & pomodoro controls
    │   ├── history.js           # Filterable study log grouped by date
    │   ├── statistics.js        # Charts, KPIs, Daily Study Inspector
    │   └── settings.js          # Cloud configuration, goals, subjects list, backup
    │
    └── utils/                   # Pure Utilities
        ├── dateUtils.js         # Timezone-safe local calendar dates (YYYY-MM-DD)
        ├── timeUtils.js         # Canonical seconds formatting
        ├── formatUtils.js       # XSS sanitization (escapeHtml)
        └── idUtils.js           # Cryptographically secure UUID generation
```

---

## 3. Core Architectural Subsystems

### 3.1. Client-Side Hash Router & Authentication Guards
* **Auth Routes:** `#/login`, `#/signup`, `#/forgot-password`.
* **Protected Routes:** `#/dashboard`, `#/planner`, `#/timer`, `#/history`, `#/statistics`, `#/settings`.
* **Auth Guard Mechanism:**
  - Evaluated on every route change and auth state transition (`onAuthStateChange`).
  - Unauthenticated users attempting to access protected routes are immediately redirected to `#/login`.
  - Authenticated users attempting to visit auth pages are automatically routed to `#/dashboard`.
  - Dynamically updates header navigation, user profile pill, and logout button visibility.

### 3.2. Cloud Firestore Data Architecture
All documents are strictly scoped under the authenticated user's UID (`users/{userId}`):

| Path | Document ID | Purpose |
| :--- | :--- | :--- |
| `users/{userId}` | UID | User profile: display name, registered email, photoURL, auth provider, created and last login timestamps |
| `users/{userId}/settings/main` | `main` | User settings (daily goal canonical seconds, theme preference) |
| `users/{userId}/subjects/{subjectId}` | UUID | Subject categories, custom colors, and archive status |
| `users/{userId}/studySessions/{sessionId}` | UUID | Completed study sessions with canonical durations, timestamps, and task IDs |
| `users/{userId}/plannedTasks/{taskId}` | UUID | Daily planned study tasks, target durations, priorities, completion status |
| `users/{userId}/activeSession/current` | `current` | Live active timer session state for cross-device/refresh recovery |

### 3.3. Security Rules (`firestore.rules`)
```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if false;
    }
    match /users/{userId} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
      match /{subcollection}/{documentId} {
        allow read, write: if request.auth != null && request.auth.uid == userId;
      }
    }
  }
}
```

### 3.4. Timer Engine & Active Session Resilience
* **Timestamp-Based Precision:** Calculates elapsed time using `Math.floor((Date.now() - startTime) / 1000)` rather than relying on drift-prone tick counters.
* **Cloud & Local Recovery:** When the timer starts, the active state is written to Firestore (`users/{userId}/activeSession/current`) and mirrored in `localStorage` for instantaneous zero-latency reload recovery.
* **Automatic Cleanup:** When the study session is saved or discarded, both the Firestore document and local cache are cleanly deleted.

### 3.5. Daily Study Planner & Target Tracker
* **Dual Completion System:**
  - **Method A (Manual):** Direct checkbox/button toggle with timestamp tracking and undo capability.
  - **Method B (Timer-Integrated):** Direct timer launch from planned tasks with progress tracking against target duration.
* **Recurring Plans (Plan Again):** Creates a new occurrence for another date referencing `sourceTaskId` without mutating historical records.

### 3.6. Backup & Restore (JSON Portability)
* **Export:** Exports the user's complete Firestore profile, settings, subjects, sessions, and planned tasks into a structured JSON file (`schemaVersion: 2`, `platform: "firebase-firestore"`).
* **Import:** Supports both `merge` (deterministic deduplication and ID-based upsert) and `replace` (clears user subcollections and batch-writes imported records using Firestore `writeBatch`).

---

## 4. Automated Verification Suite

Run the full automated test suite via terminal:
```powershell
python run_tests.py test_firebase_migration.html
```

**Results:**
- **Total Tests:** 81
- **Passed:** 81
- **Failed:** 0
- **Pass Rate:** 100%
