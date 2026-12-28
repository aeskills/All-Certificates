(function (global) {
  'use strict';

  const CertGen = (global.CertGen = global.CertGen || {});

  const LONG_EDGE_PT = 841.89; // A4 long edge in PDF points, keeps exact template aspect ratio
  const JPEG_QUALITY = 0.91;
  const UI_YIELD_INTERVAL_MS = 35;

  function yieldToUi() {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }

  function canvasToJpegBytes(canvas, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(
              new Error(
                'Failed to export certificate image from canvas. Serve the app over http://localhost or GitHub Pages.'
              )
            );
            return;
          }
          blob.arrayBuffer().then(
            (buffer) => resolve(new Uint8Array(buffer)),
            (err) => reject(err)
          );
        },
        'image/jpeg',
        quality
      );
    });
  }

  function computePdfPageSize(templateWidth, templateHeight) {
    const isLandscape = templateWidth >= templateHeight;
    if (isLandscape) {
      return {
        orientation: 'landscape',
        width: LONG_EDGE_PT,
        height: LONG_EDGE_PT * (templateHeight / templateWidth),
      };
    }
    return {
      orientation: 'portrait',
      width: LONG_EDGE_PT * (templateWidth / templateHeight),
      height: LONG_EDGE_PT,
    };
  }

  /**
   * Generate a single PDF Blob for one recipient (used for instant "Download This PDF").
   */
  async function generateSinglePdf(options) {
    const { row, templateImg, templateMeta, isoDateStr } = options;

    if (!global.jspdf || !global.jspdf.jsPDF) {
      throw new Error('jsPDF library is not loaded.');
    }
    const { jsPDF } = global.jspdf;
    await CertGen.canvas.ensureFontsLoaded();

    const tplW = templateImg.naturalWidth || templateImg.width;
    const tplH = templateImg.naturalHeight || templateImg.height;
    const pageSpec = computePdfPageSize(tplW, tplH);

    const canvas = document.createElement('canvas');
    canvas.width = tplW;
    canvas.height = tplH;

    CertGen.canvas.renderCertificate(canvas, templateImg, templateMeta, row, isoDateStr);
    const jpegBytes = await canvasToJpegBytes(canvas, JPEG_QUALITY);

    const doc = new jsPDF({
      orientation: pageSpec.orientation,
      unit: 'pt',
      format: [pageSpec.width, pageSpec.height],
      compress: true,
    });
    doc.addImage(jpegBytes, 'JPEG', 0, 0, pageSpec.width, pageSpec.height, undefined, 'FAST');
    const pdfBlob = doc.output('blob');

    canvas.width = 0;
    canvas.height = 0;

    return {
      pdfBlob,
      fileName: row.fileName || `${templateMeta.shortCode}_Certificate.pdf`,
    };
  }

  /**
   * Generate all valid certificates at original resolution, export each as a single-page PDF
   * with matching aspect ratio, organize by school folder inside ZIP, and include report.csv.
   */
  async function generateCertificatesZip(options) {
    const { dataset, templateImg, templateMeta, isoDateStr, isCancelled, onProgress } = options;

    if (!global.jspdf || !global.jspdf.jsPDF) {
      throw new Error('jsPDF library is not loaded. Check your internet connection and reload.');
    }
    if (!global.JSZip) {
      throw new Error('JSZip library is not loaded. Check your internet connection and reload.');
    }

    const { jsPDF } = global.jspdf;
    const validRows = dataset.validRows;
    const total = validRows.length;

    const tplW = templateImg.naturalWidth || templateImg.width;
    const tplH = templateImg.naturalHeight || templateImg.height;
    const pageSpec = computePdfPageSize(tplW, tplH);

    await CertGen.canvas.ensureFontsLoaded();
    if (isCancelled()) {
      return { cancelled: true, completedCount: 0 };
    }

    const offscreenCanvas = document.createElement('canvas');
    offscreenCanvas.width = tplW;
    offscreenCanvas.height = tplH;

    const zip = new global.JSZip();
    const generationNotesByRow = new Map();
    const startTime = performance.now();
    let lastYield = startTime;

    if (onProgress) {
      onProgress({
        phase: 'rendering',
        completed: 0,
        total,
        percent: 0,
        currentRow: validRows[0] || null,
        elapsedMs: 0,
      });
    }
    await yieldToUi();

    for (let i = 0; i < total; i++) {
      if (isCancelled()) {
        return { cancelled: true, completedCount: i };
      }

      const row = validRows[i];
      const renderInfo = CertGen.canvas.renderCertificate(
        offscreenCanvas,
        templateImg,
        templateMeta,
        row,
        isoDateStr
      );

      const shrinkNotes = [];
      if (renderInfo.nameFit && renderInfo.nameFit.wasShrunk) {
        shrinkNotes.push(`Name font auto-shrunk to ${renderInfo.nameFit.fittedSize}px`);
      }
      if (renderInfo.subFit && renderInfo.subFit.wasShrunk) {
        shrinkNotes.push(`School/Class font auto-shrunk to ${renderInfo.subFit.fittedSize}px`);
      }
      if (shrinkNotes.length > 0) {
        generationNotesByRow.set(row.rowNumber, shrinkNotes.join(', '));
      }

      const jpegBytes = await canvasToJpegBytes(offscreenCanvas, JPEG_QUALITY);

      if (isCancelled()) {
        return { cancelled: true, completedCount: i };
      }

      const doc = new jsPDF({
        orientation: pageSpec.orientation,
        unit: 'pt',
        format: [pageSpec.width, pageSpec.height],
        compress: true,
      });

      doc.addImage(jpegBytes, 'JPEG', 0, 0, pageSpec.width, pageSpec.height, undefined, 'FAST');
      const pdfBytes = doc.output('arraybuffer');

      zip.file(row.zipPath, pdfBytes, {
        binary: true,
        compression: 'STORE',
      });

      const completed = i + 1;
      const now = performance.now();
      if (completed === 1 || completed === total || now - lastYield >= UI_YIELD_INTERVAL_MS) {
        lastYield = now;
        if (onProgress) {
          onProgress({
            phase: 'rendering',
            completed,
            total,
            percent: Math.round((completed / total) * 90),
            currentRow: row,
            elapsedMs: now - startTime,
          });
        }
        await yieldToUi();
      }
    }

    if (isCancelled()) {
      return { cancelled: true, completedCount: total };
    }

    const reportCsv = CertGen.utils.buildReportCsv(
      dataset.allRows,
      generationNotesByRow,
      templateMeta.type,
      templateMeta.label
    );
    zip.file('report.csv', reportCsv, { compression: 'DEFLATE' });

    if (onProgress) {
      onProgress({
        phase: 'packaging',
        completed: total,
        total,
        percent: 91,
        currentRow: null,
        elapsedMs: performance.now() - startTime,
      });
    }
    await yieldToUi();

    let lastZipUpdate = performance.now();
    const zipBlob = await zip.generateAsync(
      {
        type: 'blob',
        compression: 'STORE',
      },
      (metadata) => {
        const now = performance.now();
        if (onProgress && (now - lastZipUpdate >= 60 || metadata.percent >= 100)) {
          lastZipUpdate = now;
          onProgress({
            phase: 'packaging',
            completed: total,
            total,
            percent: Math.min(99, Math.round(90 + metadata.percent * 0.1)),
            zipPercent: Math.round(metadata.percent),
            currentRow: null,
            elapsedMs: now - startTime,
          });
        }
      }
    );

    if (isCancelled()) {
      return { cancelled: true, completedCount: total };
    }

    const zipFileName = `Certificates_${templateMeta.shortCode}_${CertGen.utils.formatLocalDate(new Date())}.zip`;
    const durationMs = performance.now() - startTime;

    if (onProgress) {
      onProgress({
        phase: 'done',
        completed: total,
        total,
        percent: 100,
        currentRow: null,
        elapsedMs: durationMs,
      });
    }

    offscreenCanvas.width = 0;
    offscreenCanvas.height = 0;

    return {
      cancelled: false,
      zipBlob,
      zipFileName,
      reportCsv,
      createdCount: total,
      schoolCount: dataset.stats.schoolCount,
      skippedCount: dataset.stats.skippedCount,
      durationMs,
    };
  }

  CertGen.generator = {
    computePdfPageSize,
    generateSinglePdf,
    generateCertificatesZip,
  };
})(window);
