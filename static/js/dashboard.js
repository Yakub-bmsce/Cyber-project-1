const API = "/api/backup";
let registeredFilesCache = [];
let selectedUploadFile = null;
let selectedUploadHandle = null;
const linkedFileHandles = new Map();

// IndexedDB helper to persist FileSystemFileHandle across page reloads
function openHandleDB() {
    return new Promise((resolve, reject) => {
        if (!window.indexedDB) return resolve(null);
        const req = indexedDB.open('StudentVaultHandlesDB', 1);
        req.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains('handles')) {
                db.createObjectStore('handles');
            }
        };
        req.onsuccess = (e) => resolve(e.target.result);
        req.onerror = () => resolve(null);
    });
}

async function saveFileHandle(fileId, handle) {
    if (!handle || !fileId) return;
    linkedFileHandles.set(fileId, handle);
    try {
        const db = await openHandleDB();
        if (!db) return;
        const tx = db.transaction('handles', 'readwrite');
        tx.objectStore('handles').put(handle, fileId);
    } catch { /* ignore */ }
}

async function getFileHandle(fileId) {
    if (linkedFileHandles.has(fileId)) return linkedFileHandles.get(fileId);
    try {
        const db = await openHandleDB();
        if (!db) return null;
        return await new Promise((resolve) => {
            const tx = db.transaction('handles', 'readonly');
            const req = tx.objectStore('handles').get(fileId);
            req.onsuccess = () => {
                if (req.result) linkedFileHandles.set(fileId, req.result);
                resolve(req.result || null);
            };
            req.onerror = () => resolve(null);
        });
    } catch {
        return null;
    }
}

async function pickUploadFile() {
    if (window.showOpenFilePicker) {
        try {
            const [handle] = await window.showOpenFilePicker({ multiple: false });
            const file = await handle.getFile();
            selectedUploadHandle = handle;
            showSelectedFileBanner(file);
            return;
        } catch (err) {
            if (err.name === 'AbortError') return;
        }
    }
    selectedUploadHandle = null;
    document.getElementById('fileInput').click();
}

async function checkLinkedDiskFile(fileId) {
    const handle = await getFileHandle(fileId);
    if (!handle) return null;
    try {
        const perm = await handle.queryPermission({ mode: 'read' });
        if (perm !== 'granted') {
            const req = await handle.requestPermission({ mode: 'read' });
            if (req !== 'granted') return null;
        }
        const diskFile = await handle.getFile();
        const formData = new FormData();
        formData.append('file', diskFile, diskFile.name);
        const resp = await fetch(`/demo/compare/${encodeURIComponent(fileId)}`, {
            method: 'POST',
            body: formData
        });
        const res = await resp.json();
        return (resp.ok && res.ok) ? res.data : null;
    } catch {
        return null;
    }
}

// Tab Navigation
function switchTab(tabId) {
    document.querySelectorAll('.tab-pane').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.tab-btn').forEach(el => el.classList.remove('active'));
    
    const targetPane = document.getElementById(tabId);
    if (targetPane) targetPane.classList.add('active');

    const tabList = ['tabFiles', 'tabUpload', 'tabIntegrity', 'tabRecovery', 'tabThreat', 'tabAudit'];
    const btnIndex = tabList.indexOf(tabId);
    const buttons = document.querySelectorAll('.tab-btn');
    if (btnIndex >= 0 && buttons[btnIndex]) {
        buttons[btnIndex].classList.add('active');
    }

    if (tabId === 'tabFiles') loadFiles();
    if (tabId === 'tabIntegrity') verifyAllVaultFiles();
    if (tabId === 'tabRecovery') loadRestorationHistory();
    if (tabId === 'tabAudit') loadSecurityEvents();
}

// Toast Notifications
function toast(message, type = 'success') {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    
    const el = document.createElement('div');
    el.className = `toast-msg ${type}`;
    
    let iconSvg = '';
    if (type === 'success') {
        iconSvg = `<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" color="var(--emerald)"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"></path></svg>`;
    } else if (type === 'error') {
        iconSvg = `<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" color="var(--rose)"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"></path></svg>`;
    } else {
        iconSvg = `<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" color="var(--amber)"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path></svg>`;
    }

    el.innerHTML = `${iconSvg}<div>${message}</div>`;
    container.appendChild(el);

    setTimeout(() => {
        el.style.opacity = '0';
        el.style.transform = 'translateX(100%)';
        el.style.transition = 'all 0.3s ease';
        setTimeout(() => el.remove(), 300);
    }, 4500);
}

// Clipboard Helpers
function copyText(str) {
    navigator.clipboard.writeText(str).then(() => {
        toast(`Copied: ${str.length > 20 ? str.substring(0, 18) + '...' : str}`, 'success');
    }).catch(() => {
        toast('Failed to copy to clipboard', 'warning');
    });
}

function copyTelemetryJson() {
    const raw = document.getElementById('rawJsonOutput').textContent;
    copyText(raw);
}

