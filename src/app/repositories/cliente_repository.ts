import { escapeSql, escapeSqlWrite, FormatDate, GeraCodigo, isUniqueConstraintError } from "../functions/utils";
import { ClienteModel, EstadoCliente } from "../models/cliente_model";
import api from "../services/api";

export type FiltroEstadoCliente = "todos" | "ativos" | "inativos";

function numSeguro(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function cidSql(val: unknown): string {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? String(Math.trunc(n)) : "NULL";
}

export default class ClientRepository{
    async getClientes(busca: string, filtroEstado: FiltroEstadoCliente = "ativos"): Promise<ClienteModel[]>{
        try {
          const clausulaEstado =
            filtroEstado === "ativos"
              ? " AND UPPER(TRIM(COALESCE(CLI_ESTADO, ''))) <> 'INATIVO'"
              : filtroEstado === "inativos"
              ? " AND UPPER(TRIM(COALESCE(CLI_ESTADO, ''))) = 'INATIVO'"
              : "";
          let SQL = `SELECT FIRST 50 CLI_CODIGO AS CODIGO, CLI_NOME AS NOME, CLI_CNPJ_CPF AS CPF_CNPJ, CLI_RG AS RG, 
          CLI_FONE AS FONE, CLI_CELULAR AS CELULAR, CLI_ENDERECO AS ENDERECO, CLI_SITUACAO, CLI_PLANO, 
          CLI_NOTA, CLI_ESTADO AS ESTADO FROM CLIENTES WHERE (CLI_NOME LIKE '%${escapeSql(busca.toUpperCase())}%')${clausulaEstado}`
          const response = await api.post('/dataset', {
            'sql': SQL
          });
          const raw = response.data;
          const lista = Array.isArray(raw) ? raw : raw ? [raw] : [];
          return lista.filter(
            (item): item is ClienteModel =>
              Boolean(
                item &&
                  typeof item === "object" &&
                  "CODIGO" in item &&
                  item.CODIGO !== undefined &&
                  item.CODIGO !== null
              )
          );
        } catch (error) {
            throw new Error('erro ao buscar clientes');
        }
    }

    async getClienteById(id: number): Promise<ClienteModel>{
      try {
        let SQL = `SELECT CLI_CODIGO AS CODIGO, CLI_NOME AS NOME, CLI_RAZAO_SOCIAL AS RAZAOSOCIAL, CLI_TIPO AS TIPO, CLI_CNPJ_CPF AS CPF_CNPJ,
          CLI_RG AS RG, CLI_FONE AS FONE, CLI_CELULAR AS CELULAR, CLI_ENDERECO AS ENDERECO, CLI_NUMERO AS NUMERO, CLI_BAIRRO AS BAIRRO,
          CLI_CIDADE AS CIDADE, CLI_CID AS CODCIDADE, CLI_CEP AS CEP, CLI_FIDELIDADE AS FIDELIDADE, CLI_INADIMPLENCIA AS INADIPLENCIA, CLI_DESCONTO AS DESCONTO,
          CLI_SITUACAO AS SITUACAO, CLI_LIMITE AS LIMITE, CLI_DATANASC AS DATANASCIMENTO, CLI_PAI AS PAI, CLI_MAE AS MAE, CLI_CONJUGE AS CONJUGE,
          CLI_INDIC_IE AS INDICEIE, CLI_INSC_ESTADUAL AS INSCRICAOESTADUAL, CLI_INSC_MUNICIPAL AS INSCRICAOMUNICIPAL, CLI_SUFRAMA AS SUFRAMA, CLI_LATITUDE AS LATITUDE, CLI_LONGITUDE AS LONGITUDE,
          CLI_ESTADO AS ESTADO, CLI_DATAC AS DATACADASTRO, CLI_EMAIL AS EMAIL, CLI_OBS AS OBS FROM CLIENTES WHERE CLI_CODIGO = '${id}'`
        const response = await api.post('/dataset', {
          'sql': SQL
        });
       let data = response.data;
        return data;
      } catch (error) {
          throw new Error('erro ao buscar cliente');
      }
  }

  async addLatLong(cliente:ClienteModel): Promise<boolean>{
    try {
      const sql = `UPDATE CLIENTES
        SET CLI_LATITUDE = '${escapeSqlWrite(cliente.LATITUDE ?? '')}',
            CLI_LONGITUDE = '${escapeSqlWrite(cliente.LONGITUDE ?? '')}'
        WHERE CLI_CODIGO = ${numSeguro(cliente.CODIGO)}`;
      const response = await api.post('/dataset', {
        'sql': sql
      });          
      return response.status === 200;
    } catch (error) {
        throw new Error('erro ao salvar cliente.\n'+String(error));
    }
}
  
  async updateCliente(cliente:ClienteModel): Promise<boolean>{
    try {
      const sql = `UPDATE CLIENTES SET
          CLI_NOME = '${escapeSqlWrite(cliente.NOME)}',
          CLI_RAZAO_SOCIAL = '${escapeSqlWrite(cliente.RAZAOSOCIAL ?? '')}',
          CLI_TIPO = '${escapeSqlWrite(cliente.TIPO ?? '')}',
          CLI_CNPJ_CPF = '${escapeSqlWrite(cliente.CPF_CNPJ ?? '')}',
          CLI_RG = '${escapeSqlWrite(cliente.RG ?? '')}',
          CLI_FONE = '${escapeSqlWrite(cliente.FONE ?? '')}',
          CLI_CELULAR = '${escapeSqlWrite(cliente.CELULAR ?? '')}',
          CLI_ENDERECO = '${escapeSqlWrite(cliente.ENDERECO ?? '')}',
          CLI_NUMERO = '${escapeSqlWrite(cliente.NUMERO ?? '')}',
          CLI_BAIRRO = '${escapeSqlWrite(cliente.BAIRRO ?? '')}',
          CLI_CIDADE = '${escapeSqlWrite(cliente.CIDADE ?? '')}',
          CLI_CID = ${cidSql(cliente.CODCIDADE)},
          CLI_CEP = '${escapeSqlWrite(cliente.CEP ?? '')}',
          CLI_FIDELIDADE = '${escapeSqlWrite(cliente.FIDELIDADE ?? 'NENHUMA')}',
          CLI_INADIMPLENCIA = ${numSeguro(cliente.INADIPLENCIA)},
          CLI_DESCONTO = ${numSeguro(cliente.DESCONTO)},
          CLI_SITUACAO = '${escapeSqlWrite(cliente.SITUACAO ?? '')}',
          CLI_LIMITE = ${numSeguro(cliente.LIMITE)},
          CLI_PAI = '${escapeSqlWrite(cliente.PAI ?? '')}',
          CLI_MAE = '${escapeSqlWrite(cliente.MAE ?? '')}',
          CLI_CONJUGE = '${escapeSqlWrite(cliente.CONJUGE ?? '')}',
          CLI_INDIC_IE = '${escapeSqlWrite(cliente.INDICEIE ?? '')}',
          CLI_INSC_ESTADUAL = '${escapeSqlWrite(cliente.INSCRICAOESTADUAL ?? '')}',
          CLI_INSC_MUNICIPAL = '${escapeSqlWrite(cliente.INSCRICAOMUNICIPAL ?? '')}',
          CLI_SUFRAMA = '${escapeSqlWrite(cliente.SUFRAMA ?? '')}',
          CLI_ESTADO = '${escapeSqlWrite(cliente.ESTADO ?? 'ATIVO')}',
          CLI_EMAIL = '${escapeSqlWrite(cliente.EMAIL ?? '')}',
          CLI_OBS = '${escapeSqlWrite(cliente.OBS ?? '')}',
          CLI_LATITUDE = '${escapeSqlWrite(cliente.LATITUDE ?? '')}',
          CLI_LONGITUDE = '${escapeSqlWrite(cliente.LONGITUDE ?? '')}'
        WHERE CLI_CODIGO = ${numSeguro(cliente.CODIGO)}`;
      const response = await api.post('/dataset', {
        'sql': sql
      });          
      return response.status === 200;
    } catch (error) {
        throw new Error('erro ao salvar cliente.\n'+String(error));
    }
}


  async setEstadoCliente(codigo: number, novoEstado: EstadoCliente): Promise<boolean>{
    try {
      const sql = `UPDATE CLIENTES SET CLI_ESTADO = '${novoEstado}' WHERE CLI_CODIGO = ${codigo}`;
      const response = await api.post('/dataset', {
        'sql': sql
      });
      return response.status === 200;
    } catch (error) {
        throw new Error('erro ao alterar status do cliente.\n'+String(error));
    }
  }

  async desabilitaCliente(cliente:ClienteModel): Promise<boolean>{
    return this.setEstadoCliente(cliente.CODIGO, 'INATIVO');
  }

  async setCliente(cliente: ClienteModel, isNovo?: boolean): Promise<boolean> {
    try {
      const deveInserir = Boolean(isNovo) || !cliente.CODIGO || numSeguro(cliente.CODIGO) <= 0;
      if (!deveInserir) {
        return await this.updateCliente(cliente);
      }

      const dataHoje = FormatDate(new Date());
      for (let tentativa = 0; tentativa < 2; tentativa++) {
        const codigo = await GeraCodigo('CLIENTES', 'CLI_CODIGO');
        const sql = `INSERT INTO CLIENTES (CLI_CODIGO, CLI_NOME, CLI_RAZAO_SOCIAL, CLI_TIPO, CLI_CNPJ_CPF,
            CLI_RG, CLI_FONE, CLI_CELULAR, CLI_ENDERECO, CLI_NUMERO, CLI_BAIRRO, CLI_CIDADE, CLI_CID, CLI_CEP, CLI_FIDELIDADE, CLI_INADIMPLENCIA, CLI_DESCONTO,
            CLI_SITUACAO, CLI_LIMITE, CLI_PAI, CLI_MAE, CLI_CONJUGE, CLI_INDIC_IE, CLI_INSC_ESTADUAL, CLI_INSC_MUNICIPAL, CLI_SUFRAMA,
            CLI_ESTADO, CLI_DATAC, CLI_EMAIL, CLI_OBS, CLI_LATITUDE, CLI_LONGITUDE)
            VALUES (${codigo}, '${escapeSqlWrite(cliente.NOME)}', '${escapeSqlWrite(cliente.RAZAOSOCIAL ?? '')}', '${escapeSqlWrite(cliente.TIPO ?? '')}', '${escapeSqlWrite(cliente.CPF_CNPJ ?? '')}',
            '${escapeSqlWrite(cliente.RG ?? '')}', '${escapeSqlWrite(cliente.FONE ?? '')}', '${escapeSqlWrite(cliente.CELULAR ?? '')}', '${escapeSqlWrite(cliente.ENDERECO ?? '')}', '${escapeSqlWrite(cliente.NUMERO ?? '')}', '${escapeSqlWrite(cliente.BAIRRO ?? '')}',
            '${escapeSqlWrite(cliente.CIDADE ?? '')}', ${cidSql(cliente.CODCIDADE)}, '${escapeSqlWrite(cliente.CEP ?? '')}', '${escapeSqlWrite(cliente.FIDELIDADE ?? 'NENHUMA')}', ${numSeguro(cliente.INADIPLENCIA)}, ${numSeguro(cliente.DESCONTO)},
            '${escapeSqlWrite(cliente.SITUACAO ?? '')}', ${numSeguro(cliente.LIMITE)}, '${escapeSqlWrite(cliente.PAI ?? '')}', '${escapeSqlWrite(cliente.MAE ?? '')}', '${escapeSqlWrite(cliente.CONJUGE ?? '')}',
            '${escapeSqlWrite(cliente.INDICEIE ?? '')}', '${escapeSqlWrite(cliente.INSCRICAOESTADUAL ?? '')}', '${escapeSqlWrite(cliente.INSCRICAOMUNICIPAL ?? '')}', '${escapeSqlWrite(cliente.SUFRAMA ?? '')}',
            '${escapeSqlWrite(cliente.ESTADO ?? 'ATIVO')}', '${dataHoje}', '${escapeSqlWrite(cliente.EMAIL ?? '')}', '${escapeSqlWrite(cliente.OBS ?? '')}', '${escapeSqlWrite(cliente.LATITUDE ?? '')}', '${escapeSqlWrite(cliente.LONGITUDE ?? '')}')`;
        try {
          const response = await api.post('/dataset', { sql });
          if (response.status === 200) {
            cliente.CODIGO = codigo;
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
      throw new Error('erro ao salvar cliente.\n' + String(error));
    }
  }
    async setUltimaVendaCliente(data: string, codigo: number): Promise<boolean>{
        try {          
          const response = await api.post('/dataset', {
            'sql': `UPDATE CLIENTES SET CLI_DATAU = '${FormatDate(data)}' WHERE CLI_CODIGO = ${codigo}`
          });          
          return response.status === 200;
        } catch (error) {
            throw new Error('erro ao setar ultima venda cliente.\n'+String(error));
        }
    }
}