import EmpreitadasServicosModel from "./empreitada_servicos_model";

export type AbaRelatorio = "os" | "empreitadas";

export type FiltroStatusPagamento = "nao_pagas" | "faturadas_aberto" | "pagas" | "parciais" | "todas";

export interface ItemRelatorioEmpreitada {
  EMP_CODIGO: number;
  EMP_ORD: number;
  EMP_FAT?: number;
  ORD_ESTADO?: string;
  ORD_FAT?: number;
  ORD_DATA?: string;
  EMP_PROTOCOLO?: string;
  EMP_NFS?: string;
  EMP_LOJA?: string;
  EMP_PEDIDO?: string;
  EMP_VALOR: number;
  EMP_DATA_EMISSAO?: string;
  DATA_VENCIMENTO?: string;
  EMP_COORDENADOR?: string;
  ORD_OM?: string;
  ORD_CLI?: number;
  CLI_NOME?: string;
  FOR_NOME?: string;
  VALOR_RECEBIDO: number;
  ITENS?: EmpreitadasServicosModel[];
}

export interface FiltroRelatorioParams {
  dataInicio?: string;
  dataFim?: string;
  clienteId?: number;
  fornecedorId?: number;
  coordenador?: string;
}
