import React, { useEffect, useMemo, useState } from 'react';

const API_URL = 'http://10.0.0.102:5000/api';;

export default function App() {
  const [usuarioLogado, setUsuarioLogado] = useState(() => {
    const salvo = localStorage.getItem('usuarioLogado');
    return salvo ? JSON.parse(salvo) : null;
  });

  const [token, setToken] = useState(() => localStorage.getItem('token') || '');

  const [login, setLogin] = useState({
    usuario: '',
    senha: '',
  });

  const [erroLogin, setErroLogin] = useState('');
  const [produtos, setProdutos] = useState([]);
  const [movimentacoes, setMovimentacoes] = useState([]);
  const [dashboard, setDashboard] = useState({
    totalItens: 0,
    itensCriticos: 0,
    valorTotalEstoque: 0,
    totalMovimentacoes: 0,
  });

  const [busca, setBusca] = useState('');
  const [mostrarCriticos, setMostrarCriticos] = useState(false);
  const [categoriaSelecionada, setCategoriaSelecionada] = useState('TODAS');
  const [arquivoPlanilha, setArquivoPlanilha] = useState(null);
  const [importandoPlanilha, setImportandoPlanilha] = useState(false);
  const [resultadoImportacao, setResultadoImportacao] = useState('');

  const [novoProduto, setNovoProduto] = useState({
    codigo: '',
    nome: '',
    categoria: '',
    unidade: 'UN',
    quantidade: '',
    estoqueMinimo: '',
    valor: '',
    marca: '',
  });

  const [entrada, setEntrada] = useState({
    produtoId: '',
    quantidade: '',
    motivo: '',
  });

  const [saida, setSaida] = useState({
    produtoId: '',
    quantidade: '',
    motivo: '',
  });

  const [paginaAtual, setPaginaAtual] = useState(1);
  const [itensPorPagina, setItensPorPagina] = useState(10);

  const usuarioAdmin = usuarioLogado?.perfil === 'admin';

  const categoriasDisponiveis = useMemo(() => {
    const categorias = produtos
      .map((produto) => produto.categoria)
      .filter(Boolean)
      .map((categoria) => String(categoria).trim())
      .filter(Boolean);

    return ['TODAS', ...Array.from(new Set(categorias)).sort((a, b) => a.localeCompare(b))];
  }, [produtos]);

  const produtosFiltrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();

    return produtos.filter((produto) => {
      const dentroDaBusca =
        !termo ||
        String(produto.codigo || '').toLowerCase().includes(termo) ||
        String(produto.nome || '').toLowerCase().includes(termo) ||
        String(produto.categoria || '').toLowerCase().includes(termo) ||
        String(produto.marca || '').toLowerCase().includes(termo);

      const ehCritico = Number(produto.quantidade) <= Number(produto.estoqueMinimo);
      const dentroDaCategoria =
        categoriaSelecionada === 'TODAS' ||
        String(produto.categoria || '') === categoriaSelecionada;

      return dentroDaBusca && dentroDaCategoria && (!mostrarCriticos || ehCritico);
    });
  }, [produtos, busca, categoriaSelecionada, mostrarCriticos]);

  const totalPaginas = Math.ceil(produtosFiltrados.length / itensPorPagina);
  const indiceInicial = (paginaAtual - 1) * itensPorPagina;
  const indiceFinal = indiceInicial + itensPorPagina;

  const produtosPaginados = useMemo(() => {
    return produtosFiltrados.slice(indiceInicial, indiceFinal);
  }, [produtosFiltrados, indiceInicial, indiceFinal]);

  useEffect(() => {
    if (usuarioLogado && token) {
      carregarTudo();
    }
  }, [usuarioLogado, token]);

  useEffect(() => {
    setPaginaAtual(1);
  }, [busca, mostrarCriticos, categoriaSelecionada, itensPorPagina]);

  useEffect(() => {
    if (paginaAtual > totalPaginas && totalPaginas > 0) {
      setPaginaAtual(totalPaginas);
    }
  }, [paginaAtual, totalPaginas]);

  async function apiFetch(endpoint, options = {}) {
    const resposta = await fetch(`${API_URL}${endpoint}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(options.headers || {}),
      },
    });

    if (options.download) {
      if (!resposta.ok) {
        throw new Error('Erro ao baixar arquivo.');
      }
      return resposta.blob();
    }

    const dados = await resposta.json().catch(() => ({}));

    if (!resposta.ok) {
      throw new Error(dados.mensagem || 'Erro na comunicação com o servidor.');
    }

    return dados;
  }

  const carregarTudo = async () => {
    await Promise.all([
      carregarProdutos(),
      carregarMovimentacoes(),
      carregarDashboard(),
    ]);
  };

  const fazerLogin = async () => {
    setErroLogin('');

    if (!login.usuario || !login.senha) {
      setErroLogin('Digite usuário e senha.');
      return;
    }

    try {
      const resposta = await fetch(`${API_URL}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(login),
      });

      const dados = await resposta.json();

      if (!resposta.ok || !dados.sucesso) {
        setErroLogin(dados.mensagem || 'Falha ao realizar login.');
        return;
      }

      setUsuarioLogado(dados.usuario);
      setToken(dados.token);

      localStorage.setItem('usuarioLogado', JSON.stringify(dados.usuario));
      localStorage.setItem('token', dados.token);

      setLogin({ usuario: '', senha: '' });
    } catch {
      setErroLogin('Servidor indisponível. Confirme se a API está rodando.');
    }
  };

  const sair = () => {
    setUsuarioLogado(null);
    setToken('');
    setProdutos([]);
    setMovimentacoes([]);
    setPaginaAtual(1);
    localStorage.removeItem('usuarioLogado');
    localStorage.removeItem('token');
  };

  const carregarProdutos = async () => {
    const dados = await apiFetch('/produtos');
    setProdutos(dados);
  };

  const carregarMovimentacoes = async () => {
    const dados = await apiFetch('/movimentacoes');
    setMovimentacoes(dados);
  };

  const carregarDashboard = async () => {
    const dados = await apiFetch('/dashboard');
    setDashboard(dados);
  };

  const adicionarProduto = async () => {
    if (!usuarioAdmin) {
      alert('Apenas administradores podem cadastrar novos produtos.');
      return;
    }

    if (
      !novoProduto.codigo ||
      !novoProduto.nome ||
      !novoProduto.categoria ||
      !novoProduto.unidade ||
      !novoProduto.quantidade ||
      !novoProduto.estoqueMinimo ||
      !novoProduto.valor
    ) {
      alert('Preencha código, nome, categoria, unidade, quantidade, estoque mínimo e valor.');
      return;
    }

    const quantidade = Number(novoProduto.quantidade);
    const estoqueMinimo = Number(novoProduto.estoqueMinimo);
    const valor = Number(novoProduto.valor);

    if (quantidade < 0 || estoqueMinimo < 0 || valor < 0) {
      alert('Quantidade, estoque mínimo e valor não podem ser negativos.');
      return;
    }

    try {
      await apiFetch('/produtos', {
        method: 'POST',
        body: JSON.stringify({
          codigo: novoProduto.codigo.trim(),
          nome: novoProduto.nome.trim(),
          categoria: novoProduto.categoria.trim(),
          unidade: novoProduto.unidade.trim(),
          quantidade,
          estoqueMinimo,
          valor,
          marca: novoProduto.marca.trim(),
        }),
      });

      setNovoProduto({
        codigo: '',
        nome: '',
        categoria: '',
        unidade: 'UN',
        quantidade: '',
        estoqueMinimo: '',
        valor: '',
        marca: '',
      });

      await carregarTudo();
    } catch (erro) {
      alert(erro.message);
    }
  };

  const registrarEntrada = async () => {
    if (!entrada.produtoId || !entrada.quantidade || !entrada.motivo) {
      alert('Preencha todos os campos da entrada.');
      return;
    }

    const produtoSelecionado = produtos.find(
      (produto) => produto.id === Number(entrada.produtoId)
    );

    if (!produtoSelecionado) {
      alert('Produto não encontrado.');
      return;
    }

    const quantidade = Number(entrada.quantidade);

    if (quantidade <= 0) {
      alert('Quantidade inválida.');
      return;
    }

    const confirmar = window.confirm(
      `Confirma a entrada de ${quantidade} unidade(s) do item "${produtoSelecionado.nome}"?`
    );

    if (!confirmar) return;

    try {
      await apiFetch('/entradas', {
        method: 'POST',
        body: JSON.stringify({
          produtoId: Number(entrada.produtoId),
          quantidade,
          motivo: entrada.motivo.trim(),
        }),
      });

      setEntrada({
        produtoId: '',
        quantidade: '',
        motivo: '',
      });

      await carregarTudo();
    } catch (erro) {
      alert(erro.message);
    }
  };

  const registrarSaida = async () => {
    if (!saida.produtoId || !saida.quantidade || !saida.motivo) {
      alert('Preencha todos os campos da saída.');
      return;
    }

    const produtoSelecionado = produtos.find(
      (produto) => produto.id === Number(saida.produtoId)
    );

    if (!produtoSelecionado) {
      alert('Produto não encontrado.');
      return;
    }

    const quantidade = Number(saida.quantidade);

    if (quantidade <= 0) {
      alert('Quantidade inválida.');
      return;
    }

    const confirmar = window.confirm(
      `Confirma a retirada de ${quantidade} unidade(s) do item "${produtoSelecionado.nome}"?`
    );

    if (!confirmar) return;

    try {
      await apiFetch('/saidas', {
        method: 'POST',
        body: JSON.stringify({
          produtoId: Number(saida.produtoId),
          quantidade,
          motivo: saida.motivo.trim(),
        }),
      });

      setSaida({
        produtoId: '',
        quantidade: '',
        motivo: '',
      });

      await carregarTudo();
    } catch (erro) {
      alert(erro.message);
    }
  };

  const alterarItensPorPagina = (quantidade) => {
    setItensPorPagina(Number(quantidade));
    setPaginaAtual(1);
  };

  const paginaAnterior = () => {
    if (paginaAtual > 1) setPaginaAtual(paginaAtual - 1);
  };

  const proximaPagina = () => {
    if (paginaAtual < totalPaginas) setPaginaAtual(paginaAtual + 1);
  };

  const formatarMoeda = (valor) => {
    const numero = Number(valor || 0);
    return numero.toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    });
  };

  const importarPlanilha = async () => {
    if (!usuarioAdmin) {
      alert('Apenas administradores podem atualizar o banco por planilha.');
      return;
    }

    if (!arquivoPlanilha) {
      alert('Selecione uma planilha Excel.');
      return;
    }

    const confirmar = window.confirm(
      'Confirma a atualização do banco com base na planilha selecionada? Itens com mesmo código ou descrição serão unificados.'
    );

    if (!confirmar) return;

    try {
      setImportandoPlanilha(true);
      setResultadoImportacao('');

      const formData = new FormData();
      formData.append('planilha', arquivoPlanilha);

      const resposta = await fetch(`${API_URL}/importar-planilha`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });

      const dados = await resposta.json();

      if (!resposta.ok) {
        throw new Error(dados.mensagem || 'Erro ao importar planilha.');
      }

      setArquivoPlanilha(null);
      setResultadoImportacao(
        `Importação concluída: ${dados.lidos} registros lidos, ${dados.criados} criados, ${dados.atualizados} atualizados/unificados.`
      );

      const inputArquivo = document.getElementById('input-planilha');
      if (inputArquivo) inputArquivo.value = '';

      await carregarTudo();
    } catch (erro) {
      alert(erro.message);
    } finally {
      setImportandoPlanilha(false);
    }
  };

  const exportarCSV = () => {
    const linhas = [
      ['Código', 'Produto', 'Categoria', 'Unidade', 'Quantidade', 'Estoque mínimo', 'Valor', 'Marca', 'Status'],
      ...produtosFiltrados.map((produto) => [
        produto.codigo,
        produto.nome,
        produto.categoria,
        produto.unidade,
        produto.quantidade,
        produto.estoqueMinimo,
        Number(produto.valor || 0).toFixed(2).replace('.', ','),
        produto.marca,
        Number(produto.quantidade) <= Number(produto.estoqueMinimo) ? 'Crítico' : 'Normal',
      ]),
    ];

    const csv = linhas
      .map((linha) =>
        linha
          .map((campo) => `"${String(campo ?? '').replace(/"/g, '""')}"`)
          .join(';')
      )
      .join('\n');

    const blob = new Blob(['\ufeff' + csv], {
      type: 'text/csv;charset=utf-8;',
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = url;
    link.download = mostrarCriticos ? 'relatorio-itens-criticos.csv' : 'relatorio-estoque.csv';
    link.click();

    URL.revokeObjectURL(url);
  };

  const gerarBackup = async () => {
    if (!usuarioAdmin) {
      alert('Apenas administradores podem gerar backup.');
      return;
    }

    try {
      const blob = await apiFetch('/backup', {
        method: 'GET',
        download: true,
      });

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const data = new Date().toISOString().slice(0, 10);

      link.href = url;
      link.download = `backup-almoxarifado-${data}.db`;
      link.click();

      URL.revokeObjectURL(url);
    } catch (erro) {
      alert(erro.message);
    }
  };

  if (!usuarioLogado) {
    return (
      <div className="login-page">
        <div className="login-card">
          <img src="/logo-modal.jpeg" alt="Logo Modal" className="login-logo" />

          <div className="form-stack">
            <input
              type="text"
              placeholder="Usuário"
              className="input"
              value={login.usuario}
              onChange={(e) => setLogin({ ...login, usuario: e.target.value })}
            />

            <input
              type="password"
              placeholder="Senha"
              className="input"
              value={login.senha}
              onChange={(e) => setLogin({ ...login, senha: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') fazerLogin();
              }}
            />

            <button onClick={fazerLogin} className="btn-primary">
              Entrar
            </button>
          </div>

          {erroLogin && <div className="error-box">{erroLogin}</div>}

          <div className="muted" style={{ marginTop: 16 }}>
            Usuário padrão: <strong>admin</strong> | Senha: <strong>admin123</strong>
          </div>
        </div>
      </div>
    );
  }

  return (
    <main className="app">
      <div className="container">
        <header className="header">
          <img src="/logo-modal.jpeg" alt="Logo Modal" className="logo" />

          <div className="user-box">
            <div>
              <div className="user-name">{usuarioLogado.nome}</div>
              <div className="user-profile">Perfil: {usuarioLogado.perfil}</div>
            </div>

            <button onClick={sair} className="btn-danger">
              Sair
            </button>
          </div>
        </header>

        <section className="dashboard-grid">
          <div className="dashboard-card">
            <span>Total de itens</span>
            <strong>{dashboard.totalItens}</strong>
          </div>

          <div className="dashboard-card critical">
            <span>Itens críticos</span>
            <strong>{dashboard.itensCriticos}</strong>
          </div>

          <div className="dashboard-card">
            <span>Valor em estoque</span>
            <strong>{formatarMoeda(dashboard.valorTotalEstoque)}</strong>
          </div>

          <div className="dashboard-card">
            <span>Movimentações</span>
            <strong>{dashboard.totalMovimentacoes}</strong>
          </div>
        </section>

        <section className="card" style={{ marginBottom: 24 }}>
          <div className="table-header">
            <div>
              <h2>Atualizar Banco por Planilha</h2>
              <div className="muted">
                Importe uma planilha Excel no mesmo padrão da base original. Itens com mesmo código ou descrição serão unificados.
              </div>
            </div>

            <button
              className="btn-primary"
              onClick={importarPlanilha}
              disabled={!usuarioAdmin || importandoPlanilha}
            >
              {importandoPlanilha ? 'Importando...' : 'Importar/Atualizar'}
            </button>
          </div>

          <div className="filter-row import-row">
            <input
              id="input-planilha"
              className="input"
              type="file"
              accept=".xlsx,.xls"
              disabled={!usuarioAdmin || importandoPlanilha}
              onChange={(e) => setArquivoPlanilha(e.target.files?.[0] || null)}
            />

            <div className="muted">
              {arquivoPlanilha ? arquivoPlanilha.name : 'Nenhuma planilha selecionada'}
            </div>
          </div>

          {!usuarioAdmin && (
            <div className="warning-box">
              Apenas usuários administradores podem atualizar o banco de dados por planilha.
            </div>
          )}

          {resultadoImportacao && (
            <div className="success-box">
              {resultadoImportacao}
            </div>
          )}
        </section>

        <section className="grid-top">
          <div className="card">
            <h2>Cadastrar Produto</h2>

            {!usuarioAdmin && (
              <div className="warning-box">
                Seu perfil permite movimentar estoque, mas não cadastrar novos produtos.
              </div>
            )}

            <div className="form-stack">
              <input
                type="text"
                placeholder="Código"
                className="input"
                value={novoProduto.codigo}
                disabled={!usuarioAdmin}
                onChange={(e) => setNovoProduto({ ...novoProduto, codigo: e.target.value })}
              />

              <input
                type="text"
                placeholder="Nome do produto"
                className="input"
                value={novoProduto.nome}
                disabled={!usuarioAdmin}
                onChange={(e) => setNovoProduto({ ...novoProduto, nome: e.target.value })}
              />

              <input
                type="text"
                placeholder="Categoria"
                className="input"
                value={novoProduto.categoria}
                disabled={!usuarioAdmin}
                onChange={(e) => setNovoProduto({ ...novoProduto, categoria: e.target.value })}
              />

              <div className="form-grid-2">
                <input
                  type="text"
                  placeholder="Unidade"
                  className="input"
                  value={novoProduto.unidade}
                  disabled={!usuarioAdmin}
                  onChange={(e) => setNovoProduto({ ...novoProduto, unidade: e.target.value })}
                />

                <input
                  type="number"
                  placeholder="Quantidade"
                  className="input"
                  value={novoProduto.quantidade}
                  disabled={!usuarioAdmin}
                  onChange={(e) => setNovoProduto({ ...novoProduto, quantidade: e.target.value })}
                />
              </div>

              <input
                type="number"
                placeholder="Estoque mínimo"
                className="input"
                value={novoProduto.estoqueMinimo}
                disabled={!usuarioAdmin}
                onChange={(e) =>
                  setNovoProduto({ ...novoProduto, estoqueMinimo: e.target.value })
                }
              />

              <input
                type="number"
                step="0.01"
                placeholder="Valor do item"
                className="input"
                value={novoProduto.valor}
                disabled={!usuarioAdmin}
                onChange={(e) => setNovoProduto({ ...novoProduto, valor: e.target.value })}
              />

              <input
                type="text"
                placeholder="Marca"
                className="input"
                value={novoProduto.marca}
                disabled={!usuarioAdmin}
                onChange={(e) => setNovoProduto({ ...novoProduto, marca: e.target.value })}
              />

              <button onClick={adicionarProduto} className="btn-primary" disabled={!usuarioAdmin}>
                Adicionar Produto
              </button>
            </div>
          </div>

          <div className="card">
            <h2>Movimentar Estoque</h2>

            <div className="movement-block">
              <h3>Registrar Entrada</h3>

              <div className="form-grid-3">
                <select
                  className="select"
                  value={entrada.produtoId}
                  onChange={(e) => setEntrada({ ...entrada, produtoId: e.target.value })}
                >
                  <option value="">Selecione o produto</option>
                  {produtos.map((produto) => (
                    <option key={produto.id} value={produto.id}>
                      {produto.nome} — {produto.quantidade} {produto.unidade || 'un.'}
                    </option>
                  ))}
                </select>

                <input
                  type="number"
                  placeholder="Quantidade"
                  className="input"
                  value={entrada.quantidade}
                  onChange={(e) => setEntrada({ ...entrada, quantidade: e.target.value })}
                />

                <input
                  type="text"
                  placeholder="Motivo"
                  className="input"
                  value={entrada.motivo}
                  onChange={(e) => setEntrada({ ...entrada, motivo: e.target.value })}
                />
              </div>

              <div style={{ marginTop: 16 }}>
                <button onClick={registrarEntrada} className="btn-primary">
                  Registrar Entrada
                </button>
              </div>
            </div>

            <div className="movement-block">
              <h3>Registrar Saída</h3>

              <div className="form-grid-3">
                <select
                  className="select"
                  value={saida.produtoId}
                  onChange={(e) => setSaida({ ...saida, produtoId: e.target.value })}
                >
                  <option value="">Selecione o produto</option>
                  {produtos.map((produto) => (
                    <option key={produto.id} value={produto.id}>
                      {produto.nome} — {produto.quantidade} {produto.unidade || 'un.'}
                    </option>
                  ))}
                </select>

                <input
                  type="number"
                  placeholder="Quantidade"
                  className="input"
                  value={saida.quantidade}
                  onChange={(e) => setSaida({ ...saida, quantidade: e.target.value })}
                />

                <input
                  type="text"
                  placeholder="Motivo"
                  className="input"
                  value={saida.motivo}
                  onChange={(e) => setSaida({ ...saida, motivo: e.target.value })}
                />
              </div>

              <div style={{ marginTop: 16 }}>
                <button onClick={registrarSaida} className="btn-success">
                  Registrar Saída
                </button>
              </div>
            </div>

            <p className="muted">
              A movimentação será registrada em nome de <strong>{usuarioLogado.nome}</strong>.
            </p>
          </div>
        </section>

        <section className="card" style={{ marginBottom: 24 }}>
          <div className="table-header">
            <div>
              <h2>Estoque Atual</h2>
              <div className="muted">Busca, filtro de críticos, relatórios e paginação</div>
            </div>

            <div className="actions-row">
              <button
                className={mostrarCriticos ? 'btn-success' : 'btn-outline'}
                onClick={() => setMostrarCriticos(!mostrarCriticos)}
              >
                {mostrarCriticos ? 'Mostrando críticos' : 'Mostrar críticos'}
              </button>

              <button className="btn-outline" onClick={exportarCSV}>
                Exportar CSV
              </button>

              <button className="btn-outline" onClick={gerarBackup} disabled={!usuarioAdmin}>
                Backup
              </button>
            </div>
          </div>

          <div className="filter-row">
            <input
              className="input"
              placeholder="Buscar por código, produto, categoria ou marca"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />

            <select
              className="select"
              value={categoriaSelecionada}
              onChange={(e) => setCategoriaSelecionada(e.target.value)}
            >
              {categoriasDisponiveis.map((categoria) => (
                <option key={categoria} value={categoria}>
                  {categoria === 'TODAS' ? 'Todas as categorias' : categoria}
                </option>
              ))}
            </select>

            <div className="per-page">
              <span className="muted">Itens por página:</span>
              <select
                className="select"
                value={itensPorPagina}
                onChange={(e) => alterarItensPorPagina(e.target.value)}
              >
                <option value={10}>10</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Produto</th>
                  <th>Categoria</th>
                  <th>Un.</th>
                  <th>Qtd.</th>
                  <th>Est. mín.</th>
                  <th>Valor</th>
                  <th>Marca</th>
                  <th>Status</th>
                </tr>
              </thead>

              <tbody>
                {produtosPaginados.length === 0 && (
                  <tr>
                    <td colSpan="9" className="muted">
                      Nenhum produto encontrado.
                    </td>
                  </tr>
                )}

                {produtosPaginados.map((produto) => (
                  <tr key={produto.id}>
                    <td>{produto.codigo}</td>
                    <td><strong>{produto.nome}</strong></td>
                    <td>{produto.categoria}</td>
                    <td>{produto.unidade}</td>
                    <td>{produto.quantidade}</td>
                    <td>{produto.estoqueMinimo}</td>
                    <td>{formatarMoeda(produto.valor)}</td>
                    <td>{produto.marca}</td>
                    <td>
                      {Number(produto.quantidade) <= Number(produto.estoqueMinimo) ? (
                        <span className="badge badge-critical">Estoque Crítico</span>
                      ) : (
                        <span className="badge badge-ok">Normal</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pagination">
            <div className="muted">
              Mostrando {produtosFiltrados.length === 0 ? 0 : indiceInicial + 1} até{' '}
              {Math.min(indiceFinal, produtosFiltrados.length)} de {produtosFiltrados.length} itens
            </div>

            <div className="pagination-actions">
              <button
                onClick={paginaAnterior}
                disabled={paginaAtual === 1}
                className="btn-outline"
              >
                Anterior
              </button>

              <span className="muted">
                Página {paginaAtual} de {totalPaginas || 1}
              </span>

              <button
                onClick={proximaPagina}
                disabled={paginaAtual === totalPaginas || totalPaginas === 0}
                className="btn-outline"
              >
                Próxima
              </button>
            </div>
          </div>
        </section>

        <section className="card">
          <h2>Histórico de Movimentações</h2>

          <div className="history-list">
            {movimentacoes.length === 0 && (
              <div className="muted">Nenhuma movimentação registrada.</div>
            )}

            {movimentacoes.map((item) => (
              <div key={item.id} className="history-item">
                <div>
                  <div className="history-title">
                    {item.tipo} — {item.produto}
                  </div>
                  <div className="history-meta">Responsável: {item.responsavel}</div>
                  <div className="history-meta">Motivo: {item.motivo}</div>
                </div>

                <div>
                  <div className="history-qtd">{item.quantidade} un.</div>
                  <div className="history-meta">{item.data}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
