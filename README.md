# MKON AI BUSINESS

> Inteligência que encontra oportunidades. Tecnologia que transforma oportunidades em negócios.

Sistema **privado** de inteligência comercial, prospecção, vendas e gestão. Uso exclusivo do proprietário: sem registo público, sem planos, sem multi-utilizador.

**Stack:** React 18 · TypeScript · Vite · Tailwind CSS · Lucide · Recharts · Supabase (PostgreSQL, Auth, RLS).

---

## Estado atual — Etapa 1 concluída

| Módulo | Estado |
|---|---|
| Base de dados (31 tabelas, RLS, auditoria, regras de negócio) | ✅ Completa, testada |
| Autenticação e área protegida (proprietário único) | ✅ |
| Layout: sidebar glass retrátil, cabeçalho, paleta de comandos (Ctrl/Cmd+K) | ✅ |
| Dashboard (14 KPIs, 7 gráficos, atividades, alertas, oportunidades) | ✅ dados reais; vazio = estado vazio, nunca números inventados |
| CRM (Kanban com arrastar, Tabela com filtros/paginação, Lista, Calendário) | ✅ |
| Administração (integrações, agentes, modos de automação, logs, backup/restauro, RGPD, definições) | ✅ |
| Botão global de emergência | ✅ (aplicado também na base de dados) |
| Prospecção + IA (Etapa 2) · Agentes, mensagens, propostas (3) · Websites e projetos (4) · NFC (5) · Financeiro, relatórios (6) | ⏳ Esquema pronto; interface nas etapas seguintes |

Páginas ainda não implementadas mostram claramente "Módulo previsto para a Etapa N" — não há botões decorativos nem dados simulados.

---

## Instalação

### 1. Supabase
1. Crie um projeto em <https://supabase.com>.
2. **Authentication → Providers → Email:** desative **"Allow new users to sign up"** (sistema privado).
3. **SQL Editor:** execute por ordem
   - `supabase/migrations/0001_schema.sql`
   - `supabase/migrations/0002_rls.sql`
   - `supabase/migrations/0003_seed_reference.sql`
4. **Authentication → Users → Add user:** crie o seu utilizador (email + palavra-passe).
   O primeiro utilizador torna-se automaticamente o **proprietário**; qualquer outro é rejeitado pela base de dados.
   > Se desativou o registo *antes* de criar o utilizador, use "Add user" no painel (não é afetado).
5. Ative os backups diários do projeto (Project Settings → Database → Backups).

### 2. Aplicação
```bash
cp .env.example .env     # preencha VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY e VITE_FREELLM_API_KEY (opcional)
npm install
npm run dev              # http://localhost:5173
npm run build            # produção (pasta dist/)
```

---

## IA: chave unificada FreeLLMAPI

Todos os módulos de IA (MKON Bot, agentes, prospeção) passam por **um só serviço** (`src/lib/ai.ts` → `src/lib/llm.ts`) e usam a chave `freellmapi-…`.

### Configuração (opcional - pode ser via env ou painel)

**Opção 1 - Variável de ambiente (recomendado para desenvolvimento):**
Adicione ao `.env`:
```bash
VITE_FREELLM_API_KEY=freellmapi-xxxxxxxxxxxxxxxx   # a sua chave (nunca a publique)
```
A chave será carregada automaticamente no primeiro acesso.

