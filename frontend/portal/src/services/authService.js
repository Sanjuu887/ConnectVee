import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  sendEmailVerification,
  sendPasswordResetEmail,
  updatePassword,
  updateProfile,
} from "firebase/auth";
// Firestore imports disabled - not using database storage
import {
  auth,
  FIREBASE_PROJECT_ID,
  googleProvider,
  microsoftProvider,
} from "../config/firebase";
import { validateDisplayName } from "../utils/profile";
import { trackError, trackEvent } from "../utils/analytics";

export { validateDisplayName };

const TERMINAL_TOKEN_ERROR_CODES = new Set([
  "auth/user-token-expired",
  "auth/invalid-user-token",
  "auth/user-disabled",
  "auth/user-not-found",
  "auth/token-revoked",
]);

const VERIFY_COOLDOWN_KEY = "connectvee_verify_cooldowns";
const DEFAULT_VERIFY_COOLDOWN_SEC = 60;
const RATE_LIMIT_COOLDOWN_SEC = 120;
const memoryVerifyCooldowns = new Map();

function logFirebaseAuthError(operation, error, extra = {}) {
  const code = error?.code || "unknown";
  const level = code === "auth/too-many-requests" ? "warn" : "error";
  console[level](`[ConnectVee Auth] ${operation} failed`, {
    code,
    message: error?.message || "",
    ...extra,
  });
}

function normalizeEmailKey(email) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

