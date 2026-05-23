import os
import re
import sqlite3
import hashlib
import shutil
from datetime import datetime, timedelta
from functools import wraps

import jwt
from flask import Flask, request, jsonify, send_file
from flask_cors import CORS
from openpyxl import load_workbook
from werkzeug.utils import secure_filename

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, 'almoxarifado_web.db')
UPLOAD_DIR = os.path.join(BASE_DIR, 'uploads')
BACKUP_DIR = os.path.join(BASE_DIR, 'backups')
JWT_SECRET = os.environ.get('JWT_SECRET', 'modal-almoxarifado-flask-secret-local')

os.makedirs(UPLOAD_DIR, exist_ok=True)
os.makedirs(BACKUP_DIR, exist_ok=True)

app = Flask(__name__)
CORS(app)


def conectar():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def hash_senha(senha: str) -> str:
    return hashlib.sha256(senha.encode('utf-8')).hexdigest()


def inicializar_banco():
    conn = conectar()
    cur = conn.cursor()

    cur.execute("""
        CREATE TABLE IF NOT EXISTS usuarios (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nome TEXT NOT NULL,
            usuario TEXT UNIQUE NOT NULL,
            senha_hash TEXT NOT NULL,
            perfil TEXT NOT NULL
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS produtos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            codigo TEXT NOT NULL,
            nome TEXT NOT NULL,
            categoria TEXT NOT NULL,
            unidade TEXT DEFAULT 'UN',
            quantidade INTEGER NOT NULL,
            estoqueMinimo INTEGER DEFAULT 10,
            valor REAL DEFAULT 0,
            marca TEXT
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS movimentacoes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            tipo TEXT NOT NULL,
            produto TEXT NOT NULL,
            quantidade INTEGER NOT NULL,
            responsavel TEXT NOT NULL,
            motivo TEXT,
            data TEXT NOT NULL
        )
    """)

    cur.execute('SELECT id FROM usuarios WHERE usuario = ?', ('admin',))
    if not cur.fetchone():
        cur.execute(
            'INSERT INTO usuarios (nome, usuario, senha_hash, perfil) VALUES (?, ?, ?, ?)',
            ('Administrador', 'admin', hash_senha('admin123'), 'admin')
        )

    conn.commit()
    conn.close()


def linha_para_dict(row):
    return {key: row[key] for key in row.keys()}


def token_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        auth = request.headers.get('Authorization', '')
        token = auth.replace('Bearer ', '')

        if not token:
            return jsonify({'mensagem': 'Token não informado.'}), 401

        try:
            usuario = jwt.decode(token, JWT_SECRET, algorithms=['HS256'])
            request.usuario = usuario
        except Exception:
            return jsonify({'mensagem': 'Sessão inválida.'}), 401

        return fn(*args, **kwargs)
    return wrapper


def admin_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        if getattr(request, 'usuario', {}).get('perfil') != 'admin':
            return jsonify({'mensagem': 'Ação permitida apenas para administradores.'}), 403
        return fn(*args, **kwargs)
    return wrapper


def normalizar_texto(valor):
    texto = str(valor or '').strip().upper()
    texto = re.sub(r'\s+', ' ', texto)
    return texto


def primeiro_valor(*valores):
    for valor in valores:
        if valor is not None and str(valor).strip() != '':
            return str(valor).strip()
    return ''


def numero(valor):
    if valor is None or valor == '':
        return 0.0
    if isinstance(valor, (int, float)):
        return float(valor)

    texto = str(valor).replace('R$', '').replace(' ', '').strip()
    if ',' in texto:
        texto = texto.replace('.', '').replace(',', '.')

    try:
        return float(texto)
    except Exception:
        return 0.0


def celula(row, indice_zero_based):
    if indice_zero_based < len(row):
        return row[indice_zero_based]
    return ''


