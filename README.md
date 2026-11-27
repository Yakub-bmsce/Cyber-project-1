# 🔐 Ransomware Rescue – Protect the Student Vault

A cybersecurity project designed to demonstrate secure student file backup, AES-256-GCM authenticated encryption, SHA-256 integrity verification, 1-click tamper detection, and atomic forensic recovery.

Developed for **Project 04 – Ransomware Rescue (Recover the Student Vault)** at **BMS College of Engineering (BMSCE)**.

---

## 📌 Project Overview

**Ransomware Rescue – Protect the Student Vault** protects important academic documents by maintaining encrypted, immutable backup snapshots and allowing students to immediately detect unauthorized modifications (including simulated ransomware tampering) and restore verified clean versions.

The system features a modern **Cyber Defense & Recovery Dashboard** with:
- Institutional Login (Full Name, USN, College Email) & **Email-based 2FA OTP**.
- Drag-and-drop encrypted file ingestion (**AES-256-GCM**).
- **1-Click Tamper Detection** (supports both live sandbox files and linked computer files via the Browser File System Access API).
- **Automated Forensic Quarantine** of corrupted files before restoration.
- **Threat Lockdown** to prevent ransomware from poisoning clean backup history.
- **Floci Cloud Emulator** & Docker container support (eliminating host virtual environment dependencies).
- Real-time **Security Audit Logs** and **Raw JSON Telemetry Inspector**.

---

## 📂 Project Structure

```text
Ransomware-Rescue/
│
├── app.py                         # Flask application & API blueprint registration
├── Dockerfile                     # Container image definition (no host venv needed)
├── docker-compose.yml             # Floci S3/KMS emulator + Student Vault app stack
├── requirements.txt               # Python dependencies
├── .env.example                   # Sample SMTP & Floci environment configuration
├── README.md                      # Project documentation
│
├── templates/                     # Separated Frontend HTML Templates
│   ├── login.html                 # Institutional login (Name, USN, College Email)
│   ├── verify.html                # Email 2FA OTP verification screen
│   └── dashboard.html             # Cyber Resilience Command Center UI
│
├── static/                        # Separated Frontend Assets
│   ├── css/
│   │   └── dashboard.css          # Dark Cyber SOC theme & responsive styles
│   └── js/
│       └── dashboard.js           # 1-click verification, File System Access API, REST client
│
├── src/
│   └── backup_recovery/           # Core Backend Architecture (Untouched & Modular)
│       ├── api_adapter.py         # REST API controller & Flask Blueprint (/api/backup/*)
│       ├── baseline_demo.py       # Unprotected baseline comparison
│       ├── config.py              # VaultConfig & environment resolution
│       ├── crypto.py              # AES-256-GCM envelope encryption
│       ├── exceptions.py          # Structured safe error types
│       ├── hashing.py             # Streaming SHA-256 & constant-time comparison
│       ├── key_management.py      # LocalEnvKeyProvider & CloudKMSKeyProvider
│       ├── metadata_store.py      # SQLite metadata repository
│       ├── models.py              # TrackedFile, BackupVersion, IntegrityReport, etc.
│       ├── path_guard.py          # SandboxGuard path-traversal protection
│       ├── security_logging.py    # Sanitized JSONL security event logger
│       ├── service.py             # BackupRecoveryService core orchestration
│       └── storage_backends.py    # LocalVaultStorageAdapter & FlociS3StorageAdapter
│
├── scripts/
│   ├── setup_check.py             # First-run workspace verification
│   ├── run_project04_evidence.py  # Automated T01–T08 test matrix & evidence generator
│   ├── floci_smoke_check.py       # Floci S3 cloud emulator health & bucket smoke test
│   └── secret_scan.py             # Sensitive data / key leak scanner
│
├── tests/                         # Automated unit & integration tests
├── docs/                          # Architecture & baseline-vs-remediated docs
├── evidence/                      # Verified T01–T08 test artifacts
└── report/                        # Assessment notes
```

---

## 🚀 How to Run the Application

### Option A: Run with Docker & Floci (Recommended — No Host `venv` Required)

1. Make sure **Docker Desktop** is installed and running.
2. Start **Floci Cloud Emulator** (port `4566`) and the **Student Vault** web app (port `5000`):
   ```powershell
   cd "Ransomware-Rescue"
   docker compose up -d
   ```
3. Open your browser and visit:
   ```text
   http://localhost:5000
   ```
4. *(Optional)* Verify the Floci S3 connection:
   ```powershell
   python scripts/floci_smoke_check.py
   ```
5. Stop containers when finished:
   ```powershell
   docker compose down
   ```

---

### Option B: Run Locally with Python

1. Navigate to the project directory:
   ```powershell
   cd "Ransomware-Rescue"
   ```
2. Start the Flask server using the virtual environment:
   ```powershell
   .\venv\Scripts\python.exe app.py
   ```
3. Open your browser (Chrome or Edge recommended for 1-click local file linking) and visit:
   ```text
   http://127.0.0.1:5000
   ```

---

## 📧 Configuring Real Email 2FA Delivery (`.env`)

By default, if no SMTP credentials are set, the 6-digit 2FA passcode is printed securely in your **PowerShell / Docker server terminal** (and never exposed on the web screen).

