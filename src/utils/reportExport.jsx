import { pdf } from "@react-pdf/renderer";
import ReportPdfDocument from "../components/reports/ReportPdfDocument.jsx";
import formatCurrency from "./formatCurrency.js";
import { formatMonthYearLabel } from "./monthOptions.js";
import { formatBusinessInstantDate } from "./businessInstantDate";
import { formatBusinessDateTime } from "./businessTime.js";

const MONTH_NAMES = [
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

function escapeCsvCell(value) {
    const text = value == null ? "" : String(value);
    if (/[",\n\r]/.test(text)) {
        return `"${text.replace(/"/g, '""')}"`;
    }
    return text;
}

function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
}

function formatReportDate(value, timeZone) {
    return formatBusinessInstantDate(value, timeZone) || "—";
}

function getReportTitle(reportData) {
    switch (reportData.reportType) {
        case "monthly-sales":
            return `Ventas del mes — ${formatMonthYearLabel(reportData.period.month, reportData.period.year)}`;
        case "yearly-sales":
            return `Ventas por año — ${reportData.period.year}`;
        case "inventory-movements":
            return `Movimiento de inventario — ${reportData.period.startDate} a ${reportData.period.endDate}`;
        case "sales-by-seller": {
            const range = `${reportData.period.startDate} a ${reportData.period.endDate}`;
            if (reportData.viewMode === "detail" && reportData.period.sellerName) {
                return `Ventas por vendedor — ${reportData.period.sellerName} (${range})`;
            }
            return `Ventas por vendedor — ${range}`;
        }
        case "work-orders":
            return `Órdenes de trabajo — ${reportData.period.startDate} a ${reportData.period.endDate}`;
        default:
            return "Reporte AppsFly";
    }
}

function buildCsvContent(reportData, timeZone) {
    const title = getReportTitle(reportData);
    const lines = [title, `Generado: ${formatBusinessDateTime(new Date(), timeZone)}`, ""];

    if (reportData.reportType === "monthly-sales") {
        lines.push(
            "Resumen",
            `Total ventas,${reportData.summary.totalSales}`,
            `Total abonado,${reportData.summary.totalPaid}`,
            `Saldo pendiente,${reportData.summary.totalPending}`,
            `Transacciones,${reportData.summary.transactionCount}`,
            "",
            "Fecha,N° venta,Cliente,Total,Abonado,Pendiente",
        );
        reportData.rows.forEach((row) => {
            lines.push([
                formatReportDate(row.date, timeZone),
                row.number ?? "—",
                row.customer,
                row.total,
                row.paid,
                row.pending,
            ].map(escapeCsvCell).join(","));
        });
    }

    if (reportData.reportType === "yearly-sales") {
        lines.push(
            "Resumen",
            `Total ventas,${reportData.summary.totalSales}`,
            `Total abonado,${reportData.summary.totalPaid}`,
            `Saldo pendiente,${reportData.summary.totalPending}`,
            `Transacciones,${reportData.summary.transactionCount}`,
            "",
            "Mes,Transacciones,Total ventas,Abonado,Pendiente",
        );
        reportData.rows.forEach((row) => {
            lines.push([
                MONTH_NAMES[row.month - 1] ?? row.month,
                row.transactionCount,
                row.totalSales,
                row.totalPaid,
                row.totalPending,
            ].map(escapeCsvCell).join(","));
        });
    }

    if (reportData.reportType === "inventory-movements") {
        lines.push(
            "Resumen",
            `Entradas,${reportData.summary.inboundMovements}`,
            `Salidas,${reportData.summary.outboundMovements}`,
            `Cant. entrada,${reportData.summary.inboundQuantity}`,
            `Cant. salida,${reportData.summary.outboundQuantity}`,
            `Neto,${reportData.summary.netQuantity}`,
            "",
            "Tipo,Fecha,Documento,SKU,Producto,Categoría,Cantidad,Total",
        );
        reportData.rows.forEach((row) => {
            lines.push([
                row.movementType,
                formatReportDate(row.date, timeZone),
                row.documentNumber,
                row.sku,
                row.productName,
                row.category,
                row.quantity,
                row.total,
            ].map(escapeCsvCell).join(","));
        });
    }

    if (reportData.reportType === "sales-by-seller") {
        lines.push(
            "Resumen",
            `Total ventas,${reportData.summary.totalSales}`,
            `Total abonado,${reportData.summary.totalPaid}`,
            `Saldo pendiente,${reportData.summary.totalPending}`,
            `Transacciones,${reportData.summary.transactionCount}`,
            `Vendedores,${reportData.summary.sellerCount}`,
            "",
        );

        if (reportData.viewMode === "detail") {
            lines.push("Fecha,N° venta,Cliente,Total,Abonado,Pendiente");
            reportData.rows.forEach((row) => {
                lines.push([
                    formatReportDate(row.date, timeZone),
                    row.number ?? "—",
                    row.customer,
                    row.total,
                    row.paid,
                    row.pending,
                ].map(escapeCsvCell).join(","));
            });
        } else {
            lines.push("Vendedor,Transacciones,Total ventas,Abonado,Pendiente");
            reportData.rows.forEach((row) => {
                lines.push([
                    row.sellerName,
                    row.transactionCount,
                    row.totalSales,
                    row.totalPaid,
                    row.totalPending,
                ].map(escapeCsvCell).join(","));
            });
        }
    }

    if (reportData.reportType === "work-orders") {
        const fmtDays = (value) => (value == null ? "" : value);
        lines.push(
            "Resumen",
            `Total OT,${reportData.summary.totalWorkOrders}`,
            `En lab/QC,${reportData.summary.inLabCount}`,
            `Listas,${reportData.summary.readyCount}`,
            `Entregadas,${reportData.summary.deliveredCount}`,
            `Prom. días creación→recibido,${reportData.summary.avgDaysCreatedToReceived ?? ""}`,
            `Prom. días creación→listo,${reportData.summary.avgDaysCreatedToReady ?? ""}`,
            `Prom. días creación→entrega,${reportData.summary.avgDaysCreatedToDelivered ?? ""}`,
            `Prom. días listo→entrega,${reportData.summary.avgDaysReadyToDelivered ?? ""}`,
            "",
            "OT,Venta,Cliente,Producto,Laboratorio,Estado,Creada,Recibida,Lista,Entregada,Días→Recib,Días→Listo,Días→Entreg,Días Listo→Entreg",
        );
        reportData.rows.forEach((row) => {
            lines.push([
                row.number ?? "—",
                row.saleNumber ?? "—",
                row.customer,
                row.product,
                row.laboratory,
                row.statusLabel || row.status,
                formatReportDate(row.createdAt, timeZone),
                formatReportDate(row.receivedAt, timeZone),
                formatReportDate(row.readyForDeliveryAt, timeZone),
                formatReportDate(row.deliveredAt, timeZone),
                fmtDays(row.daysCreatedToReceived),
                fmtDays(row.daysCreatedToReady),
                fmtDays(row.daysCreatedToDelivered),
                fmtDays(row.daysReadyToDelivered),
            ].map(escapeCsvCell).join(","));
        });
    }

    return `\uFEFF${lines.join("\n")}`;
}

export function downloadReportCsv(reportData, timeZone) {
    const csv = buildCsvContent(reportData, timeZone);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const slug = reportData.reportType.replace(/-/g, "_");
    downloadBlob(blob, `appsfly_${slug}_${Date.now()}.csv`);
}

export async function downloadReportPdf(reportData, timeZone) {
    const blob = await pdf(
        <ReportPdfDocument
            title={getReportTitle(reportData)}
            reportData={reportData}
            formatCurrency={formatCurrency}
            formatDate={(date) => formatReportDate(date, timeZone)}
            generatedAt={formatBusinessDateTime(new Date(), timeZone)}
            monthNames={MONTH_NAMES}
        />,
    ).toBlob();
    const slug = reportData.reportType.replace(/-/g, "_");
    downloadBlob(blob, `appsfly_${slug}_${Date.now()}.pdf`);
}
