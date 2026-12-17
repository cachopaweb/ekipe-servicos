import * as XLSX from "xlsx";
import { AbaRelatorio, ItemRelatorioEmpreitada } from "../models/relatorio_model";

function formatarServicosExcel(item: ItemRelatorioEmpreitada): string {
  if (!item.ITENS || item.ITENS.length === 0) return "";
  if (item.ITENS.length === 1) {
    const s = item.ITENS[0];
    const qtd = s.ES_QUANTIDADE ? ` (${s.ES_QUANTIDADE} ${s.ES_UNIDADE || "UN"})` : "";
    return `${s.DESCRICAO || ""}${qtd}`.trim();
  }
  return item.ITENS.map((s, idx) => {
    const qtd = s.ES_QUANTIDADE ? ` (${s.ES_QUANTIDADE} ${s.ES_UNIDADE || "UN"})` : "";
    return `${idx + 1}. ${s.DESCRICAO || ""}${qtd}`;
  }).join("\n");
}

function formatarData(dataStr?: string): string {
  if (!dataStr) return "";
  if (dataStr.includes("/")) return dataStr;
  const parts = dataStr.split("-");
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dataStr;
}

export function exportarRelatorioParaExcel(
  dados: ItemRelatorioEmpreitada[],
  nomeArquivo = "Relatorio_Empreitadas",
  tipo: AbaRelatorio = "os"
) {
  const isOS = tipo === "os";

  const linhas = dados.map((item) => {
    const valorTotal = Number(item.EMP_VALOR || 0);
    const valorQuitado = Number(item.VALOR_RECEBIDO || 0);
    const aReceber = Math.max(0, valorTotal - valorQuitado);

    return isOS
      ? {
          "OS Nº": item.EMP_ORD || "",
          "CLIENTE": item.CLI_NOME || "",
          "SERVIÇO": formatarServicosExcel(item),
          "STATUS OS": item.ORD_ESTADO || "",
          "FATURADA": Number(item.ORD_FAT || 0) > 0 ? "Sim" : "Não",
          "NOTA FISCAL": item.EMP_NFS || "",
          "OM": item.ORD_OM || "",
          "PEDIDO DE COMPRAS": item.EMP_PEDIDO || "",
          "DATA ABERTURA": formatarData(item.EMP_DATA_EMISSAO),
          "DATA VENCIMENTO": formatarData(item.DATA_VENCIMENTO),
          "VALOR TOTAL (R$)": valorTotal,
          "RECEBIDO (R$)": valorQuitado,
          "A RECEBER (R$)": aReceber,
          "COORDENADOR": item.EMP_COORDENADOR || "",
        }
      : {
          "EMP Nº": item.EMP_CODIGO || "",
          "OS Nº": item.EMP_ORD || "",
          "FORNECEDOR": item.FOR_NOME || "",
          "CLIENTE": item.CLI_NOME || "",
          "SERVIÇO": formatarServicosExcel(item),
          "FATURADA": Number(item.EMP_FAT || 0) > 0 ? "Sim" : "Não",
          "NOTA FISCAL": item.EMP_NFS || "",
          "PROTOCOLO": item.EMP_PROTOCOLO || "",
          "LOJA": item.EMP_LOJA || "",
          "OM": item.ORD_OM || "",
          "PEDIDO DE COMPRAS": item.EMP_PEDIDO || "",
          "DATA EMISSÃO": formatarData(item.EMP_DATA_EMISSAO),
          "DATA VENCIMENTO": formatarData(item.DATA_VENCIMENTO),
          "VALOR (R$)": valorTotal,
          "PAGO (R$)": valorQuitado,
          "A PAGAR (R$)": aReceber,
          "COORDENADOR": item.EMP_COORDENADOR || "",
        };
  });

  const ws = XLSX.utils.json_to_sheet(linhas);

  ws["!cols"] = isOS
    ? [
        { wch: 10 }, // OS Nº
        { wch: 35 }, // CLIENTE
        { wch: 45 }, // SERVIÇO
        { wch: 14 }, // STATUS OS
        { wch: 10 }, // FATURADA
        { wch: 14 }, // NOTA FISCAL
        { wch: 14 }, // OM
        { wch: 20 }, // PEDIDO DE COMPRAS
        { wch: 14 }, // DATA ABERTURA
        { wch: 16 }, // DATA VENCIMENTO
        { wch: 18 }, // VALOR TOTAL
        { wch: 16 }, // RECEBIDO
        { wch: 16 }, // A RECEBER
        { wch: 22 }, // COORDENADOR
      ]
    : [
        { wch: 10 }, // EMP Nº
        { wch: 10 }, // OS Nº
        { wch: 30 }, // FORNECEDOR
        { wch: 35 }, // CLIENTE
        { wch: 45 }, // SERVIÇO
        { wch: 10 }, // FATURADA
        { wch: 14 }, // NOTA FISCAL
        { wch: 18 }, // PROTOCOLO
        { wch: 12 }, // LOJA
        { wch: 14 }, // OM
        { wch: 20 }, // PEDIDO DE COMPRAS
        { wch: 14 }, // DATA EMISSÃO
        { wch: 16 }, // DATA VENCIMENTO
        { wch: 16 }, // VALOR
        { wch: 16 }, // PAGO
        { wch: 16 }, // A PAGAR
        { wch: 20 }, // COORDENADOR
      ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, isOS ? "Ordens de Serviço" : "Empreitadas");

  XLSX.writeFile(wb, `${nomeArquivo}.xlsx`);
}

