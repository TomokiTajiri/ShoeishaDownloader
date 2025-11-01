// contentScript.js
// 書籍情報を保持する変数
let currentBookInfo = null;
let currentProgress = '';
let currentDownloadState = {
  isDownloading: false,
  isPaused: false,
  currentPage: 0,
  totalPages: 0
};

// 現在のページが書籍閲覧ページかどうかをチェックする関数
function isBookPage() {
  const bookId = extractBookId();
  return bookId !== null;
}

// 書籍IDの抽出方法を修正
function extractBookId() {
  // 方法1: URLから書籍IDを抽出
  const urlMatch = window.location.href.match(/\/book\/fullview\/([^\/]+)\/pc/);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }
  
  // 方法2: baseタグから書籍IDを抽出（従来の方法）
  const baseElement = document.querySelector('head base');
  if (baseElement) {
    const baseHref = baseElement.getAttribute('href');
    const match = baseHref.match(/\/static\/actibook\/([^\/]+)\//);
    if (match && match[1]) {
      return match[1];
    }
  }
  
  return null;
}

// 書籍情報を取得する関数
async function fetchBookInfo(bookId) {
  try {
    const configUrl = `https://www.shoeisha.co.jp/static/actibook/${bookId}/jsons/configinfo.json`;
    const response = await fetch(configUrl);
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    return await response.json();
  } catch (error) {
    // 書籍ページでのみエラーログを出力
    if (isBookPage()) {
      console.error('書籍情報の取得に失敗しました:', error);
    }
    throw error;
  }
}

