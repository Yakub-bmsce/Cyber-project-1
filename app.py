import os
import secrets
import base64
import time
from pathlib import Path

from flask import (
    Flask,
    request,
    session,
    redirect,
    url_for,
    render_template,
    abort,
    jsonify,
    send_file,
)

BASE_DIR = Path(__file__).resolve().parent

# --------------------------------------------------
# AUTOMATIC .ENV FILE LOADER
# --------------------------------------------------

env_path = BASE_DIR / ".env"
if env_path.exists():
    try:
        for line in env_path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, val = line.split("=", 1)
                os.environ.setdefault(key.strip(), val.strip().strip('"').strip("'"))
    except Exception as exc:
        print(f"[ENV NOTICE] Error reading .env file: {exc}")

# Ensure a persistent demonstration KEK is available if not already set in env
kek_file = BASE_DIR / "runtime_vault" / ".dev_kek"
if not os.environ.get("STUDENT_VAULT_KEK_B64"):
    kek_file.parent.mkdir(parents=True, exist_ok=True)
    if kek_file.exists():
        os.environ["STUDENT_VAULT_KEK_B64"] = kek_file.read_text(encoding="utf-8").strip()
    else:
        _gen_kek = base64.b64encode(secrets.token_bytes(32)).decode()
        kek_file.write_text(_gen_kek, encoding="utf-8")
        os.environ["STUDENT_VAULT_KEK_B64"] = _gen_kek

from src.backup_recovery.config import VaultConfig
from src.backup_recovery.service import BackupRecoveryService
from src.backup_recovery.models import ActorContext
from src.backup_recovery.api_adapter import create_backup_blueprint
from src.backup_recovery.storage_backends import FlociS3StorageAdapter, LocalVaultStorageAdapter

# --------------------------------------------------
# FLASK CONFIGURATION & STATIC / TEMPLATE SETUP
# --------------------------------------------------

app = Flask(
    __name__,
    template_folder=str(BASE_DIR / "templates"),
    static_folder=str(BASE_DIR / "static"),
)

# Persist secret key locally so restarts don't invalidate active browser sessions
secret_file = BASE_DIR / "runtime_vault" / ".flask_secret"
secret_file.parent.mkdir(parents=True, exist_ok=True)
if os.environ.get("FLASK_SECRET_KEY"):
    app.secret_key = os.environ["FLASK_SECRET_KEY"]
elif secret_file.exists():
    app.secret_key = secret_file.read_text(encoding="utf-8").strip()
else:
    _gen_secret = secrets.token_hex(32)
    secret_file.write_text(_gen_secret, encoding="utf-8")
    app.secret_key = _gen_secret

app.config["MAX_CONTENT_LENGTH"] = 15 * 1024 * 1024

# --------------------------------------------------
# FLOCI CLOUD & LOCAL STORAGE ADAPTER RESOLUTION
# --------------------------------------------------

config = VaultConfig.from_base_dir(BASE_DIR / "runtime_vault")

storage_backend = None
floci_endpoint = os.environ.get("FLOCI_ENDPOINT_URL") or os.environ.get("VAULT_CLOUD_ENDPOINT")
floci_bucket = os.environ.get("FLOCI_BUCKET_NAME") or os.environ.get("VAULT_CLOUD_BUCKET", "student-vault-backups")

if floci_endpoint:
    try:
        import boto3
        from botocore.config import Config as BotoConfig
        s3_client = boto3.client(
            "s3",
            endpoint_url=floci_endpoint,
            aws_access_key_id=os.environ.get("AWS_ACCESS_KEY_ID", "test"),
            aws_secret_access_key=os.environ.get("AWS_SECRET_ACCESS_KEY", "test"),
            region_name=os.environ.get("AWS_DEFAULT_REGION", "us-east-1"),
            config=BotoConfig(s3={"addressing_style": "path"}, connect_timeout=3, read_timeout=5),
        )
        # Wait briefly for Floci container if just starting, and ensure bucket exists
        floci_ready = False
        for _attempt in range(5):
            try:
                existing_buckets = [b["Name"] for b in s3_client.list_buckets().get("Buckets", [])]
                if floci_bucket not in existing_buckets:
                    s3_client.create_bucket(Bucket=floci_bucket)
                    print(f"[FLOCI] Created S3 bucket '{floci_bucket}'")
                floci_ready = True
                break
            except Exception:
                time.sleep(1)

        if floci_ready:
            storage_backend = FlociS3StorageAdapter(
                bucket_name=floci_bucket,
                endpoint_url=floci_endpoint,
                client=s3_client,
                verified=True,
            )
            print(f"[FLOCI ACTIVE] Connected to Floci Cloud Storage endpoint: {floci_endpoint} (Bucket: {floci_bucket})")
        else:
            print(f"[FLOCI NOTICE] Floci endpoint '{floci_endpoint}' not reachable yet; falling back to LocalVaultAdapter.")
            storage_backend = None
    except Exception as exc:
        print(f"[FLOCI NOTICE] Floci endpoint '{floci_endpoint}' specified, falling back to secure LocalVaultAdapter ({exc})")
        storage_backend = None

