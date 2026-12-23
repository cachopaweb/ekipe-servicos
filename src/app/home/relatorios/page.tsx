"use client";

import React, { useEffect, useState, useMemo, useRef, useCallback } from "react";
import Link from "next/link";
import { useReactToPrint } from "react-to-print";
import {
  FileSpreadsheet,
  FileText,
  Briefcase,
  Printer,
  Download,
  Filter,
  RefreshCw,
  Search,
  Calendar,
  Building2,
  UserCheck,
  DollarSign,
  CheckCircle2,
  Clock,
  ExternalLink,
  ChevronRight,
  Layers,
  X,
} from "lucide-react";
import RelatorioRepository from "@/app/repositories/relatorio_repository";
import {
  AbaRelatorio,
  FiltroRelatorioParams,
  FiltroStatusPagamento,
  ItemRelatorioEmpreitada,
} from "@/app/models/relatorio_model";
import EmpreitadasServicosModel from "@/app/models/empreitada_servicos_model";
import { exportarRelatorioParaExcel, exportarRelatorioParaCSV } from "@/app/functions/export_excel";
import PrintRelatorioEmpreitadas from "@/components/component/print_relatorio_empreitadas";
import { mascaraMoeda, toastMixin } from "@/app/functions/utils";

// Helpers para cálculo de datas em formato YYYY-MM-DD
function getPrimeiroDiaMes(d: Date): string {
  const ano = d.getFullYear();
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  return `${ano}-${mes}-01`;
}

function getUltimoDiaMes(d: Date): string {
  const ano = d.getFullYear();
  const mes = d.getMonth() + 1;
  const ultimoDia = new Date(ano, mes, 0).getDate();
  return `${ano}-${String(mes).padStart(2, "0")}-${String(ultimoDia).padStart(2, "0")}`;
}

function formatarDataIso(d: Date): string {
  const ano = d.getFullYear();
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

function formatarDataBr(dataStr?: string): string {
  if (!dataStr) return "-";
  if (dataStr.includes("/")) return dataStr;
  const parts = dataStr.split("-");
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dataStr;
}

function paraDataIso(dataStr?: string): string {
  if (!dataStr) return "";
  const limpo = dataStr.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(limpo)) {
    return limpo.slice(0, 10);
  }
  const brMatch = limpo.match(/^(\d{2})[/.](\d{2})[/.](\d{4})$/);
  if (brMatch) {
    return `${brMatch[3]}-${brMatch[2]}-${brMatch[1]}`;
  }
  return "";
}

function formatarStatusOS(estado?: string): { label: string; className: string } {
  const norm = (estado || "").trim().toUpperCase();
  if (norm === "FINALIZADO" || norm === "FINALIZADA") {
    return {
      label: "Finalizado",
      className: "bg-emerald-50 text-emerald-700 border-emerald-200",
    };
  }
  if (norm === "ENTREGUE") {
    return {
      label: "Entregue",
      className: "bg-emerald-50 text-emerald-700 border-emerald-200",
    };
  }
  if (norm === "ABERTO" || norm === "ABERTA") {
    return {
      label: "Aberto",
      className: "bg-amber-50 text-amber-800 border-amber-200",
    };
  }
  if (norm === "APROVADO" || norm === "APROVADA") {
    return {
      label: "Aprovado",
      className: "bg-sky-50 text-sky-800 border-sky-200",
    };
  }
  if (norm === "ENVIADO" || norm === "ENVIADA") {
    return {
      label: "Enviado",
      className: "bg-sky-50 text-sky-800 border-sky-200",
    };
  }
  if (!norm || norm === "UNDEFINED") {
    return {
      label: "-",
      className: "bg-ek-raised text-ek-faint border-ek-border",
    };
  }
  return {
    label: norm.charAt(0) + norm.slice(1).toLowerCase(),
    className: "bg-ek-raised text-ek-muted border-ek-border",
  };
}

const ITENS_POR_PAGINA = 100;

const LABELS_STATUS_PAGAMENTO: Record<FiltroStatusPagamento, string> = {
  nao_pagas: "Não pagas (pendentes)",
  faturadas_aberto: "Faturadas em aberto",
  pagas: "Pagas (quitadas)",
  parciais: "Parciais",
  todas: "Todas",
};

