// Video to Audio Converter - Simple and Clean
// Uses FFmpeg.wasm for client-side video to audio conversion

let ffmpeg = null;
let isFFmpegLoaded = false;
let files = [];
let convertedFiles = [];

// DOM Elements
const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('fileInput');
const filesList = document.getElementById('filesList');
const settingsSection = document.getElementById('settingsSection');
const filesSection = document.getElementById('filesSection');
const convertAllBtn = document.getElementById('convertAllBtn');
const clearBtn = document.getElementById('clearBtn');
const downloadAllBtn = document.getElementById('downloadAllBtn');
const qualitySelect = document.getElementById('qualitySelect');
const loadingOverlay = document.getElementById('loadingOverlay');
const themeToggle = document.getElementById('themeToggle');

// Initialize on page load
document.addEventListener('DOMContentLoaded', () => {
    loadTheme();
    setupEventListeners();
    loadFFmpeg();
    loadSavedFiles();
    registerServiceWorker();
});

// Theme Management
function loadTheme() {
    const theme = localStorage.getItem('theme') || 'light';
    document.documentElement.setAttribute('data-theme', theme);
    updateThemeButton(theme);
}

function toggleTheme() {
    const currentTheme = document.documentElement.getAttribute('data-theme');
    const newTheme = currentTheme === 'light' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem('theme', newTheme);
    updateThemeButton(newTheme);
}

function updateThemeButton(theme) {
    themeToggle.textContent = theme === 'light' ? '🌙' : '☀️';
}

// Event Listeners
function setupEventListeners() {
    // Theme toggle
    themeToggle.addEventListener('click', toggleTheme);

    // File upload via click
    dropZone.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', handleFileSelect);

    // Drag and drop
    dropZone.addEventListener('dragover', handleDragOver);
    dropZone.addEventListener('dragleave', handleDragLeave);
    dropZone.addEventListener('drop', handleDrop);

    // Buttons
    convertAllBtn.addEventListener('click', convertAllFiles);
    clearBtn.addEventListener('click', clearAllFiles);
    downloadAllBtn.addEventListener('click', downloadAllAsZip);

    // Prevent default drag behavior
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
        document.addEventListener(eventName, preventDefaults);
    });
}

function preventDefaults(e) {
    e.preventDefault();
    e.stopPropagation();
}

// File Handling
function handleFileSelect(e) {
    const selectedFiles = Array.from(e.target.files);
    addFiles(selectedFiles);
    fileInput.value = ''; // Reset input
}

function handleDragOver(e) {
    e.preventDefault();
    dropZone.classList.add('dragover');
}

function handleDragLeave(e) {
    e.preventDefault();
    dropZone.classList.remove('dragover');
}

function handleDrop(e) {
    e.preventDefault();
    dropZone.classList.remove('dragover');
    
    const droppedFiles = Array.from(e.dataTransfer.files);
    const videoFiles = droppedFiles.filter(file => file.type.startsWith('video/'));
    
    if (videoFiles.length > 0) {
        addFiles(videoFiles);
    } else {
        showMessage('Please drop video files only', 'error');
    }
}

function addFiles(newFiles) {
    // Filter duplicates
    const uniqueFiles = newFiles.filter(file => {
        return !files.some(existing => 
            existing.name === file.name && existing.size === file.size
        );
    });

    if (uniqueFiles.length === 0) {
        showMessage('No new files to add', 'warning');
        return;
    }

    // Add to files array
    uniqueFiles.forEach(file => {
        files.push({
            id: Date.now() + Math.random(),
            file: file,
            name: file.name,
            size: formatFileSize(file.size),
            status: 'pending',
            progress: 0,
            convertedBlob: null
        });
    });

    saveFilesToStorage();
    updateUI();
    showMessage(`Added ${uniqueFiles.length} file(s)`, 'success');
}

function removeFile(id) {
    files = files.filter(f => f.id !== id);
    convertedFiles = convertedFiles.filter(f => f.id !== id);
    saveFilesToStorage();
    updateUI();
}

function reuploadFile(id) {
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'video/*';
    fileInput.style.display = 'none';
    
    fileInput.addEventListener('change', (e) => {
        const selectedFile = e.target.files[0];
        if (selectedFile) {
            // Update the file with the new file object
            const fileIndex = files.findIndex(f => f.id === id);
            if (fileIndex !== -1) {
                files[fileIndex].file = selectedFile;
                files[fileIndex].size = formatFileSize(selectedFile.size);
                files[fileIndex].status = 'pending';
                files[fileIndex].needsReupload = false;
                files[fileIndex].progress = 0;
                files[fileIndex].convertedBlob = null;
                saveFilesToStorage();
                updateUI();
                showMessage('File re-uploaded successfully', 'success');
            }
        }
        document.body.removeChild(fileInput);
    });
    
    document.body.appendChild(fileInput);
    fileInput.click();
}

