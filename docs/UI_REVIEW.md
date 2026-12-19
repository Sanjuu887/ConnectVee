# UI Review & Design System

ConnectVee uses a unified dual-theme design system across all four user-facing surfaces—**Portal (`5173`)**, **Authentication**, **Meeting Room (`5174`)**, **Smart Meeting Locker (`5174/locker`)**, and **Collaboration Workspace (`3000`)**. Theme selection (`light` / `dark`) is persisted in `localStorage` (`connectvee_theme`) and propagated cleanly across cross-origin navigation.

---

## Color Palettes & Typography

| Token Group | Studio Light Theme | Cinematic Dark Theme |
| --- | --- | --- |
| **Background Canvas** | `#E8EDF2` / `#DCE3EA` | `#04070B` / `#080D14` |
| **Primary Surfaces** | `#FFFFFF` / `#F5F8FA` | `#101824` / `#172333` (and obsidian `#0B111B` cards in Auth/Dashboard) |
| **Primary Text** | `#0A0F14` | `#FFFFFF` |
| **Secondary Text** | `#5A6572` | `#94A3B8` |
| **Primary Accent** | `#6CE5FF` / `#0284C7` | `#38BDF8` / `#7DD3FC` |
| **Typography** | **Clash Grotesk** & **Switzer** / **Inter** + **Martian Mono** (Portal), **Space Grotesk** / **Inter** + **JetBrains Mono** (Meeting), **Geist** / **Inter** (Collaboration) |

---

## Surface-by-Surface Implementation Summary

| Surface | Modules | Key UI & UX Design |
| --- | --- | --- |
| **Landing Page** | `frontend/portal/src/components/landing/*`, `styles/landing.css`, `styles/splash.css` | 3D animated Infinity **SplashScreen** with seamless FLIP handoff into `CinematicHero` (*"Meet Without Communication Barriers."*), floating glass `CinematicNavbar` (theme toggle + Sign In + Sign Up), scroll-driven `AboutSection`, 5-card `CapabilitiesSection`, synchronized scroll `HowItWorksSection` (`01 Connect`, `02 Communicate`, `03 Remember`), 4-layer `SignatureLayersSection`, `HorizontalShowcaseSection`, `FaqSection`, `DevelopedBySection` (Team MeetEX cards), `ContactBand`, `BrandTransitionSection`, and `CinematicFooter`. |
| **Authentication Pages** | `frontend/portal/src/components/auth/*Shell*`, `SignInPage.jsx`, `SignUpPage.jsx`, `EmailVerification.jsx`, `ForgotPassword.jsx`, `styles/auth.css` | Viewport-fitted 2-panel `AuthShell` pairing an interactive 3D Infinity brand stage (`AuthInfinity3D`) on the left with clean forms on the right; supports email/password, Google/Microsoft OAuth, password visibility toggles, resend cooldown feedback, and invite-URL preservation through login. |
| **Workspace Dashboard** | `frontend/portal/src/components/auth/Dashboard.jsx`, `styles/dashboard.css` | Structured layout with collapsible left sidebar (`Overview`, `Meetings`, `Schedule`, `Smart Locker` under Workspace; `Settings`, `Help & Support` under Preferences), top search & notification bar, `DashboardInfinityBadge`, quick meeting actions (**New Meeting**, **Join Meeting**, **Schedule Meeting**), upcoming schedules, recent history, and mobile navigation drawer. |
| **Pre-Join Lobby & Live Meeting** | `MeetingLobby.jsx`, `PreJoinStudio.jsx`, `MeetingUI.jsx`, `TopBar.jsx`, `BottomBar.jsx`, `VideoGrid.jsx`, `ConnectVeeLoader.jsx` | Streamlined `MeetingLobby` and `PreJoinStudio` with camera/mic device tests and **Normal / Inclusive** mode selection; balanced `MeetingUI` separating essential media controls (`BottomBar`), compact recording consent control, `LiveCaptionsBar`, and ConnectVee Intelligence tools (**Inclusive Mode**, **AI Assistant**, **Rewind / ReLive**, **Collaboration**) with animated panels and rounded drawer styling. |
| **Smart Meeting Locker & Detail** | `MeetingLockerPage.jsx`, `MeetingDetailPage.jsx`, `ShareControls.jsx` | Studio Light / Cinematic Dark archive with **Saved Recordings** and **Recent Meeting History** tabs (scrollable list, fixed controls), search bar, sort selector, ownership filters (`All`, `My Recordings`, `Shared`), clickable ConnectVee brand navigation back to the Portal Dashboard, two-column **50/50 Recording Detail** view (responsive video player + independently scrollable/expandable Summary & Transcript panel), UID share/revoke controls, and personal Locker password lock/unlock/reset modals. |
| **Collaboration Workspace** | `frontend/collaboration/src/app/`, `globals.css` | Synchronized Studio Light / Cinematic Dark HSL theme tokens (`--background`, `--card`, `--foreground`), room-scoped rich-text editor (`word-editor.tsx`), presentation view (`ppt-editor.tsx`), file tabs, and unified **Manage Access** controls. |