**Opção 2 - Painel de Administração:**
1. Tenha o [FreeLLMAPI](https://github.com/tashfeenahmed/freellmapi) a correr (por omissão `http://localhost:3001/v1`).
2. **Administração → Integrações → FreeLLMAPI:** cole a chave, indique o endereço (vazio = `http://localhost:3001/v1`) e clique em **Testar ligação**.
3. **Agentes de IA → Ativar todos.** Cada agente usa o seu próprio prompt e o modelo `auto` (ou `auto:fast` / `auto:smart`, em *Configurar*). Cada execução fica registada em `ai_tasks` (sucesso ou erro) e `ai_usage`, e respeita o botão de emergência e o limite diário.
4. Opcional: `supabase/migrations/0004_agents_freellm.sql` põe `freellmapi/auto` como predefinição na base de dados (a aplicação já trata modelos antigos como `auto`).

Groq e Gemini continuam como reserva, só se tiverem chave configurada.

> A chave fica no `localStorage` do browser do proprietário e **nunca** no código nem no Supabase. O FreeLLMAPI é *local-first*: se o MKON estiver publicado em HTTPS e o FreeLLMAPI em `http://localhost`, funciona no mesmo computador; para usar de outros dispositivos, publique o FreeLLMAPI com HTTPS e permita o endereço do MKON (CORS).

## Aparência

- **Cor do tema** (ícone da paleta no cabeçalho): Azul (predefinido), Branco, Preto fosco e Laranja claro fosco. Muda toda a interface e os gráficos.
- **Menu flutuante** (interruptor no rodapé do menu ou na paleta): o menu sai da posição fixa, fica solto sobre a página, bem transparente e pode ser arrastado pelo topo. Ao desativar, volta ao normal. Só em ecrãs grandes.
- Ambas as preferências ficam guardadas no browser.

## Segurança

- **RLS ativo em todas as tabelas**; só `administrators` com `role = 'owner'` acede (`is_owner()`).
- O frontend só tem a chave **anon** do Supabase. As chaves de IA são introduzidas pelo proprietário e ficam apenas no seu browser; OpenAI, Google Places, WhatsApp e email devem ser *secrets* de Edge Functions (`supabase secrets set ...`).
- Logs de auditoria por *triggers* nas tabelas críticas; os logs não são editáveis.
- Integridade financeira: despesas/transações **pagas são imutáveis**; total da proposta é calculado pelos itens; propostas não contam como vendas.
- RGPD: consentimento e oposição por contacto (oposição não pode ser revertida sem novo registo), exportação e eliminação de dados na Administração, `nfc_interactions` sem IP nem identificadores pessoais.
- Envio de mensagens exige aprovação registada; o **botão de emergência** bloqueia envios ao nível da base de dados.
- Links NFC só aceitam `https://` e redirecionam para o endereço oficial de avaliação (função `nfc_redirect`).

## Estrutura
```
supabase/migrations/   0001 esquema · 0002 RLS e proprietário · 0003 dados de referência
src/lib/               supabase, auth, nav, constantes, utilitários, log
src/components/        layout (Sidebar, Header, AppShell) e ui (Button, Card, Modal, Toast…)
src/pages/             Login, Dashboard, Crm, Admin, ModulePending
```

## Notas
- Os produtos iniciais têm preço 0 € — defina os seus preços.
- A taxa de imposto estimada (23 %) é apenas indicativa; valide com o seu contabilista.
- Tarefas de IA falhadas usam o estado `cancelada` do enum `task_status`.

---

## Login, efeitos sonoros e menu flutuante

- **Login** (`src/lib/auth.tsx`): todos os pedidos têm tempo-limite e o erro real aparece em português (palavra-passe errada, email por confirmar, limite de tentativas, projeto em pausa/sem rede). Nunca fica preso em "a carregar".
- **Primeiro acesso**: se a conta existe em Authentication mas não em `administrators`, o primeiro utilizador torna-se proprietário automaticamente — execute **`supabase/migrations/0011_claim_owner.sql`** uma vez no SQL Editor. O ecrã "Acesso não autorizado" tem o botão *Tentar novamente*.
- **Efeitos sonoros** (`src/lib/sfx.ts`, `src/components/SoundEffects.tsx`): sintetizados no browser, sem ficheiros. Cliques, mudança de página, janelas, avisos de sucesso/erro. Interruptor em *Aparência* (cabeçalho) e no menu lateral; fica guardado. `data-sound="off"` silencia um elemento.
- **Menu flutuante**: interruptor em *Aparência* e no menu lateral.

> **Chaves**: nunca escreva chaves de API no README, no código nem em `VITE_*` num site público — tudo o que começa por `VITE_` fica visível no JavaScript publicado. A IA corre no servidor (`mkon-agent`): configure `LLM_BASE_URL`, `LLM_API_KEY` e `LLM_MODEL` como *secrets* das Edge Functions do Supabase. Um FreeLLMAPI em `localhost` **não é acessível** a partir das Edge Functions: tem de estar publicado com HTTPS.
