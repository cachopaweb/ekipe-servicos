import PedFatModel from "@/app/models/ped_fat_model";
import PFParcelaModel from "@/app/models/pf_parcela_model";
import OperacoesStrategy from "../contracts/operacoes_interfaces";
import { VendaModel } from "@/app/models/venda_model";
import VendaRepository from "@/app/repositories/venda_repository";
import CaixaModel from "@/app/models/caixa_model";
import CaixaRepository from "@/app/repositories/caixa_repository";
import { IncrementaGenerator, proximoCodigoGenerator, FormatDate, horaFormatadaDB, dataHoraFormatadaDB } from "@/app/functions/utils";
import ClientRepository from "@/app/repositories/cliente_repository";
import { ClienteModel } from "@/app/models/cliente_model";
import DAVRepository from "@/app/repositories/dav_repository";
import { VenEstModel } from "@/app/models/ven_est_model";
import ProdutoRepository from "@/app/repositories/produto_repository";
import HisProRepository from "@/app/repositories/his_pro_repository";
import PedFatRepository from "@/app/repositories/ped_fat_repository";
import FaturamentosRepository from "@/app/repositories/faturamentos_repository";
import PfParcelaRepository from "@/app/repositories/pf_parcela_repository";
import RecebimentosRepository from "@/app/repositories/recebimentos_repository";
import MovimentacoesRepository from "@/app/repositories/movimentacoes_repository";
import RecPgmRepository from "@/app/repositories/rec_pgm_repository";

export default class OperacaoVenda implements OperacoesStrategy {
  codFatura = 0;
  codPedFat = 0;
  codVenda = 0;
  caixaModel: CaixaModel | undefined;
  private caixaPromise: Promise<CaixaModel | undefined> | null = null;
  clienteModel: ClienteModel | undefined;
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

  constructor() {
    this.caixaPromise = this.getCodigoCaixa();
  }

  async insereOperacao(model: Object): Promise<boolean> {
    try {
      await this.ensureCaixa();
      if (this.codVenda > 0) {
        throw new Error('Esta venda já foi faturada.');
      }
      if (this.codFatura <= 0) {
        await this.getCodigoFatura();
      }
      let result = false;
      const venda = model as VendaModel;
      const vendaRepository = new VendaRepository();
      const novoCodVenda = await proximoCodigoGenerator('GEN_VEN', 'VENDAS', 'VEN_CODIGO');
      this.codVenda = novoCodVenda;
      venda.VEN_CODIGO = novoCodVenda;
      venda.VEN_FAT = this.codFatura;

      const clienteRepository = new ClientRepository();
      this.clienteModel = await clienteRepository.getClienteById(venda.VEN_CLI);

      result = await vendaRepository.insereVenda(venda);

      if (venda.itensVenEst.length > 0) {
        const repositoryDAV = new DAVRepository();
        this.codDAV = await IncrementaGenerator('GEN_DAV');
        await repositoryDAV.insereDAV({
          DAV_CODIGO: this.codDAV,
          DAV_CLI: venda.VEN_CLI,
          DAV_CLIENTE: this.clienteModel?.NOME ?? 'CONSUMIDOR',
          DAV_CPF_CNPJ: this.clienteModel?.CPF_CNPJ ?? '',
          DAV_DATA: FormatDate(new Date()),
          DAV_ESTADO: 2,
          DAV_FATURA: this.codFatura,
          DAV_FORMAS_PGM: 'DINHEIRO',
          DAV_FUN: 1,
          DAV_FUNCAO: 'VENDA',
          DAV_HORA: horaFormatadaDB(),
          DAV_NOVO: 1,
          DAV_VALIDADE: '10 DIAS',
          DAV_VALOR: venda.VEN_VALOR,
          DAV_VENDA: 0,
        });
      }
      return result;
    } catch (error) {
      throw new Error('Erro ao inserir venda.\n' + String(error))
    }
  }