function readCooldownMap() {
  try {
    const raw = sessionStorage.getItem(VERIFY_COOLDOWN_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function getVerificationCooldownRemaining(email) {
  const key = normalizeEmailKey(email);
  if (!key) return 0;
  const now = Date.now();
  const memUntil = memoryVerifyCooldowns.get(key) || 0;
  const storedUntil = Number(readCooldownMap()[key]) || 0;
  const until = Math.max(memUntil, storedUntil);
  return until > now ? Math.ceil((until - now) / 1000) : 0;
}

function setVerificationCooldown(email, seconds) {
  const key = normalizeEmailKey(email);
  if (!key || !seconds || seconds <= 0) return;
  const until = Date.now() + seconds * 1000;
  memoryVerifyCooldowns.set(key, until);
  try {
    const map = readCooldownMap();
    map[key] = until;
    sessionStorage.setItem(VERIFY_COOLDOWN_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function getAuthorizedAuthDomains() {
  const configuredAuthDomain = (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "").trim().toLowerCase();
  const extra = (import.meta.env.VITE_FIREBASE_AUTHORIZED_DOMAINS || "")
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
  const domains = new Set([
    "localhost",
    `${FIREBASE_PROJECT_ID}.firebaseapp.com`.toLowerCase(),
    `${FIREBASE_PROJECT_ID}.web.app`.toLowerCase(),
    ...extra,
  ]);
  if (configuredAuthDomain) domains.add(configuredAuthDomain);
  return domains;
}

export function getEmailVerificationActionCodeSettings() {
  const explicitUrl = (import.meta.env.VITE_FIREBASE_CONTINUE_URL || "").trim();
  const authorizedDomains = getAuthorizedAuthDomains();

  if (explicitUrl) {
    try {
      const parsed = new URL(explicitUrl);
      if (authorizedDomains.has(parsed.hostname.toLowerCase())) {
        return { url: parsed.href, handleCodeInApp: false };
      }
      console.warn("[ConnectVee Auth] Ignoring unauthorized VITE_FIREBASE_CONTINUE_URL host:", parsed.hostname);
    } catch {
      console.warn("[ConnectVee Auth] Ignoring invalid VITE_FIREBASE_CONTINUE_URL");
    }
  }

  if (typeof window === "undefined" || !window.location) return undefined;

  const { protocol, hostname, port, origin } = window.location;
  const normalizedHost = hostname.toLowerCase();

  if (authorizedDomains.has(normalizedHost)) {
    return { url: `${origin}/signin`, handleCodeInApp: false };
  }

  // Vite binds 0.0.0.0; map loopback IP access to localhost which is allowlisted in Firebase.
  if (
    (normalizedHost === "127.0.0.1" || normalizedHost === "[::1]" || normalizedHost === "::1") &&
    authorizedDomains.has("localhost")
  ) {
    const portSuffix = port ? `:${port}` : "";
    return { url: `${protocol}//localhost${portSuffix}/signin`, handleCodeInApp: false };
  }

  console.warn("[ConnectVee Auth] Host is not in Firebase authorized domains; using default Firebase verification handler.", {
    host: normalizedHost,
  });
  return undefined;
}

export function decodeJwtPayload(token) {
  if (typeof token !== "string" || token.split(".").length !== 3) return null;
  try {
    const segment = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = segment + "=".repeat((4 - (segment.length % 4)) % 4);
    return JSON.parse(atob(padded));
  } catch {
    return null;
  }
}

export function getFirebaseAuthErrorMessage(error, fallback = "Authentication failed. Please try again.") {
  const code = error?.code || "";
  if (code === "auth/too-many-requests") {
    return "Too many attempts. Please wait a couple of minutes before trying again.";
  }
  if (code === "auth/email-already-in-use") {
    return "An account with this email already exists. Try signing in instead.";
  }
  if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
    return "Incorrect email or password.";
  }
  if (code === "auth/invalid-email") {
    return "Please enter a valid email address.";
  }
  if (code === "auth/weak-password") {
    return "Password does not meet security requirements.";
  }
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
    return "Sign-in window was closed before completing authentication.";
  }
  if (code === "auth/network-request-failed") {
    return "Network error while contacting Firebase. Check your connection and try again.";
  }
  if (code === "auth/unauthorized-continue-uri" || code === "auth/invalid-continue-uri" || code === "auth/missing-continue-uri") {
    return "Verification redirect domain is not authorized in Firebase. Please contact support or try again later.";
  }
  if (code === "auth/quota-exceeded") {
    return "Daily email verification quota exceeded. Please try again later.";
  }
  if (TERMINAL_TOKEN_ERROR_CODES.has(code)) {
    return "Your session has expired. Please sign in again.";
  }
  return error?.message || fallback;
}

/**
 * Retrieve a fresh Firebase ID token matching the active Firebase project.
 * Forces refresh when expired/near-expiry or mismatched, and signs out stale IndexedDB sessions.
 */
export async function getValidIdToken(user = auth.currentUser, forceRefresh = false) {
  const activeUser = user || auth.currentUser;
  if (!activeUser) return null;

  try {
    let token = await activeUser.getIdToken(forceRefresh);
    let payload = decodeJwtPayload(token);
    const nowSec = Math.floor(Date.now() / 1000);
    const expectedIssuer = FIREBASE_PROJECT_ID ? `https://securetoken.google.com/${FIREBASE_PROJECT_ID}` : "";
    const wrongProject = Boolean(
      FIREBASE_PROJECT_ID && (payload?.aud !== FIREBASE_PROJECT_ID || payload?.iss !== expectedIssuer),
    );
    const nearExpiry = !payload?.exp || payload.exp <= nowSec + 60;

    if (!forceRefresh && (wrongProject || nearExpiry)) {
      token = await activeUser.getIdToken(true);
      payload = decodeJwtPayload(token);
    }

    if (
      !payload ||
      (FIREBASE_PROJECT_ID && (payload.aud !== FIREBASE_PROJECT_ID || payload.iss !== expectedIssuer)) ||
      !payload.exp ||
      payload.exp <= nowSec
    ) {
      await signOut(auth).catch(() => {});
      localStorage.removeItem("connectvee_user");
      try { sessionStorage.removeItem("connectvee_pending_verification"); } catch { /* ignore */ }
      return null;
    }

    return token;
  } catch (error) {
    if (TERMINAL_TOKEN_ERROR_CODES.has(error?.code)) {
      await signOut(auth).catch(() => {});
      localStorage.removeItem("connectvee_user");
      try { sessionStorage.removeItem("connectvee_pending_verification"); } catch { /* ignore */ }
      return null;
    }
    throw error;
  }
}

// Password validation
export const validatePassword = (password) => {
  const errors = [];
  if (password.length < 8)
    errors.push("Password must be at least 8 characters");
  if (!/[A-Z]/.test(password)) errors.push("Must include a capital letter");
  if (!/[0-9]/.test(password)) errors.push("Must include a number");
  if (!/[!@#$%^&*(),.?":{}|<>]/.test(password))
    errors.push("Must include a special character");
  return errors;
};

// Generate 6-digit verification code (kept for potential future use)
export const generateVerificationCode = () => {
  return Math.floor(100000 + Math.random() * 900000).toString();
};

// FIRESTORE DISABLED - Profile storage skipped
export const createUserProfile = async (userId, userData) => {
  console.log("Profile creation skipped (Firestore disabled):", userData);
  return Promise.resolve();
};

async function sendVerificationEmailForUser(user) {
  const actionCodeSettings = getEmailVerificationActionCodeSettings();
  let continueHost = "default";
  if (actionCodeSettings?.url) {
    try {
      continueHost = new URL(actionCodeSettings.url).hostname;
    } catch {
      continueHost = "invalid";
    }
  }
  try {
    if (actionCodeSettings) {
      await sendEmailVerification(user, actionCodeSettings);
    } else {
      await sendEmailVerification(user);
    }
    setVerificationCooldown(user.email, DEFAULT_VERIFY_COOLDOWN_SEC);
    return {
      success: true,
      cooldownSeconds: DEFAULT_VERIFY_COOLDOWN_SEC,
      message: "Verification email sent. Check your inbox and spam folder.",
    };
  } catch (error) {
    const code = error?.code || "";
    logFirebaseAuthError("sendEmailVerification", error, { continueHost });
    const cooldownSeconds = code === "auth/too-many-requests" ? RATE_LIMIT_COOLDOWN_SEC : 30;
    if (code === "auth/too-many-requests") {
      setVerificationCooldown(user.email, RATE_LIMIT_COOLDOWN_SEC);
    }
    return {
      success: false,
      code,
      cooldownSeconds,
      message: getFirebaseAuthErrorMessage(error, "Failed to send verification email."),
    };
  }
}

// Sign up with email
export const signUpWithEmail = async (email, password, firstName, lastName) => {
  let user = null;
  try {
    const passwordErrors = validatePassword(password);
    if (passwordErrors.length > 0) {
      return { success: false, errors: passwordErrors };
    }

    const userCredential = await createUserWithEmailAndPassword(
      auth,
      email,
      password,
    );
    user = userCredential.user;

    // Set displayName on the Firebase user so initials work everywhere
    const fullName = `${firstName} ${lastName}`.trim();
    if (fullName) {
      await updateProfile(user, { displayName: fullName });
    }
  } catch (error) {
    logFirebaseAuthError("signUpWithEmail", error);
    const code = error?.code || "";
    trackEvent("signup_failed", { feature: "auth", outcome: "failure", errorCode: code || "signup_error", pagePath: "/signup" });
    if (code && code !== "auth/weak-password" && code !== "auth/invalid-email") {
      trackError({ category: "auth_failure", message: `Signup failed (${code})`, endpoint: "/signup", feature: "auth" });
    }
    return {
      success: false,
      code,
      message: getFirebaseAuthErrorMessage(error, "Failed to create account"),
    };
  }

  // Send Firebase's built-in email verification after account creation so any
  // send failure does not leave the newly created account stuck on /signup.
  const verification = await sendVerificationEmailForUser(user);
  user.getIdToken().then((idToken) => {
    trackEvent("signup_success", { feature: "auth", outcome: "success", pagePath: "/signup", idToken });
  }).catch(() => {
    trackEvent("signup_success", { feature: "auth", outcome: "success", pagePath: "/signup" });
  });

  return {
    success: true,
    user,
    verificationSent: verification.success,
    verificationCode: verification.code || "",
    cooldownSeconds: verification.cooldownSeconds || 0,
    message: verification.success
      ? "Account created. Please check your email for verification."
      : verification.message,
  };
};

export const resendVerificationEmail = async (user = auth.currentUser) => {
  const activeUser = user || auth.currentUser;
  if (!activeUser) {
    return {
      success: false,
      code: "auth/no-current-user",
      message: "Session expired. Please sign in again to verify your email.",
    };
  }

  try {
    await activeUser.reload();
  } catch (reloadError) {
    const reloadCode = reloadError?.code || "";
    logFirebaseAuthError("reloadBeforeVerification", reloadError);
    if (TERMINAL_TOKEN_ERROR_CODES.has(reloadCode)) {
      await signOut(auth).catch(() => {});
      return {
        success: false,
        code: reloadCode,
        message: getFirebaseAuthErrorMessage(reloadError),
      };
    }
  }

  const current = auth.currentUser || activeUser;
  if (current.emailVerified) {
    return {
      success: true,
      alreadyVerified: true,
      user: current,
      message: "Your email is already verified.",
    };
  }

  const remaining = getVerificationCooldownRemaining(current.email);
  if (remaining > 0) {
    return {
      success: false,
      code: "auth/cooldown-active",
      cooldownSeconds: remaining,
      message: `Please wait ${remaining}s before requesting another verification email.`,
    };
  }

  return sendVerificationEmailForUser(current);
};

// Sign in with email
export const signInWithEmail = async (email, password) => {
  try {
    const userCredential = await signInWithEmailAndPassword(
      auth,
      email,
      password,
    );
    await userCredential.user.reload().catch(() => {});
    const current = auth.currentUser || userCredential.user;
    current.getIdToken().then((idToken) => {
      trackEvent("login_success", { feature: "auth", outcome: "success", pagePath: "/signin", idToken });
    }).catch(() => {
      trackEvent("login_success", { feature: "auth", outcome: "success", pagePath: "/signin" });
    });
    return {
      success: true,
      user: current,
      emailVerified: Boolean(current?.emailVerified),
    };
  } catch (error) {
    logFirebaseAuthError("signInWithEmail", error);
    const code = error?.code || "";
    trackEvent("login_failed", { feature: "auth", outcome: "failure", errorCode: code || "login_error", pagePath: "/signin" });
    if (code === "auth/too-many-requests" || code === "auth/network-request-failed") {
      trackError({ category: "auth_failure", message: `Login failed (${code})`, endpoint: "/signin", feature: "auth" });
    }
    return {
      success: false,
      code,
      message: getFirebaseAuthErrorMessage(error, "Incorrect email or password."),
    };
  }
};

// Sign in with Google
export const signInWithGoogle = async () => {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const user = result.user;
    const isNewUser = result._tokenResponse?.isNewUser || false;
    user.getIdToken().then((idToken) => {
      trackEvent(isNewUser ? "signup_success" : "login_success", { feature: "auth_google", outcome: "success", pagePath: "/signin", idToken });
    }).catch(() => {
      trackEvent(isNewUser ? "signup_success" : "login_success", { feature: "auth_google", outcome: "success", pagePath: "/signin" });
    });

    return { success: true, user, isNewUser };
  } catch (error) {
    const code = error?.code || "";
    if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
      trackEvent("login_failed", { feature: "auth_google", outcome: "failure", errorCode: code || "google_error", pagePath: "/signin" });
    }
    return {
      success: false,
      code,
      message: getFirebaseAuthErrorMessage(error, "Failed to sign in with Google"),
    };
  }
};

// Sign in with Microsoft
export const signInWithMicrosoft = async () => {
  try {
    const result = await signInWithPopup(auth, microsoftProvider);
    const user = result.user;

    const isNewUser = result._tokenResponse?.isNewUser || false;
    user.getIdToken().then((idToken) => {
      trackEvent(isNewUser ? "signup_success" : "login_success", { feature: "auth_microsoft", outcome: "success", pagePath: "/signin", idToken });
    }).catch(() => {
      trackEvent(isNewUser ? "signup_success" : "login_success", { feature: "auth_microsoft", outcome: "success", pagePath: "/signin" });
    });

    return { success: true, user, isNewUser };
  } catch (error) {
    const code = error?.code || "";
    if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
      trackEvent("login_failed", { feature: "auth_microsoft", outcome: "failure", errorCode: code || "microsoft_error", pagePath: "/signin" });
    }
    return {
      success: false,
      code,
      message: getFirebaseAuthErrorMessage(error, "Failed to sign in with Microsoft"),
    };
  }
};

// Logout
export const logout = async () => {
  try {
    await signOut(auth);
    localStorage.removeItem("connectvee_user");
    try { sessionStorage.removeItem("connectvee_pending_verification"); } catch { /* ignore */ }
    return { success: true };
  } catch (error) {
    return { success: false, message: getFirebaseAuthErrorMessage(error) };
  }
};

// Send password reset email
export const sendPasswordReset = async (email) => {
  try {
    await sendPasswordResetEmail(auth, email);
    return { success: true, message: "Password reset email sent" };
  } catch (error) {
    logFirebaseAuthError("sendPasswordReset", error);
    return {
      success: false,
      code: error?.code || "",
      message: getFirebaseAuthErrorMessage(error, "Failed to send password reset email."),
    };
  }
};

// Reset password with code
export const resetPasswordWithCode = async (newPassword) => {
  try {
    const user = auth.currentUser;
    if (!user) {
      return { success: false, message: "No user logged in" };
    }

    const passwordErrors = validatePassword(newPassword);
    if (passwordErrors.length > 0) {
      return { success: false, errors: passwordErrors };
    }

    await updatePassword(user, newPassword);
    return { success: true, message: "Password updated successfully" };
  } catch (error) {
    console.error("Password update error:", error);
    return { success: false, message: error.message };
  }
};

// Re-authenticate the signed-in user with their main ConnectVee password (never sent to our backend)
export const reauthenticateWithAccountPassword = async (password) => {
  const user = auth.currentUser;
  if (!user || !user.email) {
    return { success: false, message: "No signed-in email account found. Please sign in again." };
  }
  if (!password) {
    return { success: false, message: "Enter your ConnectVee account password." };
  }
  try {
    const credential = EmailAuthProvider.credential(user.email, password);
    await reauthenticateWithCredential(user, credential);
    const token = await user.getIdToken(true);
    return { success: true, token };
  } catch (error) {
    logFirebaseAuthError("reauthenticateWithAccountPassword", error);
    const code = error?.code || "";
    if (code === "auth/invalid-credential" || code === "auth/wrong-password") {
      return { success: false, code, message: "Incorrect ConnectVee account password. Please try again." };
    }
    return {
      success: false,
      code,
      message: getFirebaseAuthErrorMessage(error, "Could not verify your ConnectVee account password."),
    };
  }
};

// Re-authenticate OAuth-only users (Google / Microsoft) to obtain a fresh auth_time token
export const reauthenticateWithOAuth = async (providerId = "google.com") => {
  const user = auth.currentUser;
  if (!user) {
    return { success: false, message: "Session expired. Please sign in again." };
  }
  try {
    const provider = providerId === "microsoft.com" ? microsoftProvider : googleProvider;
    await reauthenticateWithPopup(user, provider);
    const token = await user.getIdToken(true);
    return { success: true, token };
  } catch (error) {
    logFirebaseAuthError("reauthenticateWithOAuth", error, { providerId });
    return {
      success: false,
      code: error?.code || "",
      message: getFirebaseAuthErrorMessage(error, "Could not verify your account identity."),
    };
  }
};

// Update the signed-in Firebase user's displayName and refresh ID token so the
// updated "name" claim immediately propagates to Portal, Meeting, Smart Locker,
// and backend room creation/participant displays without altering UID or email.
export const updateUserDisplayName = async (newName, user = auth.currentUser) => {
  const activeUser = user || auth.currentUser;
  if (!activeUser) {
    return {
      success: false,
      message: "Session expired. Please sign in again.",
    };
  }
  const check = validateDisplayName(newName);
  if (!check.valid) {
    return { success: false, message: check.message };
  }
  try {
    await updateProfile(activeUser, { displayName: check.value });
    await activeUser.reload().catch(() => {});
    const refreshedUser = auth.currentUser || activeUser;
    await refreshedUser.getIdToken(true).catch(() => {});
    return {
      success: true,
      user: refreshedUser,
      displayName: check.value,
      message: "Display name updated.",
    };
  } catch (error) {
    logFirebaseAuthError("updateUserDisplayName", error);
    return {
      success: false,
      code: error?.code || "",
      message: getFirebaseAuthErrorMessage(error, "Could not update display name. Please try again."),
    };
  }
};

// FIRESTORE DISABLED - Returns Firebase user data instead
export const getUserProfile = async () => {
  // Firestore disabled - no custom profile data
  return {
    success: false,
    message: "Firestore disabled - using Firebase auth data only",
  };
};