# Initialize BackupRecoveryService with resolved storage
service = BackupRecoveryService(config, storage_backend=storage_backend)


# --------------------------------------------------
# INSTITUTIONAL EMAIL & 2FA DISPATCH
# --------------------------------------------------

def get_student_email(student_id: str) -> str:
    clean_id = student_id.strip()
    if "@" in clean_id:
        return clean_id.lower()
    return f"{clean_id.lower()}@bmsce.ac.in"


def send_otp_email(to_email: str, otp: str, student_name: str, usn: str) -> tuple[bool, str]:
    """Deliver 2FA verification passcode to student's email.
    
    Returns (success: bool, delivery_method: 'live_smtp' | 'console_fallback')
    """
    smtp_user = os.environ.get("SMTP_USER", "").strip()
    smtp_pass = os.environ.get("SMTP_PASS", "").strip()
    smtp_host = os.environ.get("SMTP_HOST", "smtp.gmail.com" if "gmail.com" in smtp_user else os.environ.get("SMTP_HOST", "smtp.gmail.com")).strip()
    smtp_port = int(os.environ.get("SMTP_PORT", "587"))
    from_addr = os.environ.get("SMTP_FROM", smtp_user or "vault-security@bmsce.ac.in").strip()

    subject = f"BMSCE Student Vault - Two-Factor Authentication Passcode [{otp}]"
    plain_body = (
        f"Dear {student_name} ({usn}),\n\n"
        f"A login request was initiated for your Student Vault account.\n"
        f"Your single-use 6-digit verification passcode is:\n\n"
        f"        {otp}\n\n"
        f"This code will expire in 5 minutes.\n"
        f"Do not share this code with anyone.\n\n"
        f"Regards,\n"
        f"Student Vault Cyber Defense Lab\n"
        f"BMS College of Engineering (BMSCE)"
    )

    # If live SMTP credentials are provided, attempt real email delivery
    if smtp_user and smtp_pass:
        try:
            import smtplib
            from email.mime.text import MIMEText
            from email.mime.multipart import MIMEMultipart

            msg = MIMEMultipart("alternative")
            msg["Subject"] = subject
            msg["From"] = from_addr
            msg["To"] = to_email

            html_body = f"""
            <div style="font-family: Arial, sans-serif; background:#0f172a; color:#ffffff; padding:28px; border-radius:12px; max-width:520px; margin:auto; border:1px solid #334155;">
                <h2 style="color:#38bdf8; margin-top:0;">Student Vault Verification</h2>
                <p style="color:#cbd5e1; font-size:14px;">Dear <strong>{student_name}</strong> (USN: <code>{usn}</code>),</p>
                <p style="color:#cbd5e1; font-size:14px;">Your single-use 6-digit authentication passcode is:</p>
                <div style="background:#090f1d; border:1px solid #38bdf8; padding:16px; border-radius:10px; font-size:32px; font-weight:bold; letter-spacing:10px; color:#10b981; text-align:center; font-family:monospace; margin:20px 0;">
                    {otp}
                </div>
                <p style="color:#94a3b8; font-size:12px;">This passcode expires in <strong>5 minutes</strong>. If you did not initiate this request, please contact the cybersecurity team immediately.</p>
                <hr style="border:none; border-top:1px solid #1e293b; margin:20px 0;">
                <p style="font-size:11px; color:#64748b;">BMS College of Engineering &bull; Defensive Cyber Lab</p>
            </div>
            """
            msg.attach(MIMEText(plain_body, "plain"))
            msg.attach(MIMEText(html_body, "html"))

            with smtplib.SMTP(smtp_host, smtp_port, timeout=12) as server:
                server.ehlo()
                server.starttls()
                server.ehlo()
                server.login(smtp_user, smtp_pass)
                server.send_message(msg)

            print(f"[LIVE SMTP DISPATCH] Real email successfully sent to {to_email} via {smtp_host}")
            return True, "live_smtp"
        except Exception as exc:
            print(f"[LIVE SMTP ERROR] Could not deliver email to {to_email} ({exc}). Falling back to console.")

    # Fallback when SMTP is not configured in .env
    print("\n" + "=" * 65)
    print(" [BMSCE INSTITUTIONAL MAIL DISPATCH (CONSOLE FALLBACK)]")
    print(f" Student   : {student_name} ({usn})")
    print(f" Recipient : {to_email}")
    print(f" 2FA OTP   : {otp}  (Expires in 300s)")
    print(f" Status    : To get real emails in your inbox, set SMTP_USER & SMTP_PASS in .env")
    print("=" * 65 + "\n")
    return True, "console_fallback"


