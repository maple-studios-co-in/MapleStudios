import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import PDFDocument from "pdfkit";
import { create, type Font } from "fontkit";
import { AppError } from "../../lib/AppError.js";
import type { OfferParagraph, OfferTerms } from "./offers.schema.js";

const local = createRequire(import.meta.url);
const regularBytes = readFileSync(local.resolve("@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff"));
const boldBytes = readFileSync(local.resolve("@fontsource/noto-sans/files/noto-sans-latin-700-normal.woff"));
const font = create(regularBytes) as Font;
const logoMark = fileURLToPath(new URL("../../../assets/offers/logo-mark.png", import.meta.url));
const wordmark = fileURLToPath(new URL("../../../assets/offers/wordmark.png", import.meta.url));

export const OFFER_TEMPLATE_VERSION = 1;
export const MAX_OFFER_PDF_BYTES = 2 * 1024 * 1024;
export const MAX_SIGNED_PDF_BYTES = 2 * 1024 * 1024;
const maxPages = 24;
const maroon = "#741A14";
const ink = "#282322";
const muted = "#655956";
const rule = "#E3D7D1";
const left = 65;
const right = 45;
const top = 121;
const bottom = 97;

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
});
const currencyFormatter = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const printDate = (value: string) => dateFormatter.format(new Date(`${value}T00:00:00Z`));

export function defaultOfferParagraphs(terms: OfferTerms): OfferParagraph[] {
  const {
    title, engagementType, company, startDate, endDate, managerName, managerTitle,
    compensationType, monthlyPaise, location, workingSchedule, leaveAllowance, notice, acceptanceHours,
  } = terms;
  const internship = engagementType === "internship";
  const engagement = internship ? "internship" : "employment";
  const period = internship
    ? `Your internship runs from ${printDate(startDate)} to ${printDate(endDate!)}. It may be extended by written agreement between you and ${company.name}.`
    : `Your employment starts on ${printDate(startDate)}${endDate ? ` and ends on ${printDate(endDate)}` : ""}.`;
  const pay = compensationType === "unpaid"
    ? "This is an unpaid internship undertaken for training and learning. No stipend, salary, allowance or reimbursement is payable for the internship period."
    : `Your monthly ${internship ? "stipend" : "salary"} is INR ${currencyFormatter.format(monthlyPaise / 100)}.`;

  const opening = internship
    ? `We are pleased to offer you an internship at ${company.name} as ${title}. This letter sets out the terms of the internship.`
    : `We are pleased to offer you employment at ${company.name} as ${title}. This letter sets out the terms of your employment.`;
  const role = internship
    ? `You will work with the team as ${title}, under the guidance of the team. You will report to ${managerName}, ${managerTitle}.`
    : `You will work as ${title} and report to ${managerName}, ${managerTitle}.`;

  const paragraphs = [
    { label: "", body: opening },
    { label: "Period", body: period },
    { label: "Role and reporting", body: role },
    { label: internship ? "Stipend" : "Compensation", body: pay },
    { label: "Location and hours", body: `You will work ${location}, ${workingSchedule}. Any change to this pattern must be agreed with your manager in advance.` },
    { label: "Leave", body: `Your leave allowance is ${leaveAllowance}, with your manager's prior approval. Any further absence should be agreed in advance.` },
    { label: "Confidentiality and intellectual property", body: `During and after the ${engagement} you will keep confidential all client data, models, prompts, code and business information that is not public, and you will use client systems only for the work assigned to you. All work you produce during the ${engagement} belongs to ${company.name}. You will sign our confidentiality and intellectual property agreement when you accept this offer.` },
    { label: "Accounts and conduct", body: `${company.name} will provide the accounts and tools you need for your work. You are expected to follow company policies, including those on information security and the acceptable use of AI tools, and to return or delete company materials when the ${engagement} ends.` },
  ];
  if (internship) {
    paragraphs.push(
      { label: "On completion", body: "On satisfactory completion you will receive an internship certificate and, on request, a letter of recommendation. If your college requires a confirmation letter or a particular certificate format, let us know and we will provide it. Interns who do well may be considered for paid roles in future." },
      { label: "Nature of engagement", body: `This is an internship for training and experience, not an offer of employment, and it does not create an employer–employee relationship. Either side may end it with ${notice}.` },
    );
  } else {
    paragraphs.push({ label: "Notice", body: `The notice terms are ${notice}.` });
  }
  paragraphs.push(
    { label: "", body: `Please confirm your acceptance by signing below and returning a copy to ${company.email} within ${acceptanceHours} hours of receiving this letter.` },
    { label: "", body: "We look forward to working with you." },
  );
  return paragraphs;
}

function printable(...values: string[]) {
  for (const value of values) {
    for (const char of value) {
      if (char === "\n" || char === "\t") continue;
      if (/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(char) || !font.hasGlyphForCodePoint(char.codePointAt(0)!))
        throw AppError.badRequest("The offer contains characters the PDF font cannot render. Review the letter text.");
    }
  }
}

type RenderInput = { reference: string; employeeName: string; terms: OfferTerms };
type TextStyle = { size: number; color: string; font: string };
const bodyStyle = { size: 10.25, color: ink, font: "Offer" };