function clearAllFiles() {
    if (files.length === 0) return;
    
    files = [];
    convertedFiles = [];
    saveFilesToStorage();
    updateUI();
    showMessage('All files cleared', 'info');
}

// UI Updates
function updateUI() {
    // Show/hide sections
    if (files.length > 0) {
        settingsSection.classList.remove('hidden');
        filesSection.classList.remove('hidden');
    } else {
        settingsSection.classList.add('hidden');
        filesSection.classList.add('hidden');
    }

    // Render files list
    renderFilesList();

    // Update buttons
    const hasPending = files.some(f => f.status === 'pending');
    const hasCompleted = files.some(f => f.status === 'completed' && !f.needsReupload);
    const hasConverting = files.some(f => f.status === 'converting');

    convertAllBtn.disabled = !hasPending || hasConverting;
    convertAllBtn.textContent = hasConverting ? 'Converting...' : 'Convert All';
    downloadAllBtn.classList.toggle('hidden', !hasCompleted);
}

function renderFilesList() {
    filesList.innerHTML = '';

    files.forEach(file => {
        const div = document.createElement('div');
        div.className = 'file-item';
        
        const canDownload = file.status === 'completed' && !file.needsReupload && file.convertedBlob;
        const needsReupload = file.file === null && file.status === 'pending';
        const wasCompleted = file.status === 'completed' && file.needsReupload;
        
        div.innerHTML = `
            <div class="file-icon">🎬</div>
            <div class="file-info">
                <div class="file-name">${file.name}${needsReupload || wasCompleted ? ' (needs re-upload)' : ''}</div>
                <div class="file-size">${file.size}</div>
                <div class="file-status status-${file.status}">${needsReupload || wasCompleted ? 'Needs Re-upload' : getStatusText(file.status)}</div>
                ${file.status === 'converting' ? `
                    <div class="progress-bar">
                        <div class="progress-fill" style="width: ${file.progress}%"></div>
                    </div>
                ` : ''}
            </div>
            <div class="file-actions">
                ${canDownload ? `
                    <button class="action-btn download" onclick="downloadFile(${file.id})" title="Download">⬇️</button>
                ` : ''}
                ${needsReupload || wasCompleted ? `
                    <button class="action-btn reupload" onclick="reuploadFile(${file.id})" title="Re-upload">📤</button>
                ` : ''}
                <button class="action-btn delete" onclick="removeFile(${file.id})" title="Remove">🗑️</button>
            </div>
        `;
        filesList.appendChild(div);
    });
}

function getStatusText(status) {
    const statusMap = {
        'pending': 'Waiting',
        'converting': 'Converting...',
        'completed': 'Completed',
        'error': 'Failed'
    };
    return statusMap[status] || status;
}

// FFmpeg Loading
async function loadFFmpeg() {
    showLoading(true);
    
    try {
        // Wait for FFmpeg to load
        await new Promise(resolve => setTimeout(resolve, 500));
        
        if (typeof FFmpeg === 'undefined') {
            throw new Error('FFmpeg not loaded');
        }

        // Initialize FFmpeg
        const { createFFmpeg } = FFmpeg;
        ffmpeg = createFFmpeg({
            log: true,
            corePath: 'https://unpkg.com/@ffmpeg/core@0.11.0/dist/ffmpeg-core.js'
        });

        await ffmpeg.load();
        
        isFFmpegLoaded = true;
        showLoading(false);
        showMessage('FFmpeg loaded successfully', 'success');
    } catch (error) {
        console.error('FFmpeg error:', error);
        showLoading(false);
        showMessage('Failed to load FFmpeg. Please refresh.', 'error');
    }
}

// Conversion
async function convertAllFiles() {
    if (!isFFmpegLoaded) {
        showMessage('FFmpeg not loaded yet', 'warning');
        return;
    }

    // Only convert files that have actual file objects (not restored from localStorage)
    const pendingFiles = files.filter(f => f.status === 'pending' && f.file !== null);
    const needsReupload = files.filter(f => f.status === 'pending' && f.file === null);
    
    if (needsReupload.length > 0) {
        showMessage(`${needsReupload.length} file(s) need to be re-uploaded first`, 'warning');
    }
    
    if (pendingFiles.length === 0) return;

    // Convert one at a time to prevent browser crash
    for (const file of pendingFiles) {
        await convertFile(file);
    }
}