def get_current_actor():
    student_id = session.get("student_id")
    if not student_id:
        abort(401)

    return ActorContext(
        actor_id=student_id,
        role="student",
        two_factor_verified=session.get("two_factor_verified", False),
    )


# --------------------------------------------------
# AUTHENTICATION & DASHBOARD ROUTES
# --------------------------------------------------

@app.route("/", methods=["GET", "POST"])
def login():
    if request.method == "POST":
        student_name = request.form.get("student_name", "").strip()
        student_id = request.form.get("student_id", "").strip().upper()
        college_email = request.form.get("college_email", "").strip().lower()

        if not student_name or not student_id or not college_email:
            return render_template("login.html", error="Please provide your Full Name, USN, and College Email ID.")

        otp = f"{secrets.randbelow(900000) + 100000:06d}"

        session["student_name"] = student_name
        session["student_id"] = student_id
        session["college_email"] = college_email
        session["otp"] = otp
        session["otp_expiry"] = time.time() + 300
        session["two_factor_verified"] = False

        _, delivery_mode = send_otp_email(college_email, otp, student_name, student_id)
        session["delivery_mode"] = delivery_mode

        return redirect(url_for("verify_demo"))

    return render_template("login.html")


@app.route("/verify", methods=["GET", "POST"])
def verify_demo():
    student_id = session.get("student_id")
    if not student_id:
        return redirect(url_for("login"))

    student_name = session.get("student_name", "Student")
    college_email = session.get("college_email") or get_student_email(student_id)
    delivery_mode = session.get("delivery_mode", "console_fallback")
    stored_otp = session.get("otp")
    error_message = None

    if request.method == "POST":
        entered_otp = request.form.get("otp", "").strip()
        expiry = session.get("otp_expiry", 0)

        if time.time() > expiry:
            error_message = "Your verification passcode has expired. Please request a new code."
        elif stored_otp and secrets.compare_digest(entered_otp, stored_otp):
            session["two_factor_verified"] = True
            session.pop("otp", None)
            session.pop("otp_expiry", None)
            return redirect(url_for("dashboard"))
        else:
            error_message = "Incorrect passcode. Please check your email and try again."

    return render_template(
        "verify.html",
        student_name=student_name,
        student_id=student_id,
        college_email=college_email,
        error_message=error_message,
    )


@app.route("/resend-otp", methods=["POST"])
def resend_otp():
    student_id = session.get("student_id")
    if not student_id:
        return jsonify({"ok": False, "message": "No active authentication session."}), 401

    student_name = session.get("student_name", "Student")
    college_email = session.get("college_email") or get_student_email(student_id)
    new_otp = f"{secrets.randbelow(900000) + 100000:06d}"

    session["otp"] = new_otp
    session["otp_expiry"] = time.time() + 300

    _, delivery_mode = send_otp_email(college_email, new_otp, student_name, student_id)
    session["delivery_mode"] = delivery_mode

    return jsonify({
        "ok": True,
        "message": f"A new verification passcode was dispatched to {college_email}."
    })


@app.route("/dashboard")
def dashboard():
    student_id = session.get("student_id")
    if not student_id:
        return redirect(url_for("login"))

    if not session.get("two_factor_verified"):
        return redirect(url_for("verify_demo"))

    return render_template(
        "dashboard.html",
        student_id=student_id,
        student_name=session.get("student_name", "Student"),
    )


@app.route("/logout")
def logout():
    session.clear()
    return redirect(url_for("login"))


# --------------------------------------------------
# SANDBOX DEMONSTRATION HELPERS (PREVIEW & TAMPER)
# --------------------------------------------------

@app.route("/demo/preview/<file_id>", methods=["GET"])
def demo_preview_file(file_id: str):
    """Safely preview the live sandbox file content for demonstration."""
    actor = get_current_actor()
    tracked = service.metadata.get_tracked_file(file_id)
    if not tracked or tracked.student_id != actor.actor_id:
        return jsonify({"ok": False, "error": {"message": "File not found or access denied."}}), 404

    sandbox_path = service.guard.resolve_sandbox_path(actor.actor_id, tracked.relative_path)
    if not sandbox_path.exists():
        return jsonify({"ok": True, "data": {"exists": False, "path": str(sandbox_path), "content": ""}})

    raw_bytes = sandbox_path.read_bytes()
    preview = raw_bytes[:2048].decode("utf-8", errors="replace")
    return jsonify({
        "ok": True,
        "data": {
            "exists": True,
            "filename": tracked.filename,
            "path": str(sandbox_path),
            "size_bytes": len(raw_bytes),
            "content": preview,
        },
    })


