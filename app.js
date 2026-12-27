(function () {
  'use strict';

  const STORAGE_KEY_API = 'wms_gas_api_url';
  const STORAGE_KEY_AUTH_TOKEN = 'wms_auth_token_v1';
  const STORAGE_KEY_SYNC_QUEUE = 'wms_sync_queue_v1';
  const STORAGE_KEY_AUTO_PALLET = 'wms_auto_pallet_v1';
  const STORAGE_KEY_ACTIVE_BATCH = 'wms_active_batch_id_v2';
  const STORAGE_KEY_EXPORT_EMAIL = 'wms_last_export_email_v1';
  const PRESET_PALLET_TYPES = ['N11', 'EL18', 'EL19', '11A', '18F'];

  const SCOPE_CURRENT = '__CURRENT__';
  const SCOPE_ALL = '__ALL__';
  const SCOPE_LEGACY = '__LEGACY__';

  const state = {
    apiUrl: '',
    authToken: '',
    user: null,
    isLoggingIn: false,
    today: getLocalKstToday(),
    records: [],
    planItems: [],
    batches: [],
    discrepancies: [],
    meta: {
      vendors: [],
      pallets: [],
      palletTypes: [],
      products: [],
    },
    activeBatchId: '',
    gateFilter: 'active',
    progressFilter: 'all',
    scopes: {
      recent: SCOPE_CURRENT,
      dashboard: SCOPE_CURRENT,
      history: SCOPE_CURRENT,
    },
    groupMode: 'pallet',
    activeTab: 'inbound',
    isSyncing: false,
    lastSyncedAt: '',
    uidSeq: 0,
    editingUid: null,
    isSavingEdit: false,
    editingPlanKey: null,
    isSavingPlanEdit: false,
    confirmingDiscrepancy: null,
    isSavingDiscrepancy: false,
    pendingDeleteBatchId: null,
    pendingDeleteActualsBatchId: null,
    isDeletingBatchActuals: false,
    exportEmailBatchId: null,
    isSendingExportEmail: false,
    parsedUpload: null,
    isUploadingPlan: false,
    openPlanBatchIds: new Set(),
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
    bindZoomPrevention();
    state.apiUrl = resolveInitialApiUrl();
    state.authToken = loadSavedAuthToken();
    restoreSyncQueue();
    restoreAutoPalletPref();
    state.activeBatchId = loadSavedActiveBatchId();
    setTodayDate();
    syncPalletTypeUI(false);
    syncEditPalletTypeUI(false);
    applyRoleUI();
    updateExportButtonsForDevice();
    updateApiBanner();
    updateQueueIndicators();

    if (!state.apiUrl) {
      dom.syncStatusText.textContent = 'API 주소를 설정해 주세요';
      renderAllViews();
      return;
    }

    if (!state.authToken) {
      dom.syncStatusText.textContent = '로그인이 필요합니다';
      renderAllViews();
      openLoginModal('');
      return;
    }

    loadAppData(false);
  }

  function cacheDom() {
    dom.appMain = document.getElementById('appMain');
    dom.syncStatusText = document.getElementById('syncStatusText');
    dom.userRoleBadge = document.getElementById('userRoleBadge');
    dom.pendingBadge = document.getElementById('pendingBadge');
    dom.openSettingsBtn = document.getElementById('openSettingsBtn');
    dom.refreshBtn = document.getElementById('refreshBtn');
    dom.logoutBtn = document.getElementById('logoutBtn');
    dom.apiSetupBanner = document.getElementById('apiSetupBanner');
    dom.bannerOpenSettingsBtn = document.getElementById('bannerOpenSettingsBtn');

    // Navigation & Tabs
    dom.navButtons = Array.from(document.querySelectorAll('.nav-btn'));
    dom.pcNavButtons = Array.from(document.querySelectorAll('.pc-nav-btn'));
    dom.tabPanels = {
      inbound: document.getElementById('tab-inbound'),
      recent: document.getElementById('tab-recent'),
      plan: document.getElementById('tab-plan'),
      dashboard: document.getElementById('tab-dashboard'),
      history: document.getElementById('tab-history'),
    };

    // Gate & Active Batch Bar
    dom.batchGateView = document.getElementById('batchGateView');
    dom.goToPlanFromGateBtn = document.getElementById('goToPlanFromGateBtn');
    dom.gateFilterButtons = Array.from(document.querySelectorAll('[data-gate-filter]'));
    dom.gateSearchInput = document.getElementById('gateSearchInput');
    dom.batchGateList = document.getElementById('batchGateList');

    dom.inboundWorkView = document.getElementById('inboundWorkView');
    dom.activeBatchTitle = document.getElementById('activeBatchTitle');
    dom.activeBatchProgress = document.getElementById('activeBatchProgress');
    dom.openPlanProgressBtn = document.getElementById('openPlanProgressBtn');
    dom.changeBatchBtn = document.getElementById('changeBatchBtn');

    // Inbound Form
    dom.inboundForm = document.getElementById('inboundForm');
    dom.resetFormBtn = document.getElementById('resetFormBtn');
    dom.barcodeInput = document.getElementById('barcodeInput');
    dom.productKeyboardBtn = document.getElementById('productKeyboardBtn');
    dom.planBarcodeSuggestions = document.getElementById('planBarcodeSuggestions');
    dom.barcodeMatchBar = document.getElementById('barcodeMatchBar');
    dom.matchProductName = document.getElementById('matchProductName');
    dom.matchQtyStats = document.getElementById('matchQtyStats');
    dom.fillRemainingQtyBtn = document.getElementById('fillRemainingQtyBtn');
    dom.exceptionProductWrap = document.getElementById('exceptionProductWrap');
    dom.exceptionProductName = document.getElementById('exceptionProductName');
    dom.exceptionProductError = document.getElementById('exceptionProductError');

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
    dom.keepPalletType = document.getElementById('keepPalletType');
    dom.keepQuantity = document.getElementById('keepQuantity');
    dom.submitBtn = document.getElementById('submitBtn');
    dom.productSuggestions = document.getElementById('productSuggestions');
    dom.palletSuggestions = document.getElementById('palletSuggestions');
    dom.vendorSuggestions = document.getElementById('vendorSuggestions');

    // Recent Tab
    dom.recentTodaySummary = document.getElementById('recentTodaySummary');
    dom.recentBatchScope = document.getElementById('recentBatchScope');
    dom.clearRecentBatchBtn = document.getElementById('clearRecentBatchBtn');
    dom.failedSyncBar = document.getElementById('failedSyncBar');
    dom.failedSyncText = document.getElementById('failedSyncText');
    dom.retryFailedBtn = document.getElementById('retryFailedBtn');
    dom.recentInboundList = document.getElementById('recentInboundList');
    dom.goToHistoryBtn = document.getElementById('goToHistoryBtn');

    // PC Plan Tab
    dom.downloadTemplateBtn = document.getElementById('downloadTemplateBtn');
    dom.excelDropzone = document.getElementById('excelDropzone');
    dom.excelFileInput = document.getElementById('excelFileInput');
    dom.uploadErrorBox = document.getElementById('uploadErrorBox');
    dom.uploadPreviewPanel = document.getElementById('uploadPreviewPanel');
    dom.uploadPreviewTitle = document.getElementById('uploadPreviewTitle');
    dom.uploadSummaryText = document.getElementById('uploadSummaryText');
    dom.uploadBatchPreviewChips = document.getElementById('uploadBatchPreviewChips');
    dom.uploadPreviewTableBody = document.getElementById('uploadPreviewTableBody');
    dom.cancelUploadBtn = document.getElementById('cancelUploadBtn');
    dom.confirmUploadBtn = document.getElementById('confirmUploadBtn');
    dom.planManageSummary = document.getElementById('planManageSummary');
    dom.planStatusFilter = document.getElementById('planStatusFilter');
    dom.planSearchInput = document.getElementById('planSearchInput');
    dom.planBatchList = document.getElementById('planBatchList');

    // Dashboard
    dom.dashboardBatchScope = document.getElementById('dashboardBatchScope');
    dom.dashboardExportPrimaryBtn = document.getElementById('dashboardExportPrimaryBtn');
    dom.dashboardExportEmailBtn = document.getElementById('dashboardExportEmailBtn');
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
    dom.historyBatchScope = document.getElementById('historyBatchScope');
    dom.historySearch = document.getElementById('historySearch');
    dom.clearSearchBtn = document.getElementById('clearSearchBtn');
    dom.historySummaryText = document.getElementById('historySummaryText');
    dom.historyList = document.getElementById('historyList');

    // Plan Progress Modal
    dom.planProgressModal = document.getElementById('planProgressModal');
    dom.planProgressModalTitle = document.getElementById('planProgressModalTitle');
    dom.progressExportPrimaryBtn = document.getElementById('progressExportPrimaryBtn');
    dom.progressExportEmailBtn = document.getElementById('progressExportEmailBtn');
    dom.closePlanProgressBtn = document.getElementById('closePlanProgressBtn');
    dom.progressModalSummary = document.getElementById('progressModalSummary');
    dom.progressFilterButtons = Array.from(document.querySelectorAll('[data-progress-filter]'));
    dom.planProgressItemList = document.getElementById('planProgressItemList');

    // Edit Plan Item Modal
    dom.editPlanItemModal = document.getElementById('editPlanItemModal');
    dom.closeEditPlanItemBtn = document.getElementById('closeEditPlanItemBtn');
    dom.cancelEditPlanItemBtn = document.getElementById('cancelEditPlanItemBtn');
    dom.editPlanItemForm = document.getElementById('editPlanItemForm');
    dom.editPlanBarcode = document.getElementById('editPlanBarcode');
    dom.editPlanProductName = document.getElementById('editPlanProductName');
    dom.editPlanQty = document.getElementById('editPlanQty');
    dom.saveEditPlanItemBtn = document.getElementById('saveEditPlanItemBtn');

    // Delete Batch Modal
    dom.deleteBatchModal = document.getElementById('deleteBatchModal');
    dom.closeDeleteBatchBtn = document.getElementById('closeDeleteBatchBtn');
    dom.cancelDeleteBatchBtn = document.getElementById('cancelDeleteBatchBtn');
    dom.deleteBatchInfoText = document.getElementById('deleteBatchInfoText');
    dom.deleteBatchWarningBox = document.getElementById('deleteBatchWarningBox');
    dom.deletePlanOnlyBtn = document.getElementById('deletePlanOnlyBtn');
    dom.deletePlanAndActualBtn = document.getElementById('deletePlanAndActualBtn');

    // Delete Batch Actuals Modal (최근 입고 차수 전체 삭제)
    dom.deleteBatchActualsModal = document.getElementById('deleteBatchActualsModal');
    dom.closeDeleteBatchActualsBtn = document.getElementById('closeDeleteBatchActualsBtn');
    dom.cancelDeleteBatchActualsBtn = document.getElementById('cancelDeleteBatchActualsBtn');
    dom.deleteBatchActualsInfoText = document.getElementById('deleteBatchActualsInfoText');
    dom.deleteBatchActualsWarningBox = document.getElementById('deleteBatchActualsWarningBox');
    dom.confirmDeleteBatchActualsBtn = document.getElementById('confirmDeleteBatchActualsBtn');

    // Edit Actual Record Modal
    dom.editModal = document.getElementById('editModal');
    dom.closeEditModalBtn = document.getElementById('closeEditModalBtn');
    dom.cancelEditBtn = document.getElementById('cancelEditBtn');
    dom.editForm = document.getElementById('editForm');
    dom.editBarcode = document.getElementById('editBarcode');
    dom.editBarcodeTypeHint = document.getElementById('editBarcodeTypeHint');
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

    // Export Email Modal
    dom.exportEmailModal = document.getElementById('exportEmailModal');
    dom.closeExportEmailBtn = document.getElementById('closeExportEmailBtn');
    dom.exportEmailForm = document.getElementById('exportEmailForm');
    dom.exportEmailBatchTitle = document.getElementById('exportEmailBatchTitle');
    dom.exportEmailBatchMeta = document.getElementById('exportEmailBatchMeta');
    dom.exportEmailFileName = document.getElementById('exportEmailFileName');
    dom.exportEmailUnsyncedWarn = document.getElementById('exportEmailUnsyncedWarn');
    dom.exportEmailTo = document.getElementById('exportEmailTo');
    dom.exportEmailSubject = document.getElementById('exportEmailSubject');
    dom.exportEmailMemo = document.getElementById('exportEmailMemo');
    dom.exportEmailDownloadBtn = document.getElementById('exportEmailDownloadBtn');
    dom.sendExportEmailBtn = document.getElementById('sendExportEmailBtn');

    // Discrepancy Confirm Modal
    dom.discrepancyConfirmModal = document.getElementById('discrepancyConfirmModal');
    dom.closeDiscrepancyConfirmBtn = document.getElementById('closeDiscrepancyConfirmBtn');
    dom.cancelDiscrepancyConfirmBtn = document.getElementById('cancelDiscrepancyConfirmBtn');
    dom.discrepancyConfirmForm = document.getElementById('discrepancyConfirmForm');
    dom.discrepancySummaryTitle = document.getElementById('discrepancySummaryTitle');
    dom.discrepancySummaryMeta = document.getElementById('discrepancySummaryMeta');
    dom.discrepancyConfirmedQty = document.getElementById('discrepancyConfirmedQty');
    dom.discrepancyNote = document.getElementById('discrepancyNote');
    dom.saveDiscrepancyConfirmBtn = document.getElementById('saveDiscrepancyConfirmBtn');

    // Login Modal
    dom.loginModal = document.getElementById('loginModal');
    dom.loginForm = document.getElementById('loginForm');
    dom.loginTokenInput = document.getElementById('loginTokenInput');
    dom.toggleLoginTokenBtn = document.getElementById('toggleLoginTokenBtn');
    dom.loginErrorText = document.getElementById('loginErrorText');
    dom.loginSubmitBtn = document.getElementById('loginSubmitBtn');
    dom.loginOpenSettingsBtn = document.getElementById('loginOpenSettingsBtn');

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
    // 탭 전환
    dom.navButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchTab(btn.dataset.tab);
      });
    });

    dom.pcNavButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchTab(btn.dataset.pcTab);
      });
    });

    dom.goToHistoryBtn.addEventListener('click', function () {
      switchTab('history');
    });

    dom.goToPlanFromGateBtn.addEventListener('click', function () {
      switchTab('plan');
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
      if (!state.authToken) {
        openLoginModal('');
        return;
      }
      loadAppData(true);
    });

    // 로그인 / 로그아웃
    dom.logoutBtn.addEventListener('click', handleLogout);
    dom.loginForm.addEventListener('submit', handleLoginSubmit);
    dom.toggleLoginTokenBtn.addEventListener('click', function () {
      const showing = dom.loginTokenInput.type === 'text';
      dom.loginTokenInput.type = showing ? 'password' : 'text';
      dom.toggleLoginTokenBtn.textContent = showing ? '보기' : '숨김';
    });
    if (dom.loginOpenSettingsBtn) {
      dom.loginOpenSettingsBtn.addEventListener('click', openSettingsModal);
    }

    // 불일치 확정 모달
    dom.closeDiscrepancyConfirmBtn.addEventListener('click', closeDiscrepancyConfirmModal);
    dom.cancelDiscrepancyConfirmBtn.addEventListener('click', closeDiscrepancyConfirmModal);
    dom.discrepancyConfirmModal.addEventListener('click', function (e) {
      if (e.target === dom.discrepancyConfirmModal) closeDiscrepancyConfirmModal();
    });
    dom.discrepancyConfirmForm.addEventListener('submit', handleDiscrepancyConfirmSubmit);

    // API 설정 모달
    dom.openSettingsBtn.addEventListener('click', openSettingsModal);
    dom.bannerOpenSettingsBtn.addEventListener('click', openSettingsModal);
    dom.closeSettingsBtn.addEventListener('click', closeSettingsModal);
    dom.settingsModal.addEventListener('click', function (e) {
      if (e.target === dom.settingsModal) closeSettingsModal();
    });
    dom.testApiBtn.addEventListener('click', handleTestApiConnection);
    dom.saveApiBtn.addEventListener('click', handleSaveApiSettings);

    // 게이트 필터 & 차수 선택
    dom.gateFilterButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.gateFilter = btn.dataset.gateFilter;
        dom.gateFilterButtons.forEach(function (b) {
          b.classList.toggle('is-active', b.dataset.gateFilter === state.gateFilter);
        });
        renderBatchGate();
      });
    });

    dom.gateSearchInput.addEventListener('input', renderBatchGate);

    dom.batchGateList.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-select-batch]');
      if (!btn) return;
      selectActiveBatch(btn.dataset.selectBatch, true);
    });

    dom.changeBatchBtn.addEventListener('click', function () {
      clearActiveBatch();
      renderAllViews();
    });

    dom.openPlanProgressBtn.addEventListener('click', openPlanProgressModal);
    dom.progressExportPrimaryBtn.addEventListener('click', function () {
      handlePrimaryBatchExport(state.activeBatchId);
    });
    dom.progressExportEmailBtn.addEventListener('click', function () {
      openExportEmailModal(state.activeBatchId);
    });
    dom.closePlanProgressBtn.addEventListener('click', closePlanProgressModal);
    dom.planProgressModal.addEventListener('click', function (e) {
      if (e.target === dom.planProgressModal) closePlanProgressModal();
    });

    dom.progressFilterButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.progressFilter = btn.dataset.progressFilter;
        dom.progressFilterButtons.forEach(function (b) {
          b.classList.toggle('is-active', b.dataset.progressFilter === state.progressFilter);
        });
        renderPlanProgressModal();
      });
    });

    dom.planProgressItemList.addEventListener('click', function (e) {
      const confirmBtn = e.target.closest('[data-confirm-discrepancy]');
      if (confirmBtn) {
        e.stopPropagation();
        openDiscrepancyConfirmModal({
          batchId: confirmBtn.dataset.batchId || state.activeBatchId,
          discrepancyKey: confirmBtn.dataset.discrepancyKey || '',
          discrepancyType: confirmBtn.dataset.discrepancyType || '',
          barcode: confirmBtn.dataset.barcode || '',
          productName: confirmBtn.dataset.productName || '',
          recordId: confirmBtn.dataset.recordId || '',
        });
        return;
      }
      const btn = e.target.closest('[data-pick-barcode]');
      if (!btn) return;
      dom.barcodeInput.value = btn.dataset.pickBarcode;
      updateBarcodeMatchUI();
      closePlanProgressModal();
    });

    // 바코드 입력 매칭 & 잔여 전량 채우기
    dom.barcodeInput.addEventListener('input', updateBarcodeMatchUI);
    dom.exceptionProductName.addEventListener('input', function () {
      if (dom.exceptionProductName.value.trim()) clearExceptionProductError();
    });

    dom.fillRemainingQtyBtn.addEventListener('click', function () {
      const rem = parseInt(dom.fillRemainingQtyBtn.dataset.remainingQty, 10);
      if (rem > 0) {
        dom.quantity.value = String(rem);
        showToast('잔여 수량 ' + formatNumber(rem) + '개로 설정되었습니다.', 'info');
      }
    });

    // 가상 키보드 토글 (스캔 전용 inputmode="none" <-> 직접 타이핑 "text")
    dom.productKeyboardBtn.addEventListener('mousedown', function (e) {
      e.preventDefault();
    });
    dom.productKeyboardBtn.addEventListener('click', toggleProductKeyboard);
    dom.barcodeInput.addEventListener('blur', function () {
      lockProductKeyboard();
    });

    dom.barcodeInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        lockProductKeyboard();
        updateBarcodeMatchUI();
        if (!dom.exceptionProductWrap.hidden && !dom.exceptionProductName.value.trim()) {
          dom.exceptionProductName.focus();
          return;
        }
        if (dom.autoPalletToggle.checked && dom.palletNumber.value.trim()) {
          if (!isTouchDevice()) {
            dom.quantity.focus();
            dom.quantity.select();
          } else {
            dom.barcodeInput.blur();
          }
        } else if (!isTouchDevice()) {
          dom.palletNumber.focus();
        } else {
          dom.barcodeInput.blur();
        }
      }
    });

    // 팔레트 번호 자동 갱신 (+1)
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

    dom.palletNumber.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        dom.quantity.focus();
        dom.quantity.select();
      }
    });

    // 팔레트 타입 select ('기타')
    dom.palletType.addEventListener('change', function () {
      syncPalletTypeUI(true);
    });
    dom.palletTypeCustom.addEventListener('input', function () {
      if (dom.palletTypeCustom.value.trim()) clearCustomTypeError();
    });

    // 수정 모달 팔레트 타입 select ('기타') 및 바코드 구분 재판별 안내
    dom.editBarcode.addEventListener('input', function () {
      const rec = findRecordByUid(state.editingUid);
      updateEditBarcodeTypeHint(rec);
    });
    dom.editPalletType.addEventListener('change', function () {
      syncEditPalletTypeUI(true);
    });
    dom.editPalletTypeCustom.addEventListener('input', function () {
      if (dom.editPalletTypeCustom.value.trim()) clearEditCustomTypeError();
    });

    // 수량 빠른 증감
    document.querySelectorAll('[data-qty-delta]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const delta = parseInt(btn.dataset.qtyDelta, 10) || 0;
        const current = parseInt(dom.quantity.value, 10) || 0;
        dom.quantity.value = String(Math.max(1, current + delta));
      });
    });

    dom.setTodayBtn.addEventListener('click', function () {
      setTodayDate();
      showToast('오늘 날짜로 설정되었습니다.', 'info');
    });

    dom.resetFormBtn.addEventListener('click', function () {
      resetInboundForm({ isManualReset: true });
      showToast('입력 내용을 초기화했습니다.', 'info');
    });

    dom.inboundForm.addEventListener('submit', handleFormSubmit);

    // 조회 차수 선택 (최근 입고 · 재고 현황 · 이력 검색)
    dom.recentBatchScope.addEventListener('change', function () {
      state.scopes.recent = dom.recentBatchScope.value;
      renderRecentInbound();
    });
    dom.clearRecentBatchBtn.addEventListener('click', openDeleteBatchActualsModal);
    dom.dashboardBatchScope.addEventListener('change', function () {
      state.scopes.dashboard = dom.dashboardBatchScope.value;
      renderDashboard();
    });
    dom.dashboardExportPrimaryBtn.addEventListener('click', function () {
      const targetBatchId = resolveExportableDashboardBatchId();
      if (!targetBatchId) {
        showToast('특정 입고 차수를 선택해야 내보낼 수 있습니다.', 'error');
        return;
      }
      handlePrimaryBatchExport(targetBatchId);
    });
    dom.dashboardExportEmailBtn.addEventListener('click', function () {
      const targetBatchId = resolveExportableDashboardBatchId();
      if (!targetBatchId) {
        showToast('특정 입고 차수를 선택해야 이메일로 전송할 수 있습니다.', 'error');
        return;
      }
      openExportEmailModal(targetBatchId);
    });
    dom.historyBatchScope.addEventListener('change', function () {
      state.scopes.history = dom.historyBatchScope.value;
      renderHistory();
    });

    // PC 입고 리스트 엑셀 업로드 & 관리
    dom.downloadTemplateBtn.addEventListener('click', downloadSampleExcelTemplate);
    dom.excelFileInput.addEventListener('change', function (e) {
      const file = e.target.files && e.target.files[0];
      if (file) handleExcelFileSelected(file);
    });

    dom.excelDropzone.addEventListener('dragover', function (e) {
      e.preventDefault();
      dom.excelDropzone.classList.add('is-dragover');
    });
    dom.excelDropzone.addEventListener('dragleave', function () {
      dom.excelDropzone.classList.remove('is-dragover');
    });
    dom.excelDropzone.addEventListener('drop', function (e) {
      e.preventDefault();
      dom.excelDropzone.classList.remove('is-dragover');
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) handleExcelFileSelected(file);
    });

    dom.cancelUploadBtn.addEventListener('click', clearUploadPreview);
    dom.confirmUploadBtn.addEventListener('click', handleConfirmPlanUpload);

    dom.planStatusFilter.addEventListener('change', renderPlanManagement);
    dom.planSearchInput.addEventListener('input', renderPlanManagement);
    dom.planBatchList.addEventListener('click', handlePlanBatchListClick);

    // 입고 리스트 품목 수정 모달
    dom.closeEditPlanItemBtn.addEventListener('click', closeEditPlanItemModal);
    dom.cancelEditPlanItemBtn.addEventListener('click', closeEditPlanItemModal);
    dom.editPlanItemModal.addEventListener('click', function (e) {
      if (e.target === dom.editPlanItemModal) closeEditPlanItemModal();
    });
    dom.editPlanItemForm.addEventListener('submit', handleEditPlanItemSubmit);

    // 차수 삭제 보호 모달
    dom.closeDeleteBatchBtn.addEventListener('click', closeDeleteBatchModal);
    dom.cancelDeleteBatchBtn.addEventListener('click', closeDeleteBatchModal);
    dom.deleteBatchModal.addEventListener('click', function (e) {
      if (e.target === dom.deleteBatchModal) closeDeleteBatchModal();
    });
    dom.deletePlanOnlyBtn.addEventListener('click', function () {
      executeDeletePlanBatch(false);
    });
    dom.deletePlanAndActualBtn.addEventListener('click', function () {
      executeDeletePlanBatch(true);
    });

    // 최근 입고 차수 내역 전체 삭제 경고 모달
    dom.closeDeleteBatchActualsBtn.addEventListener('click', closeDeleteBatchActualsModal);
    dom.cancelDeleteBatchActualsBtn.addEventListener('click', closeDeleteBatchActualsModal);
    dom.deleteBatchActualsModal.addEventListener('click', function (e) {
      if (e.target === dom.deleteBatchActualsModal) closeDeleteBatchActualsModal();
    });
    dom.confirmDeleteBatchActualsBtn.addEventListener('click', executeDeleteBatchActuals);

    // 선택 차수 엑셀 이메일 전송 모달
    dom.closeExportEmailBtn.addEventListener('click', closeExportEmailModal);
    dom.exportEmailModal.addEventListener('click', function (e) {
      if (e.target === dom.exportEmailModal) closeExportEmailModal();
    });
    dom.exportEmailDownloadBtn.addEventListener('click', function () {
      if (!state.exportEmailBatchId) return;
      exportBatchToExcelFile(state.exportEmailBatchId);
    });
    dom.exportEmailForm.addEventListener('submit', handleSendExportEmailSubmit);

    window.addEventListener('resize', updateExportButtonsForDevice);

    // 실입고 수정 모달 & 액션 위임
    dom.closeEditModalBtn.addEventListener('click', closeEditModal);
    dom.cancelEditBtn.addEventListener('click', closeEditModal);
    dom.editModal.addEventListener('click', function (e) {
      if (e.target === dom.editModal) closeEditModal();
    });
    dom.editForm.addEventListener('submit', handleEditFormSubmit);

    [dom.recentInboundList, dom.dashboardList, dom.historyList].forEach(function (container) {
      container.addEventListener('click', handleRecordActionClick);
    });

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

    // 바코드 스캐너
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

  /* ======================== 인증 · 역할 관리 & 미전송 큐 영속화 ======================== */
  function isAdmin() {
    return Boolean(state.user && state.user.role === 'admin');
  }

  function loadSavedAuthToken() {
    try {
      return (localStorage.getItem(STORAGE_KEY_AUTH_TOKEN) || '').trim();
    } catch (e) {
      return '';
    }
  }

  function saveAuthToken(token) {
    try {
      if (token) localStorage.setItem(STORAGE_KEY_AUTH_TOKEN, token);
      else localStorage.removeItem(STORAGE_KEY_AUTH_TOKEN);
    } catch (e) {}
  }

  function applyRoleUI() {
    const loggedIn = Boolean(state.user && state.authToken);
    const admin = isAdmin();

    if (dom.userRoleBadge) {
      if (loggedIn) {
        dom.userRoleBadge.hidden = false;
        dom.userRoleBadge.className = 'user-role-badge ' + (admin ? 'is-admin' : 'is-worker');
        dom.userRoleBadge.textContent = (admin ? '관리자' : '팀원') + ' · ' + state.user.name;
      } else {
        dom.userRoleBadge.hidden = true;
        dom.userRoleBadge.textContent = '';
      }
    }

    if (dom.logoutBtn) {
      dom.logoutBtn.hidden = !loggedIn;
    }

    // 관리자 전용 UI 노출 제어 (실제 권한은 서버가 모든 요청에서 강제)
    dom.pcNavButtons.forEach(function (btn) {
      if (btn.dataset.pcTab === 'plan') {
        btn.hidden = !admin;
      }
    });
    if (dom.goToPlanFromGateBtn) {
      dom.goToPlanFromGateBtn.hidden = !admin;
    }
    if (dom.clearRecentBatchBtn) {
      dom.clearRecentBatchBtn.hidden = !admin;
    }

    if (!admin && state.activeTab === 'plan') {
      switchTab('inbound');
    }

    updateExportButtonsForDevice();
  }

  function openLoginModal(errorMsg) {
    if (!dom.loginModal) return;
    dom.loginTokenInput.value = '';
    dom.loginTokenInput.type = 'password';
    if (dom.toggleLoginTokenBtn) dom.toggleLoginTokenBtn.textContent = '보기';
    if (errorMsg) {
      dom.loginErrorText.textContent = errorMsg;
      dom.loginErrorText.hidden = false;
    } else {
      dom.loginErrorText.textContent = '';
      dom.loginErrorText.hidden = true;
    }
    if (dom.loginOpenSettingsBtn) {
      dom.loginOpenSettingsBtn.hidden = state.apiUrl === 'gas-internal';
    }
    dom.loginSubmitBtn.disabled = false;
    dom.loginSubmitBtn.textContent = '로그인';
    dom.loginModal.hidden = false;
    setTimeout(function () {
      dom.loginTokenInput.focus();
    }, 50);
  }

  function closeLoginModal() {
    if (!dom.loginModal) return;
    dom.loginModal.hidden = true;
  }

  async function handleLoginSubmit(e) {
    e.preventDefault();
    if (state.isLoggingIn) return;

    if (!state.apiUrl) {
      openSettingsModal();
      return;
    }

    const token = dom.loginTokenInput.value.trim();
    if (!token) {
      dom.loginErrorText.textContent = '접속 토큰을 입력해 주세요.';
      dom.loginErrorText.hidden = false;
      dom.loginTokenInput.focus();
      return;
    }

    state.isLoggingIn = true;
    dom.loginSubmitBtn.disabled = true;
    dom.loginSubmitBtn.textContent = '인증 중...';
    dom.loginErrorText.hidden = true;

    try {
      const res = await fetchJsonPost(state.apiUrl, { action: 'login', token: token });
      state.authToken = token;
      state.user = res && res.user ? res.user : null;
      saveAuthToken(token);
      applyRoleUI();
      closeLoginModal();
      showToast(
        (state.user && state.user.name ? state.user.name : '사용자') +
          ' (' +
          (isAdmin() ? '관리자' : '팀원') +
          ') 로그인 완료',
        'success'
      );
      await loadAppData(false);
    } catch (err) {
      dom.loginErrorText.textContent = extractErrorMessage(err);
      dom.loginErrorText.hidden = false;
      dom.loginTokenInput.focus();
    } finally {
      state.isLoggingIn = false;
      dom.loginSubmitBtn.disabled = false;
      dom.loginSubmitBtn.textContent = '로그인';
    }
  }

  function handleLogout() {
    if (hasUnsyncedItems()) {
      const ok = window.confirm(
        '시트에 아직 전송되지 않은 입고 항목이 있습니다.\n미전송 항목은 이 기기에 안전하게 보관됩니다. 로그아웃할까요?'
      );
      if (!ok) return;
    }
    clearAuthSession('');
    showToast('로그아웃되었습니다.', 'info');
  }

  function clearAuthSession(reasonMessage) {
    state.authToken = '';
    state.user = null;
    saveAuthToken('');
    state.planItems = [];
    state.batches = [];
    state.discrepancies = [];
    // 미전송 로컬 항목만 남기고 서버에서 받아온 민감 기록은 화면에서 제거
    state.records = state.records.filter(function (r) {
      return r.syncStatus === 'pending' || r.syncStatus === 'failed';
    });
    rebuildLocalMeta();
    applyRoleUI();
    updateQueueIndicators();
    renderAllViews();
    dom.syncStatusText.textContent = '로그인이 필요합니다';
    openLoginModal(reasonMessage || '');
  }

  function isAuthRejectedError(err) {
    if (!err) return false;
    if (err.code === 'UNAUTHORIZED' || err.code === 'AUTH_NOT_CONFIGURED') return true;
    const msg = String(err.message || err);
    return msg.indexOf('[UNAUTHORIZED]') !== -1 || msg.indexOf('[AUTH_NOT_CONFIGURED]') !== -1;
  }

  function handleApiError(err, prefix) {
    if (isAuthRejectedError(err)) {
      const cleanMsg = extractErrorMessage(err);
      clearAuthSession(cleanMsg);
      showToast(cleanMsg, 'error');
      return;
    }
    showToast((prefix ? prefix + ': ' : '') + extractErrorMessage(err), 'error');
  }

  function persistSyncQueue() {
    try {
      const snapshot = {
        pending: syncQueue.pending,
        inFlight: syncQueue.inFlight,
        failed: syncQueue.failed,
        seq: syncQueue.seq,
      };
      if (snapshot.pending.length === 0 && snapshot.inFlight.length === 0 && snapshot.failed.length === 0) {
        localStorage.removeItem(STORAGE_KEY_SYNC_QUEUE);
      } else {
        localStorage.setItem(STORAGE_KEY_SYNC_QUEUE, JSON.stringify(snapshot));
      }
    } catch (e) {}
  }

  function restoreSyncQueue() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_SYNC_QUEUE);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;

      const restoredPending = []
        .concat(Array.isArray(parsed.inFlight) ? parsed.inFlight : [])
        .concat(Array.isArray(parsed.pending) ? parsed.pending : []);
      const restoredFailed = Array.isArray(parsed.failed) ? parsed.failed : [];

      syncQueue.pending = restoredPending;
      syncQueue.inFlight = [];
      syncQueue.failed = restoredFailed;
      if (Number.isFinite(Number(parsed.seq)) && Number(parsed.seq) > syncQueue.seq) {
        syncQueue.seq = Number(parsed.seq);
      }

      const existingIds = new Set(
        state.records.map(function (r) {
          return r.clientId || '';
        })
      );

      restoredFailed.forEach(function (item) {
        if (!item || !item.clientId || existingIds.has(item.clientId)) return;
        existingIds.add(item.clientId);
        state.records.unshift(assignUid(Object.assign({ syncStatus: 'failed' }, item)));
      });
      restoredPending.forEach(function (item) {
        if (!item || !item.clientId || existingIds.has(item.clientId)) return;
        existingIds.add(item.clientId);
        state.records.unshift(assignUid(Object.assign({ syncStatus: 'pending' }, item)));
      });

      persistSyncQueue();
    } catch (e) {}
  }

  /* ======================== 작업 차수(Batch) 상태 · 진척 · 불일치 계산 ======================== */
  function buildPlanDiscrepancyKey(batchId, barcode) {
    return String(batchId || '') + '::PLAN::' + String(barcode || '').trim();
  }

  function buildExceptionDiscrepancyKey(batchId, record) {
    if (record && record.recordId) {
      return String(batchId || '') + '::EX::' + String(record.recordId).trim();
    }
    return (
      String(batchId || '') +
      '::EXBC::' +
      String((record && (record.barcode || record._uid)) || '').trim()
    );
  }

  function getDiscrepancyMap() {
    const map = new Map();
    (state.discrepancies || []).forEach(function (d) {
      if (d && d.discrepancyKey) map.set(d.discrepancyKey, d);
    });
    return map;
  }

  function loadSavedActiveBatchId() {
    try {
      return (localStorage.getItem(STORAGE_KEY_ACTIVE_BATCH) || '').trim();
    } catch (e) {
      return '';
    }
  }

  function saveActiveBatchId(batchId) {
    try {
      if (batchId) localStorage.setItem(STORAGE_KEY_ACTIVE_BATCH, batchId);
      else localStorage.removeItem(STORAGE_KEY_ACTIVE_BATCH);
    } catch (e) {}
  }

  function findBatchById(batchId) {
    return state.batches.find(function (b) {
      return b.batchId === batchId;
    });
  }

  function getPlanItemsForBatch(batchId) {
    return state.planItems.filter(function (item) {
      return item.batchId === batchId;
    });
  }

  function getActualRecordsForBatch(batchId) {
    return state.records.filter(function (r) {
      return r.batchId === batchId;
    });
  }

  function computeBatchStats(batch) {
    const planItems = getPlanItemsForBatch(batch.batchId);
    const actuals = getActualRecordsForBatch(batch.batchId);
    const discrepancyMap = getDiscrepancyMap();

    const actualByBarcode = new Map();
    const exceptionRecords = [];
    let normalActualQty = 0;
    let exceptionTotalQty = 0;

    actuals.forEach(function (r) {
      const qty = Number(r.quantity) || 0;
      const bc = String(r.barcode || '').trim();
      if (r.inboundType === '예외') {
        exceptionRecords.push(r);
        exceptionTotalQty += qty;
      } else {
        normalActualQty += qty;
        if (bc) {
          actualByBarcode.set(bc, (actualByBarcode.get(bc) || 0) + qty);
        }
      }
    });

    let totalPlannedQty = 0;
    let completedItemCount = 0;
    let resolvedItemCount = 0;
    let overPendingCount = 0;
    let underPendingCount = 0;
    let confirmedDiscrepancyCount = 0;

    const itemStats = planItems.map(function (p) {
      const received = actualByBarcode.get(p.barcode) || 0;
      const remaining = p.plannedQty - received;
      const overQty = received > p.plannedQty ? received - p.plannedQty : 0;
      totalPlannedQty += p.plannedQty;

      const isDone = received >= p.plannedQty && p.plannedQty > 0;
      if (isDone) completedItemCount += 1;

      let discrepancyType = '';
      if (overQty > 0) discrepancyType = '과입고';
      else if (received < p.plannedQty) discrepancyType = '미입고';

      const discrepancyKey = buildPlanDiscrepancyKey(batch.batchId, p.barcode);
      const confirmation = discrepancyType ? discrepancyMap.get(discrepancyKey) || null : null;
      const isConfirmed = Boolean(confirmation && confirmation.status === '확정');
      const discrepancyStatus = discrepancyType ? (isConfirmed ? '확정' : '확인 대기') : '';

      if (discrepancyType === '과입고') {
        if (isConfirmed) confirmedDiscrepancyCount += 1;
        else overPendingCount += 1;
      } else if (discrepancyType === '미입고') {
        if (isConfirmed) confirmedDiscrepancyCount += 1;
        else underPendingCount += 1;
      }

      if (isDone || (discrepancyType === '미입고' && isConfirmed)) {
        resolvedItemCount += 1;
      }

      return {
        plan: p,
        receivedQty: received,
        remainingQty: remaining,
        overQty: overQty,
        isDone: isDone,
        discrepancyType: discrepancyType,
        discrepancyKey: discrepancyKey,
        confirmation: confirmation,
        isConfirmed: isConfirmed,
        discrepancyStatus: discrepancyStatus,
      };
    });

    let exceptionPendingCount = 0;
    const exceptionItems = exceptionRecords.map(function (r) {
      const discrepancyKey = buildExceptionDiscrepancyKey(batch.batchId, r);
      const confirmation = discrepancyMap.get(discrepancyKey) || null;
      const isConfirmed = Boolean(confirmation && confirmation.status === '확정');
      if (isConfirmed) confirmedDiscrepancyCount += 1;
      else exceptionPendingCount += 1;

      return {
        record: r,
        discrepancyType: '예외',
        discrepancyKey: discrepancyKey,
        confirmation: confirmation,
        isConfirmed: isConfirmed,
        discrepancyStatus: isConfirmed ? '확정' : '확인 대기',
      };
    });

    // 차수 진행률은 정상 예정 품목 입고량만 반영 (예외 입고 수량 제외 -> 왜곡 제거)
    const pct = totalPlannedQty > 0 ? Math.round((normalActualQty / totalPlannedQty) * 100) : 0;
    const pendingOverAndExCount = overPendingCount + exceptionPendingCount;
    const pendingDiscrepancyCount = overPendingCount + exceptionPendingCount + underPendingCount;
    const allPlanHandled = planItems.length > 0 && resolvedItemCount === planItems.length;

    let status = '대기';
    if (allPlanHandled && pendingOverAndExCount === 0) {
      status = '완료';
    } else if (allPlanHandled && pendingOverAndExCount > 0) {
      status = '완료(불일치 대기)';
    } else if (normalActualQty > 0 || exceptionTotalQty > 0 || confirmedDiscrepancyCount > 0) {
      status = '작업중';
    }

    return {
      batch: batch,
      itemCount: planItems.length,
      completedItemCount: completedItemCount,
      resolvedItemCount: resolvedItemCount,
      totalPlannedQty: totalPlannedQty,
      normalActualQty: normalActualQty,
      exceptionTotalQty: exceptionTotalQty,
      totalActualQty: normalActualQty,
      grandTotalActualQty: normalActualQty + exceptionTotalQty,
      actualRecordCount: actuals.length,
      exceptionCount: exceptionRecords.length,
      exceptionRecords: exceptionRecords,
      exceptionItems: exceptionItems,
      overPendingCount: overPendingCount,
      underPendingCount: underPendingCount,
      exceptionPendingCount: exceptionPendingCount,
      pendingOverAndExCount: pendingOverAndExCount,
      pendingDiscrepancyCount: pendingDiscrepancyCount,
      confirmedDiscrepancyCount: confirmedDiscrepancyCount,
      pct: pct,
      isOver: normalActualQty > totalPlannedQty && totalPlannedQty > 0,
      isCompletedWithPending: status === '완료(불일치 대기)',
      status: status,
      itemStats: itemStats,
    };
  }

  function formatBatchLabel(batch) {
    return batch.date + ' · ' + batch.vendor + ' · ' + batch.round;
  }

  function selectActiveBatch(batchId, notify) {
    const batch = findBatchById(batchId);
    if (!batch) return;

    const isChanged = state.activeBatchId !== batch.batchId;
    state.activeBatchId = batch.batchId;
    saveActiveBatchId(batch.batchId);

    // 선택된 리스트의 날짜와 업체 자동 고정
    dom.vendor.value = batch.vendor;
    dom.inboundDate.value = batch.date || state.today;
    dom.barcodeInput.value = '';
    dom.exceptionProductName.value = '';
    clearExceptionProductError();
    dom.quantity.value = '1';
    if (isChanged) {
      dom.palletNumber.value = '';
    }
    if (dom.autoPalletToggle.checked && !dom.palletNumber.value.trim()) {
      applyNextPalletNumber(false);
    }

    updateBarcodeMatchUI();
    renderAllViews();

    if (notify) {
      showToast('작업 차수 로드: ' + formatBatchLabel(batch), 'success');
    }
  }

  function clearActiveBatch() {
    state.activeBatchId = '';
    saveActiveBatchId('');
    dom.barcodeInput.value = '';
    dom.exceptionProductName.value = '';
    dom.palletNumber.value = '';
    dom.quantity.value = '1';
    updateBarcodeMatchUI();
  }

  /* ======================== 입고 리스트 선택 게이트 & 작업 화면 ======================== */
  function renderInboundGateAndWork() {
    const activeBatch = state.activeBatchId ? findBatchById(state.activeBatchId) : null;

    if (!activeBatch) {
      dom.batchGateView.hidden = false;
      dom.inboundWorkView.hidden = true;
      renderBatchGate();
      return;
    }

    dom.batchGateView.hidden = true;
    dom.inboundWorkView.hidden = false;

    const stats = computeBatchStats(activeBatch);
    dom.activeBatchTitle.textContent = formatBatchLabel(activeBatch);
    dom.activeBatchProgress.textContent =
      '입고 ' +
      formatNumber(stats.normalActualQty) +
      ' / 예정 ' +
      formatNumber(stats.totalPlannedQty) +
      '개 (' +
      stats.pct +
      '%) · 품목 ' +
      stats.resolvedItemCount +
      '/' +
      stats.itemCount +
      (stats.exceptionCount > 0
        ? ' · 예외 ' + stats.exceptionCount + '건(' + formatNumber(stats.exceptionTotalQty) + '개)'
        : '') +
      (stats.pendingOverAndExCount > 0 ? ' · 불일치 대기 ' + stats.pendingOverAndExCount + '건' : '');

    dom.vendor.value = activeBatch.vendor;
    if (!dom.inboundDate.value) {
      dom.inboundDate.value = activeBatch.date || state.today;
    }

    // 현재 차수의 바코드 자동완성
    const planItems = getPlanItemsForBatch(activeBatch.batchId);
    dom.planBarcodeSuggestions.innerHTML = planItems
      .map(function (p) {
        return '<option value="' + escapeHtml(p.barcode) + '">' + escapeHtml(p.productName) + '</option>';
      })
      .join('');

    updateBarcodeMatchUI();
  }

  function renderBatchGate() {
    const query = dom.gateSearchInput.value.trim().toLowerCase();
    const list = state.batches
      .map(computeBatchStats)
      .filter(function (s) {
        if (state.gateFilter === 'active' && s.status === '완료') return false;
        if (query) {
          const text = (s.batch.date + ' ' + s.batch.vendor + ' ' + s.batch.round).toLowerCase();
          if (text.indexOf(query) === -1) return false;
        }
        return true;
      });

    if (list.length === 0) {
      dom.batchGateList.innerHTML =
        '<div class="empty-state">' +
        (state.batches.length === 0
          ? '등록된 입고 리스트가 없습니다.<br/>PC 화면의 [입고 리스트] 메뉴에서 엑셀 템플릿을 먼저 업로드해 주세요.'
          : '조건에 맞는 입고 리스트가 없습니다. [전체 차수]를 확인해 주세요.') +
        '</div>';
      return;
    }

    dom.batchGateList.innerHTML = list
      .map(function (s) {
        const statusClass =
          s.status === '완료'
            ? 'badge-done'
            : s.status === '완료(불일치 대기)'
              ? 'badge-warn-done'
              : s.status === '작업중'
                ? 'badge-working'
                : 'badge-vendor';
        const barWidth = Math.min(100, Math.max(0, s.pct));
        const fillClass = s.isOver || s.isCompletedWithPending ? ' is-over' : s.status === '완료' ? ' is-done' : '';

        return (
          '<button type="button" class="gate-batch-btn" data-select-batch="' + escapeHtml(s.batch.batchId) + '">' +
          '<div class="gate-batch-top">' +
          '<span class="gate-batch-name">' + escapeHtml(formatBatchLabel(s.batch)) + '</span>' +
          '<span class="badge ' + statusClass + '">' + escapeHtml(s.status) + '</span>' +
          '</div>' +
          '<div class="gate-batch-meta">' +
          '<span>품목 ' +
          s.resolvedItemCount +
          '/' +
          s.itemCount +
          '종' +
          (s.exceptionCount > 0 ? ' · 예외 ' + s.exceptionCount + '건(' + formatNumber(s.exceptionTotalQty) + '개)' : '') +
          (s.pendingOverAndExCount > 0 ? ' · 불일치 대기 ' + s.pendingOverAndExCount : '') +
          '</span>' +
          '<strong>' + formatNumber(s.normalActualQty) + ' / ' + formatNumber(s.totalPlannedQty) + '개 (' + s.pct + '%)</strong>' +
          '</div>' +
          '<div class="progress-track"><div class="progress-fill' + fillClass + '" style="width:' + barWidth + '%"></div></div>' +
          '</button>'
        );
      })
      .join('');
  }

  function findMatchedPlanItem(batchId, barcode) {
    const bc = String(barcode || '').trim();
    if (!batchId || !bc) return null;
    return (
      state.planItems.find(function (p) {
        return p.batchId === batchId && p.barcode === bc;
      }) || null
    );
  }

  function getReceivedQtyForBarcode(batchId, barcode) {
    const bc = String(barcode || '').trim();
    return state.records.reduce(function (sum, r) {
      if (r.batchId === batchId && r.inboundType !== '예외' && String(r.barcode || '').trim() === bc) {
        return sum + (Number(r.quantity) || 0);
      }
      return sum;
    }, 0);
  }

  function updateBarcodeMatchUI() {
    const barcode = dom.barcodeInput.value.trim();
    if (!barcode || !state.activeBatchId) {
      dom.barcodeMatchBar.hidden = true;
      dom.exceptionProductWrap.hidden = true;
      dom.exceptionProductName.required = false;
      clearExceptionProductError();
      return;
    }

    const matched = findMatchedPlanItem(state.activeBatchId, barcode);

    if (matched) {
      const received = getReceivedQtyForBarcode(state.activeBatchId, barcode);
      const remaining = matched.plannedQty - received;

      dom.barcodeMatchBar.hidden = false;
      dom.barcodeMatchBar.classList.remove('is-exception');
      dom.barcodeMatchBar.classList.toggle('is-over', remaining < 0);

      dom.matchProductName.textContent = matched.productName;
      dom.matchQtyStats.textContent =
        '예정 ' +
        formatNumber(matched.plannedQty) +
        ' · 기입고 ' +
        formatNumber(received) +
        (remaining >= 0
          ? ' · 잔여 ' + formatNumber(remaining) + '개'
          : ' · 초과 +' + formatNumber(Math.abs(remaining)) + '개');

      if (remaining > 0) {
        dom.fillRemainingQtyBtn.hidden = false;
        dom.fillRemainingQtyBtn.dataset.remainingQty = String(remaining);
        dom.fillRemainingQtyBtn.textContent = '잔여 ' + formatNumber(remaining);
      } else {
        dom.fillRemainingQtyBtn.hidden = true;
      }

      dom.exceptionProductWrap.hidden = true;
      dom.exceptionProductName.required = false;
      clearExceptionProductError();
    } else {
      // 미등록 바코드 -> 안 B 예외 입고 입력란 자동 표시
      dom.barcodeMatchBar.hidden = false;
      dom.barcodeMatchBar.classList.remove('is-over');
      dom.barcodeMatchBar.classList.add('is-exception');
      dom.matchProductName.textContent = '미등록 바코드 (예외 입고)';
      dom.matchQtyStats.textContent = '입고 리스트에 없는 바코드입니다. 아래에 예외 제품명을 입력해 주세요.';
      dom.fillRemainingQtyBtn.hidden = true;

      dom.exceptionProductWrap.hidden = false;
      dom.exceptionProductName.required = true;
    }
  }

  function showExceptionProductError() {
    dom.exceptionProductName.classList.add('is-invalid');
    dom.exceptionProductError.hidden = false;
  }

  function clearExceptionProductError() {
    dom.exceptionProductName.classList.remove('is-invalid');
    dom.exceptionProductError.hidden = true;
  }

  /* ======================== 작업 차수 현황 모달 ======================== */
  function openPlanProgressModal() {
    if (!state.activeBatchId) return;
    dom.planProgressModal.hidden = false;
    renderPlanProgressModal();
  }

  function closePlanProgressModal() {
    dom.planProgressModal.hidden = true;
  }

  function renderDiscrepancyConfirmActionHtml(cfg) {
    const statusBadge = cfg.isConfirmed
      ? '<span class="badge badge-confirmed">확정 ' + formatNumber(cfg.confirmation.confirmedQty) + '개</span>'
      : '<span class="badge badge-pending-confirm">확인 대기</span>';

    if (!isAdmin()) {
      return statusBadge;
    }

    const btnLabel = cfg.isConfirmed ? '재확정' : '확정';
    const btnClass = 'discrepancy-confirm-btn' + (cfg.isConfirmed ? ' is-confirmed' : '');
    return (
      statusBadge +
      '<button type="button" class="' +
      btnClass +
      '" data-confirm-discrepancy="1" data-batch-id="' +
      escapeHtml(cfg.batchId) +
      '" data-discrepancy-key="' +
      escapeHtml(cfg.discrepancyKey) +
      '" data-discrepancy-type="' +
      escapeHtml(cfg.discrepancyType) +
      '" data-barcode="' +
      escapeHtml(cfg.barcode || '') +
      '" data-product-name="' +
      escapeHtml(cfg.productName || '') +
      '" data-record-id="' +
      escapeHtml(cfg.recordId || '') +
      '">' +
      btnLabel +
      '</button>'
    );
  }

  function formatDiscrepancyMetaHtml(confirmation) {
    if (!confirmation || confirmation.status !== '확정') return '';
    return (
      '<span class="discrepancy-meta">확정 ' +
      formatNumber(confirmation.confirmedQty) +
      '개 · ' +
      escapeHtml(confirmation.confirmedBy || '-') +
      ' (' +
      escapeHtml(confirmation.confirmedAt || '-') +
      ')' +
      (confirmation.note ? ' · ' + escapeHtml(confirmation.note) : '') +
      '</span>'
    );
  }

  function renderPlanProgressModal() {
    const batch = findBatchById(state.activeBatchId);
    if (!batch) return;
    const stats = computeBatchStats(batch);
    updateExportButtonsForDevice();
    if (dom.progressExportPrimaryBtn) dom.progressExportPrimaryBtn.disabled = false;
    if (dom.progressExportEmailBtn) dom.progressExportEmailBtn.disabled = !isAdmin();

    dom.planProgressModalTitle.textContent = formatBatchLabel(batch) + ' 현황';
    dom.progressModalSummary.textContent =
      '상태: ' +
      stats.status +
      ' · 정상입고 ' +
      formatNumber(stats.normalActualQty) +
      ' / 예정 ' +
      formatNumber(stats.totalPlannedQty) +
      '개 (' +
      stats.pct +
      '%) · 예외 ' +
      stats.exceptionCount +
      '건(' +
      formatNumber(stats.exceptionTotalQty) +
      '개) · 불일치 대기 ' +
      stats.pendingDiscrepancyCount +
      '건 (확정 ' +
      stats.confirmedDiscrepancyCount +
      '건)';

    const renderExceptionItemHtml = function (ex) {
      const r = ex.record;
      const rightHtml = renderDiscrepancyConfirmActionHtml({
        batchId: batch.batchId,
        discrepancyKey: ex.discrepancyKey,
        discrepancyType: '예외',
        barcode: r.barcode,
        productName: r.productName,
        recordId: r.recordId || '',
        confirmation: ex.confirmation,
        isConfirmed: ex.isConfirmed,
      });

      return (
        '<div class="progress-item-row">' +
        '<div class="progress-item-btn">' +
        '<div class="detail-main">' +
        '<strong>' + escapeHtml(r.productName) + '</strong>' +
        '<span class="detail-sub">예외 · 바코드: ' +
        escapeHtml(r.barcode || '-') +
        ' · 원수량 ' +
        formatNumber(r.quantity) +
        '개 · 팔레트 ' +
        escapeHtml(r.palletNumber) +
        '</span>' +
        formatDiscrepancyMetaHtml(ex.confirmation) +
        '</div>' +
        '<div class="progress-item-right">' +
        '<span class="badge badge-exception">예외 ' + formatNumber(r.quantity) + '개</span>' +
        rightHtml +
        '</div>' +
        '</div>' +
        '</div>'
      );
    };

    const renderPlanItemHtml = function (st) {
      let badgeHtml = '';
      if (st.overQty > 0) {
        badgeHtml = '<span class="badge badge-over">+' + formatNumber(st.overQty) + ' 과입고</span>';
      } else if (st.isDone) {
        badgeHtml = '<span class="badge badge-done">완료</span>';
      } else {
        badgeHtml = '<span class="badge badge-pallet">미입고 ' + formatNumber(st.remainingQty) + '</span>';
      }

      const discHtml = st.discrepancyType
        ? renderDiscrepancyConfirmActionHtml({
            batchId: batch.batchId,
            discrepancyKey: st.discrepancyKey,
            discrepancyType: st.discrepancyType,
            barcode: st.plan.barcode,
            productName: st.plan.productName,
            recordId: '',
            confirmation: st.confirmation,
            isConfirmed: st.isConfirmed,
          })
        : '';

      return (
        '<div class="progress-item-row">' +
        '<button type="button" class="progress-item-btn" data-pick-barcode="' + escapeHtml(st.plan.barcode) + '">' +
        '<div class="detail-main">' +
        '<strong>' + escapeHtml(st.plan.productName) + '</strong>' +
        '<span class="detail-sub">' +
        escapeHtml(st.plan.barcode) +
        ' · 원입고 ' + formatNumber(st.receivedQty) + ' / 예정 ' + formatNumber(st.plan.plannedQty) + '개' +
        '</span>' +
        formatDiscrepancyMetaHtml(st.confirmation) +
        '</div>' +
        '<div class="progress-item-right">' +
        badgeHtml +
        discHtml +
        '</div>' +
        '</button>' +
        '</div>'
      );
    };

    if (state.progressFilter === 'exception') {
      if (stats.exceptionItems.length === 0) {
        dom.planProgressItemList.innerHTML = '<div class="empty-state">예외 입고 내역이 없습니다.</div>';
        return;
      }
      dom.planProgressItemList.innerHTML = stats.exceptionItems.map(renderExceptionItemHtml).join('');
      return;
    }

    if (state.progressFilter === 'discrepancy') {
      const discPlans = stats.itemStats.filter(function (st) {
        return Boolean(st.discrepancyType);
      });
      if (discPlans.length === 0 && stats.exceptionItems.length === 0) {
        dom.planProgressItemList.innerHTML = '<div class="empty-state">과입고·미입고·예외 불일치 항목이 없습니다.</div>';
        return;
      }
      dom.planProgressItemList.innerHTML =
        discPlans.map(renderPlanItemHtml).join('') + stats.exceptionItems.map(renderExceptionItemHtml).join('');
      return;
    }

    const filteredItems = stats.itemStats.filter(function (st) {
      if (state.progressFilter === 'remaining') return !st.isDone;
      if (state.progressFilter === 'done') return st.isDone;
      return true;
    });

    const extraExceptions = state.progressFilter === 'all' ? stats.exceptionItems : [];
    if (filteredItems.length === 0 && extraExceptions.length === 0) {
      dom.planProgressItemList.innerHTML = '<div class="empty-state">해당 상태의 품목이 없습니다.</div>';
      return;
    }

    dom.planProgressItemList.innerHTML =
      filteredItems.map(renderPlanItemHtml).join('') + extraExceptions.map(renderExceptionItemHtml).join('');
  }

  /* ======================== 불일치 확정 모달 (관리자 전용) ======================== */
  function openDiscrepancyConfirmModal(req) {
    if (!isAdmin()) {
      showToast('불일치 확정은 관리자만 수행할 수 있습니다.', 'error');
      return;
    }
    const batch = findBatchById(req.batchId);
    if (!batch) {
      showToast('대상 차수 정보를 찾을 수 없습니다.', 'error');
      return;
    }

    const stats = computeBatchStats(batch);
    let origPlanned = 0;
    let origActual = 0;
    let productName = req.productName || '';
    let barcode = req.barcode || '';
    let existing = null;

    if (req.discrepancyType === '예외') {
      const foundEx = stats.exceptionItems.find(function (ex) {
        return ex.discrepancyKey === req.discrepancyKey;
      });
      if (!foundEx) {
        showToast('대상 예외 입고 내역을 찾을 수 없습니다.', 'error');
        return;
      }
      if (!foundEx.record.recordId) {
        showToast('시트 저장이 완료된 뒤 확정해 주세요.', 'info');
        return;
      }
      origPlanned = 0;
      origActual = Number(foundEx.record.quantity) || 0;
      productName = foundEx.record.productName;
      barcode = foundEx.record.barcode;
      existing = foundEx.confirmation;
    } else {
      const foundPlan = stats.itemStats.find(function (st) {
        return st.discrepancyKey === req.discrepancyKey;
      });
      if (!foundPlan) {
        showToast('대상 예정 품목을 찾을 수 없습니다.', 'error');
        return;
      }
      origPlanned = Number(foundPlan.plan.plannedQty) || 0;
      origActual = Number(foundPlan.receivedQty) || 0;
      productName = foundPlan.plan.productName;
      barcode = foundPlan.plan.barcode;
      existing = foundPlan.confirmation;
    }

    state.confirmingDiscrepancy = {
      batchId: batch.batchId,
      discrepancyKey: req.discrepancyKey,
      discrepancyType: req.discrepancyType,
      barcode: barcode,
      productName: productName,
      recordId: req.recordId || '',
    };

    dom.discrepancySummaryTitle.textContent = '[' + req.discrepancyType + '] ' + productName;
    dom.discrepancySummaryMeta.textContent =
      formatBatchLabel(batch) +
      ' · 바코드 ' +
      (barcode || '-') +
      ' · 원래 예정 ' +
      formatNumber(origPlanned) +
      '개 / 원래 실입고 ' +
      formatNumber(origActual) +
      '개';
    dom.discrepancyConfirmedQty.value = String(
      existing && existing.status === '확정' ? existing.confirmedQty : origActual
    );
    dom.discrepancyNote.value = existing && existing.note ? existing.note : '';

    dom.saveDiscrepancyConfirmBtn.disabled = false;
    dom.saveDiscrepancyConfirmBtn.textContent = existing && existing.status === '확정' ? '확정 수정 저장' : '확정 저장';
    dom.discrepancyConfirmModal.hidden = false;
  }

  function closeDiscrepancyConfirmModal() {
    if (state.isSavingDiscrepancy) return;
    state.confirmingDiscrepancy = null;
    dom.discrepancyConfirmModal.hidden = true;
  }

  async function handleDiscrepancyConfirmSubmit(e) {
    e.preventDefault();
    if (state.isSavingDiscrepancy || !state.confirmingDiscrepancy) return;
    if (!isAdmin()) {
      showToast('불일치 확정은 관리자만 수행할 수 있습니다.', 'error');
      return;
    }

    const confirmedQty = parseInt(dom.discrepancyConfirmedQty.value, 10);
    const note = dom.discrepancyNote.value.trim();

    if (!Number.isInteger(confirmedQty) || confirmedQty < 0) {
      showToast('확정 수량은 0 이상의 정수로 입력해 주세요.', 'error');
      dom.discrepancyConfirmedQty.focus();
      return;
    }

    state.isSavingDiscrepancy = true;
    dom.saveDiscrepancyConfirmBtn.disabled = true;
    dom.saveDiscrepancyConfirmBtn.textContent = '확정 저장 중...';

    try {
      const target = state.confirmingDiscrepancy;
      const res = await fetchJsonPost(state.apiUrl, {
        action: 'confirmDiscrepancy',
        batchId: target.batchId,
        discrepancyKey: target.discrepancyKey,
        discrepancyType: target.discrepancyType,
        barcode: target.barcode,
        productName: target.productName,
        recordId: target.recordId,
        confirmedQty: confirmedQty,
        note: note,
      });

      if (res && res.appData) {
        applyServerData(res.appData);
      }
      state.isSavingDiscrepancy = false;
      closeDiscrepancyConfirmModal();
      showToast('불일치 확정 완료: ' + target.productName + ' (' + formatNumber(confirmedQty) + '개)', 'success');
    } catch (err) {
      handleApiError(err, '불일치 확정 실패');
    } finally {
      state.isSavingDiscrepancy = false;
      dom.saveDiscrepancyConfirmBtn.disabled = false;
      dom.saveDiscrepancyConfirmBtn.textContent = '확정 저장';
    }
  }

  /* ======================== 선택 차수 엑셀 내보내기 & 이메일 전송 ======================== */
  function isMobileExportMode() {
    const ua = navigator.userAgent || '';
    const isMobileUa =
      /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(ua) ||
      (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
    const isSmallScreen = Boolean(window.matchMedia && window.matchMedia('(max-width: 767px)').matches);
    return isMobileUa || (isTouchDevice() && isSmallScreen);
  }

  function updateExportButtonsForDevice() {
    const mobileMode = isMobileExportMode();
    const admin = isAdmin();
    const primaryLabel = mobileMode && admin ? '이메일 전송' : '엑셀 저장';

    if (dom.dashboardExportPrimaryBtn) {
      dom.dashboardExportPrimaryBtn.textContent = primaryLabel;
    }
    if (dom.progressExportPrimaryBtn) {
      dom.progressExportPrimaryBtn.textContent = primaryLabel;
      dom.progressExportPrimaryBtn.title =
        mobileMode && admin
          ? '선택된 차수의 입고 현황 엑셀을 이메일로 전송합니다.'
          : '선택된 차수의 입고 현황을 엑셀(.xlsx) 파일로 저장합니다.';
    }
    if (dom.dashboardExportEmailBtn) {
      dom.dashboardExportEmailBtn.hidden = mobileMode || !admin;
    }
    if (dom.progressExportEmailBtn) {
      dom.progressExportEmailBtn.hidden = mobileMode || !admin;
    }
    if (dom.exportEmailDownloadBtn) {
      dom.exportEmailDownloadBtn.textContent = mobileMode ? '기기에 엑셀 저장' : 'PC에 엑셀 저장';
    }
  }

  function resolveExportableDashboardBatchId() {
    const scopeVal = state.scopes.dashboard || SCOPE_CURRENT;
    if (scopeVal === SCOPE_ALL || scopeVal === SCOPE_LEGACY) return '';
    if (scopeVal === SCOPE_CURRENT) {
      const effectiveId = getEffectiveCurrentBatchId();
      return effectiveId && findBatchById(effectiveId) ? effectiveId : '';
    }
    return findBatchById(scopeVal) ? scopeVal : '';
  }

  function updateDashboardExportBtnState() {
    updateExportButtonsForDevice();
    if (!dom.dashboardExportPrimaryBtn) return;

    const targetBatchId = resolveExportableDashboardBatchId();
    const batch = targetBatchId ? findBatchById(targetBatchId) : null;
    const enabled = Boolean(batch);
    const mobileMode = isMobileExportMode();

    dom.dashboardExportPrimaryBtn.disabled = !enabled;
    if (dom.dashboardExportEmailBtn) {
      dom.dashboardExportEmailBtn.disabled = !enabled;
    }

    if (!enabled) {
      const disabledTip = '특정 입고 차수를 선택해야 내보낼 수 있습니다.';
      dom.dashboardExportPrimaryBtn.title = disabledTip;
      if (dom.dashboardExportEmailBtn) dom.dashboardExportEmailBtn.title = disabledTip;
    } else {
      const label = formatBatchLabel(batch);
      dom.dashboardExportPrimaryBtn.title = mobileMode
        ? label + ' 입고 현황 엑셀 이메일 전송'
        : label + ' 입고 현황 엑셀 저장';
      if (dom.dashboardExportEmailBtn) {
        dom.dashboardExportEmailBtn.title = label + ' 입고 현황 엑셀 이메일 전송';
      }
    }
  }

  function countUnsyncedForBatch(batchId) {
    let pendingCount = 0;
    let failedCount = 0;
    if (!batchId) return { pendingCount: 0, failedCount: 0 };

    state.records.forEach(function (r) {
      if (r.batchId !== batchId) return;
      if (r.syncStatus === 'pending') pendingCount += 1;
      else if (r.syncStatus === 'failed') failedCount += 1;
    });
    return { pendingCount: pendingCount, failedCount: failedCount };
  }

  function buildBatchExportFileName(batch) {
    const sanitize = function (val) {
      return String(val || '')
        .trim()
        .replace(/[\\/:*?"<>|\s]+/g, '_')
        .replace(/^_+|_+$/g, '');
    };
    const parts = ['입고현황', sanitize(batch.date), sanitize(batch.vendor), sanitize(batch.round)].filter(Boolean);
    return parts.join('_') + '.xlsx';
  }

  function forceColumnTextFormat(ws, colIndex, startRowIndex, endRowIndex) {
    for (let r = startRowIndex; r <= endRowIndex; r++) {
      const ref = XLSX.utils.encode_cell({ r: r, c: colIndex });
      const cell = ws[ref];
      if (cell && cell.v !== undefined && cell.v !== null && cell.v !== '') {
        cell.t = 's';
        cell.v = String(cell.v);
        cell.z = '@';
      }
    }
  }

  function buildPalletBreakdownMapByKey(actuals) {
    const map = new Map();
    actuals.forEach(function (r) {
      const key =
        r.inboundType === '예외'
          ? 'EX||' + String(r.barcode || '').trim() + '||' + String(r.productName || '').trim()
          : 'BC||' + String(r.barcode || '').trim();
      if (!map.has(key)) map.set(key, new Map());
      const palletMap = map.get(key);
      const palletLabel =
        (r.palletNumber || '미지정') + (r.palletType ? '(' + r.palletType + ')' : '');
      palletMap.set(palletLabel, (palletMap.get(palletLabel) || 0) + (Number(r.quantity) || 0));
    });
    return map;
  }

  function formatPalletBreakdown(palletMap) {
    if (!palletMap || palletMap.size === 0) return '-';
    return Array.from(palletMap.entries())
      .sort(function (a, b) {
        return compareKo(a[0], b[0]);
      })
      .map(function (entry) {
        return entry[0] + ' ' + formatNumber(entry[1]) + '개';
      })
      .join(', ');
  }

  function buildBatchExportBundle(batchId) {
    if (typeof XLSX === 'undefined') {
      throw new Error('엑셀 라이브러리를 불러오는 중입니다. 잠시 후 다시 시도해 주세요.');
    }

    const batch = findBatchById(batchId);
    if (!batch) {
      throw new Error('선택된 입고 차수 정보를 찾을 수 없습니다.');
    }

    const stats = computeBatchStats(batch);
    const actualsDesc = getActualRecordsForBatch(batchId);
    const actuals = actualsDesc.slice().reverse();
    const exportedAt = (state.today || getLocalKstToday()) + ' ' + getLocalTimeStr();
    const fileName = buildBatchExportFileName(batch);
    const unsynced = countUnsyncedForBatch(batchId);
    const palletBreakdownByKey = buildPalletBreakdownMapByKey(actuals);

    // 예외 입고 품목 집계
    const exceptionGroupMap = new Map();
    let exceptionTotalQty = 0;
    stats.exceptionRecords.forEach(function (r) {
      const qty = Number(r.quantity) || 0;
      exceptionTotalQty += qty;
      const bc = String(r.barcode || '').trim();
      const name = String(r.productName || '').trim();
      const key = bc + '||' + name;
      if (!exceptionGroupMap.has(key)) {
        exceptionGroupMap.set(key, { barcode: bc, productName: name, qty: 0 });
      }
      exceptionGroupMap.get(key).qty += qty;
    });
    const exceptionGroups = Array.from(exceptionGroupMap.values());

    // 팔레트별 집계
    const palletGroupMap = new Map();
    actuals.forEach(function (r) {
      const palletNo = r.palletNumber || '(팔레트 미지정)';
      if (!palletGroupMap.has(palletNo)) {
        palletGroupMap.set(palletNo, {
          palletNumber: palletNo,
          types: new Set(),
          vendors: new Set(),
          products: new Map(),
          count: 0,
          totalQty: 0,
        });
      }
      const g = palletGroupMap.get(palletNo);
      const qty = Number(r.quantity) || 0;
      g.count += 1;
      g.totalQty += qty;
      if (r.palletType) g.types.add(r.palletType);
      if (r.vendor) g.vendors.add(r.vendor);
      const pName = r.productName || '(제품명 없음)';
      g.products.set(pName, (g.products.get(pName) || 0) + qty);
    });
    const palletGroups = Array.from(palletGroupMap.values()).sort(function (a, b) {
      return compareKo(a.palletNumber, b.palletNumber);
    });

    // 1) 시트 1: 입고현황요약
    const summaryRows = [
      ['입고 현황 요약 리포트'],
      ['차수', formatBatchLabel(batch), '날짜', batch.date, '입고업체명', batch.vendor, '추출일시', exportedAt],
      [
        '총 예정수량',
        stats.totalPlannedQty,
        '정상 실입고수량',
        stats.normalActualQty,
        '진행률',
        stats.pct + '%',
        '완료 품목',
        stats.resolvedItemCount + ' / ' + stats.itemCount + '종',
      ],
      [
        '실입고 건수',
        stats.actualRecordCount,
        '팔레트 수',
        palletGroups.length,
        '예외 입고',
        stats.exceptionCount + '건 (' + formatNumber(exceptionTotalQty) + '개)',
        '상태',
        stats.status,
      ],
      [],
      [
        '구분',
        '바코드',
        '제품명',
        '예정수량',
        '실입고수량',
        '차이(입고-예정)',
        '상태',
        '불일치확정',
        '확정수량',
        '확정자',
        '확정일시',
        '확정비고',
        '적재 팔레트',
      ],
    ];

    const summaryDataStartRow = summaryRows.length;
    stats.itemStats.forEach(function (st) {
      let itemStatus = '미입고';
      if (st.overQty > 0) itemStatus = '초과입고';
      else if (st.isDone) itemStatus = '완료';
      else if (st.receivedQty > 0) itemStatus = '부분입고';

      const cnf = st.confirmation;
      const palletKey = 'BC||' + String(st.plan.barcode || '').trim();
      summaryRows.push([
        '정상',
        String(st.plan.barcode || ''),
        st.plan.productName,
        st.plan.plannedQty,
        st.receivedQty,
        st.receivedQty - st.plan.plannedQty,
        itemStatus,
        st.discrepancyStatus || '-',
        st.isConfirmed ? cnf.confirmedQty : '',
        st.isConfirmed ? cnf.confirmedBy : '',
        st.isConfirmed ? cnf.confirmedAt : '',
        st.isConfirmed ? cnf.note : '',
        formatPalletBreakdown(palletBreakdownByKey.get(palletKey)),
      ]);
    });

    stats.exceptionItems.forEach(function (ex) {
      const r = ex.record;
      const cnf = ex.confirmation;
      const palletLabel = (r.palletNumber || '미지정') + (r.palletType ? '(' + r.palletType + ')' : '') + ' ' + formatNumber(r.quantity) + '개';
      summaryRows.push([
        '예외',
        String(r.barcode || ''),
        r.productName,
        0,
        Number(r.quantity) || 0,
        Number(r.quantity) || 0,
        '예외입고',
        ex.discrepancyStatus,
        ex.isConfirmed ? cnf.confirmedQty : '',
        ex.isConfirmed ? cnf.confirmedBy : '',
        ex.isConfirmed ? cnf.confirmedAt : '',
        ex.isConfirmed ? cnf.note : '',
        palletLabel,
      ]);
    });

    const summaryDataEndRow = summaryRows.length - 1;
    summaryRows.push([
      '합계',
      '',
      '예정 ' + stats.itemCount + '품목' + (stats.exceptionCount > 0 ? ' · 예외 ' + stats.exceptionCount + '건' : ''),
      stats.totalPlannedQty,
      stats.normalActualQty,
      stats.normalActualQty - stats.totalPlannedQty,
      stats.pct + '%',
      '대기 ' + stats.pendingDiscrepancyCount + ' / 확정 ' + stats.confirmedDiscrepancyCount,
      '',
      '',
      '',
      '',
      '총 ' + palletGroups.length + '개 팔레트',
    ]);

    const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
    if (summaryDataEndRow >= summaryDataStartRow) {
      forceColumnTextFormat(wsSummary, 1, summaryDataStartRow, summaryDataEndRow);
    }
    wsSummary['!cols'] = [
      { wch: 10 },
      { wch: 20 },
      { wch: 30 },
      { wch: 12 },
      { wch: 12 },
      { wch: 15 },
      { wch: 12 },
      { wch: 14 },
      { wch: 10 },
      { wch: 12 },
      { wch: 19 },
      { wch: 24 },
      { wch: 36 },
    ];

    // 2) 시트 2: 실입고상세
    const detailRows = [['No', '입고일', '구분', '바코드', '제품명', '수량', '팔레트 번호', '팔레트 타입', '업체 정보', '차수']];
    if (actuals.length === 0) {
      detailRows.push(['', '', '', '', '등록된 실입고 내역이 없습니다.', 0, '', '', batch.vendor, formatBatchLabel(batch)]);
    } else {
      actuals.forEach(function (r, idx) {
        detailRows.push([
          idx + 1,
          r.date || '',
          r.inboundType || '정상',
          String(r.barcode || ''),
          r.productName || '',
          Number(r.quantity) || 0,
          String(r.palletNumber || ''),
          r.palletType || '',
          r.vendor || '',
          formatBatchLabel(batch),
        ]);
      });
    }

    const wsDetail = XLSX.utils.aoa_to_sheet(detailRows);
    if (actuals.length > 0) {
      forceColumnTextFormat(wsDetail, 3, 1, actuals.length);
      forceColumnTextFormat(wsDetail, 6, 1, actuals.length);
    }
    wsDetail['!cols'] = [
      { wch: 6 },
      { wch: 12 },
      { wch: 8 },
      { wch: 20 },
      { wch: 30 },
      { wch: 10 },
      { wch: 15 },
      { wch: 12 },
      { wch: 16 },
      { wch: 24 },
    ];

    // 3) 시트 3: 팔레트별집계
    const palletRows = [['팔레트 번호', '팔레트 타입', '업체 정보', '품목 수', '입고 건수', '총 수량', '적재 품목 내역']];
    if (palletGroups.length === 0) {
      palletRows.push(['(내역 없음)', '', batch.vendor, 0, 0, 0, '등록된 실입고 내역이 없습니다.']);
    } else {
      palletGroups.forEach(function (g) {
        const itemsText = Array.from(g.products.entries())
          .sort(function (a, b) {
            return b[1] - a[1] || compareKo(a[0], b[0]);
          })
          .map(function (entry) {
            return entry[0] + ': ' + formatNumber(entry[1]) + '개';
          })
          .join(', ');

        palletRows.push([
          String(g.palletNumber),
          Array.from(g.types).join(', '),
          Array.from(g.vendors).join(', '),
          g.products.size,
          g.count,
          g.totalQty,
          itemsText,
        ]);
      });
      palletRows.push([
        '합계',
        '',
        '',
        '',
        actuals.length,
        stats.grandTotalActualQty,
        '총 ' + palletGroups.length + '개 팔레트',
      ]);
    }

    const wsPallet = XLSX.utils.aoa_to_sheet(palletRows);
    if (palletGroups.length > 0) {
      forceColumnTextFormat(wsPallet, 0, 1, palletGroups.length);
    }
    wsPallet['!cols'] = [
      { wch: 16 },
      { wch: 14 },
      { wch: 18 },
      { wch: 10 },
      { wch: 10 },
      { wch: 12 },
      { wch: 48 },
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, wsSummary, '입고현황요약');
    XLSX.utils.book_append_sheet(wb, wsDetail, '실입고상세');
    XLSX.utils.book_append_sheet(wb, wsPallet, '팔레트별집계');

    const defaultSubject = '[입고현황] ' + formatBatchLabel(batch);
    const summaryText = [
      '• 차수: ' + formatBatchLabel(batch),
      '• 상태: ' + stats.status + ' (진행률 ' + stats.pct + '%)',
      '• 수량: 실입고 ' + formatNumber(stats.totalActualQty) + '개 / 예정 ' + formatNumber(stats.totalPlannedQty) + '개',
      '• 품목: 완료 ' + stats.completedItemCount + ' / ' + stats.itemCount + '종' +
        (stats.exceptionCount > 0 ? ' (예외 ' + stats.exceptionCount + '건 · ' + formatNumber(exceptionTotalQty) + '개)' : ''),
      '• 팔레트: ' + formatNumber(palletGroups.length) + '개 · 실입고 건수 ' + formatNumber(stats.actualRecordCount) + '건',
      '• 추출일시: ' + exportedAt,
    ].join('\n');

    return {
      wb: wb,
      fileName: fileName,
      batch: batch,
      stats: stats,
      exportedAt: exportedAt,
      defaultSubject: defaultSubject,
      summaryText: summaryText,
      pendingCount: unsynced.pendingCount,
      failedCount: unsynced.failedCount,
      palletCount: palletGroups.length,
      exceptionTotalQty: exceptionTotalQty,
    };
  }

  function handlePrimaryBatchExport(batchId) {
    if (!batchId || !findBatchById(batchId)) {
      showToast('내보낼 입고 차수를 먼저 선택해 주세요.', 'error');
      return;
    }
    if (isMobileExportMode() && isAdmin()) {
      openExportEmailModal(batchId);
    } else {
      exportBatchToExcelFile(batchId);
    }
  }

  function exportBatchToExcelFile(batchId) {
    try {
      const bundle = buildBatchExportBundle(batchId);
      if (bundle.pendingCount > 0 || bundle.failedCount > 0) {
        const proceed = window.confirm(
          '현재 이 차수에 시트 미동기화 항목(저장 중 ' +
            bundle.pendingCount +
            '건, 실패 ' +
            bundle.failedCount +
            '건)이 있습니다.\n화면 기준 현재 데이터로 엑셀 파일을 저장할까요?'
        );
        if (!proceed) return;
      }

      XLSX.writeFile(bundle.wb, bundle.fileName);
      showToast('엑셀 파일을 저장했습니다: ' + bundle.fileName, 'success');
    } catch (err) {
      showToast('엑셀 저장 실패: ' + extractErrorMessage(err), 'error');
    }
  }

  function loadSavedExportEmail() {
    try {
      return (localStorage.getItem(STORAGE_KEY_EXPORT_EMAIL) || '').trim();
    } catch (e) {
      return '';
    }
  }

  function saveExportEmail(emailStr) {
    try {
      if (emailStr) localStorage.setItem(STORAGE_KEY_EXPORT_EMAIL, emailStr);
    } catch (e) {}
  }

  function openExportEmailModal(batchId) {
    if (!isAdmin()) {
      showToast('이메일 발송은 관리자만 사용할 수 있습니다.', 'error');
      return;
    }
    const batch = findBatchById(batchId);
    if (!batch) {
      showToast('내보낼 입고 차수를 먼저 선택해 주세요.', 'error');
      return;
    }

    const stats = computeBatchStats(batch);
    const unsynced = countUnsyncedForBatch(batchId);
    const fileName = buildBatchExportFileName(batch);

    state.exportEmailBatchId = batchId;
    updateExportButtonsForDevice();

    dom.exportEmailBatchTitle.textContent = formatBatchLabel(batch);
    dom.exportEmailBatchMeta.textContent =
      '입고 ' +
      formatNumber(stats.totalActualQty) +
      ' / 예정 ' +
      formatNumber(stats.totalPlannedQty) +
      '개 (' +
      stats.pct +
      '%) · 완료 ' +
      stats.completedItemCount +
      '/' +
      stats.itemCount +
      '품목' +
      (stats.exceptionCount > 0 ? ' · 예외 ' + stats.exceptionCount + '건' : '');
    dom.exportEmailFileName.textContent = '📎 ' + fileName;

    if (unsynced.pendingCount > 0 || unsynced.failedCount > 0) {
      dom.exportEmailUnsyncedWarn.hidden = false;
      dom.exportEmailUnsyncedWarn.textContent =
        '⚠️ 이 차수에 시트 미동기화 항목(저장 중 ' +
        unsynced.pendingCount +
        '건, 실패 ' +
        unsynced.failedCount +
        '건)이 있습니다. 현재 화면에 표시된 기준으로 엑셀이 생성됩니다.';
    } else {
      dom.exportEmailUnsyncedWarn.hidden = true;
      dom.exportEmailUnsyncedWarn.textContent = '';
    }

    dom.exportEmailTo.value = loadSavedExportEmail();
    dom.exportEmailSubject.value = '[입고현황] ' + formatBatchLabel(batch);
    dom.exportEmailMemo.value = '';

    dom.sendExportEmailBtn.disabled = false;
    dom.sendExportEmailBtn.textContent = '이메일 전송';
    dom.exportEmailDownloadBtn.disabled = false;
    dom.exportEmailModal.hidden = false;

    setTimeout(function () {
      if (!dom.exportEmailTo.value.trim()) {
        dom.exportEmailTo.focus();
      }
    }, 60);
  }

  function closeExportEmailModal() {
    if (state.isSendingExportEmail) return;
    state.exportEmailBatchId = null;
    dom.exportEmailModal.hidden = true;
  }

  async function handleSendExportEmailSubmit(e) {
    e.preventDefault();
    if (state.isSendingExportEmail) return;

    if (!state.apiUrl) {
      showToast('먼저 상단 ⚙ 버튼에서 Apps Script API 주소를 설정해 주세요.', 'error');
      openSettingsModal();
      return;
    }

    const batchId = state.exportEmailBatchId;
    if (!batchId || !findBatchById(batchId)) {
      showToast('선택된 입고 차수 정보를 찾을 수 없습니다.', 'error');
      closeExportEmailModal();
      return;
    }

    const rawTo = dom.exportEmailTo.value.trim();
    const recipients = rawTo
      .split(/[,;\s]+/)
      .map(function (addr) {
        return addr.trim();
      })
      .filter(Boolean);

    if (recipients.length === 0) {
      showToast('받는 사람 이메일 주소를 입력해 주세요.', 'error');
      dom.exportEmailTo.focus();
      return;
    }
    if (recipients.length > 10) {
      showToast('수신자는 한 번에 최대 10명까지 입력할 수 있습니다.', 'error');
      dom.exportEmailTo.focus();
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const invalidEmails = recipients.filter(function (addr) {
      return !emailRegex.test(addr);
    });
    if (invalidEmails.length > 0) {
      showToast('이메일 형식을 확인해 주세요: ' + invalidEmails.join(', '), 'error');
      dom.exportEmailTo.focus();
      return;
    }

    const subject = dom.exportEmailSubject.value.trim();
    if (!subject) {
      showToast('메일 제목을 입력해 주세요.', 'error');
      dom.exportEmailSubject.focus();
      return;
    }

    const normalizedTo = recipients.join(', ');
    saveExportEmail(normalizedTo);

    let bundle;
    let fileBase64;
    try {
      bundle = buildBatchExportBundle(batchId);
      fileBase64 = XLSX.write(bundle.wb, { bookType: 'xlsx', type: 'base64' });
    } catch (err) {
      showToast('엑셀 생성 실패: ' + extractErrorMessage(err), 'error');
      return;
    }

    const memo = dom.exportEmailMemo.value.trim();
    const bodyLines = [];
    if (memo) {
      bodyLines.push(memo);
      bodyLines.push('');
      bodyLines.push('----------------------------------------');
    }
    bodyLines.push('[입고 현황 요약]');
    bodyLines.push(bundle.summaryText);
    bodyLines.push('');
    bodyLines.push('첨부 파일: ' + bundle.fileName);
    bodyLines.push('(포함 시트: 입고현황요약 / 실입고상세 / 팔레트별집계)');

    state.isSendingExportEmail = true;
    dom.sendExportEmailBtn.disabled = true;
    dom.sendExportEmailBtn.textContent = '전송 중...';
    dom.exportEmailDownloadBtn.disabled = true;

    try {
      await fetchJsonPost(state.apiUrl, {
        action: 'sendBatchExcelEmail',
        to: normalizedTo,
        subject: subject,
        body: bodyLines.join('\n'),
        fileName: bundle.fileName,
        fileBase64: fileBase64,
      });

      state.isSendingExportEmail = false;
      closeExportEmailModal();
      showToast(
        '이메일을 전송했습니다 (' +
          (recipients.length === 1 ? recipients[0] : recipients[0] + ' 외 ' + (recipients.length - 1) + '명') +
          ')',
        'success'
      );
    } catch (err) {
      handleApiError(err, '이메일 전송 실패');
    } finally {
      state.isSendingExportEmail = false;
      dom.sendExportEmailBtn.disabled = false;
      dom.sendExportEmailBtn.textContent = '이메일 전송';
      dom.exportEmailDownloadBtn.disabled = false;
    }
  }

  /* ======================== PC 전용 엑셀 업로드 & 차수 관리 ======================== */
  function downloadSampleExcelTemplate() {
    if (typeof XLSX === 'undefined') {
      showToast('엑셀 라이브러리를 불러오는 중입니다. 잠시 후 다시 시도해 주세요.', 'error');
      return;
    }

    const today = state.today || getLocalKstToday();
    const sampleRows = [
      ['날짜', '바코드', '제품명', '수량', '입고업체명'],
      [today, '8801234567890', '프리미엄 생수 2L 6입', 120, '대한물류'],
      [today, '8809876543210', '유기농 주스 500ml 12입', 80, '대한물류'],
    ];

    const ws = XLSX.utils.aoa_to_sheet(sampleRows);
    ws['!cols'] = [{ wch: 13 }, { wch: 18 }, { wch: 26 }, { wch: 10 }, { wch: 16 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '입고리스트');
    XLSX.writeFile(wb, '입고리스트_템플릿_' + today + '.xlsx');
    showToast('표준 입고 엑셀 템플릿을 다운로드했습니다.', 'success');
  }

  function handleExcelFileSelected(file) {
    dom.uploadErrorBox.hidden = true;
    dom.uploadPreviewPanel.hidden = true;
    state.parsedUpload = null;

    if (typeof XLSX === 'undefined') {
      showUploadError('엑셀 파싱 라이브러리(SheetJS)를 불러오지 못했습니다. 네트워크 연결을 확인해 주세요.');
      return;
    }

    const reader = new FileReader();
    reader.onload = function (evt) {
      try {
        const data = new Uint8Array(evt.target.result);
        const wb = XLSX.read(data, { type: 'array', cellDates: false });
        const firstSheet = wb.Sheets[wb.SheetNames[0]];
        const matrix = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' });
        processParsedExcelMatrix(matrix, file.name);
      } catch (err) {
        showUploadError('엑셀 파일을 읽는 중 오류가 발생했습니다: ' + extractErrorMessage(err));
      }
    };
    reader.onerror = function () {
      showUploadError('파일을 읽을 수 없습니다.');
    };
    reader.readAsArrayBuffer(file);
  }

  function processParsedExcelMatrix(matrix, fileName) {
    if (!Array.isArray(matrix) || matrix.length < 2) {
      showUploadError('엑셀 파일에 데이터 행이 없습니다. 첫 줄 헤더와 1개 이상의 데이터 행이 필요합니다.');
      return;
    }

    const headerRow = matrix[0].map(function (h) {
      return String(h || '').trim().replace(/\s+/g, '').toLowerCase();
    });

    const findCol = function (candidates) {
      for (let i = 0; i < candidates.length; i++) {
        const idx = headerRow.indexOf(candidates[i].toLowerCase());
        if (idx !== -1) return idx;
      }
      return -1;
    };

    const colIdx = {
      date: findCol(['날짜', '입고날짜', '입고일', 'date']),
      barcode: findCol(['바코드', '바코드번호', '상품바코드', 'barcode']),
      productName: findCol(['제품명', '상품명', '품명', 'product', 'productname']),
      qty: findCol(['수량', '예정수량', '입고수량', 'qty', 'quantity']),
      vendor: findCol(['입고업체명', '업체명', '업체정보', '업체', '거래처', 'vendor']),
    };

    const missingCols = [];
    if (colIdx.date === -1) missingCols.push('날짜');
    if (colIdx.barcode === -1) missingCols.push('바코드');
    if (colIdx.productName === -1) missingCols.push('제품명');
    if (colIdx.qty === -1) missingCols.push('수량');
    if (colIdx.vendor === -1) missingCols.push('입고업체명');

    if (missingCols.length > 0) {
      showUploadError(
        '필수 열이 누락되었습니다: ' +
          missingCols.join(', ') +
          '\n필수 형식: [날짜, 바코드, 제품명, 수량, 입고업체명] (상단 샘플 엑셀을 참고하세요.)'
      );
      return;
    }

    const errors = [];
    const groupMap = new Map();
    let rawValidRows = 0;
    let mergedDuplicates = 0;

    for (let r = 1; r < matrix.length; r++) {
      const row = matrix[r];
      const rawDate = row[colIdx.date];
      const rawBarcode = row[colIdx.barcode];
      const rawProduct = row[colIdx.productName];
      const rawQty = row[colIdx.qty];
      const rawVendor = row[colIdx.vendor];

      // 완전 빈 행 무시
      if (
        String(rawDate || '').trim() === '' &&
        String(rawBarcode || '').trim() === '' &&
        String(rawProduct || '').trim() === '' &&
        String(rawQty || '').trim() === '' &&
        String(rawVendor || '').trim() === ''
      ) {
        continue;
      }

      const excelRowNo = r + 1;
      const dateStr = parseExcelDateValue(rawDate);
      const barcode = String(rawBarcode === null || rawBarcode === undefined ? '' : rawBarcode).trim();
      const productName = String(rawProduct === null || rawProduct === undefined ? '' : rawProduct).trim();
      const vendor = String(rawVendor === null || rawVendor === undefined ? '' : rawVendor).trim();
      const qtyNum = Number(String(rawQty || '').replace(/,/g, '').trim());

      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        errors.push(excelRowNo + '행: 날짜 형식 오류 (' + rawDate + ')');
        continue;
      }
      if (!barcode) {
        errors.push(excelRowNo + '행: 바코드 누락');
        continue;
      }
      if (!productName) {
        errors.push(excelRowNo + '행: 제품명 누락 (제품명은 필수 입력 항목입니다)');
        continue;
      }
      if (!vendor) {
        errors.push(excelRowNo + '행: 입고업체명 누락');
        continue;
      }
      if (!Number.isFinite(qtyNum) || qtyNum <= 0 || !Number.isInteger(qtyNum)) {
        errors.push(excelRowNo + '행: 수량은 1 이상의 정수여야 합니다 (' + rawQty + ')');
        continue;
      }

      rawValidRows += 1;
      const groupKey = dateStr + '||' + vendor;
      if (!groupMap.has(groupKey)) {
        groupMap.set(groupKey, { date: dateStr, vendor: vendor, barcodeMap: new Map() });
      }
      const group = groupMap.get(groupKey);
      const prev = group.barcodeMap.get(barcode);
      if (prev) {
        prev.plannedQty += qtyNum;
        mergedDuplicates += 1;
      } else {
        group.barcodeMap.set(barcode, {
          date: dateStr,
          vendor: vendor,
          barcode: barcode,
          productName: productName,
          plannedQty: qtyNum,
        });
      }
    }

    if (errors.length > 0) {
      const shown = errors.slice(0, 8).join('\n');
      const more = errors.length > 8 ? '\n...외 ' + (errors.length - 8) + '건 오류' : '';
      showUploadError('엑셀 데이터 검증 실패:\n' + shown + more);
      return;
    }

    if (rawValidRows === 0) {
      showUploadError('유효한 입고 데이터 행이 없습니다.');
      return;
    }

    // 기존 시트 기준 부여 예정 차수 계산
    const maxRoundByKey = new Map();
    state.batches.forEach(function (b) {
      const k = b.date + '||' + b.vendor;
      const prevMax = maxRoundByKey.get(k) || 0;
      if (b.roundNumber > prevMax) maxRoundByKey.set(k, b.roundNumber);
    });

    const mergedItems = [];
    const batchPreviews = [];

    groupMap.forEach(function (group, groupKey) {
      const nextRound = (maxRoundByKey.get(groupKey) || 0) + 1;
      const roundLabel = nextRound + '차';
      let groupQty = 0;

      group.barcodeMap.forEach(function (item) {
        mergedItems.push(Object.assign({ predictedRound: roundLabel }, item));
        groupQty += item.plannedQty;
      });

      batchPreviews.push({
        date: group.date,
        vendor: group.vendor,
        round: roundLabel,
        itemCount: group.barcodeMap.size,
        totalQty: groupQty,
      });
    });

    state.parsedUpload = {
      fileName: fileName,
      rawRows: rawValidRows,
      mergedDuplicates: mergedDuplicates,
      items: mergedItems,
      batchPreviews: batchPreviews,
    };

    renderUploadPreview();
  }

  function parseExcelDateValue(raw) {
    if (typeof raw === 'number' && typeof XLSX !== 'undefined' && XLSX.SSF) {
      const parsed = XLSX.SSF.parse_date_code(raw);
      if (parsed && parsed.y && parsed.m && parsed.d) {
        return (
          String(parsed.y).padStart(4, '0') +
          '-' +
          String(parsed.m).padStart(2, '0') +
          '-' +
          String(parsed.d).padStart(2, '0')
        );
      }
    }
    const str = String(raw || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    const norm = str.replace(/[./\s]/g, '-');
    const m = norm.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0');
    const m8 = str.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (m8) return m8[1] + '-' + m8[2] + '-' + m8[3];
    return str;
  }

  function showUploadError(msg) {
    dom.uploadErrorBox.textContent = msg;
    dom.uploadErrorBox.hidden = false;
    dom.uploadPreviewPanel.hidden = true;
  }

  function clearUploadPreview() {
    state.parsedUpload = null;
    dom.excelFileInput.value = '';
    dom.uploadErrorBox.hidden = true;
    dom.uploadPreviewPanel.hidden = true;
  }

  function renderUploadPreview() {
    const u = state.parsedUpload;
    if (!u) return;

    dom.uploadErrorBox.hidden = true;
    dom.uploadPreviewPanel.hidden = false;
    dom.uploadPreviewTitle.textContent = '업로드 미리보기 · ' + u.fileName;
    dom.uploadSummaryText.textContent =
      '원본 ' +
      formatNumber(u.rawRows) +
      '행 → 중복 ' +
      formatNumber(u.mergedDuplicates) +
      '건 병합 → 최종 ' +
      formatNumber(u.items.length) +
      '품목 (' +
      u.batchPreviews.length +
      '개 차수 생성 예정)';

    dom.uploadBatchPreviewChips.innerHTML = u.batchPreviews
      .map(function (b) {
        return (
          '<span class="badge badge-working">' +
          escapeHtml(b.date + ' · ' + b.vendor + ' · ' + b.round) +
          ' (' + b.itemCount + '품목 / ' + formatNumber(b.totalQty) + '개)</span>'
        );
      })
      .join('');

    dom.uploadPreviewTableBody.innerHTML = u.items
      .map(function (it) {
        return (
          '<tr>' +
          '<td>' + escapeHtml(it.date) + '</td>' +
          '<td>' + escapeHtml(it.vendor) + '</td>' +
          '<td><span class="badge badge-pallet">' + escapeHtml(it.predictedRound) + '</span></td>' +
          '<td><code>' + escapeHtml(it.barcode) + '</code></td>' +
          '<td>' + escapeHtml(it.productName) + '</td>' +
          '<td class="col-right"><strong>' + formatNumber(it.plannedQty) + '</strong></td>' +
          '</tr>'
        );
      })
      .join('');
  }

  async function handleConfirmPlanUpload() {
    if (!state.parsedUpload || state.isUploadingPlan) return;
    if (!state.apiUrl) {
      openSettingsModal();
      return;
    }

    state.isUploadingPlan = true;
    dom.confirmUploadBtn.disabled = true;
    dom.confirmUploadBtn.textContent = '업로드 중...';

    try {
      const payloadItems = state.parsedUpload.items.map(function (it) {
        return {
          date: it.date,
          vendor: it.vendor,
          barcode: it.barcode,
          productName: it.productName,
          plannedQty: it.plannedQty,
        };
      });

      const res = await fetchJsonPost(state.apiUrl, {
        action: 'uploadPlan',
        items: payloadItems,
      });

      if (res && res.appData) {
        applyServerData(res.appData);
      } else {
        await loadAppData(false);
      }

      const created = (res && res.createdBatches) || [];
      created.forEach(function (b) {
        state.openPlanBatchIds.add(b.batchId);
      });

      clearUploadPreview();
      renderPlanManagement();
      showToast(
        '입고 리스트 업로드 완료: ' +
          created
            .map(function (b) {
              return b.date + ' ' + b.vendor + ' ' + b.round;
            })
            .join(', '),
        'success'
      );
    } catch (err) {
      handleApiError(err, '업로드 실패');
    } finally {
      state.isUploadingPlan = false;
      dom.confirmUploadBtn.disabled = false;
      dom.confirmUploadBtn.textContent = '시트에 업로드 확정';
    }
  }

  function renderPlanManagement() {
    const statusFilter = dom.planStatusFilter.value;
    const query = dom.planSearchInput.value.trim().toLowerCase();

    const batchStatsList = state.batches
      .map(computeBatchStats)
      .filter(function (s) {
        if (statusFilter === 'active' && s.status === '완료') return false;
        if (statusFilter === 'done' && s.status !== '완료' && s.status !== '완료(불일치 대기)') return false;
        if (query) {
          const baseText = (s.batch.date + ' ' + s.batch.vendor + ' ' + s.batch.round).toLowerCase();
          const itemMatch = s.itemStats.some(function (st) {
            return (st.plan.barcode + ' ' + st.plan.productName).toLowerCase().indexOf(query) !== -1;
          });
          if (baseText.indexOf(query) === -1 && !itemMatch) return false;
        }
        return true;
      });

    dom.planManageSummary.textContent =
      '총 ' + formatNumber(batchStatsList.length) + '개 차수 (전체 ' + formatNumber(state.batches.length) + '개)';

    if (batchStatsList.length === 0) {
      dom.planBatchList.innerHTML =
        '<div class="empty-state">조건에 해당하는 입고 리스트가 없습니다.</div>';
      return;
    }

    dom.planBatchList.innerHTML = batchStatsList
      .map(function (s, idx) {
        const isOpen = state.openPlanBatchIds.has(s.batch.batchId) || (state.openPlanBatchIds.size === 0 && idx === 0);
        const statusClass =
          s.status === '완료'
            ? 'badge-done'
            : s.status === '완료(불일치 대기)'
              ? 'badge-warn-done'
              : s.status === '작업중'
                ? 'badge-working'
                : 'badge-vendor';
        const isActiveWork = s.batch.batchId === state.activeBatchId;

        const rowsHtml = s.itemStats
          .map(function (st) {
            let statusCell = '<span class="badge badge-pallet">잔여 ' + formatNumber(st.remainingQty) + '</span>';
            if (st.overQty > 0) statusCell = '<span class="badge badge-over">+' + formatNumber(st.overQty) + ' 과입고</span>';
            else if (st.isDone) statusCell = '<span class="badge badge-done">완료</span>';

            let discCell = '-';
            if (st.discrepancyType) {
              const confirmBtn =
                '<button type="button" class="row-action-btn" data-plan-action="confirm-discrepancy" data-batch-id="' +
                escapeHtml(s.batch.batchId) +
                '" data-discrepancy-key="' +
                escapeHtml(st.discrepancyKey) +
                '" data-discrepancy-type="' +
                escapeHtml(st.discrepancyType) +
                '" data-barcode="' +
                escapeHtml(st.plan.barcode) +
                '" data-product-name="' +
                escapeHtml(st.plan.productName) +
                '">' +
                (st.isConfirmed ? '재확정' : '확정') +
                '</button>';
              discCell =
                (st.isConfirmed
                  ? '<span class="badge badge-confirmed">확정 ' + formatNumber(st.confirmation.confirmedQty) + '개</span>'
                  : '<span class="badge badge-pending-confirm">확인 대기</span>') +
                ' ' +
                confirmBtn +
                formatDiscrepancyMetaHtml(st.confirmation);
            }

            return (
              '<tr>' +
              '<td><code>' + escapeHtml(st.plan.barcode) + '</code></td>' +
              '<td><strong>' + escapeHtml(st.plan.productName) + '</strong></td>' +
              '<td class="col-right">' + formatNumber(st.plan.plannedQty) + '</td>' +
              '<td class="col-right">' + formatNumber(st.receivedQty) + '</td>' +
              '<td>' + statusCell + '</td>' +
              '<td>' + discCell + '</td>' +
              '<td class="col-center">' +
              '<span class="row-actions">' +
              '<button type="button" class="row-action-btn" data-plan-action="edit-item" data-plan-key="' + escapeHtml(st.plan._planKey) + '">수정</button>' +
              '<button type="button" class="row-action-btn is-danger" data-plan-action="delete-item" data-plan-key="' + escapeHtml(st.plan._planKey) + '">삭제</button>' +
              '</span>' +
              '</td>' +
              '</tr>'
            );
          })
          .join('');

        let exceptionSectionHtml = '';
        if (s.exceptionItems.length > 0) {
          const exRowsHtml = s.exceptionItems
            .map(function (ex) {
              const r = ex.record;
              const confirmBtn =
                '<button type="button" class="row-action-btn" data-plan-action="confirm-discrepancy" data-batch-id="' +
                escapeHtml(s.batch.batchId) +
                '" data-discrepancy-key="' +
                escapeHtml(ex.discrepancyKey) +
                '" data-discrepancy-type="예외" data-barcode="' +
                escapeHtml(r.barcode || '') +
                '" data-product-name="' +
                escapeHtml(r.productName || '') +
                '" data-record-id="' +
                escapeHtml(r.recordId || '') +
                '">' +
                (ex.isConfirmed ? '재확정' : '확정') +
                '</button>';
              return (
                '<tr>' +
                '<td><code>' + escapeHtml(r.barcode || '-') + '</code></td>' +
                '<td><strong>' + escapeHtml(r.productName) + '</strong></td>' +
                '<td>' + escapeHtml(r.palletNumber || '-') + '</td>' +
                '<td class="col-right">' + formatNumber(r.quantity) + '</td>' +
                '<td>' +
                (ex.isConfirmed
                  ? '<span class="badge badge-confirmed">확정 ' + formatNumber(ex.confirmation.confirmedQty) + '개</span>'
                  : '<span class="badge badge-pending-confirm">확인 대기</span>') +
                ' ' +
                confirmBtn +
                formatDiscrepancyMetaHtml(ex.confirmation) +
                '</td>' +
                '</tr>'
              );
            })
            .join('');

          exceptionSectionHtml =
            '<div class="plan-exception-section">' +
            '<p class="plan-exception-title">예외 입고 (미등록 품목) · ' +
            s.exceptionItems.length +
            '건 (' +
            formatNumber(s.exceptionTotalQty) +
            '개)</p>' +
            '<div class="plan-table-wrap">' +
            '<table class="plan-table">' +
            '<thead><tr><th>바코드</th><th>제품명</th><th>팔레트</th><th class="col-right">원수량</th><th>불일치 확정</th></tr></thead>' +
            '<tbody>' + exRowsHtml + '</tbody>' +
            '</table>' +
            '</div>' +
            '</div>';
        }

        return (
          '<div class="plan-batch-card' + (isOpen ? ' is-open' : '') + '" data-batch-id="' + escapeHtml(s.batch.batchId) + '">' +
          '<div class="plan-batch-head" data-plan-action="toggle-batch" data-batch-id="' + escapeHtml(s.batch.batchId) + '">' +
          '<div class="plan-batch-head-left">' +
          '<div class="plan-batch-title-row">' +
          '<span class="plan-batch-title">' + escapeHtml(formatBatchLabel(s.batch)) + '</span>' +
          '<span class="badge ' + statusClass + '">' + escapeHtml(s.status) + '</span>' +
          (isActiveWork ? '<span class="badge badge-type">현재 작업중</span>' : '') +
          (s.exceptionCount > 0 ? '<span class="badge badge-exception">예외 ' + s.exceptionCount + '건(' + formatNumber(s.exceptionTotalQty) + '개)</span>' : '') +
          (s.pendingOverAndExCount > 0 ? '<span class="badge badge-pending-confirm">불일치 대기 ' + s.pendingOverAndExCount + '건</span>' : '') +
          '</div>' +
          '<div class="plan-batch-meta">' +
          '품목 ' + s.resolvedItemCount + '/' + s.itemCount + '종 · 정상입고 ' + formatNumber(s.normalActualQty) + ' / 예정 ' + formatNumber(s.totalPlannedQty) + '개 (' + s.pct + '%)' +
          (s.batch.createdAt ? ' · 등록 ' + escapeHtml(s.batch.createdAt) : '') +
          '</div>' +
          '</div>' +
          '<div class="plan-batch-head-right">' +
          '<button type="button" class="row-action-btn is-export" data-plan-action="export-excel" data-batch-id="' + escapeHtml(s.batch.batchId) + '">엑셀 저장</button>' +
          '<button type="button" class="row-action-btn" data-plan-action="export-email" data-batch-id="' + escapeHtml(s.batch.batchId) + '">이메일</button>' +
          '<button type="button" class="row-action-btn is-primary" data-plan-action="start-work" data-batch-id="' + escapeHtml(s.batch.batchId) + '">작업 시작</button>' +
          '<button type="button" class="row-action-btn is-danger" data-plan-action="delete-batch" data-batch-id="' + escapeHtml(s.batch.batchId) + '">차수 전체 삭제</button>' +
          '</div>' +
          '</div>' +
          '<div class="plan-batch-body">' +
          '<div class="plan-table-wrap">' +
          '<table class="plan-table">' +
          '<thead><tr><th>바코드</th><th>제품명</th><th class="col-right">예정수량</th><th class="col-right">실입고</th><th>상태</th><th>불일치 확정</th><th class="col-center">관리</th></tr></thead>' +
          '<tbody>' + rowsHtml + '</tbody>' +
          '</table>' +
          '</div>' +
          exceptionSectionHtml +
          '</div>' +
          '</div>'
        );
      })
      .join('');
  }

  function handlePlanBatchListClick(e) {
    const actionEl = e.target.closest('[data-plan-action]');
    if (!actionEl) return;

    const action = actionEl.dataset.planAction;

    if (action === 'toggle-batch') {
      if (e.target.closest('button')) return;
      const batchId = actionEl.dataset.batchId;
      if (state.openPlanBatchIds.has(batchId)) state.openPlanBatchIds.delete(batchId);
      else state.openPlanBatchIds.add(batchId);
      const card = actionEl.closest('.plan-batch-card');
      if (card) card.classList.toggle('is-open');
      return;
    }

    e.stopPropagation();

    if (action === 'start-work') {
      selectActiveBatch(actionEl.dataset.batchId, true);
      switchTab('inbound');
      return;
    }

    if (action === 'export-excel') {
      exportBatchToExcelFile(actionEl.dataset.batchId);
      return;
    }

    if (action === 'export-email') {
      openExportEmailModal(actionEl.dataset.batchId);
      return;
    }

    if (action === 'delete-batch') {
      openDeleteBatchModal(actionEl.dataset.batchId);
      return;
    }

    if (action === 'edit-item') {
      const item = findPlanItemByKey(actionEl.dataset.planKey);
      if (item) openEditPlanItemModal(item);
      return;
    }

    if (action === 'confirm-discrepancy') {
      openDiscrepancyConfirmModal({
        batchId: actionEl.dataset.batchId || '',
        discrepancyKey: actionEl.dataset.discrepancyKey || '',
        discrepancyType: actionEl.dataset.discrepancyType || '',
        barcode: actionEl.dataset.barcode || '',
        productName: actionEl.dataset.productName || '',
        recordId: actionEl.dataset.recordId || '',
      });
      return;
    }

    if (action === 'delete-item') {
      const item = findPlanItemByKey(actionEl.dataset.planKey);
      if (item) handleDeletePlanItem(item);
    }
  }

  function findPlanItemByKey(key) {
    return state.planItems.find(function (p) {
      return p._planKey === key;
    });
  }

  function openEditPlanItemModal(item) {
    state.editingPlanKey = item._planKey;
    dom.editPlanBarcode.value = item.barcode;
    dom.editPlanProductName.value = item.productName;
    dom.editPlanQty.value = String(item.plannedQty);
    dom.saveEditPlanItemBtn.disabled = false;
    dom.saveEditPlanItemBtn.textContent = '수정 저장';
    dom.editPlanItemModal.hidden = false;
  }

  function closeEditPlanItemModal() {
    state.editingPlanKey = null;
    dom.editPlanItemModal.hidden = true;
  }

  async function handleEditPlanItemSubmit(e) {
    e.preventDefault();
    if (state.isSavingPlanEdit) return;
    const item = findPlanItemByKey(state.editingPlanKey);
    if (!item) {
      closeEditPlanItemModal();
      return;
    }

    const barcode = dom.editPlanBarcode.value.trim();
    const productName = dom.editPlanProductName.value.trim();
    const plannedQty = parseInt(dom.editPlanQty.value, 10);

    if (!barcode || !productName || !Number.isInteger(plannedQty) || plannedQty < 1) {
      showToast('바코드, 제품명, 예정 수량(1 이상)을 올바르게 입력해 주세요.', 'error');
      return;
    }

    state.isSavingPlanEdit = true;
    dom.saveEditPlanItemBtn.disabled = true;
    dom.saveEditPlanItemBtn.textContent = '저장 중...';

    try {
      const res = await fetchJsonPost(state.apiUrl, {
        action: 'updatePlanItem',
        rowNumber: item.rowNumber || 0,
        original: {
          batchId: item.batchId,
          barcode: item.barcode,
          productName: item.productName,
          plannedQty: item.plannedQty,
        },
        updated: {
          barcode: barcode,
          productName: productName,
          plannedQty: plannedQty,
        },
      });
      if (res && res.appData) applyServerData(res.appData);
      closeEditPlanItemModal();
      showToast('입고 리스트 품목을 수정했습니다.', 'success');
    } catch (err) {
      handleApiError(err, '수정 실패');
    } finally {
      state.isSavingPlanEdit = false;
      dom.saveEditPlanItemBtn.disabled = false;
      dom.saveEditPlanItemBtn.textContent = '수정 저장';
    }
  }

  async function handleDeletePlanItem(item) {
    const received = getReceivedQtyForBarcode(item.batchId, item.barcode);
    const warnLine =
      received > 0 ? '\n\n⚠️ 주의: 이 품목은 이미 ' + formatNumber(received) + '개 실입고가 진행되었습니다.' : '';

    const ok = window.confirm(
      '입고 리스트에서 아래 품목을 삭제할까요?\n\n' +
        '• 바코드: ' + item.barcode + '\n' +
        '• 제품명: ' + item.productName + '\n' +
        '• 예정수량: ' + formatNumber(item.plannedQty) + '개' +
        warnLine
    );
    if (!ok) return;

    try {
      const res = await fetchJsonPost(state.apiUrl, {
        action: 'deletePlanItem',
        rowNumber: item.rowNumber || 0,
        original: {
          batchId: item.batchId,
          barcode: item.barcode,
          productName: item.productName,
          plannedQty: item.plannedQty,
        },
      });
      if (res && res.appData) applyServerData(res.appData);
      showToast('품목을 삭제했습니다.', 'success');
    } catch (err) {
      handleApiError(err, '삭제 실패');
    }
  }

  function openDeleteBatchModal(batchId) {
    const batch = findBatchById(batchId);
    if (!batch) return;
    const stats = computeBatchStats(batch);
    state.pendingDeleteBatchId = batchId;

    dom.deleteBatchInfoText.textContent =
      formatBatchLabel(batch) + ' (예정 ' + stats.itemCount + '품목 · ' + formatNumber(stats.totalPlannedQty) + '개) 차수를 삭제합니다.';

    if (stats.actualRecordCount > 0) {
      dom.deleteBatchWarningBox.hidden = false;
      dom.deleteBatchWarningBox.textContent =
        '⚠️ 이 차수에 이미 실입고 내역 ' +
        formatNumber(stats.actualRecordCount) +
        '건(총 ' +
        formatNumber(stats.totalActualQty) +
        '개)이 등록되어 있습니다.\n삭제 방식을 신중히 선택해 주세요.';
      dom.deletePlanOnlyBtn.textContent = '예정 리스트만 삭제 (실입고 보존)';
      dom.deletePlanAndActualBtn.hidden = false;
    } else {
      dom.deleteBatchWarningBox.hidden = true;
      dom.deletePlanOnlyBtn.textContent = '차수 전체 삭제';
      dom.deletePlanAndActualBtn.hidden = true;
    }

    dom.deletePlanOnlyBtn.disabled = false;
    dom.deletePlanAndActualBtn.disabled = false;
    dom.deleteBatchModal.hidden = false;
  }

  function closeDeleteBatchModal() {
    state.pendingDeleteBatchId = null;
    dom.deleteBatchModal.hidden = true;
  }

  async function executeDeletePlanBatch(deleteActualRecords) {
    const batchId = state.pendingDeleteBatchId;
    if (!batchId) return;

    if (deleteActualRecords) {
      const doubleCheck = window.confirm(
        '정말로 예정 리스트와 해당 차수의 실입고 내역까지 모두 영구 삭제할까요?'
      );
      if (!doubleCheck) return;
    }

    dom.deletePlanOnlyBtn.disabled = true;
    dom.deletePlanAndActualBtn.disabled = true;

    try {
      const res = await fetchJsonPost(state.apiUrl, {
        action: 'deletePlanBatch',
        batchId: batchId,
        deleteActualRecords: deleteActualRecords,
      });

      if (state.activeBatchId === batchId) {
        clearActiveBatch();
      }
      if (res && res.appData) {
        applyServerData(res.appData);
      }
      closeDeleteBatchModal();
      showToast(
        deleteActualRecords
          ? '차수 예정 리스트 및 실입고 내역을 모두 삭제했습니다.'
          : '차수 예정 리스트를 삭제했습니다.',
        'success'
      );
    } catch (err) {
      handleApiError(err, '차수 삭제 실패');
      dom.deletePlanOnlyBtn.disabled = false;
      dom.deletePlanAndActualBtn.disabled = false;
    }
  }

  /* ======================== 조회 차수(Scope) 관리 (최근·재고·이력 연동) ======================== */
  function getEffectiveCurrentBatchId() {
    if (state.activeBatchId && findBatchById(state.activeBatchId)) {
      return state.activeBatchId;
    }
    return state.batches.length > 0 ? state.batches[0].batchId : '';
  }

  function populateBatchScopeSelects() {
    const effectiveBatchId = getEffectiveCurrentBatchId();
    const effectiveBatch = effectiveBatchId ? findBatchById(effectiveBatchId) : null;
    const hasLegacy = state.records.some(function (r) {
      return !r.batchId;
    });

    const currentLabel = effectiveBatch
      ? (state.activeBatchId ? '현재 작업 차수: ' : '최신 차수: ') + formatBatchLabel(effectiveBatch)
      : '현재 작업 차수 (전체 표시)';

    const options = ['<option value="' + SCOPE_CURRENT + '">' + escapeHtml(currentLabel) + '</option>'];
    state.batches.forEach(function (b) {
      options.push(
        '<option value="' + escapeHtml(b.batchId) + '">' + escapeHtml(formatBatchLabel(b)) + '</option>'
      );
    });
    options.push('<option value="' + SCOPE_ALL + '">전체 차수 (누적 전체)</option>');
    if (hasLegacy) {
      options.push('<option value="' + SCOPE_LEGACY + '">기존 미분류 내역</option>');
    }
    const html = options.join('');

    [
      { el: dom.recentBatchScope, key: 'recent' },
      { el: dom.dashboardBatchScope, key: 'dashboard' },
      { el: dom.historyBatchScope, key: 'history' },
    ].forEach(function (pair) {
      const currentVal = state.scopes[pair.key] || SCOPE_CURRENT;
      pair.el.innerHTML = html;
      const validValues = Array.from(pair.el.options).map(function (o) {
        return o.value;
      });
      if (validValues.indexOf(currentVal) !== -1) {
        pair.el.value = currentVal;
      } else {
        state.scopes[pair.key] = SCOPE_CURRENT;
        pair.el.value = SCOPE_CURRENT;
      }
    });
  }

  function resolveScopedRecords(scopeValue) {
    if (scopeValue === SCOPE_ALL) return state.records;
    if (scopeValue === SCOPE_LEGACY) {
      return state.records.filter(function (r) {
        return !r.batchId;
      });
    }
    if (scopeValue === SCOPE_CURRENT) {
      const targetId = getEffectiveCurrentBatchId();
      if (!targetId) return state.records;
      return state.records.filter(function (r) {
        return r.batchId === targetId;
      });
    }
    return state.records.filter(function (r) {
      return r.batchId === scopeValue;
    });
  }

  /* ======================== 모바일 더블탭 · 핀치 확대 방지 ======================== */
  function bindZoomPrevention() {
    const prevent = function (e) {
      if (e.cancelable) e.preventDefault();
    };

    // 더블탭/더블클릭 확대 차단 (버튼 연타 클릭에는 영향 없음)
    document.addEventListener('dblclick', prevent, { passive: false });

    // iOS Safari 핀치 제스처 확대 차단
    document.addEventListener('gesturestart', prevent, { passive: false });
    document.addEventListener('gesturechange', prevent, { passive: false });
    document.addEventListener('gestureend', prevent, { passive: false });

    // 두 손가락 이상 멀티터치 핀치 확대 차단 (단일 손가락 스크롤/탭은 정상 허용)
    document.addEventListener(
      'touchmove',
      function (e) {
        if (e.touches && e.touches.length > 1 && e.cancelable) {
          e.preventDefault();
        }
      },
      { passive: false }
    );
  }

  /* ======================== 팔레트 번호 자동 갱신 (+1) ======================== */
  function getActiveBatchRecords() {
    if (!state.activeBatchId) return [];
    return getActualRecordsForBatch(state.activeBatchId);
  }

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

    if (targetPrefix === null) return 'PLT-001';

    const prefixLower = targetPrefix.toLowerCase();
    const suffixLower = targetSuffix.toLowerCase();
    let maxNum = 0;

    for (let i = 0; i < list.length; i++) {
      const pn = String(list[i].palletNumber || '').trim();
      const m = pn.match(/^(.*?)(\d+)([^\d]*)$/);
      if (!m) continue;
      if (m[1].toLowerCase() === prefixLower && m[3].toLowerCase() === suffixLower) {
        const num = parseInt(m[2], 10);
        if (Number.isFinite(num) && num > maxNum) maxNum = num;
        if (m[2].length > padWidth) padWidth = m[2].length;
      }
    }

    return targetPrefix + String(maxNum + 1).padStart(padWidth, '0') + targetSuffix;
  }

  function applyNextPalletNumber(showFeedback) {
    const nextNo = computeNextPalletNumber(getActiveBatchRecords());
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
        setSettingsStatus('연결 성공! (v' + (res.version || '1.0') + ' · ' + (res.today || '정상') + ')', 'ok');
      } else {
        setSettingsStatus('응답 형식이 올바르지 않습니다. Code.gs 최신 배포 여부를 확인해 주세요.', 'error');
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
    if (!state.authToken) {
      openLoginModal('');
      return;
    }
    loadAppData(true);
    if (syncQueue.failed.length > 0) retryFailedItems();
  }

  function setSettingsStatus(msg, kind) {
    dom.apiTestStatus.textContent = msg;
    dom.apiTestStatus.className = 'settings-status';
    if (kind === 'ok') dom.apiTestStatus.classList.add('is-ok');
    if (kind === 'error') dom.apiTestStatus.classList.add('is-error');
  }

  function normalizeApiUrl(raw) {
    const val = String(raw || '').trim();
    if (!val || !/^https:\/\/script\.google\.com\//i.test(val)) return '';
    return val;
  }

  async function fetchJsonGet(baseUrl, action) {
    const sep = baseUrl.indexOf('?') === -1 ? '?' : '&';
    const url = baseUrl + sep + 'action=' + encodeURIComponent(action) + '&_t=' + Date.now();
    const response = await fetch(url, { method: 'GET', redirect: 'follow', cache: 'no-store' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const text = await response.text();
    try {
      return JSON.parse(text);
    } catch (e) {
      throw new Error('JSON 응답이 아닙니다. Apps Script 최신 배포 및 권한을 확인하세요.');
    }
  }

  async function fetchJsonPost(baseUrl, payloadObj) {
    const bodyObj = Object.assign({}, payloadObj || {});
    if (bodyObj.token === undefined && state.authToken) {
      bodyObj.token = state.authToken;
    }
    const response = await fetch(baseUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(bodyObj),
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
      const err = new Error((data && data.error) || '시트 처리에 실패했습니다.');
      if (data && data.code) err.code = data.code;
      throw err;
    }
    return data;
  }

  /* ======================== 탭 전환 & 팔레트 타입 ======================== */
  function switchTab(tabName) {
    if (!dom.tabPanels[tabName]) return;
    if (tabName === 'plan' && !isAdmin()) {
      showToast('입고 리스트 관리는 관리자 전용 메뉴입니다.', 'error');
      return;
    }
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

    if (tabName === 'inbound' || tabName === 'recent') {
      renderInboundGateAndWork();
      renderRecentInbound();
    } else if (tabName === 'plan') {
      renderPlanManagement();
    } else if (tabName === 'dashboard') {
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
    return dom.palletType.value === '기타' ? dom.palletTypeCustom.value.trim() : dom.palletType.value;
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
    if (!rec._uid) rec._uid = rec.clientId || 'r_' + (++state.uidSeq);
    return rec;
  }

  async function loadAppData(showFeedback) {
    if (state.isSyncing || !state.apiUrl) return;
    if (!state.authToken) {
      openLoginModal('');
      return;
    }
    state.isSyncing = true;
    dom.refreshBtn.classList.add('is-spinning');

    try {
      const res = await fetchJsonPost(state.apiUrl, { action: 'getData' });
      applyServerData(res);
      if (showFeedback) showToast('시트 데이터를 최신으로 동기화했습니다.', 'success');
    } catch (err) {
      if (isAuthRejectedError(err)) {
        clearAuthSession(extractErrorMessage(err));
        showToast(extractErrorMessage(err), 'error');
      } else {
        dom.syncStatusText.textContent = '동기화 실패 · ⚙ 주소 확인';
        showToast('데이터 조회 실패: ' + extractErrorMessage(err), 'error');
      }
    } finally {
      state.isSyncing = false;
      dom.refreshBtn.classList.remove('is-spinning');
    }
  }

  function applyServerData(res) {
    if (!res) return;
    state.today = res.today || getLocalKstToday();

    if (res.user && res.user.role) {
      state.user = res.user;
      applyRoleUI();
    }

    const serverRecords = (Array.isArray(res.records) ? res.records : []).map(function (r) {
      return assignUid(Object.assign({ syncStatus: 'synced' }, r));
    });

    const unsyncedLocal = state.records.filter(function (r) {
      return r.syncStatus === 'pending' || r.syncStatus === 'failed';
    });

    state.records = unsyncedLocal.concat(serverRecords);
    state.planItems = (Array.isArray(res.planItems) ? res.planItems : []).map(function (p, idx) {
      return Object.assign({ _planKey: 'p_' + (p.rowNumber || idx) + '_' + p.barcode }, p);
    });
    state.batches = Array.isArray(res.batches) ? res.batches : [];
    state.discrepancies = Array.isArray(res.discrepancies) ? res.discrepancies : [];

    // 저장된 작업 차수가 삭제되었는지 검증 후 자동 복원/해제
    if (state.activeBatchId && !findBatchById(state.activeBatchId)) {
      clearActiveBatch();
    }

    rebuildLocalMeta();

    if (!dom.inboundDate.value) setTodayDate();
    if (state.activeBatchId && dom.autoPalletToggle.checked && !dom.palletNumber.value.trim()) {
      applyNextPalletNumber(false);
    }

    state.lastSyncedAt = res.updatedAt || getLocalTimeStr();
    updateQueueIndicators();
    renderAllViews();

    if (state.authToken && syncQueue.pending.length > 0 && !syncQueue.isFlushing) {
      flushSaveQueue();
    }
  }

  function renderAllViews() {
    populateAutocomplete();
    populateBatchScopeSelects();
    updateDashboardExportBtnState();
    renderInboundGateAndWork();
    renderRecentInbound();
    if (state.activeTab === 'plan') renderPlanManagement();
    if (state.activeTab === 'dashboard') renderDashboard();
    if (state.activeTab === 'history') renderHistory();
    if (!dom.planProgressModal.hidden) renderPlanProgressModal();
  }

  function handleFormSubmit(e) {
    e.preventDefault();

    if (!state.apiUrl) {
      showToast('먼저 상단 ⚙ 버튼에서 Apps Script API 주소를 설정해 주세요.', 'error');
      openSettingsModal();
      return;
    }

    const activeBatch = findBatchById(state.activeBatchId);
    if (!activeBatch) {
      showToast('입고 리스트(차수)를 먼저 선택해 주세요.', 'error');
      renderInboundGateAndWork();
      return;
    }

    const barcode = dom.barcodeInput.value.trim();
    if (!barcode) {
      showToast('바코드를 스캔하거나 입력해 주세요.', 'error');
      dom.barcodeInput.focus();
      return;
    }

    const matchedPlan = findMatchedPlanItem(activeBatch.batchId, barcode);
    let productName = '';
    let inboundType = '정상';

    if (matchedPlan) {
      productName = matchedPlan.productName;
      inboundType = '정상';
    } else {
      inboundType = '예외';
      productName = dom.exceptionProductName.value.trim();
      if (!productName) {
        showExceptionProductError();
        showToast('입고 리스트에 없는 바코드입니다. 예외 제품명을 입력해 주세요.', 'error');
        dom.exceptionProductName.focus();
        return;
      }
    }

    let palletNumber = dom.palletNumber.value.trim();
    if (!palletNumber && dom.autoPalletToggle.checked) {
      palletNumber = computeNextPalletNumber(getActiveBatchRecords());
      dom.palletNumber.value = palletNumber;
    }

    const selectedType = dom.palletType.value;
    const palletType = getResolvedPalletType();
    const quantity = parseInt(dom.quantity.value, 10);
    const date = dom.inboundDate.value || activeBatch.date || state.today;
    const vendor = activeBatch.vendor;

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

    // 안 B: 예외 품목 확인 팝업
    if (inboundType === '예외') {
      const allowException = window.confirm(
        '입고 리스트에 없는 예외 품목입니다.\n\n' +
          '• 바코드: ' + barcode + '\n' +
          '• 제품명: ' + productName + '\n' +
          '• 수량: ' + formatNumber(quantity) + '개\n\n' +
          '예외 입고로 등록할까요?'
      );
      if (!allowException) return;
    } else {
      // 안 B: 예정 수량 초과 입고 경고 확인 팝업
      const received = getReceivedQtyForBarcode(activeBatch.batchId, barcode);
      if (received + quantity > matchedPlan.plannedQty) {
        const overQty = received + quantity - matchedPlan.plannedQty;
        const allowOver = window.confirm(
          '예정 수량을 초과하여 입고됩니다.\n\n' +
            '• 제품명: ' + productName + '\n' +
            '• 예정: ' + formatNumber(matchedPlan.plannedQty) + '개 / 기입고: ' + formatNumber(received) + '개\n' +
            '• 이번 입고: ' + formatNumber(quantity) + '개 (총 +' + formatNumber(overQty) + '개 초과)\n\n' +
            '초과 입고로 등록할까요?'
        );
        if (!allowOver) return;
      }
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
      barcode: barcode,
      batchId: activeBatch.batchId,
      inboundType: inboundType,
    };

    const localRecord = assignUid(Object.assign({ syncStatus: 'pending' }, payload));
    state.records.unshift(localRecord);
    addRecordToMeta(localRecord);
    renderAllViews();

    playBeep();
    showToast(
      (inboundType === '예외' ? '[예외] ' : '') +
        '등록 접수: ' +
        payload.productName +
        ' (' +
        formatNumber(payload.quantity) +
        '개 · ' +
        payload.palletNumber +
        ')',
      'success'
    );

    resetInboundForm({
      keepPalletType: dom.keepPalletType.checked,
      keepQuantity: dom.keepQuantity.checked,
      isManualReset: false,
    });
    lockProductKeyboard();
    dom.barcodeInput.focus();

    syncQueue.pending.push(payload);
    persistSyncQueue();
    updateQueueIndicators();
    flushSaveQueue();
  }

  async function flushSaveQueue() {
    if (syncQueue.isFlushing || syncQueue.pending.length === 0 || !state.apiUrl || !state.authToken) return;

    const batch = syncQueue.pending.splice(0, syncQueue.pending.length);
    syncQueue.inFlight = batch;
    syncQueue.isFlushing = true;
    persistSyncQueue();
    updateQueueIndicators();

    try {
      const res = await fetchJsonPost(state.apiUrl, { action: 'addBatch', records: batch });
      applySavedBatchMetadata(batch, res && res.records);
      syncQueue.inFlight = [];
      syncQueue.isFlushing = false;
      persistSyncQueue();
      state.lastSyncedAt = (res && res.updatedAt) || getLocalTimeStr();
      updateQueueIndicators();
      renderAllViews();
      flushSaveQueue();
    } catch (err) {
      markBatchStatus(batch, 'failed');
      syncQueue.failed = syncQueue.failed.concat(batch);
      syncQueue.inFlight = [];
      syncQueue.isFlushing = false;
      persistSyncQueue();
      updateQueueIndicators();
      renderRecentInbound();
      handleApiError(err, '시트 저장 실패');
    }
  }

  function applySavedBatchMetadata(batch, savedRecords) {
    const savedByClientId = new Map();
    if (Array.isArray(savedRecords)) {
      savedRecords.forEach(function (sr) {
        if (sr && sr.clientId) savedByClientId.set(sr.clientId, sr);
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
        const sr = savedByClientId.get(r.clientId);
        if (sr) {
          if (sr.rowNumber) r.rowNumber = sr.rowNumber;
          if (sr.recordId) r.recordId = sr.recordId;
          if (sr.inboundType) r.inboundType = sr.inboundType;
          if (sr.createdBy !== undefined) r.createdBy = sr.createdBy;
          if (sr.createdAt !== undefined) r.createdAt = sr.createdAt;
          if (sr.updatedBy !== undefined) r.updatedBy = sr.updatedBy;
          if (sr.updatedAt !== undefined) r.updatedAt = sr.updatedAt;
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
    if (!state.authToken) {
      openLoginModal('');
      return;
    }
    const toRetry = syncQueue.failed.splice(0, syncQueue.failed.length);
    markBatchStatus(toRetry, 'pending');
    syncQueue.pending = syncQueue.pending.concat(toRetry);
    persistSyncQueue();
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
      if (r.clientId && idSet.has(r.clientId)) r.syncStatus = status;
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

  function resetInboundForm(options) {
    const opts = options || {};
    const isManualReset = !!opts.isManualReset;
    const keepPalletType = isManualReset ? false : !!opts.keepPalletType;
    const keepQuantity = isManualReset ? false : !!opts.keepQuantity;

    const savedPallet = dom.palletNumber.value;
    const savedType = dom.palletType.value;
    const savedTypeCustom = dom.palletTypeCustom.value;
    const rawQtyStr = String(dom.quantity.value || '').trim();
    const parsedQty = /^\d+$/.test(rawQtyStr) ? parseInt(rawQtyStr, 10) : NaN;
    const savedQty = Number.isInteger(parsedQty) && parsedQty >= 1 ? String(parsedQty) : '1';
    const activeBatch = findBatchById(state.activeBatchId);

    dom.barcodeInput.value = '';
    dom.exceptionProductName.value = '';
    clearExceptionProductError();
    clearCustomTypeError();

    // 1. 팔레트 번호: '자동(+1)' 체크 여부로만 독립 제어 (현재 차수 기준)
    if (dom.autoPalletToggle.checked) {
      dom.palletNumber.value = computeNextPalletNumber(getActiveBatchRecords());
    } else if (isManualReset) {
      dom.palletNumber.value = '';
    } else {
      dom.palletNumber.value = savedPallet;
    }

    // 2. 팔레트 타입: '팔레트 타입 유지' 토글로 독립 제어 (수동 초기화 시 기본값 N11)
    if (keepPalletType) {
      dom.palletType.value = savedType;
      dom.palletTypeCustom.value = savedTypeCustom;
    } else {
      dom.palletType.value = 'N11';
      dom.palletTypeCustom.value = '';
    }

    // 3. 수량: '수량 유지' 토글로 독립 제어 (수동 초기화 시 '1')
    dom.quantity.value = keepQuantity ? savedQty : '1';

    if (activeBatch) {
      dom.vendor.value = activeBatch.vendor;
      if (isManualReset || !dom.inboundDate.value) {
        dom.inboundDate.value = activeBatch.date || state.today;
      }
    }

    syncPalletTypeUI(false);
    updateBarcodeMatchUI();
  }

  /* ======================== 실입고 내역 수정 · 삭제 ======================== */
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
    const record = findRecordByUid(btn.dataset.uid);
    if (!record) return;

    if (record.syncStatus === 'pending') {
      showToast('시트에 저장 중인 항목입니다. 잠시 후 다시 시도해 주세요.', 'info');
      return;
    }

    if (action === 'edit') openEditModal(record);
    else if (action === 'delete') handleDeleteRecord(record);
  }

  function updateEditBarcodeTypeHint(record) {
    if (!dom.editBarcodeTypeHint) return;
    if (!record || !record.batchId || !findBatchById(record.batchId)) {
      dom.editBarcodeTypeHint.hidden = true;
      dom.editBarcodeTypeHint.textContent = '';
      return;
    }
    const bc = dom.editBarcode.value.trim();
    const matched = findMatchedPlanItem(record.batchId, bc);
    dom.editBarcodeTypeHint.hidden = false;
    if (matched) {
      dom.editBarcodeTypeHint.className = 'edit-type-hint is-normal';
      dom.editBarcodeTypeHint.textContent = '구분 판별: 정상 (예정 품목 일치 · ' + matched.productName + ')';
    } else {
      dom.editBarcodeTypeHint.className = 'edit-type-hint is-exception';
      dom.editBarcodeTypeHint.textContent = '구분 판별: 예외 (해당 차수 입고 리스트에 없는 바코드)';
    }
  }

  function openEditModal(record) {
    state.editingUid = record._uid;
    dom.editBarcode.value = record.barcode || '';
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
    updateEditBarcodeTypeHint(record);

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

    const barcode = dom.editBarcode.value.trim();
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

    const prevInboundType = record.inboundType || '정상';
    let nextInboundType = prevInboundType;
    if (record.batchId && findBatchById(record.batchId)) {
      nextInboundType = findMatchedPlanItem(record.batchId, barcode) ? '정상' : '예외';
    }

    const updated = {
      productName: productName,
      quantity: quantity,
      date: date,
      palletNumber: palletNumber,
      palletType: palletType,
      vendor: vendor,
      barcode: barcode,
      batchId: record.batchId || '',
      inboundType: nextInboundType,
    };

    if (record.syncStatus === 'failed') {
      Object.assign(record, updated);
      const failedItem = syncQueue.failed.find(function (f) {
        return f.clientId === record.clientId;
      });
      if (failedItem) Object.assign(failedItem, updated);
      persistSyncQueue();
      rebuildLocalMeta();
      renderAllViews();
      closeEditModal();
      showToast('대기 항목을 수정했습니다.', 'success');
      return;
    }

    state.isSavingEdit = true;
    dom.saveEditBtn.disabled = true;
    dom.saveEditBtn.textContent = '저장 중...';

    try {
      const res = await fetchJsonPost(state.apiUrl, {
        action: 'update',
        recordId: record.recordId || '',
        rowNumber: record.rowNumber || 0,
        original: snapshotRecord(record),
        updated: updated,
      });

      const serverRec = res && res.record ? res.record : updated;
      Object.assign(record, serverRec);
      if (res && res.rowNumber) record.rowNumber = res.rowNumber;
      record.syncStatus = 'synced';
      state.lastSyncedAt = (res && res.updatedAt) || getLocalTimeStr();

      rebuildLocalMeta();
      updateQueueIndicators();
      renderAllViews();
      closeEditModal();
      const changedNote =
        prevInboundType !== record.inboundType
          ? ' (구분 재판별: ' + prevInboundType + ' → ' + record.inboundType + ')'
          : '';
      showToast('입고 내역을 수정했습니다.' + changedNote, 'success');
    } catch (err) {
      handleApiError(err, '수정 실패');
    } finally {
      state.isSavingEdit = false;
      dom.saveEditBtn.disabled = false;
      dom.saveEditBtn.textContent = '수정 저장';
    }
  }

  async function handleDeleteRecord(record) {
    const ok = window.confirm(
      '아래 입고 내역을 삭제할까요?\n\n' +
        '• 제품명: ' + record.productName + '\n' +
        (record.barcode ? '• 바코드: ' + record.barcode + '\n' : '') +
        '• 팔레트: ' + record.palletNumber + ' (' + (record.palletType || '-') + ')\n' +
        '• 수량: ' + formatNumber(record.quantity) + '개\n' +
        '• 업체: ' + record.vendor
    );
    if (!ok) return;

    if (record.syncStatus === 'failed') {
      syncQueue.failed = syncQueue.failed.filter(function (f) {
        return f.clientId !== record.clientId;
      });
      state.records = state.records.filter(function (r) {
        return r._uid !== record._uid;
      });
      persistSyncQueue();
      rebuildLocalMeta();
      updateQueueIndicators();
      renderAllViews();
      showToast('실패 대기 항목을 삭제했습니다.', 'success');
      return;
    }

    try {
      const res = await fetchJsonPost(state.apiUrl, {
        action: 'delete',
        recordId: record.recordId || '',
        rowNumber: record.rowNumber || 0,
        original: snapshotRecord(record),
      });

      const deletedRow = (res && res.deletedRow) || record.rowNumber || 0;
      state.records = state.records.filter(function (r) {
        return r._uid !== record._uid;
      });
      if (deletedRow > 0) {
        state.records.forEach(function (r) {
          if (r.rowNumber && r.rowNumber > deletedRow) r.rowNumber -= 1;
        });
      }

      state.lastSyncedAt = (res && res.updatedAt) || getLocalTimeStr();
      rebuildLocalMeta();
      updateQueueIndicators();
      renderAllViews();
      showToast('입고 내역을 삭제했습니다. (삭제기록 보관)', 'success');
    } catch (err) {
      handleApiError(err, '삭제 실패');
    }
  }

  function snapshotRecord(r) {
    return {
      recordId: r.recordId || '',
      productName: r.productName || '',
      quantity: Number(r.quantity) || 0,
      date: r.date || '',
      palletNumber: r.palletNumber || '',
      palletType: r.palletType || '',
      vendor: r.vendor || '',
      barcode: r.barcode || '',
      batchId: r.batchId || '',
      inboundType: r.inboundType || '정상',
    };
  }

  /* ======================== 최근 입고 차수 실입고 전체 삭제 ======================== */
  function resolveDeletableRecentBatchId() {
    const scopeVal = state.scopes.recent || SCOPE_CURRENT;
    if (scopeVal === SCOPE_ALL || scopeVal === SCOPE_LEGACY) return '';
    if (scopeVal === SCOPE_CURRENT) {
      if (state.activeBatchId && findBatchById(state.activeBatchId)) {
        return state.activeBatchId;
      }
      return '';
    }
    return findBatchById(scopeVal) ? scopeVal : '';
  }

  function getBatchActualRecords(batchId) {
    if (!batchId) return [];
    return state.records.filter(function (r) {
      return r.batchId === batchId;
    });
  }

  function countInFlightOrPendingForBatch(batchId) {
    if (!batchId) return 0;
    let count = 0;
    syncQueue.pending.forEach(function (item) {
      if (item.batchId === batchId) count += 1;
    });
    syncQueue.inFlight.forEach(function (item) {
      if (item.batchId === batchId) count += 1;
    });
    return count;
  }

  function updateClearRecentBatchBtnState() {
    if (!dom.clearRecentBatchBtn) return;
    const targetBatchId = resolveDeletableRecentBatchId();
    const targetRecords = targetBatchId ? getBatchActualRecords(targetBatchId) : [];
    const canDeleteAll = Boolean(targetBatchId && targetRecords.length > 0 && !state.isDeletingBatchActuals);

    dom.clearRecentBatchBtn.disabled = !canDeleteAll;
    if (!targetBatchId) {
      dom.clearRecentBatchBtn.title = '특정 차수를 선택해야 전체 삭제할 수 있습니다.';
    } else if (targetRecords.length === 0) {
      dom.clearRecentBatchBtn.title = '선택된 차수에 삭제할 입고 내역이 없습니다.';
    } else {
      dom.clearRecentBatchBtn.title =
        '선택된 차수의 입력된 입고 내역 ' + formatNumber(targetRecords.length) + '건을 전체 삭제합니다.';
    }
  }

  function openDeleteBatchActualsModal() {
    if (!isAdmin()) {
      showToast('차수 내역 전체 삭제는 관리자만 사용할 수 있습니다.', 'error');
      return;
    }
    const targetBatchId = resolveDeletableRecentBatchId();
    if (!targetBatchId) {
      showToast('특정 차수를 선택해야 전체 삭제할 수 있습니다.', 'error');
      return;
    }

    const batch = findBatchById(targetBatchId);
    if (!batch) {
      showToast('선택된 차수 정보를 찾을 수 없습니다.', 'error');
      return;
    }

    const batchRecords = getBatchActualRecords(targetBatchId);
    if (batchRecords.length === 0) {
      showToast('선택된 차수에 삭제할 입고 내역이 없습니다.', 'info');
      return;
    }

    const inFlightCount = countInFlightOrPendingForBatch(targetBatchId);
    if (inFlightCount > 0) {
      showToast(
        '시트에 저장 중인 항목(' + formatNumber(inFlightCount) + '건)이 완료된 후 다시 시도해 주세요.',
        'error'
      );
      return;
    }

    const totalQty = batchRecords.reduce(function (sum, r) {
      return sum + (Number(r.quantity) || 0);
    }, 0);
    const palletSet = new Set();
    let failedCount = 0;
    batchRecords.forEach(function (r) {
      if (r.palletNumber) palletSet.add(r.palletNumber);
      if (r.syncStatus === 'failed') failedCount += 1;
    });
    const syncedCount = batchRecords.length - failedCount;

    state.pendingDeleteActualsBatchId = targetBatchId;
    dom.deleteBatchActualsInfoText.textContent =
      formatBatchLabel(batch) + ' 차수에 입력된 실입고 내역을 전체 삭제합니다.';

    let warningText =
      '⚠️ 삭제 대상: 총 ' +
      formatNumber(batchRecords.length) +
      '건 · 합계 ' +
      formatNumber(totalQty) +
      '개 · 팔레트 ' +
      formatNumber(palletSet.size) +
      '개';
    if (failedCount > 0) {
      warningText +=
        '\n(시트 저장 완료 ' +
        formatNumber(syncedCount) +
        '건 + 저장 실패 대기 ' +
        formatNumber(failedCount) +
        '건)';
    }
    warningText +=
      '\n\n삭제된 입고 내역은 복구할 수 없으며, 시트(입고내역)에서 즉시 영구 삭제됩니다.';
    dom.deleteBatchActualsWarningBox.textContent = warningText;

    dom.confirmDeleteBatchActualsBtn.disabled = false;
    dom.confirmDeleteBatchActualsBtn.textContent = '해당 차수 입력 내역 전체 삭제';
    dom.cancelDeleteBatchActualsBtn.disabled = false;
    dom.closeDeleteBatchActualsBtn.disabled = false;
    dom.deleteBatchActualsModal.hidden = false;
  }

  function closeDeleteBatchActualsModal() {
    if (state.isDeletingBatchActuals) return;
    state.pendingDeleteActualsBatchId = null;
    dom.deleteBatchActualsModal.hidden = true;
  }

  async function executeDeleteBatchActuals() {
    if (state.isDeletingBatchActuals) return;
    const batchId = state.pendingDeleteActualsBatchId;
    if (!batchId) return;

    const batch = findBatchById(batchId);
    const batchRecords = getBatchActualRecords(batchId);
    if (!batch || batchRecords.length === 0) {
      closeDeleteBatchActualsModal();
      showToast('삭제할 입고 내역이 없습니다.', 'info');
      return;
    }

    const inFlightCount = countInFlightOrPendingForBatch(batchId);
    if (inFlightCount > 0) {
      showToast(
        '시트에 저장 중인 항목(' + formatNumber(inFlightCount) + '건)이 완료된 후 다시 시도해 주세요.',
        'error'
      );
      return;
    }

    const totalQty = batchRecords.reduce(function (sum, r) {
      return sum + (Number(r.quantity) || 0);
    }, 0);
    const syncedCount = batchRecords.filter(function (r) {
      return r.syncStatus !== 'failed';
    }).length;
    const failedCount = batchRecords.length - syncedCount;

    const doubleCheck = window.confirm(
      '[' +
        formatBatchLabel(batch) +
        ']\n\n' +
        '입력된 실입고 내역 ' +
        formatNumber(batchRecords.length) +
        '건(총 ' +
        formatNumber(totalQty) +
        '개)을 정말로 모두 영구 삭제할까요?\n' +
        '이 작업은 되돌릴 수 없습니다.'
    );
    if (!doubleCheck) return;

    if (syncedCount === 0) {
      syncQueue.failed = syncQueue.failed.filter(function (f) {
        return f.batchId !== batchId;
      });
      state.records = state.records.filter(function (r) {
        return !(r.batchId === batchId && r.syncStatus === 'failed');
      });
      persistSyncQueue();
      rebuildLocalMeta();
      if (batchId === state.activeBatchId && dom.autoPalletToggle.checked) {
        applyNextPalletNumber(false);
      }
      updateQueueIndicators();
      renderAllViews();
      closeDeleteBatchActualsModal();
      showToast('해당 차수의 저장 실패 대기 항목 ' + formatNumber(failedCount) + '건을 모두 삭제했습니다.', 'success');
      return;
    }

    if (!state.apiUrl) {
      openSettingsModal();
      return;
    }

    state.isDeletingBatchActuals = true;
    dom.confirmDeleteBatchActualsBtn.disabled = true;
    dom.confirmDeleteBatchActualsBtn.textContent = '삭제 중...';
    dom.cancelDeleteBatchActualsBtn.disabled = true;
    dom.closeDeleteBatchActualsBtn.disabled = true;
    updateClearRecentBatchBtnState();

    try {
      const res = await fetchJsonPost(state.apiUrl, {
        action: 'deleteBatchActualRecords',
        batchId: batchId,
      });

      syncQueue.failed = syncQueue.failed.filter(function (f) {
        return f.batchId !== batchId;
      });
      state.records = state.records.filter(function (r) {
        return !(r.batchId === batchId && r.syncStatus === 'failed');
      });
      persistSyncQueue();

      if (res && res.appData) {
        applyServerData(res.appData);
      } else {
        state.records = state.records.filter(function (r) {
          return r.batchId !== batchId;
        });
        rebuildLocalMeta();
        updateQueueIndicators();
        renderAllViews();
      }
      if (batchId === state.activeBatchId && dom.autoPalletToggle.checked) {
        applyNextPalletNumber(false);
      }

      const deletedServerRows = res && typeof res.deletedActualRows === 'number' ? res.deletedActualRows : syncedCount;
      const totalDeleted = deletedServerRows + failedCount;

      state.isDeletingBatchActuals = false;
      closeDeleteBatchActualsModal();
      showToast('차수 실입고 내역 ' + formatNumber(totalDeleted) + '건을 전체 삭제했습니다.', 'success');
    } catch (err) {
      handleApiError(err, '차수 내역 전체 삭제 실패');
    } finally {
      state.isDeletingBatchActuals = false;
      dom.confirmDeleteBatchActualsBtn.disabled = false;
      dom.confirmDeleteBatchActualsBtn.textContent = '해당 차수 입력 내역 전체 삭제';
      dom.cancelDeleteBatchActualsBtn.disabled = false;
      dom.closeDeleteBatchActualsBtn.disabled = false;
      updateClearRecentBatchBtnState();
    }
  }

  /* ======================== 자동완성 & 최근 입고 ======================== */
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

  function populateAutocomplete() {
    fillDatalist(dom.productSuggestions, state.meta.products);
    fillDatalist(dom.palletSuggestions, state.meta.pallets);
    fillDatalist(dom.vendorSuggestions, state.meta.vendors);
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
    if (prev && items.indexOf(prev) !== -1) selectEl.value = prev;
  }

  function renderRecentInbound() {
    const scoped = resolveScopedRecords(state.scopes.recent);
    const totalQty = scoped.reduce(function (sum, r) {
      return sum + (Number(r.quantity) || 0);
    }, 0);

    dom.recentTodaySummary.textContent =
      '조회 차수 ' + formatNumber(scoped.length) + '건 · 합계 ' + formatNumber(totalQty) + '개';

    updateClearRecentBatchBtnState();

    if (syncQueue.failed.length > 0) {
      dom.failedSyncBar.hidden = false;
      dom.failedSyncText.textContent = '시트 저장 실패 ' + syncQueue.failed.length + '건이 있습니다.';
    } else {
      dom.failedSyncBar.hidden = true;
    }

    const recent = scoped.slice(0, 40);
    if (recent.length === 0) {
      dom.recentInboundList.innerHTML = '<div class="empty-state">선택된 차수에 등록된 입고 내역이 없습니다.</div>';
      return;
    }

    dom.recentInboundList.innerHTML = recent.map(buildRecordCardHtml).join('');
  }

  /* ======================== 재고 현황 대시보드 (차수 범위 연동) ======================== */
  function renderDashboard() {
    updateDashboardExportBtnState();
    const scopedRecords = resolveScopedRecords(state.scopes.dashboard);

    // 선택된 차수 기준으로 필터 드롭다운 동적 구성
    const pSet = new Set();
    const vSet = new Set();
    const tSet = new Set();
    scopedRecords.forEach(function (r) {
      if (r.palletNumber) pSet.add(r.palletNumber);
      if (r.vendor) vSet.add(r.vendor);
      if (r.palletType) tSet.add(r.palletType);
    });
    fillSelectPreserve(dom.filterPallet, Array.from(pSet).sort(compareKo), '전체 팔레트');
    fillSelectPreserve(dom.filterVendor, Array.from(vSet).sort(compareKo), '전체 업체');
    fillSelectPreserve(dom.filterPalletType, Array.from(tSet).sort(compareKo), '전체 타입');

    const palletFilter = dom.filterPallet.value;
    const vendorFilter = dom.filterVendor.value;
    const typeFilter = dom.filterPalletType.value;

    const filtered = scopedRecords.filter(function (r) {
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
      dom.dashboardList.innerHTML = '<div class="empty-state">선택된 차수/조건에 해당하는 재고 내역이 없습니다.</div>';
      return;
    }

    if (state.groupMode === 'pallet') renderGroupedByPallet(filtered);
    else if (state.groupMode === 'product') renderGroupedByProduct(filtered);
    else renderGroupedByVendor(filtered);
  }

  function renderGroupedByPallet(records) {
    const map = new Map();
    records.forEach(function (r) {
      const key = r.palletNumber || '(팔레트 미지정)';
      if (!map.has(key)) {
        map.set(key, { key: key, totalQty: 0, count: 0, types: new Set(), vendors: new Set(), products: new Map(), entries: [] });
      }
      const g = map.get(key);
      const qty = Number(r.quantity) || 0;
      g.totalQty += qty;
      g.count += 1;
      if (r.palletType) g.types.add(r.palletType);
      if (r.vendor) g.vendors.add(r.vendor);
      const pKey = r.productName || '(제품명 없음)';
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
      const key = r.productName || '(제품명 없음)';
      if (!map.has(key)) {
        map.set(key, { key: key, totalQty: 0, count: 0, pallets: new Map(), entries: [] });
      }
      const g = map.get(key);
      const qty = Number(r.quantity) || 0;
      g.totalQty += qty;
      g.count += 1;
      const locKey = (r.palletNumber || '미지정') + '||' + (r.palletType || '') + '||' + (r.vendor || '');
      if (!g.pallets.has(locKey)) {
        g.pallets.set(locKey, { palletNumber: r.palletNumber || '미지정', palletType: r.palletType || '', vendor: r.vendor || '', qty: 0 });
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
      const pKey = r.productName || '(제품명 없음)';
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
        const exBadge = r.inboundType === '예외' ? ' <span class="badge badge-exception">예외</span>' : '';
        return (
          '<div class="detail-row">' +
          '<div class="detail-main">' +
          '<strong>' + escapeHtml(r.productName) + '</strong>' + exBadge +
          '<span class="detail-sub">' +
          escapeHtml(r.date || '-') +
          (r.barcode ? ' · ' + escapeHtml(r.barcode) : '') +
          ' · ' + escapeHtml(r.palletNumber || '-') +
          (r.palletType ? '(' + escapeHtml(r.palletType) + ')' : '') +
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

  /* ======================== 이력 즉시 검색 (차수 범위 연동) ======================== */
  function renderHistory() {
    const scoped = resolveScopedRecords(state.scopes.history);
    const query = dom.historySearch.value.trim().toLowerCase();
    const tokens = query ? query.split(/\s+/).filter(Boolean) : [];

    const matched = scoped.filter(function (r) {
      if (tokens.length === 0) return true;
      const haystack = [r.productName, r.barcode, r.palletNumber, r.palletType, r.vendor, r.date, r.inboundType]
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
      (query ? '검색 결과 ' : '조회 차수 ') +
      formatNumber(matched.length) +
      '건 · 합계 ' +
      formatNumber(sumQty) +
      '개';

    if (matched.length === 0) {
      dom.historyList.innerHTML =
        '<div class="empty-state">' +
        (query
          ? '"' + escapeHtml(dom.historySearch.value.trim()) + '"에 해당하는 이력이 없습니다.'
          : '선택된 차수에 등록된 입고 이력이 없습니다.') +
        '</div>';
      return;
    }

    dom.historyList.innerHTML = matched.map(buildRecordCardHtml).join('');
  }

  function buildRecordCardHtml(r) {
    const typeBadge = r.palletType ? '<span class="badge badge-type">' + escapeHtml(r.palletType) + '</span>' : '';
    const exceptionBadge = r.inboundType === '예외' ? '<span class="badge badge-exception">예외</span>' : '';

    let statusBadge = '';
    if (r.syncStatus === 'pending') statusBadge = '<span class="badge badge-pending">저장 중</span>';
    else if (r.syncStatus === 'failed') statusBadge = '<span class="badge badge-failed">실패</span>';

    const disabledAttr = r.syncStatus === 'pending' ? ' disabled' : '';
    const actionsHtml =
      '<span class="row-actions">' +
      '<button type="button" class="row-action-btn" data-record-action="edit" data-uid="' + escapeHtml(r._uid) + '"' + disabledAttr + '>수정</button>' +
      '<button type="button" class="row-action-btn is-danger" data-record-action="delete" data-uid="' + escapeHtml(r._uid) + '"' + disabledAttr + '>삭제</button>' +
      '</span>';

    const barcodeSubMobile = r.barcode ? '<div class="history-barcode-sub">' + escapeHtml(r.barcode) + '</div>' : '';
    const barcodeSubPc = r.barcode ? '<span class="pc-cell-barcode">' + escapeHtml(r.barcode) + '</span>' : '';
    const auditParts = [];
    if (r.createdBy) auditParts.push('등록 ' + r.createdBy);
    if (r.updatedBy) auditParts.push('수정 ' + r.updatedBy);
    const auditText = auditParts.join(' · ');
    const auditMobileHtml = auditText ? ' <span class="audit-meta">(' + escapeHtml(auditText) + ')</span>' : '';
    const auditPcHtml = auditText ? '<span class="pc-cell-audit">' + escapeHtml(auditText) + '</span>' : '';

    return (
      '<article class="history-card">' +
      '<div class="history-card-mobile">' +
      '<div class="history-top">' +
      '<div>' +
      '<div class="history-product">' + escapeHtml(r.productName) + '</div>' +
      barcodeSubMobile +
      '</div>' +
      '<span class="qty-pill">' + formatNumber(r.quantity) + '개</span>' +
      '</div>' +
      '<div class="history-badges">' +
      '<span class="badge badge-pallet">팔레트 ' + escapeHtml(r.palletNumber || '-') + '</span>' +
      typeBadge +
      '<span class="badge badge-vendor">' + escapeHtml(r.vendor || '-') + '</span>' +
      exceptionBadge +
      statusBadge +
      '</div>' +
      '<div class="history-foot">' +
      '<span>입고일: ' + escapeHtml(r.date || '-') + auditMobileHtml + '</span>' +
      actionsHtml +
      '</div>' +
      '</div>' +
      '<div class="history-card-pc">' +
      '<span class="pc-cell-date">' + escapeHtml(r.date || '-') + '</span>' +
      '<div class="pc-cell-product">' +
      '<div class="pc-cell-product-top"><span class="pc-cell-product-text" title="' + escapeHtml(r.productName) + '">' + escapeHtml(r.productName) + '</span>' + exceptionBadge + statusBadge + '</div>' +
      barcodeSubPc +
      auditPcHtml +
      '</div>' +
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
      setScannerError('카메라 스캔은 HTTPS 주소에서만 동작합니다.');
      return;
    }

    if (typeof Html5Qrcode === 'undefined') {
      setScannerError('바코드 스캔 라이브러리를 불러오지 못했습니다.');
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
        await scannerState.instance.start({ facingMode: 'environment' }, scanConfig, onScanSuccess, function () {});
      }

      scannerState.isRunning = true;
      enforceIosVideoAttributes();
      checkTorchCapability();

      dom.scannerStatusText.classList.remove('is-error');
      dom.scannerStatusText.textContent = '바코드를 가로 프레임 중앙에 맞춰 주세요.';
    } catch (err) {
      setScannerError('카메라 권한이 거부되었거나 연결할 수 없습니다. 아래 사진 촬영 버튼을 이용해 주세요.');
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
    if (!file || typeof Html5Qrcode === 'undefined') return;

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

      if (decoded) handleDecodedBarcode(decoded);
      else setScannerError('사진에서 바코드를 인식하지 못했습니다. 수평으로 크게 보이도록 다시 촬영해 주세요.');
    } catch (err) {
      setScannerError('사진 분석 중 오류가 발생했습니다.');
    }
  }

  async function buildOptimizedPhotoFiles(originalFile) {
    const list = [];
    try {
      const img = await loadImageFromFile(originalFile);
      const r0 = await renderCanvasToFile(img, 1280, 0);
      if (r0) list.push(r0);
      const r90 = await renderCanvasToFile(img, 1280, 90);
      if (r90) list.push(r90);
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
          resolve(blob ? new File([blob], 'scan_' + rotateDeg + '.png', { type: 'image/png' }) : null);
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
      if (targetId === 'barcodeInput') lockProductKeyboard();
      targetEl.value = text;
      targetEl.dispatchEvent(new Event('input', { bubbles: true }));
      if (isTouchDevice()) targetEl.blur();
      else targetEl.focus();
    }

    showToast(targetLabel + ' 스캔 완료: ' + text, 'success');
  }

  async function stopLiveScanner() {
    if (scannerState.instance) {
      try {
        if (scannerState.isRunning) await scannerState.instance.stop();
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

  /* ======================== 가상 키보드 제어 ======================== */
  function lockProductKeyboard() {
    dom.barcodeInput.setAttribute('inputmode', 'none');
    if (dom.productKeyboardBtn) {
      dom.productKeyboardBtn.classList.remove('is-active');
      dom.productKeyboardBtn.setAttribute('aria-pressed', 'false');
    }
  }

  function toggleProductKeyboard() {
    const isTypingMode = dom.barcodeInput.getAttribute('inputmode') === 'text';
    if (isTypingMode) {
      lockProductKeyboard();
      dom.barcodeInput.blur();
      return;
    }

    dom.barcodeInput.setAttribute('inputmode', 'text');
    if (dom.productKeyboardBtn) {
      dom.productKeyboardBtn.classList.add('is-active');
      dom.productKeyboardBtn.setAttribute('aria-pressed', 'true');
    }
    if (document.activeElement === dom.barcodeInput) {
      dom.barcodeInput.blur();
    }
    dom.barcodeInput.focus();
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

    state.planItems.forEach(function (p) {
      if (p.vendor) vendors.add(p.vendor);
      if (p.productName) products.add(p.productName);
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
    const raw = typeof err === 'string' ? err : err.message || '요청 처리 중 오류가 발생했습니다.';
    return String(raw)
      .replace(/^Error:\s*/i, '')
      .replace(/^\[(UNAUTHORIZED|FORBIDDEN|AUTH_NOT_CONFIGURED|AUTH_CONFIG_ERROR)\]\s*/, '');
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
    }, 2600);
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