// API Communication Layer
async function api(endpoint, method = "GET", body = null, actionTitle = "Operation") {
    try {
        const options = { method };
        if (body !== null) {
            options.headers = { "Content-Type": "application/json" };
            options.body = JSON.stringify(body);
        }

        const response = await fetch(API + endpoint, options);
        const text = await response.text();
        let data;
        try {
            data = JSON.parse(text);
        } catch {
            throw new Error("Server returned an invalid non-JSON response.");
        }

        const result = { http_status: response.status, ...data };
        const outputEl = document.getElementById("rawJsonOutput");
        if (outputEl) outputEl.textContent = JSON.stringify(result, null, 2);

        if (!response.ok || data.ok === false) {
            const err = (data.error && data.error.message) ? data.error.message : `${actionTitle} failed (HTTP ${response.status})`;
            toast(err, 'error');
            return null;
        }

        return result;
    } catch (err) {
        toast(err.message, 'error');
        const outputEl = document.getElementById("rawJsonOutput");
        if (outputEl) outputEl.textContent = JSON.stringify({ error: err.message }, null, 2);
        return null;
    }
}

// System Health Status Check
async function checkStatus() {
    const res = await api('/status', 'GET', null, 'System Readiness Check');
    if (res && res.data) {
        const healthy = res.data.status === 'healthy';
        const beacon = document.getElementById('systemBeacon');
        const text = document.getElementById('systemStatusText');
        const storageBackend = res.data.storage?.backend || 'local_vault_adapter';
        const cloudLabel = storageBackend.includes('floci') ? 'FLOCI CLOUD S3' : 'AES-256-GCM';

        if (healthy) {
            if (beacon) {
                beacon.style.background = 'var(--emerald)';
                beacon.style.boxShadow = '0 0 10px var(--emerald)';
            }
            if (text) text.textContent = `ONLINE (${cloudLabel} ACTIVE)`;
        } else {
            if (beacon) {
                beacon.style.background = 'var(--rose)';
                beacon.style.boxShadow = '0 0 10px var(--rose)';
            }
            if (text) text.textContent = 'DEGRADED / CHECK REQUIRED';
        }
    }
}

// Dashboard Metrics
async function loadDashboardMetrics() {
    const res = await api('/dashboard', 'GET', null, 'Dashboard Metrics');
    if (!res || !res.data) return;

    const d = res.data;
    const fileCount = d.file_count ?? d.total_files ?? 0;
    const backupCount = d.backup_count ?? d.total_backups ?? 0;
    
    const statFiles = document.getElementById('statFiles');
    const statBackups = document.getElementById('statBackups');
    if (statFiles) statFiles.textContent = fileCount;
    if (statBackups) statBackups.textContent = backupCount;
    
    const threatLocked = d.threat_locked_count ?? d.threat_count ?? 0;
    const threatEl = document.getElementById('statThreat');
    if (threatEl) {
        if (threatLocked > 0) {
            threatEl.textContent = `${threatLocked} LOCKED`;
            threatEl.style.color = 'var(--rose)';
        } else {
            threatEl.textContent = 'SECURED';
            threatEl.style.color = 'var(--emerald)';
        }
    }
}