async function convertFile(fileObj) {
    try {
        fileObj.status = 'converting';
        fileObj.progress = 0;
        updateUI();

        const inputName = fileObj.name;
        const outputName = inputName.replace(/\.[^/.]+$/, '.mp3');

        // Write file to FFmpeg
        ffmpeg.FS('writeFile', inputName, await fetchFile(fileObj.file));

        // Set progress callback
        ffmpeg.setProgress(({ ratio }) => {
            fileObj.progress = Math.round(ratio * 100);
            updateUI();
        });

        // Get quality setting
        const quality = qualitySelect.value;

        // Run conversion
        await ffmpeg.run(
            '-i', inputName,
            '-vn',
            '-acodec', 'libmp3lame',
            '-ab', `${quality}k`,
            '-ar', '44100',
            '-y',
            outputName
        );

        // Read converted file
        const data = ffmpeg.FS('readFile', outputName);
        const blob = new Blob([data.buffer], { type: 'audio/mpeg' });

        fileObj.convertedBlob = blob;
        fileObj.status = 'completed';
        fileObj.progress = 100;

        convertedFiles.push(fileObj);

        // Clean up
        ffmpeg.FS('unlink', inputName);
        ffmpeg.FS('unlink', outputName);

        updateUI();
        showMessage(`Converted: ${fileObj.name}`, 'success');

    } catch (error) {
        console.error('Conversion error:', error);
        fileObj.status = 'error';
        updateUI();
        showMessage(`Failed: ${fileObj.name}`, 'error');
    }
}

async function fetchFile(file) {
    return new Uint8Array(await file.arrayBuffer());
}

// Download
function downloadFile(id) {
    const file = files.find(f => f.id === id);
    if (!file || !file.convertedBlob) {
        showMessage('File not available', 'error');
        return;
    }

    const url = URL.createObjectURL(file.convertedBlob);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name.replace(/\.[^/.]+$/, '.mp3');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    showMessage('Downloaded', 'success');
}

async function downloadAllAsZip() {
    if (convertedFiles.length === 0) return;

    try {
        // Use globally loaded JSZip
        const zip = new JSZip();
        
        convertedFiles.forEach(file => {
            const name = file.name.replace(/\.[^/.]+$/, '.mp3');
            zip.file(name, file.convertedBlob);
        });

        const zipBlob = await zip.generateAsync({ type: 'blob' });
        
        const url = URL.createObjectURL(zipBlob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `converted-audios-${Date.now()}.zip`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);

        showMessage('ZIP downloaded', 'success');
    } catch (error) {
        console.error('ZIP error:', error);
        showMessage('Failed to create ZIP', 'error');
    }
}

// Utilities
function formatFileSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function showMessage(message, type = 'info') {
    const div = document.createElement('div');
    div.className = `message message-${type}`;
    div.textContent = message;

    const colors = {
        success: '#10b981',
        error: '#ef4444',
        warning: '#f59e0b',
        info: '#3b82f6'
    };

    Object.assign(div.style, {
        position: 'fixed',
        top: '20px',
        right: '20px',
        padding: '12px 20px',
        borderRadius: '8px',
        color: 'white',
        fontWeight: '500',
        zIndex: '9999',
        backgroundColor: colors[type] || colors.info,
        boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
        transform: 'translateX(0)',
        transition: 'transform 0.3s'
    });

    document.body.appendChild(div);

    setTimeout(() => {
        div.style.transform = 'translateX(400px)';
        setTimeout(() => div.remove(), 300);
    }, 3000);
}

function showLoading(show) {
    loadingOverlay.classList.toggle('hidden', !show);
}

// Service Worker Registration
function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./sw.js')
            .then(registration => console.log('SW registered'))
            .catch(error => console.log('SW registration failed:', error));
    }
}

// File Persistence
function saveFilesToStorage() {
    try {
        // Save file metadata (not actual files/blobs due to size limits)
        const fileMetadata = files.map(f => ({
            id: f.id,
            name: f.name,
            size: f.size,
            status: f.status,
            progress: f.progress
        }));
        localStorage.setItem('videoConverterFiles', JSON.stringify(fileMetadata));
    } catch (error) {
        console.error('Failed to save files:', error);
    }
}

function loadSavedFiles() {
    try {
        const saved = localStorage.getItem('videoConverterFiles');
        if (saved) {
            const fileMetadata = JSON.parse(saved);
            if (fileMetadata.length > 0) {
                // Restore file metadata preserving status
                files = fileMetadata.map(f => ({
                    ...f,
                    file: null,
                    convertedBlob: null,
                    // Keep original status, but mark completed files as needing re-upload
                    needsReupload: f.status === 'completed'
                }));
                
                const completedCount = files.filter(f => f.status === 'completed').length;
                if (completedCount > 0) {
                    showMessage(`Files restored. ${completedCount} completed file(s) need re-upload to download.`, 'info');
                } else {
                    showMessage('Files restored. Please re-upload to convert.', 'info');
                }
                updateUI();
            }
        }
    } catch (error) {
        console.error('Failed to load files:', error);
    }
}
