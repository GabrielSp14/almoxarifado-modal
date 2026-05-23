# Almoxarifado Modal do Brasil - Versão Web Publicável

Esta versão atende ao requisito de back-end em Python.

## Tecnologias

- Front-end: React, HTML5, CSS3 e JavaScript
- Back-end: Python com Flask
- Banco de dados: SQLite
- Deploy sugerido: Vercel (front-end) + Render (back-end)

## Executar localmente

No Windows, você pode clicar em:

```txt
executar_local.bat
```

Ou executar manualmente:

```bash
py -m pip install -r backend/requirements.txt
npm install
npm run dev
```

Acesse:

```txt
http://localhost:5173
```

Login padrão:

```txt
Usuário: admin
Senha: admin123
```

## Publicar o back-end Flask no Render

1. Envie este projeto para o GitHub.
2. No Render, crie um novo serviço do tipo Web Service.
3. Conecte o repositório do GitHub.
4. Use estas configurações:

```txt
Root Directory: backend
Build Command: pip install -r requirements.txt
Start Command: gunicorn app:app
```

5. Após publicar, copie a URL da API. Exemplo:

```txt
https://almoxarifado-modal-api.onrender.com
```

## Publicar o front-end na Vercel

1. Entre na Vercel.
2. Importe o repositório do GitHub.
3. Configure a variável de ambiente:

```txt
VITE_API_URL=https://SUA-API-DO-RENDER.onrender.com/api
```

4. Faça o deploy.

## Observação sobre SQLite no Render gratuito

O SQLite funciona para demonstração e apresentação do Projeto Integrador. Para uso real contínuo, recomenda-se migrar futuramente para PostgreSQL em nuvem.
