import {
  escapeSql,
  FormatDate,
  horaFormatadaDB,
  IncrementaGenerator,
} from "../functions/utils";
import recebimentosModel from "../models/recebimentos_model";
import api from "../services/api";
import CaixaRepository from "./caixa_repository";

export interface DarBaixaRecebimentoParams {
  recebimento: recebimentosModel;
  dataPagamento: string | Date;
  formaPgm: string;
  clienteNome: string;
  funCodigo?: number;
}

export interface CancelarBaixaRecebimentoParams {
  recebimento: recebimentosModel;
  clienteNome: string;
  funCodigo?: number;
}

function sanitizarTextoExecSql(texto: string): string {
  // Evita que UnitDataset.Controller interprete 'SELECT' no nome do cliente como Query.Open()
  return (texto || "").replace(/select/gi, "S.ELECT");
}

export default class RecebimentosRepository {
  async insererecebimentos(recebimentos: recebimentosModel): Promise<boolean> {
    try {
      const response = await api.post("/dataset", {
        sql: `UPDATE OR INSERT INTO RECEBIMENTOS (REC_CODIGO, REC_VALOR, REC_VENCIMENTO, REC_ESTADO, REC_DUPLICATA, 
                        REC_FPG, REC_FAT, REC_JUROS, REC_DESCONTOS, REC_CAI, REC_TIPO, REC_CON, REC_DATAR, REC_SITUACAO,
                        REC_DESCONTADO, REC_OBS)
                        VALUES (${recebimentos.REC_CODIGO}, ${recebimentos.REC_VALOR}, '${FormatDate(recebimentos.REC_VENCIMENTO)}', '${recebimentos.REC_ESTADO}', 
                                '${escapeSql(recebimentos.REC_DUPLICATA)}', ${recebimentos.REC_FPG}, ${recebimentos.REC_FAT}, ${recebimentos.REC_JUROS},
                                ${recebimentos.REC_DESCONTOS}, ${recebimentos.REC_CAI}, '${escapeSql(recebimentos.REC_TIPO)}', ${recebimentos.REC_CON}, 
                                '${FormatDate(recebimentos.REC_DATAR)}', ${recebimentos.REC_SITUACAO}, '${escapeSql(recebimentos.REC_DESCONTADO)}', '${escapeSql(recebimentos.REC_OBS ?? "")}')
                        MATCHING (REC_CODIGO)`,
      });
      return response.status === 200;
    } catch (e) {
      throw new Error("Erro ao inserir recebimentos." + String(e));
    }
  }

  async getRecebimentosByFatura(codFatura: number): Promise<recebimentosModel[]> {
    if (!codFatura || codFatura <= 0) return [];
    try {
      const response = await api.post("/dataset", {
        sql: `SELECT * FROM RECEBIMENTOS WHERE REC_FAT = ${codFatura} ORDER BY REC_DUPLICATA, REC_CODIGO`,
      });
      if (Array.isArray(response.data)) {
        return response.data;
      } else if (
        response.data &&
        typeof response.data === "object" &&
        Object.keys(response.data).length > 0
      ) {
        return [response.data];
      }
      return [];
    } catch (e) {
      console.error("Erro ao buscar recebimentos da fatura:", e);
      return [];
    }
  }

