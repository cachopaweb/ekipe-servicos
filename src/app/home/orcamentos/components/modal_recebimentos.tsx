"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Coins,
  CreditCard,
  FilePlus2,
  Loader2,
  Receipt,
  RotateCcw,
  X,
} from "lucide-react";
import ModalConfirmacao from "./modal_confirmacao";
import RecebimentosModel from "@/app/models/recebimentos_model";
import TipoPgmModel from "@/app/models/tipo_pgm_model";
import RecebimentosRepository, {
  ContextoFaturaLegada,
} from "@/app/repositories/recebimentos_repository";
import TipoPgmRepository from "@/app/repositories/tipo_pgm_repository";
import {
  converterDataFormato,
  formatCurrency,
  formatDataInput,
  toastMixin,
} from "@/app/functions/utils";

interface ModalRecebimentosProps {
  codFatura: number;
  codigoOrdem: number;
  clienteCodigo?: number;
  clienteNome: string;
  valorOrdem?: number;
  funCodigo?: number;
  onBaixaConcluida: () => Promise<void> | void;
  onClose: () => void;
}

export default function ModalRecebimentos({
  codFatura,
  codigoOrdem,
  clienteCodigo = 1,
  clienteNome,
  valorOrdem = 0,
  funCodigo = 1,
  onBaixaConcluida,
  onClose,
}: ModalRecebimentosProps) {
  const [recebimentos, setRecebimentos] = useState<RecebimentosModel[]>([]);
  const [tiposPgm, setTiposPgm] = useState<TipoPgmModel[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [selecionado, setSelecionado] = useState<RecebimentosModel | null>(null);
  const [dataBaixa, setDataBaixa] = useState<string>(() => formatDataInput(new Date()));
  const [formaBaixa, setFormaBaixa] = useState<string>("DINHEIRO");
  const [salvandoBaixa, setSalvandoBaixa] = useState(false);
  const [paraCancelar, setParaCancelar] = useState<RecebimentosModel | null>(null);
  const [cancelandoBaixa, setCancelandoBaixa] = useState(false);
  const [contextoLegado, setContextoLegado] = useState<ContextoFaturaLegada | null>(null);
  const [vencimentoLegado, setVencimentoLegado] = useState<string>(() =>
    formatDataInput(new Date())
  );
  const [formaLegado, setFormaLegado] = useState<string>("DINHEIRO");
  const [regularizando, setRegularizando] = useState(false);
  const regularizandoRef = useRef(false);
  const teveAlteracaoRef = useRef(false);

  const carregarDados = useCallback(async () => {
    setCarregando(true);
    try {
      const recRepo = new RecebimentosRepository();
      const tpRepo = new TipoPgmRepository();
      const [listaRec, listaTp] = await Promise.all([
        recRepo.getRecebimentosByFatura(codFatura),
        tpRepo.buscaTipoPgm("R").catch(() => []),
      ]);
      const recs = listaRec || [];
      const tps = Array.isArray(listaTp) ? listaTp : [];
      setRecebimentos(recs);
      setTiposPgm(tps);

      if (recs.length === 0) {
        try {
          const ctx = await recRepo.getContextoFaturaLegada(codFatura, codigoOrdem);
          setContextoLegado(ctx);
          setVencimentoLegado(formatDataInput(ctx.dataSugerida || new Date()));
          const optDinheiro = tps.find(
            (t) =>
              t.TP_CODIGO === 0 ||
              t.TP_DESCRICAO?.trim().toUpperCase() === "DINHEIRO"
          );
          const optPedido = tps.find(
            (t) => t.TP_DESCRICAO?.trim().toUpperCase() === "PEDIDO"
          );
          setFormaLegado(
            optDinheiro?.TP_DESCRICAO ||
              optPedido?.TP_DESCRICAO ||
              tps[0]?.TP_DESCRICAO ||
              "DINHEIRO"
          );
        } catch (errCtx) {
          console.error("Erro ao consultar contexto da fatura legada:", errCtx);
          setContextoLegado(null);
        }
      } else {
        setContextoLegado(null);
      }
    } catch (error) {
      toastMixin.fire("Erro ao carregar recebimentos", String(error), "error");
    } finally {
      setCarregando(false);
    }
  }, [codFatura, codigoOrdem]);

  useEffect(() => {
    if (codFatura > 0) {
      carregarDados();
    }
  }, [codFatura, carregarDados]);

  const totais = useMemo(() => {
    let totalFatura = 0;
    let totalPago = 0;
    let totalAberto = 0;

    for (const rec of recebimentos) {
      if (Number(rec.REC_SITUACAO) === -1) continue;
      const val = Number(rec.REC_VALOR) || 0;
      totalFatura += val;
      if (Number(rec.REC_ESTADO) === 3) {
        totalPago += val;
      } else {
        totalAberto += val;
      }
    }
    return { totalFatura, totalPago, totalAberto };
  }, [recebimentos]);

  const iniciarBaixa = (rec: RecebimentosModel) => {
    setSelecionado(rec);
    setDataBaixa(formatDataInput(new Date()));
    const dinheiroOpt = tiposPgm.find((t) => t.TP_CODIGO === 0);
    setFormaBaixa(dinheiroOpt?.TP_DESCRICAO || rec.REC_TIPO || "DINHEIRO");
  };

  const confirmarBaixa = async () => {
    if (!selecionado || salvandoBaixa) return;
    setSalvandoBaixa(true);
    try {
      const recRepo = new RecebimentosRepository();
      await recRepo.darBaixaRecebimento({
        recebimento: selecionado,
        dataPagamento: dataBaixa || formatDataInput(new Date()),
        formaPgm: formaBaixa,
        clienteNome,
        funCodigo,
      });
      teveAlteracaoRef.current = true;
      toastMixin.fire(
        "Baixa registrada",
        `Parcela ${selecionado.REC_DUPLICATA} baixada com sucesso!`,
        "success"
      );
      setSelecionado(null);
      await carregarDados();
      await onBaixaConcluida();
    } catch (error) {
      toastMixin.fire("Erro ao dar baixa", String(error), "error");
    } finally {
      setSalvandoBaixa(false);
    }
  };

  const confirmarCancelamentoBaixa = async () => {
    if (!paraCancelar || cancelandoBaixa) return;
    setCancelandoBaixa(true);
    try {
      const recRepo = new RecebimentosRepository();
      await recRepo.cancelarBaixaRecebimento({
        recebimento: paraCancelar,
        clienteNome,
        funCodigo,
      });
      teveAlteracaoRef.current = true;
      toastMixin.fire(
        "Baixa cancelada",
        `Parcela ${paraCancelar.REC_DUPLICATA} reaberta com sucesso!`,
        "success"
      );
      setParaCancelar(null);
      await carregarDados();
      await onBaixaConcluida();
    } catch (error) {
      toastMixin.fire("Erro ao cancelar baixa", String(error), "error");
    } finally {
      setCancelandoBaixa(false);
    }
  };

  const valorLegadoExibicao =
    contextoLegado && contextoLegado.valorSugerido > 0
      ? contextoLegado.valorSugerido
      : Number(valorOrdem || 0);

  const handleRegularizarFatura = async () => {
    if (regularizandoRef.current || regularizando) return;
    regularizandoRef.current = true;
    setRegularizando(true);
    try {
      const recRepo = new RecebimentosRepository();
      const tipoMatch = tiposPgm.find(
        (t) => t.TP_DESCRICAO.trim().toUpperCase() === formaLegado.trim().toUpperCase()
      );
      const res = await recRepo.regularizarFaturaLegada({
        codFatura,
        codigoOrdem,
        clienteCodigo,
        clienteNome,
        valorFallback: valorLegadoExibicao,
        dataVencimento: vencimentoLegado || formatDataInput(new Date()),
        formaPgm: formaLegado || "DINHEIRO",
        tipoPgmCodigo: tipoMatch?.TP_CODIGO,
        tiposPgm,
        funCodigo,
      });
      teveAlteracaoRef.current = true;
      if (res.jaExistia) {
        toastMixin.fire(
          "Títulos já existentes",
          "Os títulos desta fatura já estavam cadastrados. Lista atualizada.",
          "info"
        );
      } else {
        toastMixin.fire(
          "Título(s) gerado(s)",
          `${res.gerados} título(s) gerado(s) para a fatura #${codFatura}. Agora você pode dar baixa.`,
          "success"
        );
      }
      await carregarDados();
      await onBaixaConcluida();
    } catch (error) {
      toastMixin.fire("Erro ao gerar título", String(error), "error");
    } finally {
      regularizandoRef.current = false;
      setRegularizando(false);
    }
  };

  const handleFechar = () => {
    if (teveAlteracaoRef.current) {
      void onBaixaConcluida();
    }
    onClose();
  };

  const formaBaixaExiste = tiposPgm.some(
    (tp) => tp.TP_DESCRICAO.trim().toUpperCase() === (formaBaixa || "").trim().toUpperCase()
  );
  const formaLegadoExiste = tiposPgm.some(
    (tp) => tp.TP_DESCRICAO.trim().toUpperCase() === (formaLegado || "").trim().toUpperCase()
  );

  return (
    <div className="flex flex-col gap-4 font-sans text-ek-text">
      {/* Cabeçalho resumo */}
      <div className="ek-card p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-ek-rule">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-[6px] bg-brand-soft border border-brand-border flex items-center justify-center text-brand">
              <Receipt className="w-4 h-4" />
            </div>
            <div>
              <span className="text-xs text-ek-muted block">
                Ordem #{codigoOrdem} • Fatura #{codFatura}
              </span>
              <span className="text-sm font-semibold text-ek-text">
                {clienteNome || "Cliente"}
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="p-3 rounded-[6px] bg-ek-raised border border-ek-border">
            <span className="text-xs text-ek-muted block mb-0.5">Total da Fatura</span>
            <span className="text-base font-bold text-ek-text tabular-nums">
              {formatCurrency(totais.totalFatura)}
            </span>
          </div>

          <div className="p-3 rounded-[6px] bg-emerald-50/70 border border-emerald-200">
            <span className="text-xs text-emerald-800 block mb-0.5">Total Recebido</span>
            <span className="text-base font-bold text-emerald-700 tabular-nums">
              {formatCurrency(totais.totalPago)}
            </span>
          </div>

          <div
            className={`p-3 rounded-[6px] border ${
              totais.totalAberto > 0
                ? "bg-brand-goldSoft/60 border-brand-gold/50"
                : "bg-white border-ek-border"
            }`}
          >
            <span className="text-xs text-ek-muted block mb-0.5">Saldo em Aberto</span>
            <span
              className={`text-base font-bold tabular-nums ${
                totais.totalAberto > 0 ? "text-brand-goldInk" : "text-ek-faint"
              }`}
            >
              {formatCurrency(totais.totalAberto)}
            </span>
          </div>
        </div>
      </div>

      {/* Painel de confirmação de baixa */}
      {selecionado && (
        <div className="ek-card p-4 border-brand-border bg-brand-soft/30 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-brand" />
              <h4 className="text-sm font-semibold text-ek-text">
                Dar Baixa na Parcela {selecionado.REC_DUPLICATA} (
                {formatCurrency(Number(selecionado.REC_VALOR) || 0)})
              </h4>
            </div>
            <button
              type="button"
              onClick={() => setSelecionado(null)}
              className="p-1 text-ek-muted hover:text-ek-text rounded"
              title="Cancelar baixa"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 sm:items-end">
            <div className="sm:col-span-4">
              <label htmlFor="edtDataBaixa" className="ek-label">
                Data do Recebimento
              </label>
              <input
                id="edtDataBaixa"
                type="date"
                value={dataBaixa}
                onChange={(e) => setDataBaixa(e.target.value)}
                className="ek-input tabular-nums"
              />
            </div>

            <div className="sm:col-span-4">
              <label htmlFor="selFormaBaixa" className="ek-label">
                Forma de Pagamento
              </label>
              <select
                id="selFormaBaixa"
                value={formaBaixa}
                onChange={(e) => setFormaBaixa(e.target.value)}
                className="ek-select uppercase"
              >
                {!formaBaixaExiste && formaBaixa && (
                  <option value={formaBaixa}>{formaBaixa}</option>
                )}
                {tiposPgm.length > 0 ? (
                  tiposPgm.map((tp) => (
                    <option key={tp.TP_CODIGO} value={tp.TP_DESCRICAO}>
                      {tp.TP_DESCRICAO}
                    </option>
                  ))
                ) : !formaBaixa ? (
                  <option value="DINHEIRO">DINHEIRO</option>
                ) : null}
              </select>
            </div>

            <div className="sm:col-span-4 flex gap-2">
              <button
                type="button"
                onClick={confirmarBaixa}
                disabled={salvandoBaixa}
                className="ek-btn-primary flex-1 justify-center h-9 text-xs"
              >
                {salvandoBaixa ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>{salvandoBaixa ? "Registrando..." : "Confirmar Baixa"}</span>
              </button>
              <button
                type="button"
                onClick={() => setSelecionado(null)}
                disabled={salvandoBaixa}
                className="ek-btn-secondary h-9 px-3 text-xs"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tabela de parcelas / recebimentos */}
      <div className="ek-card overflow-hidden">
        {carregando ? (
          <div className="flex items-center justify-center py-8 gap-2 text-xs text-ek-muted">
            <Loader2 className="w-4 h-4 animate-spin text-brand" />
            <span>Carregando parcelas da fatura...</span>
          </div>
        ) : recebimentos.length === 0 ? (
          <div className="p-4 sm:p-5 space-y-4">
            <div className="flex items-start gap-3 p-3.5 rounded-[6px] bg-amber-50/70 border border-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-900 space-y-1">
                <p className="font-semibold">
                  Fatura #{codFatura} sem título gerado em Recebimentos
                </p>
                <p className="text-amber-800/90">
                  Este é um registro legado faturado sem parcelas em{" "}
                  <span className="font-mono font-medium">RECEBIMENTOS</span>. Você pode
                  gerar o(s) título(s) abaixo para liberar a baixa mantendo o mesmo número
                  da fatura (#{codFatura}).
                </p>
              </div>
            </div>

            {contextoLegado && contextoLegado.parcelasPF.length > 0 ? (
              <div className="space-y-3">
                <div className="text-xs font-medium text-ek-text">
                  Foram encontradas{" "}
                  <span className="font-bold tabular-nums">
                    {contextoLegado.parcelasPF.length}
                  </span>{" "}
                  parcela(s) na fatura original (
                  <span className="font-mono">PF_PARCELA</span>):
                </div>

                <div className="overflow-x-auto rounded-[6px] border border-ek-border">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-ek-raised border-b border-ek-border text-ek-muted font-semibold">
                        <th className="py-2 px-3">Duplicata</th>
                        <th className="py-2 px-3">Vencimento</th>
                        <th className="py-2 px-3 text-right">Valor</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ek-rule">
                      {contextoLegado.parcelasPF.map((pp) => (
                        <tr key={pp.PP_CODIGO}>
                          <td className="py-2 px-3 font-medium text-ek-text tabular-nums">
                            {pp.PP_DUPLICATA || `${codFatura}`}
                          </td>
                          <td className="py-2 px-3 text-ek-muted tabular-nums">
                            {converterDataFormato(pp.PP_VENCIMENTO) || "—"}
                          </td>
                          <td className="py-2 px-3 text-right font-semibold text-ek-text tabular-nums">
                            {formatCurrency(Number(pp.PP_VALOR) || 0)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleRegularizarFatura}
                    disabled={regularizando || valorLegadoExibicao <= 0}
                    className="ek-btn-primary h-9 px-4 text-xs disabled:opacity-50"
                  >
                    {regularizando ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FilePlus2 className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {regularizando ? "Gerando..." : "Gerar título(s) da fatura"}
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 sm:items-end">
                <div className="sm:col-span-3">
                  <label className="ek-label">Valor da Fatura</label>
                  <input
                    type="text"
                    readOnly
                    value={formatCurrency(valorLegadoExibicao)}
                    className="ek-input bg-ek-raised font-semibold text-ek-text tabular-nums cursor-not-allowed"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label htmlFor="edtVencimentoLegado" className="ek-label">
                    Data de Vencimento
                  </label>
                  <input
                    id="edtVencimentoLegado"
                    type="date"
                    value={vencimentoLegado}
                    onChange={(e) => setVencimentoLegado(e.target.value)}
                    className="ek-input tabular-nums"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label htmlFor="selFormaLegado" className="ek-label">
                    Forma de Pagamento
                  </label>
                  <select
                    id="selFormaLegado"
                    value={formaLegado}
                    onChange={(e) => setFormaLegado(e.target.value)}
                    className="ek-select uppercase"
                  >
                    {!formaLegadoExiste && formaLegado && (
                      <option value={formaLegado}>{formaLegado}</option>
                    )}
                    {tiposPgm.length > 0 ? (
                      tiposPgm.map((tp) => (
                        <option key={tp.TP_CODIGO} value={tp.TP_DESCRICAO}>
                          {tp.TP_DESCRICAO}
                        </option>
                      ))
                    ) : !formaLegado ? (
                      <option value="DINHEIRO">DINHEIRO</option>
                    ) : null}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <button
                    type="button"
                    onClick={handleRegularizarFatura}
                    disabled={regularizando || valorLegadoExibicao <= 0}
                    className="ek-btn-primary w-full justify-center h-9 px-3 text-xs disabled:opacity-50"
                  >
                    {regularizando ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FilePlus2 className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {regularizando ? "Gerando..." : "Gerar título da fatura"}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[300px]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-ek-raised border-b border-ek-border text-ek-muted text-xs font-semibold sticky top-0 z-10">
                  <th className="py-2.5 px-3">Duplicata</th>
                  <th className="py-2.5 px-3">Vencimento</th>
                  <th className="py-2.5 px-3">Forma</th>
                  <th className="py-2.5 px-3 text-right">Valor</th>
                  <th className="py-2.5 px-3 text-center">Recebido em</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ek-rule text-xs sm:text-[13px]">
                {recebimentos.map((rec) => {
                  const isCancelado = Number(rec.REC_SITUACAO) === -1;
                  const isQuitado = Number(rec.REC_ESTADO) === 3 && !isCancelado;
                  const isEmAberto = !isQuitado && !isCancelado;

                  return (
                    <tr
                      key={rec.REC_CODIGO}
                      className={`transition-colors ${
                        selecionado?.REC_CODIGO === rec.REC_CODIGO
                          ? "bg-brand-soft/40"
                          : "hover:bg-ek-raised/70"
                      }`}
                    >
                      <td className="py-2.5 px-3 font-medium text-ek-text tabular-nums">
                        {rec.REC_DUPLICATA}
                      </td>
                      <td className="py-2.5 px-3 text-ek-muted tabular-nums">
                        {converterDataFormato(rec.REC_VENCIMENTO) || "—"}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-ek-text uppercase">
                        {rec.REC_TIPO}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold tabular-nums text-ek-text">
                        {formatCurrency(Number(rec.REC_VALOR) || 0)}
                      </td>
                      <td className="py-2.5 px-3 text-center text-ek-muted tabular-nums">
                        {isQuitado ? converterDataFormato(rec.REC_DATAR) || "—" : "—"}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {isCancelado ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-[6px] text-[11px] font-medium bg-rose-50 text-rose-700 border border-rose-200">
                            Cancelado
                          </span>
                        ) : isQuitado ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3" />
                            Quitado
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] text-[11px] font-medium bg-brand-goldSoft text-brand-goldInk border border-amber-200">
                            <Clock className="w-3 h-3" />
                            Em aberto
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {isEmAberto ? (
                          <button
                            type="button"
                            onClick={() => iniciarBaixa(rec)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
                          >
                            <Coins className="w-3.5 h-3.5" />
                            <span>Dar Baixa</span>
                          </button>
                        ) : isQuitado ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSelecionado(null);
                              setParaCancelar(rec);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] text-xs font-medium bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition-colors"
                            title="Reverter baixa e reabrir parcela"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Cancelar Baixa</span>
                          </button>
                        ) : (
                          <span className="text-xs text-ek-faint">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="flex justify-end">
        <button type="button" onClick={handleFechar} className="ek-btn-secondary h-9 px-4 text-xs">
          Fechar
        </button>
      </div>

      <ModalConfirmacao
        isOpen={Boolean(paraCancelar)}
        onClose={() => !cancelandoBaixa && setParaCancelar(null)}
        onConfirm={confirmarCancelamentoBaixa}
        title="Cancelar Baixa"
        message={
          paraCancelar
            ? `Deseja cancelar a baixa da parcela ${paraCancelar.REC_DUPLICATA} (${formatCurrency(
                Number(paraCancelar.REC_VALOR) || 0
              )})? O título voltará para "Em aberto" e o valor será estornado do caixa.`
            : ""
        }
        type="danger"
        confirmText="Confirmar Cancelamento"
        isLoading={cancelandoBaixa}
      />
    </div>
  );
}
