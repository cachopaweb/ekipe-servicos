import api from "../services/api";
import { SolicitanteModel } from "../models/solicitante_model";
import { escapeSqlWrite, isUniqueConstraintError } from "../functions/utils";

export default class SolicitanteRepository {
  async getSolicitantes(incluirInativos: boolean = false): Promise<SolicitanteModel[]> {
    try {
      const filtroAtivo = incluirInativos ? "" : "WHERE SOL_ATIVO = 'S'";
      const sql = `
        SELECT SOL_CODIGO, SOL_NOME, SOL_TELEFONE, SOL_REGIAO, SOL_ATIVO
        FROM SOLICITANTES
        ${filtroAtivo}
        ORDER BY SOL_NOME ASC
      `;
      const response = await api.post("/dataset", { sql });
      if (Array.isArray(response.data)) {
        return response.data;
      } else if (response.data && response.data.SOL_CODIGO) {
        return [response.data];
      }
      return [];
    } catch (error) {
      console.error("Erro ao buscar solicitantes:", error);
      return [];
    }
  }

  async salvaSolicitante(model: Partial<SolicitanteModel>): Promise<SolicitanteModel> {
    try {
      const isEdicao = Boolean(model.SOL_CODIGO && model.SOL_CODIGO > 0);
      let codigo = isEdicao ? Math.trunc(Number(model.SOL_CODIGO)) : 0;

      const nomeLimpo = escapeSqlWrite((model.SOL_NOME || "").trim().toUpperCase());
      const foneLimpo = escapeSqlWrite((model.SOL_TELEFONE || "").trim());
      const regiaoLimpo = escapeSqlWrite((model.SOL_REGIAO || "").trim().toUpperCase());
      const ativoFlag: "S" | "N" =
        model.SOL_ATIVO && model.SOL_ATIVO.trim().toUpperCase() === "N" ? "N" : "S";

      if (isEdicao) {
        const sqlBlock = `
          EXECUTE BLOCK AS
          BEGIN
            UPDATE SOLICITANTES
            SET SOL_NOME = '${nomeLimpo}',
                SOL_TELEFONE = '${foneLimpo}',
                SOL_REGIAO = '${regiaoLimpo}',
                SOL_ATIVO = '${ativoFlag}'
            WHERE SOL_CODIGO = ${codigo};

            UPDATE ORDENS
            SET ORD_SOLICITANTE_NOME = '${nomeLimpo}'
            WHERE ORD_SOLICITANTE_ID = ${codigo};
          END
        `;
        await api.post("/dataset", { sql: sqlBlock });
      } else {
        for (let tentativa = 0; tentativa < 2; tentativa++) {
          const resMax = await api.post("/dataset", {
            sql: "SELECT COALESCE(MAX(SOL_CODIGO), 0) + 1 AS NOVO_COD FROM SOLICITANTES",
          });
          const maxVal = Array.isArray(resMax.data)
            ? resMax.data[0]?.NOVO_COD
            : resMax.data?.NOVO_COD;
          codigo = parseInt(String(maxVal || 1), 10);

          const sqlInsert = `
            INSERT INTO SOLICITANTES (
              SOL_CODIGO,
              SOL_NOME,
              SOL_TELEFONE,
              SOL_REGIAO,
              SOL_ATIVO
            ) VALUES (
              ${codigo},
              '${nomeLimpo}',
              '${foneLimpo}',
              '${regiaoLimpo}',
              '${ativoFlag}'
            )
          `;
          try {
            await api.post("/dataset", { sql: sqlInsert });
            break;
          } catch (err) {
            if (tentativa === 0 && isUniqueConstraintError(err)) {
              continue;
            }
            throw err;
          }
        }
      }

      return {
        SOL_CODIGO: codigo,
        SOL_NOME: (model.SOL_NOME || "").trim().toUpperCase(),
        SOL_TELEFONE: model.SOL_TELEFONE || "",
        SOL_REGIAO: (model.SOL_REGIAO || "").trim().toUpperCase(),
        SOL_ATIVO: ativoFlag,
      };
    } catch (error) {
      console.error("Erro ao salvar solicitante:", error);
      throw new Error("Não foi possível salvar o solicitante.");
    }
  }

  async alterarStatusSolicitante(codigo: number, ativo: "S" | "N"): Promise<void> {
    const codInt = Math.trunc(Number(codigo));
    if (!Number.isFinite(codInt) || codInt <= 0) {
      throw new Error("Código do solicitante inválido.");
    }

    const flag = ativo === "S" ? "S" : "N";
    try {
      const sql = `
        UPDATE SOLICITANTES
        SET SOL_ATIVO = '${flag}'
        WHERE SOL_CODIGO = ${codInt}
      `;
      await api.post("/dataset", { sql });
    } catch (error) {
      console.error("Erro ao alterar status do solicitante:", error);
      throw new Error(
        flag === "S"
          ? "Não foi possível reativar o solicitante."
          : "Não foi possível inativar o solicitante."
      );
    }
  }

  async excluirSolicitante(codigo: number): Promise<void> {
    return this.alterarStatusSolicitante(codigo, "N");
  }
}
