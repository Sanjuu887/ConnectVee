import { useLocation } from "react-router-dom";
import AuthShell from "./AuthShell";
import { SignInForm } from "./SignInPage";
import { SignUpForm } from "./SignUpPage";

export default function AuthFlipPage() {
  const location = useLocation();
  const isSignUp = location.pathname === "/signup";

  return (
    <AuthShell
      flipMode
      isFlipped={isSignUp}
      front={<SignInForm />}
      back={<SignUpForm />}
    />
  );
}
