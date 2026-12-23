"use client";

import React, { forwardRef } from "react";
import Image from "next/image";
import logo from "../../../assets/logo.png";
import { AbaRelatorio, ItemRelatorioEmpreitada } from "@/app/models/relatorio_model";
import { mascaraMoeda } from "@/app/functions/utils";

interface PrintRelatorioEmpreitadasProps {
  dados: ItemRelatorioEmpreitada[];
  periodoStr: string;
  statusPagamentoLabel?: string;
  filtroTexto?: string;
  clienteNome?: string;
  fornecedorNome?: string;
  coordenadorNome?: string;
  tipo?: AbaRelatorio;
}

function formatarData(dataStr?: string): string {
  if (!dataStr) return "-";
  if (dataStr.includes("/")) return dataStr;
  const parts = dataStr.split("-");
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dataStr;
}

export const PrintRelatorioEmpreitadas = forwardRef<HTMLDivElement, PrintRelatorioEmpreitadasProps>(
  (
    {
      dados,
      periodoStr,
      statusPagamentoLabel,
      filtroTexto,
      clienteNome,
      fornecedorNome,
      coordenadorNome,
      tipo = "os",
    },
    ref
  ) => {
    const isOS = tipo === "os";
    const totalEmitido = dados.reduce((acc, curr) => acc + (curr.EMP_VALOR || 0), 0);
    const totalRecebido = dados.reduce((acc, curr) => acc + (curr.VALOR_RECEBIDO || 0), 0);
    const totalPendente = dados.reduce(
      (acc, curr) => acc + Math.max(0, Number(curr.EMP_VALOR || 0) - Number(curr.VALOR_RECEBIDO || 0)),
      0
    );
    const totalServicos = dados.reduce((acc, curr) => acc + (curr.ITENS?.length || 0), 0);

    return (
      <div ref={ref} className="w-full max-w-full bg-white text-black font-sans text-xs p-6 box-border">
        {/* Estilo CSS embutido para forçar impressão paisagem e margens simétricas */}
        <style dangerouslySetInnerHTML={{ __html: `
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
        `}} />

        {/* Cabeçalho da Empresa */}
        <div className="flex items-center justify-between border-b-2 border-black pb-3 mb-3">
          <div className="flex items-center gap-4">
            <Image src={logo} alt="Logo Ekipe Serviços" width={130} height={45} className="object-contain" priority />
            <div>
              <h1 className="text-base font-bold uppercase tracking-tight">EKIPE SERVIÇOS</h1>
              <p className="text-[10.5px] text-gray-700">CNPJ: 07.167.610/0001-23</p>
              <p className="text-[10.5px] text-gray-700 font-semibold">
                {isOS
                  ? "RELATÓRIO DE ORDENS DE SERVIÇO E RECEBIMENTOS"
                  : "RELATÓRIO DE EMPREITADAS E PAGAMENTOS"}
              </p>
            </div>
          </div>

          <div className="text-right text-[10.5px] space-y-0.5">
            <p>
              <span className="font-bold">Período:</span> {periodoStr}
            </p>
            {statusPagamentoLabel && (
              <p>
                <span className="font-bold">Status:</span> {statusPagamentoLabel}
              </p>
            )}
            {clienteNome && (
              <p>
                <span className="font-bold">Cliente:</span> {clienteNome}
              </p>
            )}
            {fornecedorNome && (
              <p>
                <span className="font-bold">Fornecedor:</span> {fornecedorNome}
              </p>
            )}
            {coordenadorNome && (
              <p>
                <span className="font-bold">Coordenador:</span> {coordenadorNome}
              </p>
            )}
            {filtroTexto && (
              <p>
                <span className="font-bold">Busca:</span> &ldquo;{filtroTexto}&rdquo;
              </p>
            )}
            <p className="text-gray-500 text-[10px]">
              Emitido em: {new Date().toLocaleDateString("pt-BR")} às{" "}
              {new Date().toLocaleTimeString("pt-BR")}
            </p>
          </div>
        </div>

        {/* Resumo Executivo */}
        <div className="grid grid-cols-5 gap-3 mb-3 p-2.5 bg-gray-50 border border-gray-300 rounded text-center">
          <div>
            <span className="text-[10px] uppercase text-gray-500 font-bold block">
              {isOS ? "Total OS" : "Total Empreitadas"}
            </span>
            <span className="text-sm font-bold">{dados.length}</span>
          </div>
          <div>
            <span className="text-[10px] uppercase text-gray-500 font-bold block">Total Serviços</span>
            <span className="text-sm font-bold">{totalServicos}</span>
          </div>
          <div>
            <span className="text-[10px] uppercase text-gray-500 font-bold block">
              {isOS ? "Total Faturado" : "Total Empreitadas"}
            </span>
            <span className="text-sm font-bold font-mono">{mascaraMoeda(totalEmitido)}</span>
          </div>
          <div>
            <span className="text-[10px] uppercase text-gray-500 font-bold block">
              {isOS ? "Total Recebido" : "Total Pago"}
            </span>
            <span className="text-sm font-bold font-mono text-emerald-800">{mascaraMoeda(totalRecebido)}</span>
          </div>
          <div>
            <span className="text-[10px] uppercase text-gray-500 font-bold block">
              {isOS ? "Saldo a Receber" : "Saldo a Pagar"}
            </span>
            <span className={`text-sm font-bold font-mono ${totalPendente > 0 ? "text-amber-800" : "text-gray-700"}`}>
              {mascaraMoeda(totalPendente)}
            </span>
          </div>
        </div>

        {/* Tabela de Itens */}
        <table className="w-full table-fixed border-collapse border border-black text-[10.5px]">
          <thead>
            {isOS ? (
              <tr className="bg-gray-100 font-bold text-center border-b border-black">
                <th className="border border-black p-1 text-left w-[7%] break-words">OS</th>
                <th className="border border-black p-1 text-left w-[14%] break-words">CLIENTE</th>
                <th className="border border-black p-1 text-left w-[25%] break-words">SERVIÇO(S)</th>
                <th className="border border-black p-1 text-center w-[9%] break-words">STATUS</th>
                <th className="border border-black p-1 text-left w-[11%] break-words">NF / REF.</th>
                <th className="border border-black p-1 text-center w-[10%] break-words">VENCIMENTO</th>
                <th className="border border-black p-1 text-right w-[8%] break-words">VALOR TOTAL</th>
                <th className="border border-black p-1 text-right w-[8%] break-words">RECEBIDO</th>
                <th className="border border-black p-1 text-right w-[8%] break-words">A RECEBER</th>
              </tr>
            ) : (
              <tr className="bg-gray-100 font-bold text-center border-b border-black">
                <th className="border border-black p-1 text-left w-[7%] break-words">OS / EMP</th>
                <th className="border border-black p-1 text-left w-[15%] break-words">FORNECEDOR / CLIENTE</th>
                <th className="border border-black p-1 text-left w-[24%] break-words">SERVIÇO(S)</th>
                <th className="border border-black p-1 text-center w-[9%] break-words">STATUS</th>
                <th className="border border-black p-1 text-left w-[11%] break-words">NF / REF.</th>
                <th className="border border-black p-1 text-center w-[10%] break-words">VENCIMENTO</th>
                <th className="border border-black p-1 text-right w-[8%] break-words">VALOR</th>
                <th className="border border-black p-1 text-right w-[8%] break-words">PAGO</th>
                <th className="border border-black p-1 text-right w-[8%] break-words">A PAGAR</th>
              </tr>
            )}
          </thead>
          <tbody>
            {dados.length === 0 ? (
              <tr>
                <td colSpan={9} className="border border-black p-4 text-center text-gray-500">
                  Nenhum registro encontrado para os filtros selecionados.
                </td>
              </tr>
            ) : (
              dados.map((item, index) => {
                const refs: string[] = [];
                if (item.EMP_NFS) refs.push(`NF ${item.EMP_NFS}`);
                if (!isOS && item.EMP_PROTOCOLO) refs.push(`Prot. ${item.EMP_PROTOCOLO}`);
                if (!isOS && item.EMP_LOJA) refs.push(`Loja ${item.EMP_LOJA}`);
                if (item.ORD_OM) refs.push(`OM ${item.ORD_OM}`);
                if (item.EMP_PEDIDO) refs.push(`Ped. ${item.EMP_PEDIDO}`);
                const aReceber = Math.max(0, Number(item.EMP_VALOR || 0) - Number(item.VALOR_RECEBIDO || 0));
                const estaFaturada = isOS
                  ? Number(item.ORD_FAT || 0) > 0
                  : Number(item.EMP_FAT || 0) > 0;

                const servicosCell = (
                  <td className="border border-black p-1 text-left break-words">
                    {!item.ITENS || item.ITENS.length === 0 ? (
                      <span className="text-gray-400 italic">Sem serviços descritos</span>
                    ) : item.ITENS.length === 1 ? (
                      <span>{item.ITENS[0].DESCRICAO}</span>
                    ) : (
                      <ul className="space-y-0.5 list-disc list-inside">
                        {item.ITENS.map((s, sIdx) => (
                          <li key={sIdx} className="leading-tight break-words">
                            <span className="font-semibold">{s.DESCRICAO}</span>
                            {s.ES_QUANTIDADE ? (
                              <span className="text-[9.5px] text-gray-600">
                                {" "}
                                ({s.ES_QUANTIDADE} {s.ES_UNIDADE || "UN"})
                              </span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                );

                return isOS ? (
                  <tr key={`${item.EMP_CODIGO}_${index}`} className="border-b border-gray-300 break-inside-avoid">
                    <td className="border border-black p-1 font-mono font-bold break-words">
                      OS #{item.EMP_ORD}
                    </td>
                    <td className="border border-black p-1 text-left break-words">
                      <div>{item.CLI_NOME || "-"}</div>
                      {item.EMP_COORDENADOR && (
                        <div className="text-[9px] text-gray-600 uppercase">
                          Coord.: {item.EMP_COORDENADOR}
                        </div>
                      )}
                    </td>
                    {servicosCell}
                    <td className="border border-black p-1 text-center break-words">
                      <div className="font-semibold">{item.ORD_ESTADO || "-"}</div>
                      <div className="text-[9px] text-gray-600">
                        {estaFaturada ? "Faturada" : "Sem fatura"}
                      </div>
                    </td>
                    <td className="border border-black p-1 font-mono text-left text-[9.5px] break-words">
                      {refs.length > 0 ? refs.join(" / ") : "-"}
                    </td>
                    <td className="border border-black p-1 text-center font-mono break-words">
                      {item.DATA_VENCIMENTO ? (
                        formatarData(item.DATA_VENCIMENTO)
                      ) : (
                        <div>
                          <div>-</div>
                          {item.EMP_DATA_EMISSAO && (
                            <div className="text-[9px] text-gray-500">
                              Ab.: {formatarData(item.EMP_DATA_EMISSAO)}
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="border border-black p-1 text-right font-mono font-semibold break-words">
                      {mascaraMoeda(item.EMP_VALOR)}
                    </td>
                    <td className="border border-black p-1 text-right font-mono font-bold text-emerald-900 break-words">
                      {mascaraMoeda(item.VALOR_RECEBIDO)}
                    </td>
                    <td className="border border-black p-1 text-right font-mono font-semibold break-words">
                      {mascaraMoeda(aReceber)}
                    </td>
                  </tr>
                ) : (
                  <tr key={`${item.EMP_CODIGO}_${index}`} className="border-b border-gray-300 break-inside-avoid">
                    <td className="border border-black p-1 font-mono break-words">
                      <div className="font-bold">OS #{item.EMP_ORD}</div>
                      <div className="text-[9px] text-gray-600">Emp. #{item.EMP_CODIGO}</div>
                    </td>
                    <td className="border border-black p-1 text-left break-words">
                      <div className="font-semibold">{item.FOR_NOME || "-"}</div>
                      {item.CLI_NOME && (
                        <div className="text-[9px] text-gray-600">Cli.: {item.CLI_NOME}</div>
                      )}
                      {item.EMP_COORDENADOR && (
                        <div className="text-[9px] text-gray-500 uppercase">
                          Coord.: {item.EMP_COORDENADOR}
                        </div>
                      )}
                    </td>
                    {servicosCell}
                    <td className="border border-black p-1 text-center break-words">
                      <div className="font-semibold">
                        {estaFaturada ? "Faturada" : "Sem fatura"}
                      </div>
                      {item.ORD_ESTADO && (
                        <div className="text-[9px] text-gray-600">OS: {item.ORD_ESTADO}</div>
                      )}
                    </td>
                    <td className="border border-black p-1 font-mono text-left text-[9.5px] break-words">
                      {refs.length > 0 ? refs.join(" / ") : "-"}
                    </td>
                    <td className="border border-black p-1 text-center font-mono break-words">
                      {item.DATA_VENCIMENTO ? (
                        <div>
                          <div>{formatarData(item.DATA_VENCIMENTO)}</div>
                          {item.EMP_DATA_EMISSAO && (
                            <div className="text-[9px] text-gray-500">
                              Em.: {formatarData(item.EMP_DATA_EMISSAO)}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div>
                          <div>-</div>
                          {item.EMP_DATA_EMISSAO ? (
                            <div className="text-[9px] text-gray-500">
                              Em.: {formatarData(item.EMP_DATA_EMISSAO)}
                            </div>
                          ) : item.ORD_DATA ? (
                            <div className="text-[9px] text-gray-500">
                              Ab.: {formatarData(item.ORD_DATA)}
                            </div>
                          ) : null}
                        </div>
                      )}
                    </td>
                    <td className="border border-black p-1 text-right font-mono font-semibold break-words">
                      {mascaraMoeda(item.EMP_VALOR)}
                    </td>
                    <td className="border border-black p-1 text-right font-mono font-bold text-emerald-900 break-words">
                      {mascaraMoeda(item.VALOR_RECEBIDO)}
                    </td>
                    <td className="border border-black p-1 text-right font-mono font-semibold break-words">
                      {mascaraMoeda(aReceber)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          <tfoot>
            <tr className="bg-gray-100 font-bold border-t-2 border-black break-inside-avoid">
              <td colSpan={2} className="border border-black p-1.5 uppercase text-left break-words">
                Totais ({dados.length} {isOS ? "OS" : "Empreitadas"})
              </td>
              <td className="border border-black p-1.5 text-left font-semibold text-gray-700 break-words">
                {totalServicos} Serviços
              </td>
              <td colSpan={3} className="border border-black p-1.5"></td>
              <td className="border border-black p-1.5 text-right font-mono break-words">
                {mascaraMoeda(totalEmitido)}
              </td>
              <td className="border border-black p-1.5 text-right font-mono text-emerald-900 break-words">
                {mascaraMoeda(totalRecebido)}
              </td>
              <td className="border border-black p-1.5 text-right font-mono break-words">
                {mascaraMoeda(totalPendente)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    );
  }
);

PrintRelatorioEmpreitadas.displayName = "PrintRelatorioEmpreitadas";
export default PrintRelatorioEmpreitadas;
