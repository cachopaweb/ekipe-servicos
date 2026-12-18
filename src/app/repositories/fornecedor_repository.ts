import { escapeSql, escapeSqlWrite, FormatDate, GeraCodigo, isUniqueConstraintError } from "../functions/utils";

import { EstadoFornecedor, FornecedorModel } from "../models/fornecedor_model";
import api from "../services/api";

function numIntSeguro(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

function cidSql(val: unknown): string {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? String(Math.trunc(n)) : "NULL";
}

const CAMPOS_LISTAGEM_FORNECEDOR = `FOR_CODIGO AS CODIGO, FOR_NOME AS NOME, FOR_CNPJ_CPF AS CPF_CNPJ,
  FOR_FONE AS FONE, FOR_CELULAR AS CELULAR, FOR_ENDERECO AS ENDERECO, FOR_END_NUMERO AS END_NUMERO, FOR_ESTADO AS ESTADO`;

export default class FornecedorRepository {
  private async executarConsultaLista(sql: string, mensagemErro: string): Promise<FornecedorModel[]> {
    try {
      const response = await api.post("/dataset", { sql });
      const raw = response.data;
      const lista = Array.isArray(raw) ? raw : raw ? [raw] : [];
      return lista.filter(
        (item): item is FornecedorModel =>
          Boolean(
            item &&
              typeof item === "object" &&
              "CODIGO" in item &&
              item.CODIGO !== undefined &&
              item.CODIGO !== null
          )
      );
    } catch {
      throw new Error(mensagemErro);
    }
  }

  async setFornecedor(fornecedor: FornecedorModel, isNovo?: boolean): Promise<boolean> {
    try {
      const deveInserir = Boolean(isNovo) || !fornecedor.CODIGO || numIntSeguro(fornecedor.CODIGO) <= 0;

      if (!deveInserir) {
        const sql = `UPDATE FORNECEDORES SET
            FOR_NOME = '${escapeSqlWrite(fornecedor.NOME)}',
            FOR_ENDERECO = '${escapeSqlWrite(fornecedor.ENDERECO ?? "")}',
            FOR_BAIRRO = '${escapeSqlWrite(fornecedor.BAIRRO ?? "")}',
            FOR_CIDADE = '${escapeSqlWrite(fornecedor.CIDADE ?? "")}',
            FOR_CEP = '${escapeSqlWrite(fornecedor.CEP ?? "")}',
            FOR_FONE = '${escapeSqlWrite(fornecedor.FONE ?? "")}',
            FOR_CONTATO = '${escapeSqlWrite(fornecedor.CONTATO ?? "")}',
            FOR_EMAIL = '${escapeSqlWrite(fornecedor.EMAIL ?? "")}',
            FOR_CELULAR = '${escapeSqlWrite(fornecedor.CELULAR ?? "")}',
            FOR_OBS = '${escapeSqlWrite(fornecedor.OBS ?? "")}',
            FOR_CNPJ_CPF = '${escapeSqlWrite(fornecedor.CPF_CNPJ ?? "")}',
            FOR_INSC_ESTADUAL = '${escapeSqlWrite(fornecedor.INSCRICAOESTADUAL ?? "")}',
            FOR_INSC_MUNICIPAL = '${escapeSqlWrite(fornecedor.INSCRICAOMUNICIPAL ?? "")}',
            FOR_END_NUMERO = ${numIntSeguro(fornecedor.END_NUMERO)},
            FOR_TIPO = '${escapeSqlWrite(fornecedor.TIPO ?? "")}',
            FOR_SUFRAMA = '${escapeSqlWrite(fornecedor.SUFRAMA ?? "")}',
            FOR_INDIC_IE = '${escapeSqlWrite(fornecedor.INDICEIE ?? "")}',
            FOR_CID = ${cidSql(fornecedor.CODCIDADE)},
            FOR_RAZAO_SOCIAL = '${escapeSqlWrite(fornecedor.RAZAOSOCIAL ?? "")}',
            FOR_FANTASIA = '${escapeSqlWrite(fornecedor.NOME ?? "")}',
            FOR_ESTADO = '${escapeSqlWrite(fornecedor.ESTADO ?? "ATIVO")}',
            FOR_LATITUDE = '${escapeSqlWrite(fornecedor.LATITUDE ?? "")}',
            FOR_LONGITUDE = '${escapeSqlWrite(fornecedor.LONGITUDE ?? "")}'
          WHERE FOR_CODIGO = ${numIntSeguro(fornecedor.CODIGO)}`;
        const response = await api.post("/dataset", { sql });
        return response.status === 200;
      }

      const dataHoje = FormatDate(new Date());
      for (let tentativa = 0; tentativa < 2; tentativa++) {
        const codigo = await GeraCodigo("FORNECEDORES", "FOR_CODIGO");
        const sql = `INSERT INTO FORNECEDORES (FOR_CODIGO, FOR_NOME, FOR_ENDERECO, FOR_BAIRRO, FOR_CIDADE, FOR_CEP,
                                      FOR_FONE, FOR_CONTATO, FOR_EMAIL, FOR_DATAC, FOR_CELULAR,
                                      FOR_OBS, FOR_CNPJ_CPF, FOR_INSC_ESTADUAL, FOR_INSC_MUNICIPAL,
                                      FOR_END_NUMERO, FOR_TIPO, FOR_SUFRAMA, FOR_INDIC_IE,
                                      FOR_CID, FOR_RAZAO_SOCIAL, FOR_FANTASIA, FOR_ESTADO, FOR_LATITUDE, FOR_LONGITUDE)
                                VALUES (${codigo}, '${escapeSqlWrite(fornecedor.NOME)}', '${escapeSqlWrite(fornecedor.ENDERECO ?? "")}', '${escapeSqlWrite(fornecedor.BAIRRO ?? "")}', '${escapeSqlWrite(fornecedor.CIDADE ?? "")}', '${escapeSqlWrite(fornecedor.CEP ?? "")}',
                                '${escapeSqlWrite(fornecedor.FONE ?? "")}', '${escapeSqlWrite(fornecedor.CONTATO ?? "")}', '${escapeSqlWrite(fornecedor.EMAIL ?? "")}', '${dataHoje}', '${escapeSqlWrite(fornecedor.CELULAR ?? "")}',
                                '${escapeSqlWrite(fornecedor.OBS ?? "")}', '${escapeSqlWrite(fornecedor.CPF_CNPJ ?? "")}', '${escapeSqlWrite(fornecedor.INSCRICAOESTADUAL ?? "")}', '${escapeSqlWrite(fornecedor.INSCRICAOMUNICIPAL ?? "")}', ${numIntSeguro(fornecedor.END_NUMERO)},
                                '${escapeSqlWrite(fornecedor.TIPO ?? "")}', '${escapeSqlWrite(fornecedor.SUFRAMA ?? "")}', '${escapeSqlWrite(fornecedor.INDICEIE ?? "")}', ${cidSql(fornecedor.CODCIDADE)}, '${escapeSqlWrite(fornecedor.RAZAOSOCIAL ?? "")}', '${escapeSqlWrite(fornecedor.NOME ?? "")}',
                                '${escapeSqlWrite(fornecedor.ESTADO ?? "ATIVO")}', '${escapeSqlWrite(fornecedor.LATITUDE ?? "")}', '${escapeSqlWrite(fornecedor.LONGITUDE ?? "")}')`;
        try {
          const response = await api.post("/dataset", { sql });
          if (response.status === 200) {
            fornecedor.CODIGO = codigo;
            return true;
          }
          return false;
        } catch (err) {
          if (tentativa === 0 && isUniqueConstraintError(err)) {
            continue;
          }
          throw err;
        }
      }
      return false;
    } catch (error) {
      throw new Error("erro ao salvar fornecedor.\n" + String(error));
    }
  }

  async setEstadoFornecedor(codigo: number, novoEstado: EstadoFornecedor): Promise<boolean> {
    try {
      const sql = `UPDATE FORNECEDORES SET FOR_ESTADO = '${novoEstado}' WHERE FOR_CODIGO = ${codigo}`;
      const response = await api.post("/dataset", { sql });
      return response.status === 200;
    } catch (error) {
      throw new Error("erro ao alterar status do fornecedor.\n" + String(error));
    }
  }

  async getAllFornecedores(): Promise<FornecedorModel[]> {
    const sql = `SELECT ${CAMPOS_LISTAGEM_FORNECEDOR}, FOR_RAZAO_SOCIAL AS RAZAOSOCIAL, FOR_LATITUDE AS LATITUDE, FOR_LONGITUDE AS LONGITUDE FROM FORNECEDORES WHERE UPPER(TRIM(COALESCE(FOR_ESTADO, ''))) <> 'INATIVO'`;
    return this.executarConsultaLista(sql, "erro ao buscar Fornecedores");
  }

  async getFornecedoresPorObs(busca: string): Promise<FornecedorModel[]> {
    const sql = `SELECT ${CAMPOS_LISTAGEM_FORNECEDOR} FROM FORNECEDORES WHERE (FOR_OBS LIKE '%${escapeSql(busca.toUpperCase())}%')`;
    return this.executarConsultaLista(sql, "erro ao buscar Fornecedores");
  }

  async getFornecedoresPorCidade(busca: number): Promise<FornecedorModel[]> {
    const sql = `SELECT ${CAMPOS_LISTAGEM_FORNECEDOR} FROM FORNECEDORES WHERE (FOR_CID = '${busca}')`;
    return this.executarConsultaLista(sql, "erro ao buscar Fornecedores");
  }

  async getFornecedoresPorNomeFantasia(busca: string): Promise<FornecedorModel[]> {
    const sql = `SELECT ${CAMPOS_LISTAGEM_FORNECEDOR} FROM FORNECEDORES WHERE (FOR_FANTASIA LIKE '%${escapeSql(busca.toUpperCase())}%')`;
    return this.executarConsultaLista(sql, "erro ao buscar Fornecedores");
  }

  async getFornecedoresPorNome(busca: string): Promise<FornecedorModel[]> {
    const sql = `SELECT ${CAMPOS_LISTAGEM_FORNECEDOR} FROM FORNECEDORES WHERE (FOR_NOME LIKE '%${escapeSql(busca.toUpperCase())}%')`;
    return this.executarConsultaLista(sql, "erro ao buscar Fornecedores");
  }

  async getFornecedorById(id: number): Promise<FornecedorModel> {
    try {
      const sql = `SELECT FOR_CODIGO AS CODIGO, FOR_NOME AS NOME, FOR_RAZAO_SOCIAL AS RAZAOSOCIAL, FOR_TIPO AS TIPO, FOR_CNPJ_CPF AS CPF_CNPJ,
          FOR_FONE AS FONE, FOR_CELULAR AS CELULAR, FOR_ENDERECO AS ENDERECO, FOR_BAIRRO AS BAIRRO,
          FOR_CIDADE AS CIDADE, FOR_CID AS CODCIDADE, FOR_CEP AS CEP, FOR_END_NUMERO AS END_NUMERO, FOR_CONTATO AS CONTATO,
          FOR_INDIC_IE AS INDICEIE, FOR_INSC_ESTADUAL AS INSCRICAOESTADUAL, FOR_INSC_MUNICIPAL AS INSCRICAOMUNICIPAL, FOR_SUFRAMA AS SUFRAMA, FOR_LATITUDE AS LATITUDE, FOR_LONGITUDE AS LONGITUDE,
           FOR_ESTADO AS ESTADO, FOR_DATAC AS DATACADASTRO, FOR_EMAIL AS EMAIL, FOR_OBS AS OBS FROM FORNECEDORES WHERE FOR_CODIGO = '${id}'`;
      const response = await api.post("/dataset", {
        sql,
      });
      return response.data;
    } catch {
      throw new Error("erro ao buscar fornecedor");
    }
  }
}