// Registered Files
async function loadFiles() {
    const res = await api('/files', 'GET', null, 'List Registered Files');
    const tbody = document.getElementById('filesTableBody');
    const fileSelect = document.getElementById('recoveryFileSelect');
    const threatSelect = document.getElementById('threatFileSelect');
    const localCompareSelect = document.getElementById('localCompareFileSelect');

    if (!res || !res.data || !res.data.files || res.data.files.length === 0) {
        if (tbody) {
            tbody.innerHTML = `<tr><td colspan="6" class="empty-state">
                <svg fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 13h6m-3-3v6m5 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path></svg>
                <p>No files registered in vault yet. Use "Upload & Ingest" to add your first document.</p>
            </td></tr>`;
        }
        if (fileSelect) fileSelect.innerHTML = `<option value="">-- No files available --</option>`;
        if (threatSelect) threatSelect.innerHTML = `<option value="">-- No files available --</option>`;
        if (localCompareSelect) localCompareSelect.innerHTML = `<option value="">-- No files available --</option>`;
        registeredFilesCache = [];
        return;
    }

    registeredFilesCache = res.data.files;
    if (tbody) tbody.innerHTML = '';
    if (fileSelect) fileSelect.innerHTML = `<option value="">-- Choose a tracked file --</option>`;
    if (threatSelect) threatSelect.innerHTML = `<option value="">-- Choose a tracked file --</option>`;
    if (localCompareSelect) localCompareSelect.innerHTML = `<option value="">-- Choose tracked vault file --</option>`;

    registeredFilesCache.forEach(f => {
        if (fileSelect) {
            const opt1 = document.createElement('option');
            opt1.value = f.file_id;
            opt1.textContent = `${f.filename} (${f.file_id})`;
            fileSelect.appendChild(opt1);
        }

        if (threatSelect) {
            const opt2 = document.createElement('option');
            opt2.value = f.file_id;
            opt2.textContent = `${f.filename} (${f.file_id})`;
            threatSelect.appendChild(opt2);
        }

        if (localCompareSelect) {
            const opt3 = document.createElement('option');
            opt3.value = f.file_id;
            opt3.textContent = `${f.filename} (${f.file_id})`;
            localCompareSelect.appendChild(opt3);
        }

        if (tbody) {
            const tr = document.createElement('tr');
            const truncatedHash = f.last_known_good_sha256 
                ? `${f.last_known_good_sha256.substring(0, 10)}...${f.last_known_good_sha256.substring(f.last_known_good_sha256.length - 8)}`
                : 'None';

            const threatBadge = f.threat_locked 
                ? `<span class="badge badge-threat">THREAT LOCKED</span>`
                : `<span class="badge badge-verified">PROTECTED</span>`;

            tr.innerHTML = `
                <td>
                    <strong style="color:var(--text-heading); font-size:13px;">${escapeHtml(f.filename)}</strong>
                    <div style="font-size:11px; color:var(--text-muted);">${escapeHtml(f.relative_path || '')}</div>
                </td>
                <td>
                    <span class="code-hash">${escapeHtml(f.file_id)} 
                        <span class="copy-pill" onclick="copyText('${f.file_id}')" title="Copy File ID">&#x2398;</span>
                    </span>
                </td>
                <td><span class="badge badge-active">v${f.latest_version_number || 1}</span></td>
                <td>
                    ${f.last_known_good_sha256 ? `
                    <span class="code-hash">${truncatedHash}
                        <span class="copy-pill" onclick="copyText('${f.last_known_good_sha256}')" title="Copy full SHA-256">&#x2398;</span>
                    </span>` : '<span style="color:var(--text-muted);">None</span>'}
                </td>
                <td>${threatBadge}</td>
                <td>
                    <div style="display:flex; gap:6px;">
                        <button class="btn btn-secondary btn-sm" onclick="previewSandboxFile('${f.file_id}')" title="View Live Sandbox File">Preview</button>
                        <button class="btn btn-secondary btn-sm" onclick="createManualBackup('${f.file_id}')" title="Create Snapshot">Snapshot</button>
                        <button class="btn btn-emerald btn-sm" onclick="verifySingleFile('${f.file_id}')" title="Verify SHA-256">Verify</button>
                        <button class="btn btn-secondary btn-sm" onclick="openVersionsModal('${f.file_id}', '${escapeHtml(f.filename)}')">Versions</button>
                        <button class="btn btn-sm" onclick="jumpToRecovery('${f.file_id}')" style="background:#2563eb;">Restore</button>
                    </div>
                </td>
            `;
            tbody.appendChild(tr);
        }
    });
}

function filterFilesTable() {
    const input = document.getElementById('fileSearchInput');
    if (!input) return;
    const query = input.value.toLowerCase();
    const rows = document.querySelectorAll('#filesTableBody tr');
    rows.forEach(r => {
        const text = r.textContent.toLowerCase();
        r.style.display = text.includes(query) ? '' : 'none';
    });
}

// File Chosen in Upload Zone
function showSelectedFileBanner(f) {
    const banner = document.getElementById('fileChosenBanner');
    const nameEl = document.getElementById('chosenFileName');
    const sizeEl = document.getElementById('chosenFileSize');
    if (f) {
        selectedUploadFile = f;
        if (nameEl) nameEl.textContent = `Selected: ${f.name}`;
        if (sizeEl) sizeEl.textContent = `(${(f.size / 1024).toFixed(1)} KB)`;
        if (banner) banner.style.display = 'flex';
    } else {
        selectedUploadFile = null;
        if (banner) banner.style.display = 'none';
    }
}

function handleFileChosen(input) {
    if (input.files && input.files[0]) {
        showSelectedFileBanner(input.files[0]);
    } else {
        showSelectedFileBanner(null);
    }
}

// Create Manual Snapshot Backup
async function createManualBackup(fileId) {
    const res = await api('/create', 'POST', {
        file_id: fileId,
        trigger_reason: 'manual_dashboard_trigger'
    }, 'Create Snapshot');

    if (res && res.ok) {
        toast('Encrypted backup snapshot generated!', 'success');
        await loadDashboardMetrics();
        await loadFiles();
    }
}

// Verify Single File (1-Click checks both linked computer file & sandbox file!)
async function verifySingleFile(fileId) {
    const [diskCheck, res] = await Promise.all([
        checkLinkedDiskFile(fileId),
        api(`/verify/${encodeURIComponent(fileId)}`, 'POST', {}, 'File Integrity Check')
    ]);

    if (res && res.data) {
        const r = res.data;
        if (diskCheck && !diskCheck.match) {
            r.status = 'TAMPERED_LOCAL_FILE';
            r.live_sha256 = diskCheck.local_sha256;
            r.hash_match = false;
            r.details = `Your computer file '${diskCheck.uploaded_filename}' was modified! Hash does not match Vault baseline.`;
        }

        const statIntegrity = document.getElementById('statIntegrity');
        if (r.status === 'VERIFIED') {
            if (statIntegrity) {
                statIntegrity.textContent = '100%';
                statIntegrity.style.color = 'var(--emerald)';
            }
            toast(`File ${fileId} integrity verified untampered!`, 'success');
        } else {
            if (statIntegrity) {
                statIntegrity.textContent = 'TAMPERED!';
                statIntegrity.style.color = 'var(--rose)';
            }
            toast(`ALERT: Tampering detected for ${fileId} (${r.status})!`, 'error');
        }
        switchTab('tabIntegrity');
        renderIntegrityRows([r]);
    }
}

