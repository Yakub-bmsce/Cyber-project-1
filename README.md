# 🔐 Ransomware Rescue – Protect the Student Vault

A cybersecurity project designed to demonstrate secure student file backup, integrity verification, version management and recovery.

The project aims to protect important academic documents by maintaining encrypted backups and allowing students to restore previously verified versions when unexpected file modifications or corruption are detected.

---

## 📌 Project Overview

**Ransomware Rescue – Protect the Student Vault** is a student-focused backup and recovery system that demonstrates how important academic files can be protected using encryption, cryptographic hashing and secure recovery mechanisms.

The application provides a web-based dashboard through which students can:

- Upload and register files.
- Create encrypted backups.
- Maintain multiple backup versions.
- Verify file integrity using SHA-256 hashing.
- Detect modifications to stored files.
- Restore previously verified backup versions.
- View backup and restoration history.
- Monitor system status and security events.

---

## ✨ Key Features

### 1. Secure File Backup
- Upload student documents through the web dashboard.
- Register files in the backup system.
- Create encrypted backup snapshots.
- Maintain backup metadata.

### 2. Encryption and Key Management
- Uses AES-GCM authenticated encryption for backup protection.
- Uses a 32-byte Base64-encoded Key Encryption Key (KEK).
- Loads the encryption key through a Windows environment variable.
- Keeps encryption keys separate from project source code.

### 3. File Integrity Verification
- Uses SHA-256 cryptographic hashing.
- Compares live file integrity against backup records.
- Identifies unexpected modifications and corrupted backups.

### 4. Version Management
- Maintains multiple backup versions.
- Allows users to view available backup versions.
- Supports selecting a previously created version for recovery.

### 5. Secure File Recovery
- Verifies backup integrity before restoration.
- Requires demonstration two-factor verification.
- Supports quarantining an existing file before restoration.
- Performs post-restoration integrity verification.
- Maintains restoration records.

### 6. Web Dashboard
- Student login and demonstration OTP verification.
- System status monitoring.
- Backup statistics.
- File management.
- Backup history.
- Integrity verification.
- Recovery centre.
- Restoration history.

### 7. Security Logging
- Records relevant backup and recovery activities.
- Maintains security event logs.
- Supports monitoring and auditing.

---

## 🛠️ Technologies Used

| Technology | Purpose |
|---|---|
| Python | Backend development |
| Flask | Web application and REST API |
| HTML | Dashboard structure |
| CSS | Dashboard styling |
| JavaScript | Frontend functionality and API communication |
| SQLite | Backup metadata storage |
| AES-GCM | Authenticated encryption |
| SHA-256 | File integrity verification |
| Cryptography | Cryptographic operations |
| Pytest | Automated testing |
| Git | Version control |

---

## 📂 Project Structure

```text
cyber_backup/
│
├── app.py
├── requirements.txt
├── README.md
├── pytest.ini
│
├── src/
│   └── backup_recovery/
│       ├── api_adapter.py
│       ├── baseline_demo.py
│       ├── config.py
│       ├── crypto.py
│       ├── exceptions.py
│       ├── hashing.py
│       ├── key_management.py
│       ├── metadata_store.py
│       ├── models.py
│       ├── path_guard.py
│       ├── security_logging.py
│       ├── service.py
│       └── storage_backends.py
│
├── scripts/
│   ├── setup_check.py
│   ├── run_project04_evidence.py
│   ├── secret_scan.py
│   └── floci_smoke_check.py
│
├── tests/
│
├── docs/
│
├── evidence/
│
└── report/
```

The application creates its runtime storage directories when initialized.

---

## ⚙️ Installation and Setup

### Prerequisites

Make sure the following are installed:

- Python
- pip
- Git
- Visual Studio Code (recommended)

### Step 1: Clone the repository

```bash
git clone <YOUR_GITHUB_REPOSITORY_URL>
```

Navigate into the project directory:

```bash
cd cyber_backup
```

### Step 2: Create a virtual environment

```bash
python -m venv .venv
```

Activate it on Windows PowerShell:

```powershell
.\.venv\Scripts\Activate.ps1
```

### Step 3: Install dependencies

```bash
python -m pip install -r requirements.txt
```

Install Flask if it is not already included:

```bash
python -m pip install "Flask>=3.0.0"
```

### Step 4: Configure the encryption key

The application requires a 32-byte encryption key encoded in Base64.

Generate a key using Python:

```powershell
python -c "import secrets,base64; print(base64.b64encode(secrets.token_bytes(32)).decode())"
```

Set the generated key as a Windows user environment variable:

```powershell
[Environment]::SetEnvironmentVariable(
    "STUDENT_VAULT_KEK_B64",
    "YOUR_GENERATED_BASE64_KEY",
    "User"
)
```

Load it into the current PowerShell session:

```powershell
$env:STUDENT_VAULT_KEK_B64 = [Environment]::GetEnvironmentVariable(
    "STUDENT_VAULT_KEK_B64",
    "User"
)
```