// ダウンロードボタンとコントロールをページに追加
function addDownloadControlsToPage() {
  // 書籍ページでない場合は何もしない
  if (!isBookPage()) return;
  
  // 既にボタンがある場合は追加しない
  if (document.getElementById('shoeisha-download-container')) return;
  
  const container = document.createElement('div');
  container.id = 'shoeisha-download-container';
  container.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      z-index: 10000;
      display: flex;
      flex-direction: column;
      gap: 10px;
      align-items: flex-end;
  `;
  
  // メインダウンロードボタン
  const downloadBtn = document.createElement('button');
  downloadBtn.id = 'shoeisha-download-btn';
  downloadBtn.innerHTML = '📥 電子書籍をダウンロード';
  downloadBtn.style.cssText = `
      padding: 12px 20px;
      background: linear-gradient(135deg, #e74c3c, #c0392b);
      color: white;
      border: none;
      border-radius: 25px;
      cursor: pointer;
      font-size: 14px;
      font-weight: bold;
      box-shadow: 0 4px 12px rgba(0,0,0,0.3);
      transition: all 0.3s ease;
      font-family: 'Segoe UI', 'Hiragino Sans', 'Hiragino Kaku Gothic ProN', 'Yu Gothic', Meiryo, sans-serif;
  `;
  
  // コントロールボタングループ
  const controlsGroup = document.createElement('div');
  controlsGroup.id = 'shoeisha-controls-group';
  controlsGroup.style.cssText = `
      display: none;
      gap: 8px;
  `;
  
  const pauseResumeBtn = document.createElement('button');
  pauseResumeBtn.id = 'shoeisha-pause-resume-btn';
  pauseResumeBtn.innerHTML = '⏸️ 一時停止';
  pauseResumeBtn.style.cssText = `
      padding: 8px 16px;
      background: linear-gradient(135deg, #3498db, #2980b9);
      color: white;
      border: none;
      border-radius: 20px;
      cursor: pointer;
      font-size: 12px;
      font-weight: bold;
      box-shadow: 0 2px 8px rgba(0,0,0,0.2);
      transition: all 0.3s ease;
      font-family: 'Segoe UI', 'Hiragino Sans', 'Hiragino Kaku Gothic ProN', 'Yu Gothic', Meiryo, sans-serif;
  `;
  
  const cancelBtn = document.createElement('button');
  cancelBtn.id = 'shoeisha-cancel-btn';
  cancelBtn.innerHTML = '❌ キャンセル';
  cancelBtn.style.cssText = `
      padding: 8px 16px;
      background: linear-gradient(135deg, #95a5a6, #7f8c8d);
      color: white;
      border: none;
      border-radius: 20px;
      cursor: pointer;
      font-size: 12px;
      font-weight: bold;
      box-shadow: 0 2px 8px rgba(0,0,0,0.2);
      transition: all 0.3s ease;
      font-family: 'Segoe UI', 'Hiragino Sans', 'Hiragino Kaku Gothic ProN', 'Yu Gothic', Meiryo, sans-serif;
  `;
  
  // ホバー効果
  const applyHoverEffect = (btn) => {
    btn.addEventListener('mouseenter', () => {
      btn.style.transform = 'translateY(-2px)';
      btn.style.boxShadow = '0 4px 12px rgba(0,0,0,0.3)';
    });
    
    btn.addEventListener('mouseleave', () => {
      btn.style.transform = 'translateY(0)';
      btn.style.boxShadow = '0 2px 8px rgba(0,0,0,0.2)';
    });
  };
  
  applyHoverEffect(downloadBtn);
  applyHoverEffect(pauseResumeBtn);
  applyHoverEffect(cancelBtn);
  
  // クリックイベント
  downloadBtn.addEventListener('click', () => {
    startDownloadProcess();
  });
  
  pauseResumeBtn.addEventListener('click', () => {
    if (currentDownloadState.isPaused) {
      resumeDownloadProcess();
    } else {
      pauseDownloadProcess();
    }
  });
  
  cancelBtn.addEventListener('click', () => {
    cancelDownloadProcess();
  });
  
  controlsGroup.appendChild(pauseResumeBtn);
  controlsGroup.appendChild(cancelBtn);
  container.appendChild(downloadBtn);
  container.appendChild(controlsGroup);
  document.body.appendChild(container);
}

// ダウンロード状態を更新する関数
function updateDownloadControls(state) {
  // 書籍ページでない場合は何もしない
  if (!isBookPage()) return;
  
  currentDownloadState = { ...currentDownloadState, ...state };
  
  const downloadBtn = document.getElementById('shoeisha-download-btn');
  const controlsGroup = document.getElementById('shoeisha-controls-group');
  const pauseResumeBtn = document.getElementById('shoeisha-pause-resume-btn');
  
  if (!downloadBtn || !controlsGroup || !pauseResumeBtn) return;
  
  if (state.isDownloading) {
    // ダウンロード中
    downloadBtn.disabled = true;
    downloadBtn.innerHTML = '⏳ ダウンロード中...';
    downloadBtn.style.background = '#95a5a6';
    controlsGroup.style.display = 'flex';
    
    if (state.isPaused) {
      pauseResumeBtn.innerHTML = '▶️ 再開';
      pauseResumeBtn.style.background = 'linear-gradient(135deg, #27ae60, #229954)';
    } else {
      pauseResumeBtn.innerHTML = '⏸️ 一時停止';
      pauseResumeBtn.style.background = 'linear-gradient(135deg, #3498db, #2980b9)';
    }
  } else {
    // ダウンロード中ではない
    downloadBtn.disabled = false;
    downloadBtn.innerHTML = '📥 電子書籍をダウンロード';
    downloadBtn.style.background = 'linear-gradient(135deg, #e74c3c, #c0392b)';
    controlsGroup.style.display = 'none';
  }
}

// メッセージリスナー
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  // 書籍ページでない場合はエラーログを出力せずに応答
  if (!isBookPage()) {
    if (request.action === "getBookInfo" || request.action === "startDownload") {
      sendResponse({ success: false, error: 'このページは書籍閲覧ページではありません' });
    } else {
      sendResponse({ success: false });
    }
    return true;
  }
  
  if (request.action === "startDownload") {
      // ポップアップからのダウンロード開始要求
      try {
          const success = startDownloadProcess();
          sendResponse({ success: success, error: success ? null : 'ダウンロードに失敗しました' });
      } catch (error) {
          sendResponse({ success: false, error: error.message });
      }
      return true;
  } else if (request.action === "showProgress") {
      // 進捗表示の要求
      showProgress(request.message);
      sendResponse({ success: true });
      return true;
  } else if (request.action === "getBookInfo") {
      // 書籍情報の取得要求
      (async () => {
          try {
              const bookId = extractBookId();
              if (!bookId) {
                  sendResponse({ success: false, error: '書籍IDが見つかりません' });
                  return;
              }
              
              if (!currentBookInfo) {
                  currentBookInfo = await fetchBookInfo(bookId);
              }
              
              sendResponse({ 
                  success: true, 
                  bookId: bookId,
                  bookInfo: currentBookInfo 
              });
          } catch (error) {
              sendResponse({ success: false, error: error.message });
          }
      })();
      return true;
  } else if (request.action === "getProgress") {
      // 進捗状況の取得要求
      sendResponse({ progress: currentProgress });
      return true;
  } else if (request.action === "updateDownloadState") {
      // ダウンロード状態の更新
      updateDownloadControls(request.state);
      sendResponse({ success: true });
      return true;
  } else if (request.action === "getDownloadState") {
      // ダウンロード状態の取得
      sendResponse({ state: currentDownloadState });
      return true;
  }
});

// ページ読み込み完了後にコントロールを追加
window.addEventListener('load', () => {
  addDownloadControlsToPage();
});

function startDownloadProcess() {
  const bookId = extractBookId();
  if (!bookId) {
      throw new Error('書籍IDの取得に失敗しました');
  }

  // ダウンロード状態を更新
  updateDownloadControls({ isDownloading: true, isPaused: false });

  showProgress('ダウンロードを開始しています...');

  // バックグラウンドスクリプトにダウンロード開始を伝える
  chrome.runtime.sendMessage({
      action: "startDownload",
      bookId: bookId
  }, (response) => {
      if (chrome.runtime.lastError) {
          // 書籍ページでのみエラーログを出力
          if (isBookPage()) {
              console.error('メッセージ送信エラー:', chrome.runtime.lastError);
          }
          showProgress('エラー: ' + chrome.runtime.lastError.message);
          
          // ボタンを元に戻す
          updateDownloadControls({ isDownloading: false, isPaused: false });
      } else if (response && response.success) {
          showProgress(response.message || 'ダウンロードが完了しました');
          
          // 完了後にボタンを元に戻す
          setTimeout(() => {
            updateDownloadControls({ isDownloading: false, isPaused: false });
            hideProgress();
          }, 5000);
      } else {
          showProgress('エラー: ' + (response?.error || '不明なエラー'));
          
          // ボタンを元に戻す
          updateDownloadControls({ isDownloading: false, isPaused: false });
      }
  });
  
  return true;
}

function pauseDownloadProcess() {
  chrome.runtime.sendMessage({ action: "pauseDownload" }, (response) => {
    if (chrome.runtime.lastError) {
      // 書籍ページでのみエラーログを出力
      if (isBookPage()) {
          console.error('一時停止の送信エラー:', chrome.runtime.lastError);
      }
      showProgress('一時停止に失敗しました: ' + chrome.runtime.lastError.message);
    } else if (response && response.success) {
      showProgress('ダウンロードを一時停止しました');
    } else {
      showProgress('一時停止に失敗しました: ダウンロードが実行中ではありません');
    }
  });
}

function resumeDownloadProcess() {
  chrome.runtime.sendMessage({ action: "resumeDownload" }, (response) => {
    if (chrome.runtime.lastError) {
      // 書籍ページでのみエラーログを出力
      if (isBookPage()) {
          console.error('再開の送信エラー:', chrome.runtime.lastError);
      }
      showProgress('再開に失敗しました: ' + chrome.runtime.lastError.message);
    } else if (response && response.success) {
      showProgress('ダウンロードを再開しました');
    } else {
      showProgress('再開に失敗しました: ダウンロードが一時停止されていません');
    }
  });
}

function cancelDownloadProcess() {
  chrome.runtime.sendMessage({ action: "cancelDownload" }, (response) => {
    if (chrome.runtime.lastError) {
      // 書籍ページでのみエラーログを出力
      if (isBookPage()) {
          console.error('キャンセルの送信エラー:', chrome.runtime.lastError);
      }
      showProgress('キャンセルに失敗しました: ' + chrome.runtime.lastError.message);
    } else if (response && response.success) {
      showProgress('ダウンロードをキャンセルしました');
      updateDownloadControls({ isDownloading: false, isPaused: false });
    } else {
      showProgress('キャンセルに失敗しました: ダウンロードが実行中ではありません');
    }
  });
}

// 進捗状況を表示する関数
function showProgress(message) {
  // 書籍ページでない場合は何もしない
  if (!isBookPage()) return;
  
  currentProgress = message;
  let progressElement = document.getElementById('download-progress');
  if (!progressElement) {
      progressElement = document.createElement('div');
      progressElement.id = 'download-progress';
      progressElement.className = 'download-progress';
      document.body.appendChild(progressElement);
  }
  progressElement.textContent = message;
  progressElement.style.display = 'block';
}

// 進捗表示を非表示にする関数
function hideProgress() {
  // 書籍ページでない場合は何もしない
  if (!isBookPage()) return;
  
  const progressElement = document.getElementById('download-progress');
  if (progressElement) {
    progressElement.style.display = 'none';
  }
  currentProgress = '';
}