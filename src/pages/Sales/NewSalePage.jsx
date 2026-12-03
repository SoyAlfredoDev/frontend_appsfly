import { getCustomers, getCustomerById } from "../../api/customers.js";
import { unwrapListPayload } from "../../utils/listPayload.js";
import { getProductsAndServices } from "../../libs/productsAndServices.js";
import { useAuth } from "../../context/authContext.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { useConfirm } from "../../context/ConfirmationContext.jsx";
import { useEffect, useState, useMemo, useCallback, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import CardRegisterPayments from "../../components/paymennts/CardRegisterPayments.jsx";
import formatName from "../../utils/formatName.js";
import formatCurrency from "../../utils/formatCurrency.js";
import { createSaleGeneral } from "../../utils/createSale.js";
import { createQuotationGeneral } from "../../utils/createQuotation.js";
import { issueTaxDocumentRequest } from "../../api/taxDocuments.js";
import ReceiptTypeSelector, {
  isQuotationDocumentType,
} from "../../components/billing/ReceiptTypeSelector.jsx";
import SendDocumentEmailOption from "../../components/sales/SendDocumentEmailOption.jsx";
import SendDocumentWhatsAppOption from "../../components/sales/SendDocumentWhatsAppOption.jsx";
import { getSaleShareLink } from "../../api/sale.js";
import { resolveScanCode } from "../../api/scan.js";
import {
  buildSaleWhatsAppMessage,
  buildSaleWhatsAppShareUrl,
} from "../../utils/saleShare.js";
import FacturaReceiverForm from "../../components/billing/FacturaReceiverForm.jsx";
import { validateSaleStockLines, formatSaleStockErrors } from "../../utils/validateSaleStock.js";
import { isCreditSalesEnabled, isDeliveryControlEnabled } from "../../utils/businessReceiptSettings.js";
import useDebouncedValue from "../../hooks/useDebouncedValue.js";
import { usesRetailSales, isOpticsBusiness } from "../../utils/businessModality.js";
import { getPrescriptionsByCustomerId } from "../../api/prescriptions.js";
import {
    isSalePaymentComplete,
    validateSalePaymentsForCreditPolicy,
} from "../../utils/salePaymentValidation.js";
import { v4 as uuidv4 } from "uuid";
import { motion as Motion, AnimatePresence } from "framer-motion";
import {
  FaCalendarAlt,
  FaUserTie,
  FaSave,
  FaChevronLeft,
  FaChevronDown,
  FaLock,
  FaExclamationTriangle,
} from "react-icons/fa";

import { getClosureStatus } from "../../api/dailySales.js";
import DailyClosureForm, { pendingClosureDays } from "../../components/sales/DailyClosureForm";
import useTenantPermissions from "../../hooks/useTenantPermissions.js";
import { resolveBusinessTimezone } from "../../utils/businessTime.js";
import { useAbortEffect, isAbortError } from "../../hooks/useAbortEffect.js";
import { SaleRegisterItems } from "../../components/sales/SaleRegisterItems";
import "./NewSalePage.css";
import RegisterCustomerBar from "../../components/sales/RegisterCustomerBar.jsx";
import { DetailFieldsSkeleton, TableRowsSkeleton } from "../../components/ui/DataSkeleton.tsx";
import {
  PRIMARY_BTN,
  PRIMARY_BTN_BLOCK,
  TABLE_INPUT,
  TABLE_SECTION_TITLE,
  TABLE_SECTION_SUB,
  FLAT_PAGE_HEADER,
  FLAT_META_TEXT,
  FLAT_TAP_TARGET,
} from "../../utils/expenseUiPatterns.js";

// ── Empty row factory ──────────────────────────────────
const createEmptyRow = () => ({
  saleDetailId: uuidv4(),
  saleDetailSKU: "",
  saleDetailProductServiceId: undefined,
  saleDetailPrice: 0,
  saleDetailPriceFixed: true,
  saleDetailAmount: 1,
  saleDetailTotal: 0,
  saleDetailType: null,
});

// ── IVA Rate ────────────────────────────────────────────
const IVA_RATE = 0.19;

function formatPendingClosureDate(dateStr) {
  if (!dateStr) return "";
  const [year, month, day] = dateStr.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("es-CL", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/** Evita toasts duplicados al remontar (React Strict Mode). */
let lastClosureToastKey = null;

export default function NewSalePage() {
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  /** { blocked, error, fechaPendiente, fechasPendientes, message } | null */
  const [closureBlock, setClosureBlock] = useState(null);
  const [arqueoDay, setArqueoDay] = useState(null);
  const { can } = useTenantPermissions();
  const [saleId, setSaleId] = useState(uuidv4());
  const [quotationId, setQuotationId] = useState(uuidv4());
  const [sendByEmail, setSendByEmail] = useState(false);
  const [sendByWhatsApp, setSendByWhatsApp] = useState(false);
  const [quotationPrescriptionId, setQuotationPrescriptionId] = useState("");
  const [prescriptions, setPrescriptions] = useState([]);
  const { user, business } = useAuth();
  const creditSalesEnabled = useMemo(
    () => isCreditSalesEnabled(business),
    [business],
  );
  const deliveryControlEnabled = useMemo(
    () => isDeliveryControlEnabled(business),
    [business],
  );
  const isOptics = useMemo(() => isOpticsBusiness(business), [business]);

  // Data
  const [customers, setCustomers] = useState([]);
  const [selectedCustomerCache, setSelectedCustomerCache] = useState(null);
  const [productsServices, setProductsServices] = useState([]);
  const [dataTable, setDataTable] = useState([createEmptyRow()]);
  const [dataSalePayments, setDataSalePayments] = useState([]);

  const [documentType, setDocumentType] = useState("RECEIPT");
  const isQuotationMode = isQuotationDocumentType(documentType);
  const [facturaReceiver, setFacturaReceiver] = useState({
    businessName: "",
    rut: "",
    businessActivity: "",
    address: "",
    commune: "",
    city: "",
    email: "",
  });

  // Totals
  const [total, setTotal] = useState(0);
  const [totalPayments, setTotalPayments] = useState(0);
  const amountDue = useMemo(() => total - totalPayments, [total, totalPayments]);
  const requireFullPayment = !creditSalesEnabled && !isQuotationMode;

  // Sale header
  const [dataSale, setDataSale] = useState({
    saleId: saleId,
    saleComment: "",
    saleCustomerId: null,
    saleTotal: 0,
    saleTotalPayments: 0,
  });

  // UI states
  const [isLoading, setIsLoading] = useState(false);
  const [isDataLoading, setIsDataLoading] = useState(true);
  const [customerSearch, setCustomerSearch] = useState("");
  const [isCustomerDropdownOpen, setIsCustomerDropdownOpen] = useState(false);
  const debouncedCustomerSearch = useDebouncedValue(customerSearch, 300);
  const customerSearchReadyRef = useRef(false);

  const isSalesBlocked = closureBlock?.blocked === true;
  const pendingDay = pendingClosureDays(closureBlock)[0];
  /** Ventas bloqueadas por cierre; las cotizaciones siguen habilitadas. */
  const blockSalesRegistration = isSalesBlocked && !isQuotationMode;

  const salePaymentComplete = useMemo(
    () =>
      isSalePaymentComplete({
        creditSalesEnabled,
        total,
        payments: dataSalePayments,
        totalPayments,
      }),
    [creditSalesEnabled, total, dataSalePayments, totalPayments],
  );
  const canFinalizeSale = useMemo(() => {
    const hasValidItems = dataTable.some((row) => row.saleDetailProductServiceId);
    if (isQuotationMode) {
      return total > 0 && Boolean(dataSale.saleCustomerId) && hasValidItems;
    }
    return (
      !isSalesBlocked &&
      (creditSalesEnabled || total <= 0 || salePaymentComplete)
    );
  }, [
    isQuotationMode,
    total,
    dataSale.saleCustomerId,
    dataTable,
    isSalesBlocked,
    creditSalesEnabled,
    salePaymentComplete,
  ]);

  const submitActionLabel = isQuotationMode ? "Generar cotización" : "Finalizar venta";

  const applyClosureStatus = useCallback((status) => {
    if (status?.blocked) {
      setClosureBlock(status);
    } else {
      setClosureBlock(null);
    }
  }, []);

  // ── Derived values ──────────────────────────────────
  const todayDate = new Date().toLocaleDateString("es-CL", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  // IVA calculations (prices include IVA, so we extract neto)
  const netTotal = useMemo(() => Math.round(total / (1 + IVA_RATE)), [total]);
  const ivaTotal = useMemo(() => total - netTotal, [total, netTotal]);

  // Selected customer object
  const selectedCustomer = useMemo(() => {
    if (!dataSale.saleCustomerId) return null;
    return (
      customers.find(
        (c) => String(c.customerId) === String(dataSale.saleCustomerId ?? ""),
      ) ||
      (selectedCustomerCache &&
      String(selectedCustomerCache.customerId) === String(dataSale.saleCustomerId)
        ? selectedCustomerCache
        : null)
    );
  }, [customers, dataSale.saleCustomerId, selectedCustomerCache]);

  const customerHasEmail = Boolean(selectedCustomer?.customerEmail?.trim());
  const customerHasPhone = Boolean(selectedCustomer?.customerPhoneNumber?.trim());

  const SALE_DOCUMENT_LABELS = {
    RECEIPT: "Comprobante de venta",
    BOLETA: "Boleta electrónica",
    FACTURA: "Factura electrónica",
  };

  useEffect(() => {
    if (!customerHasEmail) {
      setSendByEmail(false);
    }
  }, [customerHasEmail, dataSale.saleCustomerId]);

  useEffect(() => {
    if (!customerHasPhone) {
      setSendByWhatsApp(false);
    }
  }, [customerHasPhone, dataSale.saleCustomerId]);

  const tryOpenSaleWhatsAppShare = useCallback(
    async (saleId, saleNumber) => {
      if (!sendByWhatsApp || !customerHasPhone) return;
      const customerLabel = selectedCustomer
        ? `${selectedCustomer.customerFirstName} ${selectedCustomer.customerLastName}`.trim()
        : "";
      try {
        const linkRes = await getSaleShareLink(saleId);
        const message = buildSaleWhatsAppMessage({
          customerName: customerLabel,
          businessName: business?.businessName,
          saleNumber,
          saleDate: new Date().toLocaleDateString("es-CL"),
          documentLabel: SALE_DOCUMENT_LABELS[documentType] || SALE_DOCUMENT_LABELS.RECEIPT,
          total,
          itemCount: dataTable.filter((row) => row.saleDetailProductServiceId).length,
          publicUrl: linkRes.data.shareUrl,
        });
        const shareUrl = buildSaleWhatsAppShareUrl({
          customerCodePhoneNumber: selectedCustomer?.customerCodePhoneNumber,
          customerPhoneNumber: selectedCustomer?.customerPhoneNumber,
          message,
        });
        if (shareUrl) {
          window.open(shareUrl, "_blank", "noopener,noreferrer");
        }
      } catch (error) {
        toast.info(
          "WhatsApp",
          error.response?.data?.message || "No se pudo abrir WhatsApp con el enlace.",
        );
      }
    },
    [
      sendByWhatsApp,
      customerHasPhone,
      selectedCustomer,
      business?.businessName,
      documentType,
      total,
      dataTable,
      toast,
    ],
  );

  // Resultados del servidor (búsqueda remota); sin filtro client-side limitado
  const filteredCustomers = customers;

  // ── Data loaders ────────────────────────────────────
  const searchCustomers = useCallback(async (signal, q = "") => {
    try {
      const query = typeof q === "string" ? q.trim() : "";
      const res = await getCustomers(
        { page: 1, limit: 50, ...(query ? { q: query } : {}) },
        { signal },
      );
      const rows = unwrapListPayload(res.data).rows;
      setCustomers(rows);
      return rows;
    } catch (error) {
      if (!isAbortError(error)) console.log(error);
      return [];
    }
  }, []);

  const searchProductsServices = useCallback(async (signal) => {
    try {
      const res = await getProductsAndServices({ signal });
      setProductsServices(res);
      return res;
    } catch (error) {
      if (!isAbortError(error)) console.log(error);
      return [];
    }
  }, []);

  const notifyClosureBlockOnce = useCallback((status) => {
    if (!status?.blocked) return;
    const key = `${status.error}:${status.fechaPendiente ?? ""}`;
    if (lastClosureToastKey === key) return;
    lastClosureToastKey = key;
    if (status.error === "DAY_CLOSED") {
      toast.info("Día cerrado", status.message);
    } else {
      toast.error("Operación bloqueada", status.message);
    }
  }, [toast]);

  const checkSalesClosureStatus = useCallback(async (signal) => {
    try {
      const res = await getClosureStatus({ signal });
      applyClosureStatus(res.data);
      notifyClosureBlockOnce(res.data);
    } catch (error) {
      if (!isAbortError(error)) {
        console.error("Error verificando cierre diario:", error);
      }
    }
  }, [applyClosureStatus, notifyClosureBlockOnce]);

  useAbortEffect((signal) => {
    const loadData = async () => {
      setIsDataLoading(true);
      try {
        const [customersRes, productsRes] = await Promise.all([
          getCustomers({ page: 1, limit: 50 }, { signal }),
          getProductsAndServices({ signal }),
        ]);
        if (!signal.aborted) {
          setCustomers(unwrapListPayload(customersRes.data).rows);
          setProductsServices(productsRes ?? []);
          customerSearchReadyRef.current = true;
        }
        await checkSalesClosureStatus(signal);
      } catch (error) {
        if (!isAbortError(error)) console.error(error);
      } finally {
        if (!signal.aborted) setIsDataLoading(false);
      }
    };
    loadData();
    // Carga inicial única al montar — evita re-fetch en loop
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Búsqueda remota de clientes (todos los registros, no solo los precargados)
  useEffect(() => {
    if (!customerSearchReadyRef.current) return;
    const controller = new AbortController();
    searchCustomers(controller.signal, debouncedCustomerSearch);
    return () => controller.abort();
  }, [debouncedCustomerSearch, searchCustomers]);

  // ── Customer handlers ───────────────────────────────
  const handleChangeCustomerSelect = (customerId, matchedCustomer) => {
    const found = matchedCustomer ?? customers.find(
      (c) => String(c.customerId) === String(customerId),
    );
    if (found) setSelectedCustomerCache(found);
    setDataSale((prev) => ({ ...prev, saleCustomerId: customerId }));
    setQuotationPrescriptionId("");
    setIsCustomerDropdownOpen(false);
    setCustomerSearch("");
  };

  useEffect(() => {
    if (!isOptics || !isQuotationMode || !dataSale.saleCustomerId) {
      setPrescriptions([]);
      return;
    }
    let cancelled = false;
    getPrescriptionsByCustomerId(dataSale.saleCustomerId)
      .then(({ data }) => {
        if (!cancelled) setPrescriptions(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!cancelled) setPrescriptions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isOptics, isQuotationMode, dataSale.saleCustomerId]);

  const handleCreated = async (customerCreatedId) => {
    try {
      let created = null;
      if (customerCreatedId) {
        const res = await getCustomerById(customerCreatedId);
        created = res.data?.customer || res.data;
      }
      const rows = await searchCustomers(undefined, "");
      if (created?.customerId) {
        setCustomers((prev) => {
          if (prev.some((c) => c.customerId === created.customerId)) return prev;
          return [created, ...prev];
        });
        setSelectedCustomerCache(created);
      } else if (Array.isArray(rows)) {
        setCustomers(rows);
      }
      setTimeout(() => {
        handleChangeCustomerSelect(customerCreatedId);
      }, 150);
    } catch (error) {
      console.error(error);
    }
  };
  // ── Table handlers ──────────────────────────────────
  const newRow = () => {
    setDataTable((prev) => [...prev, createEmptyRow()]);
  };

  const handleDeleteRow = (idToRemove) => {
    setDataTable((prev) => {
      const updated = prev.filter((item) => item.saleDetailId !== idToRemove);
      const newTotal = updated.reduce(
        (sum, item) => sum + Number(item.saleDetailTotal),
        0,
      );
      setTotal(newTotal);
      return updated;
    });
  };

  const handleOnInput = (index, field, value) => {
    const rows = [...dataTable];
    rows[index][field] = Number(value);
    const rowTotal =
      Number(rows[index].saleDetailPrice) *
      Number(rows[index].saleDetailAmount);
    rows[index].saleDetailTotal = rowTotal;
    setDataTable(rows);
    const newTotal = rows.reduce(
      (sum, item) => sum + Number(item.saleDetailTotal),
      0,
    );
    setTotal(newTotal);
  };

  const handleChangeSelect = (e, index) => {
    const value = e.target.value;
    const selectedProductService = productsServices.find(
      (p) => p.productId === value || p.serviceId === value,
    );
    if (selectedProductService) {
      const updatedDataTable = [...dataTable];
      updatedDataTable[index].saleDetailSKU =
        selectedProductService.productSKU ||
        selectedProductService.serviceSKU ||
        "";
      updatedDataTable[index].saleDetailProductServiceId = value;
      updatedDataTable[index].saleDetailPrice = Number(
        selectedProductService.productPrice ||
          selectedProductService.servicePrice ||
          0,
      );
      updatedDataTable[index].saleDetailTotal =
        updatedDataTable[index].saleDetailPrice *
        Number(updatedDataTable[index].saleDetailAmount);
      updatedDataTable[index].saleDetailType = selectedProductService.productId
        ? "PRODUCT"
        : "SERVICE";
      updatedDataTable[index].saleDetailPriceFixed =
        selectedProductService.productPriceFixed ??
        selectedProductService.servicePriceFixed ??
        true;
      setDataTable(updatedDataTable);
      const newTotal = updatedDataTable.reduce(
        (sum, item) => sum + Number(item.saleDetailTotal),
        0,
      );
      setTotal(newTotal);
    }
  };

  const handleProductScan = useCallback(
    async (code) => {
      if (blockSalesRegistration) return;
      try {
        const res = await resolveScanCode(code);
        const product = res.data?.product;
        if (!product?.productId) {
          toast.error("Código no encontrado", "No hay un producto asociado a ese código.");
          return;
        }

        setProductsServices((prev) => {
          if (prev.some((p) => p.productId === product.productId)) return prev;
          return [...prev, { ...product, type: "PRODUCT" }];
        });

        setDataTable((prev) => {
          const existingIdx = prev.findIndex(
            (r) => r.saleDetailProductServiceId === product.productId,
          );

          let rows;
          if (existingIdx >= 0) {
            rows = prev.map((row, i) => {
              if (i !== existingIdx) return row;
              const amount = Number(row.saleDetailAmount || 0) + 1;
              const price = Number(row.saleDetailPrice || 0);
              return {
                ...row,
                saleDetailAmount: amount,
                saleDetailTotal: price * amount,
              };
            });
          } else {
            const emptyIdx = prev.findIndex((r) => !r.saleDetailProductServiceId);
            const price = Number(product.productPrice || 0);
            const newLine = {
              ...createEmptyRow(),
              saleDetailSKU: product.productSKU || "",
              saleDetailProductServiceId: product.productId,
              saleDetailPrice: price,
              saleDetailAmount: 1,
              saleDetailTotal: price,
              saleDetailType: "PRODUCT",
              saleDetailPriceFixed: product.productPriceFixed ?? true,
            };
            if (emptyIdx >= 0) {
              rows = prev.map((row, i) => (i === emptyIdx ? newLine : row));
            } else {
              rows = [...prev, newLine];
            }
          }

          setTotal(rows.reduce((sum, item) => sum + Number(item.saleDetailTotal || 0), 0));
          return rows;
        });

        toast.success("Producto agregado", product.productName);
      } catch (error) {
        const msg =
          error.response?.data?.message ||
          "No se pudo resolver el código escaneado.";
        toast.error("Escaneo", msg);
      }
    },
    [blockSalesRegistration, toast],
  );

  const handleAmountStep = (index, direction) => {
    const rows = [...dataTable];
    const current = Number(rows[index].saleDetailAmount);
    const next = Math.max(1, current + direction);
    rows[index].saleDetailAmount = next;
    rows[index].saleDetailTotal = Number(rows[index].saleDetailPrice) * next;
    setDataTable(rows);
    const newTotal = rows.reduce(
      (sum, item) => sum + Number(item.saleDetailTotal),
      0,
    );
    setTotal(newTotal);
  };

  // ── Payment handlers ────────────────────────────────
  const handlePayments = useCallback((paymentsArr) => {
    setDataSalePayments(paymentsArr);
    const pTotal = paymentsArr.reduce(
      (sum, payment) => sum + Number(payment.amount || 0),
      0,
    );
    setTotalPayments(pTotal);
  }, []);

  // Sincroniza totales en el payload de venta solo cuando cambian.
  useEffect(() => {
    setDataSale((prev) => {
      if (prev.saleTotal === total && prev.saleTotalPayments === totalPayments) {
        return prev;
      }
      return {
        ...prev,
        saleTotal: total,
        saleTotalPayments: totalPayments,
      };
    });
  }, [totalPayments, total]);

  // ── Submit ───────────────────────────────────────────
  const handleSubmit = async () => {
    if (!isQuotationMode && isSalesBlocked) {
      toast.error("Operación bloqueada", closureBlock?.message ?? "No se pueden registrar ventas en este momento.");
      return;
    }
    if (!dataSale.saleCustomerId) {
      toast.info(
        'Cliente requerido',
        'Por favor selecciona un cliente para continuar.',
      );
      return;
    }
    if (dataTable.length < 1) {
      toast.info(
        isQuotationMode ? 'Sin productos' : 'Sin productos',
        'Debes agregar al menos un producto o servicio.',
      );
      return;
    }
    for (const data of dataTable) {
      if (!data.saleDetailProductServiceId && data.saleDetailAmount > 0) {
        toast.info(
          'Producto incompleto',
          'Hay filas sin producto seleccionado.',
        );
        return;
      }
      if (data.saleDetailProductServiceId && data.saleDetailAmount < 1) {
        toast.info(
          'Cantidad inválida',
          'La cantidad debe ser al menos 1.',
        );
        return;
      }
    }

    if (!isQuotationMode) {
      const stockErrors = validateSaleStockLines(dataTable, productsServices);
      if (stockErrors.length > 0) {
        toast.error(
          'Stock insuficiente',
          formatSaleStockErrors(stockErrors),
        );
        return;
      }

      if (amountDue > 0 && !creditSalesEnabled) {
        toast.error(
          "Pago incompleto",
          "Este negocio no permite ventas a crédito. El total abonado debe igualar el total de la venta.",
        );
        return;
      }

      const paymentValidation = validateSalePaymentsForCreditPolicy({
        creditSalesEnabled,
        total,
        payments: dataSalePayments,
        totalPayments,
      });
      if (!paymentValidation.isValid) {
        toast.error(paymentValidation.title, paymentValidation.message);
        return;
      }
    }

    const customerLabel = selectedCustomer
      ? `${selectedCustomer.customerFirstName} ${selectedCustomer.customerLastName}`
      : '—';

    const isConfirmed = await confirm({
      title: isQuotationMode ? '¿Generar cotización?' : '¿Confirmar venta?',
      message: `Cliente: ${customerLabel}. Items: ${dataTable.length}. Total: ${formatCurrency(total)}.`,
      variant: 'success',
      confirmText: isQuotationMode ? 'Generar cotización' : 'Confirmar venta',
      cancelText: 'Cancelar',
    });

    if (!isConfirmed) return;

    if (!isQuotationMode && documentType === "FACTURA") {
      const required = ["businessName", "rut", "businessActivity", "address", "commune", "city", "email"];
      const missing = required.filter((key) => !String(facturaReceiver[key] ?? "").trim());
      if (missing.length) {
        toast.info("Factura incompleta", "Completa los datos del receptor para factura electrónica.");
        return;
      }
    }

    setIsLoading(true);
    try {
      if (isQuotationMode) {
        const quotationPayload = {
          quotationId,
          quotationCustomerId: dataSale.saleCustomerId,
          quotationTotal: total,
          quotationComment: dataSale.saleComment || "",
          ...(quotationPrescriptionId
            ? { prescriptionId: quotationPrescriptionId }
            : {}),
        };
        const res = await createQuotationGeneral(
          quotationPayload,
          dataTable,
          { sendByEmail: sendByEmail && customerHasEmail },
        );
        if (res) {
          const sentEmail = Boolean(res.emailResult?.sent);
          if (res.emailError) {
            toast.info(
              `Cotización #${res.dataQuotation.quotationNumber}`,
              res.emailError.message || "La cotización se guardó, pero no se pudo enviar el correo.",
            );
          } else {
            toast.success(
              `Cotización #${res.dataQuotation.quotationNumber}`,
              sentEmail
                ? `La cotización se registró y se envió a ${selectedCustomer?.customerEmail}.`
                : "La cotización se registró correctamente.",
            );
          }
          navigate(`/quotations/view/${quotationId}`);
        }
        return;
      }

      const salePayload = {
        ...dataSale,
        documentType,
      };
      const hasProducts = dataTable.some(
        (row) => row.saleDetailType === "PRODUCT" && row.saleDetailProductServiceId,
      );
      if (deliveryControlEnabled && hasProducts && !isOptics) {
        salePayload.saleDeliveryStatus = "PENDING";
      }
      const res = await createSaleGeneral(
        salePayload,
        dataTable,
        dataSalePayments,
        { sendByEmail: sendByEmail && customerHasEmail, atomic: usesRetailSales(business) },
      );
      if (res) {
        if (documentType === "BOLETA" || documentType === "FACTURA") {
          try {
            const issueRes = await issueTaxDocumentRequest({
              saleId: res.dataSale.saleId,
              documentType,
              receiver:
                documentType === "FACTURA"
                  ? facturaReceiver
                  : {
                        rut: selectedCustomer?.customerDocumentNumber,
                        name: customerLabel,
                        email: selectedCustomer?.customerEmail,
                    },
            });
            const folio = issueRes.data?.document?.folio;
            let emailNote = "";
            if (sendByEmail && customerHasEmail) {
              if (res.emailResult?.sent) {
                emailNote = ` Correo enviado a ${selectedCustomer?.customerEmail}.`;
              } else if (res.emailError) {
                emailNote = ` ${res.emailError.message || "No se pudo enviar el correo."}`;
              }
            }
            toast.success(
              `Venta #${res.dataSale.saleNumber}`,
              (folio
                ? `DTE emitido. Folio ${folio}.`
                : "Venta registrada y DTE en proceso.") + emailNote,
            );
            await tryOpenSaleWhatsAppShare(res.dataSale.saleId, res.dataSale.saleNumber);
          } catch (dteError) {
            toast.error(
              "DTE no emitido",
              dteError.response?.data?.error ??
                "La venta se guardó, pero falló la emisión electrónica.",
            );
          }
        } else {
          const sentEmail = Boolean(res.emailResult?.sent);
          if (res.emailError) {
            toast.info(
              `Venta #${res.dataSale.saleNumber}`,
              res.emailError.message || "La venta se guardó, pero no se pudo enviar el correo.",
            );
          } else {
            toast.success(
              `Venta #${res.dataSale.saleNumber}`,
              sentEmail
                ? `La venta se registró y se envió a ${selectedCustomer?.customerEmail}.`
                : "La venta se registró correctamente.",
            );
          }
          await tryOpenSaleWhatsAppShare(res.dataSale.saleId, res.dataSale.saleNumber);
        }
        const newId = uuidv4();
        setSaleId(newId);
        setQuotationId(uuidv4());
        setDataSale({
          saleId: newId,
          saleComment: "",
          saleCustomerId: null,
          saleTotal: 0,
          saleTotalPayments: 0,
        });
        setDataTable([createEmptyRow()]);
        setTotal(0);
        setTotalPayments(0);
        setDataSalePayments([]);
        setDocumentType("RECEIPT");
        setSendByEmail(false);
        setSendByWhatsApp(false);
        setFacturaReceiver({
          businessName: "",
          rut: "",
          businessActivity: "",
          address: "",
          commune: "",
          city: "",
          email: "",
        });
      }
    } catch (error) {
      console.error(isQuotationMode ? "Error creating quotation:" : "Error creating sale:", error);
      const apiError = error.response?.data;
      if (!isQuotationMode && (apiError?.error === "BLOQUEO_CIERRE_PENDIENTE" || apiError?.error === "DAY_CLOSED")) {
        applyClosureStatus({
          blocked: true,
          error: apiError.error,
          fechaPendiente: apiError.fechaPendiente,
          message: apiError.message,
        });
        toast.error("Operación bloqueada", apiError.message);
        return;
      }
      if (!isQuotationMode && (apiError?.code === "INSUFFICIENT_STOCK" || error.code === "INSUFFICIENT_STOCK")) {
        toast.error("Stock insuficiente", apiError?.message || error.message || "No hay unidades disponibles.");
        return;
      }
      toast.error(
        'Error',
        isQuotationMode
          ? (error.response?.status === 404
              ? 'El servidor aún no tiene activo el módulo de cotizaciones. Espera unos minutos al despliegue del backend o contacta soporte.'
              : (apiError?.message || 'No se pudo registrar la cotización. Inténtalo de nuevo.'))
          : (usesRetailSales(business) && apiError?.message) ||
            'No se pudo registrar la venta. Inténtalo de nuevo.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  const displayedPayments = requireFullPayment && !salePaymentComplete ? 0 : totalPayments;
  const displayedBalance = total - displayedPayments;
  const paidPercentage =
    total > 0 ? Math.min(100, Math.round((displayedPayments / total) * 100)) : 0;
  const itemCount = dataTable.filter((row) => row.saleDetailProductServiceId).length;

  return (
    <div className="sale-register flex min-h-[calc(100dvh-3.5rem)] w-full min-w-0 flex-col bg-surface md:min-h-dvh">
      <header className={FLAT_PAGE_HEADER}>
        <div className="flex items-center gap-2 px-3 py-2 md:gap-3 md:px-4">
          <Link
            to="/sales"
            className={`${FLAT_TAP_TARGET} -ml-1 rounded-md text-gray-500 hover:text-gray-700`}
            aria-label="Volver a ventas"
          >
            <FaChevronLeft aria-hidden="true" className="text-sm" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="text-base font-bold leading-tight text-dark">Nueva Venta</h1>
            <p className="text-xs text-gray-500 md:hidden">{todayDate}</p>
            <p className="hidden text-xs text-gray-500 md:block">
              Registra productos, servicios y comprobante
            </p>
          </div>
          <div className="hidden min-w-0 flex-wrap justify-end gap-x-4 gap-y-1 md:flex">
            <span className={FLAT_META_TEXT}>
              <FaCalendarAlt aria-hidden="true" className="text-primary" /> {todayDate}
            </span>
            <span className={FLAT_META_TEXT}>
              <FaUserTie aria-hidden="true" className="text-secondary" />
              {formatName(user?.userFirstName)} {formatName(user?.userLastName)}
            </span>
          </div>
          <div id="sale-register-assistant" className="shrink-0 empty:hidden" />
        </div>
      </header>

      {isDataLoading ? (
        <div className="space-y-4 p-4">
          <DetailFieldsSkeleton label="Cargando datos del registro" fields={4} />
          <TableRowsSkeleton label="Cargando catálogo" />
        </div>
      ) : (
        <>
          {/* Banner de bloqueo por cierre pendiente o día cerrado */}
          <AnimatePresence>
            {isSalesBlocked && (
              <Motion.div
                initial={{ opacity: 0, scale: 0.96, y: -10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: -10 }}
                transition={{ duration: 0.28, ease: "easeOut" }}
                className="sale-register-warning flex-none mt-3 rounded-lg md:rounded-xl border border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50 shadow-sm overflow-hidden"
              >
                <div className="flex flex-col sm:flex-row sm:items-center gap-3 md:gap-4 p-3 md:p-5">
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    <div className="flex-shrink-0 w-9 h-9 md:w-12 md:h-12 rounded-lg md:rounded-xl bg-amber-100 flex items-center justify-center">
                      <FaExclamationTriangle className="text-amber-600 text-base md:text-xl" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-sm md:text-base font-bold text-gray-900">
                        Operación bloqueada
                      </h2>
                      <p className="text-xs md:text-sm text-gray-600 mt-0.5 leading-relaxed">
                        {closureBlock?.error === "DAY_CLOSED" ? (
                          closureBlock.message
                        ) : (
                          <>
                            Se requiere el cierre diario del día{" "}
                            <span className="font-semibold text-gray-800">
                              {formatPendingClosureDate(pendingDay ?? closureBlock?.fechaPendiente)}
                            </span>{" "}
                            antes de registrar nuevas ventas.
                          </>
                        )}
                      </p>
                    </div>
                  </div>
                  {pendingDay && !arqueoDay && can("daily-closures:execute") && (
                    <div className="flex flex-col sm:flex-row gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setArqueoDay(pendingDay)}
                        className={PRIMARY_BTN}
                      >
                        <FaLock />
                        Realizar cierre diario
                      </button>
                      <Link
                        to="/sales/dailySales"
                        className={`${PRIMARY_BTN} justify-center bg-white !text-primary border border-primary hover:bg-primary/5`}
                      >
                        Ir a Cierres
                      </Link>
                    </div>
                  )}
                </div>
                {arqueoDay && (
                  <DailyClosureForm
                    day={arqueoDay}
                    timeZone={resolveBusinessTimezone(business)}
                    onCancel={() => setArqueoDay(null)}
                    onSaved={async () => {
                      setArqueoDay(null);
                      await checkSalesClosureStatus();
                    }}
                  />
                )}
              </Motion.div>
            )}
          </AnimatePresence>

          <div
            className={`sale-register-workspace transition-opacity ${
              blockSalesRegistration ? "pointer-events-none select-none opacity-45" : ""
            }`}
          >
            <div className="sale-register-editor min-w-0">
              <div className="sale-register-intake gap-x-4 gap-y-3 border-b border-slate-200 px-4 py-4">
                <div className="min-w-0">
                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                    Comprobante
                  </p>
                  <ReceiptTypeSelector
                    variant="compact"
                    value={documentType}
                    onChange={setDocumentType}
                    disabled={isLoading}
                  />
                </div>
                <div className="min-w-0">
                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                    Cliente
                  </p>
                  <RegisterCustomerBar
                    selectedCustomer={selectedCustomer}
                    selectedCustomerId={dataSale.saleCustomerId}
                    customerSearch={customerSearch}
                    isDropdownOpen={isCustomerDropdownOpen}
                    onSearchChange={(value) => {
                      setCustomerSearch(value);
                      setIsCustomerDropdownOpen(true);
                    }}
                    onOpenDropdown={() => setIsCustomerDropdownOpen(true)}
                    onCloseDropdown={() => setIsCustomerDropdownOpen(false)}
                    onSelectCustomer={handleChangeCustomerSelect}
                    onClearCustomer={() => {
                      setSelectedCustomerCache(null);
                      setDataSale((prev) => ({ ...prev, saleCustomerId: null }));
                    }}
                    filteredCustomers={filteredCustomers}
                    onCustomerCreated={handleCreated}
                    disabled={blockSalesRegistration}
                    showLabel={false}
                    viewCustomerHref={
                      dataSale.saleCustomerId ? `/customers/${dataSale.saleCustomerId}` : null
                    }
                  />
                </div>
              </div>

              {documentType === "FACTURA" && (
                <div className="border-b border-slate-200 px-4 py-3">
                  <FacturaReceiverForm
                    value={facturaReceiver}
                    onChange={setFacturaReceiver}
                    disabled={isLoading || blockSalesRegistration}
                  />
                </div>
              )}

              <SaleRegisterItems
                rows={dataTable}
                productsServices={productsServices}
                disabled={blockSalesRegistration}
                scanEnabled={!blockSalesRegistration && !isLoading}
                onScan={handleProductScan}
                onAdd={newRow}
                onSelectProduct={handleChangeSelect}
                onAmountStep={handleAmountStep}
                onAmountInput={handleOnInput}
                onPriceInput={handleOnInput}
                onDelete={handleDeleteRow}
              />
              <details className="sale-register-notes">
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold text-slate-600 marker:content-none [&::-webkit-details-marker]:hidden">
                  <FaChevronDown aria-hidden="true" className="text-[10px]" />
                  Comentarios
                </summary>
                <textarea
                  aria-label="Comentarios"
                  rows={3}
                  className={`${TABLE_INPUT} mb-3 min-h-20 resize-y`}
                  placeholder="Notas adicionales sobre la venta..."
                  value={dataSale.saleComment || ""}
                  onChange={(e) =>
                    setDataSale((prev) => ({ ...prev, saleComment: e.target.value }))
                  }
                />
              </details>
            </div>

            <aside className="sale-register-rail" aria-labelledby="sale-register-rail-title">
              <div className="sale-register-rail-content">
                <section className="sale-register-summary min-w-0 space-y-3">
                  <h2 id="sale-register-rail-title" className="text-sm font-bold text-dark">
                    {isQuotationMode ? "Resumen de cotización" : "Cobro de la venta"}
                  </h2>
                  <dl className="space-y-1.5 text-sm">
                    <div className="sale-register-total">
                      <dt className="text-sm font-semibold text-slate-700">
                        {isQuotationMode ? "Total cotización" : "Total venta"}
                      </dt>
                      <dd className="break-words text-2xl font-bold tracking-tight text-dark tabular-nums">
                        {formatCurrency(total)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-gray-500">Neto</dt>
                      <dd className="font-mono font-medium text-gray-700">{formatCurrency(netTotal)}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-gray-500">IVA (19%)</dt>
                      <dd className="font-mono font-medium text-gray-700">{formatCurrency(ivaTotal)}</dd>
                    </div>
                    {!isQuotationMode && total > 0 && (
                      <>
                        <div className="flex justify-between gap-2 text-xs">
                          <dt className="text-gray-600">Abonado</dt>
                          <dd className="font-mono font-semibold text-emerald-700">{formatCurrency(displayedPayments)}</dd>
                        </div>
                        <div className="flex justify-between gap-2 text-xs">
                          <dt className="text-gray-600">Saldo</dt>
                          <dd className={`font-mono font-semibold ${displayedBalance > 0 ? "text-red-600" : "text-gray-600"}`}>
                            {formatCurrency(displayedBalance)}
                          </dd>
                        </div>
                      </>
                    )}
                  </dl>
                  {!isQuotationMode && total > 0 && (
                    <div className="h-1.5 overflow-hidden rounded-full bg-gray-200" aria-hidden="true">
                      <Motion.div
                        className={`h-full rounded-full ${paidPercentage >= 100 ? "bg-primary" : "bg-amber-400"}`}
                        initial={{ width: 0 }}
                        animate={{ width: `${paidPercentage}%` }}
                        transition={{ duration: 0.3, ease: "easeOut" }}
                      />
                    </div>
                  )}
                </section>

                <section className="sale-register-methods min-w-0">
                  {isQuotationMode ? (
                    <>
                      <h2 className={TABLE_SECTION_TITLE}>Cotización</h2>
                      <p className={`${TABLE_SECTION_SUB} mb-3`}>
                        No se registran pagos. El documento se guardará como cotización.
                      </p>
                      {isOptics && (
                        <div className="mt-1">
                          <label
                            className="mb-1 block text-xs font-semibold text-gray-600"
                            htmlFor="sale-quotation-prescription"
                          >
                            Receta óptica
                          </label>
                          <select
                            id="sale-quotation-prescription"
                            className={TABLE_INPUT}
                            value={quotationPrescriptionId}
                            onChange={(e) => setQuotationPrescriptionId(e.target.value)}
                            disabled={!dataSale.saleCustomerId || isLoading}
                          >
                            <option value="">Sin receta vinculada</option>
                            {prescriptions.map((rx) => (
                              <option key={rx.prescriptionId} value={rx.prescriptionId}>
                                {rx.prescriptionType || "Receta"} ·{" "}
                                {rx.prescriptionDate
                                  ? new Date(rx.prescriptionDate).toLocaleDateString("es-CL")
                                  : "s/f"}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <h3 className={`${TABLE_SECTION_TITLE} mb-2`}>Métodos de pago</h3>
                      {!creditSalesEnabled && total > 0 && (
                        <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                          Esta venta requiere el pago completo de {formatCurrency(total)}.
                        </p>
                      )}
                      <CardRegisterPayments
                        sendPayments={handlePayments}
                        requireFullPayment={requireFullPayment}
                        saleTotal={total}
                      />
                    </>
                  )}
                </section>

                {selectedCustomer && (
                  <section className="sale-register-delivery space-y-1">
                    <h3 className={TABLE_SECTION_TITLE}>Envío del comprobante</h3>
                    <SendDocumentEmailOption
                      compact
                      checked={sendByEmail}
                      onChange={setSendByEmail}
                      customerEmail={selectedCustomer?.customerEmail}
                      disabled={isLoading || blockSalesRegistration}
                    />
                    <SendDocumentWhatsAppOption
                      compact
                      checked={sendByWhatsApp}
                      onChange={setSendByWhatsApp}
                      customerCodePhoneNumber={selectedCustomer?.customerCodePhoneNumber}
                      customerPhone={selectedCustomer?.customerPhoneNumber}
                      disabled={isLoading || blockSalesRegistration || isQuotationMode}
                    />
                  </section>
                )}
              </div>
              <div className="sale-register-rail-action">
                <button
                  type="button"
                  onClick={handleSubmit}
                  className={`${PRIMARY_BTN_BLOCK} py-3 disabled:active:scale-100`}
                  disabled={isLoading || !canFinalizeSale}
                >
                  <FaSave aria-hidden="true" />
                  {isLoading ? "Procesando..." : submitActionLabel}
                </button>
              </div>
            </aside>
          </div>

          <div className="sale-register-bottom sticky bottom-0 z-40 items-center gap-3 border-t border-slate-200 bg-white px-4 py-2.5 shadow-[0_-4px_12px_rgba(15,23,42,0.06)] pb-[max(0.625rem,env(safe-area-inset-bottom))]">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-600">
                {isQuotationMode ? "Total cotización" : "Total venta"} · {itemCount} ítem{itemCount !== 1 ? "s" : ""}
              </p>
              <p className="font-mono text-xl font-extrabold leading-tight text-gray-900">
                {formatCurrency(total)}
              </p>
            </div>
            <button
              type="button"
              onClick={handleSubmit}
              className={`${PRIMARY_BTN} min-h-11 shrink-0 px-4 font-bold`}
              aria-label={submitActionLabel}
              disabled={isLoading || !canFinalizeSale}
            >
              <FaSave aria-hidden="true" />
              {isLoading ? "Procesando..." : isQuotationMode ? "Generar" : "Finalizar"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
