(function (global) {
  'use strict';

  const CertGen = (global.CertGen = global.CertGen || {});
  const utils = CertGen.utils;
  const canvasMod = CertGen.canvas;
  const generatorMod = CertGen.generator;

  const PREVIEW_PAGE_SIZE = 50;
  const MAX_QUICK_SLOTS = 20;

  const state = {
    isGenerating: false,
    cancelRequested: false,

    // Selected template & date
    selectedTemplateId: 'series1_cpd1',
    templateMeta: canvasMod.getTemplateMeta('series1_cpd1'),
    templateImg: null,
    templateReady: false,
    certDateIso: utils.formatLocalDate(new Date()),

    // Input mode: 'bulk' or 'quick'
    inputMode: 'bulk',

    // Bulk spreadsheet state
    workbook: null,
    dataFileName: '',
    sheetNames: [],
    selectedSheet: '',
    headers: [],
    rawRows: [],
    startColOffset: 0,
    nameColIdx: -1,
    schoolColIdx: -1,
    classColIdx: -1,
    sectionColIdx: -1,
    autoDetected: false,
    bulkDataset: null,
    bulkValidationError: null,

    // Quick PDF state: numbered tab slots in one single compact form (NO ZIP!)
    quickSlots: [{ name: '', school: '', classVal: '', sectionVal: '' }],
    activeQuickSlot: 0,

    // Bulk preview & table pagination
    previewRowIndex: 0,
    previewFilter: 'all',
    previewPage: 1,
    schoolSearch: '',

    // Last bulk ZIP result
    lastResult: null,
  };

  const dom = {};

  function $(id) {
    return document.getElementById(id);
  }

  function cacheDom() {
    const ids = [
      'globalError', 'dataError', 'dataWarning', 'generateError', 'generateCancelled',
      'templateSelect', 'certDateInput', 'templateRoleBadge', 'templateReqSummary',
      'modeBulkBtn', 'modeQuickBtn', 'bulkModePanel', 'quickModePanel',
      'dataDropzone', 'dataFileInput',
      'dataLoadedBar', 'dataFileName', 'dataFileMeta', 'sheetSelectWrap', 'sheetSelect', 'replaceDataBtn',
      'autoDetectBadge', 'missingColBadge',
      'nameColLabel', 'nameColSelect', 'schoolColSelect',
      'classColWrap', 'classColSelect', 'sectionColWrap', 'sectionColSelect',
      'statValidLabel', 'statTotalValid', 'statTotalSchools', 'statSkippedRows', 'statSkippedCard', 'statDuplicateNote',
      'bulkReadyBox', 'startBulkGenerateBtn', 'bulkGenerateBtnLabel', 'bulkReadyHint',
      'bulkProgressBox', 'progressPhaseTitle', 'progressDetailText', 'progressCountText',
      'progressBarTrack', 'progressBarFill', 'progressTimeText', 'cancelGenerateBtn',
      'bulkSummaryBox', 'summaryFileText', 'summaryCreated', 'summarySchools', 'summarySkipped', 'summarySkippedCard',
      'downloadZipAgainBtn', 'downloadReportOnlyBtn', 'regenerateBtn',
      'quickSlotPills', 'removeActiveSlotBtn', 'removeSlotNum',
      'quickNameLabel', 'quickNameInput', 'quickSchoolInput',
      'quickDsaicFields', 'quickClassInput', 'quickSectionInput',
      'quickDownloadPrimaryBtn', 'quickPrimaryBtnLabel',
      'quickDownloadSingleSlotBtn', 'quickSuccessNote', 'quickFilenameHint',
      'templateStatusText', 'templateReadyBadge', 'downloadSinglePdfBtn', 'previewCanvas',
      'previewNavBar', 'prevRowBtn', 'nextRowBtn', 'previewRowCounter',
      'jumpLongestBtn', 'jumpHindiBtn', 'previewCurrentRowText', 'autoShrinkInfo',
      'dataTablesSection', 'schoolsTableTitle', 'schoolCountPill', 'schoolSearchInput', 'schoolsTableBody',
      'rowsTableTitle', 'rowsColNameHead', 'rowsColClassHead',
      'filterAllBtn', 'filterValidBtn', 'filterSkippedBtn', 'rowsPreviewBody',
      'previewRangeText', 'previewPrevPageBtn', 'previewNextPageBtn',
      'validationModal', 'modalTitle', 'modalMessage', 'modalSwitchToCpdBtn', 'modalCloseBtn',
    ];
    for (const id of ids) {
      dom[id] = $(id);
    }
  }

  function showAlert(el, message) {
    if (!message) {
      el.textContent = '';
      el.classList.add('hidden');
      return;
    }
    el.textContent = message;
    el.classList.remove('hidden');
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function columnIndexToLetter(idx) {
    let n = idx;
    let out = '';
    while (n >= 0) {
      out = String.fromCharCode((n % 26) + 65) + out;
      n = Math.floor(n / 26) - 1;
    }
    return out;
  }

  function isDsaicMode() {
    return state.templateMeta && state.templateMeta.type === 'dsaic';
  }

  function verifyLibraries() {
    const missing = [];
    if (!global.XLSX) missing.push('SheetJS (xlsx)');
    if (!global.jspdf || !global.jspdf.jsPDF) missing.push('jsPDF');
    if (!global.JSZip) missing.push('JSZip');
    if (!global.saveAs) missing.push('FileSaver.js');

    if (missing.length > 0) {
      showAlert(
        dom.globalError,
        `Could not load required browser libraries from CDN: ${missing.join(', ')}. Please check your internet connection and refresh.`
      );
      return false;
    }
    return true;
  }

  /* ========================================================================
     Direct PDF Filename Builder
     - Student (DSAIC): StudentName_Class[_Section]_SchoolName.pdf
     - Teacher (CPD):   TeacherName_SchoolName.pdf
     ======================================================================== */
  function buildPdfFileName(personName, schoolName, classVal, sectionVal, dsaic) {
    const namePart = utils.sanitizeFilePart(personName, 50, 120, dsaic ? 'Student' : 'Teacher');
    const schoolPart = utils.sanitizeFilePart(schoolName, 45, 105, 'School');
    if (dsaic) {
      const cls = utils.formatClassValue(classVal);
      const sec = utils.formatSectionValue(sectionVal);
      const classToken = sec ? `${cls}-${sec}` : cls;
      const classPart = utils.sanitizeFilePart(classToken, 16, 32, 'Class');
      return `${namePart}_${classPart}_${schoolPart}.pdf`;
    }
    return `${namePart}_${schoolPart}.pdf`;
  }

  /* ========================================================================
     Validation Popup Modal
     ======================================================================== */
  function showValidationModal(title, message, options) {
    const opts = options || {};
    dom.modalTitle.textContent = title;
    dom.modalMessage.textContent = message;
    dom.modalSwitchToCpdBtn.classList.toggle('hidden', !opts.offerSwitchToCpd);
    dom.validationModal.classList.remove('hidden');
    dom.modalCloseBtn.focus();
  }

  function hideValidationModal() {
    dom.validationModal.classList.add('hidden');
  }

  /* ========================================================================
     Template Switching & Loading
     ======================================================================== */
  function updateTemplateModeUI() {
    const dsaic = isDsaicMode();

    dom.templateRoleBadge.textContent = dsaic ? 'DSAIC · Students' : 'CPD · Teachers';
    dom.templateRoleBadge.className = dsaic ? 'badge badge-teal' : 'badge badge-info';
    dom.templateReqSummary.textContent = dsaic
      ? 'Name, School & Class'
      : 'Name & School';

    // Bulk mapping labels & visibility
    dom.nameColLabel.innerHTML = dsaic
      ? 'Student Name <span class="req-star">*</span>'
      : 'Teacher Name <span class="req-star">*</span>';
    dom.classColWrap.classList.toggle('hidden', !dsaic);
    dom.sectionColWrap.classList.toggle('hidden', !dsaic);
    dom.statValidLabel.textContent = dsaic ? 'Students' : 'Teachers';

    // Table headers
    dom.schoolsTableTitle.textContent = dsaic ? 'Students per School' : 'Teachers per School';
    dom.rowsTableTitle.textContent = dsaic ? 'Student List Preview' : 'Teacher List Preview';
    dom.rowsColNameHead.textContent = dsaic ? 'Student Name' : 'Teacher Name';
    dom.rowsColClassHead.classList.toggle('hidden', !dsaic);

    // Quick PDF form labels & generic placeholders
    dom.quickNameLabel.innerHTML = dsaic
      ? 'Student Name <span class="req-star">*</span>'
      : 'Teacher Name <span class="req-star">*</span>';
    dom.quickNameInput.placeholder = dsaic ? 'Student Name' : 'Teacher Name';
    dom.quickSchoolInput.placeholder = 'School Name';
    dom.quickClassInput.placeholder = 'Class';
    dom.quickSectionInput.placeholder = 'Section';
    dom.quickDsaicFields.classList.toggle('hidden', !dsaic);
  }

  async function selectTemplate(templateId, options) {
    const opts = options || {};
    state.selectedTemplateId = templateId;
    state.templateMeta = canvasMod.getTemplateMeta(templateId);
    dom.templateSelect.value = state.templateMeta.id;
    state.templateReady = false;

    updateTemplateModeUI();
    invalidateBulkResult();

    dom.templateStatusText.textContent = `Loading ${state.templateMeta.label}...`;
    dom.templateReadyBadge.classList.add('hidden');
    updateBulkActionBox();
    renderQuickSlotUI();

    if (state.rawRows.length > 0) {
      applyAutoColumnDetection();
      recomputeBulkDataset();
      if (opts.userTriggered && state.inputMode === 'bulk' && isDsaicMode() && state.bulkValidationError) {
        showValidationModal(
          state.bulkValidationError.title,
          state.bulkValidationError.message,
          { offerSwitchToCpd: state.bulkValidationError.offerSwitchToCpd }
        );
      }
    }

    try {
      const img = await canvasMod.loadTemplateImage(state.templateMeta.id);
      if (state.templateMeta.id !== templateId) return;
      state.templateImg = img;
      state.templateReady = true;
      dom.templateStatusText.textContent = `${state.templateMeta.label}`;
      dom.templateReadyBadge.classList.remove('hidden');

      renderLivePreview();
      updateBulkActionBox();
      updateQuickDownloadUI();

      await canvasMod.ensureFontsLoaded();
      if (state.templateMeta.id === templateId) renderLivePreview();
    } catch (err) {
      state.templateReady = false;
      dom.templateStatusText.textContent = 'Failed to load template image.';
      showAlert(dom.globalError, err && err.message ? err.message : 'Could not load template image.');
      updateBulkActionBox();
      updateQuickDownloadUI();
    }
  }

  /* ========================================================================
     Mode Switching: Bulk Excel (ZIP) vs Quick PDF (Direct Download)
     ======================================================================== */
  function setInputMode(mode) {
    if (state.isGenerating) return;
    state.inputMode = mode;
    const isBulk = mode === 'bulk';

    dom.modeBulkBtn.classList.toggle('is-active', isBulk);
    dom.modeBulkBtn.setAttribute('aria-selected', String(isBulk));
    dom.modeQuickBtn.classList.toggle('is-active', !isBulk);
    dom.modeQuickBtn.setAttribute('aria-selected', String(!isBulk));

    dom.bulkModePanel.classList.toggle('hidden', !isBulk);
    dom.quickModePanel.classList.toggle('hidden', isBulk);
    dom.dataTablesSection.classList.toggle('hidden', !isBulk || !state.bulkDataset);

    showAlert(dom.dataError, '');
    showAlert(dom.dataWarning, '');
    showAlert(dom.generateError, '');
    showAlert(dom.generateCancelled, '');

    if (isBulk) {
      if (state.rawRows.length > 0) recomputeBulkDataset();
      updateBulkActionBox();
    } else {
      syncQuickFormFromActiveSlot();
      renderQuickSlotUI();
    }

    renderLivePreview();
  }

  /* ========================================================================
     Quick PDF Mode: Numbered Tab Slots (1, 2, 3... + Add) + Direct PDF Download
     ======================================================================== */
  function isSlotComplete(slot) {
    const hasName = Boolean(utils.formatPersonName(slot.name));
    const hasSchool = Boolean(utils.formatSchoolName(slot.school));
    if (!hasName || !hasSchool) return false;
    if (isDsaicMode()) {
      return Boolean(utils.formatClassValue(slot.classVal));
    }
    return true;
  }

  function formatQuickSlotAsRow(slot, idx) {
    const dsaic = isDsaicMode();
    const personName = utils.formatPersonName(slot.name);
    const schoolName = utils.formatSchoolName(slot.school);
    const className = dsaic ? utils.formatClassValue(slot.classVal) : '';
    const sectionName = dsaic ? utils.formatSectionValue(slot.sectionVal) : '';
    return {
      rowNumber: idx + 1,
      personName,
      teacherName: personName,
      schoolName,
      className,
      sectionName,
      fileName: buildPdfFileName(personName, schoolName, className, sectionName, dsaic),
    };
  }

  function syncQuickFormFromActiveSlot() {
    const slot = state.quickSlots[state.activeQuickSlot] || state.quickSlots[0];
    if (!slot) return;
    dom.quickNameInput.value = slot.name || '';
    dom.quickSchoolInput.value = slot.school || '';
    dom.quickClassInput.value = slot.classVal || '';
    dom.quickSectionInput.value = slot.sectionVal || '';
  }

  function renderQuickSlotUI() {
    const slots = state.quickSlots;
    const active = state.activeQuickSlot;

    const pillsHtml = slots
      .map((slot, idx) => {
        const isActive = idx === active;
        const ready = isSlotComplete(slot);
        return `<button type="button" class="slot-pill${isActive ? ' is-active' : ''}${ready ? ' is-ready' : ''}" data-slot-idx="${idx}" role="tab" aria-selected="${isActive}" title="Certificate #${idx + 1}">
          <span>${idx + 1}</span>${ready ? '<span class="slot-check" aria-hidden="true">✓</span>' : ''}
        </button>`;
      })
      .join('');

    const addBtnHtml =
      slots.length < MAX_QUICK_SLOTS
        ? `<button type="button" class="slot-add-pill" id="addQuickSlotBtn" title="Add another quick certificate">+ Add</button>`
        : '';

    dom.quickSlotPills.innerHTML = pillsHtml + addBtnHtml;

    dom.removeActiveSlotBtn.classList.toggle('hidden', slots.length <= 1);
    dom.removeSlotNum.textContent = String(active + 1);

    updateQuickDownloadUI();
  }

  function updateQuickDownloadUI() {
    const slots = state.quickSlots;
    const active = state.activeQuickSlot;
    const slot = slots[active];
    const dsaic = isDsaicMode();

    dom.quickDownloadPrimaryBtn.disabled = !state.templateReady || state.isGenerating;
    dom.quickDownloadSingleSlotBtn.disabled = !state.templateReady || state.isGenerating;

    if (slots.length === 1) {
      dom.quickPrimaryBtnLabel.textContent = 'Download PDF';
      dom.quickDownloadSingleSlotBtn.classList.add('hidden');
      if (isSlotComplete(slot)) {
        const row = formatQuickSlotAsRow(slot, 0);
        dom.quickFilenameHint.textContent = `Direct PDF: ${row.fileName}`;
      } else {
        dom.quickFilenameHint.textContent = dsaic
          ? 'Direct PDF (StudentName_Class_SchoolName.pdf) — no ZIP.'
          : 'Direct PDF (TeacherName_SchoolName.pdf) — no ZIP.';
      }
    } else {
      dom.quickPrimaryBtnLabel.textContent = `Download All ${slots.length} PDFs`;
      dom.quickDownloadSingleSlotBtn.classList.remove('hidden');
      dom.quickDownloadSingleSlotBtn.textContent = `Download #${active + 1} Only (PDF)`;
      if (isSlotComplete(slot)) {
        const row = formatQuickSlotAsRow(slot, active);
        dom.quickFilenameHint.textContent = `#${active + 1} PDF: ${row.fileName} · Downloads individual PDFs (no ZIP)`;
      } else {
        dom.quickFilenameHint.textContent = `Downloads ${slots.length} individual PDF files directly — no ZIP folder.`;
      }
    }
  }

  function validateQuickSlots(indicesToValidate) {
    const dsaic = isDsaicMode();
    for (const idx of indicesToValidate) {
      const slot = state.quickSlots[idx];
      const slotTag = state.quickSlots.length > 1 ? `Certificate #${idx + 1}` : 'This certificate';
      if (!utils.formatPersonName(slot.name)) {
        state.activeQuickSlot = idx;
        syncQuickFormFromActiveSlot();
        renderQuickSlotUI();
        renderLivePreview();
        return {
          title: dsaic ? 'Student Name Required' : 'Teacher Name Required',
          message: `${slotTag} is missing the ${dsaic ? 'Student' : 'Teacher'} Name. Please fill it in before downloading.`,
        };
      }
      if (!utils.formatSchoolName(slot.school)) {
        state.activeQuickSlot = idx;
        syncQuickFormFromActiveSlot();
        renderQuickSlotUI();
        renderLivePreview();
        return {
          title: 'School Name Required',
          message: `${slotTag} is missing the School Name. Please enter the School Name before downloading.`,
        };
      }
      if (dsaic && !utils.formatClassValue(slot.classVal)) {
        state.activeQuickSlot = idx;
        syncQuickFormFromActiveSlot();
        renderQuickSlotUI();
        renderLivePreview();
        return {
          title: 'Class Required for DSAIC Student Certificates',
          message: `${slotTag} has no Class entered. Class is compulsory to generate DSAIC student certificates (Section is optional). Enter a Class or switch to a CPD template for teachers.`,
          offerSwitchToCpd: true,
        };
      }
    }
    return null;
  }

  async function downloadQuickPdfs(indices) {
    if (state.isGenerating || !state.templateReady) return;
    showAlert(dom.generateError, '');

    const issue = validateQuickSlots(indices);
    if (issue) {
      showValidationModal(issue.title, issue.message, { offerSwitchToCpd: issue.offerSwitchToCpd });
      return;
    }

    state.isGenerating = true;
    setInputsDisabled(true);
    const prevLabel = dom.quickPrimaryBtnLabel.textContent;
    dom.quickPrimaryBtnLabel.textContent =
      indices.length > 1 ? `Downloading 1 of ${indices.length}...` : 'Creating PDF...';

    try {
      const usedNames = new Set();
      const downloadedNames = [];
      for (let i = 0; i < indices.length; i++) {
        const idx = indices[i];
        if (indices.length > 1) {
          dom.quickPrimaryBtnLabel.textContent = `Downloading ${i + 1} of ${indices.length}...`;
        }
        const row = formatQuickSlotAsRow(state.quickSlots[idx], idx);

        // Deduplicate filename if user entered identical details in two quick tabs
        let fileName = row.fileName;
        if (usedNames.has(fileName.toLowerCase())) {
          const stem = fileName.replace(/\.pdf$/i, '');
          let n = 2;
          while (usedNames.has(`${stem}_${n}.pdf`.toLowerCase())) n++;
          fileName = `${stem}_${n}.pdf`;
        }
        usedNames.add(fileName.toLowerCase());

        const { pdfBlob } = await generatorMod.generateSinglePdf({
          row,
          templateImg: state.templateImg,
          templateMeta: state.templateMeta,
          isoDateStr: state.certDateIso,
        });
        global.saveAs(pdfBlob, fileName);
        downloadedNames.push(fileName);

        // Small stagger between individual PDF downloads so mobile & desktop browsers allow all downloads
        if (i < indices.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 260));
        }
      }

      // Reset downloaded quick form slot(s) cleanly so the form is immediately ready for new entries
      if (indices.length >= state.quickSlots.length) {
        state.quickSlots = [{ name: '', school: '', classVal: '', sectionVal: '' }];
        state.activeQuickSlot = 0;
        dom.quickSuccessNote.textContent =
          downloadedNames.length === 1
            ? `Downloaded ${downloadedNames[0]} — ready for next certificate.`
            : `Downloaded ${downloadedNames.length} PDFs — form reset and ready for new entries.`;
      } else {
        // Single tab downloaded out of a multi-tab set: remove the completed tab and keep remaining ones
        const removedIdx = indices[0];
        state.quickSlots.splice(removedIdx, 1);
        if (state.quickSlots.length === 0) {
          state.quickSlots = [{ name: '', school: '', classVal: '', sectionVal: '' }];
          state.activeQuickSlot = 0;
        } else if (state.activeQuickSlot >= state.quickSlots.length) {
          state.activeQuickSlot = state.quickSlots.length - 1;
        }
        dom.quickSuccessNote.textContent = `Downloaded ${downloadedNames[0]} — ${state.quickSlots.length} tab(s) remaining.`;
      }
      dom.quickSuccessNote.classList.remove('hidden');
      syncQuickFormFromActiveSlot();
      renderQuickSlotUI();
      renderLivePreview();
    } catch (err) {
      showAlert(dom.generateError, `PDF download failed: ${err && err.message ? err.message : 'Unexpected error'}`);
    } finally {
      state.isGenerating = false;
      setInputsDisabled(false);
      dom.quickPrimaryBtnLabel.textContent = prevLabel;
      updateQuickDownloadUI();
    }
  }

  /* ========================================================================
     Live Certificate Preview
     ======================================================================== */
  function getPreviewRowForCurrentState() {
    if (state.inputMode === 'quick') {
      const slot = state.quickSlots[state.activeQuickSlot];
      const dsaic = isDsaicMode();
      const name = utils.formatPersonName(slot.name);
      const school = utils.formatSchoolName(slot.school);
      const cls = dsaic ? utils.formatClassValue(slot.classVal) : '';
      const sec = dsaic ? utils.formatSectionValue(slot.sectionVal) : '';
      const hasAny = Boolean(name || school || cls || sec);

      if (!hasAny) {
        return {
          row: null,
          index: state.activeQuickSlot,
          total: state.quickSlots.length,
          canDownloadSingle: false,
        };
      }

      return {
        row: {
          rowNumber: state.activeQuickSlot + 1,
          personName: name || (dsaic ? 'Student Name' : 'Teacher Name'),
          schoolName: school || 'School Name',
          className: cls || (dsaic ? 'Class' : ''),
          sectionName: sec,
          isPlaceholder: !cls && dsaic && !school,
          fileName: buildPdfFileName(name || 'Certificate', school || 'School', cls, sec, dsaic),
        },
        index: state.activeQuickSlot,
        total: state.quickSlots.length,
        canDownloadSingle: isSlotComplete(slot),
      };
    }

    // Bulk mode
    if (!state.bulkDataset || state.bulkDataset.validRows.length === 0) {
      return { row: null, index: 0, total: 0, canDownloadSingle: false };
    }
    const rows = state.bulkDataset.validRows;
    if (state.previewRowIndex < 0) state.previewRowIndex = 0;
    if (state.previewRowIndex >= rows.length) state.previewRowIndex = rows.length - 1;
    return {
      row: rows[state.previewRowIndex],
      index: state.previewRowIndex,
      total: rows.length,
      canDownloadSingle: true,
    };
  }

  function renderLivePreview() {
    if (!state.templateImg) return;

    const preview = getPreviewRowForCurrentState();
    const renderInfo = canvasMod.renderCertificate(
      dom.previewCanvas,
      state.templateImg,
      state.templateMeta,
      preview.row,
      state.certDateIso
    );

    // Show "Download PDF" on preview header only in Bulk mode (Quick mode already has prominent Download PDF right above)
    dom.downloadSinglePdfBtn.classList.toggle(
      'hidden',
      state.inputMode !== 'bulk' || !preview.canDownloadSingle
    );

    if (!preview.row) {
      dom.previewNavBar.classList.add('hidden');
      return;
    }

    const showNav = state.inputMode === 'bulk' || state.quickSlots.length > 1;
    dom.previewNavBar.classList.toggle('hidden', !showNav && !renderInfo.nameFit?.wasShrunk && !renderInfo.subFit?.wasShrunk);

    dom.previewRowCounter.textContent = `${preview.index + 1} / ${preview.total}`;
    dom.prevRowBtn.disabled = preview.index <= 0;
    dom.nextRowBtn.disabled = preview.index >= preview.total - 1;

    const isBulk = state.inputMode === 'bulk' && state.bulkDataset;
    dom.jumpLongestBtn.classList.toggle('hidden', !isBulk || preview.total <= 1);
    dom.jumpHindiBtn.classList.toggle('hidden', !isBulk || state.bulkDataset.stats.firstHindiIndex < 0);

    const r = preview.row;
    const subLabel = isDsaicMode()
      ? utils.formatDsaicSchoolClassLine(r.schoolName, r.className, r.sectionName)
      : r.schoolName;
    dom.previewCurrentRowText.textContent =
      state.inputMode === 'quick'
        ? `#${r.rowNumber}: ${r.personName} (${subLabel})`
        : `Row #${r.rowNumber}: ${r.personName} (${subLabel})`;

    const shrinkParts = [];
    if (renderInfo.nameFit && renderInfo.nameFit.wasShrunk) {
      shrinkParts.push(`Name shrunk to ${renderInfo.nameFit.fittedSize}px`);
    }
    if (renderInfo.subFit && renderInfo.subFit.wasShrunk) {
      shrinkParts.push(`School/Class shrunk to ${renderInfo.subFit.fittedSize}px`);
    }
    if (shrinkParts.length > 0) {
      dom.autoShrinkInfo.textContent = shrinkParts.join(' · ');
      dom.autoShrinkInfo.classList.remove('hidden');
    } else {
      dom.autoShrinkInfo.classList.add('hidden');
    }
  }

  /* ========================================================================
     Bulk Mode: Upload, Auto-Mapping, Validation & ZIP Generation
     ======================================================================== */
  function invalidateBulkResult() {
    state.lastResult = null;
    showAlert(dom.generateError, '');
    showAlert(dom.generateCancelled, '');
    updateBulkActionBox();
  }

  function updateBulkActionBox() {
    if (state.isGenerating && state.inputMode === 'bulk') {
      dom.bulkReadyBox.classList.add('hidden');
      dom.bulkProgressBox.classList.remove('hidden');
      dom.bulkSummaryBox.classList.add('hidden');
      return;
    }

    if (state.lastResult && !state.lastResult.cancelled) {
      dom.bulkReadyBox.classList.add('hidden');
      dom.bulkProgressBox.classList.add('hidden');
      dom.bulkSummaryBox.classList.remove('hidden');
      dom.summaryCreated.textContent = String(state.lastResult.createdCount);
      dom.summarySchools.textContent = String(state.lastResult.schoolCount);
      dom.summarySkipped.textContent = String(state.lastResult.skippedCount);
      dom.summarySkippedCard.classList.toggle('mini-stat-warning', state.lastResult.skippedCount > 0);
      dom.summaryFileText.textContent = `${state.lastResult.zipFileName} (${utils.formatFileSize(state.lastResult.zipBlob.size)}) · Includes report.csv`;
      return;
    }

    dom.bulkReadyBox.classList.remove('hidden');
    dom.bulkProgressBox.classList.add('hidden');
    dom.bulkSummaryBox.classList.add('hidden');

    const hasFile = state.rawRows.length > 0;
    dom.startBulkGenerateBtn.disabled = !(state.templateReady && hasFile);

    if (!state.templateReady) {
      dom.bulkGenerateBtnLabel.textContent = 'Loading Template...';
      dom.bulkReadyHint.textContent = `Loading ${state.templateMeta.label}...`;
    } else if (!hasFile) {
      dom.bulkGenerateBtnLabel.textContent = 'Generate & Download ZIP';
      dom.bulkReadyHint.textContent = 'Upload an Excel/CSV sheet to download all certificates in a ZIP.';
    } else if (state.bulkValidationError) {
      dom.bulkGenerateBtnLabel.textContent = 'Generate & Download ZIP';
      dom.bulkReadyHint.textContent = `${state.bulkValidationError.title} — tap Generate for details.`;
    } else if (state.bulkDataset && state.bulkDataset.stats.validCount > 0) {
      const count = state.bulkDataset.stats.validCount;
      const schools = state.bulkDataset.stats.schoolCount;
      dom.bulkGenerateBtnLabel.textContent = `Generate ${count} ${count === 1 ? 'Certificate' : 'Certificates'} (ZIP)`;
      dom.bulkReadyHint.textContent = `${count} PDF(s) in ${schools} school ${schools === 1 ? 'folder' : 'folders'} + report.csv`;
    }
  }

  function readCsvFileSmart(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    let encoding = 'utf-8';
    if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) encoding = 'utf-16le';
    else if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) encoding = 'utf-16be';
    const text = new TextDecoder(encoding).decode(bytes);
    return global.XLSX.read(text, { type: 'string', raw: true });
  }

  function handleDataFile(file) {
    if (!file || state.isGenerating) return;
    showAlert(dom.dataError, '');
    showAlert(dom.dataWarning, '');

    if (!global.XLSX) {
      showAlert(dom.dataError, 'SheetJS library is unavailable. Please reload the page.');
      return;
    }

    const name = file.name || '';
    const ext = name.toLowerCase().split('.').pop();
    if (!['xlsx', 'xls', 'csv'].includes(ext)) {
      showAlert(dom.dataError, `Unsupported file format ".${ext || 'unknown'}". Upload .xlsx, .xls, or .csv.`);
      return;
    }

    if (file.size === 0) {
      showAlert(dom.dataError, 'The selected file is empty.');
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => showAlert(dom.dataError, 'Could not read the selected file.');
    reader.onload = (evt) => {
      try {
        const buffer = evt.target.result;
        const wb =
          ext === 'csv'
            ? readCsvFileSmart(buffer)
            : global.XLSX.read(new Uint8Array(buffer), { type: 'array', codepage: 65001 });

        if (!wb || !wb.SheetNames || wb.SheetNames.length === 0) {
          throw new Error('No worksheets found inside this file.');
        }

        state.workbook = wb;
        state.dataFileName = name;
        state.sheetNames = wb.SheetNames.slice();

        let defaultSheet = wb.SheetNames[0];
        for (const sName of wb.SheetNames) {
          if (wb.Sheets[sName] && wb.Sheets[sName]['!ref']) {
            defaultSheet = sName;
            break;
          }
        }
        state.selectedSheet = defaultSheet;

        dom.sheetSelect.innerHTML = '';
        for (const sName of state.sheetNames) {
          const opt = document.createElement('option');
          opt.value = sName;
          opt.textContent = sName;
          dom.sheetSelect.appendChild(opt);
        }
        dom.sheetSelect.value = state.selectedSheet;
        dom.sheetSelectWrap.classList.toggle('hidden', state.sheetNames.length <= 1);

        parseSelectedSheet();
      } catch (err) {
        resetBulkDataState();
        showAlert(
          dom.dataError,
          `Failed to read "${name}": ${err && err.message ? err.message : 'File may be corrupted.'}`
        );
      }
    };
    reader.readAsArrayBuffer(file);
  }

  function resetBulkDataState() {
    state.workbook = null;
    state.headers = [];
    state.rawRows = [];
    state.nameColIdx = -1;
    state.schoolColIdx = -1;
    state.classColIdx = -1;
    state.sectionColIdx = -1;
    state.bulkDataset = null;
    state.bulkValidationError = null;
    state.previewRowIndex = 0;
    dom.dataLoadedBar.classList.add('hidden');
    dom.dataTablesSection.classList.add('hidden');
    dom.dataDropzone.classList.remove('hidden');
    invalidateBulkResult();
    renderLivePreview();
  }

  function parseSelectedSheet() {
    showAlert(dom.dataError, '');
    showAlert(dom.dataWarning, '');
    invalidateBulkResult();

    const sheet = state.workbook.Sheets[state.selectedSheet];
    if (!sheet || !sheet['!ref']) {
      state.bulkDataset = null;
      showAlert(dom.dataError, `Worksheet "${state.selectedSheet}" is empty.`);
      renderLivePreview();
      updateBulkActionBox();
      return;
    }

    const range = global.XLSX.utils.decode_range(sheet['!ref']);
    const startRowZeroBased = range.s.r;
    state.startColOffset = range.s.c;

    const matrix = global.XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      defval: '',
      blankrows: true,
      raw: false,
    });

    let headerIdx = -1;
    for (let i = 0; i < matrix.length; i++) {
      if (matrix[i] && matrix[i].some((c) => utils.cleanText(c) !== '')) {
        headerIdx = i;
        break;
      }
    }

    if (headerIdx === -1) {
      state.bulkDataset = null;
      showAlert(dom.dataError, 'This spreadsheet contains no readable rows.');
      renderLivePreview();
      updateBulkActionBox();
      return;
    }

    let colCount = 0;
    for (let i = headerIdx; i < matrix.length; i++) {
      if (matrix[i] && matrix[i].length > colCount) colCount = matrix[i].length;
    }

    if (colCount < 2) {
      state.bulkDataset = null;
      showAlert(dom.dataError, 'The spreadsheet must contain at least 2 columns (Name and School Name).');
      renderLivePreview();
      updateBulkActionBox();
      return;
    }

    const headerRow = matrix[headerIdx] || [];
    const headers = [];
    for (let c = 0; c < colCount; c++) {
      const text = utils.cleanText(headerRow[c]);
      headers.push(text || `Column ${columnIndexToLetter(range.s.c + c)}`);
    }

    let lastNonEmptyIdx = headerIdx;
    for (let i = matrix.length - 1; i > headerIdx; i--) {
      if (matrix[i] && matrix[i].some((c) => utils.cleanText(c) !== '')) {
        lastNonEmptyIdx = i;
        break;
      }
    }

    const rawRows = [];
    for (let i = headerIdx + 1; i <= lastNonEmptyIdx; i++) {
      rawRows.push({
        rowNumber: startRowZeroBased + i + 1,
        cells: matrix[i] || [],
      });
    }

    if (rawRows.length === 0) {
      state.bulkDataset = null;
      showAlert(dom.dataError, 'Found headers, but no data rows below.');
      renderLivePreview();
      updateBulkActionBox();
      return;
    }

    state.headers = headers;
    state.rawRows = rawRows;

    populateColumnSelect(dom.nameColSelect, headers, range.s.c, '— Select Name —');
    populateColumnSelect(dom.schoolColSelect, headers, range.s.c, '— Select School —');
    populateColumnSelect(dom.classColSelect, headers, range.s.c, '— Select Class —');
    populateColumnSelect(dom.sectionColSelect, headers, range.s.c, '— None (Class only) —');

    applyAutoColumnDetection();

    dom.dataFileName.textContent = state.dataFileName;
    dom.dataFileMeta.textContent = `${rawRows.length} rows`;
    dom.dataDropzone.classList.add('hidden');
    dom.dataLoadedBar.classList.remove('hidden');

    state.previewFilter = 'all';
    state.previewPage = 1;
    state.schoolSearch = '';
    dom.schoolSearchInput.value = '';
    updateFilterTabUI();

    recomputeBulkDataset();

    if (isDsaicMode() && state.bulkValidationError) {
      showValidationModal(
        state.bulkValidationError.title,
        state.bulkValidationError.message,
        { offerSwitchToCpd: state.bulkValidationError.offerSwitchToCpd }
      );
    }
  }

  function populateColumnSelect(selectEl, headers, startColOffset, placeholderText) {
    selectEl.innerHTML = '';
    const ph = document.createElement('option');
    ph.value = '';
    ph.textContent = placeholderText;
    selectEl.appendChild(ph);

    headers.forEach((h, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = `${columnIndexToLetter(startColOffset + idx)} — ${h}`;
      selectEl.appendChild(opt);
    });
  }

  function applyAutoColumnDetection() {
    const detected = utils.autoDetectColumns(state.headers, state.templateMeta.type);
    state.nameColIdx = detected.nameIndex;
    state.schoolColIdx = detected.schoolIndex;
    state.classColIdx = detected.classIndex;
    state.sectionColIdx = detected.sectionIndex;
    state.autoDetected = detected.autoDetected;

    dom.nameColSelect.value = state.nameColIdx >= 0 ? String(state.nameColIdx) : '';
    dom.schoolColSelect.value = state.schoolColIdx >= 0 ? String(state.schoolColIdx) : '';
    dom.classColSelect.value = state.classColIdx >= 0 ? String(state.classColIdx) : '';
    dom.sectionColSelect.value = state.sectionColIdx >= 0 ? String(state.sectionColIdx) : '';
  }

  function recomputeBulkDataset() {
    showAlert(dom.dataError, '');
    showAlert(dom.dataWarning, '');
    invalidateBulkResult();

    const dsaic = isDsaicMode();
    const nIdx = state.nameColIdx;
    const sIdx = state.schoolColIdx;
    const cIdx = dsaic ? state.classColIdx : -1;
    const secIdx = dsaic ? state.sectionColIdx : -1;

    dom.nameColSelect.classList.toggle('is-missing', nIdx < 0);
    dom.schoolColSelect.classList.toggle('is-missing', sIdx < 0);
    dom.classColSelect.classList.toggle('is-missing', dsaic && cIdx < 0);

    const missingCols = [];
    if (nIdx < 0) missingCols.push(dsaic ? 'Student Name' : 'Teacher Name');
    if (sIdx < 0) missingCols.push('School Name');
    if (dsaic && cIdx < 0) missingCols.push('Class');

    dom.autoDetectBadge.classList.toggle('hidden', !state.autoDetected || missingCols.length > 0);
    dom.missingColBadge.classList.toggle('hidden', missingCols.length === 0);

    if (missingCols.length > 0) {
      state.bulkDataset = null;
      const offerSwitch = dsaic && nIdx >= 0 && sIdx >= 0 && cIdx < 0;

      if (dsaic && cIdx < 0 && sIdx < 0) {
        state.bulkValidationError = {
          title: 'Class & School Name Required for DSAIC',
          message:
            'Your Excel sheet is missing both Class and School Name columns. Class and School Name are compulsory to generate DSAIC student certificates.',
          offerSwitchToCpd: false,
        };
      } else if (dsaic && cIdx < 0) {
        state.bulkValidationError = {
          title: 'Class Required for DSAIC Student Certificates',
          message:
            'There is no Class column found for the students in your uploaded Excel sheet. We need the Class to generate DSAIC student certificates (Section is optional). Add a Class column in Excel or switch to a CPD template if this sheet is for teachers.',
          offerSwitchToCpd: offerSwitch,
        };
      } else if (sIdx < 0) {
        state.bulkValidationError = {
          title: 'School Name Column Missing',
          message: 'No School Name column is mapped in your uploaded Excel sheet. School Name is required to generate certificates.',
          offerSwitchToCpd: false,
        };
      } else {
        state.bulkValidationError = {
          title: `${missingCols.join(' & ')} Column Missing`,
          message: `Please select the ${missingCols.join(' and ')} column(s) under Column Mapping before generating certificates.`,
          offerSwitchToCpd: false,
        };
      }

      showAlert(dom.dataError, state.bulkValidationError.message);
      clearBulkStatsAndTables();
      renderLivePreview();
      updateBulkActionBox();
      return;
    }

    const selectedIndices = [
      { label: dsaic ? 'Student Name' : 'Teacher Name', idx: nIdx },
      { label: 'School Name', idx: sIdx },
    ];
    if (dsaic) selectedIndices.push({ label: 'Class', idx: cIdx });
    if (dsaic && secIdx >= 0) selectedIndices.push({ label: 'Section', idx: secIdx });

    const seenMap = new Map();
    for (const item of selectedIndices) {
      if (seenMap.has(item.idx)) {
        const conflictWith = seenMap.get(item.idx);
        state.bulkDataset = null;
        state.bulkValidationError = {
          title: 'Duplicate Column Mapping',
          message: `"${item.label}" and "${conflictWith}" are mapped to the same column. Please select distinct columns.`,
          offerSwitchToCpd: false,
        };
        showAlert(dom.dataError, state.bulkValidationError.message);
        clearBulkStatsAndTables();
        renderLivePreview();
        updateBulkActionBox();
        return;
      }
      seenMap.set(item.idx, item.label);
    }

    const dataset = utils.processDataset(
      state.rawRows,
      { nameColIdx: nIdx, schoolColIdx: sIdx, classColIdx: cIdx, sectionColIdx: secIdx },
      state.templateMeta.type
    );
    state.bulkDataset = dataset;
    state.bulkValidationError = null;
    state.previewPage = 1;
    state.previewRowIndex = 0;

    dom.statTotalValid.textContent = String(dataset.stats.validCount);
    dom.statTotalSchools.textContent = String(dataset.stats.schoolCount);
    dom.statSkippedRows.textContent = String(dataset.stats.skippedCount);
    dom.statSkippedCard.classList.toggle('mini-stat-warning', dataset.stats.skippedCount > 0);
    dom.schoolCountPill.textContent = `${dataset.stats.schoolCount} ${dataset.stats.schoolCount === 1 ? 'school' : 'schools'}`;

    if (dataset.stats.duplicateCount > 0) {
      dom.statDuplicateNote.textContent = `${dataset.stats.duplicateCount} duplicate name(s) in the same school auto-numbered (_2, _3...).`;
      dom.statDuplicateNote.classList.remove('hidden');
    } else {
      dom.statDuplicateNote.classList.add('hidden');
    }

    dom.dataTablesSection.classList.toggle('hidden', state.inputMode !== 'bulk');
    renderSchoolsTable();
    renderPreviewTable();

    if (dataset.stats.validCount === 0) {
      const missingClassAll = dsaic && dataset.skippedRows.every((r) => r.reason.includes('Class'));
      state.bulkValidationError = {
        title: missingClassAll ? 'Class Missing in All Rows' : 'No Valid Rows Found',
        message: missingClassAll
          ? 'Every row is missing a student Class. Class is required to generate DSAIC student certificates.'
          : dsaic
          ? 'No valid student rows found — every row is missing Student Name, School Name, or Class.'
          : 'No valid teacher rows found — every row is missing Teacher Name or School Name.',
        offerSwitchToCpd: missingClassAll,
      };
      showAlert(dom.dataError, state.bulkValidationError.message);
    } else if (dataset.stats.skippedCount > 0) {
      showAlert(
        dom.dataWarning,
        `${dataset.stats.skippedCount} row(s) are missing required fields and will be skipped (see "Skipped" tab & report.csv).`
      );
    }

    renderLivePreview();
    updateBulkActionBox();
  }

  function clearBulkStatsAndTables() {
    dom.statTotalValid.textContent = '0';
    dom.statTotalSchools.textContent = '0';
    dom.statSkippedRows.textContent = '0';
    dom.statSkippedCard.classList.remove('mini-stat-warning');
    dom.statDuplicateNote.classList.add('hidden');
    dom.dataTablesSection.classList.add('hidden');
  }

  function renderSchoolsTable() {
    if (!state.bulkDataset) return;
    const query = state.schoolSearch.trim().toLocaleLowerCase();
    const list = query
      ? state.bulkDataset.schools.filter((s) => s.canonicalName.toLocaleLowerCase().includes(query))
      : state.bulkDataset.schools;

    if (list.length === 0) {
      dom.schoolsTableBody.innerHTML = '<tr><td colspan="2" class="muted-text">No schools match filter.</td></tr>';
      return;
    }

    dom.schoolsTableBody.innerHTML = list
      .map((s) => `<tr><td>${escapeHtml(s.canonicalName)}</td><td class="num-col"><strong>${s.count}</strong></td></tr>`)
      .join('');
  }

  function updateFilterTabUI() {
    const map = { all: dom.filterAllBtn, valid: dom.filterValidBtn, skipped: dom.filterSkippedBtn };
    Object.keys(map).forEach((k) => map[k].classList.toggle('is-active', state.previewFilter === k));
  }

  function renderPreviewTable() {
    if (!state.bulkDataset) return;
    const dsaic = isDsaicMode();
    const colSpan = dsaic ? 5 : 4;

    let rows = state.bulkDataset.allRows;
    if (state.previewFilter === 'valid') rows = state.bulkDataset.validRows;
    if (state.previewFilter === 'skipped') rows = state.bulkDataset.skippedRows;

    dom.filterAllBtn.textContent = `All (${state.bulkDataset.allRows.length})`;
    dom.filterValidBtn.textContent = `Valid (${state.bulkDataset.validRows.length})`;
    dom.filterSkippedBtn.textContent = `Skipped (${state.bulkDataset.skippedRows.length})`;

    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / PREVIEW_PAGE_SIZE));
    if (state.previewPage > totalPages) state.previewPage = totalPages;

    const start = (state.previewPage - 1) * PREVIEW_PAGE_SIZE;
    const end = Math.min(total, start + PREVIEW_PAGE_SIZE);
    const slice = rows.slice(start, end);

    if (slice.length === 0) {
      dom.rowsPreviewBody.innerHTML = `<tr><td colspan="${colSpan}" class="muted-text">No rows in this view.</td></tr>`;
      dom.previewRangeText.textContent = '0 rows';
      dom.previewPrevPageBtn.disabled = true;
      dom.previewNextPageBtn.disabled = true;
      return;
    }

    const validIndexByRowNum = new Map();
    state.bulkDataset.validRows.forEach((vr, idx) => validIndexByRowNum.set(vr.rowNumber, idx));
    const activeValidRow = state.bulkDataset.validRows[state.previewRowIndex];

    dom.rowsPreviewBody.innerHTML = slice
      .map((r) => {
        const classCell = dsaic
          ? `<td>${r.className ? escapeHtml(r.sectionName ? `${r.className}-${r.sectionName}` : r.className) : '<span class="muted-text">(blank)</span>'}</td>`
          : '';
        if (r.status === 'Skipped') {
          return `<tr class="row-skipped">
            <td class="num-col">${r.rowNumber}</td>
            <td>${r.personName ? escapeHtml(r.personName) : '<span class="muted-text">(blank)</span>'}</td>
            <td>${r.schoolName ? escapeHtml(r.schoolName) : '<span class="muted-text">(blank)</span>'}</td>
            ${classCell}
            <td><span class="badge badge-warning">${escapeHtml(r.reason)}</span></td>
          </tr>`;
        }
        const vIdx = validIndexByRowNum.get(r.rowNumber);
        const isCurrent = activeValidRow && activeValidRow.rowNumber === r.rowNumber;
        const badge = r.isDuplicate
          ? `<span class="badge badge-info" title="${escapeHtml(r.zipPath)}">Valid · _${r.duplicateIndex}</span>`
          : '<span class="badge badge-success">Valid</span>';
        return `<tr class="is-clickable${isCurrent ? ' is-previewed' : ''}" data-valid-index="${vIdx}">
          <td class="num-col">${r.rowNumber}</td>
          <td>${escapeHtml(r.personName)}</td>
          <td>${escapeHtml(r.schoolName)}</td>
          ${classCell}
          <td>${badge}</td>
        </tr>`;
      })
      .join('');

    dom.previewRangeText.textContent = `Showing ${start + 1}–${end} of ${total} rows`;
    dom.previewPrevPageBtn.disabled = state.previewPage <= 1;
    dom.previewNextPageBtn.disabled = state.previewPage >= totalPages;
  }

  function setInputsDisabled(disabled) {
    dom.templateSelect.disabled = disabled;
    dom.certDateInput.disabled = disabled;
    dom.modeBulkBtn.disabled = disabled;
    dom.modeQuickBtn.disabled = disabled;
    dom.replaceDataBtn.disabled = disabled;
    dom.nameColSelect.disabled = disabled;
    dom.schoolColSelect.disabled = disabled;
    dom.classColSelect.disabled = disabled;
    dom.sectionColSelect.disabled = disabled;
    dom.quickNameInput.disabled = disabled;
    dom.quickSchoolInput.disabled = disabled;
    dom.quickClassInput.disabled = disabled;
    dom.quickSectionInput.disabled = disabled;
  }

  async function startBulkGeneration() {
    if (state.isGenerating) return;

    if (!state.templateReady) {
      showValidationModal('Template Still Loading', 'Please wait for the certificate template to load.');
      return;
    }
    if (state.rawRows.length === 0) {
      showValidationModal('No Spreadsheet Uploaded', 'Upload an Excel (.xlsx, .xls) or CSV file first, or use Quick PDF mode.');
      return;
    }
    if (state.bulkValidationError) {
      showValidationModal(state.bulkValidationError.title, state.bulkValidationError.message, {
        offerSwitchToCpd: state.bulkValidationError.offerSwitchToCpd,
      });
      return;
    }
    if (!state.bulkDataset || state.bulkDataset.validRows.length === 0) {
      showValidationModal('No Valid Rows Found', 'No rows have all required fields filled in.');
      return;
    }

    showAlert(dom.generateError, '');
    showAlert(dom.generateCancelled, '');

    state.isGenerating = true;
    state.cancelRequested = false;
    state.lastResult = null;
    setInputsDisabled(true);
    dom.cancelGenerateBtn.disabled = false;
    dom.cancelGenerateBtn.textContent = 'Cancel';
    updateBulkActionBox();

    const total = state.bulkDataset.stats.validCount;
    dom.progressPhaseTitle.textContent = 'Generating certificates...';
    dom.progressDetailText.textContent = `Using ${state.templateMeta.label}...`;
    dom.progressCountText.textContent = `0 of ${total}`;
    dom.progressBarFill.style.width = '0%';
    dom.progressBarTrack.setAttribute('aria-valuenow', '0');
    dom.progressTimeText.textContent = 'Starting...';

    try {
      const result = await generatorMod.generateCertificatesZip({
        dataset: state.bulkDataset,
        templateImg: state.templateImg,
        templateMeta: state.templateMeta,
        isoDateStr: state.certDateIso,
        isCancelled: () => state.cancelRequested,
        onProgress: (info) => {
          dom.progressBarFill.style.width = `${info.percent}%`;
          dom.progressBarTrack.setAttribute('aria-valuenow', String(info.percent));

          if (info.phase === 'rendering') {
            dom.progressPhaseTitle.textContent = 'Generating certificates...';
            dom.progressCountText.textContent = `${info.completed} of ${info.total}`;
            if (info.currentRow) {
              dom.progressDetailText.textContent = `${info.currentRow.personName} — ${info.currentRow.schoolName}`;
            }
            if (info.completed > 2 && info.elapsedMs > 250) {
              const rate = info.completed / info.elapsedMs;
              const remainingMs = (info.total - info.completed) / rate;
              dom.progressTimeText.textContent = `Elapsed ${utils.formatDuration(info.elapsedMs)} · ~${utils.formatDuration(remainingMs)} left`;
            } else {
              dom.progressTimeText.textContent = `Elapsed ${utils.formatDuration(info.elapsedMs)}`;
            }
          } else if (info.phase === 'packaging') {
            dom.progressPhaseTitle.textContent = 'Packaging ZIP...';
            dom.progressCountText.textContent = `${info.total} of ${info.total}`;
            dom.progressDetailText.textContent = `Finalizing archive (${info.zipPercent || 0}%)`;
            dom.progressTimeText.textContent = `Elapsed ${utils.formatDuration(info.elapsedMs)}`;
          }
        },
      });

      state.isGenerating = false;
      setInputsDisabled(false);

      if (result.cancelled) {
        showAlert(
          dom.generateCancelled,
          `Generation cancelled after ${result.completedCount} of ${total} certificates. No ZIP was downloaded.`
        );
        updateBulkActionBox();
        return;
      }

      state.lastResult = result;
      updateBulkActionBox();
      global.saveAs(result.zipBlob, result.zipFileName);
    } catch (err) {
      state.isGenerating = false;
      setInputsDisabled(false);
      showAlert(
        dom.generateError,
        `Certificate generation failed: ${err && err.message ? err.message : 'Unexpected browser error.'}`
      );
      updateBulkActionBox();
    }
  }

  async function downloadBulkPreviewSinglePdf() {
    if (state.isGenerating || !state.templateReady) return;
    const preview = getPreviewRowForCurrentState();
    if (!preview.row || !preview.canDownloadSingle) return;

    dom.downloadSinglePdfBtn.disabled = true;
    dom.downloadSinglePdfBtn.textContent = 'Creating...';
    try {
      const { pdfBlob, fileName } = await generatorMod.generateSinglePdf({
        row: preview.row,
        templateImg: state.templateImg,
        templateMeta: state.templateMeta,
        isoDateStr: state.certDateIso,
      });
      global.saveAs(pdfBlob, fileName);
    } catch (err) {
      showAlert(dom.generateError, `PDF export failed: ${err && err.message ? err.message : 'Error'}`);
    } finally {
      dom.downloadSinglePdfBtn.disabled = false;
      dom.downloadSinglePdfBtn.textContent = 'Download PDF';
    }
  }

  /* ========================================================================
     Dropzone & Event Wiring
     ======================================================================== */
  function wireDropzone(dropEl, inputEl, onFile) {
    dropEl.addEventListener('click', () => inputEl.click());
    dropEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        inputEl.click();
      }
    });

    inputEl.addEventListener('change', () => {
      if (inputEl.files && inputEl.files[0]) onFile(inputEl.files[0]);
      inputEl.value = '';
    });

    ['dragenter', 'dragover'].forEach((evt) => {
      dropEl.addEventListener(evt, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropEl.classList.add('is-dragover');
      });
    });

    ['dragleave', 'drop'].forEach((evt) => {
      dropEl.addEventListener(evt, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropEl.classList.remove('is-dragover');
      });
    });

    dropEl.addEventListener('drop', (e) => {
      const files = e.dataTransfer && e.dataTransfer.files;
      if (files && files[0]) onFile(files[0]);
    });
  }

  function bindEvents() {
    // Template dropdown & Date picker
    dom.templateSelect.addEventListener('change', () => {
      selectTemplate(dom.templateSelect.value, { userTriggered: true });
    });

    dom.certDateInput.addEventListener('change', () => {
      state.certDateIso = dom.certDateInput.value || utils.formatLocalDate(new Date());
      invalidateBulkResult();
      renderLivePreview();
    });

    // Mode tabs
    dom.modeBulkBtn.addEventListener('click', () => setInputMode('bulk'));
    dom.modeQuickBtn.addEventListener('click', () => setInputMode('quick'));

    // Bulk upload & mapping
    wireDropzone(dom.dataDropzone, dom.dataFileInput, handleDataFile);
    dom.replaceDataBtn.addEventListener('click', () => dom.dataFileInput.click());

    dom.sheetSelect.addEventListener('change', () => {
      state.selectedSheet = dom.sheetSelect.value;
      parseSelectedSheet();
    });

    dom.nameColSelect.addEventListener('change', () => {
      state.nameColIdx = dom.nameColSelect.value === '' ? -1 : parseInt(dom.nameColSelect.value, 10);
      state.autoDetected = false;
      recomputeBulkDataset();
    });
    dom.schoolColSelect.addEventListener('change', () => {
      state.schoolColIdx = dom.schoolColSelect.value === '' ? -1 : parseInt(dom.schoolColSelect.value, 10);
      state.autoDetected = false;
      recomputeBulkDataset();
    });
    dom.classColSelect.addEventListener('change', () => {
      state.classColIdx = dom.classColSelect.value === '' ? -1 : parseInt(dom.classColSelect.value, 10);
      state.autoDetected = false;
      recomputeBulkDataset();
    });
    dom.sectionColSelect.addEventListener('change', () => {
      state.sectionColIdx = dom.sectionColSelect.value === '' ? -1 : parseInt(dom.sectionColSelect.value, 10);
      recomputeBulkDataset();
    });

    // Bulk tables
    dom.schoolSearchInput.addEventListener('input', () => {
      state.schoolSearch = dom.schoolSearchInput.value;
      renderSchoolsTable();
    });

    [dom.filterAllBtn, dom.filterValidBtn, dom.filterSkippedBtn].forEach((btn) => {
      btn.addEventListener('click', () => {
        state.previewFilter = btn.dataset.filter;
        state.previewPage = 1;
        updateFilterTabUI();
        renderPreviewTable();
      });
    });

    dom.previewPrevPageBtn.addEventListener('click', () => {
      if (state.previewPage > 1) {
        state.previewPage--;
        renderPreviewTable();
      }
    });
    dom.previewNextPageBtn.addEventListener('click', () => {
      state.previewPage++;
      renderPreviewTable();
    });

    dom.rowsPreviewBody.addEventListener('click', (e) => {
      const tr = e.target.closest('tr[data-valid-index]');
      if (!tr) return;
      const idx = parseInt(tr.dataset.validIndex, 10);
      if (Number.isInteger(idx)) {
        state.previewRowIndex = idx;
        renderLivePreview();
        renderPreviewTable();
      }
    });

    // Quick PDF Slot Tabs (numbered pills + Add button)
    dom.quickSlotPills.addEventListener('click', (e) => {
      if (state.isGenerating) return;
      if (e.target.closest('#addQuickSlotBtn')) {
        if (state.quickSlots.length >= MAX_QUICK_SLOTS) return;
        state.quickSlots.push({ name: '', school: '', classVal: '', sectionVal: '' });
        state.activeQuickSlot = state.quickSlots.length - 1;
        syncQuickFormFromActiveSlot();
        renderQuickSlotUI();
        renderLivePreview();
        dom.quickNameInput.focus();
        return;
      }
      const pill = e.target.closest('[data-slot-idx]');
      if (pill) {
        state.activeQuickSlot = parseInt(pill.dataset.slotIdx, 10);
        syncQuickFormFromActiveSlot();
        renderQuickSlotUI();
        renderLivePreview();
      }
    });

    dom.removeActiveSlotBtn.addEventListener('click', () => {
      if (state.isGenerating || state.quickSlots.length <= 1) return;
      state.quickSlots.splice(state.activeQuickSlot, 1);
      if (state.activeQuickSlot >= state.quickSlots.length) {
        state.activeQuickSlot = state.quickSlots.length - 1;
      }
      syncQuickFormFromActiveSlot();
      renderQuickSlotUI();
      renderLivePreview();
    });

    // Quick form inputs update active slot + live preview immediately
    function handleQuickInputChange() {
      const slot = state.quickSlots[state.activeQuickSlot];
      if (!slot) return;
      dom.quickSuccessNote.classList.add('hidden');
      slot.name = dom.quickNameInput.value;
      slot.school = dom.quickSchoolInput.value;
      slot.classVal = dom.quickClassInput.value;
      slot.sectionVal = dom.quickSectionInput.value;
      renderQuickSlotUI();
      renderLivePreview();
    }

    [dom.quickNameInput, dom.quickSchoolInput, dom.quickClassInput, dom.quickSectionInput].forEach((inp) => {
      inp.addEventListener('input', handleQuickInputChange);
    });

    // Quick PDF Download buttons (DIRECT PDF — NO ZIP!)
    dom.quickDownloadPrimaryBtn.addEventListener('click', () => {
      const allIndices = state.quickSlots.map((_, idx) => idx);
      downloadQuickPdfs(allIndices);
    });

    dom.quickDownloadSingleSlotBtn.addEventListener('click', () => {
      downloadQuickPdfs([state.activeQuickSlot]);
    });

    // Preview toolbar navigation
    dom.prevRowBtn.addEventListener('click', () => {
      if (state.inputMode === 'quick') {
        if (state.activeQuickSlot > 0) {
          state.activeQuickSlot--;
          syncQuickFormFromActiveSlot();
          renderQuickSlotUI();
          renderLivePreview();
        }
        return;
      }
      if (state.previewRowIndex > 0) {
        state.previewRowIndex--;
        renderLivePreview();
        renderPreviewTable();
      }
    });

    dom.nextRowBtn.addEventListener('click', () => {
      if (state.inputMode === 'quick') {
        if (state.activeQuickSlot < state.quickSlots.length - 1) {
          state.activeQuickSlot++;
          syncQuickFormFromActiveSlot();
          renderQuickSlotUI();
          renderLivePreview();
        }
        return;
      }
      if (state.bulkDataset && state.previewRowIndex < state.bulkDataset.validRows.length - 1) {
        state.previewRowIndex++;
        renderLivePreview();
        renderPreviewTable();
      }
    });

    dom.jumpLongestBtn.addEventListener('click', () => {
      if (!state.bulkDataset) return;
      state.previewRowIndex = state.bulkDataset.stats.longestNameIndex;
      renderLivePreview();
      renderPreviewTable();
    });

    dom.jumpHindiBtn.addEventListener('click', () => {
      if (!state.bulkDataset || state.bulkDataset.stats.firstHindiIndex < 0) return;
      state.previewRowIndex = state.bulkDataset.stats.firstHindiIndex;
      renderLivePreview();
      renderPreviewTable();
    });

    // Bulk ZIP generation buttons
    dom.startBulkGenerateBtn.addEventListener('click', startBulkGeneration);
    dom.downloadSinglePdfBtn.addEventListener('click', downloadBulkPreviewSinglePdf);

    dom.cancelGenerateBtn.addEventListener('click', () => {
      state.cancelRequested = true;
      dom.cancelGenerateBtn.disabled = true;
      dom.cancelGenerateBtn.textContent = 'Cancelling...';
    });

    dom.downloadZipAgainBtn.addEventListener('click', () => {
      if (state.lastResult && state.lastResult.zipBlob) {
        global.saveAs(state.lastResult.zipBlob, state.lastResult.zipFileName);
      }
    });

    dom.downloadReportOnlyBtn.addEventListener('click', () => {
      if (state.lastResult && state.lastResult.reportCsv) {
        const blob = new Blob([state.lastResult.reportCsv], { type: 'text/csv;charset=utf-8' });
        global.saveAs(blob, 'report.csv');
      }
    });

    dom.regenerateBtn.addEventListener('click', () => invalidateBulkResult());

    // Validation Modal events
    dom.modalCloseBtn.addEventListener('click', hideValidationModal);
    dom.validationModal.addEventListener('click', (e) => {
      if (e.target === dom.validationModal) hideValidationModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !dom.validationModal.classList.contains('hidden')) {
        hideValidationModal();
      }
    });
    dom.modalSwitchToCpdBtn.addEventListener('click', () => {
      hideValidationModal();
      selectTemplate('series1_cpd1', { userTriggered: false });
    });

    if (document.fonts && typeof document.fonts.addEventListener === 'function') {
      document.fonts.addEventListener('loadingdone', () => renderLivePreview());
    }
  }

  function init() {
    cacheDom();
    verifyLibraries();
    dom.certDateInput.value = state.certDateIso;
    bindEvents();
    renderQuickSlotUI();
    selectTemplate('series1_cpd1', { userTriggered: false });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
