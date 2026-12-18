"use client"

import { Dispatch, SetStateAction, useEffect, useRef, useState } from "react";
import PedFatModel from "../models/ped_fat_model";
import PFParcelaModel from "../models/pf_parcela_model";
import TipoPgmModel from "../models/tipo_pgm_model";
import TipoPgmRepository from "../repositories/tipo_pgm_repository";
import { IncrementaGenerator, keyBoardInputEvent, keyBoardSelectEvent, toastMixin, formatCurrency, formatDataInput, parseDataCalendario } from "../functions/utils";
import CliForModel from "../models/cli_for_model";
import ModalConfirmacao from "@/app/home/orcamentos/components/modal_confirmacao";
import OperacoesStrategy from "./contracts/operacoes_interfaces";
import { LIMITES_TEXTO_OS } from "../constants/limites_texto";
import { CheckCircle, CreditCard, Loader2, Receipt } from "lucide-react";

interface FaturamentoProps {
    valorTotal: number;
    cliFor: CliForModel;
    setShowModal?: Dispatch<SetStateAction<boolean>>;
    Operacao: OperacoesStrategy;
    model: Object;
    itens: Object;
    itens2?: Object;
    pedFat: PedFatModel;
    setFaturado: Dispatch<SetStateAction<boolean>>;
    tipoRecPag: string;
    showDadosFiscais?: boolean;
    nfs?: string;
    setNfs?: (nfs: string) => void;
}

