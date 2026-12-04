const path = require('node:path');
const PDFDocument = require('pdfkit');

// DejaVu Sans is bundled because the built-in PDF fonts cannot show Vietnamese letters.
const FONT_REGULAR = path.join(__dirname, '../../assets/fonts/DejaVuSans.ttf');
const FONT_BOLD = path.join(__dirname, '../../assets/fonts/DejaVuSans-Bold.ttf');

const COLORS = { ink: '#1f2937', muted: '#6b7280', accent: '#0f766e', line: '#d1d5db', head: '#e6f4f1' };
const MARGIN = 48;
const MAX_CELL_CHARS = 400; // long free text is cut so one record cannot fill the whole document

function clip(value) {
  if (value === null || value === undefined || value === '') return '-';

  const text = String(value).replace(/\s+/g, ' ').trim();

  return text.length > MAX_CELL_CHARS ? text.slice(0, MAX_CELL_CHARS - 1) + '…' : text;
}

function ageText(months) {
  if (months === null || months === undefined) return '-';
  if (months < 12) return `${months} month${months === 1 ? '' : 's'}`;

  const years = Math.floor(months / 12);
  const rest = months % 12;

  return `${years} year${years === 1 ? '' : 's'}` + (rest ? ` ${rest} mo` : '');
}

