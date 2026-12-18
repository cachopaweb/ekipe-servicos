import PedFatModel from "@/app/models/ped_fat_model";
import OperacoesStrategy from "../contracts/operacoes_interfaces";
import PFParcelaModel from "@/app/models/pf_parcela_model";
import PedFatRepository from "@/app/repositories/ped_fat_repository";
import PfParcelaRepository from "@/app/repositories/pf_parcela_repository";
import OrdemModel from "@/app/models/ordem_model";
import OrdemRepository from "@/app/repositories/ordem_repository";
import CaixaModel from "@/app/models/caixa_model";
import CaixaRepository from "@/app/repositories/caixa_repository";
import { GeraCodigo, IncrementaGenerator, FormatDate, horaFormatadaDB, dataHoraFormatadaDB } from "@/app/functions/utils";
import DAVRepository from "@/app/repositories/dav_repository";
import OrdEstModel from "@/app/models/ord_est_model";
import HisProRepository from "@/app/repositories/his_pro_repository";
import ProdutoRepository from "@/app/repositories/produto_repository";
import OrdSerModel from "@/app/models/ord_ser_model";
import ClientRepository from "@/app/repositories/cliente_repository";
import FaturamentosRepository from "@/app/repositories/faturamentos_repository";
import RecebimentosRepository from "@/app/repositories/recebimentos_repository";
import MovimentacoesRepository from "@/app/repositories/movimentacoes_repository";
import RecPgmRepository from "@/app/repositories/rec_pgm_repository";
import { LIMITES_TEXTO_OS } from "@/app/constants/limites_texto";
import api from "@/app/services/api";

export default class OperacaoOrdens implements OperacoesStrategy {
    codFatura = 0;
    codPedFat = 0;
    caixaModel: CaixaModel | undefined;
    private caixaPromise: Promise<CaixaModel | undefined> | null = null;
    nomeCliente: string = '';
    codDAV: number = 0;

    async getCodigoCaixa(): Promise<CaixaModel | undefined> {
        try {
            const repository = new CaixaRepository();
            this.caixaModel = await repository.getCodCaixa(1);
            return this.caixaModel;
        } catch (error) {
            throw new Error(String(error));
        }
    }

    private async ensureCaixa(): Promise<CaixaModel> {
        if (this.caixaModel?.CAI_CODIGO) return this.caixaModel;
        if (!this.caixaPromise) {
            this.caixaPromise = this.getCodigoCaixa();
        }
        try {
            const cx = await this.caixaPromise;
            if (!cx?.CAI_CODIGO) {
                throw new Error("Caixa ativo não encontrado para faturamento.");
            }
            return cx;
        } catch (err) {
            this.caixaPromise = null;
            throw err;
        }
    }

    async getCodigoFatura() {
        try {
            this.codFatura = await IncrementaGenerator('GEN_FAT');            
        } catch (error) {
            throw new Error(String(error));
        }
    }

    constructor(){
        this.caixaPromise = this.getCodigoCaixa(); 
    }
    
    async insereOperacao(model: Object): Promise<boolean> {
        try {
            let result = false;
            await this.ensureCaixa();
            const ordem = model as OrdemModel;
            if (ordem.ORD_CODIGO > 0) {
                const checkRes = await api.post("/dataset", {
                    sql: `SELECT ORD_FAT FROM ORDENS WHERE ORD_CODIGO = ${ordem.ORD_CODIGO}`,
                });
                const ordRow = Array.isArray(checkRes.data) ? checkRes.data[0] : checkRes.data;
                if (Number(ordRow?.ORD_FAT || 0) > 0) {
                    throw new Error(`Esta OS (#${ordem.ORD_CODIGO}) já foi faturada (Fatura #${ordRow.ORD_FAT}).`);
                }
            }
            const repository = new OrdemRepository();
            if (!this.codFatura || this.codFatura <= 0) { this.codFatura = await IncrementaGenerator('GEN_FAT'); }
            ordem.ORD_FAT = this.codFatura;
            ordem.ORD_ESTADO = 'FINALIZADO';
            ordem.ORD_DATAC = FormatDate(new Date());
            this.nomeCliente = ordem.CLI_NOME;
            result = await repository.insereordem(ordem);
            if (ordem.itensOrdEst.length > 0){
                const repositoryDAV = new DAVRepository();
                this.codDAV = await IncrementaGenerator('GEN_DAV');
                await repositoryDAV.insereDAV({
                    DAV_CODIGO: this.codDAV,
                    DAV_CLI: ordem.ORD_CLI,
                    DAV_CLIENTE: ordem.CLI_NOME || '',
                    DAV_CPF_CNPJ: ordem.CLI_CNPJ_CPF || '',
                    DAV_DATA: FormatDate(new Date()),
                    DAV_ESTADO: 2,
                    DAV_FATURA: this.codFatura,
                    DAV_FORMAS_PGM: 'DINHEIRO',
                    DAV_FUN: 1,
                    DAV_FUNCAO: 'ORÇAMENTO',
                    DAV_HORA: horaFormatadaDB(),
                    DAV_NOVO: 1,
                    DAV_VALIDADE: '10 DIAS',
                    DAV_VALOR: ordem.ORD_VALOR,
                    DAV_VENDA: 0,
                });
            }
            return result;
        } catch (error) {
            throw new Error('Erro ao inserir ordem.\n' + String(error))
        }

    }

