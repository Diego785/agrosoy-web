import {
  contentLabel,
  priceUnitLabel,
  quantityUnitLabel,
} from "@/modules/catalog/presentation/catalog-labels";
import { TRANSFER_ALERT_DAYS } from "@/modules/inventory/domain/transfer";
import {
  BELOW_MINIMUM_PATH,
  STOCK_PATH,
  TRANSFERS_PATH,
  transferPath,
} from "@/modules/inventory/presentation/inventory-routes";
import { LEGAL_CASES_PATH } from "@/modules/legal-collection/presentation/legal-routes";
import { STATEMENTS_PATH } from "@/modules/receivables/presentation/statement-routes";
import { formatCount, formatDate, formatQuantity, formatUsd } from "@/shared/presentation/format";
import type { DigestRenderer, Recipient } from "../application/notification-ports";
import type { Digest, DigestPresentation, DigestTransfer } from "../domain/daily-email";

/** An email lists this many of each kind; the rest are a link away. */
const LISTED = 10;

type Section = { title: string; lines: string[]; more: number; link: { label: string; path: string } };

const counted = (count: number, one: string, many: string) =>
  count === 1 ? `1 ${one}` : `${formatCount(count)} ${many}`;

/** "Fulvin 40-22 · 20 L" */
const presentationText = (presentation: DigestPresentation) =>
  `${presentation.productName} · ${contentLabel(presentation)}`;

/** "200 litros", "1 envase" */
function quantityText(presentation: DigestPresentation, quantity: string): string {
  const shown = formatQuantity(quantity);
  return `${shown} ${shown === "1" ? priceUnitLabel(presentation) : quantityUnitLabel(presentation)}`;
}

function expiryText(expiresOn: string, days: number): string {
  if (days === 0) return "vence hoy";
  if (days < 0) return `venció el ${formatDate(expiresOn)} (hace ${counted(-days, "día", "días")})`;
  return `vence el ${formatDate(expiresOn)} (en ${counted(days, "día", "días")})`;
}

function transferLine(transfer: DigestTransfer): string {
  const age = transfer.days === 0 ? "hoy" : `hace ${counted(transfer.days, "día", "días")}`;
  return `De ${transfer.from.name} a ${transfer.to.name}, salió el ${formatDate(transfer.shippedOn)} (${age}) · ${counted(transfer.lineCount, "producto", "productos")}`;
}

function section<T>(
  title: string,
  items: readonly T[],
  line: (item: T) => string,
  link: Section["link"],
): Section[] {
  if (items.length === 0) return [];
  return [{ title, lines: items.slice(0, LISTED).map(line), more: Math.max(items.length - LISTED, 0), link }];
}

function sections(digest: Digest): Section[] {
  return [
    ...section(
      "Lotes vencidos o por vencer",
      digest.expiringLots,
      (lot) =>
        `${presentationText(lot.presentation)}, lote ${lot.lotCode}: ${expiryText(lot.expiresOn, lot.days)} · ${quantityText(lot.presentation, lot.quantity)} en ${lot.warehouse.name}`,
      { label: "Ver el stock", path: `${STOCK_PATH}?lots=expiring` },
    ),
    ...section(
      "Bajo el mínimo",
      digest.belowMinimum,
      (row) =>
        `${presentationText(row.presentation)} en ${row.warehouse.name}: hay ${quantityText(row.presentation, row.held)}, el mínimo es ${formatQuantity(row.minimum)}`,
      { label: "Ver los mínimos", path: BELOW_MINIMUM_PATH },
    ),
    ...section("Traspasos por recibir", digest.transfersToReceive, transferLine, {
      label: digest.transfersToReceive.length === 1 ? "Recibir el traspaso" : "Ver los traspasos",
      path:
        digest.transfersToReceive.length === 1
          ? transferPath(digest.transfersToReceive[0]!.id)
          : `${TRANSFERS_PATH}?status=in_transit`,
    }),
    ...section(
      `Traspasos con más de ${TRANSFER_ALERT_DAYS} días en camino`,
      digest.lateTransfers,
      transferLine,
      { label: "Ver los traspasos", path: `${TRANSFERS_PATH}?status=in_transit` },
    ),
    ...section(
      "Clientes con deuda vencida",
      digest.overdueCustomers,
      (customer) => `${customer.name}: ${formatUsd(customer.overdue)}`,
      { label: "Ver los estados de cuenta", path: `${STATEMENTS_PATH}?technician=all&status=overdue` },
    ),
    ...section(
      "Cuotas de acuerdos legales",
      digest.legalInstallments,
      (installment) =>
        `${installment.customer.name}: cuota de ${installment.kind === "capital" ? "capital" : "interés"} de ${formatUsd(installment.pendingUsd)}, ${installment.overdue ? "venció" : "vence"} el ${formatDate(installment.dueOn)}`,
      { label: "Ver la cobranza legal", path: `${LEGAL_CASES_PATH}?status=agreement` },
    ),
  ];
}

