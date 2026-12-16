import { useMemo, useState } from "react";
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getFilteredRowModel,
} from "@tanstack/react-table";
import { useNavigate } from "react-router-dom";
import { FaEye, FaMoneyBillWave } from "react-icons/fa";
import ExpenseTableCard, {
  ExpenseTableScroll,
  ExpenseTableLoading,
  ExpenseTableEmpty,
} from "../ui/ExpenseTableCard.jsx";
import {
  ExpenseTableHead,
  ExpenseTableBody,
} from "../ui/ExpenseTableElements.jsx";
import { ACTION_VIEW } from "../../utils/expenseUiPatterns.js";
import { formatBusinessInstantDate } from "../../utils/businessInstantDate";
import { DEFAULT_BUSINESS_TIMEZONE } from "../../utils/businessTime.js";
import SaleDeliveryBadge from "./SaleDeliveryBadge.jsx";

function buildSalesColumns(navigate, showDeliveryColumn, showNetIncome, timeZone) {
  const columns = [
    {
      header: "Fecha",
      accessorFn: (row) => formatBusinessInstantDate(row.createdAt, timeZone) || row.saleDate || "",
      sortingFn: (a, b) =>
        (Date.parse(a.original.createdAt) || 0) - (Date.parse(b.original.createdAt) || 0),
      cell: (info) => (
        <span className="text-gray-600">{info.getValue()}</span>
      ),
    },
    {
      header: "Nro",
      accessorFn: (row) => row.saleNumber ?? "",
      cell: (info) => (
        <span className="font-mono text-xs text-gray-500 bg-gray-100 px-2 py-1 rounded">
          {info.getValue()}
          {info.row.original.saleChannel === "QUICK" ? " · caja" : ""}
        </span>
      ),
    },
    {
      header: "Cliente",
      accessorFn: (row) =>
        `${row.customer?.customerFirstName ?? ""} ${row.customer?.customerLastName ?? ""}`,
      cell: (info) => {
        const customer = info.row.original.customer;
        const label = customer?.isWalkIn
          ? "Consumidor final"
          : info.getValue();
        return <span className="text-gray-800 font-medium">{label}</span>;
      },
    },
    {
      header: "Total",
      accessorFn: (row) => row.saleTotal ?? "",
      cell: ({ getValue }) => {
        const value = getValue();
        const formatted =
          typeof value === "number"
            ? value.toLocaleString("es-CL", { style: "currency", currency: "CLP" })
            : value;
        return <span className="text-primary font-semibold">{formatted}</span>;
      },
    },
    {
      header: "Pendiente",
      accessorFn: (row) => row.salePendingAmount ?? "",
      cell: ({ getValue, row }) => {
        if (row.original.saleCancelledAt) {
          return <span className="font-semibold text-red-800">Anulada</span>;
        }
        const value = getValue();
        const formatted =
          typeof value === "number"
            ? value.toLocaleString("es-CL", { style: "currency", currency: "CLP" })
            : value;
        return value > 0 ? (
          <span className="text-red-500 font-semibold">{formatted}</span>
        ) : (
          <span className="text-gray-400 text-xs">Pagado</span>
        );
      },
    },
  ];

  if (showDeliveryColumn) {
    columns.push({
      header: "Entrega",
      accessorFn: (row) => row.saleCancelledAt ? "" : row.saleDeliveryStatus ?? "",
      cell: ({ getValue }) => {
        const status = getValue();
        if (!status) {
          return <span className="text-gray-300 text-xs">—</span>;
        }
        return <SaleDeliveryBadge status={status} />;
      },
    });
  }

  if (showNetIncome) {
    columns.push({
      header: "Ingreso neto del día",
      accessorFn: (row) => row.netIncome ?? 0,
      cell: ({ getValue }) => getValue().toLocaleString("es-CL", { style: "currency", currency: "CLP" }),
    });
  }

  columns.push(
    {
      header: "Vendedor",
      accessorFn: (row) =>
        `${row.user?.userFirstName ?? ""} ${row.user?.userLastName ?? ""}`,
      cell: (info) => (
        <span className="text-gray-600">{info.getValue()}</span>
      ),
    },
    {
      header: "Comentario",
      accessorFn: (row) => row.saleComment ?? "",
      cell: (info) => (
        <span
          className="text-xs text-gray-400 italic truncate max-w-[150px] inline-block"
          title={info.getValue()}
        >
          {info.getValue()}
        </span>
      ),
    },
    {
      header: "Acciones",
      id: "actions",
      cell: ({ row }) => (
        <div className="flex items-center justify-center gap-1">
          <button
            type="button"
            className={ACTION_VIEW}
            onClick={() => navigate(`/sales/view/${row.original.saleId}`)}
            title="Ver detalle"
          >
            <FaEye />
          </button>
        </div>
      ),
    },
  );

  return columns;
}

const DELIVERY_FILTER_OPTIONS = [
  { id: "all", label: "Todos" },
  { id: "pending", label: "Pendientes de entrega" },
  { id: "delivered", label: "Entregados" },
];