    async insereItens(model: Object): Promise<boolean> {
        try {
            let result = false;
            const listaOrdEst = model as OrdEstModel[];
            let i = 0;
            for (const ore in listaOrdEst) {
                if (Object.prototype.hasOwnProperty.call(listaOrdEst, ore)) {
                    const ordEst = listaOrdEst[ore];
                    const repository = new OrdemRepository();
                    result = await repository.insereProdutos(ordEst.ORE_ORD, ordEst);                    
                    //insere historico
                    const produtoRepository = new ProdutoRepository();
                    const produto = await produtoRepository.getProdutoPorCodigo(ordEst.ORE_PRO);
                    const qtdItem = Number(ordEst.ORE_QUANTIDADE) || 0;
                    const hisProRepository = new HisProRepository();
                    await hisProRepository.insereHisPro({
                        HP_CODIGO: await IncrementaGenerator('GEN_HP'),
                        HP_DATA: FormatDate(new Date()),
                        HP_DOC: ordEst.ORE_ORD.toString(),
                        HP_ORIGEM: `OS - ${this.nomeCliente || ''}`,
                        HP_PRO: ordEst.ORE_PRO,
                        HP_QUANTIDADE: qtdItem,
                        HP_QUANTIDADEA: Number(produto?.PRO_QUANTIDADE) || 0,
                        HP_TIPO: 'S',
                        HP_TIPO2: 7,
                        HP_VALORC: (Number(produto?.PRO_VALORC) || 0) * qtdItem,
                        HP_VALORCM: (Number(produto?.PRO_VALORCM) || 0) * qtdItem,
                        HP_VALORM: (Number(produto?.PRO_VALORF) || 0) * qtdItem,
                        HP_VALOROP: (Number(produto?.PRO_VALORL) || 0) * qtdItem,
                        HP_VALORV: Number(produto?.PRO_VALORV ?? ordEst.ORE_VALOR) || 0,
                    });
                    //insere DAVPro
                    const repositoryDAV = new DAVRepository();
                    await repositoryDAV.insereDAVPro({
                        DP_CODIGO: await IncrementaGenerator('GEN_DP'),
                        DP_DATA: FormatDate(new Date()),
                        DP_ACRESCIMO: 0,
                        DP_ALIQICMS: ordEst.ORE_ALIQICMS ?? '0',
                        DP_CANCELADO: 'N',
                        DP_DAV: this.codDAV,
                        DP_DESCONTO: 0,
                        DP_EMBALAGEM: ordEst.ORE_EMBALAGEM || 'UN',
                        DP_GTIN: '',
                        DP_LUCRO: 0,
                        DP_NITEM: i++,
                        DP_NOME: (ordEst.ORE_NOME || '').slice(0, LIMITES_TEXTO_OS.DP_NOME),
                        DP_PRO: ordEst.ORE_PRO,
                        DP_QUANTIDADE: qtdItem,
                        DP_SIT_TRIB: '',
                        DP_VALOR: Number(ordEst.ORE_VALOR) || 0,
                        DP_VALORF: Number(ordEst.ORE_VALORF) || 0,
                        DP_VALORL: Number(ordEst.ORE_VALORL) || 0,
                        DP_VALORR: Number(ordEst.ORE_VALORR ?? ordEst.ORE_VALOR) || 0,
                    });
                }
            }
            return result;
        } catch (error) {
            throw new Error('Erro ao inserir itens.\n' + String(error))
        }
    }

    async insereItens2(model?: Object | undefined): Promise<boolean> {
        try {
            let result = false;
            const listOrdSer = model as OrdSerModel[];
            for (const os in listOrdSer) {
                if (Object.prototype.hasOwnProperty.call(listOrdSer, os)) {
                    const ordSer = listOrdSer[os];                    
                    const repository = new OrdemRepository();
                    result = await repository.insereServicos(ordSer.OS_ORD, ordSer);
                }
            }
            return result;
        } catch (error) {
            throw new Error('Erro ao inserir itens.\n' + String(error))
        }
    }

