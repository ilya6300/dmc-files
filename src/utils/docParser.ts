import * as CFB from 'cfb';

export type DocContainerFormat = 'docx' | 'rtf' | 'html' | 'cfb' | 'text';

export type DocContentBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'table'; rows: string[][] };

export interface ParsedDocResult {
  sourceKind: 'cfb' | 'rtf' | 'text';
  blocks: DocContentBlock[];
}

export function decodeTextBuffer(buffer: ArrayBuffer): { text: string; encoding: string } {
  const bytes = new Uint8Array(buffer);
  // UTF-8 BOM check
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return {
      text: new TextDecoder('utf-8').decode(bytes.subarray(3)),
      encoding: 'UTF-8',
    };
  }
  // UTF-16LE / UTF-16BE BOM check
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return {
      text: new TextDecoder('utf-16le').decode(bytes.subarray(2)),
      encoding: 'UTF-16LE',
    };
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return {
      text: new TextDecoder('utf-16be').decode(bytes.subarray(2)),
      encoding: 'UTF-16BE',
    };
  }

  try {
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { text: decoded, encoding: 'UTF-8' };
  } catch {
    return {
      text: new TextDecoder('windows-1251').decode(bytes),
      encoding: 'Windows-1251',
    };
  }
}

export function inspectDocFormat(buffer: ArrayBuffer): DocContainerFormat {
  const bytes = new Uint8Array(buffer);

  // PK\x03\x04 -> ZIP / DOCX saved with .doc extension
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  ) {
    return 'docx';
  }

  // D0 CF 11 E0 A1 B1 1A E1 -> OLE2 Compound File Binary (.doc)
  if (
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0 &&
    bytes[4] === 0xa1 &&
    bytes[5] === 0xb1 &&
    bytes[6] === 0x1a &&
    bytes[7] === 0xe1
  ) {
    return 'cfb';
  }

  const head = new TextDecoder('latin1')
    .decode(bytes.subarray(0, Math.min(bytes.length, 512)))
    .trimStart()
    .toLowerCase();

  if (head.startsWith('{\\rtf')) {
    return 'rtf';
  }

  if (
    head.startsWith('<!doctype html') ||
    head.startsWith('<html') ||
    head.startsWith('<meta') ||
    head.startsWith('<head') ||
    head.includes('<html')
  ) {
    return 'html';
  }

  return 'text';
}

function toUint8Array(content: CFB.CFB$Blob): Uint8Array {
  return content instanceof Uint8Array ? content : new Uint8Array(content);
}

/**
 * Strips Word binary field codes (\x13 ... \x14 visible \x15) while keeping visible field results.
 */
function stripWordFieldCodes(raw: string): string {
  let out = '';
  let depth = 0;
  let showingResultAtDepth: boolean[] = [];

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw.charCodeAt(i);
    if (ch === 0x13) {
      depth += 1;
      showingResultAtDepth.push(false);
      continue;
    }
    if (ch === 0x14) {
      if (depth > 0) {
        showingResultAtDepth[depth - 1] = true;
      }
      continue;
    }
    if (ch === 0x15) {
      if (depth > 0) {
        depth -= 1;
        showingResultAtDepth.pop();
      }
      continue;
    }
    if (depth === 0 || showingResultAtDepth[depth - 1]) {
      out += raw[i];
    }
  }

  return out;
}

function convertRawWordTextToBlocks(rawText: string): DocContentBlock[] {
  const cleaned = stripWordFieldCodes(rawText)
    .replace(/\u000c/g, '\r')
    .replace(/\u000b/g, '\r')
    .replace(/\u001e/g, '-')
    .replace(/\u001f/g, '')
    .replace(/\u00a0/g, ' ');

  const blocks: DocContentBlock[] = [];
  let pendingTableRows: string[][] = [];

  const flushTable = () => {
    if (pendingTableRows.length > 0) {
      blocks.push({ type: 'table', rows: pendingTableRows });
      pendingTableRows = [];
    }
  };

  // Word binary text uses \r as paragraph mark and \x07 as cell/row mark.
  // A table row ends with "\x07\x07" (or "\x07\r" / "\x07\x07\r" in some versions).
  const normalized = cleaned.replace(/\r\n/g, '\r').replace(/\n/g, '\r');
  const lines = normalized.split('\r');

  for (const line of lines) {
    if (line.includes('\u0007')) {
      // Split into cells by \x07; trailing empty entries mark row termination
      const parts = line.split('\u0007');
      const cells = parts
        .slice(0, parts[parts.length - 1] === '' ? -1 : parts.length)
        .filter((_, idx, arr) => !(idx === arr.length - 1 && arr[idx] === ''))
        .map((c) => c.replace(/[\x00-\x08\x0e-\x1f]/g, '').trim());

      if (cells.length > 0) {
        pendingTableRows.push(cells);
      }
      continue;
    }

    flushTable();
    const paragraphText = line.replace(/[\x00-\x08\x0e-\x1f]/g, '').trimEnd();
    if (paragraphText.trim().length > 0) {
      blocks.push({ type: 'paragraph', text: paragraphText });
    }
  }

  flushTable();
  return blocks;
}

