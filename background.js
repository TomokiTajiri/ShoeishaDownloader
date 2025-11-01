// background.js
// ダウンロード状態を管理する変数
let downloadState = {
  isDownloading: false,
  isPaused: false,
  currentBookId: null,
  currentPage: 1,
  totalPages: 0,
  failedPages: [],
  retryCount: 0
};

// 総ページ数を取得する関数
async function getTotalPages(bookId) {
  try {
    const configUrl = `https://www.shoeisha.co.jp/static/actibook/${bookId}/jsons/configinfo.json`;
    console.log('設定ファイルURL:', configUrl);
    
    const response = await fetch(configUrl);
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    const configData = await response.json();
    console.log('設定データ:', configData);
    
    return configData.totalPageTime;
  } catch (error) {
    console.error('設定ファイルの取得に失敗しました:', error);
    return 0;
  }
}

// 1ページをダウンロードする関数
async function downloadPage(bookId, page) {
  const imageUrl = `https://www.shoeisha.co.jp/static/actibook/${bookId}/images/1/${page}.jpg`;
  
  try {
    console.log(`ページ ${page} をダウンロード中: ${imageUrl}`);
    
    // 画像の存在確認（HEADリクエスト）
    const headResponse = await fetch(imageUrl, { method: 'HEAD' });
    if (!headResponse.ok) {
      throw new Error(`HTTP error! status: ${headResponse.status}`);
    }

    // ダウンロード実行
    await new Promise((resolve, reject) => {
      chrome.downloads.download({
        url: imageUrl,
        filename: `ShoeishaDownload/${bookId}/page_${page.toString().padStart(3, '0')}.jpg`,
        conflictAction: 'uniquify'
      }, (downloadId) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve(downloadId);
        }
      });
    });
    
    return true;
  } catch (error) {
    console.error(`ページ ${page} のダウンロードに失敗しました:`, error);
    return false;
  }
}

