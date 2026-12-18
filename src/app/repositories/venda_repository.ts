import { converterDataPontoParaTraco, escapeSql, escapeSqlWrite, FormatDate, horaFormatadaDB } from "../functions/utils";
import { VenEstModel } from "../models/ven_est_model";
import { VendaModel } from "../models/venda_model";
import api from "../services/api";

export interface VendaComNomes extends VendaModel {
  CLI_NOME: string;
  FUN_NOME: string;
}

export default class VendaRepository {
  async insereVenda(venda: VendaModel): Promise<boolean> {
    const dataFormatada = FormatDate(venda.VEN_DATA || new Date());

    const sql = {
      'sql':
        `INSERT INTO VENDAS (VEN_CODIGO, VEN_DATA, VEN_VALOR, VEN_HORA, VEN_FUN, VEN_NF, VEN_DIFERENCA, VEN_DATAC,
                 VEN_FAT, VEN_DAV, VEN_CLI, VEN_DEVOLUCAO_P, VEN_VENDEDOR)
                 VALUES (${venda.VEN_CODIGO}, '${dataFormatada}', ${Number(venda.VEN_VALOR) || 0}, '${horaFormatadaDB(venda.VEN_HORA)}',
                 ${venda.VEN_FUN}, ${Number(venda.VEN_NF) || 0}, ${Number(venda.VEN_DIFERENCA) || 0}, '1900-01-01', ${Number(venda.VEN_FAT) || 0}, 
                 ${Number(venda.VEN_DAV) || 0}, ${venda.VEN_CLI},
                 '${escapeSqlWrite(venda.VEN_DEVOLUCAO_P || 'N')}', ${venda.VEN_VENDEDOR})`
    }
    try {
      const response = await api.post('/dataset', sql)
      return response.status === 200;
    } catch (e) {
      throw new Error('Erro ao inserir venda.' + String(e))
    }
  }

  async insereProdutos(produto: VenEstModel): Promise<boolean> {
    const obj = {
      'sql':
        `INSERT INTO VEN_EST (VE_CODIGO, VE_VALOR, VE_QUANTIDADE, VE_VEN, VE_PRO, VE_NOME)
                   VALUES (${produto.VE_CODIGO}, ${Number(produto.VE_VALOR) || 0}, ${Number(produto.VE_QUANTIDADE) || 0}, ${produto.VE_VEN}, 
                   ${produto.VE_PRO}, '${escapeSqlWrite(produto.VE_NOME || '')}')`
    }
    try {
      const response = await api.post('/dataset', obj)
      return response.status === 200;
    } catch (e) {
      throw new Error('Erro ao inserir Produtos ordem.' + String(e))
    }
  }

  async getUltimaVenda(): Promise<number> {
    try {
      const response = await api.post('/dataset', {
        'sql': `SELECT FIRST 1 VEN_CODIGO FROM VENDAS ORDER BY VEN_CODIGO DESC;`
      })
      const obj = response.data;
      const codVenda = obj.VEN_CODIGO;
      return codVenda as number;
    } catch (error) {
      throw new Error('Erro ao buscar vendas')
    }
  }

  async getVendaById(codigo: number): Promise<VendaModel> {
    try {
      const response = await api.post('/dataset', {
        'sql': `SELECT * FROM VENDAS WHERE VEN_CODIGO = ${codigo}`
      })
      const obj = response.data;
      return obj;
    } catch (eror) {
      throw new Error('Erro ao buscar venda');
    }
  }

  async getVendas(busca: string, tipo: 'codigo' | 'cliente'): Promise<VendaComNomes[]> {
    try {
      let whereClause = "";

      // Se busca for vazia, traz as últimas 50
      if (!busca) {
        whereClause = "1=1";
      } else if (tipo === 'codigo') {
        // Previne erro de SQL se digitar texto no filtro de código
        const codigo = parseInt(busca) || 0;
        whereClause = `V.VEN_CODIGO = ${codigo}`;
      } else {
        whereClause = `C.CLI_NOME LIKE '%${escapeSql(busca.toUpperCase())}%'`;
      }

      // JOIN com Clientes e Funcionários para pegar os nomes
      const SQL = `
                SELECT FIRST 50 
                    V.*, 
                    C.CLI_NOME, 
                    F.FUN_NOME 
                FROM VENDAS V
                LEFT JOIN CLIENTES C ON V.VEN_CLI = C.CLI_CODIGO
                LEFT JOIN FUNCIONARIOS F ON V.VEN_FUN = F.FUN_CODIGO
                WHERE ${whereClause}
                ORDER BY V.VEN_CODIGO DESC
            `;

      const response = await api.post('/dataset', { 'sql': SQL });

      let data = [];
      if (response.data instanceof Array) {
        data = response.data;
      } else if (response.data) {
        data = [response.data];
      }
      return data;
    } catch (error) {
      console.error("Erro ao buscar lista de vendas:", error);
      return [];
    }
  }

  // Busca os itens de uma venda específica para impressão
  async getItensVenda(codigoVenda: number): Promise<VenEstModel[]> {
    try {
      const SQL = `
                SELECT VE.* FROM VEN_EST VE
                WHERE VE.VE_VEN = ${codigoVenda}
            `;
      const response = await api.post('/dataset', { 'sql': SQL });

      let data = [];
      if (response.data instanceof Array) {
        data = response.data;
      } else if (response.data) {
        data = [response.data];
      }
      return data;
    } catch (error) {
      console.error("Erro ao buscar itens da venda:", error);
      return [];
    }
  }
}