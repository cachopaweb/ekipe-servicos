import {
  escapeSqlWrite,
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

export interface ParcelaLegadaPF {
  PP_CODIGO: number;
  PP_PF: number;
  PP_TP: number;
  PP_VALOR: number;
  PP_VENCIMENTO?: string;
  PP_JUROS?: number;
  PP_DESCONTOS?: number;
  PP_DUPLICATA?: string;
  PP_VALORPG?: number;
  PP_ESTADO?: number;
}

export interface ContextoFaturaLegada {
  codFatura: number;
  codigoOrdem: number;
  hasFaturamentos: boolean;
  fatValor: number;
  fatData?: string;
  fatParcelas?: number | null;
  pfCodigo: number;
  pfValor: number;
  pfData?: string;
  pfParcelas?: number | null;
  ordValor: number;
  ordData?: string;
  ordCli: number;
  ordFatAtual: number;
  valorSugerido: number;
  dataSugerida?: string;
  parcelasPF: ParcelaLegadaPF[];
}

export interface RegularizarFaturaLegadaParams {
  codFatura: number;
  codigoOrdem: number;
  clienteCodigo: number;
  clienteNome: string;
  valorFallback: number;
  dataVencimento: string | Date;
  formaPgm: string;
  tipoPgmCodigo?: number;
  tiposPgm?: { TP_CODIGO: number; TP_DESCRICAO: string }[];
  funCodigo?: number;
}

function parseRows<T>(data: unknown): T[] {
  if (!data) return [];
  if (Array.isArray(data)) return data as T[];
  if (typeof data === "object" && Object.keys(data).length > 0) {
    return [data as T];
  }
  return [];
}

function extrairMensagemErroApi(e: unknown): string {
  const err = e as {
    response?: { data?: { error?: string; message?: string } | string };
  };
  const data = err?.response?.data;
  if (typeof data === "string" && data.trim()) {
    return data.trim();
  }
  if (data && typeof data === "object") {
    if (typeof data.error === "string" && data.error.trim()) {
      return data.error.trim();
    }
    if (typeof data.message === "string" && data.message.trim()) {
      return data.message.trim();
    }
  }
  return String(e);
}

function truncarTexto(texto: string | null | undefined, max: number): string {
  return (texto || "").trim().slice(0, max);
}

export default class RecebimentosRepository {
  async insererecebimentos(recebimentos: recebimentosModel): Promise<boolean> {
    try {
      const response = await api.post("/dataset", {
        sql: `UPDATE OR INSERT INTO RECEBIMENTOS (REC_CODIGO, REC_VALOR, REC_VENCIMENTO, REC_ESTADO, REC_DUPLICATA, 
                        REC_FPG, REC_FAT, REC_JUROS, REC_DESCONTOS, REC_CAI, REC_TIPO, REC_CON, REC_DATAR, REC_SITUACAO,
                        REC_DESCONTADO, REC_OBS)
                        VALUES (${recebimentos.REC_CODIGO}, ${recebimentos.REC_VALOR}, '${FormatDate(recebimentos.REC_VENCIMENTO)}', '${recebimentos.REC_ESTADO}', 
                                '${escapeSqlWrite(truncarTexto(recebimentos.REC_DUPLICATA, 30))}', ${recebimentos.REC_FPG}, ${recebimentos.REC_FAT}, ${recebimentos.REC_JUROS},
                                ${recebimentos.REC_DESCONTOS}, ${recebimentos.REC_CAI}, '${escapeSqlWrite(truncarTexto(recebimentos.REC_TIPO, 20))}', ${recebimentos.REC_CON}, 
                                '${FormatDate(recebimentos.REC_DATAR)}', ${recebimentos.REC_SITUACAO}, '${escapeSqlWrite(truncarTexto(recebimentos.REC_DESCONTADO, 2))}', '${escapeSqlWrite(truncarTexto(recebimentos.REC_OBS ?? "", 100))}')
                        MATCHING (REC_CODIGO)`,
      });
      return response.status === 200;
    } catch (e) {
      throw new Error("Erro ao inserir recebimentos. " + extrairMensagemErroApi(e));
    }
  }

  async getRecebimentosByFatura(codFatura: number): Promise<recebimentosModel[]> {
    if (!codFatura || codFatura <= 0) return [];
    try {
      const response = await api.post("/dataset", {
        sql: `SELECT * FROM RECEBIMENTOS WHERE REC_FAT = ${codFatura} ORDER BY REC_DUPLICATA, REC_CODIGO`,
      });
      return parseRows<recebimentosModel>(response.data);
    } catch (e) {
      console.error("Erro ao buscar recebimentos da fatura:", e);
      return [];
    }
  }

  async getContextoFaturaLegada(
    codFatura: number,
    codigoOrdem: number
  ): Promise<ContextoFaturaLegada> {
    const [fatRes, pfRes, ordRes] = await Promise.all([
      api.post("/dataset", {
        sql: `SELECT FIRST 1 FAT_CODIGO, FAT_CLI, FAT_VALOR, FAT_DATA, FAT_PARCELAS
              FROM FATURAMENTOS
              WHERE FAT_CODIGO = ${codFatura}`,
      }),
      api.post("/dataset", {
        sql: `SELECT FIRST 1 PF_CODIGO, PF_FAT, PF_VALOR, PF_DATA, PF_COD_CLI, PF_PARCELAS
              FROM PED_FAT
              WHERE PF_FAT = ${codFatura}
              ORDER BY PF_CODIGO DESC`,
      }),
      api.post("/dataset", {
        sql: `SELECT FIRST 1 ORD_VALOR, ORD_DATA, ORD_CLI, ORD_FAT
              FROM ORDENS
              WHERE ORD_CODIGO = ${codigoOrdem}`,
      }),
    ]);

    const fatRow = parseRows<any>(fatRes.data)[0];
    const pfRow = parseRows<any>(pfRes.data)[0];
    const ordRow = parseRows<any>(ordRes.data)[0];

    const hasFaturamentos = Number(fatRow?.FAT_CODIGO || 0) > 0;
    const fatValor = Number(fatRow?.FAT_VALOR || 0);
    const fatData = fatRow?.FAT_DATA ? String(fatRow.FAT_DATA) : undefined;
    const fatParcelas =
      fatRow?.FAT_PARCELAS !== null && fatRow?.FAT_PARCELAS !== undefined
        ? Number(fatRow.FAT_PARCELAS)
        : null;

    const pfCodigo = Number(pfRow?.PF_CODIGO || 0);
    const pfValor = Number(pfRow?.PF_VALOR || 0);
    const pfData = pfRow?.PF_DATA ? String(pfRow.PF_DATA) : undefined;
    const pfParcelas =
      pfRow?.PF_PARCELAS !== null && pfRow?.PF_PARCELAS !== undefined
        ? Number(pfRow.PF_PARCELAS)
        : null;

    const ordValor = Number(ordRow?.ORD_VALOR || 0);
    const ordData = ordRow?.ORD_DATA ? String(ordRow.ORD_DATA) : undefined;
    const ordCli = Number(ordRow?.ORD_CLI || 0);
    const ordFatAtual = Number(ordRow?.ORD_FAT || 0);

    let parcelasPF: ParcelaLegadaPF[] = [];
    if (pfCodigo > 0) {
      const ppRes = await api.post("/dataset", {
        sql: `SELECT PP_CODIGO, PP_PF, PP_TP, PP_VALOR, PP_VENCIMENTO, PP_JUROS, PP_DESCONTOS, PP_DUPLICATA, PP_VALORPG, PP_ESTADO
              FROM PF_PARCELA
              WHERE PP_PF = ${pfCodigo}
              ORDER BY PP_CODIGO`,
      });
      parcelasPF = parseRows<ParcelaLegadaPF>(ppRes.data);
    }

    const somaParcelas =
      Math.round(
        parcelasPF.reduce((acc, pp) => acc + (Number(pp.PP_VALOR) || 0), 0) * 100
      ) / 100;

    const valorSugerido =
      parcelasPF.length > 0 && somaParcelas > 0
        ? somaParcelas
        : fatValor > 0
        ? fatValor
        : pfValor > 0
        ? pfValor
        : ordValor;

    const dataSugerida =
      parcelasPF[0]?.PP_VENCIMENTO || fatData || pfData || ordData;

    return {
      codFatura,
      codigoOrdem,
      hasFaturamentos,
      fatValor,
      fatData,
      fatParcelas,
      pfCodigo,
      pfValor,
      pfData,
      pfParcelas,
      ordValor,
      ordData,
      ordCli,
      ordFatAtual,
      valorSugerido,
      dataSugerida,
      parcelasPF,
    };
  }

  async regularizarFaturaLegada(
    params: RegularizarFaturaLegadaParams
  ): Promise<{ gerados: number; jaExistia: boolean }> {
    const { codFatura, codigoOrdem } = params;
    if (!codFatura || codFatura <= 0 || !codigoOrdem || codigoOrdem <= 0) {
      throw new Error("Fatura ou Ordem de Serviço inválida para regularização.");
    }

    try {
      const checkRec = await api.post("/dataset", {
        sql: `SELECT COUNT(*) AS QTD FROM RECEBIMENTOS WHERE REC_FAT = ${codFatura}`,
      });
      const recRow = parseRows<{ QTD?: number }>(checkRec.data)[0];
      if (Number(recRow?.QTD || 0) > 0) {
        return { gerados: 0, jaExistia: true };
      }

      const [ctx, caixa] = await Promise.all([
        this.getContextoFaturaLegada(codFatura, codigoOrdem),
        new CaixaRepository().getCodCaixa(1),
      ]);

      if (!caixa?.CAI_CODIGO) {
        throw new Error("Caixa ativo não encontrado para regularizar a fatura.");
      }

      const cliCod = ctx.ordCli > 0 ? ctx.ordCli : params.clienteCodigo || 1;
      const cliNome50 = truncarTexto(params.clienteNome || "CLIENTE", 50);
      const funCodigo = params.funCodigo || 1;
      const caiCodigo = caixa.CAI_CODIGO;
      const dataHoje = FormatDate(new Date());
      const dataFatura = ctx.fatData
        ? FormatDate(ctx.fatData)
        : ctx.pfData
        ? FormatDate(ctx.pfData)
        : dataHoje;

      const formaPadrao = truncarTexto(params.formaPgm || "DINHEIRO", 20);
      const tipoMatchPadrao = params.tiposPgm?.find(
        (t) => t.TP_DESCRICAO.trim().toUpperCase() === formaPadrao.toUpperCase()
      );
      const tpCodigoPadrao =
        params.tipoPgmCodigo !== undefined
          ? params.tipoPgmCodigo
          : tipoMatchPadrao?.TP_CODIGO ?? 0;

      interface TituloParaGerar {
        valor: number;
        duplicata: string;
        vencimento: string;
        tipo: string;
        juros: number;
        descontos: number;
      }

      const titulos: TituloParaGerar[] = [];

      if (ctx.parcelasPF.length > 0) {
        ctx.parcelasPF.forEach((pp, idx) => {
          const valor = Math.round((Number(pp.PP_VALOR) || 0) * 100) / 100;
          if (valor <= 0) return;
          const duplicata = truncarTexto(
            pp.PP_DUPLICATA || `${codFatura}-${idx + 1}/${ctx.parcelasPF.length}`,
            30
          );
          const vencimento = pp.PP_VENCIMENTO
            ? FormatDate(pp.PP_VENCIMENTO)
            : FormatDate(params.dataVencimento || new Date());
          const tipoMatch = params.tiposPgm?.find(
            (t) => Number(t.TP_CODIGO) === Number(pp.PP_TP)
          );
          const tipo = truncarTexto(
            tipoMatch?.TP_DESCRICAO || formaPadrao || "DINHEIRO",
            20
          );
          titulos.push({
            valor,
            duplicata,
            vencimento,
            tipo,
            juros: Number(pp.PP_JUROS) || 0,
            descontos: Number(pp.PP_DESCONTOS) || 0,
          });
        });
        if (titulos.length === 0) {
          throw new Error(
            "As parcelas encontradas em PF_PARCELA possuem valor zerado ou inválido."
          );
        }
      } else {
        const valorUnico =
          Math.round(
            (ctx.valorSugerido > 0
              ? ctx.valorSugerido
              : Number(params.valorFallback || 0)) * 100
          ) / 100;
        if (valorUnico <= 0) {
          throw new Error(
            "Não foi possível determinar um valor maior que zero para gerar o título desta fatura."
          );
        }
        titulos.push({
          valor: valorUnico,
          duplicata: truncarTexto(`${codFatura}-1/1`, 30),
          vencimento: FormatDate(params.dataVencimento || new Date()),
          tipo: formaPadrao || "DINHEIRO",
          juros: 0,
          descontos: 0,
        });
      }

      const valorTotal =
        Math.round(titulos.reduce((acc, t) => acc + t.valor, 0) * 100) / 100;
      const qtdParcelas = titulos.length;

      const pfCodigoFinal =
        ctx.pfCodigo > 0 ? ctx.pfCodigo : await IncrementaGenerator("GEN_PF");
      const codPP =
        ctx.parcelasPF.length === 0 ? await IncrementaGenerator("GEN_PFP") : 0;

      const codigosTitulos = await Promise.all(
        titulos.map(async () => ({
          codRec: await IncrementaGenerator("GEN_REC"),
          codRecPgm: await IncrementaGenerator("GEN_RR"),
        }))
      );

      const statements: string[] = [];

      if (!ctx.hasFaturamentos) {
        statements.push(`
          INSERT INTO FATURAMENTOS (
            FAT_CODIGO, FAT_CLI, FAT_VALOR, FAT_PARCELAS, FAT_JUROS,
            FAT_TIPOPGM, FAT_TIPO, FAT_DESCRICAO, FAT_DATA
          ) VALUES (
            ${codFatura}, ${cliCod}, ${valorTotal}, ${qtdParcelas}, 0,
            2, 3, ${codigoOrdem}, '${dataFatura}'
          );
        `);
      } else if (!ctx.fatParcelas || ctx.fatParcelas <= 0) {
        statements.push(`
          UPDATE FATURAMENTOS
          SET FAT_PARCELAS = ${qtdParcelas}
          WHERE FAT_CODIGO = ${codFatura}
            AND COALESCE(FAT_PARCELAS, 0) = 0;
        `);
      }

      if (ctx.pfCodigo <= 0) {
        statements.push(`
          INSERT INTO PED_FAT (
            PF_CODIGO, PF_DATA, PF_TABELA, PF_COD_PED, PF_CAMPO_FAT, PF_CAMPO_PED,
            PF_CLIENTE, PF_VALOR, PF_VALORPG, PF_COD_CLI, PF_FUN, PF_PARCELAS,
            PF_FAT, PF_VALORB, PF_DESCONTO, PF_DATAC, PF_CAMPO_DATAC, PF_TIPO
          ) VALUES (
            ${pfCodigoFinal}, '${dataFatura}', 'ORDENS', ${codigoOrdem}, 'ORD_FAT', 'ORD_CODIGO',
            '${escapeSqlWrite(cliNome50)}', ${valorTotal}, 0, ${cliCod}, ${funCodigo}, ${qtdParcelas},
            ${codFatura}, ${valorTotal}, 0, '1900-01-01', 'ORD_DATAC', 1
          );
        `);
      } else if (!ctx.pfParcelas || ctx.pfParcelas <= 0) {
        statements.push(`
          UPDATE PED_FAT
          SET PF_PARCELAS = ${qtdParcelas}
          WHERE PF_CODIGO = ${pfCodigoFinal}
            AND COALESCE(PF_PARCELAS, 0) = 0;
        `);
      }

      if (ctx.parcelasPF.length === 0) {
        const t0 = titulos[0];
        statements.push(`
          INSERT INTO PF_PARCELA (
            PP_CODIGO, PP_PF, PP_TP, PP_VALOR, PP_VENCIMENTO,
            PP_JUROS, PP_DESCONTOS, PP_DUPLICATA, PP_VALORPG, PP_ESTADO
          ) VALUES (
            ${codPP}, ${pfCodigoFinal}, ${tpCodigoPadrao}, ${valorTotal}, '${t0.vencimento}',
            0, 0, '${escapeSqlWrite(t0.duplicata)}', 0, 1
          );
        `);
      }

      titulos.forEach((t, idx) => {
        const { codRec, codRecPgm } = codigosTitulos[idx];
        statements.push(`
          INSERT INTO RECEBIMENTOS (
            REC_CODIGO, REC_VALOR, REC_VENCIMENTO, REC_ESTADO, REC_DUPLICATA,
            REC_FPG, REC_FAT, REC_JUROS, REC_DESCONTOS, REC_CAI, REC_TIPO,
            REC_CON, REC_DATAR, REC_SITUACAO, REC_DESCONTADO, REC_OBS
          ) VALUES (
            ${codRec}, ${t.valor}, '${t.vencimento}', 1, '${escapeSqlWrite(t.duplicata)}',
            0, ${codFatura}, ${t.juros}, ${t.descontos}, ${caiCodigo}, '${escapeSqlWrite(t.tipo)}',
            0, '${t.vencimento}', 0, 'N', 'Regularizado de fatura legada'
          );

          INSERT INTO REC_PGM (
            RP_CODIGO, RP_DINHEIRO, RP_CHEQUE, RP_REC
          ) VALUES (
            ${codRecPgm}, 0, 0, ${codRec}
          );
        `);
      });

      if (ctx.ordFatAtual <= 0) {
        statements.push(`
          UPDATE ORDENS
          SET ORD_FAT = ${codFatura}
          WHERE ORD_CODIGO = ${codigoOrdem}
            AND COALESCE(ORD_FAT, 0) = 0;
        `);
      }

      const sql = `
        EXECUTE BLOCK AS
        BEGIN
          ${statements.join("\n")}
        END
      `;

      await api.post("/dataset", { sql });
      return { gerados: titulos.length, jaExistia: false };
    } catch (e) {
      throw new Error(
        "Erro ao regularizar fatura legada: " + extrairMensagemErroApi(e)
      );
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
      const formaLimpa = truncarTexto(
        formaPgm || recebimento.REC_TIPO || "DINHEIRO",
        20
      );
      const descricaoBaixa = truncarTexto(
        `OS - ${recebimento.REC_FAT} - ${clienteNome || ""}`,
        80
      );
      const duplicataLimpa = truncarTexto(recebimento.REC_DUPLICATA, 30);
      const horaAtual = horaFormatadaDB();
      const juros = Number(recebimento.REC_JUROS) || 0;
      const descontos = Number(recebimento.REC_DESCONTOS) || 0;

      const caixaRepo = new CaixaRepository();
      const caixa = await caixaRepo.getCodCaixa(1);
      const caiCodigo = caixa?.CAI_CODIGO || recebimento.REC_CAI || 1;

      const pedFatRes = await api.post("/dataset", {
        sql: `SELECT FIRST 1 PF_CODIGO FROM PED_FAT WHERE PF_FAT = ${recebimento.REC_FAT}`,
      });
      const pfRow = parseRows<{ PF_CODIGO?: number }>(pedFatRes.data)[0];
      const pfCodigo = Number(pfRow?.PF_CODIGO || 0);

      const checkPgm = await api.post("/dataset", {
        sql: `SELECT FIRST 1 RP_CODIGO FROM REC_PGM WHERE RP_REC = ${recebimento.REC_CODIGO}`,
      });
      const pgmRow = parseRows<{ RP_CODIGO?: number }>(checkPgm.data)[0];
      const hasExistingPgm = Boolean(pgmRow?.RP_CODIGO);

      const codMov = await IncrementaGenerator("GEN_MOV");
      const codRecPgm = hasExistingPgm ? 0 : await IncrementaGenerator("GEN_RR");

      const pfParcelaSql =
        pfCodigo > 0 && duplicataLimpa
          ? `UPDATE PF_PARCELA
             SET PP_ESTADO = 3,
                 PP_VALORPG = ${valorRecebido}
             WHERE PP_DUPLICATA = '${escapeSqlWrite(duplicataLimpa)}'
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
              REC_TIPO = '${escapeSqlWrite(formaLimpa)}'
          WHERE REC_CODIGO = ${recebimento.REC_CODIGO}
            AND COALESCE(REC_ESTADO, 0) <> 3;

          IF (ROW_COUNT = 1) THEN
          BEGIN
            ${pfParcelaSql}
            EXECUTE PROCEDURE INSERE_MOVIMENTACAO(
              ${codMov}, ${valorRecebido}, 0, '${escapeSqlWrite(descricaoBaixa)}',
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
      throw new Error("Erro ao dar baixa no recebimento: " + extrairMensagemErroApi(e));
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
      const pfRow = parseRows<{ PF_CODIGO?: number }>(pedFatRes.data)[0];
      const pfCodigo = Number(pfRow?.PF_CODIGO || 0);

      const recPgmRes = await api.post("/dataset", {
        sql: `SELECT FIRST 1 RP_CODIGO, RP_DINHEIRO, RP_CAI FROM REC_PGM WHERE RP_REC = ${recebimento.REC_CODIGO}`,
      });
      const recPgmRow = parseRows<any>(recPgmRes.data)[0];

      const valorEstorno = Number(recPgmRow?.RP_DINHEIRO) || Number(recebimento.REC_VALOR) || 0;
      const dataHoje = FormatDate(new Date());
      const descricaoEstorno = truncarTexto(
        `ESTORNO OS - ${recebimento.REC_FAT} - ${clienteNome || ""}`,
        80
      );
      const duplicataLimpa = truncarTexto(recebimento.REC_DUPLICATA, 30);

      let caiCodigo = Number(recPgmRow?.RP_CAI) || recebimento.REC_CAI || 1;
      let codMovEstorno = 0;
      if (valorEstorno > 0) {
        const caixaRepo = new CaixaRepository();
        const caixa = await caixaRepo.getCodCaixa(1);
        caiCodigo = caixa?.CAI_CODIGO || caiCodigo;
        codMovEstorno = await IncrementaGenerator("GEN_MOV");
      }

      const pfParcelaSql =
        pfCodigo > 0 && duplicataLimpa
          ? `UPDATE PF_PARCELA
             SET PP_ESTADO = 1,
                 PP_VALORPG = 0
             WHERE PP_DUPLICATA = '${escapeSqlWrite(duplicataLimpa)}'
               AND PP_PF = ${pfCodigo};`
          : "";

      const estornoSql =
        valorEstorno > 0
          ? `EXECUTE PROCEDURE INSERE_MOVIMENTACAO(
               ${codMovEstorno}, 0, ${valorEstorno}, '${escapeSqlWrite(descricaoEstorno)}',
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
              REC_DATAR = COALESCE(REC_VENCIMENTO, '${dataHoje}')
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
      throw new Error(
        "Erro ao cancelar baixa do recebimento: " + extrairMensagemErroApi(e)
      );
    }
  }
}