def converter_planilha_modal(caminho_arquivo):
    wb = load_workbook(caminho_arquivo, data_only=True, read_only=True)
    ws = wb[wb.sheetnames[0]]
    linhas = list(ws.iter_rows(values_only=True))
    dados = linhas[2:]

    IDX_CODIGO = 2
    IDX_DESCRICAO = 3
    IDX_UNIDADE = 5
    IDX_QUANTIDADE_TOTAL = 6
    IDX_QTDE_DISPONIVEL = 8
    IDX_CUSTO_MEDIO_2 = 20
    IDX_PRECO_REPOSICAO = 22
    IDX_MARCA = 28
    IDX_GRUPO = 34
    IDX_SUBGRUPO_DESC = 36

    produtos = []

    for linha in dados:
        codigo = primeiro_valor(celula(linha, IDX_CODIGO))
        nome = primeiro_valor(celula(linha, IDX_DESCRICAO))

        if not codigo and not nome:
            continue

        quantidade = numero(celula(linha, IDX_QTDE_DISPONIVEL))
        if quantidade == 0:
            quantidade = numero(celula(linha, IDX_QUANTIDADE_TOTAL))

        valor = numero(celula(linha, IDX_CUSTO_MEDIO_2))
        if valor == 0:
            valor = numero(celula(linha, IDX_PRECO_REPOSICAO))

        produtos.append({
            'codigo': codigo,
            'nome': nome,
            'codigoNormalizado': normalizar_texto(codigo),
            'nomeNormalizado': normalizar_texto(nome),
            'categoria': primeiro_valor(celula(linha, IDX_SUBGRUPO_DESC), celula(linha, IDX_GRUPO), 'GERAL'),
            'unidade': primeiro_valor(celula(linha, IDX_UNIDADE), 'UN'),
            'quantidade': round(quantidade),
            'estoqueMinimo': 10,
            'valor': valor,
            'marca': primeiro_valor(celula(linha, IDX_MARCA))
        })

    return produtos


@app.route('/api/login', methods=['POST'])
def login():
    dados = request.get_json() or {}
    usuario = dados.get('usuario')
    senha = dados.get('senha')

    if not usuario or not senha:
        return jsonify({'sucesso': False, 'mensagem': 'Informe usuário e senha.'}), 400

    conn = conectar()
    user = conn.execute('SELECT * FROM usuarios WHERE usuario = ?', (usuario,)).fetchone()
    conn.close()

    if not user:
        return jsonify({'sucesso': False, 'mensagem': 'Usuário não encontrado.'}), 401

    if hash_senha(senha) != user['senha_hash']:
        return jsonify({'sucesso': False, 'mensagem': 'Senha incorreta.'}), 401

    usuario_seguro = {
        'id': user['id'],
        'nome': user['nome'],
        'usuario': user['usuario'],
        'perfil': user['perfil']
    }

    token = jwt.encode(
        {**usuario_seguro, 'exp': datetime.utcnow() + timedelta(hours=8)},
        JWT_SECRET,
        algorithm='HS256'
    )

    return jsonify({'sucesso': True, 'usuario': usuario_seguro, 'token': token})


@app.route('/api/dashboard')
@token_required
def dashboard():
    conn = conectar()
    total = conn.execute('SELECT COUNT(*) AS total FROM produtos').fetchone()['total'] or 0
    criticos = conn.execute('SELECT COUNT(*) AS total FROM produtos WHERE quantidade <= estoqueMinimo').fetchone()['total'] or 0
    valor = conn.execute('SELECT SUM(quantidade * valor) AS total FROM produtos').fetchone()['total'] or 0
    movs = conn.execute('SELECT COUNT(*) AS total FROM movimentacoes').fetchone()['total'] or 0
    conn.close()

    return jsonify({
        'totalItens': total,
        'itensCriticos': criticos,
        'valorTotalEstoque': valor,
        'totalMovimentacoes': movs
    })


@app.route('/api/produtos', methods=['GET'])
@token_required
def listar_produtos():
    conn = conectar()
    rows = conn.execute("""
        SELECT id, codigo, nome, categoria, unidade, quantidade, estoqueMinimo, valor, marca
        FROM produtos
        ORDER BY nome ASC
    """).fetchall()
    conn.close()
    return jsonify([linha_para_dict(row) for row in rows])


