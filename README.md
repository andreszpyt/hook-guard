# HookGuard

Gateway de webhooks com fila, novas tentativas automáticas, Dead Letter Queue (DLQ) e dashboard de observabilidade.

Sua aplicação envia o evento uma vez para o HookGuard. Ele grava no banco, responde na hora e cuida da entrega: assina o payload, tenta de novo quando o destino falha e guarda o histórico de cada tentativa.

**Demo:** [dashboard](https://hookguard-dashboard.onrender.com) · [status da API](https://hookguard-api-ny5m.onrender.com/health)

> A demo roda em planos gratuitos e dorme sem uso: o primeiro acesso pode levar 50 segundos ou mais. O dashboard é público e contém dados fictícios.

![Dashboard do HookGuard com métricas de entrega](docs/dashboard.jpg)

## Funcionalidades

- **Entrega assíncrona:** a API responde `202` e um worker faz o envio em segundo plano.
- **Novas tentativas:** até 3 tentativas por evento, com espera exponencial a partir de 2 segundos.
- **Dead Letter Queue:** eventos que esgotam as tentativas vão para a DLQ e podem ser reenviados pelo dashboard.
- **Idempotência:** repetir a mesma `Idempotency-Key` não cria outro evento.
- **Assinatura HMAC-SHA256:** o destino consegue confirmar a origem e a integridade do payload.
- **Limite de requisições:** por API key e por minuto, contado no Redis.
- **Proteção contra SSRF:** endereços internos são bloqueados e redirecionamentos não são seguidos.
- **Observabilidade:** taxa de sucesso, latência p50/p95/p99, volume por hora e histórico de tentativas.
- **Diagnóstico por IA (opcional):** explica respostas 4xx/5xx e sugere uma ação.

## Como funciona

```mermaid
flowchart LR
    P[Sua aplicação] -->|POST /webhooks| A[API Fastify]
    A -->|grava o evento| DB[(PostgreSQL)]
    A -->|enfileira| Q[(Redis / BullMQ)]
    Q --> W[Worker]
    W -->|POST assinado| E[Endpoint de destino]
    W -->|registra a tentativa| DB
    D[Dashboard Next.js] -->|consulta e reenvia| A
```

| Status | Significado |
| --- | --- |
| `PENDING` | Aguardando a primeira tentativa ou um reenvio |
| `FAILED` | A última tentativa falhou; haverá outra |
| `DELIVERED` | O destino respondeu 2xx |
| `DLQ` | Todas as tentativas falharam; aguarda reenvio manual |

Qualquer resposta fora de 2xx, erro de rede ou espera maior que 5 segundos conta como falha.

## Tecnologias

| Parte | Stack |
| --- | --- |
| API e worker | Node.js, TypeScript, Fastify 5, BullMQ, Prisma 6, Zod |
| Dashboard | Next.js 16, React 19, Tailwind CSS 4, Recharts |
| Dados | PostgreSQL, Redis |
| Deploy | Render, Neon, Upstash |

## Rodando localmente

Você precisa de Node.js 22 ou superior e Docker.

### 1. API

```bash
git clone https://github.com/andreszpyt/hook-guard.git
cd hook-guard/api

docker compose up -d        # PostgreSQL e Redis
npm ci
cp .env.example .env
```

Preencha `DASHBOARD_TOKEN` e `WEBHOOK_SIGNING_SECRET` no `.env`, com um valor diferente para cada, gerado por `openssl rand -hex 32`. Depois:

```bash
npx prisma generate
npx prisma migrate deploy
npx tsx src/seed.ts         # cria uma API key e a mostra uma única vez
npm run dev                 # http://localhost:3333
```

### 2. Worker

Em outro terminal, dentro de `api/`:

```bash
npm run dev:worker
```

Se preferir um processo só, use `RUN_WORKER_IN_API=true` no `.env` e pule esta etapa.

### 3. Dashboard

Em outro terminal, dentro de `dashboard/`, crie o arquivo `.env.local`:

```dotenv
API_URL=http://localhost:3333
DASHBOARD_TOKEN=o-mesmo-valor-usado-na-api
```

```bash
npm ci
npm run dev                 # http://localhost:3000
```

### 4. Primeiro webhook

```bash
curl -i -X POST http://localhost:3333/webhooks \
  -H "Content-Type: application/json" \
  -H "x-api-key: SUA_CHAVE" \
  -H "Idempotency-Key: pedido-1001" \
  -d '{
    "endpointUrl": "https://httpbin.org/post",
    "payload": { "evento": "pedido.criado", "pedido": 1001 }
  }'
```

O evento deve aparecer como entregue no dashboard em alguns segundos. O httpbin é um serviço público: envie apenas dados fictícios.

Para testar com um destino na sua própria máquina, defina `ALLOW_PRIVATE_ENDPOINTS=true`. Nunca faça isso em produção, porque desliga a proteção contra SSRF.

## Variáveis de ambiente

### API (`api/.env`)

| Variável | Obrigatória | Descrição |
| --- | --- | --- |
| `DATABASE_URL` | Sim | Conexão com o PostgreSQL |
| `REDIS_URL` | Sim | Conexão com o Redis (`rediss://` quando houver TLS) |
| `DASHBOARD_TOKEN` | Sim | Token das rotas do dashboard, com 32 caracteres ou mais |
| `WEBHOOK_SIGNING_SECRET` | Sim | Segredo da assinatura HMAC, com 32 caracteres ou mais |
| `PORT` | Não | Porta HTTP. Padrão: `3333` |
| `RUN_WORKER_IN_API` | Não | Roda o worker no mesmo processo da API. Padrão: `false` |
| `ALLOW_PRIVATE_ENDPOINTS` | Não | Libera destinos internos, só para desenvolvimento. Padrão: `false` |
| `AI_API_URL` | Não | URL completa de um endpoint de chat completions compatível com a OpenAI |
| `AI_API_KEY` | Não | Chave do provedor de IA |
| `AI_MODEL` | Não | Nome do modelo |

O diagnóstico por IA só funciona com as três variáveis `AI_*` definidas. Ao usá-lo, trechos do payload e da resposta do destino são enviados ao provedor configurado.

### Dashboard (`dashboard/.env.local`)

| Variável | Descrição |
| --- | --- |
| `API_URL` | Endereço da API, sem barra no final |
| `DASHBOARD_TOKEN` | O mesmo valor configurado na API |

## API

### `POST /webhooks`

Recebe um evento para entrega.

| Header | Descrição |
| --- | --- |
| `x-api-key` | API key criada pelo seed |
| `Idempotency-Key` | Identificador único do evento |

O corpo leva `endpointUrl` (http ou https) e `payload` (objeto JSON). Resposta:

```json
{
  "id": "ed491a77-bd48-4d00-be77-02efa30ee403",
  "status": "PENDING",
  "idempotentReplay": false
}
```

| Código | Quando |
| --- | --- |
| `202` | Evento aceito |
| `200` | `Idempotency-Key` repetida; devolve o evento original |
| `400` | Corpo inválido, destino não permitido ou `Idempotency-Key` ausente |
| `401` | API key ausente ou inválida |
| `409` | `Idempotency-Key` já usada por outra API key |
| `429` | Limite por minuto excedido; veja o header `Retry-After` |

Com uma API key válida, a resposta traz `X-RateLimit-Limit`, `X-RateLimit-Remaining` e `X-RateLimit-Reset`.

### Rotas do dashboard

Exigem `Authorization: Bearer <DASHBOARD_TOKEN>`.

| Rota | Descrição |
| --- | --- |
| `GET /events?status=DLQ&limit=50` | Lista eventos. `limit` vai de 1 a 100 |
| `GET /events/:id` | Detalhes e tentativas de um evento |
| `GET /metrics?hours=24` | Métricas do período, de 1 a 168 horas |
| `POST /events/:id/replay` | Reenvia um evento que está na DLQ |
| `POST /events/:id/deliveries/:deliveryId/diagnose` | Diagnóstico por IA de uma resposta 4xx/5xx |

`GET /health` é público e verifica a conexão com o banco.

## Verificando a assinatura

Cada entrega leva dois headers:

```text
X-HookGuard-Event-Id: ed491a77-bd48-4d00-be77-02efa30ee403
X-HookGuard-Signature: t=1798145166,v1=e8f7babc...
```

`v1` é o HMAC-SHA256, em hexadecimal, de `<t>.<corpo bruto>`, calculado com o `WEBHOOK_SIGNING_SECRET`. No destino, verifique sobre o corpo exatamente como chegou, antes de interpretar o JSON:

```js
import { createHmac, timingSafeEqual } from "node:crypto";

export function verifySignature(rawBody, header, secret, toleranceSeconds = 300) {
  const match = /^t=(\d+),v1=([0-9a-f]{64})$/i.exec(header ?? "");
  if (!match) return false;

  const [, timestamp, signature] = match;
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (age > toleranceSeconds) return false;

  const expected = createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`)
    .digest();

  return timingSafeEqual(Buffer.from(signature, "hex"), expected);
}
```

A mesma entrega pode chegar mais de uma vez, por exemplo quando o destino processa o evento mas demora a responder. Use `X-HookGuard-Event-Id` para ignorar repetições.

## Deploy gratuito

O [`render.yaml`](render.yaml) descreve a API e o dashboard no Render. O plano gratuito não inclui um worker separado, então ele roda dentro da API.

1. Crie um banco no [Neon](https://neon.tech) e copie a URL de conexão direta, sem pooling.
2. Crie um Redis no [Upstash](https://upstash.com), com eviction desligado, e copie a URL `rediss://`.
3. No [Render](https://render.com), crie um Blueprint a partir do seu fork e informe `DATABASE_URL` e `REDIS_URL`. Os outros segredos são gerados automaticamente, e as migrations rodam no build.
4. Confira a URL que a API recebeu, porque o Render pode acrescentar um sufixo ao nome. Coloque essa URL em `API_URL` no `render.yaml` e sincronize o Blueprint.
5. Para criar uma API key em produção, rode `npx tsx src/seed.ts` dentro de `api/`, com `DATABASE_URL` apontando para o Neon.

**Limitação:** quando a API dorme, as tentativas pendentes só continuam depois que ela acorda.

## Segurança

- API keys são guardadas apenas como hash SHA-256.
- O endereço de destino é verificado ao receber o evento e de novo no momento da conexão, o que evita troca de DNS entre as duas etapas.
- O `DASHBOARD_TOKEN` fica no servidor do Next.js e não chega ao navegador.
- **O dashboard não tem login.** Quem tiver a URL vê os payloads e pode reenviar eventos. Coloque autenticação na frente antes de usar com dados reais.

## Estrutura

```text
api/
  prisma/          schema e migrations
  src/routes/      ingestão de webhooks e rotas do dashboard
  src/workers/     entrega dos eventos
  src/queues/      configuração da fila
  src/lib/         HMAC, SSRF, limite de requisições, IA
dashboard/
  app/             página e rotas que repassam chamadas à API
  components/      métricas, lista de eventos e inspetor
render.yaml        infraestrutura no Render
```

## Verificações

O projeto ainda não tem uma suíte de testes automatizados. O que existe hoje:

```bash
# em api/
npx tsc --noEmit            # tipos
npx tsx src/test-hmac.ts    # assinatura: válida, adulterada e expirada

# em dashboard/
npm run lint
npm run build
```
