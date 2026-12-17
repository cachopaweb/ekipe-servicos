import api from "../services/api";
import {
  AbaRelatorio,
  FiltroRelatorioParams,
  ItemRelatorioEmpreitada,
} from "../models/relatorio_model";
import EmpreitadasServicosModel from "../models/empreitada_servicos_model";

const CHUNK_SIZE_IN = 500;

interface OrdemRelatorioRow {
  ORD_CODIGO: number;
  ORD_DATA?: string;
  ORD_ESTADO?: string;
  ORD_VALOR: number;
  ORD_FAT?: number;
  ORD_NFS?: string;
  ORD_OM?: string;
  ORD_PEDIDO_COMPRA?: string;
  ORD_CLI?: number;
  CLI_NOME?: string;
  COORD_OS?: string;
  DATA_VENCIMENTO?: string;
  VALOR_REC_DIR?: number;
}

interface OrdSerRelatorioRow {
  OS_CODIGO: number;
  OS_ORD: number;
  OS_NOME?: string;
  OS_VALOR?: number;
  OS_QUANTIDADE?: number;
  OS_UNIDADE_MED?: string;
}

interface EmpreitadaBasicaRow {
  EMP_CODIGO: number;
  EMP_ORD: number;
}

interface PedFatRelatorioRow {
  PF_COD_PED: number;
  PF_FAT: number;
}

interface RecebimentoResumoRow {
  REC_FAT: number;
  DATA_VENCIMENTO?: string;
  TOTAL_REC: number;
}

interface EmpreitadaRelatorioFullRow {
  EMP_CODIGO: number;
  EMP_ORD: number;
  EMP_FAT?: number;
  EMP_PROTOCOLO?: string;
  EMP_NFS?: string;
  EMP_LOJA?: string;
  EMP_PEDIDO?: string;
  EMP_VALOR: number;
  EMP_DATA_EMISSAO?: string;
  EMP_COORDENADOR?: string;
  ORD_OM?: string;
  ORD_CLI?: number;
  ORD_DATA?: string;
  ORD_ESTADO?: string;
  CLI_NOME?: string;
  FOR_NOME?: string;
  DATA_VENCIMENTO?: string;
  TOTAL_PAG?: number;
  VALOR_RECEBIDO: number;
}

function parseRows<T>(data: unknown): T[] {
  if (!data) return [];
  if (Array.isArray(data)) return data as T[];
  if (typeof data === "object" && Object.keys(data).length > 0) {
    return [data as T];
  }
  return [];
}

function chunkArray<T>(items: T[], size = CHUNK_SIZE_IN): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

async function fetchInChunks<T>(
  ids: number[],
  buildSql: (inList: string) => string
): Promise<T[]> {
  if (ids.length === 0) return [];
  const chunks = chunkArray(ids, CHUNK_SIZE_IN);
  const responses = await Promise.all(
    chunks.map((chunk) =>
      api.post("/dataset", { sql: buildSql(chunk.join(",")) })
    )
  );
  return responses.flatMap((res) => parseRows<T>(res.data));
}