// Compare Local Computer File SHA-256 Against Vault Known-Good Baseline
async function compareLocalFileHash() {
    const fileSelect = document.getElementById('localCompareFileSelect');
    const fileInput = document.getElementById('localCompareInput');
    const resultBox = document.getElementById('localCompareResult');

    const fileId = fileSelect ? fileSelect.value : '';
    const localFile = fileInput && fileInput.files && fileInput.files[0];

    if (!fileId) {
        toast('Please choose the original file in the Vault first.', 'warning');
        return;
    }
    if (!localFile) {
        toast('Please select a file from your computer to check.', 'warning');
        return;
    }

    try {
        const formData = new FormData();
        formData.append('file', localFile, localFile.name);

        const response = await fetch(`/demo/compare/${encodeURIComponent(fileId)}`, {
            method: 'POST',
            body: formData
        });
        const res = await response.json();
        const outputEl = document.getElementById('rawJsonOutput');
        if (outputEl) outputEl.textContent = JSON.stringify(res, null, 2);

        if (!response.ok || !res.ok) {
            toast(res.error?.message || 'Comparison failed.', 'error');
            return;
        }

        const d = res.data;
        const match = d.match;
        const localSha256 = d.local_sha256;
        const expectedSha256 = d.expected_sha256;

        const statIntegrity = document.getElementById('statIntegrity');

        if (resultBox) {
            resultBox.style.display = 'block';
            if (match) {
                if (statIntegrity) {
                    statIntegrity.textContent = '100%';
                    statIntegrity.style.color = 'var(--emerald)';
                }
                resultBox.style.background = 'rgba(16, 185, 129, 0.1)';
                resultBox.style.border = '1px solid rgba(16, 185, 129, 0.35)';
                resultBox.innerHTML = `
                    <div style="display:flex; align-items:center; gap:10px; color:var(--emerald); font-weight:700; font-size:15px; margin-bottom:8px;">
                        <span>&#10003; VERIFIED UNTAMPERED</span>
                    </div>
                    <p style="font-size:13px; color:var(--text-body); margin-bottom:10px;">
                        Your computer file <strong>${escapeHtml(localFile.name)}</strong> matches the encrypted Vault baseline 100%.
                    </p>
                    <div style="font-size:11px; font-family:'JetBrains Mono',monospace; color:#94a3b8; word-break:break-all;">
                        SHA-256: ${localSha256}
                    </div>
                `;
                toast('Local file verified untampered!', 'success');
            } else {
                if (statIntegrity) {
                    statIntegrity.textContent = 'TAMPERED!';
                    statIntegrity.style.color = 'var(--rose)';
                }
                resultBox.style.background = 'rgba(244, 63, 94, 0.12)';
                resultBox.style.border = '1px solid rgba(244, 63, 94, 0.45)';
                resultBox.innerHTML = `
                    <div style="display:flex; align-items:center; gap:10px; color:#fca5a5; font-weight:700; font-size:15px; margin-bottom:8px;">
                        <span>&#9888; TAMPERING / MODIFICATION DETECTED!</span>
                    </div>
                    <p style="font-size:13px; color:var(--text-body); margin-bottom:12px;">
                        Your computer file <strong>${escapeHtml(localFile.name)}</strong> does <strong>NOT</strong> match the Vault's clean backup hash!
                    </p>
                    <div style="font-size:11px; font-family:'JetBrains Mono',monospace; color:#fca5a5; margin-bottom:4px; word-break:break-all;">
                        <strong>Your File Hash:</strong> ${localSha256}
                    </div>
                    <div style="font-size:11px; font-family:'JetBrains Mono',monospace; color:#86efac; margin-bottom:14px; word-break:break-all;">
                        <strong>Vault Clean Hash:</strong> ${expectedSha256}
                    </div>
                    <div style="display:flex; gap:10px; flex-wrap:wrap;">
                        <button class="btn btn-emerald btn-sm" onclick="window.location.href='/demo/download/${fileId}'">
                            Download Clean Original File
                        </button>
                        <button class="btn btn-secondary btn-sm" onclick="jumpToRecovery('${fileId}')">
                            Open Recovery Centre
                        </button>
                    </div>
                `;
                toast('ALERT: Hash mismatch detected on your local file!', 'error');
            }
        }
    } catch (err) {
        toast('Error comparing local file: ' + err.message, 'error');
    }
}

