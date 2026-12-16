-- Adiciona a opção PIX para recebimentos (OS e Vendas) na tabela TIPO_PGM
-- Banco: Firebird (WIN1252)
-- Idempotente: só insere se ainda não existir PIX com TP_TIPO = 'R'.

SET TERM ^ ;

EXECUTE BLOCK AS
DECLARE VARIABLE prox_codigo INTEGER;
BEGIN
  IF (NOT EXISTS (
    SELECT 1 FROM TIPO_PGM
    WHERE TP_TIPO = 'R' AND UPPER(TRIM(TP_DESCRICAO)) = 'PIX'
  )) THEN
  BEGIN
    SELECT COALESCE(MAX(TP_CODIGO), 0) + 1 FROM TIPO_PGM INTO :prox_codigo;
    INSERT INTO TIPO_PGM (TP_CODIGO, TP_DESCRICAO, TP_TIPO, TP_NOME, TP_TITULO, TP_CONDICAO, TP_ANALISAR)
    VALUES (:prox_codigo, 'PIX', 'R', 'PX', 'N', 'V', 'N');
  END
END^

SET TERM ; ^
COMMIT;
