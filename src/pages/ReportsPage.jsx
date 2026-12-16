import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
    FaCalendarAlt,
    FaChartBar,
    FaBoxes,
    FaFilePdf,
    FaFileExcel,
    FaEye,
    FaDownload,
    FaSpinner,
    FaChevronRight,
    FaTimes,
    FaUserTie,
    FaClipboardList,
} from "react-icons/fa";
import ExpensePageLayout from "../components/ui/ExpensePageLayout.jsx";
import { resolveBusinessTimezone } from "../utils/businessTime.js";
import { formatBusinessInstantDate } from "../utils/businessInstantDate";
import {
    CustomerPurchasesFilters,
    CustomerPurchasesPreview,
} from "../components/reports/CustomerPurchasesReport";
import ItemSalesReport from "../components/reports/ItemSalesReport";
import {useChannels,ChannelFilter} from "../components/sales/Channels";
import { useAuth } from "../context/authContext.jsx";
import {
    KPI_CARD,
    KPI_ICON_PRIMARY,
    KPI_ICON_SECONDARY,
    KPI_ICON_AMBER,
    KPI_LABEL,
    KPI_VALUE,
    PRIMARY_BTN,
    TABLE_WRAPPER,
    THEAD,
    TH,
    TBODY,
    TD,
    TD_AMOUNT,
    TR_ROW,
    formatRecordCount,
} from "../utils/expenseUiPatterns.js";
import {
    generateMonthOptions,
    getCurrentMonthYear,
    toMonthYearKey,
    parseMonthYearKey,
    formatMonthYearLabel,
} from "../utils/monthOptions.js";
import { generateReportRequest } from "../api/reports.js";
import { getCategories } from "../api/category.js";
import { getBusinessMembersRequest } from "../api/userBusiness.js";
import { getLaboratories } from "../api/laboratories.js";
import { isAbortError } from "../hooks/useAbortEffect.js";
import { downloadReportCsv, downloadReportPdf } from "../utils/reportExport.jsx";
import formatCurrency from "../utils/formatCurrency.js";
import { useToast } from "../context/ToastContext.jsx";
import { isOpticsBusiness } from "../utils/businessModality.js";
import { WORK_ORDER_STATUS_LABELS } from "../utils/workOrderStatus.js";
const REPORT_CATALOG = [
    {
        id: "monthly-sales",
        title: "Ventas del Mes",
        description: "Detalle y totales de ventas por periodo mensual.",
        icon: FaCalendarAlt,
        iconClass: KPI_ICON_PRIMARY,
        accent: "border-primary/20 hover:border-primary/40",
    },
    {
        id: "yearly-sales",
        title: "Ventas por Año",
        description: "Resumen mensual acumulado de ventas anuales.",
        icon: FaChartBar,
        iconClass: KPI_ICON_SECONDARY,
        accent: "border-secondary/20 hover:border-secondary/40",
    },
    {
        id: "inventory-movements",
        title: "Movimiento de Inventario",
        description: "Entradas y salidas de productos en un rango de fechas.",
        icon: FaBoxes,
        iconClass: KPI_ICON_AMBER,
        accent: "border-amber-200 hover:border-amber-300",
    },
    {
        id: "sales-by-seller",
        title: "Ventas por Vendedor",
        description: "Resumen por vendedor o detalle de ventas de un miembro del equipo.",
        icon: FaUserTie,
        iconClass: "p-3 bg-violet-100 rounded-xl text-violet-600",
        accent: "border-violet-200 hover:border-violet-300",
    },
    {
        id: "item-sales",
        title: "Ventas por producto o servicio",
        description: "Unidades, monto vendido y ventas que incluyen el ítem seleccionado.",
        icon: FaBoxes,
        iconClass: KPI_ICON_PRIMARY,
        accent: "border-primary/20 hover:border-primary/40",
    },
    {
        id: "customer-purchases",
        title: "Clientes por compras",
        description: "Descarga los clientes que compraron en el período y filtra las recompras.",
        icon: FaUserTie,
        iconClass: KPI_ICON_SECONDARY,
        accent: "border-secondary/20 hover:border-secondary/40",
    },
    {
        id: "work-orders",
        title: "Órdenes de Trabajo",
        description: "OT por estado, laboratorio y tiempos de ciclo (creación → lab → listo → entrega).",
        icon: FaClipboardList,
        iconClass: "p-3 bg-emerald-100 rounded-xl text-emerald-600",
        accent: "border-emerald-200 hover:border-emerald-300",
        opticsOnly: true,
    },
];

const FORMAT_OPTIONS = [
    { id: "pdf", label: "PDF", icon: FaFilePdf },
    { id: "csv", label: "Excel (CSV)", icon: FaFileExcel },
];

