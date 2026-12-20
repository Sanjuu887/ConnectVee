"""Secure CLI tool to provision or rotate a ConnectVee Admin account.

Usage (interactive password prompt — never passes secrets in shell history):
    python backend/scripts/provision_admin.py --email admin@example.com --name "Site Admin"

Or reading password from an environment variable:
    $env:NEW_ADMIN_PASSWORD="..."
    python backend/scripts/provision_admin.py --email admin@example.com --password-env NEW_ADMIN_PASSWORD
"""

import argparse
import getpass
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from models.platform_store import platform_store  # noqa: E402
from routes.admin import provision_admin_user  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="Provision or rotate a ConnectVee Admin account.")
    parser.add_argument("--email", required=True, help="Admin account email address.")
    parser.add_argument("--name", default="ConnectVee Admin", help="Display name for the admin.")
    parser.add_argument(
        "--password-env",
        default="",
        help="Optional environment variable name containing the password.",
    )
    args = parser.parse_args()

    if args.password_env:
        password = os.getenv(args.password_env, "")
        if not password:
            print(f"Environment variable {args.password_env!r} is empty or unset.", file=sys.stderr)
            return 1
    else:
        password = getpass.getpass("Enter admin password (min 10 chars): ")
        confirm = getpass.getpass("Confirm admin password: ")
        if password != confirm:
            print("Passwords do not match.", file=sys.stderr)
            return 1

    try:
        platform_store.init()
        result = provision_admin_user(args.email, args.name, password)
    except (ValueError, RuntimeError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    finally:
        platform_store.close()

    action = "Updated" if result["updated"] else "Created"
    print(f"{action} admin account: {result['email']} (id={result['admin_id']})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