function extractPiecesViaClx(
  wordBytes: Uint8Array,
  tableBytes: Uint8Array,
  ccpText: number,
  fcClx: number,
  lcbClx: number,
): string | null {
  if (fcClx + lcbClx > tableBytes.length || lcbClx < 6) {
    return null;
  }

  const tableView = new DataView(
    tableBytes.buffer,
    tableBytes.byteOffset,
    tableBytes.byteLength,
  );
  const cp1251Decoder = new TextDecoder('windows-1251');
  const utf16Decoder = new TextDecoder('utf-16le');

  let pos = fcClx;
  const end = fcClx + lcbClx;

  // Skip Prc blocks (type 0x01) until Pcdt (type 0x02)
  while (pos < end && tableBytes[pos] === 0x01) {
    if (pos + 3 > end) return null;
    const cbGrpprl = tableView.getInt16(pos + 1, true);
    pos += 3 + Math.max(0, cbGrpprl);
  }

  if (pos >= end || tableBytes[pos] !== 0x02 || pos + 5 > end) {
    return null;
  }

  const plcPcdSize = tableView.getUint32(pos + 1, true);
  const plcStart = pos + 5;
  if (plcStart + plcPcdSize > tableBytes.length || plcPcdSize < 16 || (plcPcdSize - 4) % 12 !== 0) {
    return null;
  }

  const pieceCount = (plcPcdSize - 4) / 12;
  const pcdArrayStart = plcStart + (pieceCount + 1) * 4;
  let result = '';

  for (let i = 0; i < pieceCount; i += 1) {
    const cpStart = tableView.getUint32(plcStart + i * 4, true);
    const cpEnd = tableView.getUint32(plcStart + (i + 1) * 4, true);
    if (cpEnd <= cpStart) continue;
    if (ccpText > 0 && cpStart >= ccpText) break;

    const effectiveEnd = ccpText > 0 ? Math.min(cpEnd, ccpText) : cpEnd;
    const charCount = effectiveEnd - cpStart;
    if (charCount <= 0) continue;

    // Each PCD is 8 bytes; bytes 2..5 contain fc (uint32)
    const fcRaw = tableView.getUint32(pcdArrayStart + i * 8 + 2, true);
    const isCompressed = (fcRaw & 0x40000000) !== 0;

    if (isCompressed) {
      const byteOffset = (fcRaw & ~0x40000000) >>> 1;
      if (byteOffset >= wordBytes.length) continue;
      const sliceEnd = Math.min(wordBytes.length, byteOffset + charCount);
      result += cp1251Decoder.decode(wordBytes.subarray(byteOffset, sliceEnd));
    } else {
      const byteOffset = fcRaw;
      if (byteOffset >= wordBytes.length) continue;
      const sliceEnd = Math.min(wordBytes.length, byteOffset + charCount * 2);
      const evenEnd = sliceEnd - ((sliceEnd - byteOffset) % 2);
      result += utf16Decoder.decode(wordBytes.subarray(byteOffset, evenEnd));
    }
  }

  return result;
}

export function extractDocBinaryText(buffer: ArrayBuffer): ParsedDocResult {
  const cfb = CFB.read(new Uint8Array(buffer), { type: 'array' });
  const wordEntry = CFB.find(cfb, '/WordDocument') ?? CFB.find(cfb, 'WordDocument');

  if (!wordEntry || !wordEntry.content) {
    throw new Error('В файле не найден поток WordDocument.');
  }

  const wordBytes = toUint8Array(wordEntry.content);
  if (wordBytes.length < 0x1aa) {
    throw new Error('Заголовок документа Word повреждён или слишком короткий.');
  }

  const wordView = new DataView(wordBytes.buffer, wordBytes.byteOffset, wordBytes.byteLength);
  const flags = wordView.getUint16(0x000a, true);
  const isEncrypted = (flags & 0x0100) !== 0;
  if (isEncrypted) {
    throw new Error('Документ защищён паролем или зашифрован. Предпросмотр недоступен.');
  }

  const tableStreamName = (flags & 0x0200) !== 0 ? '1Table' : '0Table';
  const tableEntry =
    CFB.find(cfb, `/${tableStreamName}`) ?? CFB.find(cfb, tableStreamName);

  const ccpText = wordView.getInt32(0x004c, true);
  const fcClx = wordView.getUint32(0x01a2, true);
  const lcbClx = wordView.getUint32(0x01a6, true);

  let rawText: string | null = null;

  if (tableEntry?.content && lcbClx > 0) {
    const tableBytes = toUint8Array(tableEntry.content);
    rawText = extractPiecesViaClx(wordBytes, tableBytes, ccpText, fcClx, lcbClx);
  }

  // Fallback for Word 6/95 or simple non-piece-table docs (fcMin..fcMac)
  if (!rawText) {
    const fcMin = wordView.getUint32(0x0018, true);
    const fcMac = wordView.getUint32(0x001c, true);
    if (fcMac > fcMin && fcMac <= wordBytes.length) {
      rawText = new TextDecoder('windows-1251').decode(wordBytes.subarray(fcMin, fcMac));
    }
  }

  if (!rawText) {
    throw new Error('Не удалось извлечь текстовое содержимое из документа DOC.');
  }

  return {
    sourceKind: 'cfb',
    blocks: convertRawWordTextToBlocks(rawText),
  };
}