    async inserePedFat(model: PedFatModel): Promise<boolean> {
        try {
            if (!this.codPedFat || this.codPedFat <= 0) { this.codPedFat = await IncrementaGenerator('GEN_PF'); }
            const repository = new PedFatRepository();
            model.PF_CODIGO = this.codPedFat;
            model.PF_FAT = this.codFatura;                        
            const result = await repository.inserePedFat(model);
            //ultima venda cli
            const clienteRepository = new ClientRepository();
            await clienteRepository.setUltimaVendaCliente(FormatDate(new Date()), model.PF_COD_CLI);
            //faturamento
            const faturamentosRepository = new FaturamentosRepository();            
            await faturamentosRepository.insereFaturamentos({
                FAT_CODIGO: this.codFatura,
                FAT_CLI: model.PF_COD_CLI,
                FAT_DATA: FormatDate(new Date()),
                FAT_DESCRICAO: model.PF_COD_PED,
                FAT_JUROS: 0,
                FAT_PARCELAS: model.PF_PARCELAS,
                FAT_TIPO: 3,
                FAT_TIPOPGM: 2,
                FAT_VALOR: model.PF_VALOR,
            });
            return result;
        } catch (error) {
            throw new Error('Erro ao inserir PedFat.\n' + String(error))
        }
    }

    async inserePFParcelas(model: PFParcelaModel[]): Promise<boolean> {
        try {
            let result = false;
            const caixa = await this.ensureCaixa();
            const repository = new PfParcelaRepository();
            for (const pf_parcela_model in model) {
                if (Object.prototype.hasOwnProperty.call(model, pf_parcela_model)) {
                    const pp = model[pf_parcela_model];
                    pp.PP_PF = this.codPedFat;
                    result = await repository.inserepfParcela(pp);
                    //insere recebimento
                    const codRecebimento = await IncrementaGenerator('GEN_REC');
                    const recebimentosRepository = new RecebimentosRepository()
                    await recebimentosRepository.insererecebimentos({
                        REC_CODIGO: codRecebimento,
                        REC_CAI: caixa.CAI_CODIGO,
                        REC_CON: 0,
                        REC_DATAR: FormatDate(new Date()),
                        REC_DESCONTADO: 'N',
                        REC_DESCONTOS: pp.PP_DESCONTOS,
                        REC_DUPLICATA: pp.PP_DUPLICATA,
                        REC_ESTADO: pp.PP_ESTADO, 
                        REC_FAT: this.codFatura,
                        REC_FPG: 0,
                        REC_JUROS: pp.PP_JUROS,
                        REC_SITUACAO: 0,
                        REC_TIPO: pp.DescricaoTipoPgm!,
                        REC_VALOR: pp.PP_VALOR,
                        REC_VENCIMENTO: FormatDate(pp.PP_VENCIMENTO),
                    });
                    //se for a vista insere movimentacao
                    if (pp.PP_TP === 0 || pp.PP_ESTADO === 3){
                        const codMov = await IncrementaGenerator('GEN_MOV');
                        const repositoryMovimentacao = new MovimentacoesRepository();
                        result = await repositoryMovimentacao.insereMovimentacoes({
                            MOV_CODIGO: codMov,
                            MOV_CAI: caixa.CAI_CODIGO,
                            MOV_CON: 0,
                            MOV_CREDITO: pp.PP_VALORPG,
                            MOV_DEBITO: 0,
                            MOV_DATA: FormatDate(new Date()),
                            MOV_DATAHORA: dataHoraFormatadaDB(),
                            MOV_DESCRICAO: `OS - ${this.codFatura} - ${this.nomeCliente!}`,
                            MOV_ESTADO: 'A',
                            MOV_NOME: 'ORDEM',
                            MOV_ORDENA: codMov,
                            MOV_PLANO: '1.6',
                            MOV_SALDOANT: caixa.CAI_VALORD,
                            MOV_TIPO: 2,
                            MOV_TROCO: 0,
                            PDV: 1,
                        });
                        //insere pag_pgm
                        const codRecPgm = await IncrementaGenerator('GEN_RR');
                        const repositoryRecPgm = new RecPgmRepository();
                        result = await repositoryRecPgm.insereRecPgm({
                            RP_CODIGO: codRecPgm,
                            RP_DINHEIRO: pp.PP_VALORPG,
                            RP_DATAPGM: FormatDate(new Date()),
                            RP_CHEQUE: 0,
                            RP_REC: codRecebimento,
                            RP_CAI: caixa.CAI_CODIGO,
                            RP_DESCONTOS: 0,
                            RP_FUN: 1,
                            RP_HORA: horaFormatadaDB(),
                            RP_JUROS: 0,
                            RP_MOV: codMov
                        });
                    }else{
                        const codRecPgm = await IncrementaGenerator('GEN_RR');
                        const repositoryRecPgm = new RecPgmRepository();
                        result = await repositoryRecPgm.insereRecPgm({
                            RP_CODIGO: codRecPgm,
                            RP_DINHEIRO: 0,
                            RP_CHEQUE: 0,
                            RP_REC: codRecebimento,
                        });
                    }
                }
            }
            return result;
        } catch (error) {
            throw new Error('Erro ao inserir PFParcela.\n' + String(error))
        }
    }
}