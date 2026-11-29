# Proffy API

API do **Proffy**, uma plataforma para conectar alunos e professores. O projeto fornece a base do backend, incluindo cadastro de usuários, login com JWT, rotas protegidas por hook de autenticação, persistência em PostgreSQL e documentação interativa da API.

## Tecnologias

- Node.js e TypeScript
- Fastify
- PostgreSQL
- Drizzle ORM e Drizzle Kit
- Zod
- JWT (`jsonwebtoken`) e Argon2
- Docker Compose

## Pré-requisitos

- [Node.js](https://nodejs.org/) (versão LTS recomendada)
- npm
- [Docker](https://www.docker.com/) e Docker Compose

## Como executar localmente

1. Clone o repositório e entre na pasta do backend.

   ```bash
   git clone <url-do-repositorio>
   cd backend
   ```

2. Instale as dependências.

   ```bash
   npm install
   ```

3. Crie seu arquivo de variáveis de ambiente a partir do exemplo.

   **PowerShell:**

   ```powershell
   Copy-Item .env.example .env
   ```

   **macOS/Linux:**

   ```bash
   cp .env.example .env
   ```

4. Inicie o PostgreSQL com Docker.

   ```bash
   docker compose up -d
   ```

5. Aplique as migrações no banco de dados.

   ```bash
   npm run db:migrate
   ```

6. Inicie a API em modo de desenvolvimento.

   ```bash
   npm run dev
   ```

A aplicação ficará disponível em `http://localhost:3333` e reiniciará automaticamente quando os arquivos TypeScript forem alterados.

## Variáveis de ambiente

Configure o arquivo `.env` com os valores necessários:

```env
COOKIE_SECRET="uma-chave-secreta-para-cookies"
DATABASE_URL="postgres://postgres:postgres@localhost:5432/proffy_database"
NODE_ENV="development"
JWT_TOKEN="uma-chave-secreta-para-tokens"
```

O `DATABASE_URL` acima corresponde ao banco criado pelo `docker-compose.yml`. Em ambientes compartilhados ou de produção, use segredos fortes e não versione o arquivo `.env`.

## Documentação da API

Com o servidor em execução, a documentação interativa OpenAPI pode ser acessada em:

```text
http://localhost:3333/docs
```

## Rotas

| Método | Rota | Acesso | Descrição |
| --- | --- | --- | --- |
| `POST` | `/users` | Pública | Cadastra um usuário. |
| `POST` | `/sessions` | Pública | Login: valida e-mail/senha (Argon2) e gera o JWT. |
| `POST` | `/classes` | **Protegida** | Cria uma aula com seus horários, associada ao usuário do token. |

### Autenticação em camadas

```text
Requisição → validação de schema (Zod) → preHandler checkRequestJWT → getAuthenticatedUserFromRequest → handler
```

- `src/routes/hooks/check-request-jwt.ts`: hook `checkRequestJWT(request, reply)`. Lê o token de `request.cookies.token ?? request.headers.authorization` (cookie tem prioridade; o prefixo `Bearer ` é opcional), valida com `jwt.verify(token, env.JWT_TOKEN)` e confere o payload (`sub: string`, `role: "student" | "teacher"`). Sem token, token inválido, expirado ou malformado → `401` com corpo vazio. Em caso de sucesso grava `request.user` e **não** chama `reply.send()`, então o Fastify segue para o handler (não existe `next()`).
- `src/@types/fastify.d.ts`: declaration merging que adiciona `user?: { sub: string; role: "student" | "teacher" }` ao `FastifyRequest` (opcional, pois rotas públicas não passam pelo hook).
- `src/utils/get-authenticated-user-from-request.ts`: devolve `{ sub, role }` sem `undefined` e lança erro se `request.user` não existir.
- `src/routes/create-classes.ts`: usa `preHandler: [checkRequestJWT]` e obtém o usuário **apenas** pela função utilitária; `user.sub` vira o `userId` da aula (o body nunca informa o usuário).
- `src/routes/login.ts`: com o header `x-platform: web` o token vai em cookie `httpOnly`; sem esse header (mobile) vai no corpo JSON.

## Exemplos de requisição

> Os exemplos usam `curl`; os mesmos testes podem ser feitos em `http://localhost:3333/docs` (para rotas protegidas, informe o token no botão de autenticação *Bearer*).

### 0. Criar usuário (pública)

```bash
curl -X POST http://localhost:3333/users \
  -H "Content-Type: application/json" \
  -d '{"name":"Maria Silva","email":"maria@example.com","password":"senha-segura","whatsapp":"31999999999"}'
# 201 {"userId":"..."}
```

### 1. Login com credenciais válidas → 200 e token

```bash
curl -X POST http://localhost:3333/sessions \
  -H "Content-Type: application/json" \
  -d '{"email":"maria@example.com","password":"senha-segura"}'
# 200 {"token":"eyJhbGciOi..."}
```

Para o cliente web, envie `-H "x-platform: web"`: a resposta é `200 {}` e o token vem no cabeçalho `Set-Cookie: token=...; HttpOnly`.
Credenciais erradas → `401 {"message":"Invalid credentials"}` (a mesma resposta para e-mail inexistente ou senha incorreta).

### 2. `POST /classes` com token válido → 201

```bash
curl -X POST http://localhost:3333/classes \
  -H "Content-Type: application/json" \
  -H "Authorization: <TOKEN>" \
  -d '{"subject":"Matemática","cost":80,"schedules":[{"week_day":1,"from":"09:00","to":"12:00"},{"week_day":3,"from":"14:00","to":"18:00"}]}'
# 201 {"classId":"..."}
```

A aula é criada com `user_id` igual ao `sub` do token. Os horários são convertidos para minutos (`09:00` → `540`) e gravados na mesma transação da aula.

### 3. `POST /classes` sem token → 401, corpo vazio

```bash
curl -i -X POST http://localhost:3333/classes \
  -H "Content-Type: application/json" \
  -d '{"subject":"Matemática","cost":80,"schedules":[{"week_day":1,"from":"09:00","to":"12:00"}]}'
# HTTP/1.1 401 Unauthorized   (sem corpo; o handler não é executado)
```

### 4. `POST /classes` com token inválido ou expirado → 401

```bash
curl -i -X POST http://localhost:3333/classes \
  -H "Content-Type: application/json" \
  -H "Authorization: token.invalido.aqui" \
  -d '{"subject":"Matemática","cost":80,"schedules":[{"week_day":1,"from":"09:00","to":"12:00"}]}'
# HTTP/1.1 401 Unauthorized   (sem corpo)
```

### Evidências (prints de `/docs`)

### Cenário 1: `POST /sessions` com credenciais válidas (200 e token)

![Login 200](docs/prints/01-login-200.jpeg)

### Cenário 2: `POST /classes` com token válido (201)

![POST /classes com token - 201](docs/prints/02-classes-201.jpeg)

### Cenário 3: `POST /classes` sem token (401, corpo vazio)

![POST /classes sem token - 401](docs/prints/03-classes-sem-token-401.jpeg)

### Cenário 4: `POST /classes` com token inválido (401)

![POST /classes com token inválido - 401](docs/prints/04-classes-token-invalido-401.jpeg)
## Scripts úteis

| Comando | Descrição |
| --- | --- |
| `npm run dev` | Inicia a API em desenvolvimento, com recarregamento automático. |
| `npm run db:generate` | Gera migrações Drizzle a partir do schema. |
| `npm run db:migrate` | Executa as migrações pendentes no banco. |
| `npm run db:studio` | Abre o Drizzle Studio para inspecionar o banco. |

## Banco de dados

O schema atual contempla usuários, aulas, horários de aulas e conexões entre usuários. As definições estão em `src/database/schema.ts`, e as migrações geradas ficam na pasta `drizzle/`.