// Verify All Vault Files (1-Click checks all linked computer files + sandbox files!)
async function verifyAllVaultFiles() {
    const res = await api('/verify-all', 'POST', {}, 'Audit All Vault Files');
    const tbody = document.getElementById('integrityTableBody');

    if (!res || !res.data || !res.data.reports || res.data.reports.length === 0) {
        if (tbody) tbody.innerHTML = `<tr><td colspan="6" class="empty-state"><p>No tracked files found to audit.</p></td></tr>`;
        return;
    }

    const reports = res.data.reports;

    // Also check any linked computer files via FileSystemFileHandle
    await Promise.all(reports.map(async (r) => {
        const diskCheck = await checkLinkedDiskFile(r.file_id);
        if (diskCheck && !diskCheck.match) {
            r.status = 'TAMPERED_LOCAL_FILE';
            r.live_sha256 = diskCheck.local_sha256;
            r.hash_match = false;
            r.details = `Computer file '${diskCheck.uploaded_filename}' was modified!`;
        }
    }));

    renderIntegrityRows(reports);
    
    const tampered = reports.filter(r => r.status !== 'VERIFIED');
    const statIntegrity = document.getElementById('statIntegrity');
    if (tampered.length > 0) {
        if (statIntegrity) {
            statIntegrity.textContent = `${Math.round(((reports.length - tampered.length) / reports.length) * 100)}%`;
            statIntegrity.style.color = 'var(--rose)';
        }
        toast(`ALERT: ${tampered.length} file(s) exhibited tampering or hash mismatches!`, 'error');
    } else {
        if (statIntegrity) {
            statIntegrity.textContent = '100%';
            statIntegrity.style.color = 'var(--emerald)';
        }
        toast('All registered vault files verified authentic & intact.', 'success');
    }
}

function renderIntegrityRows(reports) {
    const tbody = document.getElementById('integrityTableBody');
    if (!tbody) return;
    tbody.innerHTML = '';

    reports.forEach(r => {
        const tr = document.createElement('tr');
        const isOk = r.status === 'VERIFIED';
        const statusBadge = isOk 
            ? `<span class="badge badge-verified">VERIFIED UNTAMPERED</span>` 
            : `<span class="badge badge-tampered">${escapeHtml(r.status)}</span>`;

        const liveHash = r.live_sha256 
            ? `<span class="code-hash">${r.live_sha256.substring(0, 10)}... <span class="copy-pill" onclick="copyText('${r.live_sha256}')">&#x2398;</span></span>` 
            : '<span style="color:var(--text-muted);">-</span>';

        const expHash = r.expected_plaintext_sha256 
            ? `<span class="code-hash">${r.expected_plaintext_sha256.substring(0, 10)}... <span class="copy-pill" onclick="copyText('${r.expected_plaintext_sha256}')">&#x2398;</span></span>` 
            : '<span style="color:var(--text-muted);">-</span>';

        tr.innerHTML = `
            <td><strong>${escapeHtml(r.file_id)}</strong></td>
            <td>${statusBadge}</td>
            <td>${liveHash}</td>
            <td>${expHash}</td>
            <td><span style="font-size:11px; color:var(--text-muted);">${escapeHtml(r.checked_at ? r.checked_at.substring(0, 19).replace('T', ' ') : 'Just now')}</span></td>
            <td>
                ${!isOk ? `<button class="btn btn-rose btn-sm" onclick="jumpToRecovery('${r.file_id}')">Rescue File</button>` : `<button class="btn btn-secondary btn-sm" onclick="openVersionsModal('${r.file_id}', '')">History</button>`}
            </td>
        `;
        tbody.appendChild(tr);
    });
}

// Navigation to Recovery Tab
function jumpToRecovery(fileId) {
    switchTab('tabRecovery');
    const select = document.getElementById('recoveryFileSelect');
    if (select) select.value = fileId;
    const input = document.getElementById('recoveryFileIdInput');
    if (input) input.value = fileId;
    loadVersionsForRecovery();
}

function onRecoveryFileSelected(fileId) {
    const input = document.getElementById('recoveryFileIdInput');
    if (input) input.value = fileId;
    if (fileId) loadVersionsForRecovery();
}

