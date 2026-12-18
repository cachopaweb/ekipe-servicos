import { escapeSql, escapeSqlWrite, FormatDate, horaFormatadaDB, IncrementaGenerator } from "../functions/utils";
import PagamentosModel, {
  EstornarPagamentoParams,
  PagamentoEmpreitadaItem,
  RegistrarPagamentoParams,
} from "../models/pagamentos_model";
import api from "../services/api";

function getRows<T>(data: any): T[] {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (typeof data === "object" && Object.keys(data).length > 0) return [data];
  return [];
}

export default class PagamentosRepository {
  async inserePagamentos(pagamentos: PagamentosModel): Promise<boolean> {
    try {
      const response = await api.post("/dataset", {
        sql: `UPDATE OR INSERT INTO PAGAMENTOS (PAG_CODIGO, PAG_VALOR, PAG_VENCIMENTO, PAG_JUROS, PAG_ESTADO, PAG_DUPLICATA, PAG_FPG,
                        PAG_FAT2, PAG_DESCONTOS, PAG_CAI, PAG_TIPO, PAG_SITUACAO, PAG_OBS, PAG_CON, PAG_DATAC)
                        VALUES (${pagamentos.PAG_CODIGO}, ${pagamentos.PAG_VALOR}, '${FormatDate(pagamentos.PAG_VENCIMENTO)}', ${pagamentos.PAG_JUROS}, ${pagamentos.PAG_ESTADO}, 
                                '${escapeSqlWrite(pagamentos.PAG_DUPLICATA)}', ${pagamentos.PAG_FPG}, ${pagamentos.PAG_FAT2}, ${pagamentos.PAG_DESCONTOS}, ${pagamentos.PAG_CAI}, 
                                '${escapeSqlWrite(pagamentos.PAG_TIPO)}', ${pagamentos.PAG_SITUACAO}, '${escapeSqlWrite(pagamentos.PAG_OBS ?? "")}', ${pagamentos.PAG_CON}, '${FormatDate(pagamentos.PAG_DATAC)}')
                        MATCHING (PAG_CODIGO)`,
      });
      return response.status === 200;
    } catch (e) {
      throw new Error("Erro ao inserir Pagamentos." + String(e));
    }
  }

  async buscaPagamentosEmpreitada(empFat: number): Promise<PagamentoEmpreitadaItem[]> {
    if (!empFat || empFat <= 0) return [];
    try {
      const sql = `
        SELECT 
          PAG.PAG_CODIGO,
          PAG.PAG_VALOR,
          PAG.PAG_VENCIMENTO,
          PAG.PAG_JUROS,
          PAG.PAG_ESTADO,
          PAG.PAG_DUPLICATA,
          PAG.PAG_FPG,
          PAG.PAG_FAT2,
          PAG.PAG_DESCONTOS,
          PAG.PAG_CAI,
          PAG.PAG_TIPO,
          PAG.PAG_SITUACAO,
          PAG.PAG_OBS,
          PGM.PP_CODIGO,
          PGM.PP_DATAPGM,
          PGM.PP_DINHEIRO,
          PGM.PP_HORA
        FROM PAGAMENTOS PAG
        LEFT JOIN PAG_PGM PGM ON PGM.PP_PAG = PAG.PAG_CODIGO
        WHERE PAG.PAG_FAT2 = ${empFat}
        ORDER BY PAG.PAG_CODIGO ASC
      `;
      const response = await api.post("/dataset", { sql });
      return getRows<PagamentoEmpreitadaItem>(response.data);
    } catch (e) {
      throw new Error("Erro ao buscar pagamentos da empreitada: " + String(e));
    }
  }

  async buscaTotalPagoOS(ordCodigo: number): Promise<number> {
    if (!ordCodigo || ordCodigo <= 0) return 0;
    try {
      const sql = `
        SELECT COALESCE(SUM(PAG.PAG_VALOR), 0) AS TOTAL_PAGO
        FROM PAGAMENTOS PAG
        WHERE PAG.PAG_ESTADO = 3
          AND (PAG.PAG_SITUACAO IS NULL OR PAG.PAG_SITUACAO <> -1)
          AND PAG.PAG_FAT2 IN (
            SELECT EMP.EMP_FAT
            FROM EMPREITADAS EMP
            WHERE EMP.EMP_ORD = ${ordCodigo}
              AND EMP.EMP_FAT IS NOT NULL
              AND EMP.EMP_FAT > 0
          )
      `;
      const response = await api.post("/dataset", { sql });
      const rows = getRows<any>(response.data);
      return Number(rows[0]?.TOTAL_PAGO || 0);
    } catch (e) {
      throw new Error("Erro ao buscar total pago da OS: " + String(e));
    }
  }