  async darBaixaRecebimento(params: DarBaixaRecebimentoParams): Promise<boolean> {
    const { recebimento, dataPagamento, formaPgm, clienteNome, funCodigo = 1 } = params;
    if (!recebimento || !recebimento.REC_CODIGO) {
      throw new Error("Recebimento inválido para baixa.");
    }
    if (Number(recebimento.REC_ESTADO) === 3) {
      return true;
    }

    try {
      const dataFormatada = FormatDate(dataPagamento || new Date());
      const valorRecebido = Number(recebimento.REC_VALOR) || 0;
      const formaLimpa = sanitizarTextoExecSql(
        (formaPgm || recebimento.REC_TIPO || "DINHEIRO").trim()
      );
      const descricaoBaixa = sanitizarTextoExecSql(
        `OS - ${recebimento.REC_FAT} - ${clienteNome || ""}`
      );
      const horaAtual = horaFormatadaDB();
      const juros = Number(recebimento.REC_JUROS) || 0;
      const descontos = Number(recebimento.REC_DESCONTOS) || 0;

      const caixaRepo = new CaixaRepository();
      const caixa = await caixaRepo.getCodCaixa(1);
      const caiCodigo = caixa?.CAI_CODIGO || recebimento.REC_CAI || 1;

      const pedFatRes = await api.post("/dataset", {
        sql: `SELECT FIRST 1 PF_CODIGO FROM PED_FAT WHERE PF_FAT = ${recebimento.REC_FAT}`,
      });
      const pfCodigo = Array.isArray(pedFatRes.data)
        ? Number(pedFatRes.data[0]?.PF_CODIGO || 0)
        : Number(pedFatRes.data?.PF_CODIGO || 0);

      const checkPgm = await api.post("/dataset", {
        sql: `SELECT FIRST 1 RP_CODIGO FROM REC_PGM WHERE RP_REC = ${recebimento.REC_CODIGO}`,
      });
      const hasExistingPgm =
        Array.isArray(checkPgm.data)
          ? checkPgm.data.length > 0 && Boolean(checkPgm.data[0]?.RP_CODIGO)
          : Boolean(checkPgm.data && typeof checkPgm.data === "object" && checkPgm.data.RP_CODIGO);

      const codMov = await IncrementaGenerator("GEN_MOV");
      const codRecPgm = hasExistingPgm ? 0 : await IncrementaGenerator("GEN_RR");

      const pfParcelaSql =
        pfCodigo > 0
          ? `UPDATE PF_PARCELA
             SET PP_ESTADO = 3,
                 PP_VALORPG = ${valorRecebido}
             WHERE PP_DUPLICATA = '${escapeSql(sanitizarTextoExecSql(recebimento.REC_DUPLICATA))}'
               AND PP_PF = ${pfCodigo};`
          : "";

      const recPgmSql = hasExistingPgm
        ? `UPDATE REC_PGM
           SET RP_DATAPGM = '${dataFormatada}',
               RP_DINHEIRO = ${valorRecebido},
               RP_CHEQUE = 0,
               RP_HORA = '${horaAtual}',
               RP_FUN = ${funCodigo},
               RP_CAI = ${caiCodigo},
               RP_MOV = ${codMov},
               RP_JUROS = ${juros},
               RP_DESCONTOS = ${descontos}
           WHERE RP_REC = ${recebimento.REC_CODIGO};`
        : `INSERT INTO REC_PGM (
             RP_CODIGO, RP_DATAPGM, RP_DINHEIRO, RP_CHEQUE, RP_REC, RP_HORA,
             RP_FUN, RP_CAI, RP_MOV, RP_JUROS, RP_DESCONTOS
           ) VALUES (
             ${codRecPgm}, '${dataFormatada}', ${valorRecebido}, 0, ${recebimento.REC_CODIGO}, '${horaAtual}',
             ${funCodigo}, ${caiCodigo}, ${codMov}, ${juros}, ${descontos}
           );`;

      const sql = `
        EXECUTE BLOCK AS
        BEGIN
          UPDATE RECEBIMENTOS
          SET REC_ESTADO = 3,
              REC_SITUACAO = 0,
              REC_DATAR = '${dataFormatada}',
              REC_TIPO = '${escapeSql(formaLimpa)}'
          WHERE REC_CODIGO = ${recebimento.REC_CODIGO}
            AND REC_ESTADO <> 3;

          IF (ROW_COUNT = 1) THEN
          BEGIN
            ${pfParcelaSql}
            EXECUTE PROCEDURE INSERE_MOVIMENTACAO(
              ${codMov}, ${valorRecebido}, 0, '${escapeSql(descricaoBaixa)}',
              '2', '${dataFormatada}', 0, '${dataFormatada}', '1.6', 'ORDEM',
              ${caiCodigo}, 0, '1'
            );
            ${recPgmSql}
          END
        END
      `;

      await api.post("/dataset", { sql });
      return true;
    } catch (e) {
      throw new Error("Erro ao dar baixa no recebimento: " + String(e));
    }
  }

