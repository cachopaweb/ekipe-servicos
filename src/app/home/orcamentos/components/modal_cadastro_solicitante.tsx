"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { UserCheck, X, Save, Loader2, Phone, MapPin, Search, Pencil, Power, PowerOff } from "lucide-react";
import { SolicitanteModel } from "@/app/models/solicitante_model";
import SolicitanteRepository from "@/app/repositories/solicitante_repository";
import { toastMixin } from "@/app/functions/utils";
import ModalConfirmacao from "./modal_confirmacao";

type FiltroStatus = "ativos" | "inativos" | "todos";

const isSolicitanteAtivo = (sol: SolicitanteModel): boolean =>
  (sol.SOL_ATIVO || "S").trim().toUpperCase() !== "N";

interface ModalCadastroSolicitanteProps {
  isOpen: boolean;
  onClose: () => void;
  onSalvo: (solicitante: SolicitanteModel, isEdicao?: boolean) => void;
  solicitantes: SolicitanteModel[];
  onStatusAlterado: (codigo: number, novoAtivo: "S" | "N") => void;
  focoInicial?: "cadastro" | "lista";
}

export default function ModalCadastroSolicitante({
  isOpen,
  onClose,
  onSalvo,
  solicitantes,
  onStatusAlterado,
  focoInicial = "cadastro",
}: ModalCadastroSolicitanteProps) {
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [regiao, setRegiao] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [busca, setBusca] = useState("");
  const [filtroStatus, setFiltroStatus] = useState<FiltroStatus>("ativos");
  const [editandoSolicitante, setEditandoSolicitante] = useState<SolicitanteModel | null>(null);
  const [confirmStatus, setConfirmStatus] = useState<{
    solicitante: SolicitanteModel;
    novoAtivo: "S" | "N";
  } | null>(null);
  const [alterandoStatus, setAlterandoStatus] = useState(false);

  const inputNomeRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      setNome("");
      setTelefone("");
      setRegiao("");
      setBusca("");
      setFiltroStatus("ativos");
      setEditandoSolicitante(null);
      setConfirmStatus(null);
      setTimeout(() => {
        if (focoInicial === "lista" && searchInputRef.current) {
          searchInputRef.current.focus();
        } else {
          inputNomeRef.current?.focus();
        }
      }, 100);
    }
  }, [isOpen, focoInicial]);

  const totalAtivos = useMemo(
    () => solicitantes.filter(isSolicitanteAtivo).length,
    [solicitantes]
  );
  const totalInativos = solicitantes.length - totalAtivos;

  const solicitantesFiltrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return solicitantes.filter((sol) => {
      const ativo = isSolicitanteAtivo(sol);
      if (filtroStatus === "ativos" && !ativo) return false;
      if (filtroStatus === "inativos" && ativo) return false;
      if (!termo) return true;
      const nomeMatch = (sol.SOL_NOME || "").toLowerCase().includes(termo);
      const regiaoMatch = (sol.SOL_REGIAO || "").toLowerCase().includes(termo);
      const telefoneMatch = (sol.SOL_TELEFONE || "").toLowerCase().includes(termo);
      return nomeMatch || regiaoMatch || telefoneMatch;
    });
  }, [busca, filtroStatus, solicitantes]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      if (confirmStatus !== null || alterandoStatus) return;
      e.preventDefault();
      onClose();
    }
  };

  const formatTelefone = (v: string) => {
    const digits = v.replace(/\D/g, "").slice(0, 11);
    if (digits.length <= 10) {
      return digits.replace(/(\d{2})(\d{4})(\d{0,4})/, (m, p1, p2, p3) =>
        p3 ? `(${p1}) ${p2}-${p3}` : p2 ? `(${p1}) ${p2}` : p1 ? `(${p1}` : ""
      );
    }
    return digits.replace(/(\d{2})(\d{5})(\d{0,4})/, (m, p1, p2, p3) =>
      p3 ? `(${p1}) ${p2}-${p3}` : p2 ? `(${p1}) ${p2}` : p1 ? `(${p1}` : ""
    );
  };

  const handleIniciarEdicao = (sol: SolicitanteModel) => {
    setEditandoSolicitante(sol);
    setNome((sol.SOL_NOME || "").toUpperCase());
    setTelefone(sol.SOL_TELEFONE ? formatTelefone(sol.SOL_TELEFONE) : "");
    setRegiao((sol.SOL_REGIAO || "").toUpperCase());
    bodyRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    setTimeout(() => inputNomeRef.current?.focus(), 100);
  };

  const handleCancelarEdicao = () => {
    setEditandoSolicitante(null);
    setNome("");
    setTelefone("");
    setRegiao("");
  };

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) {
      inputNomeRef.current?.focus();
      return;
    }

    const isEdicao = Boolean(editandoSolicitante);
    setSalvando(true);
    try {
      const repo = new SolicitanteRepository();
      const salvo = await repo.salvaSolicitante({
        SOL_CODIGO: editandoSolicitante?.SOL_CODIGO,
        SOL_NOME: nome.trim(),
        SOL_TELEFONE: telefone.trim(),
        SOL_REGIAO: regiao.trim(),
        SOL_ATIVO: editandoSolicitante?.SOL_ATIVO || "S",
      });

      toastMixin.fire({
        title: isEdicao ? "Coordenador atualizado!" : "Solicitante cadastrado!",
        text: isEdicao
          ? `"${salvo.SOL_NOME}" foi atualizado com sucesso.`
          : `"${salvo.SOL_NOME}" já está disponível para seleção.`,
        icon: "success",
        timer: 1500,
      });

      onSalvo(salvo, isEdicao);
      if (isEdicao) {
        handleCancelarEdicao();
      } else {
        onClose();
      }
    } catch (error) {
      toastMixin.fire({
        title: isEdicao ? "Erro ao atualizar" : "Erro ao cadastrar",
        text: String(error),
        icon: "error",
      });
    } finally {
      setSalvando(false);
    }
  };

  const handleConfirmarAlteracaoStatus = async () => {
    if (!confirmStatus || alterandoStatus) return;

    const { solicitante, novoAtivo } = confirmStatus;
    setAlterandoStatus(true);
    try {
      const repo = new SolicitanteRepository();
      await repo.alterarStatusSolicitante(solicitante.SOL_CODIGO, novoAtivo);

      if (editandoSolicitante?.SOL_CODIGO === solicitante.SOL_CODIGO) {
        setEditandoSolicitante((prev) => (prev ? { ...prev, SOL_ATIVO: novoAtivo } : null));
      }

      toastMixin.fire({
        title: novoAtivo === "N" ? "Coordenador inativado!" : "Coordenador reativado!",
        text:
          novoAtivo === "N"
            ? `"${solicitante.SOL_NOME}" não aparecerá mais para novas OS.`
            : `"${solicitante.SOL_NOME}" voltou a ficar disponível para seleção.`,
        icon: "success",
        timer: 1500,
      });

      onStatusAlterado(solicitante.SOL_CODIGO, novoAtivo);
      setConfirmStatus(null);
    } catch (error) {
      toastMixin.fire({
        title: novoAtivo === "N" ? "Erro ao inativar" : "Erro ao reativar",
        text: String(error),
        icon: "error",
      });
    } finally {
      setAlterandoStatus(false);
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <div
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-5 bg-slate-950/45 outline-none"
      >
        <div className="relative w-full max-w-lg max-h-[90vh] flex flex-col bg-white rounded-[8px] shadow-xl border border-ek-border overflow-hidden font-sans">
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-ek-rule bg-white shrink-0">
            <div className="flex items-center gap-2.5">
              <UserCheck className="w-4 h-4 text-brand shrink-0" />
              <div>
                <h3 className="text-sm font-semibold text-ek-text tracking-tight">
                  Solicitantes (Coordenadores)
                </h3>
                <p className="text-xs text-ek-muted">
                  Cadastre, edite, inative ou reative coordenadores vinculados às OS
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-[6px] flex items-center justify-center text-ek-muted hover:text-ek-text hover:bg-ek-raised transition-colors"
              title="Fechar (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div ref={bodyRef} className="p-5 overflow-y-auto">
            {/* Form Cadastro / Edição */}
            <form onSubmit={handleSalvar} className="space-y-3.5">
              {editandoSolicitante && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-[6px] bg-brand-soft border border-brand-border text-brand text-xs font-medium">
                  <span className="truncate">
                    Editando coordenador: <strong className="uppercase">{editandoSolicitante.SOL_NOME}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={handleCancelarEdicao}
                    className="text-[11px] font-semibold hover:underline shrink-0"
                  >
                    Cancelar edição
                  </button>
                </div>
              )}

              {/* Nome */}
              <div>
                <label className="ek-label">
                  Nome do Solicitante <span className="text-red-600">*</span>
                </label>
                <input
                  ref={inputNomeRef}
                  type="text"
                  required
                  value={nome}
                  onChange={(e) => setNome(e.target.value.toUpperCase())}
                  placeholder="Ex: LEONARDO SILVA"
                  className="ek-input font-medium uppercase"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Telefone */}
                <div>
                  <label className="ek-label flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-ek-faint" />
                    <span>Telefone / WhatsApp</span>
                  </label>
                  <input
                    type="text"
                    value={telefone}
                    onChange={(e) => setTelefone(formatTelefone(e.target.value))}
                    placeholder="(00) 00000-0000"
                    className="ek-input tabular-nums"
                  />
                </div>

                {/* Região / Observação */}
                <div>
                  <label className="ek-label flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-ek-faint" />
                    <span>Região / Observação</span>
                  </label>
                  <input
                    type="text"
                    value={regiao}
                    onChange={(e) => setRegiao(e.target.value.toUpperCase())}
                    placeholder="Ex: REGIONAL SP / CIVIL"
                    className="ek-input uppercase"
                  />
                </div>
              </div>

              {/* Ações */}
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={editandoSolicitante ? handleCancelarEdicao : onClose}
                  disabled={salvando || alterandoStatus}
                  className="ek-btn-secondary h-8 px-3.5 text-xs"
                >
                  {editandoSolicitante ? "Cancelar edição" : "Fechar"}
                </button>
                <button
                  type="submit"
                  disabled={salvando || alterandoStatus}
                  className="ek-btn-primary h-8 px-4 text-xs"
                >
                  {salvando ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Salvando...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>{editandoSolicitante ? "Salvar Alterações" : "Salvar Solicitante"}</span>
                    </>
                  )}
                </button>
              </div>
            </form>

            {/* Listagem de Coordenadores Cadastrados */}
            <div className="border-t border-ek-rule pt-4 mt-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-semibold text-ek-text">
                  Coordenadores Cadastrados
                </h4>
                <div className="flex flex-wrap items-center gap-1 bg-ek-raised border border-ek-border p-1 rounded-[6px] text-[11px] font-medium text-ek-muted">
                  {(
                    [
                      { value: "ativos", label: `Ativos (${totalAtivos})` },
                      { value: "inativos", label: `Inativos (${totalInativos})` },
                      { value: "todos", label: `Todos (${solicitantes.length})` },
                    ] as const
                  ).map((opcao) => (
                    <button
                      key={opcao.value}
                      type="button"
                      onClick={() => setFiltroStatus(opcao.value)}
                      className={`px-2.5 py-0.5 rounded-[4px] transition-colors ${
                        filtroStatus === opcao.value
                          ? "bg-white text-ek-text border border-ek-border font-semibold"
                          : "hover:text-ek-text"
                      }`}
                    >
                      {opcao.label}
                    </button>
                  ))}
                </div>
              </div>

              {solicitantes.length > 0 && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-ek-faint absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                    placeholder="Filtrar por nome, telefone ou região..."
                    className="ek-input pl-8 h-8 text-xs"
                  />
                </div>
              )}

              {solicitantes.length === 0 ? (
                <div className="py-5 px-3 text-center text-xs text-ek-muted border border-dashed border-ek-border rounded-[6px] bg-ek-raised/50">
                  Nenhum coordenador cadastrado.
                </div>
              ) : solicitantesFiltrados.length === 0 ? (
                <div className="py-5 px-3 text-center text-xs text-ek-muted border border-dashed border-ek-border rounded-[6px] bg-ek-raised/50">
                  {!busca.trim() && filtroStatus === "ativos"
                    ? "Nenhum coordenador ativo cadastrado."
                    : !busca.trim() && filtroStatus === "inativos"
                      ? "Nenhum coordenador inativo."
                      : "Nenhum coordenador encontrado para o filtro."}
                </div>
              ) : (
                <div className="max-h-56 overflow-y-auto divide-y divide-ek-rule border border-ek-border rounded-[6px]">
                  {solicitantesFiltrados.map((sol) => {
                    const ativo = isSolicitanteAtivo(sol);
                    return (
                      <div
                        key={sol.SOL_CODIGO}
                        className={`flex items-center justify-between gap-2.5 px-3 py-2 transition-colors ${
                          editandoSolicitante?.SOL_CODIGO === sol.SOL_CODIGO
                            ? "bg-brand-soft/60"
                            : "hover:bg-ek-raised/70"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-xs font-medium uppercase truncate ${
                                ativo ? "text-ek-text" : "text-ek-muted"
                              }`}
                            >
                              {sol.SOL_NOME}
                            </span>
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 rounded-[4px] text-[10px] font-semibold uppercase shrink-0 ${
                                ativo
                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                  : "bg-rose-50 text-rose-700 border border-rose-200"
                              }`}
                            >
                              {ativo ? "ATIVO" : "INATIVO"}
                            </span>
                          </div>
                          {(sol.SOL_REGIAO || sol.SOL_TELEFONE) && (
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5 text-[11px] text-ek-muted">
                              {sol.SOL_REGIAO && (
                                <span className="inline-flex items-center gap-1 uppercase truncate">
                                  <MapPin className="w-3 h-3 text-ek-faint shrink-0" />
                                  <span className="truncate">{sol.SOL_REGIAO}</span>
                                </span>
                              )}
                              {sol.SOL_TELEFONE && (
                                <span className="inline-flex items-center gap-1 tabular-nums">
                                  <Phone className="w-3 h-3 text-ek-faint shrink-0" />
                                  {sol.SOL_TELEFONE}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleIniciarEdicao(sol)}
                            disabled={salvando || alterandoStatus}
                            title={`Editar coordenador ${sol.SOL_NOME}`}
                            aria-label={`Editar coordenador ${sol.SOL_NOME}`}
                            className="p-1.5 rounded-[6px] text-ek-muted hover:text-brand hover:bg-brand-soft transition-colors disabled:opacity-50"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {ativo ? (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmStatus({ solicitante: sol, novoAtivo: "N" })
                              }
                              disabled={salvando || alterandoStatus}
                              title={`Inativar coordenador ${sol.SOL_NOME}`}
                              aria-label={`Inativar coordenador ${sol.SOL_NOME}`}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-[6px] transition-colors disabled:opacity-50"
                            >
                              <PowerOff className="w-3 h-3" />
                              <span>Inativar</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmStatus({ solicitante: sol, novoAtivo: "S" })
                              }
                              disabled={salvando || alterandoStatus}
                              title={`Ativar coordenador ${sol.SOL_NOME}`}
                              aria-label={`Ativar coordenador ${sol.SOL_NOME}`}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-[6px] transition-colors disabled:opacity-50"
                            >
                              <Power className="w-3 h-3" />
                              <span>Ativar</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <ModalConfirmacao
        isOpen={Boolean(confirmStatus)}
        onClose={() => {
          if (!alterandoStatus) setConfirmStatus(null);
        }}
        onConfirm={handleConfirmarAlteracaoStatus}
        title={confirmStatus?.novoAtivo === "N" ? "Inativar Coordenador" : "Reativar Coordenador"}
        message={
          confirmStatus
            ? confirmStatus.novoAtivo === "N"
              ? `Tem certeza de que deseja inativar o coordenador "${confirmStatus.solicitante.SOL_NOME}"? Ele deixará de aparecer para novas OS, mas continuará visível nas ordens antigas já vinculadas.`
              : `Tem certeza de que deseja reativar o coordenador "${confirmStatus.solicitante.SOL_NOME}"? Ele voltará a ficar disponível para seleção nas ordens de serviço.`
            : ""
        }
        type={confirmStatus?.novoAtivo === "N" ? "danger" : "success"}
        confirmText={confirmStatus?.novoAtivo === "N" ? "Sim, Inativar" : "Sim, Ativar"}
        isLoading={alterandoStatus}
      />
    </>
  );
}
