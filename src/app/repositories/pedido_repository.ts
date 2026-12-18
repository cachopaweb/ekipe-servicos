import { escapeSql, escapeSqlWrite, FormatDate } from "../functions/utils";
import { PedEstModel } from "../models/ped_est_model";
import { PedidoModel } from "../models/pedido_model";
import api from "../services/api";

export default class PedidoRepository {
  async inserePedido(pedido: PedidoModel): Promise<boolean> {
    const dataFormatada = FormatDate(pedido.PED_DATA || new Date());
    const sql = {
      'sql':
        `INSERT INTO PEDIDOS (PED_CODIGO, PED_DATA, PED_VALOR, PED_FUN,
                 PED_CLI, PED_TIPO)
                 VALUES (${pedido.PED_CODIGO}, '${dataFormatada}', ${Number(pedido.PED_VALOR) || 0},
                 ${pedido.PED_FUN}, ${pedido.PED_CLI}, '${escapeSqlWrite(pedido.PED_TIPO || 'Confirmar')}')`
    }
    try {
      const response = await api.post('/dataset', sql);
      return response.status === 200;
    } catch (e) {
      throw new Error('Erro ao inserir pedido.' + String(e))
    }
  }

  async insereProdutos(produto: PedEstModel): Promise<boolean> {
    const obj = {
      'sql':
        `INSERT INTO PED_EST (PE_CODIGO, PE_QUANTIDADE, PE_PRO, PE_VALOR, 
          PE_NOME, PE_PED, PE_VALORM)
                   VALUES (${produto.PE_CODIGO}, ${Number(produto.PE_QUANTIDADE) || 0}, ${produto.PE_PRO},
                   ${Number(produto.PE_VALOR) || 0}, '${escapeSqlWrite(produto.PE_NOME || '')}',
                   ${produto.PE_PED}, ${produto.PE_VALORM ?? 0})`
    }
    try {
      const response = await api.post('/dataset', obj);
      return response.status === 200;
    } catch (e) {
      throw new Error('Erro ao inserir produtos do pedido.' + String(e))
    }
  }

  async getPedidoById(codigo: number): Promise<PedidoModel> {
    try {
      const response = await api.post('/dataset', {
        'sql': `SELECT * FROM PEDIDOS WHERE PED_CODIGO = ${codigo}`
      })
      const obj = response.data;
      return obj;
    } catch (eror) {
      throw new Error('Erro ao buscar pedido');
    }
  }

  async getPedidos(busca: string, tipo: 'codigo' | 'cliente'): Promise<PedidoModel[]> {
    try {
      let whereClause = "";

      // Se busca for vazia, traz as últimas 50
      if (!busca) {
        whereClause = "1=1";
      } else if (tipo === 'codigo') {
        // Previne erro de SQL se digitar texto no filtro de código
        const codigo = parseInt(busca) || 0;
        whereClause = `P.PED_CODIGO = ${codigo}`;
      } else {
        whereClause = `C.CLI_NOME LIKE '%${escapeSql(busca.toUpperCase())}%'`;
      }

      // JOIN com Clientes e Funcionários para pegar os nomes
      const SQL = `
                SELECT FIRST 50 
                    P.*, 
                    C.CLI_NOME, 
                    F.FUN_NOME 
                FROM PEDIDOS P
                LEFT JOIN CLIENTES C ON P.PED_CLI = C.CLI_CODIGO
                LEFT JOIN FUNCIONARIOS F ON P.PED_FUN = F.FUN_CODIGO
                WHERE ${whereClause}
                ORDER BY P.PED_CODIGO DESC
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
      console.error("Erro ao buscar lista de pedidos:", error);
      return [];
    }
  }

  // Busca os itens de uma venda específica para impressão
  async getItensPedido(codigoPedido: number): Promise<PedEstModel[]> {
    try {
      const SQL = `
                SELECT PE.* FROM PED_EST PE
                WHERE PE.PE_PED = ${codigoPedido}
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
      console.error("Erro ao buscar itens do pedido:", error);
      return [];
    }
  }

  async removePedidosEProdutos(codigoPedido: number) {
    try {
      const sql = `
        EXECUTE BLOCK AS
        BEGIN
          DELETE FROM PED_EST WHERE PE_PED = ${codigoPedido};
          DELETE FROM PEDIDOS WHERE PED_CODIGO = ${codigoPedido};
        END
      `;

      await api.post('/dataset', { 'sql': sql });
      return 204;
    } catch (error) {
      throw new Error('Erro ao remover pedido e seus itens: ' + String(error));
    }
  }
}