const SKIPPED_RTF_GROUPS = new Set([
  'fonttbl',
  'colortbl',
  'stylesheet',
  'info',
  'pict',
  'object',
  'header',
  'footer',
  'headerl',
  'headerr',
  'headerf',
  'footerl',
  'footerr',
  'footerf',
  'footnote',
  'fldinst',
  'listtable',
  'listoverridetable',
  'revtbl',
  'rsidtbl',
  'themedata',
  'colorschememapping',
  'latentstyles',
  'datastore',
  'xmlopen',
]);

export function extractRtfText(buffer: ArrayBuffer): ParsedDocResult {
  const src = new TextDecoder('latin1').decode(new Uint8Array(buffer));
  const cp1251 = new TextDecoder('windows-1251');

  interface GroupState {
    uc: number;
    skip: boolean;
  }

  const stack: GroupState[] = [{ uc: 1, skip: false }];
  let out = '';
  let i = 0;
  let hexBytes: number[] = [];

  const flushHex = () => {
    if (hexBytes.length > 0) {
      out += cp1251.decode(new Uint8Array(hexBytes));
      hexBytes = [];
    }
  };

  while (i < src.length) {
    const ch = src[i];
    const current = stack[stack.length - 1];

    if (ch === '{') {
      flushHex();
      stack.push({ uc: current.uc, skip: current.skip });
      i += 1;
      continue;
    }

    if (ch === '}') {
      flushHex();
      if (stack.length > 1) stack.pop();
      i += 1;
      continue;
    }

    if (ch === '\\') {
      const next = src[i + 1];
      if (!next) break;

      if (next === '*' && src[i + 2] === '\\') {
        current.skip = true;
        i += 2;
        continue;
      }

      if (next === '\\' || next === '{' || next === '}') {
        flushHex();
        if (!current.skip) out += next;
        i += 2;
        continue;
      }

      if (next === '~') {
        flushHex();
        if (!current.skip) out += ' ';
        i += 2;
        continue;
      }

      if (next === '-' || next === '_') {
        flushHex();
        if (!current.skip && next === '_') out += '-';
        i += 2;
        continue;
      }

      if (next === '\'') {
        const hex = src.slice(i + 2, i + 4);
        if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          if (!current.skip) {
            hexBytes.push(parseInt(hex, 16));
          }
          i += 4;
          continue;
        }
      }

      flushHex();

      // Control word: \[a-zA-Z]+(-?\d+)?[ ]?
      const match = /^([a-zA-Z]+)(-?\d+)? ?/.exec(src.slice(i + 1));
      if (match) {
        const word = match[1];
        const param = match[2] !== undefined ? parseInt(match[2], 10) : undefined;
        i += 1 + match[0].length;

        if (SKIPPED_RTF_GROUPS.has(word)) {
          current.skip = true;
          continue;
        }

        if (word === 'uc' && param !== undefined) {
          current.uc = Math.max(0, param);
          continue;
        }

        if (word === 'u' && param !== undefined) {
          if (!current.skip) {
            const codeUnit = param < 0 ? param + 65536 : param;
            out += String.fromCharCode(codeUnit);
          }
          // Skip fallback ANSI chars according to uc
          let skipped = 0;
          while (skipped < current.uc && i < src.length) {
            if (src[i] === '\\' && src[i + 1] === '\'') {
              i += 4;
            } else if (src[i] !== '{' && src[i] !== '}') {
              i += 1;
            } else {
              break;
            }
            skipped += 1;
          }
          continue;
        }

        if (!current.skip) {
          if (word === 'par' || word === 'line') {
            out += '\n';
          } else if (word === 'tab' || word === 'cell') {
            out += '\t';
          } else if (word === 'row') {
            out += '\n';
          }
        }
        continue;
      }

      i += 2;
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      i += 1;
      continue;
    }

    flushHex();
    if (!current.skip) {
      out += ch;
    }
    i += 1;
  }

  flushHex();

  const blocks: DocContentBlock[] = out
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0)
    .map((text) => ({ type: 'paragraph', text }));

  return {
    sourceKind: 'rtf',
    blocks,
  };
}
