import { parseTransactionAmount } from "./transactionUtils.js";
import { businessInstantDateKey } from "./businessInstantDate";

export const TRANSACTION_KPI_VIEWS = {
    cash: {
        title: "Efectivo disponible",
        subtitle: "Entradas y salidas en efectivo del libro de caja",
    },
    inMonth: {
        title: "Entradas del mes",
        subtitle: "Movimientos de entrada registrados en el mes en curso",
    },
    outMonth: {
        title: "Salidas del mes",
        subtitle: "Movimientos de salida registrados en el mes en curso",
    },
};

export function filterTransactionsForKpiView(transactions, view, monthKey, timeZone) {
    if (!Array.isArray(transactions)) return [];

    const direction = view === "inMonth" ? "IN" : view === "outMonth" ? "OUT" : null;
    if (!direction) return [];

    return transactions.filter((row) => {
        if (businessInstantDateKey(row.createdAt, timeZone).slice(0, 7) !== monthKey) return false;
        return parseTransactionAmount(row).direction === direction;
    });
}
