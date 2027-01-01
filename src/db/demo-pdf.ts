/**
 * Builds a small text-only PDF for the fictional demo deals. ASCII text only.
 * Each inner array is one page; the first line of a page is its heading.
 */
export function buildDemoPdf(pages: string[][]): Buffer {
  const escapeText = (line: string) =>
    line.replace(/[^\x20-\x7e]/g, "-").replace(/[\\()]/g, "\\$&");

  const objects: string[] = [];
  const pageIds = pages.map((_, i) => 4 + i * 2);

  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Count ${pages.length} /Kids [${pageIds
    .map((id) => `${id} 0 R`)
    .join(" ")}] >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";

  pages.forEach((lines, i) => {
    const text = ["Fictional demo company", ...lines]
      .map((line, n) => {
        const size = n === 0 ? 11 : n === 1 ? 26 : 15;
        return `/F1 ${size} Tf (${escapeText(line)}) Tj 0 -34 Td`;
      })
      .join("\n");
    const stream = `BT 56 470 Td\n${text}\nET`;
    objects[pageIds[i]] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 960 540] ` +
      `/Resources << /Font << /F1 3 0 R >> >> /Contents ${pageIds[i] + 1} 0 R >>`;
    objects[pageIds[i] + 1] =
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });

  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = body.length;
    body += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xrefAt = body.length;
  body += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id += 1) {
    body += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return Buffer.from(body, "ascii");
}