To receive **real OTP emails** directly in your inbox:
1. Copy `.env.example` to `.env` (or edit `.env`).
2. Add your Gmail address and a 16-character [Google App Password](https://myaccount.google.com/apppasswords):
   ```ini
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_USER=your_sender_email@gmail.com
   SMTP_PASS=your_16_char_app_password
   SMTP_FROM=vault-security@bmsce.ac.in
   ```
3. Restart `app.py`.

---

## 🎛️ Frontend Dashboard Guide

1. **Login & 2FA (`/` & `/verify`):**
   - Enter your **Full Name**, **USN**, and **College Email ID**.
   - Enter the single-use 6-digit passcode sent to your email (or terminal console) to unlock the vault.

2. **📁 Files & Snapshots:**
   - View all protected files, latest version numbers, copyable File IDs, and SHA-256 baseline hashes.
   - Row actions: **Preview** (inspect live sandbox text), **Snapshot** (manual backup), **Verify** (1-click tamper check), **Versions** (history modal), and **Restore**.

3. **⬆️ Upload & Ingest:**
   - Click or drag-and-drop supported files (`.txt`, `.md`, `.pdf`, `.docx`, `.csv`, `.json`, `.py`, `.java`, `.c`, `.cpp`, `.png`, `.jpg`, `.zip`).
   - Encrypts the file with **AES-256-GCM**, records its SHA-256 baseline, and links your local file handle for 1-click tamper detection.

4. **🛡️ Integrity Studio:**
   - **1-Click Tamper Detection:** Clicking **Verify** or **Audit All Sandbox Files** checks both your linked Desktop file and the vault sandbox copy against the stored SHA-256 baseline.
   - **Check a File From Your Computer:** Manually compare any file from your computer against the Vault's clean hash.
   - If even 1 byte is altered, the UI flags **`TAMPERED_LOCAL_FILE`** or **`TAMPERED_LIVE_FILE`** in red and provides **Download Clean Original File** / **Rescue File** actions.

5. **🔄 Recovery Centre:**
   - Select any file, browse its historical snapshots, and restore a verified version.
   - Automatically moves the corrupted file to `runtime_vault/quarantine/` as forensic evidence, atomically writes the clean file, and re-verifies the post-restoration SHA-256 hash.

6. **🚨 Attack & Defense Lab:**
   - Testbed for demonstrations: simulate ransomware corruption on the live sandbox file or trigger a **Threat Lockdown** (`409 THREAT_LOCK_ACTIVE`) to prevent backup poisoning.

7. **📜 Security Audit Logs & Raw Telemetry:**
   - Inspect immutable security events (`BACKUP_CREATED`, `INTEGRITY_VERIFIED`, `FILE_RECOVERED`, `THREAT_ALERT`) and expand the bottom drawer to copy raw JSON API responses.

---

## 🧪 Verification & Test Matrix (T01–T08)

Run the automated Project 04 evidence & verification suite:
```powershell
.\venv\Scripts\python.exe scripts\run_project04_evidence.py
```

| Test ID | Control Verified |
|---|---|
| **T01** | Original plaintext & encrypted SHA-256 hashes recorded on upload/update |
| **T02** | Unauthorized modification triggers `TAMPERED_LIVE_FILE` integrity failure |
| **T03** | Recovery verifies AES-GCM package, quarantines corrupted file, and matches original hash |
| **T04** | `SandboxGuard` enforces path isolation and blocks `../` directory traversal |
| **T05** | Structured JSONL security logs record all detection & recovery events |
| **T06** | Controlled error handling returns safe HTTP 500 without leaking secrets or tracebacks |
| **T07** | Secret scanner confirms zero hardcoded keys or secrets in codebase/logs |
| **T08** | Reproducible end-to-end test matrix verification |

---

## 🔗 REST API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/backup/status` | Check system & storage backend readiness |
| `GET` | `/api/backup/dashboard` | Retrieve vault statistics |
| `GET` | `/api/backup/files` | List registered student files |
| `POST` | `/api/backup/upload` | Upload, encrypt, and back up a file |
| `POST` | `/api/backup/create` | Create a manual backup snapshot |
| `PUT` | `/api/backup/files/<file_id>` | Update a file with auto-backup |
| `GET` | `/api/backup/versions/<file_id>` | List backup versions for a file |
| `POST` | `/api/backup/versions/<file_id>/<version_id>/pin` | Pin/unpin a backup version |
| `GET` | `/api/backup/history` | View student backup history |
| `POST` | `/api/backup/verify/<file_id>` | Verify integrity of a specific file |
| `POST` | `/api/backup/verify-all` | Verify all registered files |
| `POST` | `/api/backup/recover` | Quarantine corrupted file & restore verified version |
| `GET` | `/api/backup/restorations` | View restoration audit history |
| `POST` | `/api/backup/sweep` | Run automated scheduled backup sweep |
| `POST` | `/api/backup/threat-alert` | Engage threat lock on affected files |
| `GET` | `/api/backup/events` | View security audit event logs |

---

## 📜 Disclaimer

This project is developed strictly for **educational and defensive cybersecurity purposes** at **BMS College of Engineering (BMSCE)**. All demonstrations should be performed using authorized, disposable test files in a controlled local or Floci sandbox environment.
