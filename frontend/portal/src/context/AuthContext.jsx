import { createContext, useContext, useState, useEffect, useCallback } from "react";
import { onIdTokenChanged } from "firebase/auth";
import { auth } from "../config/firebase";
import { getValidIdToken } from "../services/authService";
import { buildUserProfileFromFirebaseUser } from "../utils/profile";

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
        setUserProfile(buildUserProfileFromFirebaseUser(activeUser));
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

  const refreshUserProfile = useCallback((overrideUser = null) => {
    const activeUser = overrideUser || auth.currentUser;
    if (!activeUser) return;
    setCurrentUser(activeUser);
    setUserProfile(buildUserProfileFromFirebaseUser(activeUser));
  }, []);

  const value = {
    currentUser,
    userProfile,
    tokenReady,
    loading,
    refreshUserProfile,
  };

  return (
    <AuthContext.Provider value={value}>
      {!loading && children}
    </AuthContext.Provider>
  );
};