/** "2 lotes por vencer, 1 traspaso por recibir y 3 clientes con deuda vencida" */
function summary(digest: Digest): string {
  const parts = [
    digest.expiringLots.length > 0 &&
      counted(digest.expiringLots.length, "lote vencido o por vencer", "lotes vencidos o por vencer"),
    digest.belowMinimum.length > 0 &&
      counted(digest.belowMinimum.length, "producto bajo el mínimo", "productos bajo el mínimo"),
    digest.transfersToReceive.length > 0 &&
      counted(digest.transfersToReceive.length, "traspaso por recibir", "traspasos por recibir"),
    digest.lateTransfers.length > 0 &&
      counted(digest.lateTransfers.length, "traspaso demorado", "traspasos demorados"),
    digest.overdueCustomers.length > 0 &&
      counted(digest.overdueCustomers.length, "cliente con deuda vencida", "clientes con deuda vencida"),
    digest.legalInstallments.length > 0 &&
      counted(digest.legalInstallments.length, "cuota de acuerdo legal", "cuotas de acuerdos legales"),
  ].filter((part): part is string => typeof part === "string");
  return parts.length <= 1 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} y ${parts.at(-1)}`;
}

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

/**
 * A person's daily email, in plain text and in simple HTML that any mail program shows (D66). The
 * test says it is one, and says so too when nothing waits.
 */
export function digestRenderer(appUrl: string): DigestRenderer {
  const base = appUrl.replace(/\/$/, "");
  return (digest: Digest, recipient: Recipient, { test }: { test: boolean }) => {
    const greeting = `Hola, ${recipient.actor.name.split(" ")[0]}:`;
    const found = sections(digest);
    const subject = found.length > 0 ? `Agrosoil · ${summary(digest)}` : "Agrosoil · Correo de prueba";
    const intro =
      found.length > 0
        ? test
          ? "Esta es una prueba: así te llegará el correo de las 7:00 con lo que hoy tienes pendiente."
          : "Esto tienes pendiente hoy en Agrosoil."
        : "La cuenta de correo funciona. Hoy no tienes nada pendiente; cuando lo tengas, te llegará un correo como este a las 7:00.";
    const footer = "Un correo al día, solo cuando hay algo pendiente.";

    const text = [
      greeting,
      "",
      intro,
      ...found.flatMap((part) => [
        "",
        part.title.toUpperCase(),
        ...part.lines.map((line) => `- ${line}`),
        ...(part.more > 0 ? [`… y ${formatCount(part.more)} más.`] : []),
        `${part.link.label}: ${base}${part.link.path}`,
      ]),
      "",
      `Abrir Agrosoil: ${base}`,
      "",
      footer,
    ].join("\n");

    const html = `<!DOCTYPE html>
<html lang="es"><body style="margin:0;padding:24px;background:#f4f6f4;font-family:Arial,Helvetica,sans-serif;color:#1f2a24;">
<div style="max-width:640px;margin:0 auto;background:#ffffff;border-radius:12px;padding:24px;">
<p style="margin:0 0 4px;font-size:13px;color:#4c6b57;font-weight:bold;">Agrosoil${test ? " · prueba" : ""}</p>
<p style="margin:0 0 16px;font-size:15px;">${escapeHtml(greeting)}</p>
<p style="margin:0 0 16px;font-size:15px;">${escapeHtml(intro)}</p>
${found
  .map(
    (part) => `<h2 style="margin:20px 0 8px;font-size:15px;color:#1f5130;">${escapeHtml(part.title)}</h2>
<ul style="margin:0;padding-left:20px;font-size:14px;line-height:1.5;">
${part.lines.map((line) => `<li>${escapeHtml(line)}</li>`).join("\n")}
</ul>
${part.more > 0 ? `<p style="margin:4px 0 0;font-size:14px;color:#5b6b61;">… y ${formatCount(part.more)} más.</p>` : ""}
<p style="margin:8px 0 0;font-size:14px;"><a href="${escapeHtml(base + part.link.path)}" style="color:#1f7a3e;">${escapeHtml(part.link.label)}</a></p>`,
  )
  .join("\n")}
<p style="margin:24px 0 0;font-size:14px;"><a href="${escapeHtml(base)}" style="color:#1f7a3e;">Abrir Agrosoil</a></p>
<p style="margin:16px 0 0;font-size:12px;color:#7a877f;">${escapeHtml(footer)}</p>
</div></body></html>`;

    return { subject: test && found.length > 0 ? `Prueba · ${subject}` : subject, text, html };
  };
}
