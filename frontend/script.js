const API_BASE_URL = 'http://localhost:5000/api';
const SOCKET_URL = 'http://localhost:5000';

let socket = null;
let currentSessionId = null;
let uploadedFiles = [];

document.addEventListener('DOMContentLoaded', function() {
    initTabs();
    initDropzone();
    initSocket();
    checkModelStatus();
    initEventListeners();
});

function initTabs() {
    const tabBtns = document.querySelectorAll('.tab-btn');
    const tabPanes = document.querySelectorAll('.tab-pane');

    tabBtns.forEach(btn => {
        btn.addEventListener('click', function() {
            const tabName = this.dataset.tab;

            tabBtns.forEach(b => b.classList.remove('active'));
            tabPanes.forEach(p => p.classList.remove('active'));

            this.classList.add('active');
            document.getElementById(`${tabName}-tab`).classList.add('active');
        });
    });
}

function initDropzone() {
    const dropzone = document.getElementById('dropzone');
    const fileInput = document.getElementById('file-input');

    dropzone.addEventListener('click', () => {
        fileInput.click();
    });

    fileInput.addEventListener('change', (e) => {
        handleFiles(e.target.files);
        fileInput.value = '';
    });

    dropzone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropzone.classList.add('dragover');
    });

    dropzone.addEventListener('dragleave', (e) => {
        e.preventDefault();
        dropzone.classList.remove('dragover');
    });

    dropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropzone.classList.remove('dragover');
        handleFiles(e.dataTransfer.files);
    });
}

function handleFiles(files) {
    const fileList = document.getElementById('file-list');
    
    for (const file of files) {
        if (file.name.toLowerCase().endsWith('.txt')) {
            uploadedFiles.push(file);
            addFileToUI(file);
        } else {
            addLog(`跳过非txt文件: ${file.name}`, 'warn');
        }
    }

    updateTrainButton();
}

function addFileToUI(file) {
    const fileList = document.getElementById('file-list');
    
    const fileItem = document.createElement('div');
    fileItem.className = 'file-item';
    fileItem.dataset.name = file.name;
    
    const sizeMB = (file.size / 1024 / 1024).toFixed(2);
    
    fileItem.innerHTML = `
        <div class="file-info">
            <div class="file-icon">TXT</div>
            <div>
                <div class="file-name">${file.name}</div>
                <div class="file-size">${sizeMB} MB</div>
            </div>
        </div>
        <button class="remove-btn" data-name="${file.name}">移除</button>
    `;
    
    fileList.appendChild(fileItem);

    fileItem.querySelector('.remove-btn').addEventListener('click', function() {
        const fileName = this.dataset.name;
        uploadedFiles = uploadedFiles.filter(f => f.name !== fileName);
        fileItem.remove();
        updateTrainButton();
    });
}

function updateTrainButton() {
    const trainBtn = document.getElementById('start-train-btn');
    trainBtn.disabled = uploadedFiles.length === 0;
}

function initSocket() {
    socket = io(SOCKET_URL, {
        transports: ['websocket', 'polling']
    });

    socket.on('connect', () => {
        console.log('WebSocket 已连接');
        addLog('WebSocket 连接成功', 'info');
    });

    socket.on('disconnect', () => {
        console.log('WebSocket 已断开');
        addLog('WebSocket 连接断开', 'warn');
    });

    socket.on('training_log', (data) => {
        if (data.session_id === currentSessionId) {
            addLog(data.message, 'info');
        }
    });

    socket.on('training_complete', (data) => {
        if (data.session_id === currentSessionId) {
            addLog('🎉 训练完成！模型已就绪。', 'success');
            addLog(`词汇表大小: ${data.vocab_size}`, 'success');
            checkModelStatus();
            setButtonLoading('start-train-btn', false);
        }
    });

    socket.on('training_failed', (data) => {
        if (data.session_id === currentSessionId) {
            addLog('❌ 训练失败', 'error');
            if (data.error) {
                addLog(`错误信息: ${data.error}`, 'error');
            }
            setButtonLoading('start-train-btn', false);
        }
    });

    socket.on('joined', (data) => {
        console.log('已加入房间:', data.session_id);
    });
}

function joinSession(sessionId) {
    if (socket && socket.connected) {
        socket.emit('join', { session_id: sessionId });
    }
}