@app.route('/api/produtos', methods=['POST'])
@token_required
@admin_required
def salvar_produto():
    produto = request.get_json() or {}

    obrigatorios = ['codigo', 'nome', 'categoria', 'unidade']
    if any(not produto.get(campo) for campo in obrigatorios):
        return jsonify({'mensagem': 'Dados inválidos.'}), 400

    if float(produto.get('quantidade', 0)) < 0 or float(produto.get('estoqueMinimo', 0)) < 0 or float(produto.get('valor', 0)) < 0:
        return jsonify({'mensagem': 'Dados inválidos.'}), 400

    conn = conectar()
    cur = conn.cursor()
    existente = cur.execute(
        'SELECT * FROM produtos WHERE codigo = ? OR LOWER(nome) = LOWER(?)',
        (produto['codigo'], produto['nome'])
    ).fetchone()

    if existente:
        nova_quantidade = int(existente['quantidade']) + int(produto['quantidade'])
        cur.execute("""
            UPDATE produtos
            SET quantidade = ?, categoria = ?, unidade = ?, estoqueMinimo = ?, valor = ?, marca = ?
            WHERE id = ?
        """, (nova_quantidade, produto['categoria'], produto['unidade'], produto['estoqueMinimo'], produto['valor'], produto.get('marca', ''), existente['id']))
        cur.execute("""
            INSERT INTO movimentacoes (tipo, produto, quantidade, responsavel, motivo, data)
            VALUES (?, ?, ?, ?, ?, ?)
        """, ('ENTRADA', produto['nome'], produto['quantidade'], request.usuario['nome'], f"Entrada unificada por código ou descrição | Valor unitário: R$ {float(produto['valor']):.2f}", datetime.now().strftime('%d/%m/%Y, %H:%M:%S')))
        conn.commit()
        conn.close()
        return jsonify({'id': existente['id'], **produto, 'quantidade': nova_quantidade})

    cur.execute("""
        INSERT INTO produtos (codigo, nome, categoria, unidade, quantidade, estoqueMinimo, valor, marca)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    """, (produto['codigo'], produto['nome'], produto['categoria'], produto['unidade'], produto['quantidade'], produto['estoqueMinimo'], produto['valor'], produto.get('marca', '')))
    novo_id = cur.lastrowid
    cur.execute("""
        INSERT INTO movimentacoes (tipo, produto, quantidade, responsavel, motivo, data)
        VALUES (?, ?, ?, ?, ?, ?)
    """, ('ENTRADA', produto['nome'], produto['quantidade'], request.usuario['nome'], f"Cadastro inicial | Valor unitário: R$ {float(produto['valor']):.2f}", datetime.now().strftime('%d/%m/%Y, %H:%M:%S')))
    conn.commit()
    conn.close()
    return jsonify({'id': novo_id, **produto}), 201


@app.route('/api/entradas', methods=['POST'])
@token_required
def registrar_entrada():
    dados = request.get_json() or {}
    produto_id = dados.get('produtoId')
    quantidade = int(dados.get('quantidade') or 0)
    motivo = dados.get('motivo')

    if not produto_id or quantidade <= 0 or not motivo:
        return jsonify({'mensagem': 'Dados de entrada inválidos.'}), 400

    conn = conectar()
    cur = conn.cursor()
    produto = cur.execute('SELECT * FROM produtos WHERE id = ?', (produto_id,)).fetchone()
    if not produto:
        conn.close()
        return jsonify({'mensagem': 'Produto não encontrado.'}), 404

    nova_quantidade = int(produto['quantidade']) + quantidade
    cur.execute('UPDATE produtos SET quantidade = ? WHERE id = ?', (nova_quantidade, produto_id))
    cur.execute("""
        INSERT INTO movimentacoes (tipo, produto, quantidade, responsavel, motivo, data)
        VALUES (?, ?, ?, ?, ?, ?)
    """, ('ENTRADA', produto['nome'], quantidade, request.usuario['nome'], motivo, datetime.now().strftime('%d/%m/%Y, %H:%M:%S')))
    conn.commit()
    conn.close()
    return jsonify({'sucesso': True, 'id': produto_id, 'quantidade': nova_quantidade})


@app.route('/api/saidas', methods=['POST'])
@token_required
def registrar_saida():
    dados = request.get_json() or {}
    produto_id = dados.get('produtoId')
    quantidade = int(dados.get('quantidade') or 0)
    motivo = dados.get('motivo')

    if not produto_id or quantidade <= 0 or not motivo:
        return jsonify({'mensagem': 'Dados de saída inválidos.'}), 400

    conn = conectar()
    cur = conn.cursor()
    produto = cur.execute('SELECT * FROM produtos WHERE id = ?', (produto_id,)).fetchone()
    if not produto:
        conn.close()
        return jsonify({'mensagem': 'Produto não encontrado.'}), 404

    if int(produto['quantidade']) < quantidade:
        conn.close()
        return jsonify({'mensagem': 'Quantidade insuficiente em estoque.'}), 400

    nova_quantidade = int(produto['quantidade']) - quantidade
    cur.execute('UPDATE produtos SET quantidade = ? WHERE id = ?', (nova_quantidade, produto_id))
    cur.execute("""
        INSERT INTO movimentacoes (tipo, produto, quantidade, responsavel, motivo, data)
        VALUES (?, ?, ?, ?, ?, ?)
    """, ('SAÍDA', produto['nome'], quantidade, request.usuario['nome'], motivo, datetime.now().strftime('%d/%m/%Y, %H:%M:%S')))
    conn.commit()
    conn.close()
    return jsonify({'sucesso': True, 'id': produto_id, 'quantidade': nova_quantidade})


