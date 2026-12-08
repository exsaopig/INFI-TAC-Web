/**
 * XSS-safe Markdown renderer & typography helpers for INFI-TAC Global Web.
 * Escapes all HTML before applying inline formatting so untrusted roster text or
 * LLM output can never inject scripts or steal local BYOK API keys.
 */

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Clean English-first unit title helper (keeps signature compatible with callers).
 */
export function splitBilingualUnitName(unitName, altLabel = '') {
  const en = String(unitName || '').trim().replace(/[\s/·,，-]+$/, '');
  const alt = String(altLabel || '').trim().replace(/[\s/·,，-]+$/, '');
  if (en) return { primary: en, secondary: '' };
  return { primary: alt || 'Unknown Trooper', secondary: '' };
}

function inlineFormat(line) {
  let s = escapeHtml(line);
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  // Allow strictly https:// markdown links only (never javascript: or data:)
  s = s.replace(
    /\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
  );
  return s;
}

function parseTableCells(line) {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((c) => c.trim());
}

function isTableSeparator(line) {
  const t = line.trim();
  return /^\|?[\s:-]+\|[\s|:-]*$/.test(t) && t.includes('-');
}

export function renderMarkdown(md) {
  const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let listTag = null;

  const closeList = () => {
    if (listTag) {
      out.push(`</${listTag}>`);
      listTag = null;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimEnd();
    const trimmed = line.trim();

    if (!trimmed) {
      closeList();
      continue;
    }

    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      closeList();
      const headers = parseTableCells(trimmed);
      i += 1;
      const rows = [];
      while (i + 1 < lines.length) {
        const nextTrim = lines[i + 1].trim();
        if (!nextTrim || !nextTrim.includes('|')) break;
        i += 1;
        rows.push(parseTableCells(nextTrim));
      }
      const thead = `<thead><tr>${headers.map((h) => `<th>${inlineFormat(h)}</th>`).join('')}</tr></thead>`;
      const tbody = rows.length
        ? `<tbody>${rows
            .map((r) => `<tr>${headers.map((_, ci) => `<td>${inlineFormat(r[ci] || '')}</td>`).join('')}</tr>`)
            .join('')}</tbody>`
        : '';
      out.push(`<div class="md-table-wrap"><table class="md-table">${thead}${tbody}</table></div>`);
      continue;
    }

    if (/^[-*_]{3,}$/.test(trimmed)) {
      closeList();
      out.push('<hr />');
    } else if (trimmed.startsWith('### ')) {
      closeList();
      out.push(`<h3>${inlineFormat(trimmed.slice(4))}</h3>`);
    } else if (trimmed.startsWith('## ')) {
      closeList();
      out.push(`<h3>${inlineFormat(trimmed.slice(3))}</h3>`);
    } else if (trimmed.startsWith('#### ')) {
      closeList();
      out.push(`<h4>${inlineFormat(trimmed.slice(5))}</h4>`);
    } else if (trimmed.startsWith('> ')) {
      closeList();
      out.push(`<blockquote>${inlineFormat(trimmed.slice(2))}</blockquote>`);
    } else if (/^[-*•]\s+/.test(trimmed)) {
      if (listTag !== 'ul') {
        closeList();
        out.push('<ul>');
        listTag = 'ul';
      }
      out.push(`<li>${inlineFormat(trimmed.replace(/^[-*•]\s+/, ''))}</li>`);
    } else if (/^\d+[.)]\s+/.test(trimmed)) {
      if (listTag !== 'ol') {
        closeList();
        out.push('<ol>');
        listTag = 'ol';
      }
      out.push(`<li>${inlineFormat(trimmed.replace(/^\d+[.)]\s+/, ''))}</li>`);
    } else {
      closeList();
      out.push(`<p>${inlineFormat(trimmed)}</p>`);
    }
  }
  closeList();
  return `<div class="md">${out.join('')}</div>`;
}