export function exportarRelatorioParaCSV(
  dados: ItemRelatorioEmpreitada[],
  nomeArquivo = "Relatorio_Empreitadas",
  tipo: AbaRelatorio = "os"
) {
  const isOS = tipo === "os";

  const cabecalhos = isOS
    ? [
        "OS Nº",
        "CLIENTE",
        "SERVIÇO",
        "STATUS OS",
        "FATURADA",
        "NOTA FISCAL",
        "OM",
        "PEDIDO DE COMPRAS",
        "DATA ABERTURA",
        "DATA VENCIMENTO",
        "VALOR TOTAL",
        "RECEBIDO",
        "A RECEBER",
        "COORDENADOR",
      ]
    : [
        "EMP Nº",
        "OS Nº",
        "FORNECEDOR",
        "CLIENTE",
        "SERVIÇO",
        "FATURADA",
        "NOTA FISCAL",
        "PROTOCOLO",
        "LOJA",
        "OM",
        "PEDIDO DE COMPRAS",
        "DATA EMISSÃO",
        "DATA VENCIMENTO",
        "VALOR",
        "PAGO",
        "A PAGAR",
        "COORDENADOR",
      ];

  const linhasCsv = dados.map((item) => {
    const servicos = formatarServicosExcel(item).replace(/"/g, '""');
    const valorNum = Number(item.EMP_VALOR || 0);
    const quitadoNum = Number(item.VALOR_RECEBIDO || 0);
    const valorTotal = valorNum.toFixed(2).replace(".", ",");
    const valorQuitado = quitadoNum.toFixed(2).replace(".", ",");
    const aReceber = Math.max(0, valorNum - quitadoNum).toFixed(2).replace(".", ",");

    if (isOS) {
      return [
        `"${item.EMP_ORD || ""}"`,
        `"${item.CLI_NOME || ""}"`,
        `"${servicos}"`,
        `"${item.ORD_ESTADO || ""}"`,
        `"${Number(item.ORD_FAT || 0) > 0 ? "Sim" : "Não"}"`,
        `"${item.EMP_NFS || ""}"`,
        `"${item.ORD_OM || ""}"`,
        `"${item.EMP_PEDIDO || ""}"`,
        `"${formatarData(item.EMP_DATA_EMISSAO)}"`,
        `"${formatarData(item.DATA_VENCIMENTO)}"`,
        `"${valorTotal}"`,
        `"${valorQuitado}"`,
        `"${aReceber}"`,
        `"${item.EMP_COORDENADOR || ""}"`,
      ].join(";");
    }

    return [
      `"${item.EMP_CODIGO || ""}"`,
      `"${item.EMP_ORD || ""}"`,
      `"${item.FOR_NOME || ""}"`,
      `"${item.CLI_NOME || ""}"`,
      `"${servicos}"`,
      `"${Number(item.EMP_FAT || 0) > 0 ? "Sim" : "Não"}"`,
      `"${item.EMP_NFS || ""}"`,
      `"${item.EMP_PROTOCOLO || ""}"`,
      `"${item.EMP_LOJA || ""}"`,
      `"${item.ORD_OM || ""}"`,
      `"${item.EMP_PEDIDO || ""}"`,
      `"${formatarData(item.EMP_DATA_EMISSAO)}"`,
      `"${formatarData(item.DATA_VENCIMENTO)}"`,
      `"${valorTotal}"`,
      `"${valorQuitado}"`,
      `"${aReceber}"`,
      `"${item.EMP_COORDENADOR || ""}"`,
    ].join(";");
  });

  const conteudoCsv = "\uFEFF" + [cabecalhos.join(";"), ...linhasCsv].join("\r\n");
  const blob = new Blob([conteudoCsv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", `${nomeArquivo}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
