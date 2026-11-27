import os
import secrets
from pathlib import Path

from flask import (
    Flask,
    request,
    session,
    redirect,
    url_for,
    render_template_string,
    abort,
)

from src.backup_recovery.config import VaultConfig
from src.backup_recovery.service import BackupRecoveryService
from src.backup_recovery.models import ActorContext
from src.backup_recovery.api_adapter import create_backup_blueprint


# --------------------------------------------------
# FLASK CONFIGURATION
# --------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent

app = Flask(__name__)
app.secret_key = secrets.token_hex(32)

app.config["MAX_CONTENT_LENGTH"] = 10 * 1024 * 1024

# --------------------------------------------------
# BACKUP SERVICE
# --------------------------------------------------

config = VaultConfig.from_base_dir(BASE_DIR / "runtime_vault")

service = BackupRecoveryService(config)


# --------------------------------------------------
# DEMO LOGIN AND 2FA
# --------------------------------------------------

DEMO_OTP = str(secrets.randbelow(900000) + 100000)


def get_current_actor():
    student_id = session.get("student_id")

    if not student_id:
        abort(401)

    return ActorContext(
        actor_id=student_id,
        role="student",
        two_factor_verified=session.get("two_factor_verified", False),
    )


@app.route("/", methods=["GET", "POST"])
def login():

    if request.method == "POST":

        student_id = request.form.get("student_id", "").strip()

        if not student_id:
            return "Student ID is required.", 400

        session["student_id"] = student_id
        session["two_factor_verified"] = False

        print("\nDEMO LOGIN")
        print("Student ID:", student_id)
        print("Demo OTP:", DEMO_OTP)

        return redirect("/verify")

    return render_template_string("""
    <html>
    <head>
        <title>Student Vault</title>
        <style>
            body {
                background: #101827;
                color: white;
                font-family: Arial;
                display: flex;
                justify-content: center;
                align-items: center;
                height: 100vh;
            }

            .box {
                background: #1e293b;
                padding: 35px;
                border-radius: 12px;
                width: 320px;
            }

            input, button {
                width: 100%;
                padding: 12px;
                margin-top: 15px;
                box-sizing: border-box;
            }

            button {
                background: #2563eb;
                color: white;
                border: none;
                cursor: pointer;
            }
        </style>
    </head>

    <body>
        <div class="box">
            <h2>Student Vault</h2>
            <p>Secure Backup & Recovery System</p>

            <form method="POST">
                <input
                    name="student_id"
                    placeholder="Enter Student ID"
                    required
                >

                <button type="submit">Continue</button>
            </form>

            <p style="font-size:12px;color:#94a3b8">
                Local demonstration login only.
            </p>
        </div>
    </body>
    </html>
    """)
@app.route("/verify", methods=["GET", "POST"])
def verify_demo():

    if not session.get("student_id"):
        return redirect("/")

    if request.method == "POST":

        entered_otp = request.form.get("otp", "")

        if secrets.compare_digest(entered_otp, DEMO_OTP):
            session["two_factor_verified"] = True
            return redirect("/dashboard")

        return "Invalid demonstration OTP. Try again.", 401

    return render_template_string("""
    <!DOCTYPE html>
    <html>
    <head>
        <title>Student Vault Verification</title>
        <style>
            body {
                background: #101827;
                color: white;
                font-family: Arial;
                text-align: center;
                padding-top: 100px;
            }

            input, button {
                padding: 12px;
                margin: 10px;
            }

            button {
                background: #2563eb;
                color: white;
                border: none;
                cursor: pointer;
            }
        </style>
    </head>

    <body>
        <h2>Demo Two-Factor Verification</h2>

        <p>Enter the six-digit OTP printed in your terminal.</p>

        <form method="POST">
            <input
                name="otp"
                placeholder="Enter OTP"
                maxlength="6"
                required
            >

            <button type="submit">Verify</button>
        </form>
    </body>
    </html>
    """)