// Load Versions for Recovery
async function loadVersionsForRecovery() {
    const input = document.getElementById('recoveryFileIdInput');
    const select = document.getElementById('recoveryFileSelect');
    const fileId = (input ? input.value.trim() : '') || (select ? select.value : '');
    
    if (!fileId) {
        toast('Please select or enter a File ID.', 'warning');
        return;
    }

    const res = await api(`/versions/${encodeURIComponent(fileId)}?include_pruned=true`, 'GET', null, 'Fetch File Versions');
    const section = document.getElementById('versionsSection');
    const tbody = document.getElementById('versionsTableBody');

    if (!res || !res.data || !res.data.versions || res.data.versions.length === 0) {
        if (section) section.style.display = 'block';
        if (tbody) tbody.innerHTML = `<tr><td colspan="7" class="empty-state"><p>No backup versions recorded for file ${escapeHtml(fileId)}.</p></td></tr>`;
        return;
    }

    if (section) section.style.display = 'block';
    if (tbody) tbody.innerHTML = '';

    res.data.versions.forEach(v => {
        const tr = document.createElement('tr');
        const truncatedHash = v.plaintext_sha256 
            ? `${v.plaintext_sha256.substring(0, 8)}...${v.plaintext_sha256.substring(v.plaintext_sha256.length - 6)}`
            : 'N/A';

        tr.innerHTML = `
            <td><span class="badge badge-active">v${v.version_number}</span></td>
            <td><span class="code-hash">${escapeHtml(v.version_id)}</span></td>
            <td><span style="font-size:12px; color:var(--text-muted);">${escapeHtml(v.trigger_reason)}</span></td>
            <td><span class="code-hash">${truncatedHash} <span class="copy-pill" onclick="copyText('${v.plaintext_sha256}')">&#x2398;</span></span></td>
            <td>${(v.encrypted_size_bytes || 0)} B</td>
            <td><span style="font-size:11px; color:var(--text-muted);">${escapeHtml(v.created_at ? v.created_at.substring(0, 19).replace('T', ' ') : '')}</span></td>
            <td>
                <button class="btn btn-emerald btn-sm" onclick="executeRestore('${v.file_id}', '${v.version_id}', ${v.version_number})">
                    Restore v${v.version_number}
                </button>
            </td>
        `;
        if (tbody) tbody.appendChild(tr);
    });
}

// Execute Restore
async function executeRestore(fileId, versionId, versionNumber) {
    const confirmed = confirm(`Are you sure you want to restore snapshot v${versionNumber} (${versionId}) for ${fileId}?\n\nThe current corrupted or modified file will be quarantined for forensics.`);
    if (!confirmed) return;

    const res = await api('/recover', 'POST', {
        file_id: fileId,
        version_id: versionId,
        quarantine_corrupted: true,
        clear_threat_lock: true,
        trigger_source: 'student_vault_dashboard'
    }, 'Restore Backup Version');

    if (res && res.data) {
        toast(`File restored successfully! Restored hash matches verified baseline.`, 'success');
        await loadDashboardMetrics();
        await loadFiles();
        await loadRestorationHistory();
    }
}

// Restoration History
async function loadRestorationHistory() {
    const res = await api('/restorations', 'GET', null, 'Restoration History');
    const tbody = document.getElementById('restorationsTableBody');

    if (!res || !res.data || !res.data.restorations || res.data.restorations.length === 0) {
        if (tbody) tbody.innerHTML = `<tr><td colspan="7" class="empty-state"><p>No restoration events recorded yet.</p></td></tr>`;
        return;
    }

    if (tbody) tbody.innerHTML = '';
    res.data.restorations.forEach(r => {
        const tr = document.createElement('tr');
        const isSuccess = r.status === 'SUCCESS';
        const statusBadge = isSuccess 
            ? `<span class="badge badge-verified">SUCCESS</span>` 
            : `<span class="badge badge-tampered">${escapeHtml(r.status)}</span>`;

        tr.innerHTML = `
            <td><span class="code-hash">${escapeHtml(r.restoration_id)}</span></td>
            <td><strong>${escapeHtml(r.file_id)}</strong></td>
            <td><span class="badge badge-active">v${r.restored_version_number || '?'}</span></td>
            <td>${statusBadge}</td>
            <td><span class="code-hash">${r.restored_sha256 ? r.restored_sha256.substring(0, 10) + '...' : '-'}</span></td>
            <td><span style="font-size:11px; color:#94a3b8; font-family:'JetBrains Mono',monospace;">${escapeHtml(r.quarantine_evidence_path || 'None')}</span></td>
            <td><span style="font-size:11px; color:var(--text-muted);">${escapeHtml(r.restored_at ? r.restored_at.substring(0, 19).replace('T', ' ') : '')}</span></td>
        `;
        if (tbody) tbody.appendChild(tr);
    });
}

// Preview Live Sandbox File Content
async function previewSandboxFile(fileId) {
    const modalTitle = document.getElementById('modalTitle');
    const body = document.getElementById('modalBody');
    const modal = document.getElementById('quickModal');

    if (modalTitle) modalTitle.textContent = `Live Sandbox File Preview (${fileId})`;
    if (body) body.innerHTML = `<p style="color:var(--text-muted);">Reading live sandbox file...</p>`;
    if (modal) modal.style.display = 'flex';

    try {
        const response = await fetch(`/demo/preview/${encodeURIComponent(fileId)}`);
        const res = await response.json();
        if (!res.ok) {
            body.innerHTML = `<p style="color:var(--rose);">${escapeHtml(res.error?.message || 'Unable to preview file.')}</p>`;
            return;
        }
        const d = res.data;
        body.innerHTML = `
            <div style="margin-bottom:12px; font-size:12px; color:var(--text-muted);">
                <strong>Disk Path:</strong><br>
                <code style="color:var(--cyan); word-break:break-all;">${escapeHtml(d.path)}</code>
            </div>
            <div style="margin-bottom:10px; font-size:12px; color:var(--text-muted);">
                <strong>Live Content (${d.size_bytes || 0} bytes):</strong>
            </div>
            <pre style="background:#050912; border:1px solid var(--border-subtle); padding:14px; border-radius:8px; color:#e2e8f0; font-family:'JetBrains Mono',monospace; font-size:12px; max-height:260px; overflow-y:auto; white-space:pre-wrap; word-break:break-word;">${escapeHtml(d.content || '(Empty or binary file)')}</pre>
        `;
    } catch (err) {
        if (body) body.innerHTML = `<p style="color:var(--rose);">${escapeHtml(err.message)}</p>`;
    }
}