async function checkModelStatus() {
    try {
        const response = await fetch(`${API_BASE_URL}/model/status`);
        const data = await response.json();
        
        const statusIcon = document.getElementById('model-status-icon');
        const statusText = document.getElementById('model-status-text');
        const vocabText = document.getElementById('model-vocab');

        if (data.has_model) {
            statusIcon.classList.remove('offline');
            statusIcon.classList.add('online');
            statusText.textContent = '模型状态: 已加载';
            vocabText.textContent = `词汇表: ${data.vocab_size} 个词`;
        } else {
            statusIcon.classList.remove('online');
            statusIcon.classList.add('offline');
            statusText.textContent = '模型状态: 未加载';
            vocabText.textContent = '';
        }
    } catch (error) {
        console.error('检查模型状态失败:', error);
    }
}

function initEventListeners() {
    document.getElementById('start-train-btn').addEventListener('click', startTraining);
    document.getElementById('clear-log-btn').addEventListener('click', clearLog);
    document.getElementById('load-model-btn').addEventListener('click', loadSavedModel);

    document.getElementById('compare-btn').addEventListener('click', compareSentences);
    document.getElementById('find-similar-btn').addEventListener('click', findSimilarSentences);
    document.getElementById('extract-keywords-btn').addEventListener('click', extractKeywords);
    document.getElementById('find-similar-words-btn').addEventListener('click', findSimilarWords);
}

async function uploadFiles() {
    if (uploadedFiles.length === 0) {
        addLog('没有可上传的文件', 'warn');
        return null;
    }

    const formData = new FormData();
    uploadedFiles.forEach(file => {
        formData.append('files', file);
    });

    try {
        addLog('正在上传文件...', 'info');
        const response = await fetch(`${API_BASE_URL}/upload`, {
            method: 'POST',
            body: formData
        });

        const data = await response.json();

        if (response.ok) {
            addLog(`文件上传成功，共 ${data.files.length} 个文件`, 'success');
            return data.session_id;
        } else {
            addLog(`文件上传失败: ${data.error}`, 'error');
            return null;
        }
    } catch (error) {
        addLog(`文件上传出错: ${error.message}`, 'error');
        return null;
    }
}

async function startTraining() {
    if (uploadedFiles.length === 0) {
        addLog('请先上传训练文件', 'warn');
        return;
    }

    setButtonLoading('start-train-btn', true, '上传文件中...');
    
    const sessionId = await uploadFiles();
    
    if (!sessionId) {
        setButtonLoading('start-train-btn', false);
        return;
    }

    currentSessionId = sessionId;
    joinSession(sessionId);

    const vectorSize = parseInt(document.getElementById('vector-size').value);
    const windowSize = parseInt(document.getElementById('window-size').value);
    const minCount = parseInt(document.getElementById('min-count').value);

    setButtonLoading('start-train-btn', true, '训练中...');

    try {
        const response = await fetch(`${API_BASE_URL}/train`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                session_id: sessionId,
                vector_size: vectorSize,
                window: windowSize,
                min_count: minCount
            })
        });

        const data = await response.json();

        if (response.ok) {
            addLog('训练任务已启动，请查看日志进度...', 'info');
        } else {
            addLog(`启动训练失败: ${data.error}`, 'error');
            setButtonLoading('start-train-btn', false);
        }
    } catch (error) {
        addLog(`启动训练出错: ${error.message}`, 'error');
        setButtonLoading('start-train-btn', false);
    }
}

async function loadSavedModel() {
    try {
        const btn = document.getElementById('load-model-btn');
        btn.disabled = true;
        btn.textContent = '加载中...';

        const response = await fetch(`${API_BASE_URL}/model/load`, {
            method: 'POST'
        });

        const data = await response.json();

        if (response.ok) {
            addLog('模型加载成功', 'success');
            checkModelStatus();
        } else {
            addLog(`模型加载失败: ${data.message}`, 'warn');
        }
    } catch (error) {
        addLog(`加载模型出错: ${error.message}`, 'error');
    } finally {
        const btn = document.getElementById('load-model-btn');
        btn.disabled = false;
        btn.textContent = '加载已保存模型';
    }
}

