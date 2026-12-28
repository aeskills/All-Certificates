(function (global) {
  'use strict';

  const CertGen = (global.CertGen = global.CertGen || {});

  const INVALID_FS_CHARS_RE = /[\\/:*?"<>|\x00-\x1F\x7F]+/g;
  const WINDOWS_RESERVED_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
  const DEVANAGARI_RE = /[\u0900-\u097F]/;

  const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];

  const HONORIFICS_MAP = {
    dr: 'Dr', mr: 'Mr', mrs: 'Mrs', ms: 'Ms', miss: 'Miss', prof: 'Prof',
    smt: 'Smt', shri: 'Shri', sh: 'Sh', kum: 'Kum', km: 'Km', er: 'Er',
    md: 'Md', rev: 'Rev', fr: 'Fr', sr: 'Sr', jr: 'Jr', pt: 'Pt',
  };

  const SCHOOL_ABBREV_MAP = {
    st: 'St', sr: 'Sr', sec: 'Sec', govt: 'Govt', no: 'No', pt: 'Pt',
    smt: 'Smt', dr: 'Dr', sh: 'Sh', mt: 'Mt', dist: 'Dist', distt: 'Distt',
    hr: 'Hr', jr: 'Jr', int: 'Int', intl: 'Intl', pub: 'Pub', sch: 'Sch',
  };

  const SCHOOL_ACRONYMS = new Set([
    'DAV', 'DPS', 'KVS', 'KV', 'CBSE', 'ICSE', 'NCERT', 'SCERT', 'DIET',
    'IIT', 'NIT', 'IIIT', 'AIIMS', 'NVS', 'JNV', 'PM', 'CM', 'AVM',
    'APS', 'CMS', 'BMS', 'ABC', 'NPS', 'NEP', 'SDG', 'CPD', 'DSAIC',
    'IT', 'AI', 'STEM', 'UP', 'MP', 'HP', 'AP', 'TN', 'UK', 'USA', 'UAE',
    'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X',
  ]);

  const SCHOOL_MINOR_WORDS = new Set([
    'of', 'and', 'for', 'in', 'at', 'the', 'to', 'by', 'on', 'de', 'la', '&',
  ]);

  const textEncoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  const graphemeSegmenter =
    typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
      ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
      : null;

  function cleanText(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/\uFEFF/g, '')
      .replace(/[\s\u00A0]+/g, ' ')
      .trim();
  }

  function utf8ByteLength(str) {
    if (textEncoder) return textEncoder.encode(str).length;
    return unescape(encodeURIComponent(str)).length;
  }

  function splitGraphemes(str) {
    if (graphemeSegmenter) {
      return Array.from(graphemeSegmenter.segment(str), (s) => s.segment);
    }
    return Array.from(str);
  }

  function truncateGraphemeSafe(str, maxChars, maxBytes) {
    if (!str) return '';
    if (str.length <= maxChars && utf8ByteLength(str) <= maxBytes) return str;
    const graphemes = splitGraphemes(str);
    let out = '';
    let bytes = 0;
    for (let i = 0; i < graphemes.length; i++) {
      const g = graphemes[i];
      const gBytes = utf8ByteLength(g);
      if (out.length + g.length > maxChars || bytes + gBytes > maxBytes) break;
      out += g;
      bytes += gBytes;
    }
    return out;
  }

  function stripInvalidFileChars(str) {
    return cleanText(str)
      .replace(INVALID_FS_CHARS_RE, '')
      .replace(/[\s\u00A0]+/g, ' ')
      .replace(/^[.\s]+|[.\s]+$/g, '');
  }

  function sanitizeFolderName(schoolName) {
    let safe = stripInvalidFileChars(schoolName);
    safe = truncateGraphemeSafe(safe, 60, 160).replace(/[.\s_-]+$/g, '').trim();
    if (!safe) safe = 'Unnamed School';
    if (WINDOWS_RESERVED_RE.test(safe)) safe = '_' + safe;
    return safe;
  }

  function sanitizeFilePart(value, maxChars, maxBytes, fallback) {
    let safe = stripInvalidFileChars(value)
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^[._]+|[._]+$/g, '');
    safe = truncateGraphemeSafe(safe, maxChars, maxBytes).replace(/[._-]+$/g, '');
    if (!safe) safe = fallback;
    if (WINDOWS_RESERVED_RE.test(safe)) safe = '_' + safe;
    return safe;
  }

  function formatLocalDate(date) {
    const d = date || new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  /**
   * Format YYYY-MM-DD date string for CPD certificates ("DD-MM-YYYY").
   */
  function formatDateDDMMYYYY(isoDateStr) {
    const m = String(isoDateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) {
      const d = new Date();
      return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
    }
    return `${m[3]}-${m[2]}-${m[1]}`;
  }

  /**
   * Format YYYY-MM-DD date string for DSAIC certificates ("21 December 2026").
   */
  function formatDateLong(isoDateStr) {
    const m = String(isoDateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) {
      const d = new Date();
      return `${d.getDate()} ${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
    }
    const dayNum = parseInt(m[3], 10);
    const monthIdx = Math.max(0, Math.min(11, parseInt(m[2], 10) - 1));
    return `${dayNum} ${MONTH_NAMES[monthIdx]} ${m[1]}`;
  }

  function containsDevanagari(str) {
    return DEVANAGARI_RE.test(str || '');
  }

  function toTitleWord(word) {
    if (!word) return '';
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  }

  function needsCaseFix(word) {
    if (!/[A-Za-z]/.test(word)) return false;
    const isAllUpper = word === word.toUpperCase() && word !== word.toLowerCase();
    const isAllLower = word === word.toLowerCase() && word !== word.toUpperCase();
    const isInvertedCaps = /^[a-z][A-Z]/.test(word);
    const isDoubleLeadingCap = /^[A-Z]{2,}[a-z]/.test(word);
    return isAllUpper || isAllLower || isInvertedCaps || isDoubleLeadingCap;
  }

  function formatCompoundNameWord(word) {
    const parts = word.split(/([-'])/);
    return parts
      .map((part, idx) => {
        if (part === '-' || part === "'") return part;
        if (!/[A-Za-z]/.test(part)) return part;
        if (idx >= 2 && parts[idx - 1] === "'") {
          const prev = parts[idx - 2] || '';
          const lowerPart = part.toLowerCase();
          if (prev.length >= 2 && ['s', 't', 'd', 'll', 're', 've', 'm'].includes(lowerPart)) {
            return lowerPart;
          }
        }
        return needsCaseFix(part) ? toTitleWord(part) : part;
      })
      .join('');
  }

  /**
   * Normalize a teacher or student name into crisp certificate Title Case.
   */
  function formatPersonName(rawName) {
    let cleaned = cleanText(rawName);
    if (!cleaned) return '';

    cleaned = cleaned.replace(
      /\b(dr|mr|mrs|ms|prof|smt|kum|km|er|md|rev|fr|pt)\.(?=[A-Za-z])/gi,
      '$1. '
    );
    cleaned = cleaned.replace(/\b([A-Za-z](?:\.[A-Za-z])*)\.(?=[A-Za-z]{2,}\b)/g, '$1. ');
    cleaned = cleaned.replace(/\s+/g, ' ').trim();

    return cleaned
      .split(' ')
      .map((token) => {
        if (!/[A-Za-z]/.test(token)) return token;
        if (/^[A-Za-z](\.[A-Za-z])+\.?$/.test(token)) return token.toUpperCase();
        if (/^[A-Za-z]\.?$/.test(token)) return token.toUpperCase();
        const dotMatch = token.match(/^([A-Za-z]+)(\.?)$/);
        if (dotMatch) {
          const lower = dotMatch[1].toLowerCase();
          if (HONORIFICS_MAP[lower]) return HONORIFICS_MAP[lower] + dotMatch[2];
        }
        return formatCompoundNameWord(token);
      })
      .join(' ');
  }

  /**
   * Normalize a school name into certificate-ready Title Case while keeping acronyms intact.
   */
  function formatSchoolName(rawSchool) {
    let cleaned = cleanText(rawSchool);
    if (!cleaned) return '';

    cleaned = cleaned.replace(/\s*,\s*/g, ', ').replace(/\s+/g, ' ').trim();
    const tokens = cleaned.split(' ');

    if (tokens.length === 1 && /^[A-Z0-9.&-]{2,6}$/.test(tokens[0]) && /[A-Z]/.test(tokens[0])) {
      return tokens[0];
    }

    return tokens
      .map((token, idx) => {
        if (!/[A-Za-z]/.test(token)) return token;
        const pMatch = token.match(/^([^A-Za-z0-9]*)([A-Za-z0-9.'&-]+?)([^A-Za-z0-9.]*\.?[^A-Za-z0-9.]*)$/);
        if (!pMatch) return token;

        const lead = pMatch[1];
        let core = pMatch[2];
        let trail = pMatch[3];
        if (trail.startsWith('.') && !core.endsWith('.')) {
          core += '.';
          trail = trail.slice(1);
        }

        if (/^[A-Za-z](\.[A-Za-z])+\.?$/.test(core)) {
          return lead + core.toUpperCase() + trail;
        }

        const bareAlpha = core.replace(/\.$/, '');
        const hasDot = core.endsWith('.');
        const lowerBare = bareAlpha.toLowerCase();
        const upperBare = bareAlpha.toUpperCase();

        if (SCHOOL_ABBREV_MAP[lowerBare] && (hasDot || lowerBare === 'st' || lowerBare === 'govt')) {
          return lead + SCHOOL_ABBREV_MAP[lowerBare] + (hasDot ? '.' : '') + trail;
        }

        const isAllUpperCore = bareAlpha === upperBare && bareAlpha !== lowerBare;
        if (isAllUpperCore && SCHOOL_ACRONYMS.has(upperBare)) {
          return lead + upperBare + (hasDot ? '.' : '') + trail;
        }

        if (
          isAllUpperCore &&
          bareAlpha.length >= 2 &&
          bareAlpha.length <= 5 &&
          !/[AEIOU]/.test(upperBare) &&
          !SCHOOL_ABBREV_MAP[lowerBare]
        ) {
          return lead + upperBare + (hasDot ? '.' : '') + trail;
        }

        if (idx > 0 && !hasDot && SCHOOL_MINOR_WORDS.has(lowerBare)) {
          return lead + lowerBare + trail;
        }

        if (bareAlpha.length === 1) {
          return lead + upperBare + (hasDot ? '.' : '') + trail;
        }

        return lead + formatCompoundNameWord(bareAlpha) + (hasDot ? '.' : '') + trail;
      })
      .join(' ');
  }

  /**
   * Normalize a student's Class value (strips redundant "Class"/"Grade"/"Std" prefix
   * so we never render "Class Class 10", uppercases Roman numerals like "ix" -> "IX").
   */
  function formatClassValue(rawClass) {
    let s = cleanText(rawClass);
    if (!s) return '';
    s = s.replace(/^(class|grade|std\.?|standard)\s*[-:.]?\s*/i, '').trim();
    if (/^(i|ii|iii|iv|v|vi|vii|viii|ix|x|xi|xii)$/i.test(s)) {
      return s.toUpperCase();
    }
    // e.g. "10th" -> "10", "10a" -> "10A"
    if (/^\d{1,2}(st|nd|rd|th)$/i.test(s)) {
      return s.replace(/(st|nd|rd|th)$/i, '');
    }
    if (/^\d{1,2}\s*-?\s*[a-z]$/i.test(s)) {
      return s.replace(/\s+/g, '').toUpperCase();
    }
    return s;
  }

  /**
   * Normalize an optional student Section value (strips "Sec"/"Section", uppercases single letters).
   */
  function formatSectionValue(rawSection) {
    let s = cleanText(rawSection);
    if (!s || /^(-|n\/a|na|none|nil)$/i.test(s)) return '';
    s = s.replace(/^(sec\.?|section)\s*[-:.]?\s*/i, '').trim();
    if (/^[a-z]{1,2}$/i.test(s)) return s.toUpperCase();
    return needsCaseFix(s) ? toTitleWord(s) : s;
  }

  /**
   * Build the DSAIC subtitle line cleanly:
   * - Section present: "NPS, Class 10-A"
   * - Section empty:   "NPS, Class 10"
   */
  function formatDsaicSchoolClassLine(schoolName, classVal, sectionVal) {
    const cleanSchool = schoolName || '';
    const cleanClass = formatClassValue(classVal);
    const cleanSec = formatSectionValue(sectionVal);
    if (!cleanClass) return cleanSchool;
    const classPart = cleanSec ? `Class ${cleanClass}-${cleanSec}` : `Class ${cleanClass}`;
    return cleanSchool ? `${cleanSchool}, ${classPart}` : classPart;
  }

  /**
   * Auto-detect Name, School Name, Class, and Section column indices from spreadsheet headers.
   */
  function autoDetectColumns(headers, mode) {
    const isDsaic = mode === 'dsaic';
    const normalized = headers.map((h) =>
      cleanText(h)
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .toLowerCase()
        .replace(/[_\-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    );

    function scoreName(h) {
      if (!h) return -1;
      if (isDsaic) {
        if (h === 'student name' || h === 'name of student' || h === 'name of the student' || h === 'छात्र का नाम' || h === 'विद्यार्थी का नाम') return 105;
        if (h === 'student' || h === 'participant name' || h === 'full name' || h === 'name' || h === 'नाम') return 90;
        if (h.includes('student') && !h.includes('id') && !h.includes('school') && !h.includes('class')) return 85;
      } else {
        if (h === 'teacher name' || h === 'name of teacher' || h === 'educator name' || h === 'शिक्षक का नाम') return 105;
        if (h === 'teacher' || h === 'faculty name' || h === 'instructor name' || h === 'शिक्षक') return 92;
      }
      if (h === 'full name' || h === 'participant name' || h === 'name' || h === 'नाम') return 80;
      if (h.includes('teacher') && !h.includes('school') && !h.includes('id') && !h.includes('phone') && !h.includes('email')) return 85;
      if (h.includes('name') && !h.includes('school') && !h.includes('college') && !h.includes('institution') && !h.includes('file') && !h.includes('district') && !h.includes('principal') && !h.includes('class') && !h.includes('section')) return 65;
      return -1;
    }

    function scoreSchool(h) {
      if (!h) return -1;
      if (h === 'school name' || h === 'name of school' || h === 'name of your school' || h === 'विद्यालय का नाम' || h === 'स्कूल का नाम') return 100;
      if (h === 'school' || h === 'institution name' || h === 'college name' || h === 'विद्यालय' || h === 'स्कूल') return 90;
      if (h === 'institution' || h === 'academy' || h === 'vidyalaya' || h === 'organization') return 75;
      if (h.includes('school') && !h.includes('code') && !h.includes('id') && !h.includes('address') && !h.includes('phone')) return 85;
      if (h.includes('विद्यालय') || h.includes('स्कूल') || h.includes('vidyalaya')) return 85;
      if (h.includes('institution') || h.includes('college') || h.includes('academy')) return 65;
      return -1;
    }

    function scoreClass(h) {
      if (!h) return -1;
      if (h === 'class' || h === 'student class' || h === 'grade' || h === 'std' || h === 'standard' || h === 'कक्षा') return 100;
      if (h === 'class name' || h === 'class/grade' || h === 'class / grade' || h === 'class and section' || h === 'class & section') return 90;
      if ((h.includes('class') || h.includes('grade') || h.includes('कक्षा')) && !h.includes('teacher') && !h.includes('room')) return 80;
      return -1;
    }

    function scoreSection(h) {
      if (!h) return -1;
      if (h === 'section' || h === 'sec' || h === 'student section' || h === 'division' || h === 'वर्ग' || h === 'सेक्शन') return 100;
      if (h.includes('section') && !h.includes('class')) return 85;
      return -1;
    }

    const used = new Set();
    function pickBest(scorer) {
      let bestIdx = -1;
      let bestScore = -1;
      for (let i = 0; i < normalized.length; i++) {
        if (used.has(i)) continue;
        const sc = scorer(normalized[i]);
        if (sc > bestScore) {
          bestScore = sc;
          bestIdx = i;
        }
      }
      if (bestIdx !== -1) used.add(bestIdx);
      return bestIdx;
    }

    const nameIndex = pickBest(scoreName);
    const schoolIndex = pickBest(scoreSchool);
    const classIndex = isDsaic ? pickBest(scoreClass) : -1;
    const sectionIndex = isDsaic ? pickBest(scoreSection) : -1;

    const autoDetected = isDsaic
      ? nameIndex !== -1 && schoolIndex !== -1 && classIndex !== -1
      : nameIndex !== -1 && schoolIndex !== -1;

    return {
      nameIndex,
      schoolIndex,
      classIndex,
      sectionIndex,
      autoDetected,
    };
  }

  /**
   * Process raw spreadsheet or quick-entry rows according to selected mode ('cpd' or 'dsaic').
   * Enforces required fields (CPD: Name + School; DSAIC: Name + School + Class, optional Section),
   * case-insensitive school grouping, safe filenames with Hindi support, and _2/_3 duplicates.
   */
  function processDataset(rawRows, mapping, mode) {
    const isDsaic = mode === 'dsaic';
    const nameColIdx = typeof mapping === 'object' ? mapping.nameColIdx : mapping;
    const schoolColIdx = typeof mapping === 'object' ? mapping.schoolColIdx : arguments[2];
    const classColIdx = typeof mapping === 'object' ? mapping.classColIdx : -1;
    const sectionColIdx = typeof mapping === 'object' ? mapping.sectionColIdx : -1;

    const validRows = [];
    const skippedRows = [];
    const allRows = [];

    const schoolGroupsMap = new Map();
    const usedFolderNames = new Map();
    const usedFilesPerSchool = new Map();
    const stemCountsPerSchool = new Map();

    let duplicateCount = 0;

    for (let i = 0; i < rawRows.length; i++) {
      const entry = rawRows[i];
      const rowNumber = entry.rowNumber;
      const cells = entry.cells || [];

      const rawName = nameColIdx >= 0 ? cells[nameColIdx] : '';
      const rawSchool = schoolColIdx >= 0 ? cells[schoolColIdx] : '';
      const rawClass = isDsaic && classColIdx >= 0 ? cells[classColIdx] : '';
      const rawSection = isDsaic && sectionColIdx >= 0 ? cells[sectionColIdx] : '';

      const personName = formatPersonName(rawName);
      const schoolName = formatSchoolName(rawSchool);
      const className = isDsaic ? formatClassValue(rawClass) : '';
      const sectionName = isDsaic ? formatSectionValue(rawSection) : '';

      const missing = [];
      if (!personName) missing.push(isDsaic ? 'Student Name' : 'Teacher Name');
      if (!schoolName) missing.push('School Name');
      if (isDsaic && !className) missing.push('Class');

      if (missing.length > 0) {
        const skipped = {
          rowNumber,
          teacherName: personName,
          personName,
          schoolName,
          className,
          sectionName,
          status: 'Skipped',
          reason: `Missing ${missing.join(' & ')}`,
        };
        skippedRows.push(skipped);
        allRows.push(skipped);
        continue;
      }

      const schoolKey = schoolName.toLocaleLowerCase();
      let group = schoolGroupsMap.get(schoolKey);
      if (!group) {
        let folderBase = sanitizeFolderName(schoolName);
        let folderName = folderBase;
        let suffix = 2;
        while (usedFolderNames.has(folderName.toLocaleLowerCase())) {
          const suffixStr = `_${suffix}`;
          folderName =
            truncateGraphemeSafe(folderBase, 60 - suffixStr.length, 160 - suffixStr.length) +
            suffixStr;
          suffix++;
        }
        usedFolderNames.set(folderName.toLocaleLowerCase(), schoolKey);

        group = {
          schoolKey,
          canonicalName: schoolName,
          folderName,
          count: 0,
        };
        schoolGroupsMap.set(schoolKey, group);
        usedFilesPerSchool.set(schoolKey, new Set());
        stemCountsPerSchool.set(schoolKey, new Map());
      }

      const namePart = sanitizeFilePart(personName, 50, 120, isDsaic ? 'Unnamed_Student' : 'Unnamed_Teacher');
      const schoolPart = sanitizeFilePart(group.canonicalName, 45, 105, 'Unnamed_School');
      let baseStem;
      if (isDsaic) {
        const classToken = sectionName ? `${className}-${sectionName}` : className;
        const classPart = sanitizeFilePart(classToken, 16, 32, 'Class');
        baseStem = `${namePart}_${classPart}_${schoolPart}`;
      } else {
        baseStem = `${namePart}_${schoolPart}`;
      }
      const baseStemLower = baseStem.toLocaleLowerCase();

      const usedFiles = usedFilesPerSchool.get(schoolKey);
      const stemCounts = stemCountsPerSchool.get(schoolKey);

      const prevCount = stemCounts.get(baseStemLower) || 0;
      let duplicateIndex = prevCount + 1;
      let candidateName =
        duplicateIndex === 1 ? `${baseStem}.pdf` : `${baseStem}_${duplicateIndex}.pdf`;

      while (usedFiles.has(candidateName.toLocaleLowerCase())) {
        duplicateIndex++;
        candidateName = `${baseStem}_${duplicateIndex}.pdf`;
      }

      stemCounts.set(baseStemLower, duplicateIndex);
      usedFiles.add(candidateName.toLocaleLowerCase());

      const isDuplicate = duplicateIndex > 1;
      if (isDuplicate) duplicateCount++;

      group.count++;

      const valid = {
        rowNumber,
        teacherName: personName,
        personName,
        schoolName,
        canonicalSchoolName: group.canonicalName,
        className,
        sectionName,
        schoolKey,
        schoolFolder: group.folderName,
        fileName: candidateName,
        zipPath: `${group.folderName}/${candidateName}`,
        isDuplicate,
        duplicateIndex,
        status: 'Valid',
        reason: isDuplicate ? `Duplicate in school (saved as _${duplicateIndex})` : '',
      };

      validRows.push(valid);
      allRows.push(valid);
    }

    const schools = Array.from(schoolGroupsMap.values()).sort((a, b) =>
      a.canonicalName.localeCompare(b.canonicalName, undefined, { sensitivity: 'base' })
    );

    let longestNameIndex = 0;
    let longestSchoolIndex = 0;
    let firstHindiIndex = -1;

    for (let i = 0; i < validRows.length; i++) {
      const r = validRows[i];
      if (r.personName.length > validRows[longestNameIndex].personName.length) {
        longestNameIndex = i;
      }
      if (r.schoolName.length > validRows[longestSchoolIndex].schoolName.length) {
        longestSchoolIndex = i;
      }
      if (
        firstHindiIndex === -1 &&
        (containsDevanagari(r.personName) || containsDevanagari(r.schoolName))
      ) {
        firstHindiIndex = i;
      }
    }

    return {
      validRows,
      skippedRows,
      allRows,
      schools,
      stats: {
        totalInputRows: rawRows.length,
        validCount: validRows.length,
        skippedCount: skippedRows.length,
        schoolCount: schools.length,
        duplicateCount,
        longestNameIndex,
        longestTeacherIndex: longestNameIndex,
        longestSchoolIndex,
        firstHindiIndex,
      },
    };
  }

  function escapeCsvCell(value) {
    const s = value === null || value === undefined ? '' : String(value);
    if (/[",\r\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function buildReportCsv(allRows, generationNotesByRow, mode, templateLabel) {
    const isDsaic = mode === 'dsaic';
    const notesMap = generationNotesByRow || new Map();

    const header = isDsaic
      ? ['Row Number', 'Template', 'Student Name', 'School Name', 'Class', 'Section', 'School Folder', 'Output File', 'Status', 'Note']
      : ['Row Number', 'Template', 'Teacher Name', 'School Name', 'School Folder', 'Output File', 'Status', 'Note'];

    const lines = [header.map(escapeCsvCell).join(',')];

    for (let i = 0; i < allRows.length; i++) {
      const r = allRows[i];
      const tpl = templateLabel || '';
      if (r.status === 'Skipped') {
        const row = isDsaic
          ? [r.rowNumber, tpl, r.personName, r.schoolName, r.className || '', r.sectionName || '', '', '', 'Skipped', r.reason]
          : [r.rowNumber, tpl, r.personName, r.schoolName, '', '', 'Skipped', r.reason];
        lines.push(row.map(escapeCsvCell).join(','));
      } else {
        const notes = [];
        if (r.isDuplicate) {
          notes.push(`Duplicate name in school; saved with suffix _${r.duplicateIndex}`);
        }
        const genNote = notesMap.get(r.rowNumber);
        if (genNote) notes.push(genNote);

        const row = isDsaic
          ? [r.rowNumber, tpl, r.personName, r.schoolName, r.className || '', r.sectionName || '', r.schoolFolder, r.zipPath, 'Created', notes.join('; ')]
          : [r.rowNumber, tpl, r.personName, r.schoolName, r.schoolFolder, r.zipPath, 'Created', notes.join('; ')];
        lines.push(row.map(escapeCsvCell).join(','));
      }
    }

    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  function formatFileSize(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function formatDuration(ms) {
    const totalSec = Math.max(0, Math.round(ms / 1000));
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    if (mins === 0) return `${secs}s`;
    return `${mins}m ${secs}s`;
  }

  CertGen.utils = {
    cleanText,
    formatPersonName,
    formatTeacherName: formatPersonName,
    formatSchoolName,
    formatClassValue,
    formatSectionValue,
    formatDsaicSchoolClassLine,
    utf8ByteLength,
    splitGraphemes,
    truncateGraphemeSafe,
    stripInvalidFileChars,
    sanitizeFolderName,
    sanitizeFilePart,
    formatLocalDate,
    formatDateDDMMYYYY,
    formatDateLong,
    containsDevanagari,
    autoDetectColumns,
    processDataset,
    escapeCsvCell,
    buildReportCsv,
    formatFileSize,
    formatDuration,
  };
})(window);