const MONTH_NAMES = [
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

const panelMotion = {
    initial: { opacity: 0, y: 12 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: 8 },
    transition: { duration: 0.22, ease: "easeOut" },
};

function defaultInventoryRange(timeZone) {
    const endDate = new Date().toLocaleDateString("en-CA", { timeZone });
    const startDate = `${endDate.slice(0, 7)}-01`;
    return { startDate, endDate };
}

function validateReportParams(reportId, params) {
    if (
        reportId === "inventory-movements" ||
        reportId === "sales-by-seller" ||
        reportId === "customer-purchases" ||
        reportId === "work-orders"
    ) {
        if (!params.startDate || !params.endDate) {
            return "Indica fecha de inicio y fin.";
        }
        if (params.startDate > params.endDate) {
            return "La fecha de inicio debe ser anterior a la fecha de fin.";
        }
    }
    return null;
}

function buildRequestParams(reportId, params) {
    const origin=params.channel?{channel:params.channel}:{};
    if (reportId === "monthly-sales") {
        const { month, year } = parseMonthYearKey(params.period);
        return { month, year,...origin };
    }
    if (reportId === "yearly-sales") {
        return { year: params.year,...origin };
    }
    if (reportId === "sales-by-seller") {
        return {
            startDate: params.startDate,
            endDate: params.endDate,
            ...origin,...(params.sellerId ? { sellerId: params.sellerId } : {}),
        };
    }
    if (reportId === "work-orders") {
        return {
            startDate: params.startDate,
            endDate: params.endDate,
            ...(params.laboratoryId ? { laboratoryId: params.laboratoryId } : {}),
            ...(params.workOrderStatus ? { status: params.workOrderStatus } : {}),
        };
    }
    if (reportId === "customer-purchases") {
        return {
            startDate: params.startDate,
            endDate: params.endDate,
            excludeRepurchases: params.excludeRepurchases,
        };
    }
    return {
        startDate: params.startDate,
        endDate: params.endDate,
        ...(params.categoryId ? { categoryId: params.categoryId } : {}),
    };
}

function paramsSignature(reportId, params) {
    return JSON.stringify(buildRequestParams(reportId, params));
}

function ReportPreviewTable({ reportData, timeZone,showOrigin }) {
    if (!reportData.rows?.length) {
        return (
            <div className="px-6 py-12 text-center text-sm text-slate-500">
                No hay registros para los filtros seleccionados.
            </div>
        );
    }

    if (reportData.reportType === "monthly-sales") {
        return (
            <table className="w-full text-left">
                <thead className={THEAD}>
                    <tr>
                        <th className={TH}>Fecha</th>
                        <th className={TH}>N° venta</th>{showOrigin && <th className={TH}>Origen</th>}
                        <th className={TH}>Cliente</th>
                        <th className={TH}>Total</th>
                        <th className={TH}>Abonado</th>
                    </tr>
                </thead>
                <tbody className={TBODY}>
                    {reportData.rows.map((row) => (
                        <tr key={row.id} className={TR_ROW}>
                            <td className={TD}>{formatBusinessInstantDate(row.date, timeZone) || "—"}</td>
                            <td className={TD}>{row.number ?? "—"}</td>{showOrigin && <td className={TD}>{row.saleChannel==="WEB"?"Web":"Física"}</td>}
                            <td className={TD}>{row.customer || "—"}</td>
                            <td className={TD_AMOUNT}>{formatCurrency(row.total)}</td>
                            <td className={TD}>{formatCurrency(row.paid)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        );
    }

    if (reportData.reportType === "yearly-sales") {
        return (
            <table className="w-full text-left">
                <thead className={THEAD}>
                    <tr>
                        <th className={TH}>Mes</th>
                        <th className={TH}>Transacciones</th>
                        <th className={TH}>Total ventas</th>
                        <th className={TH}>Abonado</th>
                        <th className={TH}>Pendiente</th>
                    </tr>
                </thead>
                <tbody className={TBODY}>
                    {reportData.rows.map((row) => (
                        <tr key={row.month} className={TR_ROW}>
                            <td className={TD}>{MONTH_NAMES[row.month - 1]}</td>
                            <td className={TD}>{row.transactionCount}</td>
                            <td className={TD_AMOUNT}>{formatCurrency(row.totalSales)}</td>
                            <td className={TD}>{formatCurrency(row.totalPaid)}</td>
                            <td className={TD}>{formatCurrency(row.totalPending)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        );
    }

    if (reportData.reportType === "sales-by-seller" && reportData.viewMode === "detail") {
        return (
            <table className="w-full text-left">
                <thead className={THEAD}>
                    <tr>
                        <th className={TH}>Fecha</th>
                        <th className={TH}>N° venta</th>{showOrigin && <th className={TH}>Origen</th>}
                        <th className={TH}>Cliente</th>
                        <th className={TH}>Total</th>
                        <th className={TH}>Abonado</th>
                        <th className={TH}>Pendiente</th>
                    </tr>
                </thead>
                <tbody className={TBODY}>
                    {reportData.rows.map((row) => (
                        <tr key={row.id} className={TR_ROW}>
                            <td className={TD}>{formatBusinessInstantDate(row.date, timeZone) || "—"}</td>
                            <td className={TD}>{row.number ?? "—"}</td>{showOrigin && <td className={TD}>{row.saleChannel==="WEB"?"Web":"Física"}</td>}
                            <td className={TD}>{row.customer || "—"}</td>
                            <td className={TD_AMOUNT}>{formatCurrency(row.total)}</td>
                            <td className={TD}>{formatCurrency(row.paid)}</td>
                            <td className={TD}>{formatCurrency(row.pending)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        );
    }

    if (reportData.reportType === "sales-by-seller") {
        return (
            <table className="w-full text-left">
                <thead className={THEAD}>
                    <tr>
                        <th className={TH}>Vendedor</th>
                        <th className={TH}>Transacciones</th>
                        <th className={TH}>Total ventas</th>
                        <th className={TH}>Abonado</th>
                        <th className={TH}>Pendiente</th>
                    </tr>
                </thead>
                <tbody className={TBODY}>
                    {reportData.rows.map((row) => (
                        <tr key={row.sellerId} className={TR_ROW}>
                            <td className={TD}>{row.sellerName}</td>
                            <td className={TD}>{row.transactionCount}</td>
                            <td className={TD_AMOUNT}>{formatCurrency(row.totalSales)}</td>
                            <td className={TD}>{formatCurrency(row.totalPaid)}</td>
                            <td className={TD}>{formatCurrency(row.totalPending)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        );
    }

    if (reportData.reportType === "work-orders") {
        const fmtDays = (value) => (value == null ? "—" : `${value} d`);
        return (
            <table className="w-full text-left">
                <thead className={THEAD}>
                    <tr>
                        <th className={TH}>OT</th>
                        <th className={TH}>Venta</th>
                        <th className={TH}>Cliente</th>
                        <th className={TH}>Lab</th>
                        <th className={TH}>Estado</th>
                        <th className={TH}>Creada</th>
                        <th className={TH}>→ Recib.</th>
                        <th className={TH}>→ Listo</th>
                        <th className={TH}>→ Entreg.</th>
                    </tr>
                </thead>
                <tbody className={TBODY}>
                    {reportData.rows.map((row) => (
                        <tr key={row.id} className={TR_ROW}>
                            <td className={TD}>{row.number ?? "—"}</td>
                            <td className={TD}>{row.saleNumber ?? "—"}</td>
                            <td className={TD}>{row.customer || "—"}</td>
                            <td className={TD}>{row.laboratory || "—"}</td>
                            <td className={TD}>{row.statusLabel || row.status}</td>
                            <td className={TD}>
                                {formatBusinessInstantDate(row.createdAt, timeZone) || "—"}
                            </td>
                            <td className={TD}>{fmtDays(row.daysCreatedToReceived)}</td>
                            <td className={TD}>{fmtDays(row.daysCreatedToReady)}</td>
                            <td className={TD}>{fmtDays(row.daysCreatedToDelivered)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        );
    }

    return (
        <table className="w-full text-left">
            <thead className={THEAD}>
                <tr>
                    <th className={TH}>Tipo</th>
                    <th className={TH}>Fecha</th>
                    <th className={TH}>Documento</th>
                    <th className={TH}>Producto</th>
                    <th className={TH}>Cant.</th>
                    <th className={TH}>Total</th>
                </tr>
            </thead>
            <tbody className={TBODY}>
                {reportData.rows.map((row) => (
                    <tr key={`${row.movementType}-${row.id}`} className={TR_ROW}>
                        <td className={TD}>
                            <span className={row.movementType === "SALIDA" ? "text-amber-600 font-medium" : "text-primary font-medium"}>
                                {row.movementType}
                            </span>
                        </td>
                        <td className={TD}>{formatBusinessInstantDate(row.date, timeZone) || "—"}</td>
                        <td className={TD}>{row.documentNumber}</td>
                        <td className={TD}>{row.productName}</td>
                        <td className={TD}>{row.quantity}</td>
                        <td className={TD_AMOUNT}>{row.total == null ? "—" : formatCurrency(row.total)}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

function PreviewSkeleton() {
    return (
        <div className="space-y-3 animate-pulse p-6">
            {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-10 bg-slate-100 rounded-lg" />
            ))}
        </div>
    );
}

export default function ReportsPage() {
    const toast = useToast();
    const { businessSelected, business } = useAuth();
    const isOptics = useMemo(() => isOpticsBusiness(business), [business]);
    const visibleCatalog = useMemo(
        () => REPORT_CATALOG.filter((report) => !report.opticsOnly || isOptics),
        [isOptics],
    );
    const businessId = businessSelected?.userBusinessBusinessId;
    const channels=useChannels(businessId ?? business?.businessId);
    const businessTimezone = resolveBusinessTimezone(business);
    const monthOptions = useMemo(
        () => generateMonthOptions(36, businessTimezone),
        [businessTimezone],
    );
    const currentPeriod = useMemo(
        () => getCurrentMonthYear(businessTimezone),
        [businessTimezone],
    );
    const inventoryDefaults = useMemo(
        () => defaultInventoryRange(businessTimezone),
        [businessTimezone],
    );

    const [activeReport, setActiveReport] = useState(null);
    const [exportFormat, setExportFormat] = useState("pdf");
    const [params, setParams] = useState({
        period: toMonthYearKey(currentPeriod.month, currentPeriod.year),
        year: currentPeriod.year,
        ...inventoryDefaults,
        categoryId: "",
        sellerId: "",
        laboratoryId: "",
        workOrderStatus: "",
        excludeRepurchases: false,
    });
    const [categories, setCategories] = useState([]);
    const [categoriesLoading, setCategoriesLoading] = useState(false);
    const [members, setMembers] = useState([]);
    const [membersLoading, setMembersLoading] = useState(false);
    const [laboratories, setLaboratories] = useState([]);
    const [laboratoriesLoading, setLaboratoriesLoading] = useState(false);
    const [reportData, setReportData] = useState(null);
    const [dataSignature, setDataSignature] = useState(null);
    const [loading, setLoading] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [error, setError] = useState(null);

    const fetchAbortRef = useRef(null);
    const downloadAbortRef = useRef(null);
    const categoriesAbortRef = useRef(null);
    const membersAbortRef = useRef(null);
    const laboratoriesAbortRef = useRef(null);

    useEffect(() => () => {
        fetchAbortRef.current?.abort();
        downloadAbortRef.current?.abort();
    }, []);

    const resetFetchState = useCallback(() => {
        fetchAbortRef.current?.abort();
        fetchAbortRef.current = null;
        downloadAbortRef.current?.abort();
        downloadAbortRef.current = null;
        setLoading(false);
        setExporting(false);
    }, []);

    const clearPreview = useCallback(() => {
        setReportData(null);
        setDataSignature(null);
        setError(null);
    }, []);

    const closeReportPanel = useCallback(() => {
        resetFetchState();
        setActiveReport(null);
        clearPreview();
    }, [clearPreview, resetFetchState]);

    const loadCategories = useCallback(async () => {
        categoriesAbortRef.current?.abort();
        const controller = new AbortController();
        categoriesAbortRef.current = controller;

        setCategoriesLoading(true);
        try {
            const res = await getCategories({ signal: controller.signal });
            if (categoriesAbortRef.current !== controller) return;
            setCategories(Array.isArray(res.data) ? res.data : []);
        } catch (err) {
            if (!isAbortError(err)) {
                console.error("[Reports] Error cargando categorías:", err);
            }
        } finally {
            if (categoriesAbortRef.current === controller) {
                setCategoriesLoading(false);
            }
        }
    }, []);

    const loadMembers = useCallback(async () => {
        if (!businessId) {
            setMembers([]);
            return;
        }

        membersAbortRef.current?.abort();
        const controller = new AbortController();
        membersAbortRef.current = controller;

        setMembersLoading(true);
        try {
            const res = await getBusinessMembersRequest(businessId, { signal: controller.signal });
            if (membersAbortRef.current !== controller) return;
            setMembers(Array.isArray(res.data) ? res.data : []);
        } catch (err) {
            if (!isAbortError(err)) {
                console.error("[Reports] Error cargando vendedores:", err);
            }
        } finally {
            if (membersAbortRef.current === controller) {
                setMembersLoading(false);
            }
        }
    }, [businessId]);

    const loadLaboratories = useCallback(async () => {
        laboratoriesAbortRef.current?.abort();
        const controller = new AbortController();
        laboratoriesAbortRef.current = controller;

        setLaboratoriesLoading(true);
        try {
            const res = await getLaboratories({ activeOnly: false });
            if (laboratoriesAbortRef.current !== controller) return;
            setLaboratories(Array.isArray(res.data) ? res.data : []);
        } catch (err) {
            if (!isAbortError(err)) {
                console.error("[Reports] Error cargando laboratorios:", err);
            }
        } finally {
            if (laboratoriesAbortRef.current === controller) {
                setLaboratoriesLoading(false);
            }
        }
    }, []);

    const handleSelectReport = (reportId) => {
        if (activeReport === reportId) {
            closeReportPanel();
            return;
        }

        resetFetchState();
        setActiveReport(reportId);
        clearPreview();

        if (reportId === "inventory-movements") {
            loadCategories();
        }
        if (reportId === "sales-by-seller") {
            loadMembers();
        }
        if (reportId === "work-orders") {
            loadLaboratories();
        }
    };

    const handlePeriodChange = (e) => {
        const period = e.target.value;
        setParams((prev) => ({ ...prev, period }));
        if (import.meta.env.DEV) {
            console.log("[Reports] periodo mensual:", period);
        }
    };

    const handleYearChange = (e) => {
        const year = Number(e.target.value);
        setParams((prev) => ({ ...prev, year }));
        if (import.meta.env.DEV) {
            console.log("[Reports] año:", year);
        }
    };

    const handleStartDateChange = (e) => {
        const startDate = e.target.value;
        setParams((prev) => ({ ...prev, startDate }));
        if (import.meta.env.DEV) {
            console.log("[Reports] desde:", startDate);
        }
    };

    const handleEndDateChange = (e) => {
        const endDate = e.target.value;
        setParams((prev) => ({ ...prev, endDate }));
        if (import.meta.env.DEV) {
            console.log("[Reports] hasta:", endDate);
        }
    };

    const updateCustomerPurchasesParams = (changes) => {
        setParams((prev) => ({ ...prev, ...changes }));
        clearPreview();
    };

    const handleCategoryChange = (e) => {
        const categoryId = e.target.value;
        setParams((prev) => ({ ...prev, categoryId }));
        if (import.meta.env.DEV) {
            console.log("[Reports] categoría:", categoryId || "(todas)");
        }
    };

    const handleSellerChange = (e) => {
        const sellerId = e.target.value;
        setParams((prev) => ({ ...prev, sellerId }));
        if (import.meta.env.DEV) {
            console.log("[Reports] vendedor:", sellerId || "(todos)");
        }
    };

    const handleLaboratoryChange = (e) => {
        const laboratoryId = e.target.value;
        setParams((prev) => ({ ...prev, laboratoryId }));
    };

    const handleWorkOrderStatusChange = (e) => {
        const workOrderStatus = e.target.value;
        setParams((prev) => ({ ...prev, workOrderStatus }));
    };

    const handleFormatChange = (formatId) => {
        setExportFormat(formatId);
        if (import.meta.env.DEV) {
            console.log("[Reports] formato:", formatId);
        }
    };

    const fetchReport = useCallback(async (reportId, reportParams, signal) => {
        const requestParams = buildRequestParams(reportId, reportParams);
        if (import.meta.env.DEV) {
            console.log("[Reports] API →", reportId, requestParams);
        }
        const response = await generateReportRequest(reportId, requestParams, { signal });
        return response.data;
    }, []);

    const runReportQuery = useCallback(async (reportId, reportParams) => {
        const validationError = validateReportParams(reportId, reportParams);
        if (validationError) {
            setError(validationError);
            toast.error("Parámetros inválidos", validationError);
            return null;
        }

        fetchAbortRef.current?.abort();
        const controller = new AbortController();
        fetchAbortRef.current = controller;

        setLoading(true);
        setError(null);

        try {
            const data = await fetchReport(reportId, reportParams, controller.signal);
            if (fetchAbortRef.current !== controller || controller.signal.aborted) return null;

            if (import.meta.env.DEV) {
                console.log("[Reports] respuesta OK:", data.reportType, data.rows?.length, "filas");
            }

            setReportData(data);
            setDataSignature(paramsSignature(reportId, reportParams));
            return data;
        } catch (err) {
            if (fetchAbortRef.current === controller && !controller.signal.aborted && !isAbortError(err)) {
                const message = err.response?.data?.error ?? "No se pudo generar el reporte.";
                clearPreview();
                setError(message);
                toast.error("Error en el reporte", message);
            }
            return null;
        } finally {
            if (fetchAbortRef.current === controller && !controller.signal.aborted) {
                setLoading(false);
            }
        }
    }, [clearPreview, fetchReport, toast]);

    const handleGenerate = async () => {
        if (!activeReport || loading || exporting) return;
        await runReportQuery(activeReport, params);
    };

    const ensureReportData = async () => {
        if (!activeReport) return null;

        const signature = paramsSignature(activeReport, params);
        if (
            activeReport !== "customer-purchases" &&
            reportData &&
            dataSignature === signature &&
            reportData.reportType === activeReport
        ) {
            return reportData;
        }
        return runReportQuery(activeReport, params);
    };

    const handleDownload = async () => {
        if (!activeReport || loading || exporting) return;

        const controller = new AbortController();
        downloadAbortRef.current = controller;
        setExporting(true);
        try {
            const data = await ensureReportData();
            if (!data || controller.signal.aborted) return;

            if (data.reportType === "customer-purchases") {
                const { downloadCustomerPurchasesWorkbook } = await import("../utils/customerPurchasesWorkbook");
                await downloadCustomerPurchasesWorkbook(data, controller.signal);
            } else if (exportFormat === "csv") {
                downloadReportCsv(data, businessTimezone);
            } else {
                await downloadReportPdf(data, businessTimezone);
            }
            if (!controller.signal.aborted) {
                toast.success("Descarga lista", "El archivo se generó correctamente.");
            }
        } catch (err) {
            if (!controller.signal.aborted && !isAbortError(err)) {
                console.error("[Reports] Error descarga:", err);
                toast.error("Error al descargar", "Intenta nuevamente en unos segundos.");
            }
        } finally {
            if (downloadAbortRef.current === controller && !controller.signal.aborted) {
                downloadAbortRef.current = null;
                setExporting(false);
            }
        }
    };

    const previewStale =
        activeReport &&
        reportData &&
        reportData.reportType === activeReport &&
        dataSignature !== paramsSignature(activeReport, params);

    const showPreview =
        activeReport &&
        reportData &&
        reportData.reportType === activeReport;

    const activeMeta = REPORT_CATALOG.find((r) => r.id === activeReport);
    const isItemSales = activeReport === "item-sales";
    const isCustomerPurchases = activeReport === "customer-purchases";
    const isBusy = loading || exporting;

    return (
        <ExpensePageLayout
            title="Reportes"
            subtitle="Analítica y exportación de documentos — consultas bajo demanda"
        >
            <p className="text-sm text-slate-500">
                Selecciona un reporte y configura los filtros para consultar sus resultados.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {visibleCatalog.map((report) => {
                    const Icon = report.icon;
                    const isActive = activeReport === report.id;

                    return (
                        <button
                            key={report.id}
                            type="button"
                            onClick={() => handleSelectReport(report.id)}
                            className={`${KPI_CARD} text-left cursor-pointer transition-all border-2 hover:-translate-y-0.5 active:scale-[0.99] ${report.accent} ${
                                isActive ? "ring-2 ring-primary/30 border-primary/50" : ""
                            }`}
                        >
                            <div className={report.iconClass}>
                                <Icon className="text-xl" />
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className={KPI_LABEL}>{report.title}</p>
                                <p className="text-sm text-slate-600 mt-1 leading-snug">
                                    {report.description}
                                </p>
                            </div>
                            <FaChevronRight
                                className={`text-slate-400 shrink-0 transition-transform ${
                                    isActive ? "rotate-90 text-primary" : ""
                                }`}
                            />
                        </button>
                    );
                })}
            </div>

            <AnimatePresence mode="wait">
                {activeReport && activeMeta && (
                    <motion.div
                        key={activeReport}
                        {...panelMotion}
                        className="relative z-10"
                    >
                        <div className="card">
                            <div className="card-header flex items-center justify-between gap-3">
                                <div>
                                    <h2 className="text-sm font-semibold text-gray-800">
                                        Parámetros — {activeMeta.title}
                                    </h2>
                                    <p className="text-xs text-gray-500 mt-0.5">
                                        {isItemSales
                                            ? "Selecciona las fechas y busca un ítem del catálogo"
                                            : isCustomerPurchases
                                              ? "Selecciona las fechas de compra"
                                              : "Configura el periodo y el formato de exportación"}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={closeReportPanel}
                                    className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-50 rounded-lg transition-colors"
                                    aria-label="Cerrar parámetros"
                                >
                                    <FaTimes />
                                </button>
                            </div>

                            {isItemSales ? (
                                <div className="card-body">
                                    <ItemSalesReport showOrigin={channels?.enabled} key={businessId} defaults={inventoryDefaults} />
                                </div>
                            ) : (
                            <div className="card-body space-y-6">
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                    {channels?.enabled && ["monthly-sales","yearly-sales","sales-by-seller"].includes(activeReport) && <ChannelFilter value={params.channel??""} onChange={channel=>{setParams(prev=>({...prev,channel}));clearPreview()}}/>}
                                    {activeReport === "monthly-sales" && (
                                        <div>
                                            <label
                                                htmlFor="report-period"
                                                className="block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2"
                                            >
                                                Periodo mensual
                                            </label>
                                            <div className="relative">
                                                <FaCalendarAlt className="absolute left-3 top-1/2 -translate-y-1/2 text-primary pointer-events-none z-10" />
                                                <select
                                                    id="report-period"
                                                    value={params.period}
                                                    onChange={handlePeriodChange}
                                                    disabled={isBusy}
                                                    className="select-field pl-10 pr-8 h-11 w-full"
                                                >
                                                    {monthOptions.map((option) => (
                                                        <option key={option.value} value={option.value}>
                                                            {option.label}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>
                                        </div>
                                    )}

                                    {activeReport === "yearly-sales" && (
                                        <div>
                                            <label
                                                htmlFor="report-year"
                                                className="block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2"
                                            >
                                                Año
                                            </label>
                                            <select
                                                id="report-year"
                                                value={params.year}
                                                onChange={handleYearChange}
                                                disabled={isBusy}
                                                className="select-field h-11 w-full"
                                            >
                                                {Array.from({ length: 8 }, (_, i) => currentPeriod.year - i).map((y) => (
                                                    <option key={y} value={y}>{y}</option>
                                                ))}
                                            </select>
                                        </div>
                                    )}

                                    {isCustomerPurchases && (
                                        <CustomerPurchasesFilters
                                            startDate={params.startDate}
                                            endDate={params.endDate}
                                            excludeRepurchases={params.excludeRepurchases}
                                            disabled={isBusy}
                                            onStartDateChange={(startDate) => updateCustomerPurchasesParams({ startDate })}
                                            onEndDateChange={(endDate) => updateCustomerPurchasesParams({ endDate })}
                                            onExcludeRepurchasesChange={(excludeRepurchases) =>
                                                updateCustomerPurchasesParams({ excludeRepurchases })
                                            }
                                        />
                                    )}

                                    {activeReport === "inventory-movements" && (
                                        <>
                                            <div>
                                                <label
                                                    htmlFor="report-start-date"
                                                    className="block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2"
                                                >
                                                    Desde
                                                </label>
                                                <input
                                                    id="report-start-date"
                                                    type="date"
                                                    value={params.startDate}
                                                    onChange={handleStartDateChange}
                                                    disabled={isBusy}
                                                    className="input-field h-11 w-full"
                                                />
                                            </div>
                                            <div>
                                                <label
                                                    htmlFor="report-end-date"
                                                    className="block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2"
                                                >
                                                    Hasta
                                                </label>
                                                <input
                                                    id="report-end-date"
                                                    type="date"
                                                    value={params.endDate}
                                                    onChange={handleEndDateChange}
                                                    disabled={isBusy}
                                                    className="input-field h-11 w-full"
                                                />
                                            </div>
                                            <div>
                                                <label
                                                    htmlFor="report-category"
                                                    className="block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2"
                                                >
                                                    Categoría (opcional)
                                                </label>
                                                <select
                                                    id="report-category"
                                                    value={params.categoryId}
                                                    onChange={handleCategoryChange}
                                                    disabled={isBusy || categoriesLoading}
                                                    className="select-field h-11 w-full"
                                                >
                                                    <option value="">Todas las categorías</option>
                                                    {categories.map((cat) => (
                                                        <option key={cat.categoryId} value={cat.categoryId}>
                                                            {cat.categoryName}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>
                                        </>
                                    )}

                                    {activeReport === "sales-by-seller" && (
                                        <>
                                            <div>
                                                <label
                                                    htmlFor="seller-report-start-date"
                                                    className="block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2"
                                                >
                                                    Desde
                                                </label>
                                                <input
                                                    id="seller-report-start-date"
                                                    type="date"
                                                    value={params.startDate}
                                                    onChange={handleStartDateChange}
                                                    disabled={isBusy}
                                                    className="input-field h-11 w-full"
                                                />
                                            </div>
                                            <div>
                                                <label
                                                    htmlFor="seller-report-end-date"
                                                    className="block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2"
                                                >
                                                    Hasta
                                                </label>
                                                <input
                                                    id="seller-report-end-date"
                                                    type="date"
                                                    value={params.endDate}
                                                    onChange={handleEndDateChange}
                                                    disabled={isBusy}
                                                    className="input-field h-11 w-full"
                                                />
                                            </div>
                                            <div>
                                                <label
                                                    htmlFor="report-seller"
                                                    className="block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2"
                                                >
                                                    Vendedor (opcional)
                                                </label>
                                                <select
                                                    id="report-seller"
                                                    value={params.sellerId}
                                                    onChange={handleSellerChange}
                                                    disabled={isBusy || membersLoading || !businessId}
                                                    className="select-field h-11 w-full"
                                                >
                                                    <option value="">Todos los vendedores (resumen)</option>
                                                    {members.map((member) => (
                                                        <option key={member.userId} value={member.userId}>
                                                            {member.userFirstName} {member.userLastName}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>
                                        </>
                                    )}

                                    {activeReport === "work-orders" && (
                                        <>
                                            <div>
                                                <label
                                                    htmlFor="wo-report-start-date"
                                                    className="block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2"
                                                >
                                                    Desde
                                                </label>
                                                <input
                                                    id="wo-report-start-date"
                                                    type="date"
                                                    value={params.startDate}
                                                    onChange={handleStartDateChange}
                                                    disabled={isBusy}
                                                    className="input-field h-11 w-full"
                                                />
                                            </div>
                                            <div>
                                                <label
                                                    htmlFor="wo-report-end-date"
                                                    className="block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2"
                                                >
                                                    Hasta
                                                </label>
                                                <input
                                                    id="wo-report-end-date"
                                                    type="date"
                                                    value={params.endDate}
                                                    onChange={handleEndDateChange}
                                                    disabled={isBusy}
                                                    className="input-field h-11 w-full"
                                                />
                                            </div>
                                            <div>
                                                <label
                                                    htmlFor="report-laboratory"
                                                    className="block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2"
                                                >
                                                    Laboratorio (opcional)
                                                </label>
                                                <select
                                                    id="report-laboratory"
                                                    value={params.laboratoryId}
                                                    onChange={handleLaboratoryChange}
                                                    disabled={isBusy || laboratoriesLoading}
                                                    className="select-field h-11 w-full"
                                                >
                                                    <option value="">Todos los laboratorios</option>
                                                    {laboratories.map((lab) => (
                                                        <option key={lab.laboratoryId} value={lab.laboratoryId}>
                                                            {lab.laboratoryName}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>
                                            <div>
                                                <label
                                                    htmlFor="report-wo-status"
                                                    className="block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2"
                                                >
                                                    Estado (opcional)
                                                </label>
                                                <select
                                                    id="report-wo-status"
                                                    value={params.workOrderStatus}
                                                    onChange={handleWorkOrderStatusChange}
                                                    disabled={isBusy}
                                                    className="select-field h-11 w-full"
                                                >
                                                    <option value="">Todos los estados</option>
                                                    {Object.entries(WORK_ORDER_STATUS_LABELS).map(([value, label]) => (
                                                        <option key={value} value={value}>
                                                            {label}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>
                                        </>
                                    )}
                                </div>

                                {!isCustomerPurchases && (
                                    <div>
                                        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-3">
                                            Formato de descarga
                                        </p>
                                        <div className="flex flex-wrap gap-3">
                                            {FORMAT_OPTIONS.map((format) => {
                                                const FormatIcon = format.icon;
                                                const selected = exportFormat === format.id;
                                                return (
                                                    <button
                                                        key={format.id}
                                                        type="button"
                                                        onClick={() => handleFormatChange(format.id)}
                                                        disabled={isBusy}
                                                        className={`inline-flex items-center gap-2 px-4 h-11 rounded-lg border text-sm font-medium transition-all ${
                                                            selected
                                                                ? "border-primary bg-primary/10 text-primary shadow-sm"
                                                                : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                                                        }`}
                                                    >
                                                        <FormatIcon />
                                                        {format.label}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}

                                {error && (
                                    <div
                                        role="alert"
                                        className="rounded-lg border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700"
                                    >
                                        {error}
                                    </div>
                                )}

                                {isBusy && (
                                    <div className="flex items-center gap-2 text-sm text-primary font-medium">
                                        <FaSpinner className="animate-spin h-4 w-4" />
                                        {exporting ? "Preparando descarga…" : "Procesando reporte…"}
                                    </div>
                                )}

                                <div className="flex flex-col sm:flex-row gap-3 pt-1">
                                    <button
                                        type="button"
                                        onClick={handleGenerate}
                                        disabled={isBusy}
                                        className={PRIMARY_BTN}
                                    >
                                        {loading ? (
                                            <FaSpinner className="animate-spin" />
                                        ) : (
                                            <FaEye />
                                        )}
                                        Ver reporte
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleDownload}
                                        disabled={isBusy}
                                        className="btn-secondary"
                                    >
                                        {exporting ? (
                                            <FaSpinner className="animate-spin" />
                                        ) : (
                                            <FaDownload />
                                        )}
                                        Descargar {isCustomerPurchases ? "Excel" : exportFormat === "csv" ? "CSV" : "PDF"}
                                    </button>
                                </div>
                            </div>
                            )}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {isCustomerPurchases && showPreview && <CustomerPurchasesPreview report={reportData} />}

            <AnimatePresence>
                {activeReport && (loading || (!isCustomerPurchases && showPreview)) && (
                    <motion.div
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 8 }}
                        className="relative z-0"
                    >
                        {loading && !reportData ? (
                            <div className={TABLE_WRAPPER}>
                                <div className="px-6 py-4 border-b border-gray-100">
                                    <p className="text-sm font-semibold text-gray-800">Generando reporte…</p>
                                    <p className="text-xs text-gray-500 mt-0.5">Consultando la base de datos del negocio</p>
                                </div>
                                <PreviewSkeleton />
                            </div>
                        ) : !isCustomerPurchases && showPreview ? (
                            <div className="space-y-4">
                                {reportData.reportType === "monthly-sales" && reportData.summary.cancelledCount > 0 && (
                                    <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
                                        Anulaciones registradas en el mes {reportData.summary.cancelledCount} · {formatCurrency(reportData.summary.cancelledTotal)}
                                    </p>
                                )}
                                {previewStale && (
                                    <div className="rounded-lg border border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                                        Los filtros cambiaron. Presiona <strong>Ver reporte</strong> para actualizar la vista previa.
                                    </div>
                                )}

                                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                                    {reportData.reportType === "monthly-sales" && (
                                        <>
                                            <div className={KPI_CARD}>
                                                <div className={KPI_ICON_PRIMARY}><FaCalendarAlt className="text-xl" /></div>
                                                <div>
                                                    <p className={KPI_LABEL}>Total ventas</p>
                                                    <p className={KPI_VALUE}>{formatCurrency(reportData.summary.totalSales)}</p>
                                                </div>
                                            </div>
                                            <div className={KPI_CARD}>
                                                <div className={KPI_ICON_SECONDARY}><FaChartBar className="text-xl" /></div>
                                                <div>
                                                    <p className={KPI_LABEL}>Abonado</p>
                                                    <p className={KPI_VALUE}>{formatCurrency(reportData.summary.totalPaid)}</p>
                                                </div>
                                            </div>
                                            <div className={KPI_CARD}>
                                                <div className={KPI_ICON_AMBER}><FaBoxes className="text-xl" /></div>
                                                <div>
                                                    <p className={KPI_LABEL}>Pendiente</p>
                                                    <p className={KPI_VALUE}>{formatCurrency(reportData.summary.totalPending)}</p>
                                                </div>
                                            </div>
                                            <div className={KPI_CARD}>
                                                <div className={KPI_ICON_PRIMARY}><FaEye className="text-xl" /></div>
                                                <div>
                                                    <p className={KPI_LABEL}>Transacciones</p>
                                                    <p className={KPI_VALUE}>{reportData.summary.transactionCount}</p>
                                                </div>
                                            </div>
                                        </>
                                    )}
                                    {reportData.reportType === "yearly-sales" && (
                                        <>
                                            <div className={KPI_CARD}>
                                                <div className={KPI_ICON_PRIMARY}><FaChartBar className="text-xl" /></div>
                                                <div>
                                                    <p className={KPI_LABEL}>Ventas anuales</p>
                                                    <p className={KPI_VALUE}>{formatCurrency(reportData.summary.totalSales)}</p>
                                                </div>
                                            </div>
                                            <div className={KPI_CARD}>
                                                <div className={KPI_ICON_SECONDARY}><FaCalendarAlt className="text-xl" /></div>
                                                <div>
                                                    <p className={KPI_LABEL}>Abonado</p>
                                                    <p className={KPI_VALUE}>{formatCurrency(reportData.summary.totalPaid)}</p>
                                                </div>
                                            </div>
                                            <div className={KPI_CARD}>
                                                <div className={KPI_ICON_AMBER}><FaBoxes className="text-xl" /></div>
                                                <div>
                                                    <p className={KPI_LABEL}>Transacciones</p>
                                                    <p className={KPI_VALUE}>{reportData.summary.transactionCount}</p>
                                                </div>
                                            </div>
                                            <div className={KPI_CARD}>
                                                <div className="p-3 bg-purple-100 rounded-xl text-purple-600">
                                                    <FaCalendarAlt className="text-xl" />
                                                </div>
                                                <div>
                                                    <p className={KPI_LABEL}>Año</p>
                                                    <p className={KPI_VALUE}>{reportData.period.year}</p>
                                                </div>
                                            </div>
                                        </>
                                    )}
                                    {reportData.reportType === "inventory-movements" && (
                                        <>
                                            <div className={KPI_CARD}>
                                                <div className={KPI_ICON_PRIMARY}><FaBoxes className="text-xl" /></div>
                                                <div>
                                                    <p className={KPI_LABEL}>Entradas</p>
                                                    <p className={KPI_VALUE}>{reportData.summary.inboundMovements}</p>
                                                </div>
                                            </div>
                                            <div className={KPI_CARD}>
                                                <div className={KPI_ICON_AMBER}><FaChartBar className="text-xl" /></div>
                                                <div>
                                                    <p className={KPI_LABEL}>Salidas</p>
                                                    <p className={KPI_VALUE}>{reportData.summary.outboundMovements}</p>
                                                </div>
                                            </div>
                                            <div className={KPI_CARD}>
                                                <div className={KPI_ICON_SECONDARY}><FaCalendarAlt className="text-xl" /></div>
                                                <div>
                                                    <p className={KPI_LABEL}>Cant. neta</p>
                                                    <p className={KPI_VALUE}>{reportData.summary.netQuantity}</p>
                                                </div>
                                            </div>
                                            <div className={KPI_CARD}>
                                                <div className={KPI_ICON_PRIMARY}><FaEye className="text-xl" /></div>
                                                <div>
                                                    <p className={KPI_LABEL}>Movimientos</p>
                                                    <p className={KPI_VALUE}>{reportData.rows.length}</p>
                                                </div>
                                            </div>
                                        </>
                                    )}
                                    {reportData.reportType === "sales-by-seller" && (
                                        <>
                                            <div className={KPI_CARD}>
                                                <div className="p-3 bg-violet-100 rounded-xl text-violet-600">
                                                    <FaUserTie className="text-xl" />
                                                </div>
                                                <div>
                                                    <p className={KPI_LABEL}>Total ventas</p>
                                                    <p className={KPI_VALUE}>{formatCurrency(reportData.summary.totalSales)}</p>
                                                </div>
                                            </div>
                                            <div className={KPI_CARD}>
                                                <div className={KPI_ICON_SECONDARY}><FaChartBar className="text-xl" /></div>
                                                <div>
                                                    <p className={KPI_LABEL}>Abonado</p>
                                                    <p className={KPI_VALUE}>{formatCurrency(reportData.summary.totalPaid)}</p>
                                                </div>
                                            </div>
                                            <div className={KPI_CARD}>
                                                <div className={KPI_ICON_AMBER}><FaBoxes className="text-xl" /></div>
                                                <div>
                                                    <p className={KPI_LABEL}>Transacciones</p>
                                                    <p className={KPI_VALUE}>{reportData.summary.transactionCount}</p>
                                                </div>
                                            </div>
                                            <div className={KPI_CARD}>
                                                <div className={KPI_ICON_PRIMARY}><FaUserTie className="text-xl" /></div>
                                                <div>
                                                    <p className={KPI_LABEL}>
                                                        {reportData.viewMode === "detail" ? "Vendedor" : "Vendedores"}
                                                    </p>
                                                    <p className={KPI_VALUE}>
                                                        {reportData.viewMode === "detail"
                                                            ? (reportData.period.sellerName ?? "—")
                                                            : reportData.summary.sellerCount}
                                                    </p>
                                                </div>
                                            </div>
                                        </>
                                    )}
                                    {reportData.reportType === "work-orders" && (
                                        <>
                                            <div className={KPI_CARD}>
                                                <div className="p-3 bg-emerald-100 rounded-xl text-emerald-600">
                                                    <FaClipboardList className="text-xl" />
                                                </div>
                                                <div>
                                                    <p className={KPI_LABEL}>Total OT</p>
                                                    <p className={KPI_VALUE}>{reportData.summary.totalWorkOrders}</p>
                                                </div>
                                            </div>
                                            <div className={KPI_CARD}>
                                                <div className={KPI_ICON_AMBER}><FaBoxes className="text-xl" /></div>
                                                <div>
                                                    <p className={KPI_LABEL}>En lab / QC</p>
                                                    <p className={KPI_VALUE}>{reportData.summary.inLabCount}</p>
                                                </div>
                                            </div>
                                            <div className={KPI_CARD}>
                                                <div className={KPI_ICON_PRIMARY}><FaEye className="text-xl" /></div>
                                                <div>
                                                    <p className={KPI_LABEL}>Listas</p>
                                                    <p className={KPI_VALUE}>{reportData.summary.readyCount}</p>
                                                </div>
                                            </div>
                                            <div className={KPI_CARD}>
                                                <div className={KPI_ICON_SECONDARY}><FaCalendarAlt className="text-xl" /></div>
                                                <div>
                                                    <p className={KPI_LABEL}>Prom. días a entrega</p>
                                                    <p className={KPI_VALUE}>
                                                        {reportData.summary.avgDaysCreatedToDelivered == null
                                                            ? "—"
                                                            : `${reportData.summary.avgDaysCreatedToDelivered} d`}
                                                    </p>
                                                </div>
                                            </div>
                                        </>
                                    )}
                                </div>

                                <div className={TABLE_WRAPPER}>
                                    <div className="px-6 py-4 border-b border-gray-100">
                                        <p className="text-sm font-semibold text-gray-800">
                                            Vista previa
                                            {reportData.reportType === "monthly-sales" && (
                                                <> — {formatMonthYearLabel(reportData.period.month, reportData.period.year)}</>
                                            )}
                                            {reportData.reportType === "sales-by-seller" && (
                                                <>
                                                    {" "}
                                                    — {reportData.period.startDate} a {reportData.period.endDate}
                                                    {reportData.viewMode === "detail" && reportData.period.sellerName
                                                        ? ` · ${reportData.period.sellerName}`
                                                        : " · Resumen por vendedor"}
                                                </>
                                            )}
                                            {reportData.reportType === "work-orders" && (
                                                <>
                                                    {" "}
                                                    — {reportData.period.startDate} a {reportData.period.endDate}
                                                </>
                                            )}
                                        </p>
                                        <p className="text-xs text-gray-500 mt-0.5">
                                            {formatRecordCount(reportData.rows.length, false)}
                                        </p>
                                    </div>
                                    <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
                                        <ReportPreviewTable showOrigin={channels?.enabled} reportData={reportData} timeZone={businessTimezone} />
                                    </div>
                                </div>
                            </div>
                        ) : null}
                    </motion.div>
                )}
            </AnimatePresence>
        </ExpensePageLayout>
    );
}