// すべてのページをダウンロードする関数（リトライ機能付き）
async function downloadAllPages(bookId, totalPages) {
  console.log(`書籍ID: ${bookId} のダウンロードを開始します（全${totalPages}ページ）`);
  
  // ダウンロード状態を初期化
  downloadState = {
    isDownloading: true,
    isPaused: false,
    currentBookId: bookId,
    currentPage: 1,
    totalPages: totalPages,
    failedPages: [],
    retryCount: 0
  };
  
  // アクティブなタブに進捗状況を送信
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  
  if (tab) {
    // コンテンツスクリプトへのメッセージ送信時にエラーをキャッチ
    try {
      await chrome.tabs.sendMessage(tab.id, { 
        action: "updateDownloadState", 
        state: downloadState 
      });
      
      await chrome.tabs.sendMessage(tab.id, { 
        action: "showProgress", 
        message: `ダウンロード開始: 全${totalPages}ページ` 
      });
    } catch (error) {
      // コンテンツスクリプトが存在しない場合のエラーは無視
      console.log('コンテンツスクリプトへのメッセージ送信に失敗しました（書籍ページでない可能性があります）');
    }
  }
  
  const maxRetries = 3;
  
  // 最初のダウンロード試行
  for (let page = 1; page <= totalPages; page++) {
    // 一時停止中は待機
    while (downloadState.isPaused && downloadState.isDownloading) {
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    
    // ダウンロードがキャンセルされた場合は終了
    if (!downloadState.isDownloading) {
      break;
    }
    
    downloadState.currentPage = page;
    
    if (tab && page % 5 === 0) {
      // コンテンツスクリプトへのメッセージ送信時にエラーをキャッチ
      try {
        await chrome.tabs.sendMessage(tab.id, { 
          action: "showProgress", 
          message: `ダウンロード中: ${page}/${totalPages}ページ` 
        });
      } catch (error) {
        // コンテンツスクリプトが存在しない場合のエラーは無視
      }
    }
    
    const success = await downloadPage(bookId, page);
    if (!success) {
      downloadState.failedPages.push(page);
    }
    
    // サーバー負荷軽減のための待機
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  
  // ダウンロードがキャンセルされた場合は終了
  if (!downloadState.isDownloading) {
    return;
  }
  
  // 失敗したページのリトライ
  if (downloadState.failedPages.length > 0) {
    console.log(`失敗したページをリトライします: ${downloadState.failedPages.length}ページ`);
    
    if (tab) {
      // コンテンツスクリプトへのメッセージ送信時にエラーをキャッチ
      try {
        await chrome.tabs.sendMessage(tab.id, { 
          action: "showProgress", 
          message: `失敗したページをリトライ: ${downloadState.failedPages.length}ページ` 
        });
      } catch (error) {
        // コンテンツスクリプトが存在しない場合のエラーは無視
      }
    }
    
    for (let retryCount = 1; retryCount <= maxRetries && downloadState.failedPages.length > 0; retryCount++) {
      // 一時停止中は待機
      while (downloadState.isPaused && downloadState.isDownloading) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
      
      // ダウンロードがキャンセルされた場合は終了
      if (!downloadState.isDownloading) {
        break;
      }
      
      downloadState.retryCount = retryCount;
      
      console.log(`リトライ ${retryCount} 回目: ${downloadState.failedPages.length}ページ`);
      
      if (tab) {
        // コンテンツスクリプトへのメッセージ送信時にエラーをキャッチ
        try {
          await chrome.tabs.sendMessage(tab.id, { 
            action: "showProgress", 
            message: `リトライ ${retryCount}/${maxRetries}: ${downloadState.failedPages.length}ページ` 
          });
        } catch (error) {
          // コンテンツスクリプトが存在しない場合のエラーは無視
        }
      }
      
      const retryResults = await Promise.all(
        downloadState.failedPages.map(async (page) => {
          // 一時停止中は待機
          while (downloadState.isPaused && downloadState.isDownloading) {
            await new Promise(resolve => setTimeout(resolve, 500));
          }
          
          const success = await downloadPage(bookId, page);
          // リトライ時も待機
          await new Promise(resolve => setTimeout(resolve, 300));
          return { page, success };
        })
      );
      
      // 成功したページを除外
      downloadState.failedPages = retryResults
        .filter(result => !result.success)
        .map(result => result.page);
      
      if (downloadState.failedPages.length === 0) {
        console.log('すべてのリトライが成功しました');
        break;
      }
      
      // 次のリトライ前に待機
      if (retryCount < maxRetries) {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }
  }
  
  // 最終結果
  if (downloadState.isDownloading) {
    if (downloadState.failedPages.length === 0) {
      console.log('すべてのページのダウンロードが完了しました');
      if (tab) {
        // コンテンツスクリプトへのメッセージ送信時にエラーをキャッチ
        try {
          await chrome.tabs.sendMessage(tab.id, { 
            action: "showProgress", 
            message: `ダウンロード完了: 全${totalPages}ページ` 
          });
        } catch (error) {
          // コンテンツスクリプトが存在しない場合のエラーは無視
        }
      }
    } else {
      console.log(`${downloadState.failedPages.length}ページのダウンロードに失敗しました:`, downloadState.failedPages);
      if (tab) {
        // コンテンツスクリプトへのメッセージ送信時にエラーをキャッチ
        try {
          await chrome.tabs.sendMessage(tab.id, { 
            action: "showProgress", 
            message: `ダウンロード完了: ${totalPages - downloadState.failedPages.length}/${totalPages}ページ (失敗: ${downloadState.failedPages.length}ページ)` 
          });
        } catch (error) {
          // コンテンツスクリプトが存在しない場合のエラーは無視
        }
      }
    }
    
    // ダウンロード状態をリセット
    downloadState.isDownloading = false;
    downloadState.isPaused = false;
    
    if (tab) {
      // コンテンツスクリプトへのメッセージ送信時にエラーをキャッチ
      try {
        await chrome.tabs.sendMessage(tab.id, { 
          action: "updateDownloadState", 
          state: downloadState 
        });
      } catch (error) {
        // コンテンツスクリプトが存在しない場合のエラーは無視
      }
    }
  }
}

// ダウンロードを一時停止
function pauseDownload() {
  if (downloadState.isDownloading && !downloadState.isPaused) {
    downloadState.isPaused = true;
    console.log('ダウンロードを一時停止しました');
    
    // タブに状態を通知
    chrome.tabs.query({ active: true, currentWindow: true }).then((tabs) => {
      if (tabs[0]) {
        // コンテンツスクリプトへのメッセージ送信時にエラーをキャッチ
        chrome.tabs.sendMessage(tabs[0].id, { 
          action: "updateDownloadState", 
          state: downloadState 
        }).catch(error => {
          // コンテンツスクリプトが存在しない場合のエラーは無視
        });
        
        chrome.tabs.sendMessage(tabs[0].id, { 
          action: "showProgress", 
          message: 'ダウンロードを一時停止しました' 
        }).catch(error => {
          // コンテンツスクリプトが存在しない場合のエラーは無視
        });
      }
    });
    return true;
  }
  return false;
}

// ダウンロードを再開
function resumeDownload() {
  if (downloadState.isDownloading && downloadState.isPaused) {
    downloadState.isPaused = false;
    console.log('ダウンロードを再開しました');
    
    // タブに状態を通知
    chrome.tabs.query({ active: true, currentWindow: true }).then((tabs) => {
      if (tabs[0]) {
        // コンテンツスクリプトへのメッセージ送信時にエラーをキャッチ
        chrome.tabs.sendMessage(tabs[0].id, { 
          action: "updateDownloadState", 
          state: downloadState 
        }).catch(error => {
          // コンテンツスクリプトが存在しない場合のエラーは無視
        });
        
        chrome.tabs.sendMessage(tabs[0].id, { 
          action: "showProgress", 
          message: `ダウンロードを再開しました: ${downloadState.currentPage}/${downloadState.totalPages}ページ` 
        }).catch(error => {
          // コンテンツスクリプトが存在しない場合のエラーは無視
        });
      }
    });
    return true;
  }
  return false;
}

// ダウンロードをキャンセル
function cancelDownload() {
  if (downloadState.isDownloading) {
    downloadState.isDownloading = false;
    downloadState.isPaused = false;
    console.log('ダウンロードをキャンセルしました');
    
    // タブに状態を通知
    chrome.tabs.query({ active: true, currentWindow: true }).then((tabs) => {
      if (tabs[0]) {
        // コンテンツスクリプトへのメッセージ送信時にエラーをキャッチ
        chrome.tabs.sendMessage(tabs[0].id, { 
          action: "updateDownloadState", 
          state: downloadState 
        }).catch(error => {
          // コンテンツスクリプトが存在しない場合のエラーは無視
        });
        
        chrome.tabs.sendMessage(tabs[0].id, { 
          action: "showProgress", 
          message: 'ダウンロードをキャンセルしました' 
        }).catch(error => {
          // コンテンツスクリプトが存在しない場合のエラーは無視
        });
      }
    });
    return true;
  }
  return false;
}

// メッセージリスナー
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  console.log('メッセージ受信:', request);
  
  if (request.action === "startDownload" && request.bookId) {
    // 非同期処理を正しく処理するために Promise を使用
    (async () => {
      try {
        const totalPages = await getTotalPages(request.bookId);
        console.log('総ページ数:', totalPages);
        
        if (totalPages > 0) {
          await downloadAllPages(request.bookId, totalPages);
          sendResponse({ success: true, message: `全${totalPages}ページのダウンロードが完了しました` });
        } else {
          sendResponse({ success: false, error: 'ページ数の取得に失敗しました' });
        }
      } catch (error) {
        console.error('ダウンロード処理中のエラー:', error);
        sendResponse({ success: false, error: error.message });
      }
    })();
    return true;
  } else if (request.action === "pauseDownload") {
    const success = pauseDownload();
    sendResponse({ success: success });
    return true;
  } else if (request.action === "resumeDownload") {
    const success = resumeDownload();
    sendResponse({ success: success });
    return true;
  } else if (request.action === "cancelDownload") {
    const success = cancelDownload();
    sendResponse({ success: success });
    return true;
  } else if (request.action === "getDownloadState") {
    sendResponse({ state: downloadState });
    return true;
  }
});