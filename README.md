# StudioAI — Plugin de IA com Limites + Site de Créditos (Roblox Studio)

Sistema completo formado por:
1. **Site + Servidor API (`server/` + `public/`)**: onde os usuários criam conta, fazem login, ganham **50 créditos grátis no cadastro**, resgatam **bônus diário com sequência** (+20 até +45 créditos/dia), acompanham histórico e pegam seu **Token pessoal**.
2. **Plugin do Roblox Studio (`plugin/RobloxAIPlugin.lua`)**: painel completo dentro do Roblox Studio que conecta ao seu site via `HttpService`, valida créditos e limites no servidor e constrói **Parts, Modelos, Luzes e Scripts Luau** automaticamente (com suporte a **Ctrl+Z**).

---

## Como rodar no seu PC

### 1. Instalar o Node.js (se ainda não tiver)
Este projeto **não precisa de `npm install`** (usa apenas módulos nativos do Node.js 18+).
- Baixe e instale a versão **LTS** em: https://nodejs.org/
- Ou rode no PowerShell:
  ```powershell
  winget install OpenJS.NodeJS.LTS
  ```

### 2. Configurar sua chave gratuita do Google Gemini (opcional para testar)
1. Copie `.env.example` para `.env`.
2. Pegue uma chave gratuita no Google AI Studio: https://aistudio.google.com/apikey
3. Cole em `GEMINI_API_KEY=...` dentro do `.env`.
   - *Se deixar vazio, o servidor roda automaticamente em **Modo Demonstração** (cria casa, obby, moedas com leaderstats, bloco de lava etc.) para você testar tudo agora mesmo!*

### 3. Iniciar o site
Dê um duplo clique em **`iniciar.bat`** ou rode no terminal:
```powershell
node server/index.js
```
Depois abra: **http://localhost:3000**

---

## Como instalar o Plugin no Roblox Studio

1. Abra o **Roblox Studio** em qualquer mapa.
2. Ative HTTP em **Home → Game Settings → Security → Allow HTTP Requests**.
3. Crie um `Script` dentro do `ServerScriptService`, apague o conteúdo e cole todo o código de [`plugin/RobloxAIPlugin.lua`](plugin/RobloxAIPlugin.lua) *(ou baixe direto pelo botão no seu site)*.
4. Clique com o botão direito no Script → **Save as Local Plugin...** → salve como `StudioAI.lua`.
5. Vá na aba **Plugins** do Studio e clique em **Assistente IA**.
6. No seu site (`http://localhost:3000`), crie uma conta, copie o **Seu Token Pessoal** (`rblx_ai_...`), cole no plugin e clique em **Conectar / Atualizar Saldo**.

---

## Limites configuráveis (`.env`)

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `SIGNUP_BONUS_CREDITS` | `50` | Créditos grátis ao criar conta |
| `DAILY_REWARD_CREDITS` | `20` | Créditos base do resgate diário (+5 por dia de sequência, até +25 extra) |
| `COST_PER_PROMPT` | `5` | Custo em créditos por geração de IA |
| `MAX_DAILY_REQUESTS` | `20` | Máximo de pedidos por conta no mesmo dia |
| `COOLDOWN_SECONDS` | `5` | Espera mínima entre pedidos (anti-spam) |

---

## Colocando o site online para outras pessoas usarem

Como o servidor não tem dependências externas, você pode publicar gratuitamente em plataformas como **Render**, **Railway** ou **Koyeb**:
1. Suba esta pasta para um repositório no GitHub.
2. Configure o comando de start como `node server/index.js`.
3. Adicione `GEMINI_API_KEY` nas variáveis de ambiente da hospedagem.
4. Troque `DEFAULT_URL` no topo do `plugin/RobloxAIPlugin.lua` para o endereço público do seu site (ex: `https://meu-studioai.onrender.com`) antes de publicar o plugin na Creator Store do Roblox!