export default class RelatorioRepository {
  async getRelatorioOS(filtros: FiltroRelatorioParams): Promise<ItemRelatorioEmpreitada[]> {
    const dataFiltroExpr = "COALESCE(RV.DATA_VENCIMENTO, ORD.ORD_DATA)";

    const whereClauses: string[] = [
      "UPPER(TRIM(COALESCE(ORD.ORD_ESTADO, ''))) NOT IN ('CANCELADO', 'CANCELADA')",
    ];

    if (filtros.dataInicio && filtros.dataFim) {
      whereClauses.push(
        `(${dataFiltroExpr} BETWEEN '${filtros.dataInicio}' AND '${filtros.dataFim}')`
      );
    } else if (filtros.dataInicio) {
      whereClauses.push(`(${dataFiltroExpr} >= '${filtros.dataInicio}')`);
    } else if (filtros.dataFim) {
      whereClauses.push(`(${dataFiltroExpr} <= '${filtros.dataFim}')`);
    }

    if (filtros.clienteId && filtros.clienteId > 0) {
      whereClauses.push(`ORD.ORD_CLI = ${filtros.clienteId}`);
    }

    if (filtros.coordenador && filtros.coordenador.trim()) {
      const coordEscaped = filtros.coordenador.replace(/'/g, "''").trim().toUpperCase();
      whereClauses.push(`(
        UPPER(TRIM(COALESCE(SOL.SOL_NOME, ''))) = '${coordEscaped}'
        OR UPPER(TRIM(COALESCE(ORD.ORD_SOLICITANTE_NOME, ''))) = '${coordEscaped}'
      )`);
    }

    const whereSql = `WHERE ${whereClauses.join(" AND ")}`;

    const sql = `
      SELECT
        ORD.ORD_CODIGO,
        ORD.ORD_DATA,
        ORD.ORD_ESTADO,
        COALESCE(ORD.ORD_VALOR, 0) AS ORD_VALOR,
        ORD.ORD_FAT,
        ORD.ORD_NFS,
        ORD.ORD_OM,
        ORD.ORD_PEDIDO_COMPRA,
        ORD.ORD_CLI,
        CLI.CLI_NOME,
        COALESCE(NULLIF(TRIM(SOL.SOL_NOME), ''), NULLIF(TRIM(ORD.ORD_SOLICITANTE_NOME), '')) AS COORD_OS,
        RV.DATA_VENCIMENTO,
        COALESCE(RV.VALOR_REC_DIR, 0) AS VALOR_REC_DIR
      FROM ORDENS ORD
      LEFT JOIN CLIENTES CLI ON ORD.ORD_CLI = CLI.CLI_CODIGO
      LEFT JOIN SOLICITANTES SOL ON SOL.SOL_CODIGO = ORD.ORD_SOLICITANTE_ID
      LEFT JOIN (
        SELECT
          REC_FAT,
          COALESCE(MIN(CASE WHEN REC_ESTADO <> 3 THEN REC_VENCIMENTO END), MAX(REC_VENCIMENTO)) AS DATA_VENCIMENTO,
          SUM(CASE WHEN REC_ESTADO = 3 THEN COALESCE(REC_VALOR, 0) ELSE 0 END) AS VALOR_REC_DIR
        FROM RECEBIMENTOS
        WHERE REC_FAT > 0
          AND (REC_SITUACAO IS NULL OR REC_SITUACAO <> -1)
        GROUP BY REC_FAT
      ) RV ON RV.REC_FAT = ORD.ORD_FAT
      ${whereSql}
      ORDER BY ${dataFiltroExpr} DESC, ORD.ORD_CODIGO DESC
    `;

    try {
      const response = await api.post("/dataset", { sql });
      const ordens = parseRows<OrdemRelatorioRow>(response.data);
      if (ordens.length === 0) return [];

      const ordCodigos = Array.from(
        new Set(ordens.map((o) => Number(o.ORD_CODIGO)).filter((c) => c > 0))
      );
      const ordSemFatDir = ordens
        .filter((o) => !(Number(o.ORD_FAT || 0) > 0))
        .map((o) => Number(o.ORD_CODIGO))
        .filter((c) => c > 0);

      const [ordSerRows, pedFatRows] = await Promise.all([
        fetchInChunks<OrdSerRelatorioRow>(
          ordCodigos,
          (inList) => `
            SELECT
              OS_CODIGO,
              OS_ORD,
              OS_NOME,
              COALESCE(OS_VALOR, 0) AS OS_VALOR,
              COALESCE(OS_QUANTIDADE, 0) AS OS_QUANTIDADE,
              OS_UNIDADE_MED
            FROM ORD_SER
            WHERE OS_ORD IN (${inList})
            ORDER BY OS_CODIGO
          `
        ),
        fetchInChunks<PedFatRelatorioRow>(
          ordSemFatDir,
          (inList) => `
            SELECT PF_COD_PED, PF_FAT
            FROM PED_FAT
            WHERE PF_TABELA = 'ORDENS'
              AND PF_COD_PED IN (${inList})
              AND PF_FAT IS NOT NULL
              AND PF_FAT > 0
          `
        ),
      ]);

      const mapOrdSer = new Map<number, EmpreitadasServicosModel[]>();
      for (const s of ordSerRows) {
        const list = mapOrdSer.get(s.OS_ORD) || [];
        list.push({
          ES_CODIGO: s.OS_CODIGO,
          ES_EMP: s.OS_ORD,
          DESCRICAO: s.OS_NOME || "",
          ES_VALOR: Number(s.OS_VALOR || 0),
          ES_QUANTIDADE: Number(s.OS_QUANTIDADE || 0),
          ES_UNIDADE: s.OS_UNIDADE_MED || "UN",
        });
        mapOrdSer.set(s.OS_ORD, list);
      }

      const ordSemServicos = ordCodigos.filter((cod) => (mapOrdSer.get(cod)?.length || 0) === 0);

      const faturasLegadas = Array.from(
        new Set(pedFatRows.map((pf) => Number(pf.PF_FAT)).filter((f) => f > 0))
      );

      const [recLegadoRows, empsFallback] = await Promise.all([
        fetchInChunks<RecebimentoResumoRow>(
          faturasLegadas,
          (inList) => `
            SELECT
              REC_FAT,
              COALESCE(MIN(CASE WHEN REC_ESTADO <> 3 THEN REC_VENCIMENTO END), MAX(REC_VENCIMENTO)) AS DATA_VENCIMENTO,
              SUM(CASE WHEN REC_ESTADO = 3 THEN COALESCE(REC_VALOR, 0) ELSE 0 END) AS TOTAL_REC
            FROM RECEBIMENTOS
            WHERE REC_FAT IN (${inList})
              AND (REC_SITUACAO IS NULL OR REC_SITUACAO <> -1)
            GROUP BY REC_FAT
          `
        ),
        fetchInChunks<EmpreitadaBasicaRow>(
          ordSemServicos,
          (inList) => `
            SELECT EMP_CODIGO, EMP_ORD
            FROM EMPREITADAS
            WHERE EMP_ORD IN (${inList})
            ORDER BY EMP_CODIGO
          `
        ),
      ]);

      const mapRecLegadoPorFat = new Map<number, RecebimentoResumoRow>();
      for (const r of recLegadoRows) {
        mapRecLegadoPorFat.set(Number(r.REC_FAT), r);
      }

      const mapFaturasLegadasPorOS = new Map<number, number[]>();
      for (const pf of pedFatRows) {
        const list = mapFaturasLegadasPorOS.get(pf.PF_COD_PED) || [];
        if (!list.includes(pf.PF_FAT)) list.push(pf.PF_FAT);
        mapFaturasLegadasPorOS.set(pf.PF_COD_PED, list);
      }

      const empParaOS = new Map<number, number>();
      const empCodigosFallback: number[] = [];
      for (const e of empsFallback) {
        if (e.EMP_CODIGO > 0) {
          empParaOS.set(e.EMP_CODIGO, e.EMP_ORD);
          empCodigosFallback.push(e.EMP_CODIGO);
        }
      }

      const empSerFallbackRows = await fetchInChunks<EmpreitadasServicosModel>(
        empCodigosFallback,
        (inList) => `
          SELECT
            ES_CODIGO,
            ES_EMP,
            CAST(ES_DESCRICAO AS VARCHAR(1000)) AS DESCRICAO,
            ES_VALOR,
            ES_QUANTIDADE,
            ES_UNIDADE
          FROM EMPREITADAS_SERVICOS
          WHERE ES_EMP IN (${inList})
          ORDER BY ES_CODIGO
        `
      );

      const mapEmpSerFallbackPorOS = new Map<number, EmpreitadasServicosModel[]>();
      for (const s of empSerFallbackRows) {
        const ordCod = empParaOS.get(s.ES_EMP);
        if (!ordCod) continue;
        const list = mapEmpSerFallbackPorOS.get(ordCod) || [];
        list.push(s);
        mapEmpSerFallbackPorOS.set(ordCod, list);
      }

      return ordens.map((ord) => {
        const servsOS = mapOrdSer.get(ord.ORD_CODIGO) || [];
        const itens =
          servsOS.length > 0
            ? servsOS
            : mapEmpSerFallbackPorOS.get(ord.ORD_CODIGO) || [];

        let dataVencimento = ord.DATA_VENCIMENTO || undefined;
        let valorRecebido = Number(ord.VALOR_REC_DIR || 0);
        const faturasLegadasOS = mapFaturasLegadasPorOS.get(ord.ORD_CODIGO) || [];
        const faturaCodigo =
          Number(ord.ORD_FAT || 0) > 0
            ? Number(ord.ORD_FAT)
            : Number(faturasLegadasOS[0] || 0);

        if (!(Number(ord.ORD_FAT || 0) > 0)) {
          for (const fat of faturasLegadasOS) {
            const resumo = mapRecLegadoPorFat.get(fat);
            if (!resumo) continue;
            valorRecebido += Number(resumo.TOTAL_REC || 0);
            if (resumo.DATA_VENCIMENTO && (!dataVencimento || resumo.DATA_VENCIMENTO < dataVencimento)) {
              dataVencimento = resumo.DATA_VENCIMENTO;
            }
          }
        }

        return {
          EMP_CODIGO: ord.ORD_CODIGO,
          EMP_ORD: ord.ORD_CODIGO,
          ORD_ESTADO: (ord.ORD_ESTADO || "").trim(),
          ORD_FAT: faturaCodigo > 0 ? faturaCodigo : undefined,
          EMP_NFS: (ord.ORD_NFS || "").trim(),
          EMP_PEDIDO: (ord.ORD_PEDIDO_COMPRA || "").trim(),
          EMP_VALOR: Number(ord.ORD_VALOR || 0),
          DATA_VENCIMENTO: dataVencimento,
          EMP_DATA_EMISSAO: ord.ORD_DATA,
          EMP_COORDENADOR: (ord.COORD_OS || "").trim(),
          ORD_OM: (ord.ORD_OM || "").trim(),
          ORD_CLI: ord.ORD_CLI,
          CLI_NOME: ord.CLI_NOME || "",
          VALOR_RECEBIDO: valorRecebido,
          ITENS: itens,
        };
      });
    } catch (error) {
      throw new Error("Erro ao buscar relatório de OS: " + String(error));
    }
  }

  async getRelatorioEmpreitadas(filtros: FiltroRelatorioParams): Promise<ItemRelatorioEmpreitada[]> {
    const dataFiltroExpr = "COALESCE(PG.DATA_VENCIMENTO, EMP.EMP_DATA_EMISSAO, ORD.ORD_DATA)";

    const whereClauses: string[] = [
      "(UPPER(TRIM(COALESCE(ORD.ORD_ESTADO, ''))) NOT IN ('CANCELADO', 'CANCELADA') OR COALESCE(PG.VALOR_PAGO, 0) > 0)",
    ];

    if (filtros.dataInicio && filtros.dataFim) {
      whereClauses.push(
        `(${dataFiltroExpr} BETWEEN '${filtros.dataInicio}' AND '${filtros.dataFim}')`
      );
    } else if (filtros.dataInicio) {
      whereClauses.push(`(${dataFiltroExpr} >= '${filtros.dataInicio}')`);
    } else if (filtros.dataFim) {
      whereClauses.push(`(${dataFiltroExpr} <= '${filtros.dataFim}')`);
    }

    if (filtros.clienteId && filtros.clienteId > 0) {
      whereClauses.push(`ORD.ORD_CLI = ${filtros.clienteId}`);
    }

    if (filtros.fornecedorId && filtros.fornecedorId > 0) {
      whereClauses.push(`EMP.EMP_FOR = ${filtros.fornecedorId}`);
    }

    if (filtros.coordenador && filtros.coordenador.trim()) {
      const coordEscaped = filtros.coordenador.replace(/'/g, "''").trim().toUpperCase();
      whereClauses.push(`UPPER(TRIM(EMP.EMP_COORDENADOR)) = '${coordEscaped}'`);
    }

    const whereSql = `WHERE ${whereClauses.join(" AND ")}`;

    const sql = `
      SELECT
        EMP.EMP_CODIGO,
        EMP.EMP_ORD,
        EMP.EMP_FAT,
        EMP.EMP_PROTOCOLO,
        EMP.EMP_NFS,
        EMP.EMP_LOJA,
        EMP.EMP_PEDIDO,
        COALESCE(EMP.EMP_VALOR, 0) AS EMP_VALOR,
        EMP.EMP_DATA_EMISSAO,
        EMP.EMP_COORDENADOR,
        ORD.ORD_OM,
        ORD.ORD_CLI,
        ORD.ORD_DATA,
        ORD.ORD_ESTADO,
        CLI.CLI_NOME,
        FORN.FOR_NOME,
        PG.DATA_VENCIMENTO,
        COALESCE(PG.TOTAL_PAG, 0) AS TOTAL_PAG,
        COALESCE(PG.VALOR_PAGO, 0) AS VALOR_RECEBIDO
      FROM EMPREITADAS EMP
      JOIN ORDENS ORD ON EMP.EMP_ORD = ORD.ORD_CODIGO
      LEFT JOIN CLIENTES CLI ON ORD.ORD_CLI = CLI.CLI_CODIGO
      LEFT JOIN FORNECEDORES FORN ON FORN.FOR_CODIGO = EMP.EMP_FOR
      LEFT JOIN (
        SELECT
          PAG_FAT2,
          COALESCE(MIN(CASE WHEN PAG_ESTADO <> 3 THEN PAG_VENCIMENTO END), MAX(PAG_VENCIMENTO)) AS DATA_VENCIMENTO,
          SUM(COALESCE(PAG_VALOR, 0)) AS TOTAL_PAG,
          SUM(CASE WHEN PAG_ESTADO = 3 THEN COALESCE(PAG_VALOR, 0) ELSE 0 END) AS VALOR_PAGO
        FROM PAGAMENTOS
        WHERE PAG_FAT2 > 0
          AND (PAG_SITUACAO IS NULL OR PAG_SITUACAO <> -1)
        GROUP BY PAG_FAT2
      ) PG ON PG.PAG_FAT2 = EMP.EMP_FAT
      ${whereSql}
      ORDER BY ${dataFiltroExpr} DESC, EMP.EMP_CODIGO DESC
    `;

    try {
      const response = await api.post("/dataset", { sql });
      const lista = parseRows<EmpreitadaRelatorioFullRow>(response.data);
      if (lista.length === 0) return [];

      const codigos = Array.from(
        new Set(lista.map((item) => Number(item.EMP_CODIGO)).filter((c) => c > 0))
      );

      const todosServicos = await fetchInChunks<EmpreitadasServicosModel>(
        codigos,
        (inList) => `
          SELECT
            ES_CODIGO,
            ES_EMP,
            CAST(ES_DESCRICAO AS VARCHAR(1000)) AS DESCRICAO,
            ES_VALOR,
            ES_QUANTIDADE,
            ES_UNIDADE
          FROM EMPREITADAS_SERVICOS
          WHERE ES_EMP IN (${inList})
          ORDER BY ES_CODIGO
        `
      );

      const mapServicos = new Map<number, EmpreitadasServicosModel[]>();
      for (const s of todosServicos) {
        const list = mapServicos.get(s.ES_EMP) || [];
        list.push(s);
        mapServicos.set(s.ES_EMP, list);
      }

      return lista.map((item) => {
        const itens = mapServicos.get(item.EMP_CODIGO) || [];
        const somaServicos = itens.reduce((acc, s) => acc + Number(s.ES_VALOR || 0), 0);
        const valorEmp = Number(item.EMP_VALOR || 0);
        const totalPag = Number(item.TOTAL_PAG || 0);
        const valorFinal = valorEmp > 0 ? valorEmp : somaServicos > 0 ? somaServicos : totalPag;
        const faturaCodigo = Number(item.EMP_FAT || 0);

        return {
          ...item,
          EMP_VALOR: valorFinal,
          EMP_FAT: faturaCodigo > 0 ? faturaCodigo : undefined,
          DATA_VENCIMENTO: item.DATA_VENCIMENTO || undefined,
          ORD_DATA: item.ORD_DATA,
          ORD_ESTADO: (item.ORD_ESTADO || "").trim(),
          ITENS: itens,
        };
      });
    } catch (error) {
      throw new Error("Erro ao buscar relatório de empreitadas: " + String(error));
    }
  }

  async getFornecedoresParaRelatorio(): Promise<{ CODIGO: number; NOME: string }[]> {
    const sql = `
      SELECT DISTINCT FORN.FOR_CODIGO AS CODIGO, FORN.FOR_NOME AS NOME
      FROM FORNECEDORES FORN
      JOIN EMPREITADAS EMP ON EMP.EMP_FOR = FORN.FOR_CODIGO
      WHERE FORN.FOR_NOME IS NOT NULL
      ORDER BY FORN.FOR_NOME
    `;
    try {
      const response = await api.post("/dataset", { sql });
      return parseRows<{ CODIGO: number; NOME: string }>(response.data);
    } catch {
      return [];
    }
  }

  async getClientesParaRelatorio(aba: AbaRelatorio = "os"): Promise<{ CODIGO: number; NOME: string }[]> {
    const sql =
      aba === "os"
        ? `
          SELECT DISTINCT CLI.CLI_CODIGO AS CODIGO, CLI.CLI_NOME AS NOME
          FROM CLIENTES CLI
          JOIN ORDENS ORD ON ORD.ORD_CLI = CLI.CLI_CODIGO
          WHERE CLI.CLI_NOME IS NOT NULL
            AND UPPER(TRIM(COALESCE(ORD.ORD_ESTADO, ''))) NOT IN ('CANCELADO', 'CANCELADA')
          ORDER BY CLI.CLI_NOME
        `
        : `
          SELECT DISTINCT CLI.CLI_CODIGO AS CODIGO, CLI.CLI_NOME AS NOME
          FROM CLIENTES CLI
          JOIN ORDENS ORD ON ORD.ORD_CLI = CLI.CLI_CODIGO
          JOIN EMPREITADAS EMP ON EMP.EMP_ORD = ORD.ORD_CODIGO
          WHERE CLI.CLI_NOME IS NOT NULL
          ORDER BY CLI.CLI_NOME
        `;
    try {
      const response = await api.post("/dataset", { sql });
      return parseRows<{ CODIGO: number; NOME: string }>(response.data);
    } catch {
      return [];
    }
  }

  async getCoordenadoresParaRelatorio(aba: AbaRelatorio = "os"): Promise<string[]> {
    const sql =
      aba === "os"
        ? `
          SELECT DISTINCT TRIM(UPPER(SOL_NOME)) AS COORD
          FROM SOLICITANTES
          WHERE SOL_NOME IS NOT NULL AND TRIM(SOL_NOME) <> ''
          UNION
          SELECT DISTINCT TRIM(UPPER(ORD_SOLICITANTE_NOME)) AS COORD
          FROM ORDENS
          WHERE ORD_SOLICITANTE_NOME IS NOT NULL AND TRIM(ORD_SOLICITANTE_NOME) <> ''
          ORDER BY 1
        `
        : `
          SELECT DISTINCT TRIM(UPPER(EMP_COORDENADOR)) AS COORD
          FROM EMPREITADAS
          WHERE EMP_COORDENADOR IS NOT NULL AND TRIM(EMP_COORDENADOR) <> ''
          ORDER BY 1
        `;
    try {
      const response = await api.post("/dataset", { sql });
      const lista = parseRows<{ COORD?: string }>(response.data);
      return lista.map((x) => String(x.COORD || "").trim()).filter(Boolean);
    } catch {
      return [];
    }
  }
}