  async cancelarBaixaRecebimento(params: CancelarBaixaRecebimentoParams): Promise<boolean> {
    const { recebimento, clienteNome } = params;
    if (!recebimento || !recebimento.REC_CODIGO) {
      throw new Error("Recebimento inválido para cancelar baixa.");
    }
    if (Number(recebimento.REC_ESTADO) !== 3) {
      return true;
    }

    try {
      const pedFatRes = await api.post("/dataset", {
        sql: `SELECT FIRST 1 PF_CODIGO FROM PED_FAT WHERE PF_FAT = ${recebimento.REC_FAT}`,
      });
      const pfCodigo = Array.isArray(pedFatRes.data)
        ? Number(pedFatRes.data[0]?.PF_CODIGO || 0)
        : Number(pedFatRes.data?.PF_CODIGO || 0);

      const recPgmRes = await api.post("/dataset", {
        sql: `SELECT FIRST 1 RP_CODIGO, RP_DINHEIRO, RP_CAI FROM REC_PGM WHERE RP_REC = ${recebimento.REC_CODIGO}`,
      });
      const recPgmRow = Array.isArray(recPgmRes.data)
        ? recPgmRes.data[0]
        : recPgmRes.data;

      const valorEstorno = Number(recPgmRow?.RP_DINHEIRO) || Number(recebimento.REC_VALOR) || 0;
      const dataHoje = FormatDate(new Date());
      const descricaoEstorno = sanitizarTextoExecSql(
        `ESTORNO OS - ${recebimento.REC_FAT} - ${clienteNome || ""}`
      );

      let caiCodigo = Number(recPgmRow?.RP_CAI) || recebimento.REC_CAI || 1;
      if (valorEstorno > 0) {
        const caixaRepo = new CaixaRepository();
        const caixa = await caixaRepo.getCodCaixa(1);
        caiCodigo = caixa?.CAI_CODIGO || caiCodigo;
      }

      const pfParcelaSql =
        pfCodigo > 0
          ? `UPDATE PF_PARCELA
             SET PP_ESTADO = 1,
                 PP_VALORPG = 0
             WHERE PP_DUPLICATA = '${escapeSql(sanitizarTextoExecSql(recebimento.REC_DUPLICATA))}'
               AND PP_PF = ${pfCodigo};`
          : "";

      const estornoSql =
        valorEstorno > 0
          ? `EXECUTE PROCEDURE INSERE_MOVIMENTACAO(
               GEN_ID(GEN_MOV, 1) + 1, 0, ${valorEstorno}, '${escapeSql(descricaoEstorno)}',
               '2', '${dataHoje}', 0, '${dataHoje}', '1.6', 'ORDEM',
               ${caiCodigo}, 0, '1'
             );`
          : "";

      const sql = `
        EXECUTE BLOCK AS
        BEGIN
          UPDATE RECEBIMENTOS
          SET REC_ESTADO = 1,
              REC_SITUACAO = 0,
              REC_DATAR = REC_VENCIMENTO
          WHERE REC_CODIGO = ${recebimento.REC_CODIGO}
            AND REC_ESTADO = 3;

          IF (ROW_COUNT = 1) THEN
          BEGIN
            ${pfParcelaSql}
            ${estornoSql}
            UPDATE REC_PGM
            SET RP_DATAPGM = NULL,
                RP_DINHEIRO = 0,
                RP_CHEQUE = 0,
                RP_HORA = NULL,
                RP_MOV = NULL
            WHERE RP_REC = ${recebimento.REC_CODIGO};
          END
        END
      `;

      await api.post("/dataset", { sql });
      return true;
    } catch (e) {
      throw new Error("Erro ao cancelar baixa do recebimento: " + String(e));
    }
  }
}