**Important:**
- Never upload your encryption key to GitHub.
- Never share the key publicly.
- Keep the same key when accessing existing encrypted backups.
- Losing or changing the key may make existing backups unrecoverable.

### Step 5: Run the application

```bash
python app.py
```

Open your browser and visit:

```text
http://127.0.0.1:5000
```

---

## 🚀 How to Use the Application

### 1. Login

- Enter a demonstration Student ID.
- Retrieve the generated OTP from the application terminal.
- Enter the OTP to access the dashboard.

### 2. Upload and Backup

- Select a demonstration file.
- Click **Upload and Backup**.
- The system registers the file and creates a backup.

### 3. View Files

- Click **View Files**.
- View registered files and their identifiers.

### 4. View Backup History

- Click **Backup History**.
- Inspect the available backup records.

### 5. Verify File Integrity

- Click **Verify All Files**.
- The system checks the integrity of registered files and their backups.

### 6. Recover a File

- Enter the File ID.
- Click **View Available Versions**.
- Select a previously created backup version.
- Enter its Version ID.
- Click **Restore Selected Version**.
- Confirm the restoration.
- Verify the restored file contents.

### 7. View Restoration History

- Click **Restoration History**.
- Inspect previous restoration records.

---

## 🧪 Demonstration Scenario

The following scenario can be used to demonstrate the project.

**Step 1:** Create a sample file named `student_notes.txt`.

**Step 2:** Upload the file through the Student Vault dashboard.

**Step 3:** Confirm that a backup version has been created.

**Step 4:** Modify the sandbox copy of the uploaded file using a text editor.

**Step 5:** Run integrity verification.

**Step 6:** Check whether the system identifies the modification.

**Step 7:** Select the previously created backup version and perform recovery.

**Step 8:** Open the restored sandbox file and confirm that its original contents have been recovered.

**Step 9:** Display the restoration history.

Use disposable demonstration files rather than personal documents.

---

## 🔗 API Endpoints

The Flask backend exposes the following backup API routes:

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/backup/status` | Check system status |
| GET | `/api/backup/dashboard` | Retrieve dashboard statistics |
| GET | `/api/backup/files` | List registered files |
| POST | `/api/backup/upload` | Upload and back up a file |
| POST | `/api/backup/create` | Create a backup |
| PUT | `/api/backup/files/<file_id>` | Update a registered file |
| GET | `/api/backup/versions/<file_id>` | View backup versions |
| POST | `/api/backup/versions/<file_id>/<version_id>/pin` | Pin a backup version |
| GET | `/api/backup/history` | View backup history |
| POST | `/api/backup/verify/<file_id>` | Verify a specific file |
| POST | `/api/backup/verify-all` | Verify all registered files |
| POST | `/api/backup/recover` | Recover a selected backup |
| GET | `/api/backup/restorations` | View restoration history |
| POST | `/api/backup/sweep` | Run scheduled backup checks |
| POST | `/api/backup/threat-alert` | Submit a threat alert |
| GET | `/api/backup/events` | View security events |

---

## 🧪 Running Tests

Run the automated test suite using:

```bash
python -m pytest -v
```

Run the infrastructure setup check:

```bash
python scripts/setup_check.py
```

These checks help validate the development environment and project functionality.

---

## 🔒 Security Considerations

- Encryption keys must be stored outside the source code.
- Environment variables are used for local encryption key configuration.
- Backup integrity is checked using SHA-256 hashing.
- AES-GCM provides authenticated encryption.
- Recovery operations include authorization and integrity checks.
- Security events and restoration activities are logged.
- The application is configured to run locally on `127.0.0.1`.

**Limitations:**

This project is an educational demonstration, not a production-ready ransomware protection product.

The demonstration login and OTP mechanism are not production-grade authentication. The local environment key provider is used for the demonstration; a production deployment would require a properly configured external Key Management Service (KMS), stronger identity management, access controls and secure backup infrastructure.

---

## 🎯 Project Objectives

1. Understand the importance of secure file backups.
2. Demonstrate encryption for protecting stored data.
3. Understand SHA-256-based file integrity verification.
4. Implement backup version management.
5. Demonstrate recovery of previously backed-up files.
6. Understand security logging and recovery auditing.
7. Explore defensive cybersecurity and digital resilience.

---

## 👨‍💻 Project Information

**Project Title:** Ransomware Rescue – Protect the Student Vault

**Domain:** Cybersecurity and Digital Resilience

**Project Type:** Skill Lab / Academic Project

**Institution:** BMS College of Engineering (BMSCE)

---

## 📜 Disclaimer

This project is developed strictly for educational and defensive cybersecurity purposes.

All demonstrations should be performed using authorized, disposable test files in a controlled local environment.

The project demonstrates backup protection, integrity monitoring and recovery rather than the execution of ransomware.

---