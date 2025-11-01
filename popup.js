// popup.js
// popup.js
// Unicodeエスケープをデコードする関数
function decodeUnicode(str) {
    return str.replace(/\\u([\dA-F]{4})/gi, function(match, grp) {
        return String.fromCharCode(parseInt(grp, 16));
    });
}

// ダウンロード状態を追跡する変数
let currentDownloadState = {
  isDownloading: false,
  isPaused: false,
  currentPage: 0,
  totalPages: 0
};

// 電子書籍の閲覧ページかどうかをチェックする関数
function isBookPage(url) {
    const bookPatterns = [
        /https:\/\/www\.shoeisha\.co\.jp\/actibook\/.*/,
        /https:\/\/www\.shoeisha\.co\.jp\/book\/fullview\/.*\/pc.*/
    ];
    return bookPatterns.some(pattern => pattern.test(url));
}

// 書籍情報を取得して表示
async function loadBookInfo() {
    const bookInfoElement = document.getElementById('bookInfo');
    const downloadBtn = document.getElementById('downloadBtn');
    const controlsGroup = document.getElementById('controlsGroup');
    
    try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab) {
            throw new Error('アクティブなタブが見つかりません');
        }

        // 現在のページが電子書籍閲覧ページかチェック
        if (!isBookPage(tab.url)) {
            bookInfoElement.innerHTML = `
                <div class="book-title">Shoeisha Downloader</div>
                <div class="book-details">電子書籍の閲覧ページで開いてください</div>
                <div class="book-meta">
                    <span>対応ページ: actibook または book/fullview</span>
                </div>
            `;
            downloadBtn.disabled = true;
            return;
        }

        // コンテンツスクリプトから書籍情報を取得
        const response = await Promise.race([
            chrome.tabs.sendMessage(tab.id, { action: "getBookInfo" }),
            new Promise((_, reject) => setTimeout(() => reject(new Error('書籍情報の取得がタイムアウトしました')), 3000))
        ]);

        if (response && response.success && response.bookInfo) {
            const bookInfo = response.bookInfo;
            
            // 書籍情報を表示
            const title = decodeUnicode(bookInfo.contentTitle || 'タイトル不明');
            const totalPages = bookInfo.totalPageTime || 0;
            const description = decodeUnicode(bookInfo.descriptionDetail || '');
            const price = bookInfo.descriptionDetail ? bookInfo.descriptionDetail.match(/定価[：:]?\s*([\d,]+円)/)?.[1] : '';
            
            bookInfoElement.innerHTML = `
                <div class="book-title">${title}</div>
                <div class="book-details">
                    ${description}<br>
                    ${price ? `価格: ${price}` : ''}
                </div>
                <div class="book-meta">
                    <span>総ページ数: ${totalPages}ページ</span>
                    <span>書籍ID: ${response.bookId}</span>
                </div>
            `;
            
            downloadBtn.disabled = false;
            
            // 現在のダウンロード状態をチェック
            checkDownloadState();
        } else {
            throw new Error(response?.error || '書籍情報の取得に失敗しました');
        }
    } catch (error) {
        // 電子書籍ページでのみエラーログを出力
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab && isBookPage(tab.url)) {
            console.error('書籍情報の読み込みエラー:', error);
        }
        
        bookInfoElement.innerHTML = `
            <div class="error">エラー: ${error.message}</div>
            <div class="book-details">電子書籍の閲覧ページで開いてください</div>
        `;
        downloadBtn.disabled = true;
    }
}

// ダウンロード状態をチェックする関数
async function checkDownloadState() {
    try {
        // バックグラウンドスクリプトから直接状態を取得
        const response = await chrome.runtime.sendMessage({ action: "getDownloadState" });
        if (response && response.state) {
            updateDownloadControls(response.state);
        }
    } catch (error) {
        // エラーログは出力しない（ポップアップなので）
    }
}

// ダウンロード状態を更新する関数
function updateDownloadControls(state) {
    currentDownloadState = { ...currentDownloadState, ...state };
    
    const downloadBtn = document.getElementById('downloadBtn');
    const controlsGroup = document.getElementById('controlsGroup');
    const pauseResumeBtn = document.getElementById('pauseResumeBtn');
    const downloadStatus = document.getElementById('downloadStatus');
    
    if (state.isDownloading) {
        // ダウンロード中
        downloadBtn.disabled = true;
        downloadBtn.textContent = '⏳ ダウンロード中...';
        controlsGroup.style.display = 'block';
        
        // ステータス表示を更新
        if (state.currentPage > 0 && state.totalPages > 0) {
            downloadStatus.textContent = `進行状況: ${state.currentPage}/${state.totalPages}ページ`;
        } else {
            downloadStatus.textContent = 'ダウンロード中...';
        }
        
        if (state.isPaused) {
            pauseResumeBtn.textContent = '▶️ 再開';
            pauseResumeBtn.style.background = 'linear-gradient(135deg, #27ae60, #229954)';
            downloadStatus.textContent += ' (一時停止中)';
        } else {
            pauseResumeBtn.textContent = '⏸️ 一時停止';
            pauseResumeBtn.style.background = 'linear-gradient(135deg, #3498db, #2980b9)';
        }
    } else {
        // ダウンロード中ではない
        downloadBtn.disabled = false;
        downloadBtn.textContent = '📥 電子書籍をダウンロード';
        controlsGroup.style.display = 'none';
        downloadStatus.textContent = '';
    }
}

