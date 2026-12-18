import { createContext, useContext, useState, useEffect } from "react";
import { onIdTokenChanged } from "firebase/auth";
import { auth } from "../config/firebase";
import { getValidIdToken } from "../services/authService";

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
  const [tokenReady, setTokenReady] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, async (user) => {
      if (user) {
        let validToken = null;
        try {
          validToken = await getValidIdToken(user, false);
        } catch {
          validToken = null;
        }
        if (!validToken && !auth.currentUser) {
          setCurrentUser(null);
          setUserProfile(null);
          setTokenReady(false);
          setLoading(false);
          return;
        }

        const activeUser = auth.currentUser || user;
        setCurrentUser(activeUser);

        const names = activeUser.displayName?.split(" ") || ["User", ""];
        const firstName = names[0] || "U";
        const lastName = names.slice(1).join(" ");
        const firstInitial = firstName[0] || "";
        const lastInitial = lastName ? lastName[0] : "";
        setUserProfile({
          firstName,
          lastName,
          email: activeUser.email,
          provider: activeUser.providerData[0]?.providerId || "email",
          verified: Boolean(activeUser.emailVerified),
          initials: (firstInitial + lastInitial).toUpperCase() || "U",
          photoURL: activeUser.photoURL || null,
        });
        setTokenReady(Boolean(validToken));
      } else {
        setCurrentUser(null);
        setUserProfile(null);
        setTokenReady(false);
        localStorage.removeItem("connectvee_user");
      }

      setLoading(false);
    });

    return unsubscribe;
  }, []);

  const value = {
    currentUser,
    userProfile,
    tokenReady,
    loading,
  };

  return (
    <AuthContext.Provider value={value}>
      {!loading && children}
    </AuthContext.Provider>
  );
};
