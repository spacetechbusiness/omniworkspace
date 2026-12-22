import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zip, unzip, crc32, xml, docx, xlsx, pptx, colName, safeSheetName, textToBlocks, inlineRuns } from '../src/index.js';

const dec = new TextDecoder();

/** Tiny XML well-formedness check: balanced tags, quoted attributes, legal entities. */
function assertWellFormed(name, text) {
  assert.ok(text.startsWith('<?xml'), `${name}: missing XML declaration`);
  const body = text.replace(/^<\?xml[^>]*\?>\s*/, '');
  const stack = [];
  const re = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*"[^"]*")*)\s*(\/?)>|<!--[\s\S]*?-->|<(?![/A-Za-z!])/g;
  let m;
  let roots = 0;
  let lastEnd = 0;
  while ((m = re.exec(body))) {
    const between = body.slice(lastEnd, m.index);
    assert.ok(!/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/.test(between), `${name}: bad entity near ${m.index}`);
    lastEnd = m.index + m[0].length;
    if (m[0].startsWith('<!--')) continue;
    assert.ok(m[2], `${name}: malformed tag at ${m.index}: ${body.slice(m.index, m.index + 40)}`);
    if (m[1]) {
      assert.equal(stack.pop(), m[2], `${name}: </${m[2]}> closes the wrong element`);
    } else if (!m[4]) {
      if (!stack.length) roots++;
      stack.push(m[2]);
    } else if (!stack.length) roots++;
  }
  assert.equal(stack.length, 0, `${name}: unclosed <${stack.at(-1)}>`);
  assert.equal(roots, 1, `${name}: expected one root element`);
  // tags must cover the whole document (no unparsed '<')
  const tagless = body.replace(re, '');
  assert.ok(!tagless.includes('<'), `${name}: unparsed '<' left`);
}

/** Every part is well-formed, every override part exists, every relationship target exists. */
function assertPackage(bytes, mainPart) {
  const parts = unzip(bytes);
  for (const [name, data] of parts) if (name.endsWith('.xml') || name.endsWith('.rels')) assertWellFormed(name, dec.decode(data));
  const ct = dec.decode(parts.get('[Content_Types].xml'));
  for (const [, p] of ct.matchAll(/PartName="\/([^"]+)"/g)) assert.ok(parts.has(p), `content type for missing part ${p}`);
  for (const name of parts.keys()) {
    if (name.endsWith('.xml') && name !== '[Content_Types].xml') {
      const covered = ct.includes(`PartName="/${name}"`) || /Default Extension="xml"/.test(ct);
      assert.ok(covered, `${name} has no content type`);
    }
  }
  for (const [name, data] of parts) {
    if (!name.endsWith('.rels')) continue;
    const dir = name.replace(/_rels\/[^/]*\.rels$/, '');
    for (const [, target] of dec.decode(data).matchAll(/Target="([^"]+)"/g)) {
      const segs = (dir + target).split('/');
      const out = [];
      for (const s of segs) {
        if (s === '..') out.pop();
        else if (s && s !== '.') out.push(s);
      }
      assert.ok(parts.has(out.join('/')), `${name} points at missing ${out.join('/')}`);
    }
  }
  assert.ok(parts.has(mainPart), `missing ${mainPart}`);
  return parts;
}

test('crc32 matches the standard check value', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  assert.equal(crc32(new Uint8Array()), 0);
});

test('zip round trip, UTF-8 names, reproducible bytes, corrupt data detected', () => {
  const files = [
    { name: 'a.txt', data: 'hello' },
    { name: 'dir/ünïcode.xml', data: '<x>✓</x>' },
    { name: 'bin', data: new Uint8Array([0, 1, 2, 255]) },
  ];
  const z = zip(files);
  const back = unzip(z);
  assert.equal(dec.decode(back.get('a.txt')), 'hello');
  assert.equal(dec.decode(back.get('dir/ünïcode.xml')), '<x>✓</x>');
  assert.deepEqual([...back.get('bin')], [0, 1, 2, 255]);
  assert.deepEqual(zip(files), z, 'same input gives the same bytes');
  const bad = z.slice();
  bad[35] ^= 0xff; // inside a.txt's data
  assert.throws(() => unzip(bad), /CRC/);
});

test('xml escaping removes illegal control characters', () => {
  assert.equal(xml('a<b & "c">\u0001'), 'a&lt;b &amp; &quot;c&quot;&gt;');
});

test('docx: package is complete and contains the text, headings, lists and table', () => {
  const bytes = docx({
    title: 'Q3 <review>',
    blocks: [
      { type: 'title', text: 'Q3 review' },
      { type: 'h1', text: 'Revenue & units' },
      { type: 'p', runs: [{ text: 'Up ', b: true }, { text: '12%', i: true }] },
      { type: 'bullet', text: 'North led' },
      { type: 'number', text: 'Ship it' },
      { type: 'quote', text: 'Rules, not raw data.' },
      { type: 'table', rows: [['region', 'revenue'], ['North', 1200.5]] },
      { type: 'pagebreak' },
      { type: 'p', text: 'line one\nline two' },
    ],
  });
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  const parts = assertPackage(bytes, 'word/document.xml');
  const doc = dec.decode(parts.get('word/document.xml'));
  for (const s of ['Revenue &amp; units', 'w:val="Heading1"', 'w:numId w:val="1"', 'w:numId w:val="2"', '<w:tbl>', '1200.5', '<w:b/>', '<w:i/>', 'w:type="page"', '<w:br/>']) assert.ok(doc.includes(s), `document.xml lacks ${s}`);
  assert.ok(dec.decode(parts.get('docProps/core.xml')).includes('Q3 &lt;review&gt;'));
});