// Simulate Ransomware Corruption on Live Sandbox File
async function simulateLiveTampering() {
    const fileSelect = document.getElementById('threatFileSelect');
    const fileId = fileSelect ? fileSelect.value : '';

    if (!fileId) {
        toast('Please select a target file first.', 'warning');
        return;
    }

    try {
        const response = await fetch(`/demo/tamper/${encodeURIComponent(fileId)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });
        const res = await response.json();
        const outputEl = document.getElementById('rawJsonOutput');
        if (outputEl) outputEl.textContent = JSON.stringify(res, null, 2);

        if (response.ok && res.ok) {
            toast(`Ransomware simulation complete! Live sandbox file corrupted. Go to Integrity Studio to detect it!`, 'error');
            switchTab('tabIntegrity');
        } else {
            toast(res.error?.message || 'Tamper simulation failed.', 'error');
        }
    } catch (err) {
        toast(err.message, 'error');
    }
}

// Trigger Simulated Threat Alert
async function submitSimulatedThreatAlert() {
    const fileSelect = document.getElementById('threatFileSelect');
    const reasonInput = document.getElementById('threatReasonInput');
    const fileId = fileSelect ? fileSelect.value : '';
    const reason = reasonInput ? reasonInput.value.trim() : '';

    if (!fileId) {
        toast('Please select a target file to simulate the threat on.', 'warning');
        return;
    }

    const currentStudentId = document.getElementById('currentStudentIdHidden')?.value || 'student';

    const res = await api('/threat-alert', 'POST', {
        student_id: currentStudentId,
        affected_file_ids: [fileId],
        reason: reason || "Simulated ransomware attack alert"
    }, 'Submit Threat Alert');

    if (res && res.data) {
        toast(`Threat Lockdown engaged for ${fileId}!`, 'warning');
        await loadDashboardMetrics();
        await loadFiles();
    }
}

// Sweep Vault
async function runAutomatedSweep() {
    toast('Running automated backup sweep across vault files...', 'warning');
    const res = await api('/sweep', 'POST', {}, 'Run Automated Sweep');
    if (res && res.data) {
        toast(`Sweep complete: ${res.data.scanned_files} scanned, ${res.data.backups_created} updated snapshot(s) created.`, 'success');
        await loadDashboardMetrics();
        await loadFiles();
    }
}

// Security Audit Events
async function loadSecurityEvents() {
    const res = await api('/events', 'GET', null, 'Security Audit Telemetry');
    const tbody = document.getElementById('auditTableBody');

    if (!res || !res.data || !res.data.events || res.data.events.length === 0) {
        if (tbody) tbody.innerHTML = `<tr><td colspan="6" class="empty-state"><p>No security event logs found.</p></td></tr>`;
        return;
    }

    if (tbody) tbody.innerHTML = '';
    res.data.events.slice(-40).reverse().forEach(ev => {
        const tr = document.createElement('tr');
        const isErr = ev.outcome === 'ERROR';
        const outcomeBadge = isErr 
            ? `<span class="badge badge-tampered">ERROR</span>` 
            : `<span class="badge badge-verified">${escapeHtml(ev.outcome || 'OK')}</span>`;

        tr.innerHTML = `
            <td><span style="font-size:11px; color:var(--text-muted);">${escapeHtml(ev.timestamp ? ev.timestamp.substring(0, 19).replace('T', ' ') : '')}</span></td>
            <td><strong style="color:var(--cyan); font-size:12px;">${escapeHtml(ev.event_type || '')}</strong></td>
            <td>${outcomeBadge}</td>
            <td><span style="font-size:12px; color:#cbd5e1;">${escapeHtml(ev.actor_id || '')}</span></td>
            <td><span class="code-hash">${escapeHtml(ev.correlation_id ? ev.correlation_id.substring(0, 12) + '...' : '-')}</span></td>
            <td><span style="font-size:11px; color:#94a3b8;">${escapeHtml(JSON.stringify(ev.details || {}))}</span></td>
        `;
        if (tbody) tbody.appendChild(tr);
    });
}

// Versions Quick Modal
async function openVersionsModal(fileId, filename) {
    const modalTitle = document.getElementById('modalTitle');
    const body = document.getElementById('modalBody');
    const modal = document.getElementById('quickModal');
    
    if (modalTitle) modalTitle.textContent = `Snapshots: ${filename || fileId}`;
    if (body) body.innerHTML = `<p style="color:var(--text-muted);">Loading snapshots for ${fileId}...</p>`;
    if (modal) modal.style.display = 'flex';

    const res = await api(`/versions/${encodeURIComponent(fileId)}?include_pruned=true`, 'GET', null, 'Fetch Versions');
    if (!res || !res.data || !res.data.versions || res.data.versions.length === 0) {
        if (body) body.innerHTML = `<p class="empty-state">No snapshots found for this file.</p>`;
        return;
    }

    let html = `<div class="table-responsive"><table class="cyber-table">
        <thead><tr><th>Ver</th><th>Plaintext Hash</th><th>Date</th><th>Action</th></tr></thead><tbody>`;
    
    res.data.versions.forEach(v => {
        html += `<tr>
            <td><span class="badge badge-active">v${v.version_number}</span></td>
            <td><span class="code-hash">${v.plaintext_sha256 ? v.plaintext_sha256.substring(0, 10) + '...' : '-'}</span></td>
            <td><span style="font-size:11px; color:var(--text-muted);">${v.created_at ? v.created_at.substring(0, 19).replace('T', ' ') : ''}</span></td>
            <td>
                <button class="btn btn-emerald btn-sm" onclick="closeModal(); executeRestore('${v.file_id}', '${v.version_id}', ${v.version_number})">Restore</button>
            </td>
        </tr>`;
    });
    html += `</tbody></table></div>`;
    if (body) body.innerHTML = html;
}

function closeModal() {
    const modal = document.getElementById('quickModal');
    if (modal) modal.style.display = 'none';
}

function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

// DOM Setup
window.addEventListener('DOMContentLoaded', async () => {
    // Setup Drag & Drop on dropzone
    const dropzone = document.getElementById('dropzone');
    if (dropzone) {
        ['dragenter', 'dragover'].forEach(evtName => {
            dropzone.addEventListener(evtName, (e) => {
                e.preventDefault();
                e.stopPropagation();
                dropzone.classList.add('dragover');
            });
        });

        ['dragleave', 'drop'].forEach(evtName => {
            dropzone.addEventListener(evtName, (e) => {
                e.preventDefault();
                e.stopPropagation();
                dropzone.classList.remove('dragover');
            });
        });

        dropzone.addEventListener('drop', async (e) => {
            const dt = e.dataTransfer;
            selectedUploadHandle = null;
            if (dt && dt.items && dt.items[0] && dt.items[0].getAsFileSystemHandle) {
                try {
                    const h = await dt.items[0].getAsFileSystemHandle();
                    if (h && h.kind === 'file') {
                        selectedUploadHandle = h;
                        const file = await h.getFile();
                        showSelectedFileBanner(file);
                        return;
                    }
                } catch { /* fallback below */ }
            }
            if (dt && dt.files && dt.files[0]) {
                showSelectedFileBanner(dt.files[0]);
            }
        });
    }

    // Setup Upload Form
    const uploadForm = document.getElementById('uploadForm');
    if (uploadForm) {
        uploadForm.addEventListener('submit', async function(e) {
            e.preventDefault();
            const fileInput = document.getElementById('fileInput');
            const fileToUpload = selectedUploadFile || (fileInput && fileInput.files && fileInput.files[0]);

            if (!fileToUpload) {
                toast('Please choose or drop a file to upload.', 'warning');
                return;
            }

            const btn = document.getElementById('btnUploadSubmit');
            if (btn) {
                btn.disabled = true;
                btn.innerHTML = `<span>Encrypting & Ingesting...</span>`;
            }

            try {
                const formData = new FormData();
                formData.append('file', fileToUpload, fileToUpload.name);
                const relPathInput = this.querySelector('input[name="relative_path"]');
                if (relPathInput && relPathInput.value.trim()) {
                    formData.append('relative_path', relPathInput.value.trim());
                }

                const response = await fetch(API + '/upload', {
                    method: 'POST',
                    body: formData
                });

                if (response.status === 401) {
                    toast('Session expired. Redirecting to login...', 'warning');
                    setTimeout(() => location.href = '/', 1500);
                    return;
                }

                const text = await response.text();
                let data;
                try {
                    data = JSON.parse(text);
                } catch {
                    throw new Error(`Upload error (HTTP ${response.status}).`);
                }

                const outputEl = document.getElementById('rawJsonOutput');
                if (outputEl) outputEl.textContent = JSON.stringify(data, null, 2);

                if (response.ok && data.ok !== false) {
                    const uploadedFileId = data.data?.tracked_file?.file_id;
                    if (uploadedFileId && selectedUploadHandle) {
                        await saveFileHandle(uploadedFileId, selectedUploadHandle);
                    }
                    selectedUploadHandle = null;
                    toast('File encrypted with AES-256-GCM and saved to vault!', 'success');
                    this.reset();
                    showSelectedFileBanner(null);
                    await loadDashboardMetrics();
                    await loadFiles();
                    switchTab('tabFiles');
                } else {
                    toast(data.error?.message || 'File upload failed', 'error');
                }
            } catch (err) {
                toast(err.message, 'error');
            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = `<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"></path></svg><span>Encrypt & Ingest to Vault</span>`;
                }
            }
        });
    }

    await checkStatus();
    await loadDashboardMetrics();
    await loadFiles();
});
