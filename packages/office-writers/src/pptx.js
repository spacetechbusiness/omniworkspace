/**
 * .pptx writer (PresentationML), 16:9. Each slide: a title, bullets, optional bar chart drawn as
 * native shapes (editable in PowerPoint/Keynote/Slides), optional speaker notes as a footer line.
 *
 *   pptx({ title: 'Review', theme: 'dark', slides: [
 *     { title: 'Revenue', bullets: ['North +12%', 'South flat'] },
 *     { title: 'By region', chart: { labels: ['N', 'S'], values: [12, 7] } },
 *   ]})
 */
import { zip, xml, XML_HEAD } from './zip.js';
import { coreXml, PKG_RELS } from './docx.js';

const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const CX = 12192000;
const CY = 6858000;
const EMU = 12700; // per point

const THEMES = {
  dark: { bg: '060B18', fg: 'E6F1FF', accent: '35E0FF', accent2: 'FFB547', muted: '8FA3BF' },
  light: { bg: 'FFFFFF', fg: '1B2433', accent: '1F6FEB', accent2: 'D97706', muted: '5B6577' },
};

let shapeId = 2;
const nextId = () => shapeId++;

function textBox({ x, y, w, h, paras, size = 20, color, bold = false, align = 'l', anchor = 't' }) {
  const id = nextId();
  const ps = paras
    .map((p) => {
      const t = typeof p === 'string' ? { text: p } : p;
      const bullet = t.bullet ? `<a:pPr marL="342900" indent="-342900" algn="${align}"><a:buFont typeface="Arial"/><a:buChar char="•"/></a:pPr>` : `<a:pPr algn="${align}"><a:buNone/></a:pPr>`;
      return `<a:p>${bullet}<a:r><a:rPr lang="en-US" sz="${Math.round((t.size || size) * 100)}" b="${(t.bold ?? bold) ? 1 : 0}" dirty="0"><a:solidFill><a:srgbClr val="${t.color || color}"/></a:solidFill></a:rPr><a:t>${xml(t.text)}</a:t></a:r></a:p>`;
    })
    .join('');
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Text ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${Math.round(x)}" y="${Math.round(y)}"/><a:ext cx="${Math.max(1, Math.round(w))}" cy="${Math.max(1, Math.round(h))}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="91440" tIns="45720" rIns="91440" bIns="45720" anchor="${anchor}"><a:normAutofit/></a:bodyPr><a:lstStyle/>${ps}</p:txBody></p:sp>`;
}

function rect({ x, y, w, h, fill, name = 'Bar' }) {
  const id = nextId();
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name} ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${Math.round(x)}" y="${Math.round(y)}"/><a:ext cx="${Math.max(1, Math.round(w))}" cy="${Math.max(1, Math.round(h))}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${fill}"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>`;
}

function barChart(chart, T, box) {
  const values = (chart.values || []).map(Number).filter((v) => Number.isFinite(v));
  if (!values.length) return '';
  const labels = chart.labels || values.map((_, i) => String(i + 1));
  const max = Math.max(...values.map(Math.abs), 1e-12);
  const n = values.length;
  const gap = box.w * 0.02;
  const bw = (box.w - gap * (n + 1)) / n;
  const plotH = box.h - 40 * EMU;
  let out = rect({ x: box.x, y: box.y + plotH, w: box.w, h: 1.5 * EMU, fill: T.muted, name: 'Axis' });
  values.forEach((v, i) => {
    const h = (Math.abs(v) / max) * (plotH - 24 * EMU);
    const x = box.x + gap + i * (bw + gap);
    out += rect({ x, y: box.y + plotH - h, w: bw, h, fill: i % 2 ? T.accent2 : T.accent });
    out += textBox({ x, y: box.y + plotH - h - 22 * EMU, w: bw, h: 22 * EMU, paras: [{ text: chart.format ? chart.format(v) : fmt(v) }], size: 11, color: T.fg, align: 'ctr', anchor: 'b' });
    out += textBox({ x, y: box.y + plotH + 4 * EMU, w: bw, h: 30 * EMU, paras: [{ text: String(labels[i] ?? '') }], size: 11, color: T.muted, align: 'ctr' });
  });
  return out;
}

