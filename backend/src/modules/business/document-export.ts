import fs from "node:fs";
import { paymentImage } from "./payment-image.js";
import type { CompanyProfile } from "./documents.schema.js";
import {
  Document,
  Paragraph,
  TextRun,
  Header,
  Footer,
  PageNumber,
  ImageRun,
  Packer,
  Table,
  TableRow,
  TableCell,
  WidthType,
  AlignmentType,
  HeadingLevel,
  BorderStyle,
} from "docx";
import type { DraftSnapshot } from "./documents.service.js";
export type ExportDraft = {
  title: string;
  subject: string;
  body: string;
  kind: string;
  revision: number;
  snapshot: DraftSnapshot;
};
const logoPath = new URL(
  "../../../../public/brand/maple-mark.png",
  import.meta.url,
);
const logo = () => {
  try {
    return fs.readFileSync(logoPath);
  } catch {
    return undefined;
  }
};
export const escapeHtml = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
const money = (n: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(
    n / 100,
  );
const paymentRows = (c: CompanyProfile) =>
  [
    ["Account holder", c.bankBeneficiary],
    ["Bank", c.bankName],
    ["Account number", c.bankAccount],
    ["IFSC", c.bankIfsc],
    ["UPI ID", c.upiId],
    ["UPI payee", c.upiPayee],
  ].filter((row): row is [string, string] => Boolean(row[1]));
function qrImage(c: CompanyProfile) {
  if (!c.paymentQr) return undefined;
  return paymentImage(c.paymentQr);
}
export function renderHtml(d: ExportDraft) {
  const s = d.snapshot,
    c = s.company,
    inv = s.invoice,
    mark = logo();
  const h = escapeHtml;
  const payments = paymentRows(c),
    qr = inv ? qrImage(c) : undefined;
  const footer = [c.website, c.email, c.phone]
    .filter(Boolean)
    .map(h)
    .join(" · ");
  let financial = "";
  if (inv) {
    financial = `<section><table class="parties"><thead><tr><th>From</th><th>Bill to</th></tr></thead><tbody><tr><td><strong>${h(c.legalName || c.name)}</strong><p>${h(c.address || "Address not set")}</p><p>GSTIN: ${h(c.gstin || "Not set")}</p></td><td><strong>${h(s.client.name)}</strong><p>${h(s.client.billingAddress || "Address not set")}</p><p>GSTIN: ${h(s.client.gstin || "Not provided")}</p></td></tr></tbody></table><table class="details"><tbody><tr><th>Invoice reference</th><td>${h(inv.reference)}</td><th>Invoice date</th><td>${h(inv.issueDate)}</td></tr><tr><th>Payment due</th><td>${h(inv.dueDate)}</td><th>Purchase order</th><td>${h(inv.poNumber || "—")}</td></tr><tr><th>Place of supply</th><td colspan="3">${h(inv.placeOfSupply || "Not set")}</td></tr></tbody></table><table class="lines"><thead><tr>${["Description / SAC", "Qty", "Rate", "Discount", "Tax", "Total"].map((x) => `<th>${x}</th>`).join("")}</tr></thead><tbody>${inv.lines.map((l) => `<tr><td>${h(l.description)}<br><small>${h(l.sac || "SAC not set")}</small></td><td>${h(l.quantityHundredths / 100)}</td><td>${money(l.unitPrice)}</td><td>${money(l.discount)}</td><td>${money(l.cgst + l.sgst + l.igst)}<br><small>${l.taxRateBps / 100}%</small></td><td>${money(l.total)}</td></tr>`).join("")}</tbody></table><table class="totals"><tbody>${Object.entries(
      {
        Subtotal: inv.totals.subtotal,
        Discount: inv.totals.discount,
        "Taxable value": inv.totals.taxable,
        CGST: inv.totals.cgst,
        SGST: inv.totals.sgst,
        IGST: inv.totals.igst,
        "Total INR": inv.totals.total,
      },
    )
      .map(
        ([label, n]) =>
          `<tr${label === "Total INR" ? ' class="grand-total"' : ""}><th>${label}</th><td>${money(n)}</td></tr>`,
      )
      .join(
        "",
      )}</tbody></table><section class="payment"><h3>Payment details</h3>${payments.length ? `<table class="details"><tbody>${payments.map(([label, value]) => `<tr><th>${h(label)}</th><td>${h(value)}</td></tr>`).join("")}</tbody></table>` : ""}${qr ? `<figure><img src="${qr.url}" alt="Payment QR code" style="width:160px;max-height:200px;object-fit:contain"><figcaption>Scan to pay · Verify the recipient and amount in your payment app.</figcaption></figure>` : ""}<p>${h(c.paymentInstructions || (!payments.length && !qr ? "Payment instructions not set." : "")).replace(/\n/g, "<br>")}</p></section><p>${h(inv.notes).replace(/\n/g, "<br>")}</p></section>`;
  }
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${h(d.title)} — Draft</title><meta name="referrer" content="no-referrer"><style>@page{size:Letter;margin:18mm}*{box-sizing:border-box}body{font:11pt Arial,sans-serif;color:#171717;margin:0 auto;max-width:780px;padding:24px;line-height:1.5;overflow-wrap:anywhere}.page{width:100%;border-collapse:collapse}.page>thead{display:table-header-group}.page>tfoot{display:table-footer-group}.page>thead td{padding-bottom:20px}.page>tfoot td{padding-top:18px;font-size:9pt;color:#555}.brand{display:flex;gap:16px;align-items:center}.brand img{width:62px;height:auto}.brand strong{font-size:17pt}.brand p{margin:0;font-size:9pt}.draft{color:#741a14;font-weight:bold;letter-spacing:2px;font-size:9pt}h1{font:24pt Georgia,serif;margin:12px 0;color:#000}h3{color:#000;font-size:11pt;margin-top:20px}.body p{white-space:pre-wrap;margin:0 0 12px;orphans:3;widows:3}.lines{width:100%;border-collapse:collapse;font-size:9pt;margin:18px 0}.lines th{text-align:left;background:#f1ebe2;padding:8px}.lines td{border-bottom:1px solid #ddd;padding:8px;vertical-align:top}.lines th:first-child{width:34%}.lines tr{break-inside:avoid}.totals{max-width:330px;margin-left:auto}.totals p{display:flex;justify-content:space-between;gap:16px;margin:6px 0}.payment{break-inside:avoid}.payment figure{margin:16px 0}.payment figcaption{font-size:9pt;color:#555}.invoice-brand{padding:22px;background:linear-gradient(115deg,#741a14 0%,#a44d40 60%,#d6a18b 100%);color:#fff8ed;border-radius:10px}.invoice-brand img{filter:brightness(0) invert(1)}.parties,.details,.totals{border-collapse:collapse;width:100%;font-size:10pt;margin:18px 0}.parties{table-layout:fixed}.parties th,.details th,.totals th{text-align:left;background:#f6ece5;color:#522019;font-weight:600}.parties td,.parties th,.details td,.details th,.totals td,.totals th,.lines td,.lines th{border:1px solid #d7bfb1;padding:10px;vertical-align:top}.parties p{margin:7px 0;white-space:pre-wrap}.lines th{background:#741a14;color:white}.lines tbody tr:nth-child(even){background:#fcf7f2}.lines td:not(:first-child){text-align:right}.totals{width:330px;margin-left:auto;break-inside:avoid}.totals td{text-align:right}.totals .grand-total th,.totals .grand-total td{background:#741a14;color:white;font-weight:bold;font-size:12pt}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}@media print{body{max-width:none;padding:0}.parties{break-inside:avoid}.lines thead{display:table-header-group}h1,h3{break-after:avoid}}</style></head><body><table class="page"><thead><tr><td><div class="brand${inv ? " invoice-brand" : ""}">${mark ? `<img src="data:image/png;base64,${mark.toString("base64")}" alt="Maple Studios logo">` : ""}<div><strong>${h(c.name)}</strong><p>${h(c.address)}</p></div></div></td></tr></thead><tfoot><tr><td>${footer}<br>Draft for review · Revision ${d.revision}</td></tr></tfoot><tbody><tr><td><p class="draft">DRAFT FOR REVIEW</p><h1>${h(d.title)}</h1><p>${h(s.client.name)} · ${h(s.project.title)}<br>${h(s.documentDate)}${s.reference ? ` · ${h(s.reference)}` : ""}</p>${d.subject ? `<p><strong>Subject:</strong> ${h(d.subject)}</p>` : ""}<div class="body">${d.body
    .split(/\n\n+/)
    .map((p) => `<p>${h(p)}</p>`)
    .join("")}</div>${financial}</td></tr></tbody></table></body></html>`;
}
export async function renderDocx(d: ExportDraft) {
  const s = d.snapshot,
    c = s.company,
    mark = logo();
  const p = (text: string) =>
    new Paragraph({
      children: text
        .split("\n")
        .map(
          (line, index) =>
            new TextRun({ text: line, ...(index ? { break: 1 } : {}) }),
        ),
      spacing: { after: 160 },
      widowControl: true,
    });
  const border = { style: BorderStyle.SINGLE, size: 4, color: "D7BFB1" };
  const tableBorders = {
    top: border,
    bottom: border,
    left: border,
    right: border,
    insideHorizontal: border,
    insideVertical: border,
  };
  const pairTable = (rows: string[][], width = 10240, emphasizeLast = false) =>
    new Table({
      width: { size: width, type: WidthType.DXA },
      alignment: width < 10240 ? AlignmentType.RIGHT : AlignmentType.LEFT,
      columnWidths: [width / 2, width / 2],
      borders: tableBorders,
      rows: rows.map(
        (values, index) =>
          new TableRow({
            cantSplit: true,
            children: values.map(
              (value, col) =>
                new TableCell({
                  width: { size: width / 2, type: WidthType.DXA },
                  margins: { top: 110, bottom: 110, left: 140, right: 140 },
                  shading: {
                    fill:
                      emphasizeLast && index === rows.length - 1
                        ? "741A14"
                        : col === 0
                          ? "F6ECE5"
                          : "FFFFFF",
                  },
                  children: [
                    new Paragraph({
                      children: value.split("\n").map(
                        (line, n) =>
                          new TextRun({
                            text: line,
                            ...(n ? { break: 1 } : {}),
                            size: 20,
                            bold:
                              col === 0 ||
                              (emphasizeLast && index === rows.length - 1),
                            color:
                              emphasizeLast && index === rows.length - 1
                                ? "FFFFFF"
                                : "171717",
                          }),
                      ),
                    }),
                  ],
                }),
            ),
          }),
      ),
    });
  const paragraphs: (Paragraph | Table)[] = [
    new Paragraph({ text: "DRAFT FOR REVIEW", spacing: { after: 160 } }),
    new Paragraph({ text: d.title, heading: HeadingLevel.TITLE }),
    p(`${s.client.name} · ${s.project.title}`),
    p(`${s.documentDate}${s.reference ? " · " + s.reference : ""}`),
  ];
  if (d.subject) paragraphs.push(p("Subject: " + d.subject));
  for (const text of d.body.split("\n")) paragraphs.push(p(text));
  const inv = s.invoice;
  if (inv) {
    paragraphs.push(
      pairTable([
        [
          `FROM\n${c.legalName || c.name}\n${c.address || "Address not set"}\nGSTIN: ${c.gstin || "Not set"}`,
          `BILL TO\n${s.client.name}\n${s.client.billingAddress || "Address not set"}\nGSTIN: ${s.client.gstin || "Not provided"}`,
        ],
      ]),
      p(""),
      pairTable([
        ["Invoice reference", inv.reference],
        ["Invoice date / Payment due", `${inv.issueDate} / ${inv.dueDate}`],
        [
          "Purchase order / Place of supply",
          `${inv.poNumber || "—"} / ${inv.placeOfSupply || "Not set"}`,
        ],
      ]),
      p(""),
    );
    const row = (values: string[], header = false) =>
      new TableRow({
        tableHeader: header,
        cantSplit: true,
        children: values.map(
          (text, index) =>
            new TableCell({
              width: {
                size: [3600, 650, 1500, 1200, 1690, 1600][index]!,
                type: WidthType.DXA,
              },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text,
                      bold: header,
                      size: 18,
                      color: header ? "FFFFFF" : "171717",
                    }),
                  ],
                }),
              ],
              margins: { top: 100, bottom: 100, left: 100, right: 100 },
              ...(header ? { shading: { fill: "741A14" } } : {}),
            }),
        ),
      });
    paragraphs.push(
      new Table({
        width: { size: 10240, type: WidthType.DXA },
        columnWidths: [3600, 650, 1500, 1200, 1690, 1600],
        borders: tableBorders,
        rows: [
          row(
            ["Description / SAC", "Qty", "Rate", "Discount", "Tax", "Total"],
            true,
          ),
          ...inv.lines.map((l) =>
            row([
              l.description + (l.sac ? " / " + l.sac : ""),
              String(l.quantityHundredths / 100),
              money(l.unitPrice),
              money(l.discount),
              `${money(l.cgst + l.sgst + l.igst)} (${l.taxRateBps / 100}%)`,
              money(l.total),
            ]),
          ),
        ],
      }),
    );
    paragraphs.push(
      p(""),
      pairTable(
        Object.entries({
          Subtotal: inv.totals.subtotal,
          Discount: inv.totals.discount,
          "Taxable value": inv.totals.taxable,
          CGST: inv.totals.cgst,
          SGST: inv.totals.sgst,
          IGST: inv.totals.igst,
          "Total INR": inv.totals.total,
        }).map(([label, value]) => [label, money(value)]),
        4800,
        true,
      ),
    );
    paragraphs.push(
      new Paragraph({
        text: "Payment instructions",
        heading: HeadingLevel.HEADING_1,
      }),
      ...(paymentRows(c).length ? [pairTable(paymentRows(c)), p("")] : []),
      p(
        c.paymentInstructions ||
          (!paymentRows(c).length && !c.paymentQr
            ? "Payment instructions not set."
            : ""),
      ),
      p(inv.notes),
    );
    const qr = qrImage(c);
    if (qr) {
      const scale = Math.min(160 / qr.width, 200 / qr.height);
      paragraphs.push(
        new Paragraph({
          children: [
            new ImageRun({
              type: "png",
              data: qr.data,
              transformation: {
                width: Math.round(qr.width * scale),
                height: Math.round(qr.height * scale),
              },
              altText: {
                title: "Payment QR code",
                description: "Scan to pay; verify recipient and amount",
                name: "Payment QR code",
              },
            }),
          ],
          keepNext: true,
        }),
        p("Scan to pay · Verify the recipient and amount in your payment app."),
      );
    }
  }
  const document = new Document({
    creator: c.name,
    title: d.title,
    styles: {
      default: {
        document: {
          run: { font: "Arial", size: 22, color: "000000" },
          paragraph: { spacing: { line: 276 } },
        },
      },
      paragraphStyles: [
        {
          id: "Title",
          name: "Title",
          basedOn: "Normal",
          next: "Normal",
          run: { font: "Georgia", size: 44, color: "000000" },
          paragraph: { spacing: { after: 240 } },
        },
        {
          id: "Heading1",
          name: "Heading 1",
          basedOn: "Normal",
          next: "Normal",
          run: { font: "Arial", size: 26, bold: true, color: "000000" },
          paragraph: { spacing: { before: 240, after: 120 }, keepNext: true },
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: 12240, height: 15840 },
            margin: {
              top: inv ? 1950 : 1650,
              bottom: 1200,
              left: 1000,
              right: 1000,
              header: 450,
              footer: 450,
            },
          },
        },
        headers: {
          default: new Header({
            children: [
              ...(inv
                ? [
                    new Paragraph({
                      children: [
                        new ImageRun({
                          type: "png",
                          data: fs.readFileSync(
                            new URL(
                              "../../../../public/brand/invoice-gradient.png",
                              import.meta.url,
                            ),
                          ),
                          transformation: { width: 682, height: 18 },
                        }),
                      ],
                      spacing: { after: 140 },
                    }),
                  ]
                : []),
              new Paragraph({
                children: [
                  ...(mark
                    ? [
                        new ImageRun({
                          type: "png",
                          data: mark,
                          transformation: { width: 48, height: 31 },
                        }),
                      ]
                    : []),
                  new TextRun({
                    text: "  " + c.name,
                    bold: true,
                    size: 28,
                    color: "000000",
                  }),
                ],
              }),
              new Paragraph({
                children: [
                  new TextRun({ text: c.address, size: 18, color: "000000" }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: [c.website, c.email, c.phone]
                      .filter(Boolean)
                      .join(" · "),
                    size: 16,
                  }),
                ],
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: `Draft for review · Revision ${d.revision} · Page `,
                    size: 16,
                  }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 16 }),
                  new TextRun({ text: " of ", size: 16 }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16 }),
                ],
              }),
            ],
          }),
        },
        children: paragraphs,
      },
    ],
  });
  return Packer.toBuffer(document);
}

/** Reviewed lead text has its own explicit context. It never pretends to be a
 * project/client draft and does not read company banking or tax settings. */
export type ReviewedTextDocument = {
  title: string;
  reference: string;
  version: number;
  recipient: string;
  issuedAt: string;
  scope: string;
  commercialTerms: string;
};
export function renderReviewedTextHtml(d: ReviewedTextDocument) {
  const h = escapeHtml;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>${h(d.title)}</title><style>@page{size:A4;margin:20mm}body{font:11pt Arial,sans-serif;line-height:1.6;color:#171717;max-width:760px;margin:32px auto;padding:24px;overflow-wrap:anywhere}h1{font:26pt Georgia,serif}h2{font-size:14pt;margin-top:28px}p{white-space:pre-wrap}.meta{color:#555;font-size:9pt}.brand{font-weight:bold;letter-spacing:2px;color:#741a14}</style></head><body><div class="brand">MAPLE STUDIOS</div><h1>${h(d.title)}</h1><p>${h(d.recipient)}</p><p class="meta">${h(d.reference)} · Issued version ${d.version}<br>${h(d.issuedAt)}</p><h2>Scope</h2><p>${h(d.scope)}</p><h2>Commercial terms</h2><p>${h(d.commercialTerms)}</p></body></html>`;
}
export async function renderReviewedTextDocx(d: ReviewedTextDocument) {
  const paragraph = (text: string) => new Paragraph({ children: text.split('\n').map((line,index) => new TextRun({ text: line, ...(index ? { break: 1 } : {}) })), spacing: { after: 160 } });
  const document = new Document({ sections: [{ children: [
    new Paragraph({ children: [new TextRun({ text: 'MAPLE STUDIOS', bold: true, color: '741A14' })] }),
    new Paragraph({ text: d.title, heading: HeadingLevel.TITLE }),
    paragraph(d.recipient), paragraph(`${d.reference} · Issued version ${d.version}\n${d.issuedAt}`),
    new Paragraph({ text: 'Scope', heading: HeadingLevel.HEADING_1 }), paragraph(d.scope),
    new Paragraph({ text: 'Commercial terms', heading: HeadingLevel.HEADING_1 }), paragraph(d.commercialTerms),
  ] }] });
  return Packer.toBuffer(document);
}
