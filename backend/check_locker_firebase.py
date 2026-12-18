"""Verify the deployed Locker's Firebase configuration without printing secrets."""

import os
import socket

import config  # Load the existing backend .env.
from services.locker_auth import firebase_app, require_live_firebase, verify_token


def main():
    try:
        require_live_firebase()
        import firebase_admin
    except ImportError:
        print("FAIL firebase-admin is missing from this Python environment.")
        return 1
    except Exception:
        print("FAIL the Auth emulator is configured. The Locker requires live Firebase.")
        return 1

    for host in ("identitytoolkit.googleapis.com", "www.googleapis.com", "oauth2.googleapis.com"):
        try:
            socket.getaddrinfo(host, 443)
        except OSError:
            print(f"FAIL DNS resolution for {host}.")
            return 1

    try:
        firebase_app().credential.get_credential()
    except Exception as error:
        print(f"FAIL Firebase Admin project or credential configuration ({type(error).__name__}).")
        return 1
    print("PASS Firebase Admin is configured with application credentials.")

    owner = os.getenv("LOCKER_TEST_OWNER_TOKEN")
    recipient = os.getenv("LOCKER_TEST_RECIPIENT_TOKEN")
    if not owner or not recipient:
        print("SKIP two-account verification: both real ID tokens are required.")
        return 1
    try:
        if verify_token(owner)["uid"] == verify_token(recipient)["uid"]:
            print("FAIL supply tokens from two distinct accounts.")
            return 1
    except Exception:
        print("FAIL the Locker verifier rejected a supplied ID token.")
        return 1
    print("PASS two distinct Firebase ID tokens verified.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
