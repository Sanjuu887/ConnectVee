import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  sendEmailVerification,
  sendPasswordResetEmail,
  updatePassword,
  updateProfile,
  reauthenticateWithCredential,
  EmailAuthProvider,
} from "firebase/auth";
// Firestore imports disabled - not using database storage
import { auth, googleProvider, microsoftProvider } from "../config/firebase";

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

// Sign up with email
export const signUpWithEmail = async (email, password, firstName, lastName) => {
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
    const user = userCredential.user;

    // Set displayName on the Firebase user so initials work everywhere
    const fullName = `${firstName} ${lastName}`.trim();
    await updateProfile(user, { displayName: fullName });
    console.log("User created with displayName:", fullName);

    // Send Firebase's built-in email verification
    await sendEmailVerification(user);

    return {
      success: true,
      user,
      message: "Account created. Please check your email for verification.",
    };
  } catch (error) {
    console.error("Sign up error:", error);
    return {
      success: false,
      message: error.message || "Failed to create account",
    };
  }
};

// Sign in with email
export const signInWithEmail = async (email, password) => {
  try {
    const userCredential = await signInWithEmailAndPassword(
      auth,
      email,
      password,
    );
    return { success: true, user: userCredential.user };
  } catch (error) {
    console.error("Sign in error:", error);
    let message = "Incorrect email or password";
    if (error.code === "auth/user-not-found") {
      message = "No account found with this email";
    } else if (error.code === "auth/wrong-password") {
      message = "Incorrect email or password";
    }
    return { success: false, message };
  }
};

// Sign in with Google
export const signInWithGoogle = async () => {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const user = result.user;

    // Firestore disabled - profile check skipped
    const isNewUser = result._tokenResponse?.isNewUser || false;
    console.log("Google sign-in:", { user: user.email, isNewUser });

    return { success: true, user, isNewUser };
  } catch (error) {
    console.error("Google sign in error:", error);
    return {
      success: false,
      message: error.message || "Failed to sign in with Google",
    };
  }
};

// Sign in with Microsoft
export const signInWithMicrosoft = async () => {
  try {
    const result = await signInWithPopup(auth, microsoftProvider);
    const user = result.user;

    // Firestore disabled - profile check skipped
    const isNewUser = result._tokenResponse?.isNewUser || false;
    console.log("Microsoft sign-in:", { user: user.email, isNewUser });

    return { success: true, user, isNewUser };
  } catch (error) {
    console.error("Microsoft sign in error:", error);
    return {
      success: false,
      message: error.message || "Failed to sign in with Microsoft",
    };
  }
};

// Logout
export const logout = async () => {
  try {
    await signOut(auth);
    return { success: true };
  } catch (error) {
    console.error("Logout error:", error);
    return { success: false, message: error.message };
  }
};

// Send password reset email
export const sendPasswordReset = async (email) => {
  try {
    await sendPasswordResetEmail(auth, email);
    return { success: true, message: "Password reset email sent" };
  } catch (error) {
    console.error("Password reset error:", error);
    return { success: false, message: error.message };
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

// FIRESTORE DISABLED - Returns Firebase user data instead
export const getUserProfile = async (userId) => {
  // Firestore disabled - no custom profile data
  return {
    success: false,
    message: "Firestore disabled - using Firebase auth data only",
  };
};