export function renderOfferPdf({ reference, employeeName, terms }: RenderInput, draft: boolean): Promise<Buffer> {
  const { company } = terms;
  const paragraphs = terms.paragraphs.length ? terms.paragraphs : defaultOfferParagraphs(terms);
  printable(reference, employeeName, ...Object.values(company),
    terms.title, terms.greetingName, terms.education, terms.deliveryEmail, terms.managerName,
    terms.managerTitle, terms.location, terms.workingSchedule, terms.leaveAllowance, terms.notice,
    ...paragraphs.flatMap(({ label, body }) => [label, body]));

  const margins = { top, bottom, left, right };
  const doc = new PDFDocument({
    size: "A4", margins, autoFirstPage: false, bufferPages: true,
    info: { Title: draft ? "Draft offer letter" : "Offer letter", Author: company.name },
  });
  doc.registerFont("Offer", regularBytes).registerFont("OfferBold", boldBytes);
  const buffers: Buffer[] = [];
  let bytes = 0;
  const output = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > MAX_OFFER_PDF_BYTES) doc.destroy(AppError.badRequest("The generated offer PDF exceeds 2 MiB."));
      else buffers.push(chunk);
    });
    doc.on("end", () => resolve(Buffer.concat(buffers)));
    doc.on("error", reject);
  });

  let style = bodyStyle;
  let pages = 0;
  function applyStyle(value: TextStyle) {
    doc.font(value.font).fontSize(value.size).fillColor(value.color);
  }
  function text(value: string, next: Partial<TextStyle> = {}) {
    style = { ...bodyStyle, ...next };
    applyStyle(style);
    doc.text(value, { lineGap: 3 });
  }
  function ensureSpace(points: number) {
    if (doc.y + points > doc.page.height - bottom) doc.addPage();
  }
  function fixed(value: string, x: number, y: number, width: number, height: number, options: Partial<TextStyle> = {}) {
    applyStyle({ size: 8, color: muted, font: "Offer", ...options });
    if (doc.heightOfString(value, { width }) > height)
      throw AppError.badRequest("The company contact or offer header exceeds the available PDF space.");
    doc.text(value, x, y, { width, height });
  }
  doc.on("pageAdded", () => {
    if (++pages > maxPages) throw AppError.badRequest("The letter exceeds the offer PDF page limit.");

    const width = doc.page.width - left - right;
    doc.rect(0, 0, 13, doc.page.height).fill(maroon);
    doc.image(logoMark, left, 31, { fit: [40, 27] });
    doc.image(wordmark, left + 43, 37, { fit: [157, 18] });
    fixed(company.website, left + width - 208, 30, 208, 47, { color: maroon });
    doc.moveTo(left, 78).lineTo(left + width, 78).lineWidth(0.7).stroke(rule);
    fixed("Intelligence, built into business", left, 89, 170, 21);
    fixed(`Ref. ${reference}`, left + 172, 89, width - 231, 28, { font: "OfferBold", color: maroon });
    if (draft) fixed("DRAFT", left + width - 54, 88, 54, 20, { size: 9, font: "OfferBold", color: maroon });

    applyStyle(style);
    doc.x = left;
    doc.y = top;
  });

  try {
    doc.addPage();
    text(printDate(terms.issueDate), { color: muted });
    doc.moveDown(0.65);
    text(employeeName, { size: 12, font: "OfferBold" });
    if (terms.education) text(terms.education);
    text(terms.deliveryEmail, { color: muted });
    doc.moveDown(1.1);
    text(`Offer of ${terms.engagementType} as ${terms.title}`, { size: 18, font: "OfferBold", color: maroon });
    doc.moveDown(0.6);
    text(`Dear ${terms.greetingName},`);
    doc.moveDown(0.6);
    for (const { label, body } of paragraphs) {
      if (label) {
        applyStyle({ ...bodyStyle, font: "OfferBold" });
        ensureSpace(doc.heightOfString(label, { lineGap: 3 }) + 32);
        text(label, { color: maroon, font: "OfferBold" });
      }
      text(body.replace(/\t/g, "    "));
      doc.moveDown(0.6);
    }

    applyStyle(bodyStyle);
    ensureSpace(doc.heightOfString(`Warm regards,\n${company.signatoryName}\n${company.signatoryTitle}, ${company.name}`, { lineGap: 3 }) + 111);
    text("Warm regards,");
    doc.moveDown(0.45);
    text(company.signatoryName, { font: "OfferBold" });
    text(`${company.signatoryTitle}, ${company.name}`, { color: muted });
    doc.moveDown(1.5);
    text("Accepted and agreed", { size: 13, font: "OfferBold", color: maroon });
    const lineY = doc.y + 26;
    const width = doc.page.width - left - right;
    const column = width / 3;
    ["Name", "Signature", "Date"].forEach((label, index) => {
      const x = left + index * column;
      doc.moveTo(x, lineY).lineTo(x + column - 16, lineY).lineWidth(0.7).stroke(rule);
      fixed(label, x, lineY + 6, column - 16, 17);
    });

    for (let page = 0; page < pages; page++) {
      doc.switchToPage(page);
      const y = doc.page.height - 85;
      doc.moveTo(left, y).lineTo(left + width, y).lineWidth(0.7).stroke(rule);
      const columns = [
        { label: "Address", value: company.address, offset: 0, width: 203 },
        { label: "Contact us", value: company.phone, offset: 214, width: 95 },
        { label: "Email us", value: company.email, offset: 320, width: width - 320 },
      ];
      for (const col of columns) {
        fixed(col.label, left + col.offset, y + 9, col.width, 13, { font: "OfferBold", color: maroon });
        fixed(col.value, left + col.offset, y + 22, col.width, 45);
      }
      doc.font("Offer").fontSize(8).fillColor(muted)
        .text(`${page + 1} / ${pages}`, left + width - 29, doc.page.height - 19, { lineBreak: false });
    }
    doc.end();
  } catch (error) {
    doc.destroy(error instanceof Error ? error : new Error("Could not render offer PDF."));
  }
  return output;
}
