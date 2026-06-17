import { createContext, useContext, useState, useEffect } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "../config/firebase";
import { getUserProfile } from "../services/authService";

const AuthContext = createContext();

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};

export const AuthProvider = ({ children }) => {
  const [currentUser, setCurrentUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);

      if (user) {
        // Firestore disabled - create basic profile from Firebase user
        const names = user.displayName?.split(" ") || ["User", ""];
        const firstName = names[0] || "U";
        const lastName = names.slice(1).join(" ");
        const firstInitial = firstName[0] || "";
        const lastInitial = lastName ? lastName[0] : "";
        setUserProfile({
          firstName,
          lastName,
          email: user.email,
          provider: user.providerData[0]?.providerId || "email",
          verified: user.emailVerified,
          initials: (firstInitial + lastInitial).toUpperCase() || "U",
          photoURL: user.photoURL || null,
        });
      } else {
        setUserProfile(null);
      }

      setLoading(false);
    });

    return unsubscribe;
  }, []);

  const value = {
    currentUser,
    userProfile,
    loading,
  };

  return (
    <AuthContext.Provider value={value}>
      {!loading && children}
    </AuthContext.Provider>
  );
};