test('docx from markdown-ish text', () => {
  const blocks = textToBlocks('# Title\n\nSome **bold** and *it* and `code`\n- one\n2. two\n> quote');
  assert.deepEqual(blocks.map((b) => b.type), ['h1', 'p', 'bullet', 'number', 'quote']);
  assert.deepEqual(inlineRuns('a **b** c').map((r) => [r.text, !!r.b]), [['a ', false], ['b', true], [' c', false]]);
  assertPackage(docx({ text: '# Hi\nthere' }), 'word/document.xml');
});

test('xlsx: sheets, types, formulas, frozen header, names', () => {
  assert.deepEqual([0, 25, 26, 27, 701, 702].map(colName), ['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA']);
  const used = new Set();
  assert.equal(safeSheetName('a/b:c', used), 'a b c');
  assert.equal(safeSheetName('A B C', used), 'A B C 2');
  const bytes = xlsx({
    title: 'Sales',
    sheets: [
      { name: 'Sales', rows: [['region', 'revenue', 'ok'], ['North <1>', 1200, true], ['South', -3.25, false], ['Total', { f: '=SUM(B2:B3)' }, null]] },
      { name: 'Empty', rows: [] },
    ],
  });
  const parts = assertPackage(bytes, 'xl/workbook.xml');
  const s1 = dec.decode(parts.get('xl/worksheets/sheet1.xml'));
  for (const s of ['<v>1200</v>', '<v>-3.25</v>', 't="b"', '<f>SUM(B2:B3)</f>', 'North &lt;1&gt;', 'state="frozen"', 'r="A1" t="inlineStr" s="1"', 'ref="A1:C4"']) assert.ok(s1.includes(s), `sheet1 lacks ${s}`);
  assert.ok(dec.decode(parts.get('xl/workbook.xml')).includes('name="Empty"'));
  assert.throws(() => xlsx({ sheets: [{ name: 'x', rows: { length: 2e6 } }] }), /Excel allows/);
});

test('pptx: master, layout, theme, slides with bullets and a native bar chart', () => {
  const bytes = pptx({
    title: 'Review',
    slides: [
      { title: 'Omni Workspace', subtitle: 'Rules, not raw data' },
      { title: 'Highlights', bullets: ['3.1 MB → 274 KB', 'lossless & verified'], notes: 'speaker note' },
      { title: 'Revenue by region', bullets: ['North leads'], chart: { labels: ['North', 'South', 'East'], values: [1200, 800, -50] } },
    ],
  });
  const parts = assertPackage(bytes, 'ppt/presentation.xml');
  const pres = dec.decode(parts.get('ppt/presentation.xml'));
  assert.equal((pres.match(/<p:sldId /g) || []).length, 3);
  const s3 = dec.decode(parts.get('ppt/slides/slide3.xml'));
  assert.ok(s3.includes('Revenue by region'));
  assert.ok((s3.match(/name="Bar /g) || []).length === 3, 'three bars');
  const ids = [...s3.matchAll(/cNvPr id="(\d+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'shape ids unique within a slide');
  assert.ok(dec.decode(parts.get('ppt/slides/slide2.xml')).includes('lossless &amp; verified'));
  for (const [name, data] of parts) {
    if (!name.startsWith('ppt/slides/slide')) continue;
    for (const [, v] of dec.decode(data).matchAll(/\b(?:x|y|cx|cy)="([^"]+)"/g)) assert.match(v, /^-?\d+$/, `${name}: coordinate ${v} must be an integer EMU`);
  }
  for (const p of ['ppt/presProps.xml', 'ppt/viewProps.xml', 'ppt/tableStyles.xml']) assert.ok(parts.has(p), `missing ${p}`);
  assertPackage(pptx({}), 'ppt/presentation.xml');
});

test('ics: RFC 5545 escaping, folding, CRLF, recurrence kept as a rule', async () => {
  const { ics, foldLine } = await import('../src/index.js');
  const text = ics([
    { id: 'a1', title: 'Budget; Q3, review', start: new Date(2026, 11, 23, 15, 0), minutes: 45, with: ['Alex', 'Priya'] },
    { id: 's', title: 'Standup', start: new Date(2026, 11, 28, 9, 0), minutes: 15, every: 'week', count: 10 },
  ], { now: new Date(Date.UTC(2026, 11, 22, 10)) });
  assert.ok(text.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'));
  assert.ok(text.endsWith('END:VCALENDAR\r\n'));
  assert.ok(!/[^\r]\n/.test(text), 'every line ends with CRLF');
  assert.ok(text.includes('SUMMARY:Budget\\; Q3\\, review'));
  assert.ok(text.includes('DTSTART:20261223T150000'));
  assert.ok(text.includes('DTEND:20261223T154500'));
  assert.ok(text.includes('RRULE:FREQ=WEEKLY;COUNT=10'));
  assert.ok(text.includes('DTSTAMP:20261222T100000Z'));
  assert.equal((text.match(/BEGIN:VEVENT/g) || []).length, 2, 'ten standups are one VEVENT');
  for (const line of text.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, `line too long: ${line}`);
  const folded = foldLine('DESCRIPTION:' + 'é'.repeat(80));
  assert.ok(folded.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75));
  assert.equal(folded.split('\r\n').map((l, i) => (i ? l.slice(1) : l)).join(''), 'DESCRIPTION:' + 'é'.repeat(80));
});