export default function RelatoriosPage() {
  const repo = useMemo(() => new RelatorioRepository(), []);

  // Aba ativa ("os" = Recebimentos de Clientes | "empreitadas" = Pagamentos a Fornecedores)
  const [abaAtiva, setAbaAtiva] = useState<AbaRelatorio>("os");
  const isOS = abaAtiva === "os";

  // Datas padrão: mês atual
  const hoje = useMemo(() => new Date(), []);
  const hojeIso = useMemo(() => formatarDataIso(hoje), [hoje]);
  const [dataInicio, setDataInicio] = useState<string>(() => getPrimeiroDiaMes(hoje));
  const [dataFim, setDataFim] = useState<string>(() => getUltimoDiaMes(hoje));
  const [clienteId, setClienteId] = useState<number>(0);
  const [fornecedorId, setFornecedorId] = useState<number>(0);
  const [coordenador, setCoordenador] = useState<string>("");
  const [statusPagamento, setStatusPagamento] = useState<FiltroStatusPagamento>("nao_pagas");
  const [filtroTexto, setFiltroTexto] = useState<string>("");

  // Listas de apoio
  const [listaClientes, setListaClientes] = useState<{ CODIGO: number; NOME: string }[]>([]);
  const [listaFornecedores, setListaFornecedores] = useState<{ CODIGO: number; NOME: string }[]>([]);
  const [listaCoordenadores, setListaCoordenadores] = useState<string[]>([]);

  // Dados do relatório
  const [dados, setDados] = useState<ItemRelatorioEmpreitada[]>([]);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [paginaAtual, setPaginaAtual] = useState<number>(1);
  const [preparandoImpressao, setPreparandoImpressao] = useState<boolean>(false);
  const reqIdRef = useRef(0);

  const [tooltipServicos, setTooltipServicos] = useState<{
    itens: EmpreitadasServicosModel[];
    left: number;
    top?: number;
    bottom?: number;
  } | null>(null);

  useEffect(() => {
    if (!tooltipServicos) return;
    const limparTooltip = () => setTooltipServicos(null);
    window.addEventListener("scroll", limparTooltip, true);
    return () => window.removeEventListener("scroll", limparTooltip, true);
  }, [tooltipServicos]);

  const handleAbrirTooltipServicos = (
    e: React.MouseEvent<HTMLDivElement>,
    itens: EmpreitadasServicosModel[]
  ) => {
    const el = e.currentTarget;
    const isTruncado = el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1;
    if (!isTruncado && itens.length <= 1) return;

    const rect = el.getBoundingClientRect();
    const cardWidth = 360;
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - cardWidth - 12));
    const espacoAbaixo = window.innerHeight - rect.bottom;

    setTooltipServicos({
      itens,
      left,
      top: espacoAbaixo > 180 ? rect.bottom + 6 : undefined,
      bottom: espacoAbaixo <= 180 ? window.innerHeight - rect.top + 6 : undefined,
    });
  };

  // Ref de impressão
  const printRef = useRef<HTMLDivElement>(null);

  const periodoStr = useMemo(() => {
    if (dataInicio && dataFim) {
      return `${formatarDataBr(dataInicio)} até ${formatarDataBr(dataFim)}`;
    }
    if (dataInicio) return `A partir de ${formatarDataBr(dataInicio)}`;
    if (dataFim) return `Até ${formatarDataBr(dataFim)}`;
    return "Todo o Histórico";
  }, [dataInicio, dataFim]);

  const clienteSelecionadoNome = useMemo(() => {
    if (!clienteId) return undefined;
    const c = listaClientes.find((item) => item.CODIGO === Number(clienteId));
    return c ? c.NOME : undefined;
  }, [clienteId, listaClientes]);

  const fornecedorSelecionadoNome = useMemo(() => {
    if (!fornecedorId) return undefined;
    const f = listaFornecedores.find((item) => item.CODIGO === Number(fornecedorId));
    return f ? f.NOME : undefined;
  }, [fornecedorId, listaFornecedores]);

  // Hook de Impressão nativa do navegador
  const handlePrint = useReactToPrint({
    content: () => printRef.current,
    documentTitle: `Relatorio_${isOS ? "OS" : "Empreitadas"}_Ekipe_${dataInicio || "inicio"}_${dataFim || "fim"}`,
    onAfterPrint: () => setPreparandoImpressao(false),
    onPrintError: (_errorLocation, error) => {
      console.error("Erro ao imprimir relatório:", error);
      setPreparandoImpressao(false);
      toastMixin.fire({
        icon: "error",
        title: "Erro ao preparar impressão",
        text: "Não foi possível abrir a janela de impressão.",
      });
    },
    pageStyle: `
      @page {
        size: A4 landscape;
        margin: 10mm 12mm;
      }
      @media print {
        body {
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
        table {
          border-collapse: collapse;
          width: 100%;
        }
        thead {
          display: table-header-group;
        }
        tfoot {
          display: table-row-group;
        }
        tr {
          break-inside: avoid;
          page-break-inside: avoid;
        }
      }
    `,
  });

  const handlePrintRef = useRef(handlePrint);
  handlePrintRef.current = handlePrint;

  useEffect(() => {
    if (!preparandoImpressao) return;
    let raf1 = 0;
    let raf2 = 0;
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        if (printRef.current) {
          handlePrintRef.current();
        } else {
          setPreparandoImpressao(false);
        }
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [preparandoImpressao]);

  const trocarAba = (novaAba: AbaRelatorio) => {
    if (novaAba === abaAtiva) return;
    setAbaAtiva(novaAba);
    setClienteId(0);
    setFornecedorId(0);
    setCoordenador("");
    setFiltroTexto("");
    setStatusPagamento("nao_pagas");
    setPaginaAtual(1);
    setPreparandoImpressao(false);
    setTooltipServicos(null);
  };

  // Carrega opções de clientes e coordenadores/fornecedores ao montar ou trocar de aba
  useEffect(() => {
    let cancelado = false;
    async function carregarFiltros() {
      try {
        if (abaAtiva === "os") {
          const [clientes, coords] = await Promise.all([
            repo.getClientesParaRelatorio("os"),
            repo.getCoordenadoresParaRelatorio("os"),
          ]);
          if (cancelado) return;
          setListaClientes(clientes);
          setListaCoordenadores(coords);
        } else {
          const [clientes, fornecedores] = await Promise.all([
            repo.getClientesParaRelatorio("empreitadas"),
            repo.getFornecedoresParaRelatorio(),
          ]);
          if (cancelado) return;
          setListaClientes(clientes);
          setListaFornecedores(fornecedores);
        }
      } catch (err) {
        console.error("Erro ao carregar listas de filtros:", err);
      }
    }
    carregarFiltros();
    return () => {
      cancelado = true;
    };
  }, [repo, abaAtiva]);

  // Função principal de busca de dados
  const buscarDados = useCallback(async () => {
    const reqId = ++reqIdRef.current;
    setCarregando(true);
    try {
      const filtros: FiltroRelatorioParams = {
        dataInicio: dataInicio || undefined,
        dataFim: dataFim || undefined,
        clienteId: clienteId > 0 ? Number(clienteId) : undefined,
        fornecedorId: abaAtiva === "empreitadas" && fornecedorId > 0 ? Number(fornecedorId) : undefined,
        coordenador: abaAtiva === "os" && coordenador ? coordenador : undefined,
      };

      const resultado =
        abaAtiva === "os"
          ? await repo.getRelatorioOS(filtros)
          : await repo.getRelatorioEmpreitadas(filtros);

      if (reqId !== reqIdRef.current) return;
      setDados(resultado);
    } catch (err: any) {
      if (reqId !== reqIdRef.current) return;
      console.error("Erro ao carregar relatório:", err);
      toastMixin.fire({
        icon: "error",
        title: "Erro ao consultar dados",
        text: err?.message || "Ocorreu um erro ao buscar o relatório.",
      });
    } finally {
      if (reqId === reqIdRef.current) {
        setCarregando(false);
      }
    }
  }, [repo, abaAtiva, dataInicio, dataFim, clienteId, fornecedorId, coordenador]);

  // Executa a busca ao inicializar e quando filtros mudam
  useEffect(() => {
    buscarDados();
  }, [buscarDados]);

  // Filtros rápidos de data
  const aplicarPresetData = (tipo: "esteMes" | "mesAnterior" | "ultimos30" | "anoAtual" | "todos") => {
    const ref = new Date();
    if (tipo === "esteMes") {
      setDataInicio(getPrimeiroDiaMes(ref));
      setDataFim(getUltimoDiaMes(ref));
    } else if (tipo === "mesAnterior") {
      const mesPassado = new Date(ref.getFullYear(), ref.getMonth() - 1, 1);
      setDataInicio(getPrimeiroDiaMes(mesPassado));
      setDataFim(getUltimoDiaMes(mesPassado));
    } else if (tipo === "ultimos30") {
      const trintaDiasAtras = new Date();
      trintaDiasAtras.setDate(ref.getDate() - 30);
      setDataInicio(formatarDataIso(trintaDiasAtras));
      setDataFim(formatarDataIso(ref));
    } else if (tipo === "anoAtual") {
      setDataInicio(`${ref.getFullYear()}-01-01`);
      setDataFim(`${ref.getFullYear()}-12-31`);
    } else if (tipo === "todos") {
      setDataInicio("");
      setDataFim("");
    }
  };

  // Filtragem local por status de pagamento e texto
  const dadosFiltrados = useMemo(() => {
    const busca = filtroTexto.toLowerCase().trim();

    return dados.filter((item) => {
      const valorTotal = Number(item.EMP_VALOR || 0);
      const valorQuitado = Number(item.VALOR_RECEBIDO || 0);
      const estaPago = valorTotal > 0 && valorQuitado >= valorTotal - 0.005;
      const pagoParcial = valorQuitado > 0 && !estaPago;

      if (statusPagamento === "nao_pagas" && estaPago) return false;
      if (statusPagamento === "faturadas_aberto") {
        const temFatura = isOS ? Number(item.ORD_FAT || 0) > 0 : Number(item.EMP_FAT || 0) > 0;
        if (estaPago || !temFatura) return false;
      }
      if (statusPagamento === "pagas" && !estaPago) return false;
      if (statusPagamento === "parciais" && !pagoParcial) return false;

      if (!busca) return true;

      const empCod = String(item.EMP_CODIGO || "").toLowerCase();
      const protocolo = String(item.EMP_PROTOCOLO || "").toLowerCase();
      const nf = String(item.EMP_NFS || "").toLowerCase();
      const loja = String(item.EMP_LOJA || "").toLowerCase();
      const om = String(item.ORD_OM || "").toLowerCase();
      const pedido = String(item.EMP_PEDIDO || "").toLowerCase();
      const cliente = String(item.CLI_NOME || "").toLowerCase();
      const fornecedor = String(item.FOR_NOME || "").toLowerCase();
      const coord = String(item.EMP_COORDENADOR || "").toLowerCase();
      const os = String(item.EMP_ORD || "").toLowerCase();
      const estado = String(item.ORD_ESTADO || "").toLowerCase();
      const servicos = (item.ITENS || []).map((s) => s.DESCRICAO?.toLowerCase() || "").join(" ");

      return (
        empCod.includes(busca) ||
        protocolo.includes(busca) ||
        nf.includes(busca) ||
        loja.includes(busca) ||
        om.includes(busca) ||
        pedido.includes(busca) ||
        cliente.includes(busca) ||
        fornecedor.includes(busca) ||
        coord.includes(busca) ||
        os.includes(busca) ||
        estado.includes(busca) ||
        servicos.includes(busca)
      );
    });
  }, [dados, isOS, statusPagamento, filtroTexto]);

  // Paginação e cálculos consolidados
  useEffect(() => {
    setPaginaAtual(1);
  }, [dadosFiltrados]);

  const totalPaginas = Math.max(1, Math.ceil(dadosFiltrados.length / ITENS_POR_PAGINA));
  const paginaSegura = Math.min(paginaAtual, totalPaginas);
  const dadosPaginados = useMemo(() => {
    const inicio = (paginaSegura - 1) * ITENS_POR_PAGINA;
    return dadosFiltrados.slice(inicio, inicio + ITENS_POR_PAGINA);
  }, [dadosFiltrados, paginaSegura]);

  const totalAtendimentos = dadosFiltrados.length;
  const totalServicos = dadosFiltrados.reduce((acc, curr) => acc + (curr.ITENS?.length || 0), 0);
  const totalValorNf = dadosFiltrados.reduce((acc, curr) => acc + (curr.EMP_VALOR || 0), 0);
  const totalRecebido = dadosFiltrados.reduce((acc, curr) => acc + (curr.VALOR_RECEBIDO || 0), 0);
  const saldoPendente = dadosFiltrados.reduce(
    (acc, curr) => acc + Math.max(0, Number(curr.EMP_VALOR || 0) - Number(curr.VALOR_RECEBIDO || 0)),
    0
  );

  // Ações de Exportação
  const handleExportarExcel = () => {
    if (dadosFiltrados.length === 0) {
      toastMixin.fire({
        icon: "warning",
        title: "Nenhum registro para exportar",
      });
      return;
    }
    const prefixo = isOS ? "Relatorio_OS" : "Relatorio_Empreitadas";
    const nome = `${prefixo}_${dataInicio || "inicio"}_${dataFim || "fim"}`;
    exportarRelatorioParaExcel(dadosFiltrados, nome, abaAtiva);
    toastMixin.fire({
      icon: "success",
      title: "Planilha Excel exportada com sucesso!",
    });
  };

  const handleExportarCSV = () => {
    if (dadosFiltrados.length === 0) {
      toastMixin.fire({
        icon: "warning",
        title: "Nenhum registro para exportar",
      });
      return;
    }
    const prefixo = isOS ? "Relatorio_OS" : "Relatorio_Empreitadas";
    const nome = `${prefixo}_${dataInicio || "inicio"}_${dataFim || "fim"}`;
    exportarRelatorioParaCSV(dadosFiltrados, nome, abaAtiva);
    toastMixin.fire({
      icon: "success",
      title: "Arquivo CSV exportado com sucesso!",
    });
  };

  const handleSolicitarImpressao = () => {
    if (dadosFiltrados.length === 0) {
      toastMixin.fire({
        icon: "warning",
        title: "Nenhum registro filtrado para imprimir",
      });
      return;
    }
    setPreparandoImpressao(true);
  };

  const totalColunasTabela = 9;

  return (
    <div className="flex flex-col min-h-full shrink-0 bg-ek-surface p-4 sm:p-6 lg:p-8">
      {/* 1. TOPO: Título, Descrição e Botões de Exportação */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-ek-border">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-medium text-ek-muted mb-1">
            <span>Relatórios gerenciais</span>
            <ChevronRight className="w-3.5 h-3.5 text-ek-faint" />
            <span className="text-brand font-semibold">
              {isOS ? "Ordens de Serviço (Recebimentos)" : "Empreitadas (Pagamentos)"}
            </span>
          </div>
          <h1 className="text-[22px] font-bold text-ek-text tracking-[-0.02em] flex items-center gap-2.5">
            <span className="inline-block w-1 h-5 rounded-full bg-brand-gold shrink-0" aria-hidden="true" />
            <span>
              {isOS
                ? "Relatório de Ordens de Serviço"
                : "Relatório de Empreitadas"}
            </span>
          </h1>
          <p className="text-xs text-ek-muted mt-1 pl-3.5">
            {isOS
              ? "Visão consolidada por OS para controle de serviços, vencimentos e recebimentos de clientes"
              : "Controle de empreitadas vinculadas, notas fiscais, fornecedores e pagamentos pendentes"}
          </p>
        </div>

        {/* Botões de Ação / Exportação */}
        <div className="flex items-center flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportarExcel}
            disabled={carregando || dadosFiltrados.length === 0}
            className="h-9 px-3.5 rounded-[6px] border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-[13px] font-medium inline-flex items-center gap-2 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
            title="Baixar planilha formatada em Excel (.xlsx)"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Exportar Excel (.xlsx)</span>
          </button>

          <button
            type="button"
            onClick={handleExportarCSV}
            disabled={carregando || dadosFiltrados.length === 0}
            className="ek-btn-secondary disabled:opacity-45 disabled:cursor-not-allowed"
            title="Exportar arquivo CSV separado por ponto e vírgula"
          >
            <Download className="w-4 h-4 text-ek-muted" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={handleSolicitarImpressao}
            disabled={carregando || preparandoImpressao || dadosFiltrados.length === 0}
            className="ek-btn-primary disabled:opacity-45 disabled:cursor-not-allowed"
            title={
              isOS
                ? "Imprimir ou salvar em PDF apenas as OS filtradas"
                : "Imprimir ou salvar em PDF apenas as Empreitadas filtradas"
            }
          >
            <Printer className="w-4 h-4" />
            <span>
              {preparandoImpressao
                ? "Preparando..."
                : isOS
                ? "Imprimir OS / PDF"
                : "Imprimir Empreitadas / PDF"}
            </span>
          </button>
        </div>
      </div>

      {/* SELETOR DE ABAS */}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-b border-ek-border pb-3">
        <button
          type="button"
          onClick={() => trocarAba("os")}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-[6px] text-xs font-semibold border transition-colors ${
            isOS
              ? "bg-brand text-white border-brand shadow-sm"
              : "bg-ek-raised text-ek-muted border-ek-border hover:text-ek-text hover:bg-ek-active"
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Ordens de Serviço (Recebimentos)</span>
        </button>

        <button
          type="button"
          onClick={() => trocarAba("empreitadas")}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-[6px] text-xs font-semibold border transition-colors ${
            !isOS
              ? "bg-brand text-white border-brand shadow-sm"
              : "bg-ek-raised text-ek-muted border-ek-border hover:text-ek-text hover:bg-ek-active"
          }`}
        >
          <Briefcase className="w-4 h-4" />
          <span>Empreitadas (Pagamentos)</span>
        </button>
      </div>

      {/* 2. PAINEL DE FILTROS */}
      <div className="ek-card p-4 mt-4">
        <div className="flex flex-col gap-3">
          {/* Linha de Atalhos Rápidos de Período */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ek-rule pb-3">
            <span className="text-xs font-semibold text-ek-muted flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-brand" />
              Período rápido
            </span>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => aplicarPresetData("esteMes")}
                className="px-2.5 py-1 text-xs font-medium rounded-[6px] bg-ek-raised border border-ek-border hover:border-brand-border hover:bg-brand-soft text-ek-text hover:text-brand transition-colors"
              >
                Este mês
              </button>
              <button
                type="button"
                onClick={() => aplicarPresetData("mesAnterior")}
                className="px-2.5 py-1 text-xs font-medium rounded-[6px] bg-ek-raised border border-ek-border hover:border-brand-border hover:bg-brand-soft text-ek-text hover:text-brand transition-colors"
              >
                Mês anterior
              </button>
              <button
                type="button"
                onClick={() => aplicarPresetData("ultimos30")}
                className="px-2.5 py-1 text-xs font-medium rounded-[6px] bg-ek-raised border border-ek-border hover:border-brand-border hover:bg-brand-soft text-ek-text hover:text-brand transition-colors"
              >
                Últimos 30 dias
              </button>
              <button
                type="button"
                onClick={() => aplicarPresetData("anoAtual")}
                className="px-2.5 py-1 text-xs font-medium rounded-[6px] bg-ek-raised border border-ek-border hover:border-brand-border hover:bg-brand-soft text-ek-text hover:text-brand transition-colors"
              >
                Ano atual
              </button>
              <button
                type="button"
                onClick={() => aplicarPresetData("todos")}
                className="px-2.5 py-1 text-xs font-medium rounded-[6px] bg-ek-raised border border-ek-border hover:bg-ek-active text-ek-muted transition-colors"
              >
                Todo histórico
              </button>
            </div>
          </div>

          {/* Grid de Filtros */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            {/* Data Início */}
            <div>
              <label className="ek-label">Data início</label>
              <input
                type="date"
                value={dataInicio}
                onChange={(e) => setDataInicio(e.target.value)}
                className="ek-input text-xs tabular-nums"
              />
            </div>

            {/* Data Fim */}
            <div>
              <label className="ek-label">Data fim</label>
              <input
                type="date"
                value={dataFim}
                onChange={(e) => setDataFim(e.target.value)}
                className="ek-input text-xs tabular-nums"
              />
            </div>

            {/* Filtro por Status de Pagamento */}
            <div>
              <label className="ek-label flex items-center gap-1">
                <Filter className="w-3.5 h-3.5 text-ek-faint" />
                Status de pagamento
              </label>
              <select
                value={statusPagamento}
                onChange={(e) => setStatusPagamento(e.target.value as FiltroStatusPagamento)}
                className="ek-select text-xs truncate"
              >
                <option value="nao_pagas">Não pagas (pendentes)</option>
                <option value="faturadas_aberto">Faturadas em aberto</option>
                <option value="pagas">Pagas (quitadas)</option>
                <option value="parciais">Parciais</option>
                <option value="todas">Todas</option>
              </select>
            </div>

            {/* Filtro por Cliente */}
            <div>
              <label className="ek-label flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5 text-ek-faint" />
                Cliente
              </label>
              <select
                value={clienteId}
                onChange={(e) => setClienteId(Number(e.target.value))}
                className="ek-select text-xs truncate"
              >
                <option value={0}>Todos os Clientes ({listaClientes.length})</option>
                {listaClientes.map((cli) => (
                  <option key={cli.CODIGO} value={cli.CODIGO}>
                    {cli.NOME}
                  </option>
                ))}
              </select>
            </div>

            {/* Filtro por Coordenador (OS) ou Fornecedor (Empreitadas) */}
            {isOS ? (
              <div>
                <label className="ek-label flex items-center gap-1">
                  <UserCheck className="w-3.5 h-3.5 text-ek-faint" />
                  Coordenador
                </label>
                <select
                  value={coordenador}
                  onChange={(e) => setCoordenador(e.target.value)}
                  className="ek-select text-xs truncate"
                >
                  <option value="">Todos os Coordenadores</option>
                  {listaCoordenadores.map((coord, i) => (
                    <option key={i} value={coord}>
                      {coord}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="ek-label flex items-center gap-1">
                  <Briefcase className="w-3.5 h-3.5 text-ek-faint" />
                  Fornecedor
                </label>
                <select
                  value={fornecedorId}
                  onChange={(e) => setFornecedorId(Number(e.target.value))}
                  className="ek-select text-xs truncate"
                >
                  <option value={0}>Todos os Fornecedores ({listaFornecedores.length})</option>
                  {listaFornecedores.map((forn) => (
                    <option key={forn.CODIGO} value={forn.CODIGO}>
                      {forn.NOME}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Botão de Atualizar Consulta */}
            <div>
              <button
                type="button"
                onClick={buscarDados}
                disabled={carregando}
                className="ek-btn-primary w-full justify-center text-xs disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${carregando ? "animate-spin" : ""}`} />
                <span>{carregando ? "Carregando..." : "Atualizar filtros"}</span>
              </button>
            </div>
          </div>

          {/* Linha de Busca Instantânea */}
          <div className="pt-2.5 border-t border-ek-rule flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-ek-faint absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={filtroTexto}
                onChange={(e) => setFiltroTexto(e.target.value)}
                placeholder={
                  isOS
                    ? "Busca rápida por OS, NF, OM, Pedido, Serviço, Coordenador, Cliente..."
                    : "Busca rápida por Protocolo, NF, OM, Pedido, Loja, Fornecedor, Serviço, Coordenador..."
                }
                className="ek-input pl-9 pr-8 text-xs"
              />
              {filtroTexto && (
                <button
                  type="button"
                  onClick={() => setFiltroTexto("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ek-faint hover:text-ek-text"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {(filtroTexto || statusPagamento !== "todas") && (
              <span className="text-xs text-ek-muted shrink-0 tabular-nums">
                Mostrando <b>{dadosFiltrados.length}</b> de <b>{dados.length}</b>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 3. FAIXA DE RESUMO CONSOLIDADO */}
      <div className="ek-card mt-4 grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-ek-border">
        <div className="px-4 py-3.5 flex items-center justify-between gap-2">
          <div>
            <span className="text-xs font-medium text-ek-muted block">
              {isOS ? "Ordens de Serviço" : "Empreitadas"}
            </span>
            <span className="text-xl font-bold text-ek-text tabular-nums">{totalAtendimentos}</span>
          </div>
          <Layers className="w-4 h-4 text-brand shrink-0" />
        </div>

        <div className="px-4 py-3.5 flex items-center justify-between gap-2">
          <div>
            <span className="text-xs font-medium text-ek-muted block">Qtd serviços</span>
            <span className="text-xl font-bold text-ek-text tabular-nums">{totalServicos}</span>
          </div>
          <Filter className="w-4 h-4 text-ek-muted shrink-0" />
        </div>

        <div className="px-4 py-3.5 flex items-center justify-between gap-2">
          <div>
            <span className="text-xs font-medium text-ek-muted block">
              {isOS ? "Total faturado" : "Total empreitadas"}
            </span>
            <span className="text-lg font-bold text-ek-text tabular-nums">{mascaraMoeda(totalValorNf)}</span>
          </div>
          <DollarSign className="w-4 h-4 text-ek-muted shrink-0" />
        </div>

        <div className="px-4 py-3.5 flex items-center justify-between gap-2">
          <div>
            <span className="text-xs font-medium text-ek-muted block">
              {isOS ? "Total recebido" : "Total pago"}
            </span>
            <span className="text-lg font-bold text-emerald-700 tabular-nums">{mascaraMoeda(totalRecebido)}</span>
          </div>
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
        </div>

        <div className="px-4 py-3.5 flex items-center justify-between gap-2 col-span-2 lg:col-span-1">
          <div>
            <span className="text-xs font-medium text-ek-muted block">
              {isOS ? "Saldo a receber" : "Saldo a pagar"}
            </span>
            <span className={`text-lg font-bold tabular-nums ${saldoPendente > 0 ? "text-brand-goldInk" : "text-ek-text"}`}>
              {mascaraMoeda(saldoPendente)}
            </span>
          </div>
          <Clock className="w-4 h-4 text-ek-faint shrink-0" />
        </div>
      </div>

      {/* 4. TABELA DE REGISTROS */}
      <div className="ek-card overflow-hidden mt-4 mb-6 flex flex-col h-[68vh] min-h-[460px] shrink-0">
        <div className="px-4 py-3 bg-ek-raised border-b border-ek-border flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-ek-text">
              {isOS ? "Ordens encontradas" : "Empreitadas encontradas"}
            </span>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-[6px] bg-brand-soft text-brand border border-brand-border tabular-nums">
              {dadosFiltrados.length}
            </span>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <button
              type="button"
              onClick={handleSolicitarImpressao}
              disabled={carregando || preparandoImpressao || dadosFiltrados.length === 0}
              className="h-7 px-2.5 rounded-[6px] border border-brand-border bg-brand-soft text-brand hover:bg-brand hover:text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
              title={`Imprimir ${dadosFiltrados.length} registro(s) filtrado(s) (${isOS ? "Ordens de Serviço" : "Empreitadas"})`}
            >
              <Printer className="w-3.5 h-3.5" />
              <span>
                {preparandoImpressao
                  ? "Preparando..."
                  : isOS
                  ? "Imprimir OS filtradas"
                  : "Imprimir Empreitadas filtradas"}
              </span>
            </button>

            {totalPaginas > 1 && (
              <div className="flex items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setPaginaAtual((p) => Math.max(1, p - 1))}
                  disabled={paginaSegura <= 1}
                  className="px-2 py-1 rounded-[6px] border border-ek-border bg-white text-ek-text hover:bg-ek-active disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                >
                  Anterior
                </button>
                <span className="text-ek-muted font-medium tabular-nums px-1">
                  Página <b className="text-ek-text">{paginaSegura}</b> de <b className="text-ek-text">{totalPaginas}</b>
                </span>
                <button
                  type="button"
                  onClick={() => setPaginaAtual((p) => Math.min(totalPaginas, p + 1))}
                  disabled={paginaSegura >= totalPaginas}
                  className="px-2 py-1 rounded-[6px] border border-ek-border bg-white text-ek-text hover:bg-ek-active disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                >
                  Próxima
                </button>
              </div>
            )}

            <span className="text-xs text-ek-muted font-medium hidden sm:inline tabular-nums">
              Período: <b className="text-ek-text">{periodoStr}</b>
            </span>
          </div>
        </div>

        <div className="overflow-auto flex-1 min-h-0">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 z-10">
              <tr className="bg-ek-raised text-ek-muted font-semibold text-xs border-b border-ek-border shadow-[0_1px_0_0_var(--ek-border)]">
                <th className="py-2.5 px-3 whitespace-nowrap">OS</th>
                <th className="py-2.5 px-3">{isOS ? "Cliente" : "Fornecedor"}</th>
                <th className="py-2.5 px-3 min-w-[240px]">Serviço(s)</th>
                <th className="py-2.5 px-3 text-center whitespace-nowrap">Status</th>
                <th className="py-2.5 px-3 whitespace-nowrap">NF / Ref.</th>
                <th className="py-2.5 px-3 text-center whitespace-nowrap">Vencimento</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">{isOS ? "Valor total" : "Valor"}</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">{isOS ? "Recebido" : "Pago"}</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">{isOS ? "A receber" : "A pagar"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ek-rule">
              {carregando ? (
                <tr>
                  <td colSpan={totalColunasTabela} className="py-12 text-center text-ek-muted">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <div className="animate-spin rounded-full h-7 w-7 border-2 border-ek-border border-t-brand" />
                      <span className="text-xs font-medium">Buscando dados no servidor...</span>
                    </div>
                  </td>
                </tr>
              ) : dadosFiltrados.length === 0 ? (
                <tr>
                  <td colSpan={totalColunasTabela} className="py-12 text-center text-ek-muted">
                    <div className="flex flex-col items-center justify-center gap-1">
                      <FileSpreadsheet className="w-9 h-9 text-ek-faint mb-1" />
                      <span className="text-sm font-semibold text-ek-text">
                        Nenhum registro encontrado
                      </span>
                      <span className="text-xs text-ek-muted">
                        Tente ajustar o status de pagamento, período, filtro ou termos de busca.
                      </span>
                    </div>
                  </td>
                </tr>
              ) : (
                dadosPaginados.map((item, index) => {
                  const numeroLinha = (paginaSegura - 1) * ITENS_POR_PAGINA + index + 1;
                  const valorNf = Number(item.EMP_VALOR || 0);
                  const valorRec = Number(item.VALOR_RECEBIDO || 0);
                  const estaPago = valorNf > 0 && valorRec >= valorNf - 0.005;
                  const pagoParcial = valorRec > 0 && !estaPago;
                  const saldoLinha = Math.max(0, valorNf - valorRec);
                  const estaFaturada = isOS
                    ? Number(item.ORD_FAT || 0) > 0
                    : Number(item.EMP_FAT || 0) > 0;
                  const vencimentoIso = paraDataIso(item.DATA_VENCIMENTO);
                  const estaVencida = Boolean(vencimentoIso && !estaPago && vencimentoIso < hojeIso);
                  const statusOsInfo = formatarStatusOS(item.ORD_ESTADO);

                  const refs: string[] = [];
                  if (item.EMP_NFS) refs.push(`NF ${item.EMP_NFS}`);
                  if (!isOS && item.EMP_PROTOCOLO) refs.push(`Prot. ${item.EMP_PROTOCOLO}`);
                  if (!isOS && item.EMP_LOJA) refs.push(`Loja ${item.EMP_LOJA}`);
                  if (item.ORD_OM) refs.push(`OM ${item.ORD_OM}`);
                  if (item.EMP_PEDIDO) refs.push(`Ped. ${item.EMP_PEDIDO}`);

                  return (
                    <tr
                      key={`${abaAtiva}_${item.EMP_CODIGO}_${numeroLinha}`}
                      className="hover:bg-ek-raised/70 transition-colors"
                    >
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-0.5">
                          <Link
                            href={`/home/orcamentos?ordem=${item.EMP_ORD}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-ek-raised border border-ek-border hover:border-brand-border hover:bg-brand-soft text-ek-text hover:text-brand font-medium text-xs transition-colors tabular-nums"
                            title={`Abrir OS Nº ${item.EMP_ORD} em nova aba`}
                          >
                            <span>OS #{item.EMP_ORD}</span>
                            <ExternalLink className="w-3 h-3" />
                          </Link>
                          {!isOS && (
                            <span className="text-[10px] text-ek-faint font-mono pl-1 tabular-nums">
                              Emp. #{item.EMP_CODIGO}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 max-w-[220px]">
                        {isOS ? (
                          <>
                            <div className="text-ek-text font-medium truncate" title={item.CLI_NOME || ""}>
                              {item.CLI_NOME || "-"}
                            </div>
                            {item.EMP_COORDENADOR && (
                              <div
                                className="text-[11px] text-ek-muted truncate"
                                title={`Coordenador: ${item.EMP_COORDENADOR}`}
                              >
                                Coord.: {item.EMP_COORDENADOR}
                              </div>
                            )}
                          </>
                        ) : (
                          <>
                            <div className="text-ek-text font-medium truncate" title={item.FOR_NOME || ""}>
                              {item.FOR_NOME || "-"}
                            </div>
                            {item.CLI_NOME && (
                              <div className="text-[11px] text-ek-muted truncate" title={`Cliente: ${item.CLI_NOME}`}>
                                Cli.: {item.CLI_NOME}
                              </div>
                            )}
                            {item.EMP_COORDENADOR && (
                              <div
                                className="text-[10px] text-ek-faint truncate"
                                title={`Coordenador: ${item.EMP_COORDENADOR}`}
                              >
                                Coord.: {item.EMP_COORDENADOR}
                              </div>
                            )}
                          </>
                        )}
                      </td>

                      <td className="py-2.5 px-3 max-w-[320px]">
                        {!item.ITENS || item.ITENS.length === 0 ? (
                          <span className="text-ek-faint">Sem serviços discriminados</span>
                        ) : (
                          <div
                            className="line-clamp-2 leading-snug text-ek-text cursor-default"
                            onMouseEnter={(e) => handleAbrirTooltipServicos(e, item.ITENS!)}
                            onMouseLeave={() => setTooltipServicos(null)}
                          >
                            {item.ITENS.map((s, sIdx) => (
                              <span key={sIdx}>
                                {sIdx > 0 && <span className="text-brand font-bold mx-1">•</span>}
                                <span className="font-medium text-ek-text">{s.DESCRICAO}</span>
                                {s.ES_QUANTIDADE ? (
                                  <span className="text-[11px] text-ek-muted font-medium ml-1 tabular-nums">
                                    ({s.ES_QUANTIDADE} {s.ES_UNIDADE || "UN"})
                                  </span>
                                ) : null}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        {isOS ? (
                          <div className="flex flex-col items-center gap-0.5">
                            <span
                              className={`px-2 py-0.5 rounded-[6px] border text-[11px] font-medium ${statusOsInfo.className}`}
                            >
                              {statusOsInfo.label}
                            </span>
                            <span
                              className={`text-[10px] ${
                                estaFaturada ? "font-semibold text-brand" : "text-ek-faint"
                              }`}
                            >
                              {estaFaturada ? "Faturada" : "Sem fatura"}
                            </span>
                          </div>
                        ) : (
                          <div className="flex flex-col items-center gap-0.5">
                            <span
                              className={`px-2 py-0.5 rounded-[6px] border text-[11px] font-medium ${
                                estaFaturada
                                  ? "bg-brand-soft text-brand border-brand-border"
                                  : "bg-ek-raised text-ek-faint border-ek-border"
                              }`}
                            >
                              {estaFaturada ? "Faturada" : "Sem fatura"}
                            </span>
                            {statusOsInfo.label !== "-" && (
                              <span className="text-[10px] text-ek-muted">
                                OS: {statusOsInfo.label}
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 font-mono text-[11px] text-ek-muted whitespace-nowrap tabular-nums">
                        {refs.length > 0 ? (
                          <div className="flex flex-col gap-0.5">
                            {refs.map((r, rIdx) => (
                              <span key={rIdx}>{r}</span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-ek-faint">-</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-center whitespace-nowrap tabular-nums">
                        {item.DATA_VENCIMENTO ? (
                          <div className="flex flex-col items-center gap-0.5">
                            <span className={estaVencida ? "font-semibold text-red-700" : "text-ek-text"}>
                              {formatarDataBr(item.DATA_VENCIMENTO)}
                            </span>
                            {estaVencida && (
                              <span className="text-[10px] font-semibold text-red-700 bg-red-50 border border-red-200 px-1.5 py-0.5 rounded-[4px]">
                                Vencida
                              </span>
                            )}
                            {!isOS && item.EMP_DATA_EMISSAO && (
                              <span className="text-[10px] text-ek-faint">
                                Em.: {formatarDataBr(item.EMP_DATA_EMISSAO)}
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="flex flex-col items-center">
                            <span className="text-ek-faint">-</span>
                            {isOS ? (
                              item.EMP_DATA_EMISSAO && (
                                <span className="text-[10px] text-ek-faint">
                                  Ab.: {formatarDataBr(item.EMP_DATA_EMISSAO)}
                                </span>
                              )
                            ) : item.EMP_DATA_EMISSAO ? (
                              <span className="text-[10px] text-ek-faint">
                                Em.: {formatarDataBr(item.EMP_DATA_EMISSAO)}
                              </span>
                            ) : item.ORD_DATA ? (
                              <span className="text-[10px] text-ek-faint">
                                Ab.: {formatarDataBr(item.ORD_DATA)}
                              </span>
                            ) : null}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-right font-semibold text-ek-text tabular-nums whitespace-nowrap">
                        {mascaraMoeda(valorNf)}
                      </td>

                      <td className="py-2.5 px-3 text-right">
                        <div className="flex flex-col items-end">
                          <span
                            className={`font-semibold tabular-nums ${
                              estaPago
                                ? "text-emerald-700"
                                : pagoParcial
                                ? "text-brand-goldInk"
                                : "text-ek-muted"
                            }`}
                          >
                            {mascaraMoeda(valorRec)}
                          </span>
                          {estaPago ? (
                            <span className="text-[11px] font-medium text-emerald-700">
                              Pago
                            </span>
                          ) : pagoParcial ? (
                            <span className="text-[11px] font-medium text-brand-goldInk">
                              Parcial
                            </span>
                          ) : null}
                        </div>
                      </td>

                      <td
                        className={`py-2.5 px-3 text-right font-semibold tabular-nums whitespace-nowrap ${
                          saldoLinha > 0.005 ? "text-brand-goldInk" : "text-ek-faint"
                        }`}
                      >
                        {mascaraMoeda(saldoLinha)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>

            {dadosFiltrados.length > 0 && (
              <tfoot className="sticky bottom-0 z-10">
                <tr className="bg-ek-raised font-semibold border-t border-ek-border shadow-[0_-1px_0_0_var(--ek-border)] text-ek-text">
                  <td colSpan={2} className="py-3 px-3 text-xs text-ek-muted">
                    Totais consolidados ({dadosFiltrados.length} {isOS ? "OS" : "empreitadas"})
                  </td>
                  <td className="py-3 px-3 text-ek-muted font-medium text-xs tabular-nums">
                    {totalServicos} serviços
                  </td>
                  <td colSpan={3} className="py-3 px-3"></td>
                  <td className="py-3 px-3 text-right text-sm font-bold tabular-nums whitespace-nowrap">
                    {mascaraMoeda(totalValorNf)}
                  </td>
                  <td className="py-3 px-3 text-right text-sm font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                    {mascaraMoeda(totalRecebido)}
                  </td>
                  <td className="py-3 px-3 text-right text-sm font-bold text-brand-goldInk tabular-nums whitespace-nowrap">
                    {mascaraMoeda(saldoPendente)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* 5. ELEMENTO OCULTO PARA IMPRESSÃO NATIVA / PDF (montado sob demanda) */}
      {preparandoImpressao && (
        <div className="hidden">
          <PrintRelatorioEmpreitadas
            ref={printRef}
            dados={dadosFiltrados}
            periodoStr={periodoStr}
            statusPagamentoLabel={LABELS_STATUS_PAGAMENTO[statusPagamento]}
            filtroTexto={filtroTexto.trim() || undefined}
            clienteNome={clienteSelecionadoNome}
            fornecedorNome={!isOS ? fornecedorSelecionadoNome : undefined}
            coordenadorNome={isOS ? coordenador || undefined : undefined}
            tipo={abaAtiva}
          />
        </div>
      )}

      {tooltipServicos && (
        <div
          className="fixed z-50 pointer-events-none w-[360px] max-w-[calc(100vw-24px)] bg-white border border-ek-border rounded-[8px] shadow-xl p-3 text-xs"
          style={{
            left: tooltipServicos.left,
            top: tooltipServicos.top,
            bottom: tooltipServicos.bottom,
          }}
        >
          <div className="text-[11px] font-semibold text-ek-muted border-b border-ek-rule pb-1.5 mb-2">
            Serviços ({tooltipServicos.itens.length})
          </div>
          <ul className="space-y-1.5">
            {tooltipServicos.itens.map((s, sIdx) => (
              <li key={sIdx} className="flex items-start gap-1.5 leading-snug">
                {tooltipServicos.itens.length > 1 && (
                  <span className="text-brand font-bold shrink-0">•</span>
                )}
                <span className="whitespace-pre-wrap break-words font-medium text-ek-text">
                  {s.DESCRICAO}
                  {s.ES_QUANTIDADE ? (
                    <span className="text-[11px] text-ek-muted font-medium ml-1 tabular-nums">
                      ({s.ES_QUANTIDADE} {s.ES_UNIDADE || "UN"})
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
