/**
 * Dependency-free reader for .xlsx (first sheet) and .csv files.
 * Returns draw rows: { date: "YYYY-MM-DD", result: "012345", source }.
 */

export interface ImportRow {
  date: string;
  result: string;
  source: string;
}

const dec = new TextDecoder();

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function unzip(buf: ArrayBuffer): Promise<Record<string, Uint8Array>> {
  const u8 = new Uint8Array(buf);
  const dv = new DataView(buf);
  let eocd = -1;
  for (let i = u8.length - 22; i >= 0; i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("Not a valid .xlsx file");
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files: Record<string, Uint8Array> = {};
  for (let n = 0; n < count; n++) {
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true);
    const elen = dv.getUint16(p + 30, true);
    const clen = dv.getUint16(p + 32, true);
    const off = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + elen + clen;
    if (!/^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/.test(name)) continue;
    const lstart = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
    const raw = u8.subarray(lstart, lstart + csize);
    files[name] = method === 0 ? raw : await inflateRaw(raw);
  }
  return files;
}

function colIndex(ref: string) {
  const letters = ref.replace(/\d+/g, "");
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

async function readXlsxGrid(buf: ArrayBuffer): Promise<string[][]> {
  const files = await unzip(buf);
  const sheetName = Object.keys(files).filter(k => k.startsWith("xl/worksheets/")).sort()[0];
  if (!sheetName) throw new Error("No worksheet found");
  const parser = new DOMParser();
  const shared: string[] = [];
  if (files["xl/sharedStrings.xml"]) {
    const sx = parser.parseFromString(dec.decode(files["xl/sharedStrings.xml"]), "application/xml");
    sx.querySelectorAll("si").forEach(si => {
      shared.push(Array.from(si.querySelectorAll("t")).map(t => t.textContent ?? "").join(""));
    });
  }
  const doc = parser.parseFromString(dec.decode(files[sheetName]), "application/xml");
  const grid: string[][] = [];
  doc.querySelectorAll("sheetData > row").forEach(row => {
    const out: string[] = [];
    row.querySelectorAll("c").forEach(c => {
      const idx = colIndex(c.getAttribute("r") ?? "A1");
      const t = c.getAttribute("t");
      let v = "";
      if (t === "inlineStr") v = Array.from(c.querySelectorAll("t")).map(x => x.textContent ?? "").join("");
      else {
        const raw = c.querySelector("v")?.textContent ?? "";
        v = t === "s" ? shared[Number(raw)] ?? "" : raw;
      }
      out[idx] = v;
    });
    grid.push(Array.from(out, x => x ?? ""));
  });
  return grid;
}

function readCsvGrid(text: string): string[][] {
  return text.split(/\r?\n/).filter(l => l.trim()).map(line => {
    const cells: string[] = []; let cur = ""; let q = false;
    for (const ch of line) {
      if (ch === '"') q = !q;
      else if (ch === "," && !q) { cells.push(cur); cur = ""; }
      else cur += ch;
    }
    cells.push(cur);
    return cells;
  });
}

function toIsoDate(v: string): string | null {
  const s = v.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  if (/^\d{5}(\.\d+)?$/.test(s)) { // Excel serial date
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000).toISOString().slice(0, 10);
  }
  const m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/); // DD/MM/YYYY
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

export async function parseResultsFile(file: File): Promise<{ rows: ImportRow[]; skipped: string[] }> {
  const isCsv = /\.csv$/i.test(file.name);
  const grid = isCsv ? readCsvGrid(await file.text()) : await readXlsxGrid(await file.arrayBuffer());
  if (grid.length < 2) throw new Error("File has no data rows");

  const head = grid[0].map(h => (h ?? "").toString().trim().toLowerCase());
  const find = (...names: string[]) => head.findIndex(h => names.some(n => h === n || h.startsWith(n)));
  const iDate = find("date", "draw date");
  const iRes = find("result", "6 digits", "lottery_result");
  const iSrc = find("source");
  if (iDate < 0 || iRes < 0) throw new Error('Need a "Date" column and a "Result (6 digits)" column');

  const rows: ImportRow[] = [];
  const skipped: string[] = [];
  grid.slice(1).forEach((r, i) => {
    const rawDate = (r[iDate] ?? "").toString();
    const rawRes = (r[iRes] ?? "").toString().replace(/\.0+$/, "").trim();
    if (!rawDate && !rawRes) return;
    const date = toIsoDate(rawDate);
    if (!date || !/^\d{1,6}$/.test(rawRes)) {
      skipped.push(`Row ${i + 2}: ${rawDate || "?"} / ${rawRes || "(no result)"}`);
      return;
    }
    rows.push({ date, result: rawRes.padStart(6, "0"), source: iSrc >= 0 && r[iSrc] ? r[iSrc].toString() : "import" });
  });
  return { rows, skipped };
}