  async insereItens(model: Object): Promise<boolean> {
    try {
      if (this.codVenda <= 0) {
        throw new Error('Código da venda não inicializado.');
      }
      let result = false;
      const listaVenEst = model as VenEstModel[];
      let i = 0;

      for (const ve in listaVenEst) {
        if (Object.prototype.hasOwnProperty.call(listaVenEst, ve)) {
          const venEst = listaVenEst[ve];
          const vendaRepository = new VendaRepository();
          venEst.VE_CODIGO = await proximoCodigoGenerator('GEN_VE', 'VEN_EST', 'VE_CODIGO');
          venEst.VE_VEN = this.codVenda;

          result = await vendaRepository.insereProdutos(venEst);
          //insere historico
          const produtoRepository = new ProdutoRepository();
          const produto = await produtoRepository.getProdutoPorCodigo(venEst.VE_PRO);
          const hisProRepository = new HisProRepository();
          const qtd = Number(venEst.VE_QUANTIDADE) || 0;
          await hisProRepository.insereHisPro({
            HP_CODIGO: await IncrementaGenerator('GEN_HP'),
            HP_DATA: FormatDate(new Date()),
            HP_DOC: venEst.VE_VEN.toString(),
            HP_ORIGEM: `OS - ${this.clienteModel?.NOME ?? 'CONSUMIDOR'}`,
            HP_PRO: venEst.VE_PRO,
            HP_QUANTIDADE: qtd,
            HP_QUANTIDADEA: Number(produto?.PRO_QUANTIDADE ?? 0),
            HP_TIPO: 'S',
            HP_TIPO2: 7,
            HP_VALORC: Number(produto?.PRO_VALORC ?? 0) * qtd,
            HP_VALORCM: Number(produto?.PRO_VALORCM ?? 0) * qtd,
            HP_VALORM: Number(produto?.PRO_VALORF ?? 0) * qtd,
            HP_VALOROP: Number(produto?.PRO_VALORL ?? 0) * qtd,
            HP_VALORV: Number(produto?.PRO_VALORV ?? 0),
          });
          //insere DAVPro
          const repositoryDAV = new DAVRepository();
          await repositoryDAV.insereDAVPro({
            DP_CODIGO: await IncrementaGenerator('GEN_DP'),
            DP_DATA: FormatDate(new Date()),
            DP_ACRESCIMO: 0,
            DP_ALIQICMS: '0',
            DP_CANCELADO: 'N',
            DP_DAV: this.codDAV,
            DP_DESCONTO: 0,
            DP_EMBALAGEM: venEst.VE_EMBALAGEM ?? 'NENHUMA',
            DP_GTIN: '',
            DP_LUCRO: 0,
            DP_NITEM: i++,
            DP_NOME: venEst.VE_NOME,
            DP_PRO: venEst.VE_PRO,
            DP_QUANTIDADE: qtd,
            DP_SIT_TRIB: '',
            DP_VALOR: venEst.VE_VALOR,
            DP_VALORF: venEst.VE_VALORF ?? 0,
            DP_VALORL: venEst.VE_VALORL ?? 0,
            DP_VALORR: venEst.VE_VALORR ?? 0,
          });
        }
      }
      return result;
    } catch (error) {
      throw new Error('Erro ao inserir itens.\n' + String(error))
    }
  }

  insereItens2(model?: Object): Promise<boolean> {
    return Promise.resolve(true);
  }

  async inserePedFat(model: PedFatModel): Promise<boolean> {
    try {
      if (this.codPedFat <= 0) {
        this.codPedFat = await IncrementaGenerator('GEN_PF');
      }
      const repository = new PedFatRepository();
      model.PF_CODIGO = this.codPedFat;
      model.PF_FAT = this.codFatura;
      model.PF_COD_PED = this.codVenda;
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
        FAT_DESCRICAO: this.codVenda,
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
            REC_VENCIMENTO: FormatDate(pp.PP_VENCIMENTO || new Date()),
          });
          //se for a vista insere movimentacao
          if (pp.PP_TP === 0 || pp.PP_ESTADO === 3) {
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
              MOV_DESCRICAO: `VD - ${this.codFatura} - ${this.clienteModel?.NOME ?? 'CONSUMIDOR'}`,
              MOV_ESTADO: 'A',
              MOV_NOME: 'VENDA',
              MOV_ORDENA: codMov,
              MOV_PLANO: '1.1',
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
          } else {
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