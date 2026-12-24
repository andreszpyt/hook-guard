# HookGuard Dashboard

Interface em Next.js para acompanhar entregas, inspecionar payloads e reenviar eventos da DLQ.

As rotas em `app/api/` repassam as chamadas à API do HookGuard e adicionam o `DASHBOARD_TOKEN` no servidor, para que ele não chegue ao navegador.

Crie um `.env.local`:

```dotenv
API_URL=http://localhost:3333
DASHBOARD_TOKEN=o-mesmo-valor-usado-na-api
```

```bash
npm ci
npm run dev      # http://localhost:3000
npm run lint
npm run build
```

A instalação completa, a API e o deploy estão no [README principal](../README.md).
