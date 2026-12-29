const ENGLISH_WORDS = /\b(?:what|which|where|when|who|why|how|the|and|is|are|does|do|should|choose|select|identify|please|company|worker|shift|safety|training|equipment|first|correct|factory|production|working|quality)\b/i;
const NON_ASCII_LETTER = /[^\P{L}A-Za-z]/u;
const UNACCENTED_VIETNAMESE = /\b(?:bao nhieu|bieu mau|cau hoi|cong ty|danh sach|dap an|khu cong nghiep|lam viec|nguoi lao dong|nhom nao)\b/i;

function languageOf(text, fallback = 'vi') {
  if (NON_ASCII_LETTER.test(text) || UNACCENTED_VIETNAMESE.test(text)) return 'vi';
  const words = text.match(/\b[A-Za-z]{2,}\b/g) || [];
  return ENGLISH_WORDS.test(text) || words.length >= 3 ? 'en' : fallback;
}

function asSentence(text) {
  const value = String(text ?? '').trim();
  return value && !/[.!?…]$/.test(value) ? `${value}.` : value;
}

function questionForSpeech(text) {
  return text
    .replace(/(khớp mẫu\s+)[\dA-Z_ /]*_[\dA-Z_ /]*(?=\()/gu, '$1trên màn hình ')
    .replace(/(Ghép các ký tự\s+)[\p{L}\d /]+(?= thành tên)/gu, '$1trên màn hình');
}

function append(segments, text, lang) {
  const previous = segments.at(-1);
  if (previous && (previous.lang === lang || !/[\p{L}\p{N}]/u.test(text))) {
    previous.text += text;
  } else if (text.trim()) {
    segments.push({ text, lang });
  }
}

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const englishCase = (text) => text.replace(/\b[A-Z]{4,}\b/g, (word) => word.toLowerCase());

export function createQuizNarration({ language, english = {}, vietnamese = {} } = {}) {
  const vietnameseOnly = language === 'vi';
  const speechLanguage = vietnameseOnly ? () => 'vi' : languageOf;
  const pronunciations = new Map([
    ...Object.entries(vietnameseOnly ? {} : english).map(([term, text]) => [term.toLowerCase(), { text, lang: 'en' }]),
    ...Object.entries(vietnamese).map(([term, text]) => [term.toLowerCase(), { text, lang: 'vi' }]),
  ]);
  const names = [...pronunciations.keys()].sort((a, b) => b.length - a.length).map(escapeRegExp);
  const terms = names.length
    ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.join('|')})(?![\\p{L}\\p{N}])`, 'giu')
    : null;

  function sentenceSegments(text, lang) {
    const segments = [];
    let offset = 0;
    let previousLanguage = lang;
    for (const match of terms ? text.matchAll(terms) : []) {
      const spoken = pronunciations.get(match[0].toLowerCase());
      if (lang === 'en' && spoken.lang === 'vi') continue;
      const gap = text.slice(offset, match.index);
      const conjunction = previousLanguage === 'en' && spoken.lang === 'en'
        ? /^\s*,?\s*(và|hoặc)\s*$/i.exec(gap)?.[1].toLowerCase()
        : null;
      if (conjunction) append(segments, conjunction === 'và' ? ' and ' : ' or ', 'en');
      else append(segments, gap, lang);
      append(segments, spoken.text, spoken.lang);
      offset = match.index + match[0].length;
      previousLanguage = spoken.lang;
    }
    append(segments, text.slice(offset), lang);
    return segments;
  }

  function line(sentences) {
    const segments = [];
    for (const { text, lang, label } of sentences) {
      const parts = sentenceSegments(text, lang);
      if (label) append(segments, `${label}: `, parts.every((part) => part.lang === 'en') ? 'en' : 'vi');
      for (const part of parts) append(segments, part.text, part.lang);
      append(segments, ' ', lang);
    }
    return {
      text: sentences.map(({ text, label }) => label ? `Phương án ${label}. ${text}` : text).join(' '),
      segments: segments.map(({ text, lang }) => ({
        text: (lang === 'en' ? englishCase(text) : text).trim(),
        lang,
      })),
    };
  }

  function question(q, labels, number) {
    const text = questionForSpeech(q.question);
    const lang = speechLanguage(text);
    return line([
      { text: `Câu ${number}.`, lang: 'vi' },
      { text: asSentence(text), lang },
      ...q.options.map((option, i) => ({
        text: asSentence(option),
        lang: speechLanguage(option, lang),
        label: labels[i],
      })),
    ]);
  }

  function answer(q, label, correctCount) {
    const text = q.options[q.correctIndex];
    return line([
      { text: `Đáp án đúng là ${label}:`, lang: 'vi' },
      { text: asSentence(text), lang: speechLanguage(text, speechLanguage(q.question)) },
      ...(correctCount ? [{ text: `Chúc mừng ${correctCount} bạn trả lời đúng.`, lang: 'vi' }] : []),
    ]);
  }

  function hint(text, question) {
    return line([
      { text: 'Gợi ý dành cho cả phòng:', lang: 'vi' },
      { text: asSentence(text), lang: speechLanguage(text, speechLanguage(question)) },
    ]);
  }

  return { question, answer, hint };
}