  async registrarPagamentoEmpreitada(
    params: RegistrarPagamentoParams
  ): Promise<{ codPag: number; codFat: number; success: boolean; isDuplicate: boolean }> {
    const valorCentavos = Math.round((params.valor || 0) * 100);
    if (valorCentavos <= 0) {
      throw new Error("O valor do pagamento deve ser maior que zero.");
    }
    const valorFixed = valorCentavos / 100;
    const dataFormatada = FormatDate(params.data || new Date());

    try {
      const empCheck = await api.post("/dataset", {
        sql: `SELECT EMP_FAT, EMP_VALOR, EMP_NFS, EMP_FOR FROM EMPREITADAS WHERE EMP_CODIGO = ${params.empCodigo}`,
      });
      const empRow = getRows<any>(empCheck.data)[0];
      const dbEmpFat = Number(empRow?.EMP_FAT || 0);
      let currentFat = dbEmpFat > 0 ? dbEmpFat : Number(params.empFat || 0);
      const precisaInicializarFat = currentFat <= 0;

      // Idempotência: verificar se operação com este idempotencyKey já foi registrada (A12)
      if (!precisaInicializarFat && params.idempotencyKey) {
        const checkSql = `
          SELECT FIRST 1 PAG_CODIGO, PAG_VALOR, PAG_FAT2
          FROM PAGAMENTOS
          WHERE PAG_FAT2 = ${currentFat}
            AND PAG_OBS LIKE '%[IDEMP:${escapeSql(params.idempotencyKey)}]%'
        `;
        const checkRes = await api.post("/dataset", { sql: checkSql });
        const existing = getRows<any>(checkRes.data)[0];
        if (existing && existing.PAG_CODIGO) {
          return {
            codPag: existing.PAG_CODIGO,
            codFat: currentFat,
            success: true,
            isDuplicate: true,
          };
        }
      }

      let initFatSql = "";
      if (precisaInicializarFat) {
        currentFat = await IncrementaGenerator("GEN_FAT2");
        const valorTotalEmp = Math.max(Number(empRow?.EMP_VALOR || 0), valorFixed);
        const obsLrc = empRow?.EMP_NFS
          ? `OS ${params.ordCodigo} / NF ${empRow.EMP_NFS}`
          : `OS ${params.ordCodigo}`;
        const rawEmpFor = Number(empRow?.EMP_FOR || params.empFor || 1);
        const codForn = rawEmpFor >= 2000000 ? rawEmpFor - 2000000 : rawEmpFor;
        const codLrc = await IncrementaGenerator("GEN_LRC");

        initFatSql = `
          UPDATE EMPREITADAS
          SET EMP_FAT = ${currentFat}
          WHERE EMP_CODIGO = ${params.empCodigo}
            AND COALESCE(EMP_FAT, 0) = 0;

          IF (ROW_COUNT = 1) THEN
          BEGIN
            INSERT INTO FATURAMENTO2 (FAT2_CODIGO, FAT2_VALOR, FAT2_TIPO, FAT2_TIPOPGM, FAT2_PARCELAS, FAT2_DATA, FAT2_COD_FDTF)
            VALUES (${currentFat}, ${valorTotalEmp}, 2, 2, 1, '${dataFormatada}', ${codForn});

            INSERT INTO LANCAMENTO_REC_CUS (LRC_CODIGO, LRC_CLI_FOR, LRC_DATA, LRC_FAT, LRC_FAT2, LRC_FUN, LRC_HISTORICO, LRC_OBS, LRC_TIPO, LRC_VALOR, LRC_DATAC)
            VALUES (${codLrc}, ${codForn}, '${dataFormatada}', 0, ${currentFat}, ${params.funCodigo || 1}, 'Empreitada da OS ${params.ordCodigo}', '${escapeSqlWrite(obsLrc)}', 'C', ${valorTotalEmp}, '1900-01-01');
        `;
      }

      const codPag = await IncrementaGenerator("GEN_PAG");
      const codPP = await IncrementaGenerator("GEN_PP");
      const duplicata = params.duplicata || `Baixa ${codPag}`;
      const obsTexto = params.idempotencyKey
        ? `[IDEMP:${params.idempotencyKey}] ${params.obs || ""}`.trim()
        : params.obs || "";
      const horaAtual = horaFormatadaDB();

      const insertPagamentosSql = `
        INSERT INTO PAGAMENTOS (
          PAG_CODIGO, PAG_VALOR, PAG_VENCIMENTO, PAG_ESTADO, PAG_DUPLICATA, PAG_TIPO,
          PAG_FAT2, PAG_OBS, PAG_CAI, PAG_FPG, PAG_CON, PAG_DATAC, PAG_SITUACAO, PAG_JUROS, PAG_DESCONTOS
        ) VALUES (
          ${codPag}, ${valorFixed}, '${dataFormatada}', 3, '${escapeSqlWrite(duplicata)}', '${escapeSqlWrite(params.formaPgm || "DINHEIRO")}',
          ${currentFat}, '${escapeSqlWrite(obsTexto)}', 2, 1, -1, '1900-01-01', 0, 0, 0
        );

        INSERT INTO PAG_PGM (
          PP_CODIGO, PP_DATAPGM, PP_DINHEIRO, PP_CHEQUE, PP_PAG, PP_HORA, PP_CAI, PP_FUN, PP_JUROS, PP_DESCONTOS
        ) VALUES (
          ${codPP}, '${dataFormatada}', ${valorFixed}, 0, ${codPag}, '${horaAtual}', 2, ${params.funCodigo || 1}, 0, 0
        );
      `;

      const blockSql = precisaInicializarFat
        ? `
          EXECUTE BLOCK AS
          BEGIN
            ${initFatSql}
            ${insertPagamentosSql}
            END
          END
        `
        : `
          EXECUTE BLOCK AS
          BEGIN
            ${insertPagamentosSql}
          END
        `;

      await api.post("/dataset", { sql: blockSql });

      return {
        codPag,
        codFat: currentFat,
        success: true,
        isDuplicate: false,
      };
    } catch (e) {
      throw new Error("Erro ao registrar pagamento da empreitada: " + String(e));
    }
  }