/**
 * @typedef {object} SalesTableRow
 * @property {string} saleId
 * @property {string|null} [saleNumber]
 * @property {string} [createdAt]
 * @property {string} [saleDate]
 * @property {string|null} [saleCancelledAt]
 * @property {string|null} [saleDeliveryStatus]
 */
export default function SalesTable({
  data = /** @type {SalesTableRow[]} */ ([]),
  isLoading = false,
  sectionTitle = "Listado de ventas",
  searchPlaceholder = "Buscar por cliente, número...",
  emptyTitle = "No hay ventas registradas.",
  emptyHint,
  showSearch = true,
  showDeliveryColumn = false,
  showNetIncome = false, showOrigin=false,
  timeZone = DEFAULT_BUSINESS_TIMEZONE,
  deliveryFilter = "all",
  onDeliveryFilterChange,
  searchValue,
  onSearchChange,
  pagination = null,
  onPageChange,
  className = "",
  disableAnimation = false,
}) {
  const navigate = useNavigate();
  const [sorting, setSorting] = useState([]);
  const [localFilter, setLocalFilter] = useState("");
  const isServerSearch = typeof onSearchChange === "function";
  const globalFilter = isServerSearch ? (searchValue ?? "") : localFilter;
  const setGlobalFilter = isServerSearch ? onSearchChange : setLocalFilter;
  const columns = useMemo(
    () => {
      const result=buildSalesColumns(navigate,showDeliveryColumn,showNetIncome,timeZone);
      if(showOrigin)result.splice(2,0,{header:"Origen",accessorFn:row=>row.saleChannel==="WEB"?"Web":"Física"});
      return result;
    },
    [navigate, showDeliveryColumn, showNetIncome, timeZone,showOrigin],
  );

  const table = useReactTable({
    data,
    columns,
    state: { sorting, globalFilter: isServerSearch ? "" : globalFilter },
    onSortingChange: setSorting,
    onGlobalFilterChange: isServerSearch ? undefined : setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    manualFiltering: isServerSearch,
  });

  const filteredCount = pagination?.total ?? table.getFilteredRowModel().rows.length;

  const deliveryFilterToolbar = showDeliveryColumn && onDeliveryFilterChange ? (
    <div className="flex flex-wrap gap-1.5">
      {DELIVERY_FILTER_OPTIONS.map((option) => (
        <button
          key={option.id}
          type="button"
          onClick={() => onDeliveryFilterChange(option.id)}
          className={`text-xs font-semibold px-3 py-2 rounded-lg border transition-colors ${
            deliveryFilter === option.id
              ? "border-primary bg-primary/5 text-primary"
              : "border-gray-200 text-gray-600 hover:border-gray-300 hover:bg-gray-50"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  ) : null;

  return (
    <ExpenseTableCard
      sectionTitle={sectionTitle}
      recordCount={filteredCount}
      loading={isLoading}
      searchValue={globalFilter}
      onSearchChange={showSearch ? setGlobalFilter : undefined}
      searchPlaceholder={searchPlaceholder}
      showSearch={showSearch}
      toolbarExtra={deliveryFilterToolbar}
      className={className}
      disableAnimation={disableAnimation}
    >
      <ExpenseTableScroll>
        <table className="w-full text-left border-collapse">
          <ExpenseTableHead table={table} centerColumns={["actions"]} />
          <ExpenseTableBody
            table={table}
            isLoading={isLoading}
            loadingRow={
              <ExpenseTableLoading
                colSpan={columns.length}
                message="Cargando ventas..."
              />
            }
            emptyRow={
              <ExpenseTableEmpty
                colSpan={columns.length}
                icon={<FaMoneyBillWave className="text-4xl text-gray-300" />}
                title={
                  globalFilter || deliveryFilter !== "all"
                    ? "No se encontraron ventas con ese criterio."
                    : emptyTitle
                }
                hint={!globalFilter && deliveryFilter === "all" ? emptyHint : undefined}
              />
            }
          />
        </table>
      </ExpenseTableScroll>
      {pagination && pagination.pages > 1 && onPageChange && (
        <div className="flex items-center justify-between gap-3 border-t border-gray-100 px-4 py-3 text-sm text-gray-600">
          <span>
            Página <strong>{pagination.currentPage}</strong> de{" "}
            <strong>{pagination.pages}</strong>
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              className="rounded-lg border border-gray-200 px-3 py-1.5 disabled:opacity-40"
              disabled={pagination.currentPage <= 1}
              onClick={() => onPageChange(pagination.currentPage - 1)}
            >
              Anterior
            </button>
            <button
              type="button"
              className="rounded-lg border border-gray-200 px-3 py-1.5 disabled:opacity-40"
              disabled={pagination.currentPage >= pagination.pages}
              onClick={() => onPageChange(pagination.currentPage + 1)}
            >
              Siguiente
            </button>
          </div>
        </div>
      )}
    </ExpenseTableCard>
  );
}
