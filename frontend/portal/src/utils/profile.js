export const DISPLAY_NAME_MIN_LEN = 2;
export const DISPLAY_NAME_MAX_LEN = 50;

export function normalizeDisplayName(raw) {
  if (typeof raw !== "string") return "";
  return raw.trim().replace(/\s+/g, " ");
}

export function validateDisplayName(raw) {
  if (typeof raw !== "string") {
    return { valid: false, value: "", message: "Display name cannot be empty." };
  }
  if (/[\u0000-\u001F\u007F]/.test(raw.trim())) {
    return { valid: false, value: "", message: "Display name contains invalid characters." };
  }
  const value = normalizeDisplayName(raw);
  if (!value) {
    return { valid: false, value: "", message: "Display name cannot be empty." };
  }
  if (value.length < DISPLAY_NAME_MIN_LEN) {
    return {
      valid: false,
      value,
      message: `Display name must be at least ${DISPLAY_NAME_MIN_LEN} characters.`,
    };
  }
  if (value.length > DISPLAY_NAME_MAX_LEN) {
    return {
      valid: false,
      value,
      message: `Display name must be ${DISPLAY_NAME_MAX_LEN} characters or fewer.`,
    };
  }
  return { valid: true, value, message: "" };
}

export function buildUserProfileFromFirebaseUser(activeUser) {
  const normalized = normalizeDisplayName(activeUser?.displayName || "");
  const parts = normalized ? normalized.split(" ") : ["User"];
  const firstName = parts[0] || "U";
  const lastName = parts.slice(1).join(" ");
  const firstInitial = firstName[0] || "";
  const lastInitial = lastName ? lastName[0] : "";
  return {
    firstName,
    lastName,
    displayName: normalized || firstName,
    email: activeUser?.email || "",
    provider: activeUser?.providerData?.[0]?.providerId || "email",
    verified: Boolean(activeUser?.emailVerified),
    initials: (firstInitial + lastInitial).toUpperCase() || "U",
    photoURL: activeUser?.photoURL || null,
  };
}