  async estornarPagamentoEmpreitada(params: EstornarPagamentoParams): Promise<boolean> {
    try {
      const motivoFormatado = `[ESTORNADO em ${FormatDate(new Date())}: ${params.motivo}]`;
      const sql = `
        EXECUTE BLOCK AS
        BEGIN
          UPDATE PAGAMENTOS
          SET PAG_ESTADO = 1,
              PAG_SITUACAO = -1,
              PAG_OBS = COALESCE(PAG_OBS, '') || ' ${escapeSqlWrite(motivoFormatado)}'
          WHERE PAG_CODIGO = ${params.codPag}
            AND PAG_ESTADO = 3;

          IF (ROW_COUNT = 1) THEN
          BEGIN
            UPDATE PAG_PGM
            SET PP_DINHEIRO = 0
            WHERE PP_PAG = ${params.codPag};
          END
        END
      `;
      await api.post("/dataset", { sql });

      return true;
    } catch (e) {
      throw new Error("Erro ao estornar pagamento: " + String(e));
    }
  }

  async darBaixaParcelaEmpreitada(params: {
    codPag: number;
    valor?: number;
    data?: string | Date;
    formaPgm?: string;
    funCodigo?: number;
  }): Promise<boolean> {
    try {
      const dataFormatada = FormatDate(params.data || new Date());
      const horaAtual = horaFormatadaDB();

      const checkPgm = await api.post("/dataset", {
        sql: `SELECT FIRST 1 PP_CODIGO FROM PAG_PGM WHERE PP_PAG = ${params.codPag}`,
      });
      const pgmRows = getRows<any>(checkPgm.data);
      const hasPgm = pgmRows.length > 0 && Boolean(pgmRows[0]?.PP_CODIGO);
      const codPP = hasPgm ? 0 : await IncrementaGenerator("GEN_PP");

      const pgmSql = hasPgm
        ? `UPDATE PAG_PGM
           SET PP_DATAPGM = '${dataFormatada}',
               PP_DINHEIRO = ${params.valor || 0},
               PP_HORA = '${horaAtual}'
           WHERE PP_PAG = ${params.codPag};`
        : `INSERT INTO PAG_PGM (
             PP_CODIGO, PP_DATAPGM, PP_DINHEIRO, PP_CHEQUE, PP_PAG, PP_HORA, PP_CAI, PP_FUN, PP_JUROS, PP_DESCONTOS
           ) VALUES (
             ${codPP}, '${dataFormatada}', ${params.valor || 0}, 0, ${params.codPag}, '${horaAtual}', 2, ${params.funCodigo || 1}, 0, 0
           );`;

      const sql = `
        EXECUTE BLOCK AS
        BEGIN
          UPDATE PAGAMENTOS
          SET PAG_ESTADO = 3,
              PAG_SITUACAO = 0
          WHERE PAG_CODIGO = ${params.codPag}
            AND PAG_ESTADO <> 3;

          IF (ROW_COUNT = 1) THEN
          BEGIN
            ${pgmSql}
          END
        END
      `;
      await api.post("/dataset", { sql });

      return true;
    } catch (e) {
      throw new Error("Erro ao dar baixa na parcela: " + String(e));
    }
  }
}