async function compareSentences() {
    const sentence1 = document.getElementById('sentence1').value.trim();
    const sentence2 = document.getElementById('sentence2').value.trim();

    if (!sentence1 || !sentence2) {
        alert('请输入两个句子');
        return;
    }

    setButtonLoading('compare-btn', true, '计算中...');

    try {
        const response = await fetch(`${API_BASE_URL}/similarity/compare`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                sentence1,
                sentence2
            })
        });

        const data = await response.json();

        if (response.ok) {
            displayCompareResult(data);
        } else {
            alert(`计算失败: ${data.error}`);
        }
    } catch (error) {
        alert(`计算出错: ${error.message}`);
    } finally {
        setButtonLoading('compare-btn', false);
    }
}

function displayCompareResult(data) {
    const resultDiv = document.getElementById('compare-result');
    resultDiv.style.display = 'block';

    const combinedScore = data.combined_similarity;
    const combinedEl = document.getElementById('combined-score');
    combinedEl.textContent = (combinedScore * 100).toFixed(1) + '%';
    combinedEl.className = 'score';
    
    if (combinedScore >= 0.7) {
        combinedEl.classList.add('score-high');
    } else if (combinedScore >= 0.4) {
        combinedEl.classList.add('score-medium');
    } else {
        combinedEl.classList.add('score-low');
    }

    if (data.word2vec_similarity !== null) {
        document.getElementById('word2vec-score').textContent = (data.word2vec_similarity * 100).toFixed(1) + '%';
    } else {
        document.getElementById('word2vec-score').textContent = '无模型';
    }

    document.getElementById('jaccard-score').textContent = (data.jaccard_similarity * 100).toFixed(1) + '%';
    document.getElementById('tfidf-score').textContent = (data.tfidf_similarity * 100).toFixed(1) + '%';

    displayKeywords('keywords1', data.keywords1);
    displayKeywords('keywords2', data.keywords2);
    displayKeywords('common-keywords', data.common_keywords, true);
}

function displayKeywords(containerId, keywords, isCommon = false) {
    const container = document.getElementById(containerId);
    container.innerHTML = '';

    if (!keywords || keywords.length === 0) {
        container.innerHTML = '<span class="keyword-tag" style="background: #ccc;">无</span>';
        return;
    }

    keywords.forEach(keyword => {
        const tag = document.createElement('span');
        tag.className = 'keyword-tag' + (isCommon ? ' common' : '');
        tag.textContent = keyword;
        container.appendChild(tag);
    });
}

async function findSimilarSentences() {
    const targetSentence = document.getElementById('target-sentence').value.trim();
    const candidateText = document.getElementById('candidate-sentences').value.trim();
    const topn = parseInt(document.getElementById('topn-count').value);

    if (!targetSentence) {
        alert('请输入目标句子');
        return;
    }

    if (!candidateText) {
        alert('请输入候选句子');
        return;
    }

    const candidateSentences = candidateText.split('\n').map(s => s.trim()).filter(s => s);

    if (candidateSentences.length === 0) {
        alert('候选句子列表为空');
        return;
    }

    setButtonLoading('find-similar-btn', true, '查询中...');

    try {
        const response = await fetch(`${API_BASE_URL}/similarity/find`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                target_sentence: targetSentence,
                candidate_sentences: candidateSentences,
                topn: topn
            })
        });

        const data = await response.json();

        if (response.ok) {
            displaySimilarResults(data);
        } else {
            alert(`查询失败: ${data.error}`);
        }
    } catch (error) {
        alert(`查询出错: ${error.message}`);
    } finally {
        setButtonLoading('find-similar-btn', false);
    }
}

function displaySimilarResults(data) {
    const resultDiv = document.getElementById('similar-results');
    resultDiv.style.display = 'block';

    document.getElementById('total-candidates').textContent = data.total_candidates;

    const listDiv = document.getElementById('similar-list');
    listDiv.innerHTML = '';

    data.results.forEach((item, index) => {
        const itemDiv = document.createElement('div');
        itemDiv.className = 'similar-item';

        const similarityPercent = (item.similarity * 100).toFixed(1);

        let keywordsHtml = '';
        if (item.keywords && item.keywords.length > 0) {
            keywordsHtml = '<div class="keywords">' + 
                item.keywords.map(k => `<span class="keyword">${k}</span>`).join('') + 
                '</div>';
        }

        itemDiv.innerHTML = `
            <div class="rank">${index + 1}</div>
            <div class="content">
                <div class="sentence">${item.sentence}</div>
                <div class="similarity">
                    <span class="similarity-value">${similarityPercent}%</span>
                    <div class="similarity-bar">
                        <div class="similarity-fill" style="width: ${item.similarity * 100}%"></div>
                    </div>
                </div>
                ${keywordsHtml}
            </div>
        `;

        listDiv.appendChild(itemDiv);
    });
}