// ポップアップが開かれたときに書籍情報を読み込み
document.addEventListener('DOMContentLoaded', loadBookInfo);

// ダウンロードボタンのイベントリスナー
document.getElementById('downloadBtn').addEventListener('click', async () => {
    const statusElement = document.getElementById('progress');
    const downloadBtn = document.getElementById('downloadBtn');
    
    statusElement.textContent = 'ダウンロードを準備中...';
    updateDownloadControls({ isDownloading: true, isPaused: false });
    
    try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab) {
            throw new Error('アクティブなタブが見つかりません');
        }

        // 電子書籍ページかどうか再確認
        if (!isBookPage(tab.url)) {
            throw new Error('このページは電子書籍の閲覧ページではありません');
        }

        // コンテンツスクリプトにメッセージを送信（ダウンロード開始はコンテンツスクリプト経由）
        const response = await Promise.race([
            chrome.tabs.sendMessage(tab.id, { action: "startDownload" }),
            new Promise((_, reject) => setTimeout(() => reject(new Error('タイムアウトしました')), 5000))
        ]);

        if (response && response.success) {
            statusElement.textContent = 'ダウンロードを開始しました！\nブラウザのダウンロードマネージャーで進捗を確認できます。';
            statusElement.textContent += response.message ? `\n${response.message}` : '';
        } else {
            statusElement.textContent = 'エラー: ' + (response?.error || '不明なエラー');
            updateDownloadControls({ isDownloading: false, isPaused: false });
        }
    } catch (error) {
        statusElement.textContent = 'エラー: ' + error.message;
        updateDownloadControls({ isDownloading: false, isPaused: false });
        
        // 電子書籍ページでのみエラーログを出力
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab && isBookPage(tab.url)) {
            console.error('ポップアップエラー:', error);
        }
    }
});

// 一時停止/再開ボタンのイベントリスナー
document.getElementById('pauseResumeBtn').addEventListener('click', async () => {
    const statusElement = document.getElementById('progress');
    
    try {
        if (currentDownloadState.isPaused) {
            // 再開 - 直接バックグラウンドに送信
            const response = await chrome.runtime.sendMessage({ action: "resumeDownload" });
            if (response && response.success) {
                statusElement.textContent = 'ダウンロードを再開しました';
            } else {
                statusElement.textContent = '再開に失敗しました: ダウンロードが一時停止されていません';
            }
        } else {
            // 一時停止 - 直接バックグラウンドに送信
            const response = await chrome.runtime.sendMessage({ action: "pauseDownload" });
            if (response && response.success) {
                statusElement.textContent = 'ダウンロードを一時停止しました';
            } else {
                statusElement.textContent = '一時停止に失敗しました: ダウンロードが実行中ではありません';
            }
        }
    } catch (error) {
        statusElement.textContent = 'エラー: ' + error.message;
        
        // 電子書籍ページでのみエラーログを出力
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab && isBookPage(tab.url)) {
            console.error('一時停止/再開エラー:', error);
        }
    }
});

// キャンセルボタンのイベントリスナー
document.getElementById('cancelBtn').addEventListener('click', async () => {
    const statusElement = document.getElementById('progress');
    
    try {
        // キャンセル - 直接バックグラウンドに送信
        const response = await chrome.runtime.sendMessage({ action: "cancelDownload" });
        if (response && response.success) {
            statusElement.textContent = 'ダウンロードをキャンセルしました';
            updateDownloadControls({ isDownloading: false, isPaused: false });
        } else {
            statusElement.textContent = 'キャンセルに失敗しました: ダウンロードが実行中ではありません';
        }
    } catch (error) {
        statusElement.textContent = 'エラー: ' + error.message;
        
        // 電子書籍ページでのみエラーログを出力
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab && isBookPage(tab.url)) {
            console.error('キャンセルエラー:', error);
        }
    }
});

// 定期的に進捗状況を更新（ポップアップが開いている間）
setInterval(async () => {
    try {
        // バックグラウンドから直接状態を取得
        const stateResponse = await chrome.runtime.sendMessage({ action: "getDownloadState" });
        if (stateResponse && stateResponse.state) {
            updateDownloadControls(stateResponse.state);
        }
        
        // 進捗状況も取得（オプション）
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab && isBookPage(tab.url)) {
            try {
                const progressResponse = await chrome.tabs.sendMessage(tab.id, { action: "getProgress" });
                if (progressResponse && progressResponse.progress) {
                    const progressElement = document.getElementById('progress');
                    if (progressElement.textContent.includes('ダウンロード中') || 
                        progressElement.textContent.includes('リトライ') ||
                        progressElement.textContent.includes('ページ')) {
                        progressElement.textContent = progressResponse.progress;
                    }
                }
            } catch (e) {
                // 進捗取得のエラーは無視
            }
        }
    } catch (error) {
        // 状態取得のエラーは無視
    }
}, 1000);