function fmt(v) {
  const a = Math.abs(v);
  if (a >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (a >= 1e4) return `${(v / 1e3).toFixed(1)}K`;
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
}

export function slideXml(slide, T, index, total) {
  shapeId = 2;
  const M = 0.5 * 914400; // half-inch margin
  let shapes = rect({ x: 0, y: 0, w: CX, h: 6 * EMU, fill: T.accent, name: 'Band' });
  shapes += textBox({ x: M, y: 0.35 * 914400, w: CX - 2 * M, h: 1.0 * 914400, paras: [{ text: slide.title || '', bold: true }], size: slide.subtitle !== undefined && !slide.bullets ? 44 : 32, color: T.fg, anchor: 'b' });
  let top = 1.45 * 914400;
  if (slide.subtitle) {
    shapes += textBox({ x: M, y: top, w: CX - 2 * M, h: 0.7 * 914400, paras: [{ text: slide.subtitle }], size: 20, color: T.accent });
    top += 0.8 * 914400;
  }
  const hasChart = slide.chart && (slide.chart.values || []).length;
  const bullets = (slide.bullets || []).filter((b) => String(b).trim());
  const bodyW = hasChart && bullets.length ? (CX - 2 * M) * 0.42 : CX - 2 * M;
  if (bullets.length) shapes += textBox({ x: M, y: top, w: bodyW, h: CY - top - 0.8 * 914400, paras: bullets.map((b) => ({ text: String(b), bullet: true })), size: bullets.length > 6 ? 18 : 22, color: T.fg });
  if (hasChart) {
    const x = bullets.length ? M + bodyW + 0.3 * 914400 : M;
    shapes += barChart(slide.chart, T, { x, y: top, w: CX - M - x, h: CY - top - 0.9 * 914400 });
  }
  shapes += textBox({ x: M, y: CY - 0.55 * 914400, w: CX - 2 * M, h: 0.4 * 914400, paras: [{ text: `${slide.notes ? slide.notes + '   ·   ' : ''}${index + 1} / ${total}` }], size: 11, color: T.muted, align: 'r' });
  return `${XML_HEAD}<p:sld ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="${T.bg}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${shapes}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
}

const solid = (c) => `<a:solidFill><a:schemeClr val="${c}"/></a:solidFill>`;
const THEME_XML = `${XML_HEAD}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Omni"><a:themeElements><a:clrScheme name="Omni"><a:dk1><a:srgbClr val="000000"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="0B1020"/></a:dk2><a:lt2><a:srgbClr val="E7ECF3"/></a:lt2><a:accent1><a:srgbClr val="35E0FF"/></a:accent1><a:accent2><a:srgbClr val="FFB547"/></a:accent2><a:accent3><a:srgbClr val="8B7CFF"/></a:accent3><a:accent4><a:srgbClr val="4ADE80"/></a:accent4><a:accent5><a:srgbClr val="F472B6"/></a:accent5><a:accent6><a:srgbClr val="F87171"/></a:accent6><a:hlink><a:srgbClr val="1F6FEB"/></a:hlink><a:folHlink><a:srgbClr val="8B5CF6"/></a:folHlink></a:clrScheme><a:fontScheme name="Omni"><a:majorFont><a:latin typeface="Calibri Light"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Omni"><a:fillStyleLst>${solid('phClr')}${solid('phClr')}${solid('phClr')}</a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst>${solid('phClr')}${solid('phClr')}${solid('phClr')}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;

const EMPTY_TREE = '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree>';
const MASTER = `${XML_HEAD}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>${EMPTY_TREE}</p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr sz="4400"/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:defRPr sz="2400"/></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>`;
const LAYOUT = `${XML_HEAD}<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank">${EMPTY_TREE}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
const PRES_PROPS = `${XML_HEAD}<p:presentationPr ${NS}/>`;
const VIEW_PROPS = `${XML_HEAD}<p:viewPr ${NS}><p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="94660"/></p:normalViewPr><p:gridSpacing cx="76200" cy="76200"/></p:viewPr>`;
const TABLE_STYLES = `${XML_HEAD}<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>`;
const rels = (list) => `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([id, type, target]) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`).join('')}</Relationships>`;

export function pptx({ title = 'Presentation', slides = [], theme = 'dark' } = {}) {
  const T = THEMES[theme] || THEMES.dark;
  if (!slides.length) slides = [{ title }];
  const n = slides.length;
  const files = [
    {
      name: '[Content_Types].xml',
      data: `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>${slides.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join('')}<Override PartName="/ppt/presProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presProps+xml"/><Override PartName="/ppt/viewProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.viewProps+xml"/><Override PartName="/ppt/tableStyles.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.tableStyles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    },
    { name: '_rels/.rels', data: PKG_RELS('ppt/presentation.xml') },
    { name: 'ppt/presProps.xml', data: PRES_PROPS },
    { name: 'ppt/viewProps.xml', data: VIEW_PROPS },
    { name: 'ppt/tableStyles.xml', data: TABLE_STYLES },
    { name: 'docProps/core.xml', data: coreXml(title) },
    {
      name: 'ppt/presentation.xml',
      data: `${XML_HEAD}<p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${CX}" cy="${CY}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
    },
    { name: 'ppt/_rels/presentation.xml.rels', data: rels([['rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'], ...slides.map((_, i) => [`rId${i + 2}`, 'slide', `slides/slide${i + 1}.xml`]), [`rId${n + 2}`, 'theme', 'theme/theme1.xml'], [`rId${n + 3}`, 'presProps', 'presProps.xml'], [`rId${n + 4}`, 'viewProps', 'viewProps.xml'], [`rId${n + 5}`, 'tableStyles', 'tableStyles.xml']]) },
    { name: 'ppt/slideMasters/slideMaster1.xml', data: MASTER },
    { name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', data: rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'theme', '../theme/theme1.xml']]) },
    { name: 'ppt/slideLayouts/slideLayout1.xml', data: LAYOUT },
    { name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', data: rels([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]) },
    { name: 'ppt/theme/theme1.xml', data: THEME_XML },
    ...slides.flatMap((s, i) => [
      { name: `ppt/slides/slide${i + 1}.xml`, data: slideXml(s, T, i, n) },
      { name: `ppt/slides/_rels/slide${i + 1}.xml.rels`, data: rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml']]) },
    ]),
  ];
  return zip(files);
}

export const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