@app.route('/api/importar-planilha', methods=['POST'])
@token_required
@admin_required
def importar_planilha():
    if 'planilha' not in request.files:
        return jsonify({'mensagem': 'Nenhuma planilha foi enviada.'}), 400

    arquivo = request.files['planilha']
    if not arquivo.filename:
        return jsonify({'mensagem': 'Nenhuma planilha foi selecionada.'}), 400

    filename = secure_filename(arquivo.filename)
    caminho = os.path.join(UPLOAD_DIR, f"{datetime.now().strftime('%Y%m%d%H%M%S')}_{filename}")
    arquivo.save(caminho)

    try:
        produtos_planilha = converter_planilha_modal(caminho)
        lidos = len(produtos_planilha)
        criados = atualizados = unificados = 0
        conn = conectar()
        cur = conn.cursor()

        for produto in produtos_planilha:
            if not produto['codigo'] and not produto['nome']:
                continue

            existente = cur.execute('SELECT * FROM produtos WHERE codigo = ? OR LOWER(nome) = LOWER(?)', (produto['codigo'], produto['nome'])).fetchone()
            if existente:
                nova_quantidade = int(existente['quantidade'] or 0) + int(produto['quantidade'] or 0)
                cur.execute("""
                    UPDATE produtos
                    SET quantidade = ?, categoria = ?, unidade = ?, estoqueMinimo = ?, valor = ?, marca = ?
                    WHERE id = ?
                """, (nova_quantidade, produto['categoria'], produto['unidade'], produto['estoqueMinimo'], produto['valor'], produto.get('marca', ''), existente['id']))
                atualizados += 1
                unificados += 1
                motivo = 'Atualização por importação de planilha'
            else:
                cur.execute("""
                    INSERT INTO produtos (codigo, nome, categoria, unidade, quantidade, estoqueMinimo, valor, marca)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """, (produto['codigo'], produto['nome'], produto['categoria'], produto['unidade'], produto['quantidade'], produto['estoqueMinimo'], produto['valor'], produto.get('marca', '')))
                criados += 1
                motivo = 'Cadastro por importação de planilha'

            cur.execute("""
                INSERT INTO movimentacoes (tipo, produto, quantidade, responsavel, motivo, data)
                VALUES (?, ?, ?, ?, ?, ?)
            """, ('ENTRADA', produto['nome'], produto['quantidade'], request.usuario['nome'], motivo, datetime.now().strftime('%d/%m/%Y, %H:%M:%S')))

        conn.commit()
        conn.close()
        os.remove(caminho)
        return jsonify({'sucesso': True, 'lidos': lidos, 'criados': criados, 'atualizados': atualizados, 'unificados': unificados})
    except Exception:
        if os.path.exists(caminho):
            os.remove(caminho)
        return jsonify({'mensagem': 'Erro ao importar planilha. Verifique se o arquivo segue o padrão esperado.'}), 500


@app.route('/api/movimentacoes')
@token_required
def listar_movimentacoes():
    conn = conectar()
    rows = conn.execute('SELECT * FROM movimentacoes ORDER BY id DESC').fetchall()
    conn.close()
    return jsonify([linha_para_dict(row) for row in rows])


@app.route('/api/backup')
@token_required
@admin_required
def backup():
    nome_backup = f"backup-almoxarifado-{datetime.now().strftime('%Y-%m-%d-%H-%M-%S')}.db"
    caminho_backup = os.path.join(BACKUP_DIR, nome_backup)
    shutil.copyfile(DB_PATH, caminho_backup)
    return send_file(caminho_backup, as_attachment=True, download_name=nome_backup)


@app.route('/')
def home():
    return jsonify({'status': 'API Flask do Almoxarifado Modal está online.'})


if __name__ == '__main__':
    inicializar_banco()
    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port, debug=False)
else:
    inicializar_banco()