@app.route("/dashboard")
def dashboard():

    if not session.get("student_id"):
        return redirect(url_for("login"))

    return render_template_string("""
    <!DOCTYPE html>
    <html>
    <head>
        <title>Student Vault Dashboard</title>

        <meta name="viewport" content="width=device-width, initial-scale=1">

        <style>
            * {
                box-sizing: border-box;
            }

            body {
                margin: 0;
                background: #0f172a;
                color: #e2e8f0;
                font-family: Arial, sans-serif;
            }

            header {
                background: #1e293b;
                padding: 22px 35px;
                border-bottom: 1px solid #334155;
            }

            header h2 {
                margin: 0;
                color: #38bdf8;
            }

            header p {
                color: #94a3b8;
            }

            main {
                padding: 30px;
                max-width: 1400px;
                margin: auto;
            }

            .welcome {
                margin-bottom: 25px;
            }

            .welcome h2 {
                margin-bottom: 5px;
            }

            .muted {
                color: #94a3b8;
            }

            .grid {
                display: grid;
                grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
                gap: 18px;
                margin-bottom: 25px;
            }

            .card {
                background: #1e293b;
                padding: 22px;
                border-radius: 12px;
                border: 1px solid #334155;
                margin-bottom: 20px;
            }

            .stat {
                font-size: 30px;
                font-weight: bold;
                color: #38bdf8;
                margin-top: 12px;
            }

            button {
                background: #2563eb;
                color: white;
                border: none;
                padding: 11px 17px;
                margin: 7px 5px 7px 0;
                cursor: pointer;
                border-radius: 6px;
                font-weight: bold;
            }

            button:hover {
                background: #1d4ed8;
            }

            button:disabled {
                opacity: 0.6;
                cursor: wait;
            }

            input {
                background: #0f172a;
                color: white;
                border: 1px solid #475569;
                padding: 11px;
                border-radius: 6px;
                margin: 8px 0;
                max-width: 100%;
            }

            .status {
                display: inline-block;
                padding: 5px 10px;
                border-radius: 20px;
                font-size: 12px;
                font-weight: bold;
                background: #334155;
            }

            .success {
                background: #14532d;
                color: #86efac;
            }

            .failure {
                background: #7f1d1d;
                color: #fecaca;
            }

            .warning {
                background: #713f12;
                color: #fde68a;
            }

            #notification {
                display: none;
                padding: 14px;
                border-radius: 8px;
                margin-bottom: 20px;
            }

            #notification.success {
                display: block;
            }

            #notification.failure {
                display: block;
            }

            #notification.warning {
                display: block;
            }

            .table-wrap {
                overflow-x: auto;
            }

            table {
                width: 100%;
                border-collapse: collapse;
                margin-top: 15px;
                min-width: 450px;
            }

            th, td {
                padding: 12px;
                border-bottom: 1px solid #334155;
                text-align: left;
                font-size: 14px;
            }

            th {
                color: #38bdf8;
                background: #0f172a;
            }

            td {
                color: #cbd5e1;
            }

            details {
                margin-top: 18px;
            }

            summary {
                cursor: pointer;
                color: #38bdf8;
            }

            pre {
                background: #020617;
                color: #a7f3d0;
                padding: 15px;
                border-radius: 8px;
                white-space: pre-wrap;
                overflow-wrap: anywhere;
                overflow-x: auto;
            }

            .section-title {
                color: #38bdf8;
                margin-top: 0;
            }

            .logout {
                background: #dc2626;
            }

            .logout:hover {
                background: #b91c1c;
            }

            @media(max-width: 600px) {
                main {
                    padding: 15px;
                }

                header {
                    padding: 18px;
                }
            }
        </style>
    </head>

    <body>

        <header>
            <h2>Student Vault</h2>
            <p>Secure Backup and Recovery System</p>
        </header>

        <main>

            <div class="welcome">
                <h2>Welcome to Student Vault</h2>
                <p class="muted">
                    Student ID: {{ student_id }}
                </p>
            </div>

            <div id="notification"></div>

            <!-- STATISTICS -->

            <div class="grid">

                <div class="card">
                    <h3>Total Files</h3>
                    <div class="stat" id="totalFiles">--</div>
                </div>

                <div class="card">
                    <h3>Total Backups</h3>
                    <div class="stat" id="totalBackups">--</div>
                </div>

                <div class="card">
                    <h3>System Status</h3>
                    <div class="stat" id="systemStatus">--</div>
                </div>

            </div>

            <!-- SYSTEM STATUS -->

            <div class="card">
                <h3 class="section-title">System Status</h3>

                <p class="muted">
                    Check the availability and health of the backup system.
                </p>

                <button onclick="checkStatus()">
                    Check System Status
                </button>
            </div>

            <!-- BACKUP MANAGEMENT -->

            <div class="card">
                <h3 class="section-title">Backup Management</h3>

                <button onclick="loadDashboard()">
                    Load Statistics
                </button>

                <button onclick="loadFiles()">
                    View Files
                </button>

                <button onclick="loadHistory()">
                    Backup History
                </button>
            </div>

            <!-- UPLOAD -->

            <div class="card">
                <h3 class="section-title">Upload and Backup</h3>

                <p class="muted">
                    Upload a disposable demonstration file to the vault.
                </p>

                <form id="uploadForm">
                    <input type="file" name="file" required>

                    <br>

                    <button type="submit">
                        Upload and Backup
                    </button>
                </form>
            </div>

            <!-- INTEGRITY -->

            <div class="card">
                <h3 class="section-title">Integrity Verification</h3>

                <p class="muted">
                    Verify the integrity of stored backups.
                </p>

                <button onclick="verifyAll()">
                    Verify All Files
                </button>
            </div>

            <!-- RECOVERY -->

            <div class="card">
                <h3 class="section-title">Recovery Centre</h3>

                <p class="muted">
                    View backup versions and restore a selected
                    disposable demonstration file.
                </p>

                <label>File ID</label><br>

                <input
                    id="recoveryFileId"
                    placeholder="Enter File ID"
                >

                <br>

                <label>Backup Version ID</label><br>

                <input
                    id="recoveryVersionId"
                    placeholder="Enter Version ID"
                >

                <br>

                <button onclick="loadVersions()">
                    View Available Versions
                </button>

                <button onclick="recoverFile()">
                    Restore Selected Version
                </button>

                <button onclick="loadRestorations()">
                    Restoration History
                </button>
            </div>

            <!-- RESULTS -->

            <div class="card">

                <h3 class="section-title">Operation Results</h3>

                <div id="resultSummary" class="muted">
                    Waiting for an action...
                </div>

                <div id="resultTable" class="table-wrap"></div>

                <details>
                    <summary>View Raw JSON Response</summary>
                    <pre id="output">No response yet.</pre>
                </details>

            </div>

            <button class="logout" onclick="location.href='/logout'">
                Logout
            </button>

        </main>

        <script>

            const API = "/api/backup";

            function notify(message, type = "success") {

                const box = document.getElementById("notification");

                box.textContent = message;
                box.className = type;

                setTimeout(() => {
                    box.style.display = "none";
                }, 5000);

            }


            function showResult(title, data) {

                document.getElementById("resultSummary").textContent = title;

                document.getElementById("output").textContent =
                    JSON.stringify(data, null, 2);

                const container = document.getElementById("resultTable");

                container.replaceChildren();

                const payload = data.data || data;

                let rows = null;

                if (Array.isArray(payload)) {
                    rows = payload;
                } else if (payload && typeof payload === "object") {

                    for (const key of Object.keys(payload)) {

                        if (
                            Array.isArray(payload[key]) &&
                            payload[key].length > 0 &&
                            typeof payload[key][0] === "object"
                        ) {
                            rows = payload[key];
                            break;
                        }

                    }

                }

                if (!rows || rows.length === 0) {
                    return;
                }

                const table = document.createElement("table");
                const head = document.createElement("thead");
                const body = document.createElement("tbody");

                const columns = [...new Set(
                    rows.flatMap(row => Object.keys(row))
                )];

                const headerRow = document.createElement("tr");

                columns.forEach(column => {

                    const th = document.createElement("th");
                    th.textContent = column;

                    headerRow.appendChild(th);

                });

                head.appendChild(headerRow);

                rows.forEach(row => {

                    const tr = document.createElement("tr");

                    columns.forEach(column => {

                        const td = document.createElement("td");

                        const value = row[column];

                        td.textContent =
                            value === null || value === undefined
                            ? "-"
                            : typeof value === "object"
                                ? JSON.stringify(value)
                                : String(value);

                        tr.appendChild(td);

                    });

                    body.appendChild(tr);

                });

                table.appendChild(head);
                table.appendChild(body);

                container.appendChild(table);

            }


            async function api(endpoint, method = "GET", body = null, title = "Operation") {

                try {

                    const options = { method };

                    if (body !== null) {

                        options.headers = {
                            "Content-Type": "application/json"
                        };

                        options.body = JSON.stringify(body);

                    }

                    const response = await fetch(API + endpoint, options);

                    const text = await response.text();

                    let data;

                    try {
                        data = JSON.parse(text);
                    } catch {
                        throw new Error("Server returned an invalid response.");
                    }

                    const result = {
                        http_status: response.status,
                        ...data
                    };

                    showResult(title, result);

                    if (response.ok && data.ok !== false) {
                        notify(title + " completed successfully.");
                    } else {
                        notify(title + " failed. Check the response.", "failure");
                    }

                    return result;

                } catch (error) {

                    showResult("Request failed", {
                        error: error.message
                    });

                    notify(error.message, "failure");

                }

            }


            async function loadDashboard() {

                const result = await api(
                    "/dashboard",
                    "GET",
                    null,
                    "Dashboard Statistics"
                );

                if (!result) return;

                const data = result.data || result;

                const findValue = (object, names) => {

                    if (!object || typeof object !== "object") return null;

                    for (const name of names) {

                        if (object[name] !== undefined) {
                            return object[name];
                        }

                    }

                    return null;

                };

                const files = findValue(data, [
                    "total_files", "file_count", "tracked_files"
                ]);

                const backups = findValue(data, [
                    "total_backups", "backup_count", "total_versions"
                ]);

                if (files !== null && typeof files !== "object") {
                    document.getElementById("totalFiles").textContent = files;
                }

                if (backups !== null && typeof backups !== "object") {
                    document.getElementById("totalBackups").textContent = backups;
                }

            }


            async function loadFiles() {

                await api(
                    "/files",
                    "GET",
                    null,
                    "Registered Files"
                );

            }


            async function loadHistory() {

                await api(
                    "/history",
                    "GET",
                    null,
                    "Backup History"
                );

            }


            async function checkStatus() {

                const result = await api(
                    "/status",
                    "GET",
                    null,
                    "System Status"
                );

                if (!result) return;

                const status = document.getElementById("systemStatus");

                const healthy =
                    result.ok === true &&
                    result.data &&
                    (
                        result.data.status === "healthy" ||
                        result.data.healthy === true
                    );

                status.textContent = healthy ? "ONLINE" : "CHECK";

            }


            async function verifyAll() {

                await api(
                    "/verify-all",
                    "POST",
                    {},
                    "Integrity Verification"
                );

            }


            document.getElementById("uploadForm")
                .addEventListener("submit", async function(event) {

                    event.preventDefault();

                    const formData = new FormData(this);

                    try {

                        const response = await fetch(API + "/upload", {
                            method: "POST",
                            body: formData
                        });

                        const data = await response.json();

                        const result = {
                            http_status: response.status,
                            ...data
                        };

                        showResult("File Upload Result", result);

                        if (response.ok && data.ok !== false) {

                            notify("File uploaded and backup request completed.");

                            this.reset();

                        } else {

                            notify("File upload failed.", "failure");

                        }

                    } catch (error) {

                        showResult("Upload Error", {
                            error: error.message
                        });

                        notify(error.message, "failure");

                    }

                });


            async function loadVersions() {

                const fileId = document
                    .getElementById("recoveryFileId")
                    .value.trim();

                if (!fileId) {
                    notify("Enter a File ID first.", "warning");
                    return;
                }

                await api(
                    "/versions/" + encodeURIComponent(fileId),
                    "GET",
                    null,
                    "Available Backup Versions"
                );

            }


            async function recoverFile() {

                const fileId = document
                    .getElementById("recoveryFileId")
                    .value.trim();

                const versionId = document
                    .getElementById("recoveryVersionId")
                    .value.trim();

                if (!fileId || !versionId) {
                    notify("Enter both File ID and Version ID.", "warning");
                    return;
                }

                const confirmed = confirm(
                    "Restore this version of your disposable test file?"
                );

                if (!confirmed) return;

                await api(
                    "/recover",
                    "POST",
                    {
                        file_id: fileId,
                        version_id: versionId,
                        quarantine_corrupted: true,
                        clear_threat_lock: true,
                        trigger_source: "student_vault_dashboard"
                    },
                    "File Recovery"
                );

            }


            async function loadRestorations() {

                await api(
                    "/restorations",
                    "GET",
                    null,
                    "Restoration History"
                );

            }

        </script>

    </body>
    </html>
    """, student_id=session.get("student_id"))


# --------------------------------------------------
# LOGOUT
# --------------------------------------------------

@app.route("/logout")
def logout():

    session.clear()
    return redirect(url_for("login"))


# --------------------------------------------------
# REGISTER EXISTING BACKUP API
# --------------------------------------------------

app.register_blueprint(
    create_backup_blueprint(
        service,
        get_current_actor
    )
)


# --------------------------------------------------
# START APPLICATION
# --------------------------------------------------

if __name__ == "__main__":

    print("\n===================================")
    print(" STUDENT VAULT")
    print(" Local demonstration application")
    print("===================================")

    app.run(
        host="127.0.0.1",
        port=5000,
        debug=False
    )