export default function Faturamentos({ valorTotal, cliFor = { CODIGO: 1, NOME: 'GENERICO' }, setShowModal, Operacao, model, itens, itens2, pedFat, setFaturado, tipoRecPag, showDadosFiscais = false, nfs = "", setNfs }: FaturamentoProps) {
    const [codFatura, setCodFatura] = useState(0);
    const [codPedFat, setCodPedFat] = useState(0);
    const [listaTipopgm, setListaTipoPgm] = useState<TipoPgmModel[]>([]);
    const [showModalSalvar, setShowModalSalvar] = useState(false);
    const [isFinishing, setIsFinishing] = useState(false);
    const finishingRef = useRef(false);
    const [codTipoPgm, setCodTipoPgm] = useState<number | null>(null);
    const [vencimentoStr, setVencimentoStr] = useState(() => formatDataInput(new Date()));
    const [nfsLocal, setNfsLocal] = useState(nfs);

    useEffect(() => {
        setNfsLocal(nfs);
    }, [nfs]);

    const handleNfsChange = (val: string) => {
        setNfsLocal(val);
        setNfs?.(val);
        if (model && typeof model === "object" && "ORD_NFS" in model) {
            (model as { ORD_NFS?: string }).ORD_NFS = val;
        }
    };

    useEffect(() => {
        buscaTipoPgm(tipoRecPag);
        iniciaCodFatura();
    }, []);

    const iniciaCodFatura = async () => {
        try {
            const genFat = tipoRecPag === 'P' ? 'GEN_FAT2' : 'GEN_FAT';
            const cod = await IncrementaGenerator(genFat);
            setCodFatura(cod);
            (Operacao as any).codFatura = cod;
            const codPf = await IncrementaGenerator('GEN_PF');
            setCodPedFat(codPf);
            (Operacao as any).codPedFat = codPf;
        } catch (error) {
            toastMixin.fire('Erro ao iniciar codigo fatura', String(error), 'error');
        }
    };

    const buscaTipoPgm = async (tipo: string) => {
        try {
            const repository = new TipoPgmRepository();
            const tp = await repository.buscaTipoPgm(tipo);
            setListaTipoPgm(tp);
            if (tp && tp.length > 0) {
                setCodTipoPgm(tp[0].TP_CODIGO);
            }
        } catch (error) {
            toastMixin.fire('Erro ao buscar tipo pgm', String(error), 'error');
        }
    };

    const codigoAVista = tipoRecPag === "P" ? -1 : 0;
    const tipoPgmSelecionado = listaTipopgm.find((tp) => tp.TP_CODIGO === codTipoPgm);
    const isAVista =
        tipoPgmSelecionado?.TP_CODIGO === codigoAVista ||
        tipoPgmSelecionado?.TP_DESCRICAO?.trim().toUpperCase() === "PIX";
    const podeFinalizar =
        !isFinishing &&
        codFatura > 0 &&
        codPedFat > 0 &&
        Boolean(tipoPgmSelecionado) &&
        Boolean(vencimentoStr) &&
        valorTotal > 0;

    const vencimentoFormatado = vencimentoStr
        ? Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' }).format(parseDataCalendario(vencimentoStr))
        : '-';

    const keydownTipoPgm = (e: keyBoardSelectEvent) => {
        if (e.key === 'Enter') {
            document.getElementById('edtVencimento')?.focus();
        }
    };

    const keydownVencimento = (e: keyBoardInputEvent) => {
        if (e.key === 'Enter') {
            document.getElementById('btnFinalizarFaturamento')?.focus();
        }
    };

    const abrirConfirmacao = () => {
        if (!tipoPgmSelecionado) {
            toastMixin.fire('Tipo de pagamento não informado!', 'Selecione o tipo de pagamento', 'warning');
            return;
        }
        if (!vencimentoStr) {
            toastMixin.fire('Vencimento não informado!', 'Informe a data de vencimento', 'warning');
            return;
        }
        setShowModalSalvar(true);
    };

    const finalizarFaturamento = async () => {
        if (finishingRef.current || isFinishing || !tipoPgmSelecionado) return;
        finishingRef.current = true;
        setIsFinishing(true);
        try {
            toastMixin.fire({
                title: 'Aguarde...',
                text: 'finalizando faturamento',
                icon: 'info'
            });
            if (codFatura > 0) (Operacao as any).codFatura = codFatura;
            if (codPedFat > 0) (Operacao as any).codPedFat = codPedFat;
            pedFat.PF_CODIGO = codPedFat;
            pedFat.PF_FAT = codFatura;
            pedFat.PF_COD_CLI = cliFor.CODIGO;
            pedFat.PF_VALOR = valorTotal;
            pedFat.PF_VALORB = valorTotal;
            pedFat.PF_VALORPG = isAVista ? valorTotal : 0;
            pedFat.PF_PARCELAS = 1;
            if (showDadosFiscais && model && typeof model === "object") {
                (model as { ORD_NFS?: string }).ORD_NFS = nfsLocal;
            }
            const codigoPP = await IncrementaGenerator('GEN_PFP');
            const parcelaUnica: PFParcelaModel = {
                PP_CODIGO: codigoPP,
                PP_DUPLICATA: `${codFatura}-1/1`,
                PP_DESCONTOS: 0,
                PP_JUROS: 0,
                PP_ESTADO: isAVista ? 3 : 1, // 3 é pago, 1 em aberto
                PP_PF: codPedFat,
                PP_TP: tipoPgmSelecionado.TP_CODIGO,
                PP_VALOR: valorTotal,
                PP_VALORPG: isAVista ? valorTotal : 0,
                PP_VENCIMENTO: vencimentoStr ? parseDataCalendario(vencimentoStr) : new Date(),
                DescricaoTipoPgm: tipoPgmSelecionado.TP_DESCRICAO ?? "",
            };
            setShowModalSalvar(false);
            await Operacao.insereOperacao(model);
            await Operacao.insereItens(itens);
            await Operacao.insereItens2?.(itens2);
            await Operacao.inserePedFat(pedFat);
            await Operacao.inserePFParcelas([parcelaUnica]);
            toastMixin.fire({
                title: 'Finalizado',
                text: 'Faturamento finalizado com sucesso',
                icon: 'success'
            });
            setFaturado(true);
            setShowModal?.(false);
        } catch (error) {
            toastMixin.fire({
                title: 'Erro ao finalizar faturamento',
                text: String(error),
                icon: 'error'
            });
        } finally {
            finishingRef.current = false;
            setIsFinishing(false);
        }
    };

    return (
        <div className="flex flex-col gap-4 font-sans text-ek-text">
            <div className="ek-card p-4 sm:p-5 flex flex-col gap-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3.5 border-b border-ek-rule gap-2">
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-[6px] bg-brand-soft border border-brand-border flex items-center justify-center text-brand">
                            <CreditCard className="w-4 h-4" />
                        </div>
                        <div>
                            <span className="text-xs font-medium text-ek-muted block">
                                Cód. fatura
                            </span>
                            <span className="font-mono text-base font-bold text-ek-text tabular-nums">
                                #{codFatura || '---'}
                            </span>
                        </div>
                    </div>

                    <div className="text-left sm:text-right">
                        <span className="text-xs font-medium text-ek-muted block">
                            Valor total a faturar
                        </span>
                        <span className="text-2xl font-bold text-brand tracking-[-0.02em] tabular-nums">
                            {Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 2 }).format(valorTotal!)}
                        </span>
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 sm:items-end">
                    <div className="sm:col-span-4">
                        <label htmlFor="tipoPgm" className="ek-label">
                            Tipo de pagamento
                        </label>
                        <select
                            autoFocus
                            onKeyDown={keydownTipoPgm}
                            value={codTipoPgm ?? ""}
                            onChange={e => setCodTipoPgm(e.target.value !== "" ? Number(e.target.value) : null)}
                            name="tipoPgm"
                            id="tipoPgm"
                            className="ek-select uppercase"
                        >
                            {listaTipopgm && listaTipopgm.map(tp => (
                                <option key={tp.TP_CODIGO} value={tp.TP_CODIGO}>
                                    {tp.TP_DESCRICAO}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="sm:col-span-3">
                        <label htmlFor="edtVencimento" className="ek-label">
                            Vencimento
                        </label>
                        <input
                            type="date"
                            id="edtVencimento"
                            onKeyDown={keydownVencimento}
                            value={vencimentoStr}
                            onChange={e => setVencimentoStr(e.target.value)}
                            className="ek-input tabular-nums"
                        />
                    </div>

                    <div className="sm:col-span-5">
                        <label className="ek-label">
                            Cliente / Consumidor
                        </label>
                        <input
                            value={cliFor.NOME ?? ''}
                            readOnly
                            type="text"
                            className="ek-input bg-ek-raised text-ek-muted font-medium cursor-not-allowed truncate"
                        />
                    </div>
                </div>

                {showDadosFiscais && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-ek-rule">
                        <div>
                            <label htmlFor="edtNfServico" className="ek-label flex items-center gap-1">
                                <Receipt className="w-3.5 h-3.5 text-ek-faint" />
                                <span>NF Serviço</span>
                            </label>
                            <input
                                id="edtNfServico"
                                type="text"
                                value={nfsLocal}
                                maxLength={LIMITES_TEXTO_OS.ORD_NFS}
                                onChange={(e) => handleNfsChange(e.target.value.toUpperCase())}
                                placeholder="Nº DA NOTA FISCAL"
                                className="ek-input uppercase"
                            />
                        </div>

                        <div>
                            <label className="ek-label flex items-center gap-1">
                                <Receipt className="w-3.5 h-3.5 text-ek-faint" />
                                <span>Fatura Vinculada</span>
                            </label>
                            <input
                                type="text"
                                readOnly
                                value={codFatura > 0 ? `Fatura Vinculada #${codFatura}` : "Não faturado"}
                                className={`ek-input font-medium ${
                                    codFatura > 0
                                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                        : "bg-white text-ek-faint"
                                }`}
                            />
                        </div>
                    </div>
                )}

                <div className="pt-1">
                    <button
                        id="btnFinalizarFaturamento"
                        type="button"
                        disabled={!podeFinalizar}
                        className="ek-btn-primary w-full h-11 text-sm font-semibold justify-center disabled:opacity-45 disabled:cursor-not-allowed"
                        onClick={abrirConfirmacao}
                    >
                        {isFinishing ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                            <CheckCircle className="w-4 h-4" />
                        )}
                        <span>{isFinishing ? "Finalizando..." : "Finalizar faturamento"}</span>
                    </button>
                </div>
            </div>

            <ModalConfirmacao
                isOpen={showModalSalvar}
                onClose={() => setShowModalSalvar(false)}
                onConfirm={finalizarFaturamento}
                title="Confirmar Faturamento"
                message={`Deseja confirmar o fechamento desta fatura no valor de ${formatCurrency(valorTotal)} (${tipoPgmSelecionado?.TP_DESCRICAO || "Pagamento"}, vencimento ${vencimentoFormatado})?`}
                type="success"
                confirmText="Confirmar Fechamento"
                isLoading={isFinishing}
            />
        </div>
    );
}