async function extractKeywords() {
    const text = document.getElementById('keyword-text').value.trim();
    const count = parseInt(document.getElementById('keyword-count').value);

    if (!text) {
        alert('请输入文本');
        return;
    }

    setButtonLoading('extract-keywords-btn', true, '提取中...');

    try {
        const response = await fetch(`${API_BASE_URL}/keywords/extract`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                sentence: text,
                topn: count
            })
        });

        const data = await response.json();

        if (response.ok) {
            displayExtractedKeywords(data);
        } else {
            alert(`提取失败: ${data.error}`);
        }
    } catch (error) {
        alert(`提取出错: ${error.message}`);
    } finally {
        setButtonLoading('extract-keywords-btn', false);
    }
}

function displayExtractedKeywords(data) {
    const resultDiv = document.getElementById('keywords-result');
    resultDiv.style.display = 'block';

    const container = document.getElementById('extracted-keywords');
    container.innerHTML = '';

    data.keywords.forEach((item, index) => {
        const card = document.createElement('div');
        card.className = 'keyword-card';
        card.innerHTML = `
            <div class="rank">${index + 1}</div>
            <div class="word">${item.word}</div>
            <div class="score">分数: ${item.score}</div>
        `;
        container.appendChild(card);
    });
}

async function findSimilarWords() {
    const word = document.getElementById('word-input').value.trim();
    const count = parseInt(document.getElementById('similar-word-count').value);

    if (!word) {
        alert('请输入词语');
        return;
    }

    setButtonLoading('find-similar-words-btn', true, '查询中...');

    try {
        const response = await fetch(`${API_BASE_URL}/model/similar-words`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                word: word,
                topn: count
            })
        });

        const data = await response.json();

        if (response.ok) {
            if (data.similar_words && data.similar_words.length > 0) {
                displaySimilarWords(data);
            } else {
                alert(data.message || '未找到相似词（该词可能不在词汇表中）');
            }
        } else {
            alert(`查询失败: ${data.error}`);
        }
    } catch (error) {
        alert(`查询出错: ${error.message}`);
    } finally {
        setButtonLoading('find-similar-words-btn', false);
    }
}

function displaySimilarWords(data) {
    const resultDiv = document.getElementById('similar-words-result');
    resultDiv.style.display = 'block';

    const container = document.getElementById('similar-words-list');
    container.innerHTML = '';

    data.similar_words.forEach((item, index) => {
        const itemDiv = document.createElement('div');
        itemDiv.className = 'similar-word-item';
        itemDiv.innerHTML = `
            <div class="rank">${index + 1}</div>
            <div class="word">${item.word}</div>
            <div class="similarity">${(item.similarity * 100).toFixed(1)}%</div>
            <div class="similarity-bar">
                <div class="similarity-fill" style="width: ${item.similarity * 100}%"></div>
            </div>
        `;
        container.appendChild(itemDiv);
    });
}

function addLog(message, type = 'info') {
    const logContent = document.getElementById('log-content');
    const timestamp = new Date().toLocaleTimeString();
    
    const logLine = document.createElement('div');
    logLine.className = `log-${type}`;
    logLine.textContent = `[${timestamp}] ${message}`;
    
    logContent.appendChild(logLine);
    logContent.scrollTop = logContent.scrollHeight;
}

function clearLog() {
    document.getElementById('log-content').innerHTML = '';
}

function setButtonLoading(btnId, loading, text = '') {
    const btn = document.getElementById(btnId);
    const originalText = btn.dataset.originalText || btn.textContent;
    
    if (loading) {
        btn.dataset.originalText = originalText;
        btn.disabled = true;
        btn.innerHTML = '<span class="loading"></span>' + (text || '处理中...');
    } else {
        btn.disabled = false;
        btn.textContent = originalText;
    }
}