@app.route("/demo/compare/<file_id>", methods=["POST"])
def demo_compare_local_file(file_id: str):
    """Compare an uploaded computer file's SHA-256 against the vault's known-good baseline."""
    import hashlib
    actor = get_current_actor()
    tracked = service.metadata.get_tracked_file(file_id)
    if not tracked or tracked.student_id != actor.actor_id:
        return jsonify({"ok": False, "error": {"message": "Tracked file not found."}}), 404

    if "file" not in request.files:
        return jsonify({"ok": False, "error": {"message": "No file provided for comparison."}}), 400

    uploaded = request.files["file"]
    raw_bytes = uploaded.read()
    local_sha256 = hashlib.sha256(raw_bytes).hexdigest()
    expected_sha256 = tracked.last_known_good_sha256 or ""
    match = bool(expected_sha256 and secrets.compare_digest(local_sha256, expected_sha256))

    return jsonify({
        "ok": True,
        "data": {
            "file_id": file_id,
            "filename": tracked.filename,
            "uploaded_filename": uploaded.filename,
            "match": match,
            "status": "VERIFIED" if match else "TAMPERED_LOCAL_FILE",
            "local_sha256": local_sha256,
            "expected_sha256": expected_sha256,
        },
    })


@app.route("/demo/download/<file_id>", methods=["GET"])
def demo_download_file(file_id: str):
    """Download the clean sandbox file back to the user's computer."""
    actor = get_current_actor()
    if not actor.two_factor_verified:
        abort(403)
    tracked = service.metadata.get_tracked_file(file_id)
    if not tracked or tracked.student_id != actor.actor_id:
        abort(404)
    sandbox_path = service.guard.resolve_sandbox_path(actor.actor_id, tracked.relative_path)
    if not sandbox_path.exists():
        abort(404)
    return send_file(sandbox_path, as_attachment=True, download_name=tracked.filename)


@app.route("/demo/tamper/<file_id>", methods=["POST"])
def demo_tamper_file(file_id: str):
    """Simulate a ransomware/unauthorized modification on the live sandbox file ONLY."""
    actor = get_current_actor()
    if not actor.two_factor_verified:
        return jsonify({"ok": False, "error": {"message": "2FA verification required."}}), 403

    tracked = service.metadata.get_tracked_file(file_id)
    if not tracked or tracked.student_id != actor.actor_id:
        return jsonify({"ok": False, "error": {"message": "File not found or access denied."}}), 404

    sandbox_path = service.guard.resolve_sandbox_path(actor.actor_id, tracked.relative_path)
    simulated_ransomware_payload = (
        f"[SIMULATED_RANSOMWARE_ENCRYPTED_PAYLOAD]\n"
        f"Target: {tracked.filename} ({file_id})\n"
        f"Status: LOCKED_BY_DEMO_SIMULATOR\n"
        f"Ciphertext_Sample: {secrets.token_hex(64)}\n"
        f"Notice: Original student file content has been overwritten in sandbox.\n"
        f"Use Integrity Studio -> Audit All Files Now to detect this tampering!\n"
    )
    sandbox_path.write_text(simulated_ransomware_payload, encoding="utf-8")

    return jsonify({
        "ok": True,
        "data": {
            "file_id": file_id,
            "filename": tracked.filename,
            "sandbox_path": str(sandbox_path),
            "message": f"Simulated ransomware tampering applied to live sandbox file '{tracked.filename}'.",
        },
    })


# --------------------------------------------------
# REGISTER BACKUP REST API BLUEPRINT
# --------------------------------------------------

app.register_blueprint(
    create_backup_blueprint(
        service,
        get_current_actor,
    )
)


# --------------------------------------------------
# APPLICATION RUNTIME
# --------------------------------------------------

if __name__ == "__main__":
    print("\n" + "=" * 55)
    print(" [STUDENT VAULT] CYBER RESILIENCE COMMAND CENTER")
    print(" BMSCE Cybersecurity Lab Demonstration")
    print(" Web Interface: http://127.0.0.1:5000")
    print("=" * 55 + "\n")

    app.run(
        host="0.0.0.0" if os.environ.get("FLOCI_ENV") else "127.0.0.1",
        port=int(os.environ.get("PORT", 5000)),
        debug=False,
    )