// data: { pet, summary, weights, vaccinations, visits, generatedAt }
// Returns a Promise<Buffer> so the route can still answer with an error if anything fails.
function buildHealthReport({ pet, summary, weights, vaccinations, visits, generatedAt }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: MARGIN, bottom: 60, left: MARGIN, right: MARGIN },
      bufferPages: true,
      info: {
        Title: `PetCare health record - ${pet.name}`,
        Author: 'PetCare',
        Subject: 'Pet health record',
      },
    });
    const chunks = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    try {
      const width = doc.page.width - MARGIN * 2;
      const bottom = () => doc.page.height - doc.page.margins.bottom;

      doc.registerFont('Regular', FONT_REGULAR);
      doc.registerFont('Bold', FONT_BOLD);
      doc.font('Regular').fillColor(COLORS.ink);

      // ---- Title
      doc.font('Bold').fontSize(20).fillColor(COLORS.accent).text('PetCare', MARGIN, MARGIN, { continued: true });
      doc.font('Regular').fontSize(20).fillColor(COLORS.ink).text('  Pet health record');
      doc.moveDown(0.3);
      doc.moveTo(MARGIN, doc.y).lineTo(MARGIN + width, doc.y).strokeColor(COLORS.accent).lineWidth(1.5).stroke();
      doc.moveDown(0.8);

      // ---- Pet block
      doc.font('Bold').fontSize(16).fillColor(COLORS.ink).text(clip(pet.name));
      doc.font('Regular').fontSize(10).fillColor(COLORS.muted);
      const facts = [
        ['Species', pet.species],
        ['Breed', pet.breed],
        ['Gender', pet.gender ? pet.gender.charAt(0) + pet.gender.slice(1).toLowerCase() : null],
        ['Birth date', pet.birth_date],
        ['Age', pet.birth_date ? ageText(summary.pet.age_months) : null],
      ];
      doc.text(facts.map(([label, value]) => `${label}: ${clip(value)}`).join('   |   '), { width });
      doc.text(`Report date: ${summary.today}`);
      doc.moveDown(0.8);
      doc.fontSize(9).text(
        'History limits: latest 60 weights and up to 200 vaccinations and vet visits each. Long text is shortened; costs are omitted.',
        { width }
      );
      doc.moveDown(0.8);

      function heading(title) {
        if (doc.y + 70 > bottom()) doc.addPage();
        doc.font('Bold').fontSize(12).fillColor(COLORS.accent).text(title, MARGIN, doc.y);
        doc.moveDown(0.3);
      }

      function note(text) {
        doc.font('Regular').fontSize(10).fillColor(COLORS.muted).text(text, MARGIN, doc.y, { width });
        doc.moveDown(0.8);
      }

      // columns: [{ label, width (share), key }]
      function table(columns, rows) {
        const total = columns.reduce((sum, c) => sum + c.share, 0);
        const widths = columns.map((c) => (c.share / total) * width);
        const pad = 4;

        function rowHeight(cells, font) {
          doc.font(font).fontSize(9);
          return Math.max(...cells.map((cell, i) =>
            doc.heightOfString(cell, { width: widths[i] - pad * 2 }))) + pad * 2;
        }

        function drawRow(cells, font, fill) {
          const height = rowHeight(cells, font);
          if (doc.y + height > bottom()) {
            doc.addPage();
            drawHeader();
          }
          const top = doc.y;
          if (fill) doc.rect(MARGIN, top, width, height).fill(fill);
          let x = MARGIN;
          doc.font(font).fontSize(9).fillColor(COLORS.ink);
          cells.forEach((cell, i) => {
            doc.text(cell, x + pad, top + pad, { width: widths[i] - pad * 2 });
            x += widths[i];
          });
          doc.moveTo(MARGIN, top + height).lineTo(MARGIN + width, top + height)
            .strokeColor(COLORS.line).lineWidth(0.5).stroke();
          doc.y = top + height;
        }

        function drawHeader() {
          drawRow(columns.map((c) => c.label), 'Bold', COLORS.head);
        }

        drawHeader();
        for (const row of rows) {
          drawRow(columns.map((c) => clip(row[c.key])), 'Regular');
        }
        doc.moveDown(0.8);
      }

      // ---- Needs attention
      heading('Needs attention');
      if (summary.attention.length === 0) {
        note('Nothing needs attention right now.');
      } else {
        for (const item of summary.attention) {
          doc.font('Regular').fontSize(10).fillColor(COLORS.ink)
            .text(`•  ${item.message}`, MARGIN + 8, doc.y, { width: width - 8 });
        }
        doc.moveDown(0.8);
      }

      // ---- Weight
      heading('Weight history');
      const trend = summary.weight.trend;
      if (trend.status === 'CHANGED') {
        const sign = trend.change_kg > 0 ? '+' : '';
        note(`Last change: ${sign}${trend.change_kg} kg (${sign}${trend.change_percent}%) in ${trend.gap_days} days.`);
      }
      if (weights.length === 0) note('No weight records.');
      else table(
        [{ label: 'Date', key: 'date', share: 2 }, { label: 'Weight (kg)', key: 'kg', share: 2 }, { label: 'Note', key: 'note', share: 6 }],
        weights.map((w) => ({ date: w.measured_date, kg: Number(w.weight_kg).toFixed(2), note: w.note }))
      );

      // ---- Vaccinations
      heading('Vaccinations');
      if (vaccinations.length === 0) note('No vaccination records.');
      else table(
        [
          { label: 'Vaccine', key: 'vaccine_name', share: 3 }, { label: 'Given', key: 'given_date', share: 2 },
          { label: 'Next due', key: 'next_due_date', share: 2 }, { label: 'Clinic', key: 'clinic', share: 3 },
        ],
        vaccinations
      );

      // ---- Vet visits
      heading('Vet visits');
      if (visits.length === 0) note('No vet visits.');
      else table(
        [
          { label: 'Date', key: 'visit_date', share: 2 }, { label: 'Clinic', key: 'clinic', share: 2.5 },
          { label: 'Reason', key: 'reason', share: 3 }, { label: 'Diagnosis', key: 'diagnosis', share: 3 },
          { label: 'Follow-up', key: 'next_visit_date', share: 2 },
        ],
        visits
      );

      // ---- Footer on every page (margin trick so writing in the margin adds no page)
      const range = doc.bufferedPageRange();
      for (let i = range.start; i < range.start + range.count; i += 1) {
        doc.switchToPage(i);
        doc.page.margins.bottom = 0;
        doc.font('Regular').fontSize(8).fillColor(COLORS.muted);
        doc.text(
          `Generated by PetCare on ${generatedAt}. For information only, not a diagnosis. Talk to a veterinarian if you are worried.`,
          MARGIN, doc.page.height - 44, { width: width - 60, lineBreak: true }
        );
        doc.text(`Page ${i + 1} of ${range.count}`, MARGIN + width - 60, doc.page.height - 44, { width: 60, align: 'right' });
      }

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

module.exports = { buildHealthReport, clip, ageText };
