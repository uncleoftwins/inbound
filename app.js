(function () {
  'use strict';

  const STORAGE_KEY_API = 'wms_gas_api_url';
  const STORAGE_KEY_AUTO_PALLET = 'wms_auto_pallet_v1';
  const PRESET_PALLET_TYPES = ['N11', 'EL18', 'EL19', '11A', '18F'];

  const state = {
    apiUrl: '',
    today: getLocalKstToday(),
    records: [],
    meta: {
      vendors: [],
      pallets: [],
      palletTypes: [],
      products: [],
    },
    groupMode: 'pallet',
    activeTab: 'inbound',
    isSyncing: false,
    lastSyncedAt: '',
    uidSeq: 0,
    editingUid: null,
    isSavingEdit: false,
  };

  const syncQueue = {
    pending: [],
    inFlight: [],
    failed: [],
    isFlushing: false,
    seq: 0,
  };

  const scannerState = {
    instance: null,
    isRunning: false,
    targetInputId: null,
    targetLabel: '',
    isHandlingResult: false,
    torchOn: false,
  };

  const dom = {};

  document.addEventListener('DOMContentLoaded', initApp);

  function initApp() {
    cacheDom();
    bindEvents();
    state.apiUrl = resolveInitialApiUrl();
    restoreAutoPalletPref();
    setTodayDate();
    syncPalletTypeUI(false);
    syncEditPalletTypeUI(false);
    updateApiBanner();
    updateQueueIndicators();

    if (state.apiUrl) {
      loadAppData(false);
    } else {
      dom.syncStatusText.textContent = 'API 주소를 설정해 주세요';
      if (dom.autoPalletToggle.checked && !dom.palletNumber.value.trim()) {
        applyNextPalletNumber(false);
      }
      renderAllViews();
    }
  }

  function cacheDom() {
    dom.appMain = document.getElementById('appMain');
    dom.syncStatusText = document.getElementById('syncStatusText');
    dom.pendingBadge = document.getElementById('pendingBadge');
    dom.openSettingsBtn = document.getElementById('openSettingsBtn');
    dom.refreshBtn = document.getElementById('refreshBtn');
    dom.apiSetupBanner = document.getElementById('apiSetupBanner');
    dom.bannerOpenSettingsBtn = document.getElementById('bannerOpenSettingsBtn');

    // Navigation & Tabs (Mobile 4탭 + PC 3탭)
    dom.navButtons = Array.from(document.querySelectorAll('.nav-btn'));
    dom.pcNavButtons = Array.from(document.querySelectorAll('.pc-nav-btn'));
    dom.tabPanels = {
      inbound: document.getElementById('tab-inbound'),
      recent: document.getElementById('tab-recent'),
      dashboard: document.getElementById('tab-dashboard'),
      history: document.getElementById('tab-history'),
    };

    // Inbound Form
    dom.inboundForm = document.getElementById('inboundForm');
    dom.resetFormBtn = document.getElementById('resetFormBtn');
    dom.productName = document.getElementById('productName');
    dom.productKeyboardBtn = document.getElementById('productKeyboardBtn');
    dom.palletNumber = document.getElementById('palletNumber');
    dom.autoPalletToggle = document.getElementById('autoPalletToggle');
    dom.nextPalletBtn = document.getElementById('nextPalletBtn');
    dom.palletType = document.getElementById('palletType');
    dom.palletTypeCustomWrap = document.getElementById('palletTypeCustomWrap');
    dom.palletTypeCustom = document.getElementById('palletTypeCustom');
    dom.palletTypeCustomError = document.getElementById('palletTypeCustomError');
    dom.quantity = document.getElementById('quantity');
    dom.inboundDate = document.getElementById('inboundDate');
    dom.setTodayBtn = document.getElementById('setTodayBtn');
    dom.vendor = document.getElementById('vendor');
    dom.keepBatchInfo = document.getElementById('keepBatchInfo');
    dom.submitBtn = document.getElementById('submitBtn');
    dom.productSuggestions = document.getElementById('productSuggestions');
    dom.palletSuggestions = document.getElementById('palletSuggestions');
    dom.vendorSuggestions = document.getElementById('vendorSuggestions');
    dom.recentVendorChips = document.getElementById('recentVendorChips');

    // Recent Tab
    dom.recentTodaySummary = document.getElementById('recentTodaySummary');
    dom.failedSyncBar = document.getElementById('failedSyncBar');
    dom.failedSyncText = document.getElementById('failedSyncText');
    dom.retryFailedBtn = document.getElementById('retryFailedBtn');
    dom.recentInboundList = document.getElementById('recentInboundList');
    dom.goToHistoryBtn = document.getElementById('goToHistoryBtn');

    // Dashboard
    dom.kpiTotalQty = document.getElementById('kpiTotalQty');
    dom.kpiRecordCount = document.getElementById('kpiRecordCount');
    dom.kpiPalletCount = document.getElementById('kpiPalletCount');
    dom.kpiVendorCount = document.getElementById('kpiVendorCount');
    dom.filterPallet = document.getElementById('filterPallet');
    dom.filterVendor = document.getElementById('filterVendor');
    dom.filterPalletType = document.getElementById('filterPalletType');
    dom.clearDashboardFiltersBtn = document.getElementById('clearDashboardFiltersBtn');
    dom.segButtons = Array.from(document.querySelectorAll('.seg-btn'));
    dom.dashboardList = document.getElementById('dashboardList');

    // History & Search
    dom.historySearch = document.getElementById('historySearch');
    dom.clearSearchBtn = document.getElementById('clearSearchBtn');
    dom.historySummaryText = document.getElementById('historySummaryText');
    dom.historyList = document.getElementById('historyList');

    // Edit Modal
    dom.editModal = document.getElementById('editModal');
    dom.closeEditModalBtn = document.getElementById('closeEditModalBtn');
    dom.cancelEditBtn = document.getElementById('cancelEditBtn');
    dom.editForm = document.getElementById('editForm');
    dom.editProductName = document.getElementById('editProductName');
    dom.editPalletNumber = document.getElementById('editPalletNumber');
    dom.editPalletType = document.getElementById('editPalletType');
    dom.editPalletTypeCustomWrap = document.getElementById('editPalletTypeCustomWrap');
    dom.editPalletTypeCustom = document.getElementById('editPalletTypeCustom');
    dom.editPalletTypeCustomError = document.getElementById('editPalletTypeCustomError');
    dom.editQuantity = document.getElementById('editQuantity');
    dom.editDate = document.getElementById('editDate');
    dom.editVendor = document.getElementById('editVendor');
    dom.saveEditBtn = document.getElementById('saveEditBtn');

    // Scanner Modal
    dom.scannerModal = document.getElementById('scannerModal');
    dom.scannerModalTitle = document.getElementById('scannerModalTitle');
    dom.torchToggleBtn = document.getElementById('torchToggleBtn');
    dom.closeScannerBtn = document.getElementById('closeScannerBtn');
    dom.scannerStatusText = document.getElementById('scannerStatusText');
    dom.photoScanBtn = document.getElementById('photoScanBtn');
    dom.barcodeFileInput = document.getElementById('barcodeFileInput');

    // Settings Modal
    dom.settingsModal = document.getElementById('settingsModal');
    dom.closeSettingsBtn = document.getElementById('closeSettingsBtn');
    dom.apiUrlInput = document.getElementById('apiUrlInput');
    dom.apiTestStatus = document.getElementById('apiTestStatus');
    dom.testApiBtn = document.getElementById('testApiBtn');
    dom.saveApiBtn = document.getElementById('saveApiBtn');

    // Toast
    dom.toast = document.getElementById('toast');
  }

  function bindEvents() {
    // 모바일 탭 전환
    dom.navButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchTab(btn.dataset.tab);
      });
    });

    // PC 상단 탭 전환
    dom.pcNavButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchTab(btn.dataset.pcTab);
      });
    });

    dom.goToHistoryBtn.addEventListener('click', function () {
      switchTab('history');
    });

    dom.pendingBadge.addEventListener('click', function () {
      switchTab('recent');
    });

    dom.retryFailedBtn.addEventListener('click', retryFailedItems);

    dom.refreshBtn.addEventListener('click', function () {
      if (!state.apiUrl) {
        openSettingsModal();
        return;
      }
      loadAppData(true);
    });

    // API 설정 모달
    dom.openSettingsBtn.addEventListener('click', openSettingsModal);
    dom.bannerOpenSettingsBtn.addEventListener('click', openSettingsModal);
    dom.closeSettingsBtn.addEventListener('click', closeSettingsModal);
    dom.settingsModal.addEventListener('click', function (e) {
      if (e.target === dom.settingsModal) closeSettingsModal();
    });
    dom.testApiBtn.addEventListener('click', handleTestApiConnection);
    dom.saveApiBtn.addEventListener('click', handleSaveApiSettings);

    // 팔레트 번호 자동 갱신 토글 & +1 버튼
    dom.autoPalletToggle.addEventListener('change', function () {
      try {
        localStorage.setItem(STORAGE_KEY_AUTO_PALLET, dom.autoPalletToggle.checked ? '1' : '0');
      } catch (e) {}
      if (dom.autoPalletToggle.checked) {
        applyNextPalletNumber(true);
      }
    });

    dom.nextPalletBtn.addEventListener('click', function () {
      applyNextPalletNumber(true);
    });

    // 팔레트 타입 select 변경 ('기타' 직접 입력 토글)
    dom.palletType.addEventListener('change', function () {
      syncPalletTypeUI(true);
    });

    dom.palletTypeCustom.addEventListener('input', function () {
      if (dom.palletTypeCustom.value.trim()) {
        clearCustomTypeError();
      }
    });

    // 수정 모달 팔레트 타입 select 변경 ('기타' 직접 입력 토글)
    dom.editPalletType.addEventListener('change', function () {
      syncEditPalletTypeUI(true);
    });

    dom.editPalletTypeCustom.addEventListener('input', function () {
      if (dom.editPalletTypeCustom.value.trim()) {
        clearEditCustomTypeError();
      }
    });

    dom.closeEditModalBtn.addEventListener('click', closeEditModal);
    dom.cancelEditBtn.addEventListener('click', closeEditModal);
    dom.editModal.addEventListener('click', function (e) {
      if (e.target === dom.editModal) closeEditModal();
    });
    dom.editForm.addEventListener('submit', handleEditFormSubmit);

    // 수정 / 삭제 버튼 통합 이벤트 위임 (최근 입고 · 재고 현황 · 이력 검색)
    [dom.recentInboundList, dom.dashboardList, dom.historyList].forEach(function (container) {
      container.addEventListener('click', handleRecordActionClick);
    });

    // 수량 빠른 증감 버튼
    document.querySelectorAll('[data-qty-delta]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const delta = parseInt(btn.dataset.qtyDelta, 10) || 0;
        const current = parseInt(dom.quantity.value, 10) || 0;
        const next = Math.max(1, current + delta);
        dom.quantity.value = String(next);
      });
    });

    dom.setTodayBtn.addEventListener('click', function () {
      setTodayDate();
      showToast('오늘 날짜로 설정되었습니다.', 'info');
    });

    dom.resetFormBtn.addEventListener('click', function () {
      resetInboundForm(false, true);
      showToast('입력 내용을 초기화했습니다.', 'info');
    });

    // 상품명 가상 키보드 토글 (스캔 전용 inputmode="none" <-> 직접 타이핑 "text")
    dom.productKeyboardBtn.addEventListener('mousedown', function (e) {
      e.preventDefault();
    });
    dom.productKeyboardBtn.addEventListener('click', toggleProductKeyboard);
    dom.productName.addEventListener('blur', function () {
      lockProductKeyboard();
    });

    // 블루투스/USB 바코드 스캐너 엔터키 흐름 지원
    dom.productName.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        lockProductKeyboard();
        if (dom.autoPalletToggle.checked && dom.palletNumber.value.trim()) {
          if (!isTouchDevice()) {
            dom.quantity.focus();
            dom.quantity.select();
          } else {
            dom.productName.blur();
          }
        } else if (!isTouchDevice()) {
          dom.palletNumber.focus();
        } else {
          dom.productName.blur();
        }
      }
    });

    dom.palletNumber.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        dom.quantity.focus();
        dom.quantity.select();
      }
    });

    dom.inboundForm.addEventListener('submit', handleFormSubmit);

    // 대시보드 필터 & 뷰 전환
    dom.filterPallet.addEventListener('change', renderDashboard);
    dom.filterVendor.addEventListener('change', renderDashboard);
    dom.filterPalletType.addEventListener('change', renderDashboard);

    dom.clearDashboardFiltersBtn.addEventListener('click', function () {
      dom.filterPallet.value = '';
      dom.filterVendor.value = '';
      dom.filterPalletType.value = '';
      renderDashboard();
    });

    dom.segButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.groupMode = btn.dataset.groupMode;
        dom.segButtons.forEach(function (b) {
          const active = b.dataset.groupMode === state.groupMode;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-selected', String(active));
        });
        renderDashboard();
      });
    });

    // 그룹 카드 아코디언 이벤트 위임
    dom.dashboardList.addEventListener('click', function (e) {
      if (e.target.closest('[data-record-action]')) return;
      const summaryBtn = e.target.closest('.group-summary');
      if (!summaryBtn) return;
      const card = summaryBtn.closest('.group-card');
      if (!card) return;
      const isOpen = card.classList.toggle('is-open');
      summaryBtn.setAttribute('aria-expanded', String(isOpen));
    });

    // 이력 즉시 검색
    dom.historySearch.addEventListener('input', function () {
      dom.clearSearchBtn.hidden = !dom.historySearch.value;
      renderHistory();
    });

    dom.clearSearchBtn.addEventListener('click', function () {
      dom.historySearch.value = '';
      dom.clearSearchBtn.hidden = true;
      dom.historySearch.focus();
      renderHistory();
    });

    // 바코드 스캔 버튼
    document.querySelectorAll('[data-scan-target]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openScanner(btn.dataset.scanTarget, btn.dataset.scanLabel || '바코드');
      });
    });

    dom.torchToggleBtn.addEventListener('click', toggleScannerTorch);
    dom.closeScannerBtn.addEventListener('click', closeScanner);
    dom.scannerModal.addEventListener('click', function (e) {
      if (e.target === dom.scannerModal) closeScanner();
    });

    dom.photoScanBtn.addEventListener('click', function () {
      dom.barcodeFileInput.value = '';
      dom.barcodeFileInput.click();
    });

    dom.barcodeFileInput.addEventListener('change', handlePhotoBarcodeFile);

    window.addEventListener('beforeunload', function (e) {
      if (hasUnsyncedItems()) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
  }

  /* ======================== 팔레트 번호 자동 갱신 (+1 방식) ======================== */
  function restoreAutoPalletPref() {
    try {
      dom.autoPalletToggle.checked = localStorage.getItem(STORAGE_KEY_AUTO_PALLET) === '1';
    } catch (e) {
      dom.autoPalletToggle.checked = false;
    }
  }

  function computeNextPalletNumber(records) {
    const list = Array.isArray(records) ? records : [];
    let targetPrefix = null;
    let targetSuffix = null;
    let padWidth = 3;

    // 가장 최신(상단) 레코드에서 숫자 포함 팔레트 번호 패턴 감지
    for (let i = 0; i < list.length; i++) {
      const pn = String(list[i].palletNumber || '').trim();
      const m = pn.match(/^(.*?)(\d+)([^\d]*)$/);
      if (m) {
        targetPrefix = m[1];
        padWidth = Math.max(m[2].length, 1);
        targetSuffix = m[3];
        break;
      }
    }

    if (targetPrefix === null) {
      return 'PLT-001';
    }

    const prefixLower = targetPrefix.toLowerCase();
    const suffixLower = targetSuffix.toLowerCase();
    let maxNum = 0;

    for (let i = 0; i < list.length; i++) {
      const pn = String(list[i].palletNumber || '').trim();
      const m = pn.match(/^(.*?)(\d+)([^\d]*)$/);
      if (!m) continue;
      if (m[1].toLowerCase() === prefixLower && m[3].toLowerCase() === suffixLower) {
        const num = parseInt(m[2], 10);
        if (Number.isFinite(num) && num > maxNum) {
          maxNum = num;
        }
        if (m[2].length > padWidth) {
          padWidth = m[2].length;
        }
      }
    }

    return targetPrefix + String(maxNum + 1).padStart(padWidth, '0') + targetSuffix;
  }

  function applyNextPalletNumber(showFeedback) {
    const nextNo = computeNextPalletNumber(state.records);
    dom.palletNumber.value = nextNo;
    if (showFeedback) {
      showToast('팔레트 번호 자동 갱신: ' + nextNo, 'info');
    }
  }

  /* ======================== API URL 설정 및 Fetch 통신 ======================== */
  function resolveInitialApiUrl() {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromQuery = (params.get('api') || '').trim();
      if (fromQuery) {
        localStorage.setItem(STORAGE_KEY_API, fromQuery);
        return fromQuery;
      }
    } catch (e) {}

    try {
      const saved = (localStorage.getItem(STORAGE_KEY_API) || '').trim();
      if (saved) return saved;
    } catch (e) {}

    if (window.APP_CONFIG && typeof window.APP_CONFIG.GAS_API_URL === 'string') {
      return window.APP_CONFIG.GAS_API_URL.trim();
    }

    return '';
  }

  function updateApiBanner() {
    dom.apiSetupBanner.hidden = Boolean(state.apiUrl);
  }

  function openSettingsModal() {
    dom.apiUrlInput.value = state.apiUrl || '';
    dom.apiTestStatus.className = 'settings-status';
    dom.apiTestStatus.textContent = '구글 시트 Apps Script 웹 앱 배포 주소(.../exec)를 입력하세요.';
    dom.settingsModal.hidden = false;
  }

  function closeSettingsModal() {
    dom.settingsModal.hidden = true;
  }

  async function handleTestApiConnection() {
    const url = normalizeApiUrl(dom.apiUrlInput.value);
    if (!url) {
      setSettingsStatus('유효한 https://script.google.com/.../exec 주소를 입력해 주세요.', 'error');
      return;
    }

    setSettingsStatus('서버 연결을 확인하고 있습니다...', '');
    try {
      const res = await fetchJsonGet(url, 'ping');
      if (res && res.ok) {
        setSettingsStatus('연결 성공! (' + (res.today || '정상 응답') + ')', 'ok');
      } else {
        setSettingsStatus('응답 형식이 올바르지 않습니다. Code.gs가 최신 버전인지 확인해 주세요.', 'error');
      }
    } catch (err) {
      setSettingsStatus('연결 실패: ' + extractErrorMessage(err), 'error');
    }
  }

  function handleSaveApiSettings() {
    const url = normalizeApiUrl(dom.apiUrlInput.value);
    if (!url) {
      setSettingsStatus('유효한 https://script.google.com/.../exec 주소를 입력해 주세요.', 'error');
      return;
    }

    state.apiUrl = url;
    try {
      localStorage.setItem(STORAGE_KEY_API, url);
    } catch (e) {}

    updateApiBanner();
    closeSettingsModal();
    showToast('API 주소를 저장했습니다.', 'success');
    loadAppData(true);
    if (syncQueue.failed.length > 0) {
      retryFailedItems();
    }
  }

  function setSettingsStatus(msg, kind) {
    dom.apiTestStatus.textContent = msg;
    dom.apiTestStatus.className = 'settings-status';
    if (kind === 'ok') dom.apiTestStatus.classList.add('is-ok');
    if (kind === 'error') dom.apiTestStatus.classList.add('is-error');
  }

  function normalizeApiUrl(raw) {
    const val = String(raw || '').trim();
    if (!val) return '';
    if (!/^https:\/\/script\.google\.com\//i.test(val)) return '';
    return val;
  }

  async function fetchJsonGet(baseUrl, action) {
    const sep = baseUrl.indexOf('?') === -1 ? '?' : '&';
    const url = baseUrl + sep + 'action=' + encodeURIComponent(action) + '&_t=' + Date.now();
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      cache: 'no-store',
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const text = await response.text();
    try {
      return JSON.parse(text);
    } catch (e) {
      throw new Error('JSON 응답이 아닙니다. 웹 앱 배포 권한 및 최신 배포 여부를 확인하세요.');
    }
  }

  async function fetchJsonPost(baseUrl, payloadObj) {
    const response = await fetch(baseUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payloadObj),
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const text = await response.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      throw new Error('서버 응답을 해석할 수 없습니다. Apps Script 최신 배포 여부를 확인하세요.');
    }
    if (!data || data.ok === false) {
      throw new Error((data && data.error) || '시트 처리에 실패했습니다.');
    }
    return data;
  }

  /* ======================== 탭 전환 & 팔레트 타입 ======================== */
  function switchTab(tabName) {
    if (!dom.tabPanels[tabName]) return;
    state.activeTab = tabName;

    Object.keys(dom.tabPanels).forEach(function (key) {
      dom.tabPanels[key].classList.toggle('is-active', key === tabName);
    });

    dom.navButtons.forEach(function (btn) {
      btn.classList.toggle('is-active', btn.dataset.tab === tabName);
    });

    const pcActive = tabName === 'recent' ? 'inbound' : tabName;
    dom.pcNavButtons.forEach(function (btn) {
      btn.classList.toggle('is-active', btn.dataset.pcTab === pcActive);
    });

    dom.appMain.classList.toggle('is-work-view', pcActive === 'inbound');

    if (tabName === 'recent' || pcActive === 'inbound') {
      renderRecentInbound();
    }
    if (tabName === 'dashboard') {
      renderDashboard();
    } else if (tabName === 'history') {
      renderHistory();
    }
  }

  function syncPalletTypeUI(shouldFocusCustom) {
    const isOther = dom.palletType.value === '기타';
    dom.palletTypeCustomWrap.hidden = !isOther;
    dom.palletTypeCustom.required = isOther;

    if (isOther) {
      if (shouldFocusCustom) {
        setTimeout(function () {
          dom.palletTypeCustom.focus();
        }, 30);
      }
    } else {
      clearCustomTypeError();
    }
  }

  function getResolvedPalletType() {
    if (dom.palletType.value === '기타') {
      return dom.palletTypeCustom.value.trim();
    }
    return dom.palletType.value;
  }

  function showCustomTypeError() {
    dom.palletTypeCustom.classList.add('is-invalid');
    dom.palletTypeCustomError.hidden = false;
  }

  function clearCustomTypeError() {
    dom.palletTypeCustom.classList.remove('is-invalid');
    dom.palletTypeCustomError.hidden = true;
  }

  function syncEditPalletTypeUI(shouldFocusCustom) {
    const isOther = dom.editPalletType.value === '기타';
    dom.editPalletTypeCustomWrap.hidden = !isOther;
    dom.editPalletTypeCustom.required = isOther;
    if (isOther) {
      if (shouldFocusCustom) {
        setTimeout(function () {
          dom.editPalletTypeCustom.focus();
        }, 30);
      }
    } else {
      clearEditCustomTypeError();
    }
  }

  function showEditCustomTypeError() {
    dom.editPalletTypeCustom.classList.add('is-invalid');
    dom.editPalletTypeCustomError.hidden = false;
  }

  function clearEditCustomTypeError() {
    dom.editPalletTypeCustom.classList.remove('is-invalid');
    dom.editPalletTypeCustomError.hidden = true;
  }

  /* ======================== 데이터 로드 및 고속 배치 저장 ======================== */
  function assignUid(rec) {
    if (!rec._uid) {
      rec._uid = rec.clientId || 'r_' + (++state.uidSeq);
    }
    return rec;
  }

  async function loadAppData(showFeedback) {
    if (state.isSyncing || !state.apiUrl) return;
    state.isSyncing = true;
    dom.refreshBtn.classList.add('is-spinning');

    try {
      const res = await fetchJsonGet(state.apiUrl, 'getData');
      applyServerData(res);
      if (showFeedback) {
        showToast('시트 데이터를 최신으로 동기화했습니다.', 'success');
      }
    } catch (err) {
      dom.syncStatusText.textContent = '동기화 실패 · ⚙ 주소 확인';
      showToast('데이터 조회 실패: ' + extractErrorMessage(err), 'error');
    } finally {
      state.isSyncing = false;
      dom.refreshBtn.classList.remove('is-spinning');
    }
  }

  function applyServerData(res) {
    if (!res) return;
    state.today = res.today || getLocalKstToday();
    const serverRecords = (Array.isArray(res.records) ? res.records : []).map(function (r) {
      return assignUid(Object.assign({ syncStatus: 'synced' }, r));
    });

    const unsyncedLocal = state.records.filter(function (r) {
      return r.syncStatus === 'pending' || r.syncStatus === 'failed';
    });

    state.records = unsyncedLocal.concat(serverRecords);
    rebuildLocalMeta();

    if (!dom.inboundDate.value) {
      setTodayDate();
    }
    if (dom.autoPalletToggle.checked && !dom.palletNumber.value.trim()) {
      applyNextPalletNumber(false);
    }

    state.lastSyncedAt = res.updatedAt || getLocalTimeStr();
    updateQueueIndicators();
    renderAllViews();
  }

  function renderAllViews() {
    populateAutocompleteAndFilters();
    renderRecentInbound();
    if (state.activeTab === 'dashboard') renderDashboard();
    if (state.activeTab === 'history') renderHistory();
  }

  function handleFormSubmit(e) {
    e.preventDefault();

    if (!state.apiUrl) {
      showToast('먼저 상단 ⚙ 버튼에서 Apps Script API 주소를 설정해 주세요.', 'error');
      openSettingsModal();
      return;
    }

    const productName = dom.productName.value.trim();
    let palletNumber = dom.palletNumber.value.trim();
    if (!palletNumber && dom.autoPalletToggle.checked) {
      palletNumber = computeNextPalletNumber(state.records);
      dom.palletNumber.value = palletNumber;
    }

    const selectedType = dom.palletType.value;
    const palletType = getResolvedPalletType();
    const quantity = parseInt(dom.quantity.value, 10);
    const date = dom.inboundDate.value || state.today;
    const vendor = dom.vendor.value.trim();

    if (!productName) {
      showToast('상품명을 입력하거나 바코드를 스캔해 주세요.', 'error');
      dom.productName.focus();
      return;
    }

    if (!palletNumber) {
      showToast('팔레트 번호를 입력하거나 자동/+1 옵션을 사용해 주세요.', 'error');
      dom.palletNumber.focus();
      return;
    }

    if (selectedType === '기타' && !palletType) {
      showCustomTypeError();
      showToast('기타 팔레트 타입을 직접 입력해 주세요.', 'error');
      dom.palletTypeCustom.focus();
      return;
    }

    if (!palletType) {
      showToast('팔레트 타입을 선택해 주세요.', 'error');
      dom.palletType.focus();
      return;
    }

    if (!Number.isInteger(quantity) || quantity < 1) {
      showToast('수량은 1 이상의 정수로 입력해 주세요.', 'error');
      dom.quantity.focus();
      return;
    }

    if (!date) {
      showToast('날짜를 선택해 주세요.', 'error');
      dom.inboundDate.focus();
      return;
    }

    if (!vendor) {
      showToast('업체 정보를 입력해 주세요.', 'error');
      dom.vendor.focus();
      return;
    }

    const clientId = 'c_' + Date.now() + '_' + (++syncQueue.seq);
    const payload = {
      clientId: clientId,
      productName: productName,
      quantity: quantity,
      date: date,
      palletNumber: palletNumber,
      palletType: palletType,
      vendor: vendor,
    };

    const localRecord = assignUid(Object.assign({ syncStatus: 'pending' }, payload));
    state.records.unshift(localRecord);
    addRecordToMeta(localRecord);
    populateAutocompleteAndFilters();
    renderRecentInbound();

    playBeep();
    showToast(
      '등록 접수: ' + payload.productName + ' (' + formatNumber(payload.quantity) + '개 · ' + payload.palletNumber + ')',
      'success'
    );

    const keepBatch = dom.keepBatchInfo.checked;
    resetInboundForm(keepBatch, false);
    lockProductKeyboard();
    // inputmode="none" 상태이므로 블루투스 스캐너 대기 포커스를 유지해도 모바일 가상 키보드는 열리지 않음
    dom.productName.focus();

    syncQueue.pending.push(payload);
    updateQueueIndicators();
    flushSaveQueue();
  }

  async function flushSaveQueue() {
    if (syncQueue.isFlushing || syncQueue.pending.length === 0 || !state.apiUrl) {
      return;
    }

    const batch = syncQueue.pending.splice(0, syncQueue.pending.length);
    syncQueue.inFlight = batch;
    syncQueue.isFlushing = true;
    updateQueueIndicators();

    try {
      const res = await fetchJsonPost(state.apiUrl, {
        action: 'addBatch',
        records: batch,
      });
      applySavedBatchMetadata(batch, res && res.records);
      syncQueue.inFlight = [];
      syncQueue.isFlushing = false;
      state.lastSyncedAt = (res && res.updatedAt) || getLocalTimeStr();
      updateQueueIndicators();
      renderRecentInbound();
      if (state.activeTab === 'dashboard') renderDashboard();
      if (state.activeTab === 'history') renderHistory();
      flushSaveQueue();
    } catch (err) {
      markBatchStatus(batch, 'failed');
      syncQueue.failed = syncQueue.failed.concat(batch);
      syncQueue.inFlight = [];
      syncQueue.isFlushing = false;
      updateQueueIndicators();
      renderRecentInbound();
      showToast('시트 저장 실패: ' + extractErrorMessage(err), 'error');
    }
  }

  function applySavedBatchMetadata(batch, savedRecords) {
    const rowByClientId = new Map();
    if (Array.isArray(savedRecords)) {
      savedRecords.forEach(function (sr) {
        if (sr && sr.clientId && sr.rowNumber) {
          rowByClientId.set(sr.clientId, sr.rowNumber);
        }
      });
    }

    const idSet = new Set(
      batch.map(function (item) {
        return item.clientId;
      })
    );
    state.records.forEach(function (r) {
      if (r.clientId && idSet.has(r.clientId)) {
        r.syncStatus = 'synced';
        if (rowByClientId.has(r.clientId)) {
          r.rowNumber = rowByClientId.get(r.clientId);
        }
      }
    });
  }

  function retryFailedItems() {
    if (syncQueue.failed.length === 0) return;
    if (!state.apiUrl) {
      openSettingsModal();
      return;
    }
    const toRetry = syncQueue.failed.splice(0, syncQueue.failed.length);
    markBatchStatus(toRetry, 'pending');
    syncQueue.pending = syncQueue.pending.concat(toRetry);
    updateQueueIndicators();
    renderRecentInbound();
    flushSaveQueue();
    showToast(toRetry.length + '건 시트 저장을 재시도합니다.', 'info');
  }

  function markBatchStatus(batch, status) {
    const idSet = new Set(
      batch.map(function (item) {
        return item.clientId;
      })
    );
    state.records.forEach(function (r) {
      if (r.clientId && idSet.has(r.clientId)) {
        r.syncStatus = status;
      }
    });
  }

  function hasUnsyncedItems() {
    return syncQueue.pending.length > 0 || syncQueue.inFlight.length > 0 || syncQueue.failed.length > 0;
  }

  function updateQueueIndicators() {
    const pendingCount = syncQueue.pending.length + syncQueue.inFlight.length;
    const failedCount = syncQueue.failed.length;

    if (failedCount > 0) {
      dom.pendingBadge.hidden = false;
      dom.pendingBadge.classList.add('is-error');
      dom.pendingBadge.textContent = '실패 ' + failedCount;
      dom.syncStatusText.textContent = '저장 실패 ' + failedCount + '건 · 재시도 필요';
    } else if (pendingCount > 0) {
      dom.pendingBadge.hidden = false;
      dom.pendingBadge.classList.remove('is-error');
      dom.pendingBadge.textContent = '저장 ' + pendingCount;
      dom.syncStatusText.textContent = '시트에 저장 중 (' + pendingCount + '건)...';
    } else {
      dom.pendingBadge.hidden = true;
      dom.pendingBadge.classList.remove('is-error');
      dom.syncStatusText.textContent = !state.apiUrl
        ? 'API 주소를 설정해 주세요'
        : state.lastSyncedAt
          ? '동기화 완료 · ' + state.lastSyncedAt
          : '시트 연결됨';
    }
  }

  function resetInboundForm(keepTypeAndVendor, isManualReset) {
    const savedPallet = dom.palletNumber.value;
    const savedType = dom.palletType.value;
    const savedTypeCustom = dom.palletTypeCustom.value;
    const savedVendor = dom.vendor.value;
    const savedDate = dom.inboundDate.value;

    dom.productName.value = '';
    dom.quantity.value = '1';
    clearCustomTypeError();

    // 팔레트 번호는 '자동(+1)' 체크 여부로만 독립 제어
    if (dom.autoPalletToggle.checked) {
      dom.palletNumber.value = computeNextPalletNumber(state.records);
    } else if (isManualReset) {
      dom.palletNumber.value = '';
    } else {
      dom.palletNumber.value = savedPallet;
    }

    // 타입 · 업체 · 날짜는 '타입 · 업체 유지' 토글로 제어
    if (keepTypeAndVendor) {
      dom.palletType.value = savedType;
      dom.palletTypeCustom.value = savedTypeCustom;
      dom.vendor.value = savedVendor;
      dom.inboundDate.value = savedDate || state.today;
      syncPalletTypeUI(false);
    } else {
      dom.palletType.value = 'N11';
      dom.palletTypeCustom.value = '';
      dom.vendor.value = '';
      setTodayDate();
      syncPalletTypeUI(false);
    }
  }

  /* ======================== 입고 내역 수정 · 삭제 ======================== */
  function findRecordByUid(uid) {
    return state.records.find(function (r) {
      return r._uid === uid;
    });
  }

  function handleRecordActionClick(e) {
    const btn = e.target.closest('[data-record-action]');
    if (!btn) return;
    e.stopPropagation();

    const action = btn.dataset.recordAction;
    const uid = btn.dataset.uid;
    const record = findRecordByUid(uid);
    if (!record) return;

    if (record.syncStatus === 'pending') {
      showToast('시트에 저장 중인 항목입니다. 잠시 후 다시 시도해 주세요.', 'info');
      return;
    }

    if (action === 'edit') {
      openEditModal(record);
    } else if (action === 'delete') {
      handleDeleteRecord(record);
    }
  }

  function openEditModal(record) {
    state.editingUid = record._uid;
    dom.editProductName.value = record.productName || '';
    dom.editPalletNumber.value = record.palletNumber || '';
    dom.editQuantity.value = String(record.quantity || 1);
    dom.editDate.value = record.date || state.today;
    dom.editVendor.value = record.vendor || '';

    const pType = String(record.palletType || '').trim();
    if (PRESET_PALLET_TYPES.indexOf(pType) !== -1) {
      dom.editPalletType.value = pType;
      dom.editPalletTypeCustom.value = '';
    } else {
      dom.editPalletType.value = '기타';
      dom.editPalletTypeCustom.value = pType;
    }
    clearEditCustomTypeError();
    syncEditPalletTypeUI(false);

    dom.saveEditBtn.disabled = false;
    dom.saveEditBtn.textContent = '수정 저장';
    dom.editModal.hidden = false;
  }

  function closeEditModal() {
    state.editingUid = null;
    dom.editModal.hidden = true;
  }

  async function handleEditFormSubmit(e) {
    e.preventDefault();
    if (state.isSavingEdit) return;

    const record = findRecordByUid(state.editingUid);
    if (!record) {
      closeEditModal();
      return;
    }

    const productName = dom.editProductName.value.trim();
    const palletNumber = dom.editPalletNumber.value.trim();
    const selectedType = dom.editPalletType.value;
    const palletType = selectedType === '기타' ? dom.editPalletTypeCustom.value.trim() : selectedType;
    const quantity = parseInt(dom.editQuantity.value, 10);
    const date = dom.editDate.value;
    const vendor = dom.editVendor.value.trim();

    if (!productName || !palletNumber || !date || !vendor || !Number.isInteger(quantity) || quantity < 1) {
      showToast('필수 항목을 모두 올바르게 입력해 주세요.', 'error');
      return;
    }
    if (selectedType === '기타' && !palletType) {
      showEditCustomTypeError();
      dom.editPalletTypeCustom.focus();
      showToast('기타 팔레트 타입을 직접 입력해 주세요.', 'error');
      return;
    }

    const updated = {
      productName: productName,
      quantity: quantity,
      date: date,
      palletNumber: palletNumber,
      palletType: palletType,
      vendor: vendor,
    };

    // 아직 시트에 저장 실패 상태로 남아 있던 로컬 항목은 로컬에서 바로 수정
    if (record.syncStatus === 'failed') {
      Object.assign(record, updated);
      const failedItem = syncQueue.failed.find(function (f) {
        return f.clientId === record.clientId;
      });
      if (failedItem) Object.assign(failedItem, updated);
      rebuildLocalMeta();
      renderAllViews();
      closeEditModal();
      showToast('대기 항목을 수정했습니다. 재시도 버튼으로 시트에 저장하세요.', 'success');
      return;
    }

    state.isSavingEdit = true;
    dom.saveEditBtn.disabled = true;
    dom.saveEditBtn.textContent = '저장 중...';

    try {
      const res = await fetchJsonPost(state.apiUrl, {
        action: 'update',
        rowNumber: record.rowNumber || 0,
        original: snapshotRecord(record),
        updated: updated,
      });

      Object.assign(record, updated);
      if (res && res.rowNumber) record.rowNumber = res.rowNumber;
      record.syncStatus = 'synced';
      state.lastSyncedAt = (res && res.updatedAt) || getLocalTimeStr();

      rebuildLocalMeta();
      updateQueueIndicators();
      renderAllViews();
      closeEditModal();
      showToast('입고 내역을 수정했습니다.', 'success');
    } catch (err) {
      showToast('수정 실패: ' + extractErrorMessage(err), 'error');
    } finally {
      state.isSavingEdit = false;
      dom.saveEditBtn.disabled = false;
      dom.saveEditBtn.textContent = '수정 저장';
    }
  }

  async function handleDeleteRecord(record) {
    const ok = window.confirm(
      '아래 입고 내역을 삭제할까요?\n\n' +
        '• 상품명: ' + record.productName + '\n' +
        '• 팔레트: ' + record.palletNumber + ' (' + (record.palletType || '-') + ')\n' +
        '• 수량: ' + formatNumber(record.quantity) + '개\n' +
        '• 업체: ' + record.vendor
    );
    if (!ok) return;

    // 실패 대기 상태 로컬 항목은 시트 호출 없이 즉시 제거
    if (record.syncStatus === 'failed') {
      syncQueue.failed = syncQueue.failed.filter(function (f) {
        return f.clientId !== record.clientId;
      });
      state.records = state.records.filter(function (r) {
        return r._uid !== record._uid;
      });
      rebuildLocalMeta();
      updateQueueIndicators();
      renderAllViews();
      showToast('실패 대기 항목을 삭제했습니다.', 'success');
      return;
    }

    try {
      const res = await fetchJsonPost(state.apiUrl, {
        action: 'delete',
        rowNumber: record.rowNumber || 0,
        original: snapshotRecord(record),
      });

      const deletedRow = (res && res.deletedRow) || record.rowNumber || 0;
      state.records = state.records.filter(function (r) {
        return r._uid !== record._uid;
      });

      // 시트 행 삭제 후 아래 행들의 로컬 rowNumber 보정
      if (deletedRow > 0) {
        state.records.forEach(function (r) {
          if (r.rowNumber && r.rowNumber > deletedRow) {
            r.rowNumber -= 1;
          }
        });
      }

      state.lastSyncedAt = (res && res.updatedAt) || getLocalTimeStr();
      rebuildLocalMeta();
      updateQueueIndicators();
      renderAllViews();
      showToast('입고 내역을 삭제했습니다.', 'success');
    } catch (err) {
      showToast('삭제 실패: ' + extractErrorMessage(err), 'error');
    }
  }

  function snapshotRecord(r) {
    return {
      productName: r.productName || '',
      quantity: Number(r.quantity) || 0,
      date: r.date || '',
      palletNumber: r.palletNumber || '',
      palletType: r.palletType || '',
      vendor: r.vendor || '',
    };
  }

  /* ======================== 자동완성 & 필터 옵션 ======================== */
  function addRecordToMeta(r) {
    if (r.vendor && state.meta.vendors.indexOf(r.vendor) === -1) {
      state.meta.vendors.push(r.vendor);
      state.meta.vendors.sort(compareKo);
    }
    if (r.palletNumber && state.meta.pallets.indexOf(r.palletNumber) === -1) {
      state.meta.pallets.push(r.palletNumber);
      state.meta.pallets.sort(compareKo);
    }
    if (r.palletType && state.meta.palletTypes.indexOf(r.palletType) === -1) {
      state.meta.palletTypes.push(r.palletType);
      state.meta.palletTypes.sort(compareKo);
    }
    if (r.productName && state.meta.products.indexOf(r.productName) === -1) {
      state.meta.products.push(r.productName);
      state.meta.products.sort(compareKo);
    }
  }

  function populateAutocompleteAndFilters() {
    fillDatalist(dom.productSuggestions, state.meta.products);
    fillDatalist(dom.palletSuggestions, state.meta.pallets);
    fillDatalist(dom.vendorSuggestions, state.meta.vendors);

    renderRecentVendorChips();

    fillSelectPreserve(dom.filterPallet, state.meta.pallets, '전체 팔레트');
    fillSelectPreserve(dom.filterVendor, state.meta.vendors, '전체 업체');
    fillSelectPreserve(dom.filterPalletType, state.meta.palletTypes, '전체 타입');
  }

  function fillDatalist(datalistEl, items) {
    datalistEl.innerHTML = (items || [])
      .map(function (item) {
        return '<option value="' + escapeHtml(item) + '"></option>';
      })
      .join('');
  }

  function fillSelectPreserve(selectEl, items, defaultLabel) {
    const prev = selectEl.value;
    const options = ['<option value="">' + escapeHtml(defaultLabel) + '</option>'];
    (items || []).forEach(function (item) {
      options.push('<option value="' + escapeHtml(item) + '">' + escapeHtml(item) + '</option>');
    });
    selectEl.innerHTML = options.join('');
    if (prev && items.indexOf(prev) !== -1) {
      selectEl.value = prev;
    }
  }

  function renderRecentVendorChips() {
    const seen = new Set();
    const recent = [];
    for (let i = 0; i < state.records.length && recent.length < 6; i++) {
      const v = state.records[i].vendor;
      if (v && !seen.has(v)) {
        seen.add(v);
        recent.push(v);
      }
    }

    if (recent.length === 0) {
      dom.recentVendorChips.innerHTML = '';
      return;
    }

    dom.recentVendorChips.innerHTML = recent
      .map(function (v) {
        return '<button type="button" class="vendor-chip" data-vendor="' + escapeHtml(v) + '">' + escapeHtml(v) + '</button>';
      })
      .join('');

    dom.recentVendorChips.querySelectorAll('.vendor-chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        dom.vendor.value = chip.dataset.vendor;
      });
    });
  }

  /* ======================== 최근 입고 탭 ======================== */
  function renderRecentInbound() {
    let todayCount = 0;
    let todayQty = 0;
    state.records.forEach(function (r) {
      if (r.date === state.today) {
        todayCount += 1;
        todayQty += Number(r.quantity) || 0;
      }
    });

    dom.recentTodaySummary.textContent =
      '오늘(' + state.today + ') 입고 ' + formatNumber(todayCount) + '건 · 합계 ' + formatNumber(todayQty) + '개';

    if (syncQueue.failed.length > 0) {
      dom.failedSyncBar.hidden = false;
      dom.failedSyncText.textContent = '시트 저장 실패 ' + syncQueue.failed.length + '건이 있습니다.';
    } else {
      dom.failedSyncBar.hidden = true;
    }

    const recent = state.records.slice(0, 30);
    if (recent.length === 0) {
      dom.recentInboundList.innerHTML = '<div class="empty-state">아직 등록된 입고 내역이 없습니다.</div>';
      return;
    }

    dom.recentInboundList.innerHTML = recent.map(buildRecordCardHtml).join('');
  }

  /* ======================== 재고 현황 대시보드 (건별 수정/삭제 포함) ======================== */
  function renderDashboard() {
    const palletFilter = dom.filterPallet.value;
    const vendorFilter = dom.filterVendor.value;
    const typeFilter = dom.filterPalletType.value;

    const filtered = state.records.filter(function (r) {
      if (palletFilter && r.palletNumber !== palletFilter) return false;
      if (vendorFilter && r.vendor !== vendorFilter) return false;
      if (typeFilter && r.palletType !== typeFilter) return false;
      return true;
    });

    let totalQty = 0;
    const palletSet = new Set();
    const vendorSet = new Set();
    filtered.forEach(function (r) {
      totalQty += Number(r.quantity) || 0;
      if (r.palletNumber) palletSet.add(r.palletNumber);
      if (r.vendor) vendorSet.add(r.vendor);
    });

    dom.kpiTotalQty.textContent = formatNumber(totalQty);
    dom.kpiRecordCount.textContent = formatNumber(filtered.length);
    dom.kpiPalletCount.textContent = formatNumber(palletSet.size);
    dom.kpiVendorCount.textContent = formatNumber(vendorSet.size);

    if (filtered.length === 0) {
      dom.dashboardList.innerHTML = '<div class="empty-state">조건에 해당하는 재고 내역이 없습니다.</div>';
      return;
    }

    if (state.groupMode === 'pallet') {
      renderGroupedByPallet(filtered);
    } else if (state.groupMode === 'product') {
      renderGroupedByProduct(filtered);
    } else {
      renderGroupedByVendor(filtered);
    }
  }

  function renderGroupedByPallet(records) {
    const map = new Map();
    records.forEach(function (r) {
      const key = r.palletNumber || '(팔레트 미지정)';
      if (!map.has(key)) {
        map.set(key, {
          key: key,
          totalQty: 0,
          count: 0,
          types: new Set(),
          vendors: new Set(),
          products: new Map(),
          entries: [],
        });
      }
      const g = map.get(key);
      const qty = Number(r.quantity) || 0;
      g.totalQty += qty;
      g.count += 1;
      if (r.palletType) g.types.add(r.palletType);
      if (r.vendor) g.vendors.add(r.vendor);
      const pKey = r.productName || '(상품명 없음)';
      g.products.set(pKey, (g.products.get(pKey) || 0) + qty);
      g.entries.push(r);
    });

    const groups = Array.from(map.values()).sort(function (a, b) {
      return b.totalQty - a.totalQty || compareKo(a.key, b.key);
    });

    dom.dashboardList.innerHTML = groups
      .map(function (g, index) {
        const typeBadges = Array.from(g.types)
          .map(function (t) {
            return '<span class="badge badge-type">' + escapeHtml(t) + '</span>';
          })
          .join('');
        const vendorText = Array.from(g.vendors).join(', ') || '업체 미지정';

        const summaryRows = Array.from(g.products.entries())
          .sort(function (a, b) {
            return b[1] - a[1];
          })
          .map(function (entry) {
            return (
              '<div class="detail-row">' +
              '<span>' + escapeHtml(entry[0]) + '</span>' +
              '<span class="detail-qty">' + formatNumber(entry[1]) + '개</span>' +
              '</div>'
            );
          })
          .join('');

        return buildGroupCardHtml({
          title: g.key,
          badgesHtml: typeBadges,
          metaText: '업체: ' + vendorText + ' · 품목 ' + g.products.size + '종 (' + g.count + '건)',
          totalQty: g.totalQty,
          detailsHtml: summaryRows + buildDashboardEntryListHtml(g.entries),
          openByDefault: index === 0,
        });
      })
      .join('');
  }

  function renderGroupedByProduct(records) {
    const map = new Map();
    records.forEach(function (r) {
      const key = r.productName || '(상품명 없음)';
      if (!map.has(key)) {
        map.set(key, { key: key, totalQty: 0, count: 0, pallets: new Map(), entries: [] });
      }
      const g = map.get(key);
      const qty = Number(r.quantity) || 0;
      g.totalQty += qty;
      g.count += 1;

      const locKey = (r.palletNumber || '미지정') + '||' + (r.palletType || '') + '||' + (r.vendor || '');
      if (!g.pallets.has(locKey)) {
        g.pallets.set(locKey, {
          palletNumber: r.palletNumber || '미지정',
          palletType: r.palletType || '',
          vendor: r.vendor || '',
          qty: 0,
        });
      }
      g.pallets.get(locKey).qty += qty;
      g.entries.push(r);
    });

    const groups = Array.from(map.values()).sort(function (a, b) {
      return b.totalQty - a.totalQty || compareKo(a.key, b.key);
    });

    dom.dashboardList.innerHTML = groups
      .map(function (g, index) {
        const summaryRows = Array.from(g.pallets.values())
          .sort(function (a, b) {
            return b.qty - a.qty;
          })
          .map(function (p) {
            const typeStr = p.palletType ? ' (' + escapeHtml(p.palletType) + ')' : '';
            return (
              '<div class="detail-row">' +
              '<div class="detail-main">' +
              '<strong>' + escapeHtml(p.palletNumber) + '</strong>' + typeStr +
              '<span class="detail-sub">업체: ' + escapeHtml(p.vendor || '-') + '</span>' +
              '</div>' +
              '<span class="detail-qty">' + formatNumber(p.qty) + '개</span>' +
              '</div>'
            );
          })
          .join('');

        return buildGroupCardHtml({
          title: g.key,
          badgesHtml: '',
          metaText: '적재 위치 ' + g.pallets.size + '곳 · 입고 ' + g.count + '건',
          totalQty: g.totalQty,
          detailsHtml: summaryRows + buildDashboardEntryListHtml(g.entries),
          openByDefault: index === 0,
        });
      })
      .join('');
  }

  function renderGroupedByVendor(records) {
    const map = new Map();
    records.forEach(function (r) {
      const key = r.vendor || '(업체 미지정)';
      if (!map.has(key)) {
        map.set(key, { key: key, totalQty: 0, count: 0, pallets: new Set(), products: new Map(), entries: [] });
      }
      const g = map.get(key);
      const qty = Number(r.quantity) || 0;
      g.totalQty += qty;
      g.count += 1;
      if (r.palletNumber) g.pallets.add(r.palletNumber);
      const pKey = r.productName || '(상품명 없음)';
      g.products.set(pKey, (g.products.get(pKey) || 0) + qty);
      g.entries.push(r);
    });

    const groups = Array.from(map.values()).sort(function (a, b) {
      return b.totalQty - a.totalQty || compareKo(a.key, b.key);
    });

    dom.dashboardList.innerHTML = groups
      .map(function (g, index) {
        const summaryRows = Array.from(g.products.entries())
          .sort(function (a, b) {
            return b[1] - a[1];
          })
          .map(function (entry) {
            return (
              '<div class="detail-row">' +
              '<span>' + escapeHtml(entry[0]) + '</span>' +
              '<span class="detail-qty">' + formatNumber(entry[1]) + '개</span>' +
              '</div>'
            );
          })
          .join('');

        return buildGroupCardHtml({
          title: g.key,
          badgesHtml: '',
          metaText: '팔레트 ' + g.pallets.size + '개 · 품목 ' + g.products.size + '종 (' + g.count + '건)',
          totalQty: g.totalQty,
          detailsHtml: summaryRows + buildDashboardEntryListHtml(g.entries),
          openByDefault: index === 0,
        });
      })
      .join('');
  }

  function buildDashboardEntryListHtml(entries) {
    if (!entries || entries.length === 0) return '';
    const rows = entries
      .map(function (r) {
        const disabledAttr = r.syncStatus === 'pending' ? ' disabled' : '';
        return (
          '<div class="detail-row">' +
          '<div class="detail-main">' +
          '<strong>' + escapeHtml(r.productName) + '</strong>' +
          '<span class="detail-sub">' +
          escapeHtml(r.date || '-') +
          ' · ' + escapeHtml(r.palletNumber || '-') +
          (r.palletType ? '(' + escapeHtml(r.palletType) + ')' : '') +
          ' · ' + escapeHtml(r.vendor || '-') +
          '</span>' +
          '</div>' +
          '<div class="detail-entry-right">' +
          '<span class="detail-qty">' + formatNumber(r.quantity) + '개</span>' +
          '<span class="row-actions">' +
          '<button type="button" class="row-action-btn" data-record-action="edit" data-uid="' + escapeHtml(r._uid) + '"' + disabledAttr + '>수정</button>' +
          '<button type="button" class="row-action-btn is-danger" data-record-action="delete" data-uid="' + escapeHtml(r._uid) + '"' + disabledAttr + '>삭제</button>' +
          '</span>' +
          '</div>' +
          '</div>'
        );
      })
      .join('');

    return '<div class="detail-section-title">입고 건별 내역 (수정 · 삭제)</div>' + rows;
  }

  function buildGroupCardHtml(cfg) {
    const openClass = cfg.openByDefault ? ' is-open' : '';
    const expanded = cfg.openByDefault ? 'true' : 'false';
    return (
      '<div class="group-card' + openClass + '">' +
      '<button type="button" class="group-summary" aria-expanded="' + expanded + '">' +
      '<div class="group-title-wrap">' +
      '<div class="group-title-line">' +
      '<span class="group-title">' + escapeHtml(cfg.title) + '</span>' +
      cfg.badgesHtml +
      '</div>' +
      '<div class="group-meta">' + escapeHtml(cfg.metaText) + '</div>' +
      '</div>' +
      '<div class="group-right">' +
      '<span class="group-qty">' + formatNumber(cfg.totalQty) + '개</span>' +
      '<svg class="chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' +
      '<polyline points="6 9 12 15 18 9" />' +
      '</svg>' +
      '</div>' +
      '</button>' +
      '<div class="group-details">' + cfg.detailsHtml + '</div>' +
      '</div>'
    );
  }

  /* ======================== 이력 즉시 검색 ======================== */
  function renderHistory() {
    const query = dom.historySearch.value.trim().toLowerCase();
    const tokens = query ? query.split(/\s+/).filter(Boolean) : [];

    const matched = state.records.filter(function (r) {
      if (tokens.length === 0) return true;
      const haystack = [r.productName, r.palletNumber, r.palletType, r.vendor, r.date]
        .join(' ')
        .toLowerCase();
      return tokens.every(function (token) {
        return haystack.indexOf(token) !== -1;
      });
    });

    const sumQty = matched.reduce(function (acc, r) {
      return acc + (Number(r.quantity) || 0);
    }, 0);

    dom.historySummaryText.textContent =
      (query ? '검색 결과 ' : '전체 ') +
      formatNumber(matched.length) +
      '건 · 합계 ' +
      formatNumber(sumQty) +
      '개';

    if (matched.length === 0) {
      dom.historyList.innerHTML =
        '<div class="empty-state">' +
        (query ? '"' + escapeHtml(dom.historySearch.value.trim()) + '"에 해당하는 이력이 없습니다.' : '등록된 입고 이력이 없습니다.') +
        '</div>';
      return;
    }

    dom.historyList.innerHTML = matched.map(buildRecordCardHtml).join('');
  }

  function buildRecordCardHtml(r) {
    const typeBadge = r.palletType
      ? '<span class="badge badge-type">' + escapeHtml(r.palletType) + '</span>'
      : '';

    let statusBadge = '';
    if (r.syncStatus === 'pending') {
      statusBadge = '<span class="badge badge-pending">저장 중</span>';
    } else if (r.syncStatus === 'failed') {
      statusBadge = '<span class="badge badge-failed">실패</span>';
    }

    const disabledAttr = r.syncStatus === 'pending' ? ' disabled' : '';
    const actionsHtml =
      '<span class="row-actions">' +
      '<button type="button" class="row-action-btn" data-record-action="edit" data-uid="' + escapeHtml(r._uid) + '"' + disabledAttr + '>수정</button>' +
      '<button type="button" class="row-action-btn is-danger" data-record-action="delete" data-uid="' + escapeHtml(r._uid) + '"' + disabledAttr + '>삭제</button>' +
      '</span>';

    return (
      '<article class="history-card">' +
      // 모바일 카드 뷰
      '<div class="history-card-mobile">' +
      '<div class="history-top">' +
      '<div class="history-product">' + escapeHtml(r.productName) + '</div>' +
      '<span class="qty-pill">' + formatNumber(r.quantity) + '개</span>' +
      '</div>' +
      '<div class="history-badges">' +
      '<span class="badge badge-pallet">팔레트 ' + escapeHtml(r.palletNumber || '-') + '</span>' +
      typeBadge +
      '<span class="badge badge-vendor">' + escapeHtml(r.vendor || '-') + '</span>' +
      statusBadge +
      '</div>' +
      '<div class="history-foot">' +
      '<span>입고일: ' + escapeHtml(r.date || '-') + '</span>' +
      actionsHtml +
      '</div>' +
      '</div>' +
      // PC 테이블 행 뷰
      '<div class="history-card-pc">' +
      '<span class="pc-cell-date">' + escapeHtml(r.date || '-') + '</span>' +
      '<span class="pc-cell-product"><span class="pc-cell-product-text" title="' + escapeHtml(r.productName) + '">' + escapeHtml(r.productName) + '</span>' + statusBadge + '</span>' +
      '<span class="pc-cell-pallet" title="' + escapeHtml(r.palletNumber || '-') + '">' + escapeHtml(r.palletNumber || '-') + '</span>' +
      '<span>' + (typeBadge || '-') + '</span>' +
      '<span class="pc-cell-qty">' + formatNumber(r.quantity) + '개</span>' +
      '<span class="pc-cell-vendor" title="' + escapeHtml(r.vendor || '-') + '">' + escapeHtml(r.vendor || '-') + '</span>' +
      '<span class="pc-cell-actions">' + actionsHtml + '</span>' +
      '</div>' +
      '</article>'
    );
  }

  /* ======================== 아이폰 Safari 최적화 실시간 바코드 스캐너 ======================== */
  function getSupportedBarcodeFormats() {
    if (typeof Html5QrcodeSupportedFormats === 'undefined') return undefined;
    const F = Html5QrcodeSupportedFormats;
    return [
      F.CODE_128,
      F.CODE_39,
      F.EAN_13,
      F.EAN_8,
      F.UPC_A,
      F.UPC_E,
      F.ITF,
      F.CODABAR,
      F.QR_CODE,
      F.DATA_MATRIX,
    ].filter(function (v) {
      return v !== undefined;
    });
  }

  async function openScanner(targetInputId, targetLabel) {
    scannerState.targetInputId = targetInputId;
    scannerState.targetLabel = targetLabel;
    scannerState.isHandlingResult = false;
    scannerState.torchOn = false;
    dom.torchToggleBtn.hidden = true;
    dom.torchToggleBtn.classList.remove('is-on');

    dom.scannerModalTitle.textContent = targetLabel + ' 바코드 스캔';
    dom.scannerStatusText.classList.remove('is-error');
    dom.scannerStatusText.textContent = '후면 카메라를 연결하고 있습니다...';
    dom.scannerModal.hidden = false;

    if (!window.isSecureContext) {
      setScannerError('카메라 스캔은 HTTPS 주소에서만 동작합니다. GitHub Pages 등 HTTPS 주소로 접속해 주세요.');
      return;
    }

    if (typeof Html5Qrcode === 'undefined') {
      setScannerError('바코드 스캔 라이브러리를 불러오지 못했습니다. 네트워크를 확인해 주세요.');
      return;
    }

    await stopLiveScanner();

    const formats = getSupportedBarcodeFormats();
    const scanConfig = {
      fps: 12,
      qrbox: function (viewfinderWidth, viewfinderHeight) {
        const w = Math.min(280, Math.floor(viewfinderWidth * 0.86));
        const h = Math.min(140, Math.floor(viewfinderHeight * 0.55));
        return { width: Math.max(180, w), height: Math.max(96, h) };
      },
      aspectRatio: 1.333,
      disableFlip: false,
    };

    const onScanSuccess = function (decodedText) {
      if (scannerState.isHandlingResult) return;
      scannerState.isHandlingResult = true;
      handleDecodedBarcode(decodedText);
    };

    try {
      scannerState.instance = new Html5Qrcode('qrReader', {
        formatsToSupport: formats,
        experimentalFeatures: { useBarCodeDetectorIfSupported: true },
        verbose: false,
      });

      try {
        await scannerState.instance.start(
          { facingMode: 'environment' },
          Object.assign({}, scanConfig, {
            videoConstraints: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
          }),
          onScanSuccess,
          function () {}
        );
      } catch (hdErr) {
        await scannerState.instance.start(
          { facingMode: 'environment' },
          scanConfig,
          onScanSuccess,
          function () {}
        );
      }

      scannerState.isRunning = true;
      enforceIosVideoAttributes();
      checkTorchCapability();

      dom.scannerStatusText.classList.remove('is-error');
      dom.scannerStatusText.textContent = '바코드를 가로 프레임 중앙에 맞춰 주세요.';
    } catch (err) {
      setScannerError(
        '카메라 권한이 거부되었거나 연결할 수 없습니다. Safari 카메라 허용 또는 아래 사진 촬영 버튼을 이용해 주세요.'
      );
    }
  }

  function enforceIosVideoAttributes() {
    const video = document.querySelector('#qrReader video');
    if (video) {
      video.setAttribute('playsinline', 'true');
      video.setAttribute('webkit-playsinline', 'true');
      video.muted = true;
    }
  }

  function checkTorchCapability() {
    try {
      if (!scannerState.instance || !scannerState.isRunning) return;
      const caps = scannerState.instance.getRunningTrackCameraCapabilities();
      if (caps && caps.torchFeature && caps.torchFeature().isSupported()) {
        dom.torchToggleBtn.hidden = false;
      }
    } catch (e) {}
  }

  async function toggleScannerTorch() {
    try {
      if (!scannerState.instance || !scannerState.isRunning) return;
      const caps = scannerState.instance.getRunningTrackCameraCapabilities();
      const torch = caps && caps.torchFeature ? caps.torchFeature() : null;
      if (!torch || !torch.isSupported()) return;
      const next = !scannerState.torchOn;
      await torch.apply(next);
      scannerState.torchOn = next;
      dom.torchToggleBtn.classList.toggle('is-on', next);
      dom.torchToggleBtn.textContent = next ? '플래시 ON' : '플래시';
    } catch (e) {
      showToast('이 기기에서는 플래시 제어를 지원하지 않습니다.', 'info');
    }
  }

  async function handlePhotoBarcodeFile(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    if (typeof Html5Qrcode === 'undefined') {
      setScannerError('바코드 인식 라이브러리가 로드되지 않았습니다.');
      return;
    }

    dom.scannerStatusText.classList.remove('is-error');
    dom.scannerStatusText.textContent = '촬영한 사진에서 바코드를 분석 중입니다...';

    await stopLiveScanner();

    try {
      const formats = getSupportedBarcodeFormats();
      const fileScanner = new Html5Qrcode('qrReader', {
        formatsToSupport: formats,
        experimentalFeatures: { useBarCodeDetectorIfSupported: true },
        verbose: false,
      });
      scannerState.instance = fileScanner;

      const candidates = await buildOptimizedPhotoFiles(file);
      let decoded = null;

      for (let i = 0; i < candidates.length; i++) {
        try {
          decoded = await fileScanner.scanFile(candidates[i], false);
          if (decoded) break;
        } catch (passErr) {}
      }

      if (decoded) {
        handleDecodedBarcode(decoded);
      } else {
        setScannerError('사진에서 바코드를 인식하지 못했습니다. 바코드가 수평으로 크게 보이도록 다시 촬영해 주세요.');
      }
    } catch (err) {
      setScannerError('사진 분석 중 오류가 발생했습니다. 다시 시도해 주세요.');
    }
  }

  async function buildOptimizedPhotoFiles(originalFile) {
    const list = [];
    try {
      const img = await loadImageFromFile(originalFile);
      const resized0 = await renderCanvasToFile(img, 1280, 0);
      if (resized0) list.push(resized0);
      const resized90 = await renderCanvasToFile(img, 1280, 90);
      if (resized90) list.push(resized90);
    } catch (e) {}
    list.push(originalFile);
    return list;
  }

  function loadImageFromFile(file) {
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = function (err) {
        URL.revokeObjectURL(url);
        reject(err);
      };
      img.src = url;
    });
  }

  function renderCanvasToFile(img, maxDim, rotateDeg) {
    return new Promise(function (resolve) {
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');

      if (rotateDeg === 90) {
        canvas.width = h;
        canvas.height = w;
        ctx.translate(h / 2, w / 2);
        ctx.rotate(Math.PI / 2);
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
      } else {
        canvas.width = w;
        canvas.height = h;
        ctx.drawImage(img, 0, 0, w, h);
      }

      canvas.toBlob(
        function (blob) {
          if (!blob) {
            resolve(null);
            return;
          }
          resolve(new File([blob], 'scan_' + rotateDeg + '.png', { type: 'image/png' }));
        },
        'image/png'
      );
    });
  }

  async function handleDecodedBarcode(rawText) {
    const text = String(rawText || '').trim();
    const targetId = scannerState.targetInputId;
    const targetLabel = scannerState.targetLabel;

    await closeScanner();

    if (!text) return;

    playBeep();
    if (navigator.vibrate) {
      try {
        navigator.vibrate(80);
      } catch (e) {}
    }

    const targetEl = document.getElementById(targetId);
    if (targetEl) {
      if (targetId === 'productName') {
        lockProductKeyboard();
      }
      targetEl.value = text;
      targetEl.dispatchEvent(new Event('input', { bubbles: true }));
      if (isTouchDevice()) {
        // 모바일에서 카메라 스캔 후 가상 키보드가 올라오지 않도록 포커스 방지
        targetEl.blur();
      } else {
        targetEl.focus();
      }
    }

    showToast(targetLabel + ' 스캔 완료: ' + text, 'success');
  }

  async function stopLiveScanner() {
    if (scannerState.instance) {
      try {
        if (scannerState.isRunning) {
          await scannerState.instance.stop();
        }
      } catch (e) {}
      try {
        scannerState.instance.clear();
      } catch (e) {}
    }
    scannerState.instance = null;
    scannerState.isRunning = false;
    scannerState.torchOn = false;
  }

  async function closeScanner() {
    await stopLiveScanner();
    dom.scannerModal.hidden = true;
  }

  function setScannerError(msg) {
    dom.scannerStatusText.classList.add('is-error');
    dom.scannerStatusText.textContent = msg;
  }

  /* ======================== 상품명 가상 키보드 제어 ======================== */
  function lockProductKeyboard() {
    dom.productName.setAttribute('inputmode', 'none');
    if (dom.productKeyboardBtn) {
      dom.productKeyboardBtn.classList.remove('is-active');
      dom.productKeyboardBtn.setAttribute('aria-pressed', 'false');
    }
  }

  function toggleProductKeyboard() {
    const isTypingMode = dom.productName.getAttribute('inputmode') === 'text';
    if (isTypingMode) {
      lockProductKeyboard();
      dom.productName.blur();
      return;
    }

    dom.productName.setAttribute('inputmode', 'text');
    if (dom.productKeyboardBtn) {
      dom.productKeyboardBtn.classList.add('is-active');
      dom.productKeyboardBtn.setAttribute('aria-pressed', 'true');
    }
    // iOS Safari: 이미 포커스된 상태에서 inputmode 전환 시 blur 후 동기 focus 호출로 키보드 활성화
    if (document.activeElement === dom.productName) {
      dom.productName.blur();
    }
    dom.productName.focus();
  }

  function isTouchDevice() {
    return (
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0
    );
  }

  /* ======================== 유틸리티 ======================== */
  function getLocalKstToday() {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Seoul',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
    } catch (e) {
      const now = new Date();
      return (
        now.getFullYear() +
        '-' +
        String(now.getMonth() + 1).padStart(2, '0') +
        '-' +
        String(now.getDate()).padStart(2, '0')
      );
    }
  }

  function getLocalTimeStr() {
    try {
      return new Intl.DateTimeFormat('ko-KR', {
        timeZone: 'Asia/Seoul',
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(new Date());
    } catch (e) {
      return '';
    }
  }

  function setTodayDate() {
    dom.inboundDate.value = state.today || getLocalKstToday();
  }

  function rebuildLocalMeta() {
    const vendors = new Set();
    const pallets = new Set();
    const palletTypes = new Set();
    const products = new Set();

    state.records.forEach(function (r) {
      if (r.vendor) vendors.add(r.vendor);
      if (r.palletNumber) pallets.add(r.palletNumber);
      if (r.palletType) palletTypes.add(r.palletType);
      if (r.productName) products.add(r.productName);
    });

    state.meta = {
      vendors: Array.from(vendors).sort(compareKo),
      pallets: Array.from(pallets).sort(compareKo),
      palletTypes: Array.from(palletTypes).sort(compareKo),
      products: Array.from(products).sort(compareKo),
    };
  }

  function compareKo(a, b) {
    return String(a).localeCompare(String(b), 'ko');
  }

  function formatNumber(n) {
    return (Number(n) || 0).toLocaleString('ko-KR');
  }

  function escapeHtml(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function extractErrorMessage(err) {
    if (!err) return '오류가 발생했습니다.';
    if (typeof err === 'string') return err;
    return err.message || '요청 처리 중 오류가 발생했습니다.';
  }

  let toastTimer = null;
  function showToast(message, type) {
    dom.toast.textContent = message;
    dom.toast.className = 'toast';
    if (type === 'success') dom.toast.classList.add('is-success');
    if (type === 'error') dom.toast.classList.add('is-error');
    dom.toast.hidden = false;

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      dom.toast.hidden = true;
    }, 2400);
  }

  function playBeep() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 1046;
      gain.gain.value = 0.08;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.09);
    } catch (e) {}
  }
})();
