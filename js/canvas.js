(function (global) {
  'use strict';

  const CertGen = (global.CertGen = global.CertGen || {});

  const TEMPLATES = {
    series1_cpd1: {
      id: 'series1_cpd1',
      type: 'cpd',
      shortCode: 'Series1_CPD1',
      label: 'Series 1 — CPD-1 (NEP 2020 & SDGs in Practice)',
      src: 'assets/templates/series1_cpd1.png',
    },
    series1_cpd2: {
      id: 'series1_cpd2',
      type: 'cpd',
      shortCode: 'Series1_CPD2',
      label: 'Series 1 — CPD-2 (Classroom Planning & Organization)',
      src: 'assets/templates/series1_cpd2.png',
    },
    series1_cpd3: {
      id: 'series1_cpd3',
      type: 'cpd',
      shortCode: 'Series1_CPD3',
      label: 'Series 1 — CPD-3 (Building SEL Skills)',
      src: 'assets/templates/series1_cpd3.png',
    },
    series2_cpd1: {
      id: 'series2_cpd1',
      type: 'cpd',
      shortCode: 'Series2_CPD1',
      label: 'Series 2 — CPD-1 (Creative Thinking & AI Pedagogies)',
      src: 'assets/templates/series2_cpd1.png',
    },
    series2_cpd2: {
      id: 'series2_cpd2',
      type: 'cpd',
      shortCode: 'Series2_CPD2',
      label: 'Series 2 — CPD-2 (SEL 2.0: Digital Creativity & AI)',
      src: 'assets/templates/series2_cpd2.png',
    },
    series2_cpd3: {
      id: 'series2_cpd3',
      type: 'cpd',
      shortCode: 'Series2_CPD3',
      label: 'Series 2 — CPD-3 (AI Foundations for Teachers)',
      src: 'assets/templates/series2_cpd3.png',
    },
    dsaic: {
      id: 'dsaic',
      type: 'dsaic',
      shortCode: 'DSAIC',
      label: 'DSAIC — Creative Activity (Students)',
      src: 'assets/templates/dsaic.png',
    },
  };

  // Exact pixel-verified layouts for all 6 CPD templates (2400x1719) & DSAIC template (1600x1000)
  const LAYOUTS = {
    cpd: {
      baseW: 2400,
      baseH: 1719,
      nameMask: { x: 560, y: 908, w: 1280, h: 152 },
      subMask: { x: 180, y: 1084, w: 2040, h: 90 },
      dateGradientStrip: { sampleY: 1566, x: 1470, y: 1570, w: 600, h: 68 },
      name: {
        centerX: 1198,
        centerY: 980,
        maxWidth: 1165,
        color: '#1A1A1A',
        latinStyle: '400',
        latinFont: '"Parisienne", "Noto Sans Devanagari", cursive',
        latinSize: 124,
        hindiStyle: '600',
        hindiFont: '"Noto Serif Devanagari", "Noto Sans Devanagari", serif',
        hindiSize: 84,
        minSize: 32,
      },
      sub: {
        centerX: 1198,
        centerY: 1120,
        maxWidth: 1920,
        color: '#1A1A1A',
        style: '600',
        font: '"Inter", "Noto Sans Devanagari", sans-serif',
        size: 46,
        minSize: 22,
      },
      date: {
        align: 'center',
        x: 1770,
        y: 1603,
        color: '#FFFFFF',
        style: '700',
        font: '"Inter", sans-serif',
        size: 48,
      },
    },
    dsaic: {
      baseW: 1600,
      baseH: 1000,
      nameMask: { x: 340, y: 492, w: 920, h: 86 },
      subMask: { x: 150, y: 600, w: 1300, h: 72 },
      dateGradientStrip: { sampleY: 890, x: 840, y: 896, w: 730, h: 48 },
      name: {
        centerX: 800,
        centerY: 536,
        maxWidth: 760,
        color: '#161B33',
        latinStyle: 'italic 700',
        latinFont: '"Playfair Display", "Noto Serif Devanagari", Georgia, serif',
        latinSize: 62,
        hindiStyle: '700',
        hindiFont: '"Noto Serif Devanagari", "Noto Sans Devanagari", serif',
        hindiSize: 50,
        minSize: 22,
      },
      sub: {
        centerX: 800,
        centerY: 624,
        maxWidth: 1180,
        color: '#1E2438',
        style: '400',
        font: '"Inter", "Noto Sans Devanagari", sans-serif',
        size: 26,
        minSize: 14,
      },
      date: {
        align: 'right',
        x: 1532,
        y: 917,
        color: '#FFFFFF',
        style: '700',
        font: '"Inter", sans-serif',
        size: 24,
      },
    },
  };

  const imageCache = new Map();

  function getTemplateMeta(templateId) {
    return TEMPLATES[templateId] || TEMPLATES.series1_cpd1;
  }

  function loadTemplateImage(templateId) {
    const meta = getTemplateMeta(templateId);
    if (imageCache.has(meta.id)) {
      return Promise.resolve(imageCache.get(meta.id));
    }
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        if (!img.naturalWidth || !img.naturalHeight) {
          reject(new Error(`Template "${meta.label}" loaded with invalid dimensions.`));
          return;
        }
        imageCache.set(meta.id, img);
        resolve(img);
      };
      img.onerror = () => {
        reject(
          new Error(
            `Could not load template image "${meta.src}". Make sure assets/templates/ is present and served via localhost or GitHub Pages.`
          )
        );
      };
      img.src = meta.src;
    });
  }

  function measureTextSpan(ctx, text) {
    const metrics = ctx.measureText(text);
    const bboxWidth =
      typeof metrics.actualBoundingBoxLeft === 'number' &&
      typeof metrics.actualBoundingBoxRight === 'number'
        ? metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight
        : 0;
    return Math.max(metrics.width, bboxWidth);
  }

  function fitText(ctx, text, style, fontFamily, targetSize, minSize, maxWidthPx) {
    const startSize = Math.max(minSize, Math.round(targetSize));
    const safeMax = Math.max(80, maxWidthPx - 14);

    ctx.font = `${style} ${startSize}px ${fontFamily}`;
    let width = measureTextSpan(ctx, text);

    if (width <= safeMax) {
      return { fittedSize: startSize, wasShrunk: false, measuredWidth: width };
    }

    let size = Math.max(
      minSize,
      Math.min(startSize - 1, Math.floor((startSize * safeMax) / width) + 1)
    );

    while (size > minSize) {
      ctx.font = `${style} ${size}px ${fontFamily}`;
      width = measureTextSpan(ctx, text);
      if (width <= safeMax) break;
      size--;
    }

    ctx.font = `${style} ${size}px ${fontFamily}`;
    width = measureTextSpan(ctx, text);
    return {
      fittedSize: size,
      wasShrunk: size < startSize,
      measuredWidth: width,
    };
  }

  function formatCpdSchoolLine(schoolName) {
    const clean = (schoolName || '').trim();
    if (!clean) return '';
    if (/^of\s+/i.test(clean)) return clean;
    return `of ${clean}`;
  }

  /**
   * Render a certificate onto `canvas` at original template resolution.
   * Supports all 6 CPD templates (Teacher Name + of School Name + DD-MM-YYYY)
   * and the DSAIC Student template (Student Name + School, Class [10 / 10-A] + Award Date).
   */
  function renderCertificate(canvas, templateImg, templateMeta, row, isoDateStr) {
    const layout = LAYOUTS[templateMeta.type] || LAYOUTS.cpd;
    const w = templateImg.naturalWidth || templateImg.width;
    const h = templateImg.naturalHeight || templateImg.height;
    const sx = w / layout.baseW;
    const sy = h / layout.baseH;

    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;

    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(templateImg, 0, 0, w, h);

    // Always render the chosen Award Date seamlessly over the horizontal gradient footer
    if (isoDateStr && layout.dateGradientStrip) {
      const g = layout.dateGradientStrip;
      ctx.drawImage(
        templateImg,
        Math.floor(g.x * sx),
        Math.floor(g.sampleY * sy),
        Math.ceil(g.w * sx),
        1,
        Math.floor(g.x * sx),
        Math.floor(g.y * sy),
        Math.ceil(g.w * sx),
        Math.ceil(g.h * sy)
      );

      const dSpec = layout.date;
      const dateText =
        templateMeta.type === 'dsaic'
          ? `The certificate is awarded on: ${CertGen.utils.formatDateLong(isoDateStr)}`
          : CertGen.utils.formatDateDDMMYYYY(isoDateStr);

      ctx.save();
      ctx.fillStyle = dSpec.color;
      ctx.textAlign = dSpec.align;
      ctx.textBaseline = 'middle';
      ctx.font = `${dSpec.style} ${Math.round(dSpec.size * sy)}px ${dSpec.font}`;
      ctx.fillText(dateText, dSpec.x * sx, dSpec.y * sy);
      ctx.restore();
    }

    // When no recipient row is loaded yet:
    // - CPD templates already have clean "Teacher Name" / "of School Name" placeholders baked in.
    // - DSAIC template has sample text ("Ashish Dokwal" / "NPS, Class 10") baked in, so replace it
    //   with clean generic placeholders ("Student Name" / "School Name, Class") in the preview.
    const effectiveRow =
      row ||
      (templateMeta.type === 'dsaic'
        ? { personName: 'Student Name', schoolName: 'School Name', className: 'Class', sectionName: '', isPlaceholder: true }
        : null);

    if (!effectiveRow) {
      return { nameFit: null, subFit: null };
    }

    // Mask placeholder name & subtitle on pure white center background
    ctx.fillStyle = '#FFFFFF';
    const nm = layout.nameMask;
    ctx.fillRect(Math.floor(nm.x * sx), Math.floor(nm.y * sy), Math.ceil(nm.w * sx), Math.ceil(nm.h * sy));
    const sm = layout.subMask;
    ctx.fillRect(Math.floor(sm.x * sx), Math.floor(sm.y * sy), Math.ceil(sm.w * sx), Math.ceil(sm.h * sy));

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Draw Recipient Name (Teacher or Student)
    const nameText = effectiveRow.personName || effectiveRow.teacherName || '';
    const isHindiName = CertGen.utils && CertGen.utils.containsDevanagari(nameText);
    const nSpec = layout.name;
    const nStyle = isHindiName ? nSpec.hindiStyle : nSpec.latinStyle;
    const nFont = isHindiName ? nSpec.hindiFont : nSpec.latinFont;
    const nSize = (isHindiName ? nSpec.hindiSize : nSpec.latinSize) * sy;

    const nameFit = fitText(ctx, nameText, nStyle, nFont, nSize, nSpec.minSize * sy, nSpec.maxWidth * sx);
    ctx.fillStyle = nSpec.color;
    ctx.font = `${nStyle} ${nameFit.fittedSize}px ${nFont}`;
    ctx.fillText(nameText, nSpec.centerX * sx, nSpec.centerY * sy);

    // Draw Subtitle ("of School Name" for CPD, or "School, Class 10[-A]" for DSAIC)
    let subText;
    if (effectiveRow.isPlaceholder && templateMeta.type === 'dsaic') {
      subText = 'School Name, Class';
    } else if (templateMeta.type === 'dsaic') {
      subText = CertGen.utils.formatDsaicSchoolClassLine(
        effectiveRow.schoolName,
        effectiveRow.className,
        effectiveRow.sectionName
      );
    } else {
      subText = formatCpdSchoolLine(effectiveRow.schoolName);
    }

    const sSpec = layout.sub;
    const subFit = fitText(
      ctx,
      subText,
      sSpec.style,
      sSpec.font,
      sSpec.size * sy,
      sSpec.minSize * sy,
      sSpec.maxWidth * sx
    );
    ctx.fillStyle = sSpec.color;
    ctx.font = `${sSpec.style} ${subFit.fittedSize}px ${sSpec.font}`;
    ctx.fillText(subText, sSpec.centerX * sx, sSpec.centerY * sy);

    ctx.restore();
    return { nameFit, subFit };
  }

  async function ensureFontsLoaded() {
    if (!document.fonts || typeof document.fonts.load !== 'function') return;
    const requests = [
      document.fonts.load('400 72px "Parisienne"'),
      document.fonts.load('italic 700 60px "Playfair Display"'),
      document.fonts.load('400 32px "Inter"'),
      document.fonts.load('600 44px "Inter"'),
      document.fonts.load('700 44px "Inter"'),
      document.fonts.load('400 44px "Noto Sans Devanagari"'),
      document.fonts.load('600 60px "Noto Serif Devanagari"'),
      document.fonts.load('700 60px "Noto Serif Devanagari"'),
    ];
    try {
      await Promise.race([
        Promise.allSettled(requests),
        new Promise((resolve) => setTimeout(resolve, 2500)),
      ]);
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 1000)),
      ]);
    } catch (_err) {
      // Proceed with loaded fonts
    }
  }

  CertGen.canvas = {
    TEMPLATES,
    LAYOUTS,
    getTemplateMeta,
    loadTemplateImage,
    renderCertificate,
    ensureFontsLoaded,
  };
})(window);
